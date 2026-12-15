/**
 * The browser-facing surface, and the only place in this starter where a cookie
 * is the credential.
 *
 * Every other module authenticates with a Bearer token, which a cross-site
 * attacker cannot forge — so `security-rules.ts` alone is the correct gate
 * there. Here the client holds a `csrf` cookie, which the browser attaches to
 * *any* request a foreign page triggers, so both handlers open with
 * `csrf.apply()`.
 *
 * The check is a call rather than a `@Controller({interceptors})` because a
 * controller interceptor never runs once a global one returns a value — see the
 * comment in `csrf.guard.ts` for the probe that demonstrates it.
 */

import {Controller, GET, Inject, POST} from "@typeix/resty";
import {ApiOperation, ApiResponse, ApiTags} from "@typeix/resty-swagger";
import {BROWSER_ORIGINS} from "@app/browser-policy";
import {CSRF_TOKEN_HEADER, CsrfGuard} from "@app/modules/browser/csrf.guard";

@ApiTags("browser")
@Controller({
  path: "/browser",
  /**
   * Request scoped: `CsrfGuard` reads the per-request injector, so it has to be
   * built from the controller injector rather than a module singleton.
   */
  providers: [CsrfGuard]
})
export class BrowserController {

  @Inject() csrf: CsrfGuard;

  /**
   * Hand out the token.
   *
   * `apply()` is a no-op check on a safe method and issues the cookie plus the
   * `x-csrf-token` header. The body repeats the contract so a client can
   * discover it without reading the source.
   *
   * @returns the cookie name, the header name and the origins that may call
   */
  @GET("page")
  @ApiOperation({
    summary: "Issue a CSRF token for the browser",
    description: [
      "A safe method, so the guard issues the `csrf` cookie and echoes the same",
      "value in `x-csrf-token`. The cookie is readable by script on purpose:",
      "a double-submit token only works if the page can echo it back."
    ].join(" ")
  })
  @ApiResponse({status: 200, description: "token issued in `set-cookie` and `x-csrf-token`"})
  page(): Record<string, any> {
    this.csrf.apply();
    return {
      message: "browser page",
      cookie: "csrf",
      header: CSRF_TOKEN_HEADER,
      origins: BROWSER_ORIGINS,
      next: `POST /browser/submit with the cookie and a matching ${CSRF_TOKEN_HEADER} header`
    };
  }

  /**
   * A state-changing route that only exists to be refused without a token.
   *
   * `apply()` verifies the origin and compares the header against the cookie
   * before anything else runs, so the rest of this method carries no security
   * code.
   *
   * @returns a static acknowledgement
   * @throws RouterError 403 when the origin or the token does not check out
   */
  @POST("submit")
  @ApiOperation({
    summary: "A state-changing route guarded by the CSRF check",
    description: [
      "Reached only with an allowed `Origin` and an `x-csrf-token` that equals the",
      "`csrf` cookie. Without either, the guard throws a 403 and the handler body",
      "never completes."
    ].join(" ")
  })
  @ApiResponse({status: 200, description: "the request passed the CSRF check"})
  @ApiResponse({status: 403, description: "missing origin, missing token or token mismatch"})
  submit(): Record<string, any> {
    this.csrf.apply();
    return {message: "accepted", note: "the CSRF check passed, the handler did no security work"};
  }
}
