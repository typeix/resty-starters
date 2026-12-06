import {Readable} from "stream";
import {RouterError} from "@typeix/resty";

/**
 * Read a `application/x-www-form-urlencoded` body, which is what a plain HTML
 * form posts. `URLSearchParams` does the parsing, so there is no dependency and
 * no hand-rolled percent-decoding.
 */
export async function readFormBody(request: Readable): Promise<URLSearchParams> {
  const chunks: Array<Buffer> = [];
  for await (const chunk of request) {
    chunks.push(Buffer.from(chunk));
  }
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
}

/** a required, non-empty field from a form */
export function field(form: URLSearchParams, name: string): string {
  const value = (form.get(name) ?? "").trim();
  if (!value) {
    throw new RouterError(`field "${name}" is required`, 400);
  }
  return value;
}
