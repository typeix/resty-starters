/**
 * The tool authorization, which is the claim this starter is actually about.
 *
 * These specs call the tools **directly** rather than through a model. That is not a shortcut: the SDK
 * test double never invokes `execute` (see `test/fake-provider.ts`), so a route-level spec can prove a
 * toolset reached the SDK but cannot prove what happens inside a tool. The wiring those specs cover is
 * in `agent.controller.spec.ts`; the decision these cover is the one that has to be right.
 *
 * The audit trail is stubbed, and asserted on — a denial that is not recorded is a denial nobody can
 * investigate, so "was it written down" is part of the behaviour rather than a detail.
 */

import {ToolPolicyService} from "@app/modules/tools/tool-policy.service";
import {ToolContextService} from "@app/modules/tools/tool-context.service";
import {ToolAuditService} from "@app/modules/data-store/services/tool-audit.service";
import {guestIdentity} from "@typeix/resty-security";
import {ADA, ADMIN, BOB} from "@app/test/identities";

/**
 * A policy wired to a stubbed audit trail and a real context.
 *
 * The request is a plain object because the context keys on identity, not on a request shape — which
 * is exactly why a tool can use one as a key.
 */
function policyWith(): {
  policy: ToolPolicyService;
  context: ToolContextService;
  recorded: Array<any>;
} {
  const recorded: Array<any> = [];
  const audit = {record: async (row: any): Promise<void> => void recorded.push(row)} as unknown as ToolAuditService;
  const context = new ToolContextService();
  const policy = new ToolPolicyService();
  Object.assign(policy, {audit, context});
  return {policy, context, recorded};
}

