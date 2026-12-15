/**
 * GraphQL query and field resolvers for `User`.
 *
 * `@Resolver(() => User)` names the parent object type; `@ResolveField` methods
 * are attached to it, and schema building fails when the thunk is missing.
 * `nullable: true` on `@Args` keeps the filter optional: otherwise the registry
 * wraps `String` in `GraphQLNonNull` and every query must pass `firstName`.
 * `@Parent()` receives the `User` already produced by `users()`, so permissions
 * are resolved per parent rather than eagerly for the whole list.
 *
 * Both methods are wrapped by `LogOutput`, which logs outside the resolver body.
 */

import {Inject, Injectable, Logger} from "@typeix/resty";
import {Args, Parent, Query, ResolveField, Resolver} from "@typeix/resty-graphql";
import {UserService} from "@app/services/user.service";
import {User} from "@app/data/user.entity";
import {LogOutput} from "@app/controllers/graphql/logger.interceptor";
import {PermissionService} from "@app/services/permission.service";
import {Permission} from "@app/data/permission.entity";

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
