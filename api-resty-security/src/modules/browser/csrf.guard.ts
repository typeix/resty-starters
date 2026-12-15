/**
 * CSRF for the browser routes, applied inside the handler.
 *
 * **Why this is not a request interceptor.** `@Controller({interceptors})` is
 * the obvious place for it, and it silently does nothing in this application.
 * `createRouteHandler` composes the global chain *and* the controller
 * interceptors into one `Executor`, whose `execute` walks the steps in order and
 * **returns as soon as a step yields a defined value**. The global `GuardChain`
 * is step 0 and returns the handler's result, so every interceptor after it is
 * skipped — verified against 9.4.0 with a two-interceptor probe
 * (`["global", "handler"]`, the controller interceptor never ran). A
 * method-level interceptor is appended to the same list and is skipped the same
 * way.
 *
 * That leaves the handler itself as the only composition point, so the check is
 * a request-scoped provider the controller calls first. It is request scoped
 * because it reads the per-request injector; a module-level provider would be a
 * singleton and would see another request's headers.
 *
 * **Why not the global `csrf` option of `@SecurityConfiguration`.** That applies
 * to every state-changing route, including the Bearer-token ones. Bearer tokens
 * are not CSRF-able — a cross-site page cannot set an `Authorization` header —
 * so enabling it globally would break every `curl` example in the README and the
 * login flow without closing a hole.
 */

import {getRequest, getResponse, Inject, Injectable, Injector, RouterError} from "@typeix/resty";
import {
  csrfCookieHeader,
  csrfTokenOf,
  DEFAULT_CSRF_METHODS,
  parseCookies,
  verifyCsrf
} from "@typeix/resty-security";
import {csrfPolicy} from "@app/browser-policy";

/** Response header carrying the token, so a client can echo it without parsing the cookie. */
export const CSRF_TOKEN_HEADER = "x-csrf-token";

/** The parts of a request this guard reads: everything `verifyCsrf` needs. */
export interface CsrfRequest {
  /** request headers, for `cookie`, `origin`, `referer`, `host` and the token header */
  headers: Record<string, any>;
  /** request method, defaulting to `GET` */
  method?: string;
}

/** The parts of a response this guard writes: a header bag. */
export interface CsrfResponse {
  /** write one response header */
  setHeader(name: string, value: string): void;
}

/**
 * Read a header without depending on its casing.
 *
 * Node lowercases incoming header names, but a hand-built request in a test or a
 * proxy that preserves casing does not, so the lookup cannot assume it.
 *
 * @param headers request headers
 * @param name lower-case header name
 * @returns the first value, or undefined when absent
 */
function readHeader(headers: Record<string, any>, name: string): string | undefined {
  const wanted = name.toLowerCase();
  for (const [key, value] of Object.entries(headers ?? {})) {
    if (key.toLowerCase() !== wanted) {
      continue;
    }
    return Array.isArray(value) ? String(value[0]) : value === undefined ? undefined : String(value);
  }
  return undefined;
}

@Injectable()
export class CsrfGuard {

  /** The per-request injector, which is what binds a request and a response to this instance. */
  @Inject() private injector: Injector;

  /**
   * Apply the policy to the current request.
   *
   * Safe methods get a token, state-changing ones must already carry a matching
   * one. Dispatching on the verb rather than on which handler called it means a
   * route added later cannot forget the *check* — it can only forget the call,
   * which is why both handlers below open with `apply()`.
   *
   * @throws RouterError 403 when a state-changing request fails the check
   */
  apply(): void {
    const request = getRequest(this.injector) as unknown as CsrfRequest;
    const response = getResponse(this.injector) as unknown as CsrfResponse;
    const verb = (request.method ?? "GET").toUpperCase();
    if ((csrfPolicy.methods ?? DEFAULT_CSRF_METHODS).includes(verb)) {
      this.assert(request);
      return;
    }
    this.issue(request, response);
  }

  /**
   * Hand out the token, reusing the one the client already holds.
   *
   * The cookie is only rewritten when the client has no usable token: rotating
   * it on every page load would invalidate the token another open tab is
   * holding. The value is mirrored into `x-csrf-token` so a client can echo it
   * without parsing `set-cookie`; the cookie itself stays readable by script,
   * which a double-submit token requires.
   *
   * @param request the request, for its cookies
   * @param response the response to write `set-cookie` and `x-csrf-token` to
   * @returns the token the client should present on the next write
   */
  issue(request: CsrfRequest, response: CsrfResponse): string {
    const cookies = parseCookies(readHeader(request.headers, "cookie"));
    const {token, issued} = csrfTokenOf(csrfPolicy, cookies);
    if (issued) {
      response.setHeader("set-cookie", csrfCookieHeader(csrfPolicy, token));
    }
    response.setHeader(CSRF_TOKEN_HEADER, token);
    return token;
  }

  /**
   * Refuse a state-changing request that did not come from our own page.
   *
   * Order is the package's: origin first, then the token, because a cross-site
   * form post carries no token at all and reporting "missing token" would hide
   * the real reason. A `RouterError` is what makes the refusal reachable at all:
   * the global chain catches it and turns it into the response status, whereas a
   * bare `Error` would be re-dispatched to the error route.
   *
   * @param request the request to verify
   * @throws RouterError 403 with the reason in the message
   */
  assert(request: CsrfRequest): void {
    const cookies = parseCookies(readHeader(request.headers, "cookie"));
    const verdict = verifyCsrf(csrfPolicy, {headers: request.headers, method: request.method}, cookies);
    if (!verdict.ok) {
      throw new RouterError(`Forbidden: ${verdict.reason}`, 403);
    }
  }
}
