import {createServer, Server} from "http";
import {AddressInfo} from "net";
import {pipeServer} from "@typeix/resty";
import {pipeSwagger} from "@typeix/resty-swagger";
import {signJwt} from "@typeix/resty-security";
import {BROWSER_ORIGINS} from "@app/browser-policy";
import {Application} from "@app/application";
import {JWT_AUDIENCE, JWT_ISSUER, JWT_SECRET} from "@app/identity/tokens";

interface Reply {
  status: number;
  body: any;
}

/**
 * A real listener on port 0: the filter chain is a global request interceptor,
 * so it has to run through the actual router to prove the status codes.
 */
let server: Server;
let port: number;

beforeAll(async () => {
  server = createServer();
  await pipeServer(server, Application);
  /** same order as bootstrap: swagger routes go through the chain as well */
  await pipeSwagger(server, Application, {
    path: "/docs",
    info: {title: "Resty security API", version: "1.0.0"}
  });
  await new Promise<void>(resolve => server.listen(0, resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(() => new Promise<void>(resolve => server.close(() => resolve())));

async function call(path: string, init: RequestInit = {}): Promise<Reply> {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, init);
  const text = await response.text();
  let body: any = text;
  try {
    body = JSON.parse(text);
  } catch {
    /* the swagger page is html, keep the text */
  }
  return {status: response.status, body};
}

function withToken(token: string, extra: Record<string, string> = {}): RequestInit {
  return {headers: {authorization: `Bearer ${token}`, ...extra}};
}

let ada: string;
let admin: string;
let bob: string;

/** Raw Basic header for a name/password pair. */
function basic(name: string, password: string): Record<string, string> {
  return {authorization: `Basic ${Buffer.from(`${name}:${password}`).toString("base64")}`};
}

/** Mint a token directly, so the test can break one claim at a time. */
function mint(claims: Record<string, any>, options: Record<string, any> = {}): string {
  return signJwt(
    {iss: JWT_ISSUER, aud: JWT_AUDIENCE, grants: [], attributes: {}, ...claims},
    {algorithm: "HS256", secret: JWT_SECRET, expiresIn: 600, issuedAt: 0, ...options}
  );
}

beforeAll(async () => {
  for (const [name, target] of [["ada", "ada"], ["admin", "admin"], ["bob", "bob"]] as Array<[string, string]>) {
    const reply = await call("/session/token", {
      method: "POST",
      headers: basic(name, "secret")
    });
    const token: string = reply.body.accessToken;
    if (target === "ada") {
      ada = token;
    } else if (target === "admin") {
      admin = token;
    } else {
      bob = token;
    }
  }
});

describe("authentication", () => {

  it("answers 200 for an open health route", async () => {
    expect((await call("/health")).status).toBe(200);
  });

  it("answers 401 without a credential", async () => {
    expect((await call("/articles")).status).toBe(401);
  });

  it("answers 401 for a token signed with another key", async () => {
    const forged = `${ada.slice(0, -3)}abc`;
    expect((await call("/articles", withToken(forged))).status).toBe(401);
  });

  it("exchanges basic credentials for a jwt", async () => {
    const reply = await call("/session/me", withToken(ada));
    expect(reply.status).toBe(200);
    expect(reply.body.name).toEqual("ada");
    expect(reply.body.grants).toContain("article:write");
  });

  it("resolves a custom bearer token through the extra checker", async () => {
    const reply = await call("/session/me", withToken("acme:abc123"));
    expect(reply.status).toBe(200);
    expect(reply.body.name).toEqual("key:acme");
    expect(reply.body.attributes.tenant).toEqual("acme");
  });
});

describe("route rules", () => {

  it("allows a guest on a route rule that reads a guest attribute", async () => {
    const reply = await call("/public/info");
    expect(reply.status).toBe(200);
    expect(reply.body.tenant).toEqual("public");
  });

  it("checks a static api key", async () => {
    expect((await call("/api/catalog")).status).toBe(401);
    expect((await call("/api/catalog", {headers: {"x-api-key": "secret-key"}})).status).toBe(200);
  });

  it("answers 403 when the grant is missing", async () => {
    expect((await call("/admin/stats", withToken(ada))).status).toBe(403);
    expect((await call("/admin/stats", withToken(admin))).status).toBe(200);
  });

  it("accepts any of several grants", async () => {
    expect((await call("/reports/summary", withToken(bob))).status).toBe(200);
    expect((await call("/reports/summary", withToken(ada))).status).toBe(403);
  });

  it("isolates a tenant by route parameter", async () => {
    expect((await call("/t/acme/profile", withToken(ada))).status).toBe(200);
    expect((await call("/t/globex/profile", withToken(ada))).status).toBe(403);
    expect((await call("/t/globex/public/info")).status).toBe(200);
  });

  it("gates a version by header", async () => {
    expect((await call("/v2/articles", withToken(ada))).status).toBe(403);
    expect((await call("/v2/articles", withToken(ada, {"x-api-version": "2"}))).status).toBe(200);
  });

  it("gates only the admin branch of a query rule", async () => {
    expect((await call("/search?admin=false", withToken(ada))).status).toBe(200);
    expect((await call("/search?admin=true", withToken(ada))).status).toBe(403);
    expect((await call("/search?admin=true", withToken(admin))).status).toBe(200);
  });

  it("restricts one method of a path", async () => {
    expect((await call("/export", withToken(ada))).status).toBe(200);
    expect((await call("/export", {method: "POST", ...withToken(ada)})).status).toBe(403);
    expect((await call("/export", {method: "POST", ...withToken(admin)})).status).toBe(200);
  });

  it("protects the private file branch before the general one", async () => {
    expect((await call("/files/private/q4.pdf", withToken(ada))).status).toBe(403);
    expect((await call("/files/private/q4.pdf", withToken(admin))).status).toBe(200);
    expect((await call("/files/manuals/start.md", withToken(ada))).status).toBe(200);
  });
});

describe("method rules", () => {

  it("narrows a route rule with @Guard", async () => {
    expect((await call("/articles/article-1", withToken(bob))).status).toBe(403);
    expect((await call("/articles/article-1", withToken(ada))).status).toBe(200);
  });

  it("checks the result with @GuardResult", async () => {
    expect((await call("/articles/article-1", {method: "DELETE", ...withToken(ada)})).status).toBe(200);
    expect((await call("/articles/article-2", {method: "DELETE", ...withToken(ada)})).status).toBe(403);
  });

  it("keeps an open method reachable for a guest", async () => {
    expect((await call("/articles/feed")).status).toBe(200);
  });
});

describe("documentation", () => {

  it("serves the openapi page without a credential", async () => {
    /**
     * `.match('/docs/**', 'allow()')` is deliberate: the rules are the policy,
     * and this starter documents them. Protecting the page is a one-line change.
     */
    expect((await call("/docs")).status).toBe(200);
  });

  it("serves the document to an anonymous caller", async () => {
    const reply = await call("/docs/openapi.json");
    expect(reply.status).toBe(200);
    expect(reply.body.openapi).toEqual("3.1.0");
  });

  it("marks the secured operations in the document", async () => {
    const reply = await call("/docs/openapi.json");
    expect(reply.body.paths["/articles"].post.security).toEqual([{bearer: []}]);
  });

  it("does not mark the open operations as secured", async () => {
    const reply = await call("/docs/openapi.json");
    expect(reply.body.paths["/health"].get.security).toBeUndefined();
  });
});

describe("credential handling", () => {

  it("accepts a Basic credential on the token endpoint", async () => {
    const reply = await call("/session/token", {method: "POST", headers: basic("ada", "secret")});
    expect(reply.status).toBe(200);
    expect(reply.body.tokenType).toEqual("Bearer");
  });

  it("answers 401 for a wrong password", async () => {
    expect((await call("/session/token", {method: "POST", headers: basic("ada", "wrong")})).status).toBe(401);
  });

  it("answers 401 for an unknown account", async () => {
    expect((await call("/session/token", {method: "POST", headers: basic("nobody", "secret")})).status).toBe(401);
  });

  it("answers 401 for Basic credentials without a colon", async () => {
    const headers = {authorization: `Basic ${Buffer.from("ada").toString("base64")}`};
    expect((await call("/session/token", {method: "POST", headers})).status).toBe(401);
  });

  it("answers 401 for an empty bearer token", async () => {
    expect((await call("/session/me", {headers: {authorization: "Bearer "}})).status).toBe(401);
  });

  it("answers 401 for an unknown authorization scheme", async () => {
    expect((await call("/session/me", {headers: {authorization: "Digest xyz"}})).status).toBe(401);
  });

  it("does not treat a bearer value as a Basic credential", async () => {
    const encoded = Buffer.from("ada:secret").toString("base64");
    expect((await call("/session/me", {headers: {authorization: `Bearer ${encoded}`}})).status).toBe(401);
  });

  it("answers 401 for a repeated authorization header", async () => {
    /** node joins repeated headers into one string, which no longer parses */
    expect((await call("/session/me", {headers: {authorization: `Bearer ${ada}, Bearer garbage`}})).status).toBe(401);
  });
});

describe("token validation through the chain", () => {

  it("answers 401 for a token signed with another secret", async () => {
    expect((await call("/session/me", withToken(mint({sub: "ada"}, {secret: "attacker"})))).status).toBe(401);
  });

  it("answers 401 for an expired token", async () => {
    expect((await call("/session/me", withToken(mint({sub: "ada"}, {expiresIn: -100})))).status).toBe(401);
  });

  it("answers 401 for a token that expires within minValidity", async () => {
    expect((await call("/session/me", withToken(mint({sub: "ada"}, {expiresIn: 2})))).status).toBe(401);
  });

  it("answers 401 for a wrong issuer", async () => {
    expect((await call("/session/me", withToken(mint({sub: "ada", iss: "https://evil.example"})))).status).toBe(401);
  });

  it("answers 401 for a wrong audience", async () => {
    expect((await call("/session/me", withToken(mint({sub: "ada", aud: "other"})))).status).toBe(401);
  });

  it("answers 401 for a downgraded algorithm", async () => {
    expect((await call("/session/me", withToken(mint({sub: "ada"}, {algorithm: "HS512"})))).status).toBe(401);
  });

  it("answers 401 for a token without a subject", async () => {
    expect((await call("/session/me", withToken(mint({})))).status).toBe(401);
  });

  it("never answers 500 for a broken token", async () => {
    for (const token of ["", "a.b", "a.b.c.d", "%.%.%", "eyJhbGciOiJIUzI1NiJ9"]) {
      expect((await call("/session/me", withToken(token))).status).toBe(401);
    }
  });

  it("honours the grants a self minted token carries", async () => {
    expect((await call("/admin/stats", withToken(mint({sub: "carol", grants: ["ROLE_ADMIN"]})))).status).toBe(200);
  });

  it("carries the attributes of a self minted token", async () => {
    const reply = await call("/session/me", withToken(mint({sub: "carol", attributes: {tenant: "acme"}})));
    expect(reply.body.attributes).toEqual({tenant: "acme"});
  });

  it("reports the token timestamps", async () => {
    const reply = await call("/session/me", withToken(ada));
    expect(typeof reply.body.issuedAt).toEqual("number");
    expect(typeof reply.body.expiresAt).toEqual("number");
    expect(reply.body.expiresAt).toBeGreaterThan(reply.body.issuedAt);
  });
});

describe("401 versus 403", () => {

  it("answers 401 when no credential was presented", async () => {
    expect((await call("/admin/stats")).status).toBe(401);
  });

  it("answers 403 when the credential is valid but insufficient", async () => {
    expect((await call("/admin/stats", withToken(ada))).status).toBe(403);
  });

  it("distinguishes the two on the same route", async () => {
    expect((await call("/articles/article-1")).status).toBe(401);
    expect((await call("/articles/article-1", withToken(bob))).status).toBe(403);
  });

  it("denies an authenticated caller on a guest-only route with 403", async () => {
    /**
     * The credential is valid, so the chain reports a denial, not a challenge.
     * The 401/403 split follows the authentication state, not the rule text.
     */
    expect((await call("/public/info", withToken(ada))).status).toBe(403);
  });

  it("returns the configured denial messages", async () => {
    expect((await call("/admin/stats", withToken(ada))).body.message).toEqual("Forbidden");
    expect((await call("/articles")).body.message).toEqual("Unauthorized");
  });
});

describe("default deny", () => {

  it("answers 404 for a path no controller registered", async () => {
    /**
     * The chain runs inside the route pipeline, so a path that never resolved to
     * a route is answered by the router itself. Default deny applies to every
     * registered route, which is why `anyRequest` matters.
     */
    expect((await call("/does/not/exist")).status).toBe(404);
  });

  it("answers 404 for an unknown path even with a valid token", async () => {
    expect((await call("/does/not/exist", withToken(ada))).status).toBe(404);
  });

  it("does not serve an unsupported method on an open path", async () => {
    expect((await call("/health", {method: "POST"})).status).toBe(404);
  });
});

/**
 * Same request as `call`, but returns the response headers: a CORS assertion is
 * about a header the browser reads, not about the status or the body.
 */
async function callWithHeaders(path: string, init: RequestInit = {}): Promise<{status: number; headers: Headers}> {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, init);
  await response.text();
  return {status: response.status, headers: response.headers};
}

describe("cross-origin policy", () => {
  const origin = BROWSER_ORIGINS[0];

  it("echoes an allowed origin rather than the wildcard", async () => {
    const reply = await callWithHeaders("/health", {headers: {origin}});
    expect(reply.status).toBe(200);
    /** `credentials: true` forbids `*`, so the origin has to come back verbatim */
    expect(reply.headers.get("access-control-allow-origin")).toBe(origin);
    expect(reply.headers.get("access-control-allow-credentials")).toBe("true");
    expect(reply.headers.get("vary")).toContain("Origin");
  });

  it("writes vary but no allow-origin for a rejected origin", async () => {
    const reply = await callWithHeaders("/health", {headers: {origin: "http://evil.example"}});
    /** the browser withholds the response, which is the intended signal */
    expect(reply.headers.get("access-control-allow-origin")).toBeNull();
    expect(reply.headers.get("vary")).toContain("Origin");
  });

  it("writes no CORS header when the request carries no origin", async () => {
    const reply = await callWithHeaders("/health");
    expect(reply.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("answers a real preflight even though no route claims OPTIONS", async () => {
    const reply = await callWithHeaders("/browser/submit", {
      method: "OPTIONS",
      headers: {
        origin,
        "access-control-request-method": "POST",
        "access-control-request-headers": "x-csrf-token"
      }
    });
    expect(reply.status).toBe(204);
    expect(reply.headers.get("access-control-allow-origin")).toBe(origin);
    expect(reply.headers.get("access-control-allow-methods")).toContain("POST");
    expect(reply.headers.get("access-control-allow-headers")).toContain("x-csrf-token");
  });

  it("refuses a preflight from a rejected origin without allow-origin", async () => {
    const reply = await callWithHeaders("/browser/submit", {
      method: "OPTIONS",
      headers: {origin: "http://evil.example", "access-control-request-method": "POST"}
    });
    expect(reply.status).toBe(403);
    expect(reply.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("csrf on the browser routes", () => {
  const origin = BROWSER_ORIGINS[0];

  it("issues the token as a cookie and as a header on a safe method", async () => {
    const reply = await callWithHeaders("/browser/page", {headers: {origin}});
    expect(reply.status).toBe(200);
    const issued = reply.headers.get("x-csrf-token") ?? "";
    expect(issued).toMatch(/^[0-9a-f]{64}$/);
    expect(reply.headers.get("set-cookie") ?? "").toContain(`csrf=${issued}`);
  });

  it("accepts a state-changing request with a matching token and origin", async () => {
    const page = await callWithHeaders("/browser/page", {headers: {origin}});
    const token = page.headers.get("x-csrf-token") as string;
    const reply = await callWithHeaders("/browser/submit", {
      method: "POST",
      headers: {origin, cookie: `csrf=${token}`, "x-csrf-token": token}
    });
    expect(reply.status).toBe(200);
  });

  it("refuses the same request without the token header", async () => {
    const page = await callWithHeaders("/browser/page", {headers: {origin}});
    const token = page.headers.get("x-csrf-token") as string;
    const reply = await callWithHeaders("/browser/submit", {
      method: "POST",
      headers: {origin, cookie: `csrf=${token}`}
    });
    expect(reply.status).toBe(403);
  });

  it("refuses a cross-origin write even with a valid token", async () => {
    const page = await callWithHeaders("/browser/page", {headers: {origin}});
    const token = page.headers.get("x-csrf-token") as string;
    const reply = await callWithHeaders("/browser/submit", {
      method: "POST",
      headers: {origin: "http://evil.example", cookie: `csrf=${token}`, "x-csrf-token": token}
    });
    expect(reply.status).toBe(403);
  });

  it("keeps the CSRF check off the bearer routes", async () => {
    /** a token-less POST is only refused where the credential is a cookie */
    expect((await call("/browser/submit", {method: "POST"})).status).toBe(403);
    expect((await call("/articles", {method: "POST"})).status).toBe(401);
  });
});

