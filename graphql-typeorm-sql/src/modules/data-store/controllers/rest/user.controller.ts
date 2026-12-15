/**
 * REST surface for users.
 *
 * Two write routes with the same shape but different transaction handling:
 * `POST /users` runs inside `@Transactional(User)`, `POST /users-default-transaction`
 * goes through the service with no explicit transaction. Comparing them is the
 * point — the interceptor is application code, not framework magic.
 *
 * `@Inject() repository: Repository<User>` resolves to the repository bound to the
 * request's query runner, because `TransactionalInterceptor` overrides that token
 * in the request scope.
 */

import {Controller, GET, Inject, POST} from "@typeix/resty";
import {ApiOperation, ApiResponse, ApiTags} from "@typeix/resty-swagger";
import {Transactional} from "@app/modules/data-store/transactional.interceptor";
import {User} from "@app/modules/data-store/entity/user.entity";
import {Repository} from "typeorm";
import {UserService} from "@app/modules/data-store/services/user.service";

@ApiTags("users")
@Controller({
  path: "/"
})
export class UserController {

  @Inject() userService: UserService;

  @GET("users")
  @ApiOperation({summary: "List users", operationId: "getUsers"})
  @ApiResponse({status: 200, type: User, isArray: true})
  async users(): Promise<Array<User>> {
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
}
