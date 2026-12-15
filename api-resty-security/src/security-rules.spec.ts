import {buildGuards, guestIdentity, identityOf} from "@typeix/resty-security";
import {securityRules} from "@app/security-rules";

/**
 * Rules are pure, so the rule list can be tested without a server, a database or
 * a socket. The list is imported from `security-rules.ts` — the same function
 * `application.ts` installs — so this spec cannot drift from the real policy.
 */
const guards = buildGuards(securityRules);

const editor = identityOf({
  name: "ada",
  grants: ["ROLE_EDITOR", "article:write", "article:delete", "file:read", "ROLE_DEVELOPER"],
  attributes: {tenant: "acme", org: "acme"}
});
const admin = identityOf({name: "admin", grants: ["ROLE_ADMIN", "export:write", "file:read"]});
const auditor = identityOf({name: "bob", grants: ["ROLE_VIEWER", "ROLE_AUDITOR", "file:read"]});
const guest = guestIdentity({tenant: "public"});

/** Only the allow/deny decision of a rule, for a request shape. */
function allows(path: string, method: string, identity = guest, extra: Record<string, any> = {}): boolean {
  return guards.allows({path, method, ...extra}, identity).allowed;
}

describe("public rules", () => {

  it("allows a health check without credentials", () => {
    expect(allows("/health", "GET")).toBe(true);
  });

  it("allows the health check for an authenticated caller too", () => {
    expect(allows("/health", "GET", editor)).toBe(true);
  });

  it("reads an attribute off the guest identity", () => {
    expect(allows("/public/info", "GET", guest)).toBe(true);
  });

  it("denies a guest whose tenant attribute differs", () => {
    expect(allows("/public/info", "GET", guestIdentity({tenant: "globex"}))).toBe(false);
  });

  it("denies an authenticated caller on the guest-only route", () => {
    expect(allows("/public/info", "GET", editor)).toBe(false);
  });

  it("allows the browser page so a guest can obtain a CSRF token", () => {
    /** the rule list cannot gate this route: a guest has no token yet */
    expect(allows("/browser/page", "GET")).toBe(true);
    expect(allows("/browser/page", "GET", editor)).toBe(true);
  });

  it("allows the CSRF-protected write to reach the controller interceptor", () => {
    /** denying here would turn a CSRF 403 into a 401 challenge */
    expect(allows("/browser/submit", "POST")).toBe(true);
    expect(allows("/browser/submit", "POST", admin)).toBe(true);
  });

  it("lets the specific tenant public rule win over the tenant rule", () => {
    expect(allows("/t/globex/public/info", "GET", guest)).toBe(true);
  });
});

describe("static api key", () => {

  it("requires the exact header value", () => {
    expect(allows("/api/catalog", "GET", guest, {headers: {"x-api-key": "secret-key"}})).toBe(true);
    expect(allows("/api/catalog", "GET", guest, {headers: {"x-api-key": "wrong"}})).toBe(false);
    expect(allows("/api/catalog", "GET", guest, {headers: {}})).toBe(false);
  });

  it("matches the header name case insensitively", () => {
    expect(allows("/api/catalog", "GET", guest, {headers: {"X-Api-Key": "secret-key"}})).toBe(true);
  });
});

describe("file rules", () => {

  it("lets the private rule win over the general file rule", () => {
    expect(allows("/files/private/q4.pdf", "GET", admin)).toBe(true);
    expect(allows("/files/private/q4.pdf", "GET", editor)).toBe(false);
  });

  it("matches a multi segment path with the inline pattern", () => {
    expect(allows("/files/a/b/c.txt", "GET", editor)).toBe(true);
    expect(allows("/files/a/b/c.txt", "GET", guest)).toBe(false);
  });

  it("requires the file:read permission", () => {
    expect(allows("/files/manuals/start.md", "GET", identityOf({name: "x"}))).toBe(false);
  });
});

describe("role and permission rules", () => {

  it("requires the ROLE_ prefixed grant for inGrant", () => {
    /** `/admin/**` uses inGrant('ADMIN'), so an unprefixed ADMIN does not match */
    expect(allows("/admin/stats", "GET", admin)).toBe(true);
    expect(allows("/admin/stats", "GET", identityOf({name: "x", grants: ["ADMIN"]}))).toBe(false);
  });

  it("leaves the documentation open", () => {
    expect(allows("/docs", "GET", guest)).toBe(true);
    expect(allows("/docs/openapi.json", "GET", guest)).toBe(true);
  });

  it("protects the admin namespace", () => {
    expect(allows("/admin/stats", "GET", admin)).toBe(true);
    expect(allows("/admin/stats", "GET", editor)).toBe(false);
  });

  it("accepts any of several grants", () => {
    expect(allows("/reports/summary", "GET", auditor)).toBe(true);
    expect(allows("/reports/summary", "GET", admin)).toBe(true);
    expect(allows("/reports/summary", "GET", editor)).toBe(false);
  });
});

