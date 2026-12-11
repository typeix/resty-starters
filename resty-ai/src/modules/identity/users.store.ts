/**
 * The identity store the authenticator reads.
 *
 * Implements `IdentityStore` from `@typeix/resty-security` — `find(name)` and `passwordOf(name)` —
 * because that interface is the **only** thing `LoginChecker` needs: it resolves the hash, verifies
 * the candidate against it, and then asks for the identity. Nothing else in the security package has
 * to know where accounts live.
 *
 * A `Map` rather than a table: this starter is about the AI surface, not about user management, and a
 * database-backed store would add a connection to every example without teaching anything new.
 *
 * **The hashes are derived once, on first use, then cached.** `ScryptPasswordHasher.hash` is async,
 * so seeding them in a constructor is impossible, and deriving them per lookup would put a scrypt
 * derivation on the authentication path of every request. `ensureHashed()` closes that gap: the first
 * caller pays for three derivations, everyone after reads a `Map`.
 *
 * Three accounts, chosen so the tool authorization is readable: `ada` may read **and** refund, `bob`
 * may only read, and `admin` holds both plus the admin grant. The difference between `ada` and `bob`
 * is what makes `orders.refund` worth demonstrating.
 */

import {Injectable} from "@typeix/resty";
import {Identity, ScryptPasswordHasher, identityOf} from "@typeix/resty-security";

@Injectable()
export class UsersStore {

  private readonly hasher = new ScryptPasswordHasher();
  private hashed = false;

  /** name to grants, and the password derived from the name so the file carries no secret */
  private readonly accounts: Record<string, Array<string>> = {
    ada: ["ROLE_USER", "orders:read", "orders:refund", "ai:chat", "ai:tools"],
    bob: ["ROLE_USER", "orders:read", "ai:chat"],
    admin: ["ROLE_ADMIN", "ROLE_USER", "orders:read", "orders:refund", "ai:chat", "ai:tools", "ai:admin"]
  };

  private readonly hashes = new Map<string, string>();

  /**
   * Derive every seeded password once.
   *
   * Idempotent — the flag makes the second and later calls free, so an authenticator that asks
   * before every login re-derives nothing. The derivations run in parallel because they are
   * independent.
   */
  async ensureHashed(): Promise<void> {
    if (this.hashed === true) {
      return;
    }
    await Promise.all(Object.keys(this.accounts).map(async name => {
      this.hashes.set(name, await this.hasher.hash(name));
    }));
    this.hashed = true;
  }

  /**
   * Resolve an identity by name.
   *
   * The contract asks for `null` rather than `undefined` for an unknown name, and `LoginChecker`
   * tests for both, but answering `null` keeps the interface honest.
   *
   * @param name the account name
   * @returns the identity, or `null`
   */
  async find(name: string): Promise<Identity | null> {
    const grants = this.accounts[name];
    if (grants === undefined) {
      return null;
    }
    return identityOf({
      name,
      grants,
      authenticated: true,
      /** the tenant rides along so a rule can isolate by it without a second lookup */
      attributes: {tenant: name === "admin" ? "internal" : "acme"}
    });
  }

  /**
   * The stored password hash of a name.
   *
   * Hashing is triggered here rather than at boot, so the store works whether or not anything calls
   * it first.
   *
   * @param name the account name
   * @returns the hash, or `null` for an unknown name
   */
  async passwordOf(name: string): Promise<string | null> {
    if (this.accounts[name] === undefined) {
      return null;
    }
    await this.ensureHashed();
    return this.hashes.get(name) ?? null;
  }

  /**
   * Every seeded account without its secrets, for the demo listing.
   */
  list(): Array<{name: string; grants: Array<string>}> {
    return Object.keys(this.accounts).map(name => ({name, grants: [...this.accounts[name]]}));
  }
}
