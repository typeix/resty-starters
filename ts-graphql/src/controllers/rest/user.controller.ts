/**
 * REST endpoint listing every user.
 *
 * The controller and the graphql resolver read the same `UserService`, so both
 * transports expose identical records. `permissions` is not resolved here: it is
 * the entity initialiser `[]`, which keeps the REST payload shape stable while
 * `UserResolver.permissions` fills the field for graphql.
 */

import {Controller, Inject, GET} from "@typeix/resty";
import {ApiOperation, ApiResponse, ApiTags} from "@typeix/resty-swagger";
import {UserService} from "@app/services/user.service";
import {User} from "@app/data/user.entity";

@ApiTags("users")
@Controller({
  path: "/users",
  providers: [],
  interceptors: []
})
export class UserController {

  @Inject() private userService: UserService;

  @GET()
  @ApiOperation({summary: "List users", operationId: "getUsers"})
  @ApiResponse({status: 200, type: User, isArray: true})
  users(): Array<User> {
    return this.userService.find();
  }
}
