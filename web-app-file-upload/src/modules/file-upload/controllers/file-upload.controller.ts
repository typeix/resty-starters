/**
 * Renders the upload form and receives the uploaded file.
 *
 * One action serves both verbs on purpose: GET renders `file_upload.hbs`, POST is
 * handled by `FileUploadInterceptor` before the action runs, which saves the file and
 * answers with a 303 back to the same path. Sharing the action keeps the form and its
 * target in one place, and the redirect query is what lets the page report the previous
 * upload instead of needing session state.
 */

import {addRequestInterceptor, Controller, GET, IResolvedRoute, POST, ResolvedRoute} from "@typeix/resty";
import {ApiOperation, ApiResponse, ApiTags} from "@typeix/resty-swagger";
import {Render} from "@app/components/interceptors/method/render.interceptor";
import {FileUploadInterceptor} from "@app/modules/file-upload/controllers/interceptors/file-upload.interceptor";

/**
 * @constructor
 * @function
 * @name FileUploadController
 *
 * @description
 * Upload page of the starter, reachable at `/file/upload` through `FileUploadModule`
 */
@ApiTags("upload")
@Controller({
  path: "/"
})
export class FileUploadController {

  /**
   * @function
   * @name FileUploadController#actionUploadFile
   *
   * @description
   * Supplies the template data for both verbs; `isUploaded` is read from the redirect
   * query so the page can confirm the POST that just happened
   * @param route
   */
  @GET("/upload")
  @POST("/upload")
  @Render("file_upload")
  @addRequestInterceptor(FileUploadInterceptor, {uploadPath: "/public/upload/"})
  @ApiOperation({
    summary: "Render the upload page and receive a file",
    description: [
      "GET renders the form.",
      "POST consumes multipart/form-data with a single file field and answers with a 303 redirect",
      "to the same path with isUploaded=true.",
      "Both verbs share one action, so the request body is described here instead of a requestBody",
      "entry: resty-swagger derives the media type from the schema and multipart/form-data is not",
      "expressible through the current body options."
    ].join(" ")
  })
  @ApiResponse({status: 200, description: "rendered upload form", contentType: "text/html", schema: {type: "string"}})
  actionUploadFile(@ResolvedRoute() route: IResolvedRoute) {
    return {
      title: "File Upload example",
      message: "Magic is here",
      isUploaded: route.url.searchParams.get("isUploaded")
    };
  }

}
