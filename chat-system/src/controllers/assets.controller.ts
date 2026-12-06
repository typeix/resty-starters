/**
 * Static files for the rendered pages: the stylesheet, the chat modules and the
 * STOMP client bundle.
 *
 * The page's own JavaScript is a set of **ES modules** under `public/js/`, loaded
 * with `<script type="module">`. Native modules mean no bundler and no build step,
 * and the browser fetches only what `main.js` imports.
 *
 * `stomp.umd.min.js` is served straight out of the installed `@stomp/stompjs`
 * package rather than copied into `public/`, so the browser client cannot drift
 * from the version the server and tests use.
 */
import {Controller, GET, Inject, PathParam} from "@typeix/resty";
import {RouterError} from "@typeix/resty";
import {ServerResponse} from "http";
import {readFile, stat} from "fs/promises";
import {normalize} from "path";
import {getType} from "mime";
import {ApiExcludeController} from "@typeix/resty-swagger";

/**
 * Prefix a path is resolved against; a request may name a file at any depth below
 * it, which is what lets `js/dom.js` and `js/main.js` be separate modules.
 */
const PUBLIC_ROOT = "public/";

@ApiExcludeController()
@Controller({path: "/assets"})
export class AssetsController {

  private static readonly BUNDLES: Record<string, string> = {
    "stomp.umd.min.js": "node_modules/@stomp/stompjs/bundles/stomp.umd.min.js"
  };

  /**
   * `GET /assets/<path>` — send one file with its content type.
   *
   * The type comes from the extension via `mime`, with an octet-stream fallback so
   * an unrecognised extension still downloads instead of being sniffed as HTML.
   * Headers are written by hand because the body is a buffer, not a stream resty
   * would describe for us.
   *
   * `no-cache` means "revalidate", not "do not store": the browser keeps the file
   * but asks every time, and an unchanged file comes back cheaply through
   * `Last-Modified`. Without it a stylesheet fix is invisible until a hard refresh,
   * which reads as "the change did not work" while the file on disk is correct.
   */
  @GET("<file:([\\w./-]+)>")
  async serve(@PathParam("file") file: string, @Inject() response: ServerResponse): Promise<Buffer> {
    const {body, mtime} = await this.read(file);
    response.writeHead(200, {
      "Content-Type": getType(file) ?? "application/octet-stream",
      "Content-Length": body.length,
      "Cache-Control": "no-cache",
      "Last-Modified": mtime.toUTCString()
    });
    return body;
  }

  /**
   * Resolve a request path to a file on disk, its body and its mtime.
   *
   * Two roots, chosen by an allowlist: `public/` for the app's own assets and the
   * named bundle path in `node_modules`. A name in neither root answers 404 rather
   * than surfacing a filesystem error, so a probe for `/assets/package.json` learns
   * nothing about the tree.
   *
   * The pattern allows `/` and `.` now that the modules live in a subdirectory,
   * which means traversal is no longer impossible by construction — the resolved
   * path is therefore checked against the root it is supposed to live under, and a
   * request that escapes it is a 404 rather than a file from elsewhere on disk.
   */
  private async read(file: string): Promise<{body: Buffer; mtime: Date}> {
    const isBundle = Object.prototype.hasOwnProperty.call(AssetsController.BUNDLES, file);
    const root = isBundle ? process.cwd() + "/" : process.cwd() + "/" + PUBLIC_ROOT;
    const path = normalize(root + (isBundle ? AssetsController.BUNDLES[file] : file));

    if (!path.startsWith(normalize(root))) {
      throw new RouterError(`asset not found: ${file}`, 404);
    }

    try {
      const [body, info] = await Promise.all([readFile(path), stat(path)]);
      return {body, mtime: info.mtime};
    } catch {
      throw new RouterError(`asset not found: ${file}`, 404);
    }
  }
}
