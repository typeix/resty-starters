/**
 * HTTP side of the starter.
 *
 * One health route so the HTTP router, the OpenAPI document and the socket
 * endpoint can be exercised from the same process. The socket controller is a
 * sibling in `AppModule`, not a child of this one.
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
