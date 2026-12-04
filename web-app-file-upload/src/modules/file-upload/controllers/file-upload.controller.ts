import {addRequestInterceptor, Controller, GET, IResolvedRoute, POST, ResolvedRoute} from "@typeix/resty";
import {ApiOperation, ApiResponse, ApiTags} from "@typeix/resty-swagger";
import {Render} from "~/components/interceptors/method/render.interceptor";
import {FileUploadInterceptor} from "./interceptors/file-upload.interceptor";

@ApiTags("upload")
@Controller({
  path: "/"
})
export class FileUploadController {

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
