import {Controller, GET, PathParam} from "@typeix/resty";
import {CurrentIdentity, Identity} from "@typeix/resty-security";
import {ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags} from "@typeix/resty-swagger";

@ApiTags("tenants")
@Controller({path: "/t"})
export class TenantController {

  @GET("<tenant>/public/info")
  @ApiOperation({
    summary: "Tenant-scoped public route",
    description: "`.match(\"/t/<tenant>/public/**\", \"allow()\")`, declared before the tenant rule so it wins."
  })
  @ApiParam({name: "tenant", type: String, example: "acme"})
  @ApiResponse({status: 200, description: "tenant banner"})
  banner(@PathParam("tenant") tenant: string): Record<string, any> {
    return {tenant, banner: `Welcome to ${tenant}`};
  }

  @GET("<tenant>/profile")
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Read your own tenant profile only",
    description: "`.match(\"/t/<tenant>/**\", \"#tenant == identity.tenant\")` compares the route parameter with the claim."
  })
  @ApiParam({name: "tenant", type: String, example: "acme"})
  @ApiResponse({status: 200, description: "profile"})
  @ApiResponse({status: 403, description: "another tenant"})
  profile(
    @PathParam("tenant") tenant: string,
    @CurrentIdentity() who: Identity
  ): Record<string, any> {
    return {
      tenant,
      caller: who.name,
      email: who.attributes?.email,
      grants: who.grants
    };
  }
}
