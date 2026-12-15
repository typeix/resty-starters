/**
 * REST endpoint listing every permission.
 *
 * Thin on purpose: resty serialises the returned array, so the handler never
 * touches a response object. `@ApiResponse({type: Permission, isArray: true})` is
 * what emits `items: {$ref: ...}` into `/docs`; without `isArray` the documented
 * body would be a single `Permission`.
 */

import {Controller, Inject, GET} from "@typeix/resty";
import {ApiOperation, ApiResponse, ApiTags} from "@typeix/resty-swagger";
import {Permission} from "@app/data/permission.entity";
import {PermissionService} from "@app/services/permission.service";

@ApiTags("permissions")
@Controller({
  path: "/permissions",
  providers: [],
  interceptors: []
})
export class PermissionController {

  @Inject() private permissionService: PermissionService;

  @GET()
  @ApiOperation({summary: "List permissions", operationId: "getPermissions"})
  @ApiResponse({status: 200, type: Permission, isArray: true})
  permissions(): Array<Permission> {
    return this.permissionService.find();
  }
}
