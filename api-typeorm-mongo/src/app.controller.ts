/**
 * Routes of the starter.
 *
 * Three endpoints, deliberately thin: the controller translates HTTP into a
 * `UserService` call and never touches the driver. `@ApiOperation` and
 * `@ApiResponse` are the only additions compared to the bare framework, and they
 * are what `/docs` renders later.
 */

import {Controller, Inject, GET, POST} from "@typeix/resty";
import {ApiOperation, ApiResponse, ApiTags} from "@typeix/resty-swagger";
import {AppService} from "@app/app.service";
import {User} from "@app/modules/data-store/entity/user.entity";
import {UserService} from "@app/modules/data-store/services/user.service";


@ApiTags("app")
@Controller({
  path: "/",
  providers: [],
  interceptors: []
})
export class AppController {

  @Inject() appService: AppService;
  @Inject() userService: UserService;

  @GET("users")
  @ApiOperation({summary: "List users", operationId: "getUsers"})
  @ApiResponse({status: 200, type: User, isArray: true})
  getUsers() {
    return this.userService.find();
  }

  @POST("users")
  @ApiOperation({summary: "Create a user", operationId: "createUser"})
  @ApiResponse({status: 200, type: User})
  createUser() {
    const user = new User();
    user.age = 100;
    user.firstName = "Igor";
    user.lastName = "Surname";
    return this.userService.save(user);
  }

  @GET()
  @ApiOperation({summary: "Health check", operationId: "getHello"})
  @ApiResponse({status: 200, description: "Hello world", contentType: "text/plain"})
  getHello(): string {
    return this.appService.getHello();
  }
}
