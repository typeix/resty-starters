import {CreateProvider, Inject, Injectable, InterceptedRequest, Logger, RequestInterceptor} from "@typeix/resty";
import Busboy = require("busboy");
import * as fs from "fs";
import * as path from "path";
import * as fse from "fs-extra";
import {IncomingMessage, ServerResponse} from "http";

/**
 * @constructor
 * @function
 * @name FileUploadInterceptor
 *
 * @description
 * File upload
 */
@Injectable()
export class FileUploadInterceptor implements RequestInterceptor {
  @Inject() logger: Logger;
  @CreateProvider({
    provide: Busboy,
    useFactory: (request) => {
      if (request.method === "POST") {
        return Busboy({headers: request.headers});
      }
    },
    providers: [IncomingMessage]
  }) parser: NodeJS.WritableStream;

  async invoke(method: InterceptedRequest): Promise<any> {
    const request = method.request;
    if (request.method === "POST") {
      const saveDir = process.cwd() + method.args.uploadPath;
      await fse.ensureDir(saveDir);
      return new Promise(resolve => {
        this.parser.on("file", (fieldName, file, info) => {
          this.logger.debug(`File [${fieldName}, ${info.filename}, ${info.encoding}, ${info.mimeType}] stream in process`);
          const savePath = path.join(saveDir, path.basename(info.filename));
          file.pipe(fs.createWriteStream(savePath));
        });
        this.parser.on("close", () => {
          const response = <ServerResponse>method.response;
          response.writeHead(303, {
            "Connection": "close",
            "Location": method.route.path + "?isUploaded=true"
          });
          response.end();
          resolve("UPLOADED");
        });
        request.pipe(this.parser);
      });
    }
  }

}
