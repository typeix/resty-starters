import {GuardBuilder} from "@typeix/resty-security";

/**
 * The rule list of the application, exported so the unit spec can assert the
 * **real** rules instead of a copy that drifts from `application.ts`.
 *
 * Two ordering rules apply:
 *
 * - **Declaration order**: the first matching rule wins, so a specific pattern
 *   must come before the general one that would also match it.
 * - **Fallback**: `anyRequest` is last and catches everything else. A registered
 *   route that matches nothing is denied, so an endpoint added later is
 *   protected by default. (A path that never resolved to a route is answered by
 *   the router with 404, before any interceptor runs.)
 */
export function securityRules(guards: GuardBuilder): void {
  guards
    // ---- public ---------------------------------------------------------
    .match("/health", "allow()")
    .match("/public/**", "guest() and identity.tenant == 'public'")
    // a specific tenant path before the general tenant rule below
    .match("/t/<tenant>/public/**", "allow()")
    // ---- browser: the credential is a cookie, not a bearer token ---------
    /**
     * `allow()` on purpose. There is no token to check here, so the rule list
     * is not the gate: `CsrfInterceptor` on `BrowserController` refuses a
     * forged write. Keeping the rule permissive is what lets a *guest* load the
     * page that issues the CSRF token in the first place.
     */
    .match("/browser/**", "allow()")
    // ---- static API key, no identity involved ---------------------------
    .match("/api/**", "header('x-api-key') == 'secret-key'")
    // ---- files: the private branch must be declared first ---------------
    .match("/files/private/**", "inGrant('ADMIN')")
    .match("/files/<path:([\\s\\S]+)>", "may('file:read')")
    // ---- documentation of a protected API -------------------------------
    .match("/docs/**", "allow()")
    // ---- roles ----------------------------------------------------------
    .match("/admin/**", "inGrant('ADMIN')")
    .match("/reports/**", "inAnyGrant('ADMIN','AUDITOR')")
    // ---- tenant isolation ----------------------------------------------
    .match("/org/<org>/**", "#org == identity.org")
    .match("/t/<tenant>/**", "#tenant == identity.tenant")
    // ---- headers, query string, method ---------------------------------
    .match("/v2/**", "header('x-api-version') == '2'")
    /**
     * `query('admin') == 'true' and inGrant('ADMIN')` would deny *every* non-admin
     * search, including `?admin=false`, because the rule matches the path and then
     * evaluates. The negated form gates only the admin branch.
     */
    .match("/search", "query('admin') != 'true' or inGrant('ADMIN')")
    .match("/export", "method != 'POST' or may('export:write')")
    // ---- open route inside a protected namespace ------------------------
    .match("/articles/feed", "allow()")
    .match("/articles", "may('article:write')", ["POST"])
    /**
     * `identified()` is required here even for a read: a route rule that lets a
     * guest through turns a method-level `@Guard` denial into a 403, so an
     * anonymous caller could not tell "log in" from "not allowed". With the
     * identification check in the rule, an anonymous caller is challenged with
     * 401 and an identified caller without the grant still gets 403 from `@Guard`.
     */
    .match("/articles/<id>", "identified() and (method != 'DELETE' or may('article:delete'))")
    // ---- everything else needs a caller ---------------------------------
    .anyRequest("identified()");
}
