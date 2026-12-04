import {Controller, Inject, GET} from "@typeix/resty";
import {ApiOperation, ApiResponse, ApiTags} from "@typeix/resty-swagger";
import {Permission} from "~/data/permission.entity";
import {PermissionService} from "~/services/permission.service";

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
