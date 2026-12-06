import {RouterError} from "@typeix/resty";
import {Readable} from "stream";

function readAll(stream: Readable): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Array<Buffer> = [];
    stream.on("data", (chunk: Buffer) => chunks.push(chunk));
    stream.on("end", () => resolve(Buffer.concat(chunks)));
    stream.on("error", reject);
  });
}

/**
 * Read and parse a JSON request body.
 *
 * resty hands the handler the raw stream, so parsing lives here instead of in
 * every `POST`. An empty body is `{}` rather than an error, because a route like
 * `POST /threads/<id>/members` may legitimately be sent with nothing in it.
 */
export async function readJsonBody<T = Record<string, any>>(request: Readable): Promise<T> {
  const raw = await readAll(request);
  if (!raw.length) {
    return {} as T;
  }
  let value: any;
  try {
    value = JSON.parse(raw.toString("utf8"));
  } catch {
    throw new RouterError("request body is not valid JSON", 400);
  }
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new RouterError("request body must be a JSON object", 400);
  }
  return value as T;
}
