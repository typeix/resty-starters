import {Controller, Inject, GET} from "@typeix/resty";
import {ApiOperation, ApiResponse, ApiTags} from "@typeix/resty-swagger";
import {UserService} from "~/services/user.service";
import {User} from "~/data/user.entity";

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
