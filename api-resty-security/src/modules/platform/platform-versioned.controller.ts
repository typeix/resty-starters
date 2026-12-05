import {Controller, GET, POST, ResolvedRoute, IResolvedRoute} from "@typeix/resty";
import {CurrentIdentity, Identity} from "@typeix/resty-security";
import {ApiBearerAuth, ApiOperation, ApiResponse, ApiTags} from "@typeix/resty-swagger";

@ApiTags("platform")
@Controller({path: "/v2"})
export class VersionedController {

  @GET("articles")
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Version gate by header",
    description: "`.match(\"/v2/**\", \"header('x-api-version') == '2'\")`, satisfied before the identity check."
  })
  @ApiResponse({status: 200, description: "v2 payload"})
  @ApiResponse({status: 401, description: "missing header or identity"})
  articles(): Record<string, any> {
    return {version: 2, articles: [{id: "article-1"}, {id: "article-2"}]};
  }
}

@ApiTags("platform")
@Controller({path: "/search"})
export class SearchController {

  @GET()
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Query string participates in the rule",
    description: [
      "`.match(\"/search\", \"query('admin') != 'true' or inGrant('ADMIN')\")`.",
      "Only the admin branch is gated: `?admin=false` stays reachable for any identified caller."
    ].join(" ")
  })
  @ApiResponse({status: 200, description: "results"})
  @ApiResponse({status: 403, description: "admin query without admin grant"})
  search(
    @ResolvedRoute() route: IResolvedRoute,
    @CurrentIdentity() who: Identity
  ): Record<string, any> {
    const admin = route.url.searchParams.get("admin");
    return {query: "articles", adminMode: admin === "true", caller: who.name, results: 2};
  }
}

@ApiTags("platform")
@Controller({path: "/export"})
export class ExportController {

  @GET()
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Export over GET, any identified caller",
    description: "`.match(\"/export\", \"method != 'POST' or may('export:write')\")`."
  })
  @ApiResponse({status: 200, description: "export"})
  list(): Record<string, any> {
    return {exported: 2, format: "json"};
  }

  @POST()
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Start an export over POST, needs export:write",
    description: "Same pattern, the method restriction decides which branch of the rule applies."
  })
  @ApiResponse({status: 200, description: "queued"})
  @ApiResponse({status: 403, description: "missing export:write"})
  create(@CurrentIdentity() who: Identity): Record<string, any> {
    return {queued: true, by: who.name};
  }
}