describe("ToolPolicyService", () => {

  describe("the grant", () => {
    it("allows a caller who holds the permission", async () => {
      const {policy, context} = policyWith();
      const request = {};
      context.bind(request, ADA);
      await expect(policy.authorize("orders.find", {id: "ORD-42"}, request)).resolves.toEqual({
        allowed: true,
        permission: "orders:read",
        reason: ""
      });
    });

    it("refuses a caller who does not", async () => {
      const {policy, context} = policyWith();
      const request = {};
      context.bind(request, BOB);
      const decision = await policy.authorize("orders.refund", {id: "ORD-42"}, request);
      expect(decision.allowed).toBe(false);
      expect(decision.reason).toContain("orders:refund");
    });

    it("refuses a guest, because a guest holds nothing", async () => {
      const {policy, context} = policyWith();
      const request = {};
      context.bind(request, guestIdentity());
      const decision = await policy.authorize("orders.find", {id: "ORD-42"}, request);
      expect(decision.allowed).toBe(false);
      expect(decision.reason).toContain("not authenticated");
    });
  });

  describe("the argument, which the grant alone cannot cover", () => {
    it("refuses an order belonging to another tenant even when the grant holds", async () => {
      const {policy, context} = policyWith();
      const request = {};
      context.bind(request, ADA);
      /** ada holds orders:refund, but ORD-9 is not hers */
      const decision = await policy.authorize("orders.refund", {id: "ORD-9", reason: "test"}, request);
      expect(decision.allowed).toBe(false);
      expect(decision.reason).toContain("may not act on this argument");
    });

    it("allows the same caller on an order of her own tenant", async () => {
      const {policy, context} = policyWith();
      const request = {};
      context.bind(request, ADA);
      await expect(policy.authorize("orders.refund", {id: "ORD-42", reason: "test"}, request))
        .resolves.toMatchObject({allowed: true});
    });

    it("allows an internal tenant to reach an internal order", async () => {
      const {policy, context} = policyWith();
      const request = {};
      context.bind(request, ADMIN);
      await expect(policy.authorize("orders.refund", {id: "ORD-9", reason: "test"}, request))
        .resolves.toMatchObject({allowed: true});
    });
  });

  describe("failing closed", () => {
    it("refuses a tool with no declared permission", async () => {
      const {policy, context} = policyWith();
      const request = {};
      context.bind(request, ADMIN);
      const decision = await policy.authorize("orders.teleport", {}, request);
      expect(decision.allowed).toBe(false);
      expect(decision.reason).toContain("fail closed");
    });

    it("refuses when no caller was ever bound to the request", async () => {
      const {policy} = policyWith();
      /** never bound: the route handler did not run, or the tool outlived its request */
      const decision = await policy.authorize("orders.find", {id: "ORD-42"}, {});
      expect(decision.allowed).toBe(false);
      expect(decision.reason).toContain("no caller is bound");
    });

    it("tells an unbound request apart from a bound guest", async () => {
      const {policy, context} = policyWith();
      const unbound = await policy.authorize("orders.find", {}, {});
      const request = {};
      context.bind(request, guestIdentity());
      const bound = await policy.authorize("orders.find", {}, request);
      expect(unbound.reason).toContain("no caller is bound");
      expect(bound.reason).toContain("not authenticated");
    });
  });

  describe("the audit trail", () => {
    it("records a grant", async () => {
      const {policy, context, recorded} = policyWith();
      const request = {};
      context.bind(request, ADA);
      await policy.authorize("orders.find", {id: "ORD-42"}, request);
      expect(recorded).toHaveLength(1);
      expect(recorded[0]).toMatchObject({tool: "orders.find", caller: "ada", decision: "granted"});
    });

    it("records a denial, which is the row worth keeping", async () => {
      const {policy, context, recorded} = policyWith();
      const request = {};
      context.bind(request, BOB);
      await policy.authorize("orders.refund", {id: "ORD-42"}, request);
      expect(recorded).toHaveLength(1);
      expect(recorded[0]).toMatchObject({tool: "orders.refund", caller: "bob", decision: "denied"});
      expect(recorded[0].reason).toBeTruthy();
    });

    it("names the caller as guest when none is bound", async () => {
      const {policy, recorded} = policyWith();
      await policy.authorize("orders.find", {}, {});
      expect(recorded[0]).toMatchObject({caller: "guest", decision: "denied"});
    });
  });

  describe("allowedFor", () => {
    it("lists only the tools a caller may run", () => {
      const {policy} = policyWith();
      expect(policy.allowedFor(BOB)).toEqual(["orders.find", "orders.stats", "help.topics"]);
    });

    it("lists more for a caller with the refund grant", () => {
      const {policy} = policyWith();
      expect(policy.allowedFor(ADA)).toContain("orders.refund");
    });

    it("lists the admin tool only for an admin", () => {
      const {policy} = policyWith();
      expect(policy.allowedFor(ADMIN)).toContain("admin.wipeOrders");
      expect(policy.allowedFor(ADA)).not.toContain("admin.wipeOrders");
    });

    it("lists nothing for a guest", () => {
      const {policy} = policyWith();
      expect(policy.allowedFor(guestIdentity())).toEqual([]);
      expect(policy.allowedFor(undefined)).toEqual([]);
    });
  });
});

/**
 * The context service on its own, because the whole design rests on two different instances of it
 * meeting through one key.
 */
describe("ToolContextService", () => {
  it("resolves a caller bound under another instance", () => {
    /** what the controller does */
    const writer = new ToolContextService();
    /** what the tool resolves — a different instance, same request */
    const reader = new ToolContextService();
    const request = {};
    writer.bind(request, ADA);
    expect(reader.callerOf(request)).toBe(ADA);
  });

  it("distinguishes a bound guest from an unbound request", () => {
    const service = new ToolContextService();
    const request = {};
    expect(service.hasCaller(request)).toBe(false);
    service.bind(request, guestIdentity());
    expect(service.hasCaller(request)).toBe(true);
    expect(service.callerOf(request)?.authenticated).toBe(false);
  });

  it("ignores a key that is not an object", () => {
    const service = new ToolContextService();
    service.bind(null, ADA);
    service.bind("ada", ADA);
    expect(service.hasCaller(null)).toBe(false);
    expect(service.callerOf(undefined)).toBeUndefined();
  });
});
