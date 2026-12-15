/**
 * Routes of the starter.
 *
 * `getUsers()` hands the service promise back to resty, which awaits and
 * serialises it, so no handler here touches the response object.
 *
 * The two POST routes differ only in transaction handling: `createUser` receives a
 * repository bound to the request's query runner from `@Transactional`, while
 * `createUserWithDefaultTransactionLevel` lets the service save and commit on its
 * own.
 */

import {Controller, Inject, GET, POST} from "@typeix/resty";
import {ApiOperation, ApiResponse, ApiTags} from "@typeix/resty-swagger";
import {AppService} from "@app/app.service";
import {User} from "@app/modules/data-store/entity/user.entity";
import {Transactional} from "@app/modules/data-store/transactional.interceptor";
import {UserService} from "@app/modules/data-store/services/user.service";
import {Repository} from "typeorm";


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
  @ApiOperation({summary: "Create a user inside a transaction", operationId: "createUser"})
  @ApiResponse({status: 200, type: User})
  @Transactional(User)
  createUser(@Inject() repository: Repository<User>) {
    const user = new User();
    user.age = 100;
    user.firstName = "Igor";
    user.lastName = "Surname";
    return repository.save(user);
  }

  @POST("users-default-transaction")
  @ApiOperation({summary: "Create a user with the default transaction level", operationId: "createUserDefaultTransaction"})
  @ApiResponse({status: 200, type: User})
  createUserWithDefaultTransactionLevel() {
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
