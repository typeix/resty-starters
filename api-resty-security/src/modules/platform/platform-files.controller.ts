import {Controller, GET, PathParam} from "@typeix/resty";
import {CurrentIdentity, Identity} from "@typeix/resty-security";
import {ApiBearerAuth, ApiHeader, ApiOperation, ApiParam, ApiResponse, ApiTags} from "@typeix/resty-swagger";

@ApiTags("platform")
@Controller({path: "/api"})
export class ApiKeyController {

  @GET("catalog")
  @ApiOperation({
    summary: "Static API key, no identity required",
    description: [
      "`.match(\"/api/**\", \"header('x-api-key') == 'secret-key'\")`.",
      "The rule reads the header directly, so no authenticator and no identity are involved."
    ].join(" ")
  })
  @ApiHeader({name: "x-api-key", description: "static key checked by the rule", example: "secret-key"})
  @ApiResponse({status: 200, description: "catalog"})
  @ApiResponse({status: 401, description: "missing or wrong key"})
  catalog(@CurrentIdentity() who: Identity): Record<string, any> {
    return {
      catalog: ["widget", "gadget"],
      caller: who.name,
      authenticated: who.authenticated,
      note: "the key rule does not establish an identity, so the caller is still the guest"
    };
  }
}

@ApiTags("platform")
@Controller({path: "/files"})
export class FilesController {

  @GET("private/<path:([\\s\\S]+)>")
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Private files, administrator only",
    description: "`.match(\"/files/private/**\", \"inGrant('ADMIN')\")` is declared before the general file rule."
  })
  @ApiParam({name: "path", type: String, example: "reports/q4.pdf"})
  @ApiResponse({status: 200, description: "file descriptor"})
  privateFile(@PathParam("path") path: string): Record<string, any> {
    return {path, visibility: "private"};
  }

  @GET("<path:([\\s\\S]+)>")
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Read a file with a multi-segment path",
    description: [
      "`.match(\"/files/<path:([\\\\s\\\\S]+)>\", \"may('file:read')\")` uses an inline pattern",
      "so the rule covers `/files/a/b/c.txt` exactly like the router does."
    ].join(" ")
  })
  @ApiParam({name: "path", type: String, example: "manuals/start.md"})
  @ApiResponse({status: 200, description: "file descriptor"})
  file(@PathParam("path") path: string, @CurrentIdentity() who: Identity): Record<string, any> {
    return {path, visibility: "public", caller: who.name};
  }
}
