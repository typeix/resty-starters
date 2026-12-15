import {ScryptPasswordHasher} from "@typeix/resty-security";
import {UsersStore} from "@app/identity/users.store";

describe("UsersStore", () => {
  let store: UsersStore;

  beforeEach(() => {
    store = new UsersStore();
  });

  describe("find", () => {
    it("returns an identity with grants and attributes", async () => {
      const ada = await store.find("ada");
      expect(ada).toEqual({
        name: "ada",
        grants: ["ROLE_EDITOR", "article:write", "article:delete", "file:read", "ROLE_DEVELOPER"],
        attributes: {tenant: "acme", org: "acme", email: "ada@acme.test"},
        authenticated: true
      });
    });

    it("marks every demo identity as authenticated", async () => {
      for (const name of ["ada", "bob", "admin"]) {
        expect((await store.find(name)).authenticated).toBe(true);
      }
    });

    it("returns null for an unknown name", async () => {
      expect(await store.find("nobody")).toBeNull();
    });

    it("is case sensitive on the name", async () => {
      expect(await store.find("Ada")).toBeNull();
    });

    it("gives every account the role prefix that inGrant checks", async () => {
      const all = [await store.find("ada"), await store.find("bob"), await store.find("admin")];
      const roles = all.flatMap(identity => identity.grants.filter(grant => !grant.includes(":")));
      expect(roles.length).toBeGreaterThan(0);
      for (const role of roles) {
        expect(role.startsWith("ROLE_")).toBe(true);
      }
    });
  });

  describe("passwordOf", () => {
    it("returns a scrypt hash that verifies against the demo password", async () => {
      const hash = await store.passwordOf("ada");
      expect(hash.startsWith("scrypt$")).toBe(true);
      expect(await new ScryptPasswordHasher().verify("secret", hash)).toBe(true);
    });

    it("does not verify a wrong password", async () => {
      const hash = await store.passwordOf("ada");
      expect(await new ScryptPasswordHasher().verify("wrong", hash)).toBe(false);
    });

    it("returns null for an unknown name", async () => {
      expect(await store.passwordOf("nobody")).toBeNull();
    });

    it("hashes lazily and caches the promise", async () => {
      const first = store.passwordOf("bob");
      const second = store.passwordOf("bob");
      expect(await first).toBe(await second);
    });

    it("keeps the hash stable across calls", async () => {
      expect(await store.passwordOf("admin")).toBe(await store.passwordOf("admin"));
    });
  });

  describe("describe", () => {
    it("lists accounts without exposing secrets", () => {
      const accounts = store.describe();
      expect(accounts.map(item => item.name).sort()).toEqual(["ada", "admin", "bob"]);
      for (const account of accounts) {
        expect(Object.keys(account).sort()).toEqual(["attributes", "grants", "name"]);
      }
    });

    it("reports the grants each demo account carries", () => {
      const admin = store.describe().find(item => item.name === "admin");
      expect(admin.grants).toContain("ROLE_ADMIN");
    });
  });
});
