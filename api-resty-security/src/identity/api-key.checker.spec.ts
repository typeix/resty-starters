import {ApiKeyChecker} from "@app/identity/api-key.checker";

const keys = new Map([
  ["acme:abc123", {org: "acme", grants: ["ROLE_SERVICE", "file:read", "article:read"]}],
  ["globex:xyz789", {org: "globex", grants: ["ROLE_SERVICE", "file:read"]}]
]);

describe("ApiKeyChecker", () => {

  it("only claims the token credential kind", () => {
    const checker = new ApiKeyChecker(keys);
    expect(checker.supports("token")).toBe(true);
    expect(checker.supports("login")).toBe(false);
    expect(checker.supports("guest")).toBe(false);
  });

  it("resolves a known key into an identity", async () => {
    const identity = await new ApiKeyChecker(keys).check("acme:abc123");
    expect(identity).toEqual({
      name: "key:acme",
      grants: ["ROLE_SERVICE", "file:read", "article:read"],
      attributes: {tenant: "acme", org: "acme", kind: "api-key"},
      authenticated: true
    });
  });

  it("namespaces the identity by organisation", async () => {
    const checker = new ApiKeyChecker(keys);
    expect((await checker.check("acme:abc123")).name).toEqual("key:acme");
    expect((await checker.check("globex:xyz789")).name).toEqual("key:globex");
  });

  it("rejects an unknown key", async () => {
    expect(await new ApiKeyChecker(keys).check("acme:wrong")).toBeNull();
  });

  it("rejects an empty value", async () => {
    expect(await new ApiKeyChecker(keys).check("")).toBeNull();
  });

  it("is case sensitive on the key", async () => {
    expect(await new ApiKeyChecker(keys).check("ACME:ABC123")).toBeNull();
  });

  it("works with an empty key table", async () => {
    expect(await new ApiKeyChecker(new Map()).check("acme:abc123")).toBeNull();
  });

  it("shares the attribute lookup a rule depends on", async () => {
    const identity = await new ApiKeyChecker(keys).check("globex:xyz789");
    expect(identity.attributes.tenant).toEqual("globex");
  });
});
