import {Inject, Injectable, Logger} from "@typeix/resty";
import {Args, Parent, Query, ResolveField, Resolver} from "@typeix/resty-graphql";
import {UserService} from "~/services/user.service";
import {User} from "~/data/user.entity";
import {LogOutput} from "~/controllers/graphql/logger.interceptor";
import {PermissionService} from "~/services/permission.service";
import {Permission} from "~/data/permission.entity";

@Injectable()
@Resolver(() => User)
export class UserResolver {

  @Inject() private userService: UserService;
  @Inject() private permissionService: PermissionService;
  @Inject() private logger: Logger;

  @Query(() => [User])
  @LogOutput("Logging UserResolver.users")
  users(
    @Args({name: "firstName", type: String, nullable: true}) firstName: string
  ): Array<User> {
    return this.userService.findByName(firstName);
  }

  @ResolveField(() => [Permission])
  @LogOutput("Logging UserResolver.users.permissions")
  permissions(@Parent() user: User): Array<Permission> {
    return this.permissionService.find(user);
  }
}
