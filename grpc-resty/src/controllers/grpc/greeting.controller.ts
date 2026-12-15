/**
 * The gRPC side of the starter.
 *
 * One controller per proto service, named after it. The class is listed in
 * `@RootModule({controllers})` like any other controller, and `pipeGrpc` builds an instance
 * **per call** in a child injector — not per connection, because gRPC multiplexes thousands of calls
 * over one socket and per-connection state would be shared between unrelated callers.
 *
 * Two things this controller demonstrates beyond the happy path:
 *
 * - `@GrpcMetadataValue("x-tenant")` reads a metadata entry, which is how a gRPC caller sends
 *   something equivalent to an HTTP header.
 * - `GrpcError(status.NOT_FOUND, …)` is the error the caller should act on. Anything else is treated
 *   as a bug and the client gets `UNKNOWN` with the message replaced, which is what `errorMasking`
 *   controls.
 */

import {Inject} from "@typeix/di";
import {status} from "@grpc/grpc-js";
import {GrpcController, GrpcError, GrpcMessage, GrpcMetadataValue, Unary} from "@typeix/resty-grpc";
import {GreetingService} from "@app/services/greeting.service";
import {CountReply, CountRequest, GreetReply, GreetRequest} from "@app/controllers/grpc/greeting.types";

/**
 * Implements `greeting.GreetingService`.
 */
@GrpcController({service: "greeting.GreetingService"})
export class GreetingController {
  /**
   * The shared domain service, the same instance the REST controller uses.
   */
  @Inject() greeting: GreetingService;

  /**
   * One request, one reply.
   *
   * @param request the decoded `GreetRequest`
   * @param tenant the `x-tenant` metadata entry, `undefined` when the client did not send it
   * @returns the rendered greeting and the time it was rendered at
   */
  @Unary()
  greet(@GrpcMessage() request: GreetRequest, @GrpcMetadataValue("x-tenant") tenant?: string): GreetReply {
    const locale = request.locale ?? tenant;
    const {message, greetedAt} = this.greeting.greet(request.name, locale);
    return {message, greeted_at: greetedAt};
  }

  /**
   * Counts how often a name has been greeted.
   *
   * @param request the decoded `CountRequest`
   * @returns the count, or a `NOT_FOUND` status when the name was never greeted
   */
  @Unary()
  count(@GrpcMessage() request: CountRequest): CountReply {
    const count = this.greeting.count(request.name);
    if (count === 0) {
      /**
       * `GrpcError` reaches the client intact. A bare `Error` would be masked to `UNKNOWN`, because
       * an unexpected throw should not hand a caller an internal detail.
       */
      throw new GrpcError(status.NOT_FOUND, `no greetings recorded for "${request.name}"`);
    }
    return {count};
  }
}
