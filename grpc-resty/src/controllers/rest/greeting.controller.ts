/**
 * REST endpoint over the same `GreetingService` the gRPC controllers use.
 *
 * The point of this controller is not the endpoint itself but the sharing: both transports are
 * mounted on one module graph, `GreetingService` is in `shared_providers`, so a `POST` here and a
 * `Greet` rpc there read and write the same counters. Nothing is duplicated per transport.
 *
 * The signatures follow the resty convention the other starters use: a body is read from an injected
 * `IncomingMessage` rather than bound from a bare parameter, and a query string comes off
 * `@ResolvedRoute`. `@typeix/resty` exports no `@Body` or `@Query` decorator, so a plain
 * `name: string` parameter has nothing to bind to and the injector fails to resolve it.
 */

import {Controller, GET, Inject, POST, ResolvedRoute, IResolvedRoute, RouterError} from "@typeix/resty";
import {ApiOperation, ApiResponse, ApiParam, ApiTags} from "@typeix/resty-swagger";
import {IncomingMessage} from "http";
import {GreetingService} from "~/services/greeting.service";

/**
 * Body of `POST /greetings`.
 */
export interface GreetBody {
  /**
   * Who to greet.
   */
  name?: string;
  /**
   * Optional locale tag, mirrored from the gRPC `x-tenant` metadata entry.
   */
  locale?: string;
}

/**
 * REST surface of the greeting service.
 */
@ApiTags("greetings")
@Controller({
  path: "/greetings",
  providers: [],
  interceptors: []
})
export class GreetingController {
  /**
   * The shared domain service.
   */
  @Inject() private greeting: GreetingService;

  /**
   * Greet a name over HTTP.
   *
   * @param request the incoming message, whose body carries the name
   * @returns the rendered greeting and the time it was rendered at
   * @throws RouterError when the body carries no name or is not json
   */
  @POST()
  @ApiOperation({summary: "Greet a name", operationId: "greetOverHttp"})
  @ApiResponse({status: 200, description: "greeted"})
  async greet(@Inject() request: IncomingMessage): Promise<{message: string; greeted_at: string}> {
    const body = await this.readJsonBody<GreetBody>(request);
    const name = (body.name ?? "").trim();
    if (name === "") {
      throw new RouterError("name is required", 400);
    }
    const {message, greetedAt} = this.greeting.greet(name, body.locale);
    return {message, greeted_at: greetedAt};
  }

  /**
   * How many times a name has been greeted, across both transports.
   *
   * `?name=` is read off the resolved route, so the same endpoint answers for a name greeted over
   * gRPC and one greeted over REST alike.
   *
   * @param route the resolved route, for the query string
   * @returns the recorded count
   * @throws RouterError when `name` is missing
   */
  @GET("/count")
  @ApiOperation({summary: "Count greetings for a name", operationId: "countGreetings"})
  @ApiParam({name: "name", type: String, description: "the name to look up"})
  @ApiResponse({status: 200, description: "the count"})
  count(@ResolvedRoute() route: IResolvedRoute): {count: number} {
    const name = (route?.url?.searchParams?.get("name") ?? "").trim();
    if (name === "") {
      throw new RouterError("name is required", 400);
    }
    return {count: this.greeting.count(name)};
  }

  /**
   * Read and parse a JSON body.
   *
   * @param request the incoming message
   * @returns the parsed body, or an empty object when there is no body to parse
   */
  private async readJsonBody<T>(request: IncomingMessage): Promise<Partial<T>> {
    const chunks: Array<Buffer> = [];
    for await (const chunk of request) {
      chunks.push(chunk as Buffer);
    }
    const raw = Buffer.concat(chunks).toString("utf8");
    if (raw === "") {
      return {};
    }
    try {
      return JSON.parse(raw) as Partial<T>;
    } catch {
      throw new RouterError("body must be valid json", 400);
    }
  }
}
