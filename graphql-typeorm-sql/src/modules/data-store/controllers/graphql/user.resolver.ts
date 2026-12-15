/**
 * GraphQL surface for users.
 *
 * The resolver declares no type binding (`@Resolver()`): `users` is a root query,
 * not a field of another type, so there is no parent to bind to.
 *
 * `@Query(() => [User])` needs the explicit thunk because the method is `async` —
 * the reflected design type of an `async` method is `Promise`, which carries no
 * element type, so without the thunk the field type cannot be resolved.
 *
 * This class is registered as a **provider**: `pipeGraphQL` scans the module
 * graph for resolver metadata, so a resolver declared in an imported feature
 * module is part of the schema. The scanner collects from `providers` **and**
 * `controllers`, so either list works — `providers` is the honest choice because
 * a resolver is not a route.
 */

import {Inject, Injectable} from "@typeix/resty";
import {Query, Resolver} from "@typeix/resty-graphql";
import {User} from "@app/modules/data-store/entity/user.entity";
import {UserService} from "@app/modules/data-store/services/user.service";

@Injectable()
@Resolver()
export class UserResolver {
  @Inject() userService: UserService;

  @Query(() => [User])
  async users(): Promise<Array<User>> {
    return await this.userService.find();
  }
}
