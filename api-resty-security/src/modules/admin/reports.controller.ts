import {Controller, GET} from "@typeix/resty";
import {CurrentIdentity, Identity} from "@typeix/resty-security";
import {ApiBearerAuth, ApiOperation, ApiResponse, ApiTags} from "@typeix/resty-swagger";

@ApiTags("admin")
@Controller({path: "/reports"})
export class ReportsController {

  @GET("summary")
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Administrator or auditor",
    description: "`.match(\"/reports/**\", \"inAnyGrant('ADMIN','AUDITOR')\")`, the any-of form."
  })
  @ApiResponse({status: 200, description: "report"})
  @ApiResponse({status: 403, description: "neither administrator nor auditor"})
  summary(@CurrentIdentity() who: Identity): Record<string, any> {
    return {caller: who.name, period: "2026-12", articles: 2, published: 1};
  }
}
