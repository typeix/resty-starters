/**
 * HTTP side of the starter.
 *
 * Only a health route lives here; the domain surface is the GraphQL endpoint in
 * `UserResolver`. Keeping the two separate shows that one application can serve
 * both without a second module graph.
 */

import {Controller, Inject, GET} from "@typeix/resty";
import {ApiOperation, ApiResponse} from "@typeix/resty-swagger";
import {AppService} from "@app/app.service";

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
