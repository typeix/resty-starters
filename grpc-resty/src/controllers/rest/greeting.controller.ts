/**
 * REST endpoint over the same `GreetingService` the gRPC controllers use.
 *
 * The point of this controller is not the endpoint itself but the sharing: both transports are
 * mounted on one module graph, `GreetingService` is in `shared_providers`, so a `POST` here and a
 * `Greet` rpc there read and write the same counters. Nothing is duplicated per transport.
 *
 * The body is bound with `@Body()`, which resty added in 9.5.0-rc.4. It replaced a hand-rolled
 * `BodyAsBufferInterceptor` plus `JSON.parse`, and it does three things that code could not:
 * a malformed payload answers 400 instead of escaping as a `SyntaxError`, the payload is read
 * **after** every interceptor so an auth layer rejects a request before it is buffered, and
 * resty-swagger derives the `requestBody` from the declared type — so `@ApiBody` is no longer
 * needed here either.
 *
 * A query string still comes off `@ResolvedRoute`, because resty has no `@Query` decorator.
 */

import {Body, Controller, GET, IResolvedRoute, Inject, POST, ResolvedRoute, RouterError} from "@typeix/resty";
import {ApiOperation, ApiResponse, ApiProperty, ApiQuery, ApiTags} from "@typeix/resty-swagger";
import {GreetingService} from "@app/services/greeting.service";

/**
 * Body of `POST /greetings`.
 *
 * A **class**, not an interface: `@Body({type})` is given to `Object.assign(new type(), parsed)`, so
 * it needs a constructor that runs without arguments. An interface erases to `Object` at runtime and
 * cannot be used. That is also what makes `instanceof GreetBody` true in the handler.
 *
 * Every field carries `@ApiProperty`, because `@Body` only tells the **runtime** how to decode — the
 * OpenAPI document is built from a different source. Without the annotations the registry generates
 * `{"type": "object", "properties": {}}` and warns *"model GreetBody has no @ApiProperty decorated
 * properties"*, so Swagger UI would offer an editor with no fields in it.
 */
export class GreetBody {
  /**
   * Who to greet.
   */
  @ApiProperty({type: String, required: true, description: "who to greet"})
  name?: string;

  /**
   * Optional locale tag, mirrored from the gRPC `x-tenant` metadata entry.
   *
   * `required: false` is not decoration: `@ApiProperty` marks every annotated field required, so
   * omitting it would tell Swagger that `locale` must be sent.
   */
  @ApiProperty({type: String, required: false, description: "optional locale tag"})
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
   * The name check stays in the handler rather than moving into `@Body({validate})`: the message is
   * domain wording, and a validator here would answer before the service could own the rule.
   *
   * @param body the decoded request body
   * @returns the rendered greeting and the time it was rendered at
   * @throws RouterError when the body carries no name
   */
  @POST()
  @ApiOperation({summary: "Greet a name", operationId: "greetOverHttp"})
  @ApiResponse({status: 200, description: "greeted"})
  async greet(@Body({type: GreetBody, required: true}) body: GreetBody): Promise<{message: string; greeted_at: string}> {
    const name = (body?.name ?? "").trim();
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
  @ApiQuery({name: "name", type: String, description: "the name to look up", required: true})
  @ApiResponse({status: 200, description: "the count"})
  count(@ResolvedRoute() route: IResolvedRoute): {count: number} {
    const name = (route?.url?.searchParams?.get("name") ?? "").trim();
    if (name === "") {
      throw new RouterError("name is required", 400);
    }
    return {count: this.greeting.count(name)};
  }
}
