import {Controller, GET} from "@typeix/resty";
import {CurrentIdentity, Identity} from "@typeix/resty-security";
import {ApiOperation, ApiResponse, ApiTags} from "@typeix/resty-swagger";

@ApiTags("public")
@Controller({path: "/public"})
export class PublicController {

  @GET("info")
  @ApiOperation({
    summary: "Anonymous access that still reads request information",
    description: [
      "The rule is `guest() and identity.tenant == 'public'`.",
      "`guestFactory` attaches `tenant: \"public\"` to the guest identity,",
      "so an open route can still match on an attribute."
    ].join(" ")
  })
  @ApiResponse({status: 200, description: "public payload"})
  @ApiResponse({status: 401, description: "not a guest"})
  info(@CurrentIdentity() who: Identity): Record<string, any> {
    return {
      message: "public feed",
      caller: who.name,
      authenticated: who.authenticated,
      tenant: who.attributes?.tenant,
      who
    };
  }
}
