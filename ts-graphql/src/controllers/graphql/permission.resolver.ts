/**
 * GraphQL query root for permissions.
 *
 * `@Resolver()` carries no parent type, so the class contributes root fields
 * only. The thunk in `@Query(() => [Permission])` is mandatory: TypeScript
 * reflects `Array<Permission>` as `Array`, and the schema builder rejects a bare
 * `Array` because the element type is erased at runtime.
 */

import {Inject, Injectable} from "@typeix/resty";
import {Query, Resolver} from "@typeix/resty-graphql";
import {PermissionService} from "@app/services/permission.service";
import {Permission} from "@app/data/permission.entity";

@Injectable()
@Resolver()
export class PermissionResolver {

  @Inject() private permissionService: PermissionService;

  @Query(() => [Permission])
  permissions(): Array<Permission> {
    return this.permissionService.find();
  }
}
