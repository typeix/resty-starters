/**
 * Admin pages, plus controller level error mapping.
 *
 * The index action is plain text; the point of the module is `@OnError("(.*)")`, which
 * catches a thrown `RouterError` for every action of this controller and turns it into
 * the handler's own text instead of the framework error page. The two throw routes
 * exist only to show that the one handler catches every error raised in here.
 */

import {Controller, GET, Inject, OnError, RouterError} from "@typeix/resty";
import {ApiOperation, ApiResponse, ApiTags} from "@typeix/resty-swagger";
import {ServerResponse} from "http";

/**
 * Controller example
 * @constructor
 * @function
 * @name AdminHomeController
 *
 * @description
 * Define controller, assign action and inject your services.
 * Each request create new instance of controller, your Injected type is injected by top level injector if is not defined
 * as local instance as providers to this controllers
 */
@ApiTags("admin")
@Controller({
  path: "/",
  providers: [] // type of local instances within new request since controller is instanciated on each request
})
export class AdminHomeController {

  @Inject() response: ServerResponse;

  /**
   * Error Handler pattern that matches all errors in this controller
   * @param error
   */
  @OnError("(.*)")
  actionError(@Inject(RouterError) error: RouterError) {
    return "ADMIN -> ERROR -> " + error.getCode() + " : " + error.getMessage();
  }

  /**
   * Manually simulate error which is forwarded to previous route
   */
  @GET("fire")
  @ApiOperation({summary: "Throw a 500 error, handled by the controller @OnError", operationId: "getAdminFire"})
  @ApiResponse({status: 200, description: "handled error text", contentType: "text/plain", schema: {type: "string"}})
  actionThrowError() {
    throw new RouterError("FIRE", 500);
  }

  /**
   * Manually simulate error which is forwarded to previous route
   */
  @GET("throw")
  @ApiOperation({summary: "Throw a second 500 error, handled by the controller @OnError", operationId: "getAdminThrow"})
  @ApiResponse({status: 200, description: "handled error text", contentType: "text/plain", schema: {type: "string"}})
  actionThrowSecondError() {
    throw new RouterError("THROW", 500);
  }

  /**
   * Admin index action
   */
  @GET()
  @ApiOperation({summary: "Admin index", operationId: "getAdminIndex"})
  @ApiResponse({status: 200, description: "plain text response", contentType: "text/plain"})
  actionIndex(): string {
    return "GET actionIndex: admin module";
  }
}
