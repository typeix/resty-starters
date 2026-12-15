import {TokensService} from "@app/services/tokens.service";
import {JWT_AUDIENCE, JWT_ISSUER} from "@app/config";

const user = {id: 42, username: "ada"};

describe("TokensService", () => {
  const tokens = new TokensService();

  describe("issue + verify", () => {
    it("round-trips the username and the numeric id", async () => {
      const identity = await tokens.verify(tokens.issue(user));
      expect(identity.name).toEqual("ada");
      expect(identity.attributes.uid).toEqual(42);
      expect(identity.authenticated).toBe(true);
    });

    it("uses the configured issuer and audience", async () => {
      const [, payload] = tokens.issue(user).split(".");
      const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
      expect(claims.iss).toEqual(JWT_ISSUER);
      expect(claims.aud).toEqual(JWT_AUDIENCE);
    });

    it("carries no grants: chat authorises by membership, not roles", async () => {
      const identity = await tokens.verify(tokens.issue(user));
      expect(identity.grants).toEqual([]);
    });

    it("returns null instead of throwing for a malformed token", async () => {
      expect(await tokens.verify("not-a-jwt")).toBeNull();
      expect(await tokens.verify("")).toBeNull();
    });

    it("rejects a tampered payload", async () => {
      const [header, payload, signature] = tokens.issue(user).split(".");
      const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
      const forged = Buffer
        .from(JSON.stringify({...claims, sub: "admin", attributes: {uid: 1}}))
        .toString("base64url");
      expect(await tokens.verify(`${header}.${forged}.${signature}`)).toBeNull();
    });

    it("rejects a token signed with another secret", async () => {
      const {signJwt} = require("@typeix/resty-security");
      const token = signJwt(
        {sub: "ada", iss: JWT_ISSUER, aud: JWT_AUDIENCE, attributes: {uid: 42}},
        {algorithm: "HS256", secret: "attacker-secret", expiresIn: 600, issuedAt: 0}
      );
      expect(await tokens.verify(token)).toBeNull();
    });
  });

  describe("userIdOf", () => {
    it("reads the uid attribute", async () => {
      const identity = await tokens.verify(tokens.issue(user));
      expect(TokensService.userIdOf(identity)).toEqual(42);
    });

    it("throws when the attribute is missing", () => {
      expect(() => TokensService.userIdOf({name: "ada", grants: [], attributes: {}} as any))
        .toThrow(/uid/);
    });

    it("rejects a string uid, so a forged claim cannot pass as an id", () => {
      expect(() => TokensService.userIdOf({name: "ada", grants: [], attributes: {uid: "42"}} as any))
        .toThrow(/uid/);
    });

    it("rejects an identity with no attributes at all", () => {
      expect(() => TokensService.userIdOf({name: "ada", grants: [], attributes: undefined} as any))
        .toThrow(/uid/);
    });

    it("builds an anonymous identity for a guest view", () => {
      const guest = TokensService.anonymous("visitor", 7);
      expect(guest.name).toEqual("visitor");
      expect(guest.attributes).toEqual({uid: 7});
      expect(guest.grants).toEqual([]);
    });
  });
});
