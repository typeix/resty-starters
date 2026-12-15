/**
 * HTTP side of the starter.
 *
 * One health route, so the Engine.IO endpoint on `/socket.io` and the plain
 * HTTP route can be checked from the same process.
 */

import {Controller, Inject, GET} from "@typeix/resty";
import {ApiOperation, ApiResponse, ApiTags} from "@typeix/resty-swagger";
import {AppService} from "@app/app.service";

@ApiTags("app")
@Controller({
  path: "/",
  providers: [],
  interceptors: []
})
export class AppController {

  @Inject() appService: AppService;

  @GET()
  @ApiOperation({summary: "Health check", operationId: "getHello"})
  @ApiResponse({status: 200, description: "Hello world", contentType: "text/plain"})
  getHello(): string {
    return this.appService.getHello();
  }
}
