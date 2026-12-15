/**
 * The administrative tool, and the one that proves a route allowlist is not an authorization.
 *
 * `admin.wipeOrders` is **not** declared by the `/agent/support` route, so the model never sees it
 * there. That alone is not a safeguard: `tools: [...]` narrows what the *model is offered*, and a
 * caller who can influence the prompt could still get a tool called if the route exposed it. The
 * policy check is what actually stops it, and it is why this tool declares `ai:admin` — a grant only
 * `admin` holds.
 *
 * `help.topics` is the least restrictive entry: its permission is `ai:chat`, which every authenticated
 * account holds, so it answers a caller who holds no *tool* grant at all. It is still not open to a
 * guest, and still refused for an identified caller with no grants — "open" in a policy table means
 * "open to the weakest grant we hand out", not "open to anyone".
 *
 * Both classes take the request in a constructor parameter for the same reason `OrdersTools` does —
 * see `ToolContextService`.
 */

import {Inject} from "@typeix/resty";
import {AiTool, AiToolset} from "@typeix/resty-ai";
import {IncomingMessage} from "http";
import {z} from "zod";
import {OrdersService} from "@app/modules/tools/orders.service";
import {ToolPolicyService} from "@app/modules/tools/tool-policy.service";

@AiToolset({prefix: "admin."})
export class AdminTools {

  @Inject() private readonly orders: OrdersService;
  @Inject() private readonly policy: ToolPolicyService;

  constructor(@Inject(IncomingMessage) private readonly request?: IncomingMessage) {
  }

  /**
   * Drop every order. Destructive, and only `ai:admin` reaches it.
   *
   * @param input the validated empty object
* @param _execution the SDK execution options, unused here
   */
  @AiTool({
    description: "Delete every order. Destructive and irreversible.",
    inputSchema: z.object({}),
    needsApproval: true
  })
  async wipeOrders(input: Record<string, never>, _execution: any): Promise<unknown> {
    const decision = await this.policy.authorize("admin.wipeOrders", input, this.request);
    if (!decision.allowed) {
      return {error: decision.reason, tool: "admin.wipeOrders"};
    }
    return this.orders.wipe();
  }
}

/**
 * Read-only reference data, open to every authenticated caller.
 *
 * A separate toolset because the prefix differs — `help.` rather than `admin.` — and because the
 * least restrictive permission deserves to be visible as its own declaration rather than as an absence
 * of restriction.
 */
@AiToolset({prefix: "help."})
export class HelpTools {

  @Inject() private readonly policy: ToolPolicyService;

  /**
   * The token is **required** here, and an argument-less `@Inject()` is a silent trap.
   *
   * `emitDecoratorMetadata` emits `design:paramtypes` from the declared types, and a parameter whose
   * token was not passed carries no token to record — the array entry comes out `undefined`. The
   * injector then walks that list and dies with
   * `TypeError: Cannot read properties of undefined (reading 'useClass')`, from
   * `SyncInjector.getProviders`, with nothing naming the class.
   *
   * Passing the constructor is what gives the metadata something to emit.
   */
  constructor(@Inject(IncomingMessage) private readonly request?: IncomingMessage) {
  }

  /**
   * The list of help topics.
   *
   * @param input the validated empty object
* @param _execution the SDK execution options, unused here
   */
  @AiTool({
    description: "The list of help topics a support agent can answer about.",
    inputSchema: z.object({})
  })
  async topics(input: Record<string, never>, _execution: any): Promise<unknown> {
    const decision = await this.policy.authorize("help.topics", input, this.request);
    if (!decision.allowed) {
      return {error: decision.reason};
    }
    return {topics: ["refunds", "shipping", "invoices", "cancellations"]};
  }
}
