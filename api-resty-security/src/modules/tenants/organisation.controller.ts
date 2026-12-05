import {Controller, GET, PathParam} from "@typeix/resty";
import {CurrentIdentity, Identity} from "@typeix/resty-security";
import {ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags} from "@typeix/resty-swagger";

@ApiTags("tenants")
@Controller({path: "/org"})
export class OrganisationController {

  @GET("<org>/settings")
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Organisation settings of your own organisation",
    description: "`.match(\"/org/<org>/**\", \"#org == identity.org\")`, the attribute comparison form."
  })
  @ApiParam({name: "org", type: String, example: "acme"})
  @ApiResponse({status: 200, description: "settings"})
  @ApiResponse({status: 403, description: "another organisation"})
  settings(@PathParam("org") org: string, @CurrentIdentity() who: Identity): Record<string, any> {
    return {
      org,
      caller: who.name,
      retentionDays: 30,
      features: ["articles", "reports"]
    };
  }
}