describe("tenant isolation", () => {

  it("compares the tenant route parameter with the claim", () => {
    expect(allows("/t/acme/profile", "GET", editor, {params: {tenant: "acme"}})).toBe(true);
    expect(allows("/t/globex/profile", "GET", editor, {params: {tenant: "globex"}})).toBe(false);
  });

  it("compares the organisation route parameter with the attribute", () => {
    expect(allows("/org/acme/settings", "GET", editor, {params: {org: "acme"}})).toBe(true);
    expect(allows("/org/globex/settings", "GET", editor, {params: {org: "globex"}})).toBe(false);
  });
});

describe("header, query and method rules", () => {

  it("gates a version by header", () => {
    expect(allows("/v2/articles", "GET", editor, {headers: {"x-api-version": "2"}})).toBe(true);
    expect(allows("/v2/articles", "GET", editor, {headers: {}})).toBe(false);
  });

  it("gates only the admin branch of the query rule", () => {
    expect(allows("/search", "GET", editor, {query: new URLSearchParams("admin=false")})).toBe(true);
    expect(allows("/search", "GET", editor, {query: new URLSearchParams("")})).toBe(true);
    expect(allows("/search", "GET", editor, {query: new URLSearchParams("admin=true")})).toBe(false);
    expect(allows("/search", "GET", admin, {query: new URLSearchParams("admin=true")})).toBe(true);
  });

  it("restricts one method of a path", () => {
    expect(allows("/articles", "POST", editor)).toBe(true);
    expect(allows("/articles", "POST", auditor)).toBe(false);
    expect(allows("/articles", "GET", auditor)).toBe(true);
  });

  it("restricts the export method", () => {
    expect(allows("/export", "GET", editor)).toBe(true);
    expect(allows("/export", "POST", editor)).toBe(false);
    expect(allows("/export", "POST", admin)).toBe(true);
  });
});

describe("articles rules", () => {

  it("opens the feed to everyone, including a visitor with no grants", () => {
    expect(allows("/articles/feed", "GET", guest)).toBe(true);
    expect(allows("/articles/feed", "GET", identityOf({name: "visitor"}))).toBe(true);
  });

  it("challenges an anonymous caller on a read", () => {
    /**
     * The rule itself requires `identified()`, which is what turns the method
     * guard denial into a 401 challenge instead of a 403.
     */
    expect(allows("/articles/article-1", "GET", guest)).toBe(false);
  });

  it("lets an identified caller through to the method guard", () => {
    expect(allows("/articles/article-1", "GET", auditor)).toBe(true);
  });

  it("requires article:delete for a delete", () => {
    expect(allows("/articles/article-1", "DELETE", editor)).toBe(true);
    expect(allows("/articles/article-1", "DELETE", auditor)).toBe(false);
  });

  it("also denies an admin who lacks article:delete", () => {
    /** the admin account holds ROLE_ADMIN and export:write, not article:delete */
    expect(allows("/articles/article-1", "DELETE", admin)).toBe(false);
  });
});

describe("default deny", () => {

  it("denies a registered path nobody wrote a rule for", () => {
    expect(allows("/session/me", "GET", guest)).toBe(false);
    expect(allows("/session/me", "GET", editor)).toBe(true);
  });

  it("denies anything that reaches the fallback as a guest", () => {
    expect(allows("/unruled/path", "GET", guest)).toBe(false);
  });

  it("allows anything that reaches the fallback as an identity", () => {
    expect(allows("/unruled/path", "GET", editor)).toBe(true);
  });

  it("treats a trailing slash in a pattern as insignificant", () => {
    /**
     * `normalizePattern` strips a trailing slash from the **pattern**, not from
     * the request. `/health/` written as a pattern matches `/health`.
     */
    const tuned = buildGuards(builder => builder.match("/health/", "allow()").anyRequest("deny()"));
    expect(tuned.allows({path: "/health", method: "GET"}, guest).allowed).toBe(true);
  });

  it("does not match an exact pattern when the request has a trailing slash", () => {
    /**
     * The other direction matters for a rule list: `/health/` as a **request**
     * does not match the pattern `/health`, so it falls through to the fallback
     * and is denied. Use `/health/**` when both spellings must be covered.
     */
    expect(allows("/health/", "GET", guest)).toBe(false);

    const wildcard = buildGuards(builder => builder.match("/health/**", "allow()").anyRequest("deny()"));
    expect(wildcard.allows({path: "/health/", method: "GET"}, guest).allowed).toBe(true);
    expect(wildcard.allows({path: "/health", method: "GET"}, guest).allowed).toBe(true);
  });
});
