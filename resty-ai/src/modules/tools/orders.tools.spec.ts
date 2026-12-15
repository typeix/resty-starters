/**
 * What a tool actually returns, and what it refuses.
 *
 * The tools are called **directly**, for the reason spelled out in `test/fake-provider.ts`: the SDK
 * test double never invokes `execute`, so a route-level spec cannot reach this code. Constructing the
 * toolset by hand and calling the method is the only way to assert on the refusal paths, and it is also
 * the honest unit — the authorization is the behaviour under test, not the SDK's tool loop.
 *
 * The caller is bound through `ToolContextService` under a request object, exactly as the route
 * handler does, because that is the mechanism the tools depend on.
 */

import {Identity, guestIdentity} from "@typeix/resty-security";
import {OrdersTools} from "@app/modules/tools/orders.tools";
import {OrdersService} from "@app/modules/tools/orders.service";
import {ToolPolicyService} from "@app/modules/tools/tool-policy.service";
import {ToolContextService} from "@app/modules/tools/tool-context.service";
import {ToolAuditService} from "@app/modules/data-store/services/tool-audit.service";
import {AdminTools, HelpTools} from "@app/modules/tools/admin.tools";
import {ADA, ADMIN, BOB, NOTHING} from "@app/test/identities";

/**
 * A toolset wired the way the framework wires it: the policy and the context are real, the audit trail
 * is recorded, and the caller is bound under a request the tool can see.
 */
function toolsFor(caller: Identity | undefined): {
  tools: OrdersTools;
  admin: AdminTools;
  help: HelpTools;
  request: object;
  orders: OrdersService;
  recorded: Array<any>;
} {
  const recorded: Array<any> = [];
  const audit = {record: async (row: any): Promise<void> => void recorded.push(row)} as unknown as ToolAuditService;
  const context = new ToolContextService();
  const policy = new ToolPolicyService();
  Object.assign(policy, {audit, context});
  const orders = new OrdersService();
  const request = {};
  /**
   * `undefined` means **never bound**, which is a different state from a bound guest. The route handler
   * always binds — even a guest — so an unbound request is the one where it did not run.
   */
  if (caller !== undefined) {
    context.bind(request, caller);
  }

  const tools = new OrdersTools();
  Object.assign(tools, {orders, policy, context});
  (tools as any).request = request;

  const admin = new AdminTools();
  Object.assign(admin, {orders, policy});
  (admin as any).request = request;

  const help = new HelpTools();
  Object.assign(help, {policy});
  (help as any).request = request;

  return {tools, admin, help, request, orders, recorded};
}

