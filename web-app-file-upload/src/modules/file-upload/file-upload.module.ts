/**
 * Feature module mounted under `/file`.
 *
 * Again the module `path` supplies the prefix: the controller declares
 * `@Controller({path: "/"})` and its single action answers on `/file/upload` for both
 * GET and POST. Keeping the page and its upload interceptor in one module means the
 * multipart plumbing, and the `public/upload` destination, stay out of the root module.
 */

import {Module} from "@typeix/resty";
import {FileUploadController} from "@app/modules/file-upload/controllers/file-upload.controller";


/**
 * @constructor
 * @function
 * @name FileUploadModule
 *
 * @description
 * Registers the upload controller under the `/file` prefix
 */
@Module({
  path: "/file",
  providers: [],
  controllers: [FileUploadController]
})
export class FileUploadModule {

}
