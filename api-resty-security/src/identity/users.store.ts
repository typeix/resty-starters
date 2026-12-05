import {Injectable} from "@typeix/resty";
import {Identity, IdentityStore, ScryptPasswordHasher, identityOf} from "@typeix/resty-security";

interface UserRecord {
  password: string;
  grants: Array<string>;
  attributes: Record<string, any>;
}

/**
 * In-memory identity store.
 *
 * A real application replaces this with a database lookup, see the README of
 * `@typeix/resty-security`: `IdentityStore` only asks "who has this name" and
 * "what is their stored hash", so the rest of the application is unaffected.
 *
 * Passwords are hashed lazily on first use, so no committed hash can drift from
 * the password documented here. Every demo account uses the password `secret`.
 */
@Injectable()
export class UsersStore implements IdentityStore {

  private readonly hasher = new ScryptPasswordHasher();
  private readonly hashes = new Map<string, Promise<string>>();
  private readonly users = new Map<string, UserRecord>([
    ["ada", {
      password: "secret",
      grants: ["ROLE_EDITOR", "article:write", "article:delete", "file:read", "ROLE_DEVELOPER"],
      attributes: {tenant: "acme", org: "acme", email: "ada@acme.test"}
    }],
    ["bob", {
      password: "secret",
      grants: ["ROLE_VIEWER", "article:read", "file:read", "ROLE_AUDITOR"],
      attributes: {tenant: "globex", org: "globex", email: "bob@globex.test"}
    }],
    ["admin", {
      password: "secret",
      grants: ["ROLE_ADMIN", "export:write", "file:read", "ROLE_DEVELOPER", "article:write"],
      attributes: {tenant: "acme", org: "acme", email: "admin@acme.test"}
    }]
  ]);

  async find(name: string): Promise<Identity | null> {
    const user = this.users.get(name);
    if (user === undefined) {
      return null;
    }
    return identityOf({name, grants: user.grants, attributes: user.attributes});
  }

  async passwordOf(name: string): Promise<string | null> {
    const user = this.users.get(name);
    if (user === undefined) {
      return null;
    }
    if (!this.hashes.has(name)) {
      this.hashes.set(name, this.hasher.hash(user.password));
    }
    return this.hashes.get(name);
  }

  /**
   * Demo helper: the accounts a caller may try, with their attributes but no secrets
   */
  describe(): Array<{name: string; grants: Array<string>; attributes: Record<string, any>}> {
    return Array.from(this.users.entries()).map(([name, user]) => ({
      name,
      grants: user.grants,
      attributes: user.attributes
    }));
  }
}