describe("OrdersTools", () => {

  describe("orders.find", () => {
    it("returns the order to a caller who holds orders:read", async () => {
      const {tools} = toolsFor(ADA);
      await expect(tools.find({id: "ORD-42"}, {})).resolves.toMatchObject({
        id: "ORD-42",
        total: 12800,
        tenant: "acme"
      });
    });

    it("says so when the order does not exist", async () => {
      const {tools} = toolsFor(ADA);
      await expect(tools.find({id: "ORD-999"}, {})).resolves.toMatchObject({error: "no order \"ORD-999\""});
    });

    /**
     * `toolsFor(undefined)` binds the request to **no** caller, which is the state a tool is in when
     * the route handler never ran — an unbound request, not a guest. The policy tells the two apart, so
     * this asserts the unbound message and the other spec asserts the guest one.
     */
    it("refuses a request no caller was ever bound to, and records the refusal", async () => {
      const {tools, recorded} = toolsFor(undefined);
      const result = await tools.find({id: "ORD-42"}, {});
      expect(result).toMatchObject({error: expect.stringContaining("no caller is bound")});
      expect(recorded).toHaveLength(1);
      expect(recorded[0].decision).toBe("denied");
    });

    it("refuses a guest with a message that says so", async () => {
      const {tools} = toolsFor(guestIdentity());
      await expect(tools.find({id: "ORD-42"}, {})).resolves.toMatchObject({
        error: expect.stringContaining("not authenticated")
      });
    });
  });

  describe("orders.stats", () => {
    it("counts the orders", async () => {
      const {tools} = toolsFor(ADA);
      await expect(tools.stats({} as any, {})).resolves.toMatchObject({total: 3, refunded: 0});
    });
  });

  describe("orders.refund", () => {
    it("refunds an order the caller may touch", async () => {
      const {tools, orders} = toolsFor(ADA);
      await expect(tools.refund({id: "ORD-42", reason: "damaged"}, {})).resolves.toMatchObject({
        id: "ORD-42",
        refunded: true
      });
      expect(orders.find("ORD-42")?.refunded).toBe(true);
    });

    /**
     * The case the whole starter exists for. `ada` holds `orders:refund`, so the grant check passes;
     * `ORD-9` belongs to another tenant, so the scope check refuses it. A grant-only design would have
     * refunded it.
     */
    it("refuses another tenant's order even though the caller holds the grant", async () => {
      const {tools, orders, recorded} = toolsFor(ADA);
      const result = await tools.refund({id: "ORD-9", reason: "injected"}, {});
      expect(result).toMatchObject({tool: "orders.refund"});
      expect((result as any).error).toContain("may not act on this argument");
      expect(orders.find("ORD-9")?.refunded).toBe(false);
      expect(recorded[0]).toMatchObject({decision: "denied", tool: "orders.refund"});
    });

    it("refuses a caller who holds no refund grant at all", async () => {
      const {tools, orders} = toolsFor(BOB);
      const result = await tools.refund({id: "ORD-42", reason: "test"}, {});
      expect((result as any).error).toContain("does not hold");
      expect(orders.find("ORD-42")?.refunded).toBe(false);
    });

    it("lets an admin reach an internal order", async () => {
      const {tools} = toolsFor(ADMIN);
      await expect(tools.refund({id: "ORD-9", reason: "internal"}, {})).resolves.toMatchObject({refunded: true});
    });

    /**
     * A refusal is a **value**, not a throw. The SDK turns a throw into a `tool-error` part and gives
     * the model a round trip to react to it, which would let injected text retry the call.
     */
    it("returns a value rather than throwing, so the model cannot be goaded into a retry", async () => {
      const {tools} = toolsFor(BOB);
      await expect(tools.refund({id: "ORD-42", reason: "test"}, {})).resolves.toBeDefined();
    });
  });
});

describe("AdminTools", () => {
  it("refuses the wipe to a caller without ai:admin", async () => {
    const {admin, orders} = toolsFor(ADA);
    const result = await admin.wipeOrders({} as any, {});
    expect((result as any).error).toContain("does not hold");
    expect(orders.list()).toHaveLength(3);
  });

  it("wipes for an admin", async () => {
    const {admin, orders} = toolsFor(ADMIN);
    await expect(admin.wipeOrders({} as any, {})).resolves.toMatchObject({wiped: 3});
    expect(orders.list()).toHaveLength(0);
  });
});

describe("HelpTools", () => {
  /**
   * "Open" here means open to any **identified** caller, not to anyone: the declared permission is
   * `ai:chat`, so an authenticated caller with no grants at all is still refused. That is the policy
   * failing closed, and it is worth a spec of its own rather than an assumption.
   */
  it("still refuses an identified caller who holds no grants", async () => {
    const nobody = NOTHING;
    const {help} = toolsFor(nobody);
    await expect(help.topics({} as any, {})).resolves.toMatchObject({
      error: expect.stringContaining("does not hold")
    });
  });

  it("answers a caller who holds ai:chat", async () => {
    const {help} = toolsFor(BOB);
    await expect(help.topics({} as any, {})).resolves.toMatchObject({
      topics: expect.arrayContaining(["refunds"])
    });
  });

  it("refuses a guest, who is not identified", async () => {
    const {help} = toolsFor(guestIdentity());
    await expect(help.topics({} as any, {})).resolves.toMatchObject({
      error: expect.stringContaining("not authenticated")
    });
  });
});
