/**
 * The identities the seeded accounts resolve to, for specs that do not boot the application.
 *
 * Built with `identityOf` rather than written as object literals, so a change to `UsersStore` shows up
 * here as a failure rather than being silently copied. The grants are the ones the store actually hands
 * the guard chain, and `attributes.tenant` is what the tool scope check compares against.
 *
 * Specs that **do** boot the application do not need this — they authenticate over HTTP and let the
 * real store resolve the identity.
 */

import {Identity, identityOf} from "@typeix/resty-security";

/** may read **and** refund, but only inside her own tenant */
export const ADA: Identity = identityOf({
  name: "ada",
  grants: ["ROLE_USER", "orders:read", "orders:refund", "ai:chat", "ai:tools"],
  attributes: {tenant: "acme"}
});

/** may read, and may not refund — the gap that makes the tool authorization visible */
export const BOB: Identity = identityOf({
  name: "bob",
  grants: ["ROLE_USER", "orders:read", "ai:chat"],
  attributes: {tenant: "acme"}
});

/** holds everything, including the grant no support account has */
export const ADMIN: Identity = identityOf({
  name: "admin",
  grants: ["ROLE_ADMIN", "ROLE_USER", "orders:read", "orders:refund", "ai:chat", "ai:tools", "ai:admin"],
  attributes: {tenant: "internal"}
});

/** authenticated, but with no grants at all */
export const NOTHING: Identity = identityOf({
  name: "nobody",
  grants: [],
  attributes: {}
});
