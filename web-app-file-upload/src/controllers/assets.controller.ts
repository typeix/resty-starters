/**
 * Serves the static files of the `public` directory at the site root.
 *
 * Mounted at `/` because the paths browsers request are `/favicon.ico` and
 * `/assets/<file>`, not `/assets/favicon.ico`; the wildcard segment is handed to
 * `AssetsLoaderService` and the type is taken from the extension at request time.
 *
 * `@Produces` only matters for the favicon: the wildcard action overrides the header
 * per request, since one route serves images, css and anything else in `public`.
 */

import {AssetsLoaderService} from "@app/components/assets-loader.service";
import {
  Inject,
  Produces,
  Controller, GET, PathParam
} from "@typeix/resty";
import {ApiOperation, ApiParam, ApiResponse, ApiTags} from "@typeix/resty-swagger";
import {getType} from "mime";
import {ServerResponse} from "http";
/**
 * Controller example
 * @constructor
 * @function
 * @name AssetsController
 *
 * @description
 * Define controller, assign action and inject your services.
 * Each request create new instance of controller, your Injected Type is injected by top level injector if is not defined
 * as local instance as providers to this controllers
 *
 * Controllers can be Inherited by thy don't necessary need's to be inherited
 */
@ApiTags("assets")
@Controller({
  path: "/",
  providers: [] // type of local instances within new request since controller is instanciated on each request
})
export class AssetsController {

  @Inject() assetLoader: AssetsLoaderService;
  @Inject() response: ServerResponse;
  /**
   * @function
   * @name fileLoadAction
   *
   * @description
   * This action loads file from disk
   * \@Produces("image/x-icon") -> content type header
   */
  @Produces("image/x-icon")
  @GET("favicon.ico")
  @ApiOperation({
    summary: "Serve the site favicon",
    description: [
      "Delegates to the asset action, which derives the content type from the served file,",
      "so the response is documented as a binary payload."
    ].join(" "),
    operationId: "getFavicon"
  })
  @ApiResponse({status: 200, description: "icon file", type: Buffer, contentType: "application/octet-stream"})
  faviconLoader() {
    return this.fileLoadAction("favicon.png");
  }

  /**
   * @function
   * @name fileLoadAction
   *
   * @description
   * This action loads file from disk
   *
   */
  @GET("assets/<file:(.*)>")
  @ApiOperation({
    summary: "Serve a file from the public assets directory",
    description: [
      "The content type is derived from the file extension at runtime,",
      "so the response is documented as a binary payload."
    ].join(" "),
    operationId: "getAsset"
  })
  @ApiParam({name: "file", type: String, description: "path inside the public directory", example: "logo.png"})
  @ApiResponse({
    status: 200,
    description: "file content, content type derived from the file extension",
    type: Buffer,
    contentType: "application/octet-stream"
  })
  async fileLoadAction(@PathParam("file") file: string) {
    const loadedFile: Buffer = await this.assetLoader.load(file);
    const type = getType(AssetsLoaderService.publicPath(file));
    this.response.setHeader("Content-Type", type);
    this.response.setHeader("Content-Length", loadedFile.length);
    return loadedFile;
  }
}
