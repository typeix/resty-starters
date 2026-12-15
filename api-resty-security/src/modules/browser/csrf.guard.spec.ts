import {Injector} from "@typeix/resty";
import {csrfPolicy} from "@app/browser-policy";
import {CsrfGuard} from "@app/modules/browser/csrf.guard";

/**
 * `issue` and `assert` take the request and the response as arguments, so the
 * policy can be exercised without an injector, a server or a supertest round
 * trip. `apply` is the only part that needs the request scope, and it is covered
 * by the e2e suite where the global chain is present.
 */
function token(): string {
  return "a".repeat((csrfPolicy.tokenLength ?? 32) * 2);
}

/** A response stub that records the headers the guard writes. */
function response() {
  const written: Record<string, string> = {};
  return {
    written,
    setHeader: (name: string, value: string) => {
      written[name.toLowerCase()] = value;
    }
  };
}

const guard = new CsrfGuard();

describe("CsrfGuard.issue", () => {

  it("writes a cookie and the same token in the header", () => {
    const res = response();
    const issued = guard.issue({headers: {}}, res);
    expect(issued).toMatch(/^[0-9a-f]{64}$/);
    expect(res.written["set-cookie"]).toContain(`csrf=${issued}`);
    expect(res.written["x-csrf-token"]).toEqual(issued);
  });

  it("reuses a token the client already holds", () => {
    const res = response();
    const existing = token();
    const issued = guard.issue({headers: {cookie: `csrf=${existing}`}}, res);
    /** rotating a valid cookie would break another open tab */
    expect(issued).toEqual(existing);
    expect(res.written["set-cookie"]).toBeUndefined();
    expect(res.written["x-csrf-token"]).toEqual(existing);
  });

  it("replaces a malformed cookie instead of trusting it", () => {
    const res = response();
    const issued = guard.issue({headers: {cookie: "csrf=not-hex"}}, res);
    expect(issued).toMatch(/^[0-9a-f]{64}$/);
    expect(res.written["set-cookie"]).toContain("csrf=");
  });

  it("reads the cookie header whatever its casing", () => {
    const res = response();
    const existing = token();
    expect(guard.issue({headers: {Cookie: `csrf=${existing}`}}, res)).toEqual(existing);
  });
});

describe("CsrfGuard.assert", () => {

  const value = token();
  /** A POST carrying the given headers; `checkOrigin` needs the origin to be present. */
  function post(headers: Record<string, any>) {
    return {headers, method: "POST"};
  }
  const allowed = "http://localhost:3000";

  it("accepts a request whose origin, cookie and header agree", () => {
    expect(() => guard.assert(post({origin: allowed, cookie: `csrf=${value}`, "x-csrf-token": value}))).not.toThrow();
  });

  it("refuses a state-changing request with no token header", () => {
    expect(() => guard.assert(post({origin: allowed, cookie: `csrf=${value}`}))).toThrow(/missing csrf token/);
  });

  it("refuses a token that does not match the cookie", () => {
    const request = post({origin: allowed, cookie: `csrf=${value}`, "x-csrf-token": "b".repeat(64)});
    expect(() => guard.assert(request)).toThrow(/invalid csrf token/);
  });

  it("refuses a cross-origin request before reading the token", () => {
    const request = post({origin: "http://evil.example", cookie: `csrf=${value}`, "x-csrf-token": value});
    expect(() => guard.assert(request)).toThrow(/cross-origin request from/);
  });

  it("refuses a request carrying neither origin nor referer", () => {
    expect(() => guard.assert(post({cookie: `csrf=${value}`, "x-csrf-token": value}))).toThrow(/missing origin/);
  });

  it("accepts a matching referer when the origin header is absent", () => {
    const request = post({referer: "http://localhost:8080/browser/page", cookie: `csrf=${value}`, "x-csrf-token": value});
    expect(() => guard.assert(request)).not.toThrow();
  });

  it("throws a 403 rather than a plain error", () => {
    /** a bare Error would be re-dispatched to the error route and lose the status */
    expect(() => guard.assert(post({}))).toThrow(expect.objectContaining({code: 403}));
  });
});

describe("CsrfGuard.apply", () => {

  /** `apply` reads the request scope, so the test supplies the injector it would be given. */
  function withRequest(method: string, headers: Record<string, any>) {
    const res = response();
    const injector = new Injector();
    injector.set(require("http").IncomingMessage, {method, headers});
    injector.set(require("http").ServerResponse, res);
    const instance = new CsrfGuard();
    (<any>instance).injector = injector;
    return {instance, res};
  }

  it("issues a token on a safe method", () => {
    const {instance, res} = withRequest("GET", {});
    instance.apply();
    expect(res.written["x-csrf-token"]).toMatch(/^[0-9a-f]{64}$/);
  });

  it("verifies a state-changing method", () => {
    const {instance} = withRequest("POST", {});
    expect(() => instance.apply()).toThrow(/missing origin/);
  });
});
