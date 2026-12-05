import {Controller, GET} from "@typeix/resty";
import {CurrentIdentity, Identity} from "@typeix/resty-security";
import {ApiBearerAuth, ApiOperation, ApiResponse, ApiTags} from "@typeix/resty-swagger";

@ApiTags("admin")
@Controller({path: "/admin"})
export class AdminController {

  @GET("stats")
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Administrator only",
    description: "Matched by `.match(\"/admin/**\", \"inGrant('ADMIN')\")`."
  })
  @ApiResponse({status: 200, description: "statistics"})
  @ApiResponse({status: 403, description: "not an administrator"})
  stats(@CurrentIdentity() who: Identity): Record<string, any> {
    return {caller: who.name, users: 3, articles: 2, uptime: Math.round(process.uptime())};
  }
}
