import {JwtVerifier, identityOf, signJwt} from "@typeix/resty-security";
import {
  JWT_AUDIENCE,
  JWT_ISSUER,
  JWT_SECRET,
  createJwtVerifier,
  issueToken
} from "@app/identity/tokens";

const ada = identityOf({
  name: "ada",
  grants: ["ROLE_EDITOR", "article:write"],
  attributes: {tenant: "acme"}
});

/**
 * Sign a token with the demo issuer/audience but arbitrary overrides, so a test
 * can break exactly one thing at a time.
 */
function sign(overrides: Record<string, any> = {}, options: Record<string, any> = {}): string {
  return signJwt(
    {sub: "ada", iss: JWT_ISSUER, aud: JWT_AUDIENCE, ...overrides},
    {algorithm: "HS256", secret: JWT_SECRET, expiresIn: 3600, ...options}
  );
}

/** The error code of a rejected token, or "accepted". */
function codeOf(verifier: JwtVerifier, token: string): string {
  try {
    verifier.verify(token);
    return "accepted";
  } catch (error) {
    return (error as {code?: string}).code ?? "unknown";
  }
}

describe("createJwtVerifier", () => {

  it("accepts a token minted by issueToken", () => {
    expect(codeOf(createJwtVerifier(), issueToken(ada))).toEqual("accepted");
  });

  it("maps the claims back onto an identity", async () => {
    const identity = await createJwtVerifier().resolve(issueToken(ada));
    expect(identity.name).toEqual("ada");
    expect(identity.grants).toEqual(["ROLE_EDITOR", "article:write"]);
    expect(identity.attributes).toEqual({tenant: "acme"});
    expect(identity.authenticated).toBe(true);
  });

  it("fills issuedAt and expiresAt in milliseconds", async () => {
    const identity = await createJwtVerifier().resolve(issueToken(ada, 60));
    expect(identity.issuedAt).toBeLessThanOrEqual(Date.now());
    expect(identity.expiresAt).toBeGreaterThan(Date.now());
  });

  it("returns null instead of throwing for a malformed token", async () => {
    expect(await createJwtVerifier().resolve("not-a-jwt")).toBeNull();
  });

  it("enforces the algorithm allowlist", () => {
    const forged = signJwt(
      {sub: "ada", iss: JWT_ISSUER, aud: JWT_AUDIENCE},
      {algorithm: "HS512", secret: JWT_SECRET, expiresIn: 60}
    );
    expect(codeOf(createJwtVerifier(), forged)).toEqual("algorithm");
  });

  it("refuses a token signed with a different secret", () => {
    const forged = signJwt(
      {sub: "ada", iss: JWT_ISSUER, aud: JWT_AUDIENCE},
      {algorithm: "HS256", secret: "another-secret", expiresIn: 60}
    );
    expect(codeOf(createJwtVerifier(), forged)).toEqual("signature");
  });

  it("refuses a tampered payload", () => {
    const [header, payload, signature] = issueToken(ada).split(".");
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const tampered = Buffer
      .from(JSON.stringify({...decoded, sub: "admin"}))
      .toString("base64url");
    expect(codeOf(createJwtVerifier(), `${header}.${tampered}.${signature}`)).toEqual("signature");
  });

  it("refuses an expired token", () => {
    expect(codeOf(createJwtVerifier(), sign({}, {expiresIn: -100}))).toEqual("expired");
  });

  it("refuses a token that expires sooner than minValidity", () => {
    expect(codeOf(createJwtVerifier(), sign({}, {expiresIn: 2}))).toEqual("expiring");
  });

  it("refuses a token that is not valid yet", () => {
    const future = Math.floor(Date.now() / 1000) + 600;
    expect(codeOf(createJwtVerifier(), sign({nbf: future}))).toEqual("not-before");
  });

  it("refuses a wrong issuer", () => {
    expect(codeOf(createJwtVerifier(), sign({iss: "https://evil.example.com"}))).toEqual("issuer");
  });

  it("refuses a wrong audience", () => {
    expect(codeOf(createJwtVerifier(), sign({aud: "somebody-else"}))).toEqual("audience");
  });

  it("refuses a token without a subject when resolving it to an identity", async () => {
    /**
     * `verify()` validates the signature and the registered claims, so a token
     * without `sub` passes it. `resolve()` is what the chain uses and requires a
     * subject, which is why the contract is "null", never a throw.
     */
    const token = sign({sub: undefined});
    expect(codeOf(createJwtVerifier(), token)).toEqual("accepted");
    expect(await createJwtVerifier().resolve(token)).toBeNull();
  });

  it("refuses an empty token", () => {
    expect(codeOf(createJwtVerifier(), "")).toEqual("malformed");
  });
});

describe("issueToken", () => {

  it("uses the demo issuer and audience", () => {
    const [, payload] = issueToken(ada).split(".");
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    expect(claims.iss).toEqual(JWT_ISSUER);
    expect(claims.aud).toEqual(JWT_AUDIENCE);
    expect(claims.sub).toEqual("ada");
  });

  it("defaults the lifetime to one hour", () => {
    const [, payload] = issueToken(ada).split(".");
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    expect(claims.exp - claims.iat).toEqual(3600);
  });

  it("honours an explicit lifetime", () => {
    const [, payload] = issueToken(ada, 120).split(".");
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    expect(claims.exp - claims.iat).toEqual(120);
  });

  it("carries an empty attribute object when the identity has none", () => {
    const [, payload] = issueToken(identityOf({name: "bare"})).split(".");
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    expect(claims.attributes).toEqual({});
  });

  it("never emits alg none", () => {
    const header = JSON.parse(Buffer.from(issueToken(ada).split(".")[0], "base64url").toString("utf8"));
    expect(header.alg).toEqual("HS256");
  });

  it("produces a different signature per payload", () => {
    expect(issueToken(ada)).not.toEqual(issueToken(identityOf({name: "bob"})));
  });

  it("defaults attributes to an empty object when the identity omits them", () => {
    const bare = {...identityOf({name: "bare"}), attributes: undefined};
    const [, payload] = issueToken(bare).split(".");
    expect(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")).attributes).toEqual({});
  });

  it("takes the signing key from JWT_SECRET when it is set", async () => {
    const previous = process.env.JWT_SECRET;
    process.env.JWT_SECRET = "key-from-the-environment";
    try {
      let isolated: any;
      jest.isolateModules(() => {
        isolated = require("@app/identity/tokens");
      });
      expect(isolated.JWT_SECRET).toEqual("key-from-the-environment");

      const verifier = new JwtVerifier({
        algorithms: ["HS256"],
        secret: "key-from-the-environment",
        issuer: isolated.JWT_ISSUER,
        audience: isolated.JWT_AUDIENCE
      });
      expect((await verifier.resolve(isolated.issueToken(ada))).name).toEqual("ada");
    } finally {
      process.env.JWT_SECRET = previous;
    }
  });
});
