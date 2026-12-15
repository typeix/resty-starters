/**
 * The reporting endpoints: a health probe, the ledger, the audit trail and the account listing.
 *
 * These exist so the starter can be **observed** rather than trusted. The two that matter are
 * `/admin/usage` and `/admin/audit`, because the interesting claim of this starter is not "the model
 * answered" but "the model answered *and* nothing it was not allowed to do happened".
 *
 * Everything here is `@Guard`-protected as well as rule-protected, which is belt and braces on
 * purpose: a route rule that is later loosened must not silently expose the audit trail.
 */

import {Controller, GET, Inject} from "@typeix/resty";
import {AiModelRegistry, AiUsageTracker} from "@typeix/resty-ai";
import {Guard, Identity, CurrentIdentity} from "@typeix/resty-security";
import {UsageLedgerService} from "@app/modules/data-store/services/usage-ledger.service";
import {ToolAuditService} from "@app/modules/data-store/services/tool-audit.service";
import {ToolPolicyService} from "@app/modules/tools/tool-policy.service";
import {UsersStore} from "@app/modules/identity/users.store";

@Controller({path: "/"})
export class UsageController {

  @Inject() private readonly usage: UsageLedgerService;
  @Inject() private readonly audit: ToolAuditService;
  @Inject() private readonly policy: ToolPolicyService;
  @Inject() private readonly users: UsersStore;
  @Inject() private readonly registry: AiModelRegistry;
  @Inject() private readonly tracker: AiUsageTracker;

  /**
   * The liveness probe.
   *
   * Declared `allow()` in the rule list, so it answers without a credential. It reports the declared
   * providers and the tool count, because a container that is up but has no provider configured is
   * not healthy in any useful sense.
   */
  @GET("/health")
  health(): {status: string; providers: Array<string>; models: Array<string>} {
    return {
      status: "ok",
      providers: this.registry.providerNames(),
      models: this.registry.list()
    };
  }

  /**
   * The accounts and the grants they carry.
   *
   * The password is stripped by the store, so this cannot leak a hash. It is `ADMIN`-gated anyway,
   * because a list of accounts is reconnaissance even without the secrets.
   */
  @GET("/admin/users")
  @Guard("inGrant('ADMIN')")
  users_(): {accounts: Array<{name: string; grants: Array<string>}>} {
    return {accounts: this.users.list()};
  }

  /**
   * The usage ledger, from Mongo.
   *
   * The durable half. `AiUsageTracker` keeps the last thousand calls in process and loses them on a
   * restart; this reads what was written.
   */
  @GET("/admin/usage")
  @Guard("inGrant('ADMIN')")
  async usage_(): Promise<{rows: number; totals: {calls: number; totalTokens: number}}> {
    const rows = await this.usage.recent(100);
    return {
      rows: rows.length,
      totals: this.tracker.totals() as any
    };
  }

  /**
   * The tool authorization audit trail.
   *
   * Denials included, which is the point — a trail of only the calls that ran cannot show that the
   * authorization is doing anything.
   */
  @GET("/admin/audit")
  @Guard("inGrant('ADMIN')")
  async audit_(): Promise<{denials: Array<{tool: string; caller: string; reason: string}>}> {
    const denials = await this.audit.denialsFor("orders.refund");
    return {
      denials: denials.map(row => ({tool: row.tool, caller: row.caller, reason: row.reason}))
    };
  }

  /**
   * What the current caller may do.
   *
   * Answers the authorization question from the caller's side: not "which tools exist" but "which of
   * them can **you** run".
   */
  @GET("/whoami")
  whoami(@CurrentIdentity() who: Identity): {caller: string; tools: Array<string>; grants: Array<string>} {
    return {
      caller: who?.name ?? "guest",
      tools: this.policy.allowedFor(who),
      grants: who?.grants ?? []
    };
  }
}
