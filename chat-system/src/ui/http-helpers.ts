import {IncomingMessage, ServerResponse} from "http";

export const SESSION_COOKIE = "chat_token";

/**
 * Minimal cookie helpers.
 *
 * resty does not parse cookies, and the UI needs exactly one: the JWT that keeps
 * a browser signed in across page loads. Parsing lives here rather than in a
 * dependency because the format is a single `key=value`.
 */
export function readCookie(request: IncomingMessage, name: string = SESSION_COOKIE): string | undefined {
  const header = request.headers.cookie;
  if (!header) {
    return undefined;
  }
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) {
      continue;
    }
    if (part.slice(0, index).trim() === name) {
      return decodeURIComponent(part.slice(index + 1).trim());
    }
  }
  return undefined;
}

/**
 * `HttpOnly` is deliberately **not** set: the browser needs the same token to
 * open the STOMP connection, and STOMP has no cookie channel. The trade-off is
 * documented in the README — a production build would mint a short-lived,
 * scoped STOMP ticket instead of reusing the page token.
 */
export function writeSessionCookie(response: ServerResponse, token: string, maxAgeSeconds = 3600): void {
  response.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAgeSeconds}; SameSite=Lax`
  );
}

export function clearSessionCookie(response: ServerResponse): void {
  response.setHeader("Set-Cookie", `${SESSION_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`);
}

export function redirect(response: ServerResponse, location: string, status = 303): void {
  response.writeHead(status, {Location: location, "Content-Length": 0});
  response.end();
}
