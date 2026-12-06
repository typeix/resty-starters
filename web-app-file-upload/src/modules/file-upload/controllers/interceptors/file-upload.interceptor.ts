/**
 * Request interceptor that streams a multipart upload to disk.
 *
 * Busboy is built per request from the incoming headers (a `useFactory` provider that
 * returns nothing for GET, so the parser is only created when there is a body to read)
 * and the request stream is piped into it — the file is never buffered in memory, so a
 * large upload costs a pipe and a write stream rather than a growing buffer.
 *
 * The stored name is `path.basename(info.filename)` before it is joined to `uploadPath`:
 * a client is free to send `../../etc/passwd` as a filename, and dropping the directory
 * part keeps every write inside the configured directory.
 *
 * The 303 is written from busboy's `close` event, i.e. once the last part has been read,
 * so the browser is sent back to the form only after the body was consumed.
 */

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

  /**
   * @function
   * @name FileUploadInterceptor#invoke
   *
   * @description
   * Saves the multipart body and redirects on POST, leaves other verbs to the action
   * @param method
   * @returns {Promise<any>}
   */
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
