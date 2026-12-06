/**
 * Reads files from the `public` directory.
 *
 * `publicPath` is the only place where a request name becomes a path on disk, and the
 * controller reuses it to derive the content type from the very path it served — one
 * resolution, so the bytes and the `Content-Type` can never disagree.
 *
 * Names arrive straight from a wildcard route segment, so they are passed through
 * `normalize` before being joined to the public directory.
 */

import {readFile} from "fs";
import {normalize} from "path";
import {isDefined, Injectable} from "@typeix/resty";
/**
 * Asset loader service
 * @constructor
 * @function
 * @name AssetsLoaderService
 *
 * @description
 * Load assets from disk
 */
@Injectable()
export class AssetsLoaderService {

  /**
   * Get public path
   * @return {String}
   */
  static publicPath(name: string): string {
    name = normalize(name);
    return normalize(process.cwd() + "/public/" + name);
  }

  /**
   * Load asset from disk
   * @param name
   * @return {Promise<Buffer>}
   */
  async load(name: string): Promise<Buffer> {
    return await <Promise<Buffer>> new Promise(
      (resolve, reject) =>
        readFile(
          AssetsLoaderService.publicPath(name),
          (err, data) => isDefined(err) ? reject(err) : resolve(data)
        )
    );
  }
}
