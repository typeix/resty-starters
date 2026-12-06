/**
 * Cache-busting version for the stylesheet.
 *
 * The value is the file's modification time in milliseconds, so editing
 * `public/chat.css` changes `?v=` by itself and a browser that cached the old copy
 * fetches the new one. That matters here because the design is ported from
 * `demo.html`: a stale stylesheet makes a fix look broken.
 *
 * A failed stat is not an error for a page render — the stylesheet is fetched by
 * the browser afterwards, and a missing file is a 404 there. Falling back to the
 * boot time keeps the URL stable instead of producing `?v=NaN`.
 */
import {statSync} from "fs";

const FALLBACK = String(Date.now());

export function assetVersion(): string {
  try {
    return String(Math.floor(statSync("public/chat.css").mtimeMs));
  } catch {
    return FALLBACK;
  }
}
