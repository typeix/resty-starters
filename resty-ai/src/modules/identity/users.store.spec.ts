/**
 * The identity store.
 *
 * Worth testing rather than assuming: the whole authentication path depends on `passwordOf` returning a
 * hash the hasher can verify, and the hashes are derived **lazily** because `ScryptPasswordHasher.hash`
 * is async. A store that seeded them in a constructor would be impossible; one that derived them per
 * lookup would put a scrypt derivation on every login.
 *
 * The `find`/`passwordOf` contract is `null`, not `undefined`, because that is what `IdentityStore`
 * declares and what `LoginChecker` tests for.
 */

import {UsersStore} from "@app/modules/identity/users.store";
import {ScryptPasswordHasher} from "@typeix/resty-security";

describe("UsersStore", () => {

  describe("find", () => {
    it("resolves a known account with its grants", async () => {
      const store = new UsersStore();
      await expect(store.find("ada")).resolves.toMatchObject({
        name: "ada",
        authenticated: true,
        grants: expect.arrayContaining(["orders:refund"])
      });
    });

    it("answers null for an unknown name, which is the contract", async () => {
      const store = new UsersStore();
      await expect(store.find("mallory")).resolves.toBeNull();
    });

    it("carries a tenant attribute, which the tool scope check reads", async () => {
      const store = new UsersStore();
      const ada = await store.find("ada");
      const admin = await store.find("admin");
      expect(ada?.attributes?.tenant).toBe("acme");
      expect(admin?.attributes?.tenant).toBe("internal");
    });

    it("gives bob fewer grants than ada", async () => {
      const store = new UsersStore();
      const ada = await store.find("ada");
      const bob = await store.find("bob");
      expect(ada?.grants).toContain("orders:refund");
      expect(bob?.grants).not.toContain("orders:refund");
    });

    it("gives admin the grant no support account holds", async () => {
      const store = new UsersStore();
      const admin = await store.find("admin");
      const ada = await store.find("ada");
      expect(admin?.grants).toContain("ai:admin");
      expect(ada?.grants).not.toContain("ai:admin");
    });
  });

  describe("passwordOf", () => {
    it("returns a hash a hasher can verify", async () => {
      const store = new UsersStore();
      const stored = await store.passwordOf("ada");
      expect(stored).toBeTruthy();
      expect(stored).toMatch(/^scrypt\$/);
      await expect(new ScryptPasswordHasher().verify("ada", stored as string)).resolves.toBe(true);
    });

    it("rejects the wrong password", async () => {
      const store = new UsersStore();
      const stored = await store.passwordOf("ada");
      await expect(new ScryptPasswordHasher().verify("not-the-password", stored as string)).resolves.toBe(false);
    });

    it("answers null for an unknown name", async () => {
      const store = new UsersStore();
      await expect(store.passwordOf("mallory")).resolves.toBeNull();
    });

    /**
     * The laziness is the design: the first call derives, the rest read. Deriving on every login would
     * put a key derivation on the authentication path of every request.
     */
    it("derives once and reuses the hash", async () => {
      const store = new UsersStore();
      const first = await store.passwordOf("ada");
      const second = await store.passwordOf("ada");
      expect(first).toBe(second);
    });

    it("derives every seeded account, not just the first", async () => {
      const store = new UsersStore();
      await store.passwordOf("ada");
      for (const name of ["bob", "admin"]) {
        const stored = await store.passwordOf(name);
        expect(stored).toMatch(/^scrypt\$/);
        await expect(new ScryptPasswordHasher().verify(name, stored as string)).resolves.toBe(true);
      }
    });
  });

  describe("list", () => {
    it("returns the accounts without their hashes", async () => {
      const store = new UsersStore();
      const listed = store.list();
      expect(listed.map(item => item.name)).toEqual(["ada", "bob", "admin"]);
      /** a listing endpoint must not be able to leak a hash */
      expect(listed.every(item => !("password" in item))).toBe(true);
    });

    it("does not hand out the internal array", () => {
      const store = new UsersStore();
      const listed = store.list();
      listed[0].grants.push("ROLE_ADMIN");
      expect(store.list()[0].grants).not.toContain("ROLE_ADMIN");
    });
  });

  /**
   * The store deliberately has **no** `verify` method. `IdentityStore` declares `find` and
   * `passwordOf`, and `LoginChecker` owns the comparison — it verifies the candidate against the hash
   * and runs a dummy hash for an unknown name so the response time does not reveal which accounts
   * exist. A `verify` here would be a second, untimed-safe path to the same answer.
   */
  it("exposes the IdentityStore contract and nothing more", async () => {
    const store = new UsersStore();
    expect(typeof store.find).toBe("function");
    expect(typeof store.passwordOf).toBe("function");
    expect((store as any).verify).toBeUndefined();
  });

  it("verifies through the hasher the checker uses", async () => {
    const store = new UsersStore();
    const hasher = new ScryptPasswordHasher();
    const stored = await store.passwordOf("ada");
    await expect(hasher.verify("ada", stored as string)).resolves.toBe(true);
    await expect(hasher.verify("wrong", stored as string)).resolves.toBe(false);
    /** an unknown name has no hash, which is what makes the checker run its dummy */
    await expect(store.passwordOf("mallory")).resolves.toBeNull();
  });
});
