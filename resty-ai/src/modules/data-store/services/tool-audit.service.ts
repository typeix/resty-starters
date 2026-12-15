/**
 * The tool authorization audit trail.
 *
 * A tool is a capability the model can invoke on the caller's behalf, so every invocation is written
 * here — **grant and denial alike**. Recording only the calls that ran would hide the denials, and a
 * denial is the event worth keeping: it is either an attack or a grant that was configured wrong, and
 * the two look identical from the outside.
 *
 * Like the usage ledger this never throws. A tool that could fail its audit write would be a tool
 * whose refusal path is untrustworthy, which is exactly backwards.
 */

import {Inject, Injectable, Logger} from "@typeix/resty";
import {ToolAudit} from "@app/modules/data-store/entity/tool-audit.entity";
import {MongoDataSource} from "@app/modules/data-store/configs/mongo-data-source.service";

@Injectable()
export class ToolAuditService {

  @Inject() private readonly mongoDataSource: MongoDataSource;
  @Inject() private readonly logger: Logger;

  /**
   * Record one tool invocation and its decision.
   *
   * @param audit the decision to record; `input` is JSON encoded here so a caller can pass the
   *              validated object straight through
   */
  async record(audit: {
    tool: string;
    caller: string;
    decision: "granted" | "denied";
    permission?: string;
    reason?: string;
    input?: unknown;
    approvalRequired?: boolean;
  }): Promise<void> {
    let input: string;
    try {
      input = JSON.stringify(audit.input ?? {});
    } catch {
      /** a circular input is not worth failing the call over; the audit still says who asked for what */
      input = "[unserializable]";
    }
    try {
      const repository = await this.mongoDataSource.repository(ToolAudit);
      if (repository === undefined) {
        return;
      }
      await repository.insert(<ToolAudit>{
        tool: audit.tool,
        caller: audit.caller,
        decision: audit.decision,
        permission: audit.permission ?? "",
        reason: audit.reason ?? "",
        input,
        approvalRequired: audit.approvalRequired === true
      });
    } catch (error) {
      this.logger.error(
        {err: error, tool: audit.tool, caller: audit.caller},
        "the tool audit write failed, the decision itself stands"
      );
    }
  }

  /**
   * Every denied call for one tool, newest first.
   *
   * @param tool the tool name to filter on
   */
  async denialsFor(tool: string): Promise<Array<ToolAudit>> {
    const repository = await this.mongoDataSource.repository(ToolAudit);
    if (repository === undefined) {
      return [];
    }
    /**
     * `find`, not `createQueryBuilder`. The Mongo driver implements neither — a query builder throws
     * `TypeORMError: Query Builder is not supported by MongoDB`, and it throws at **runtime**, not at
     * boot, so the endpoint answers 500 only once someone actually asks.
     */
    return await repository.find({
      where: {tool, decision: "denied"},
      order: {at: "DESC"}
    });
  }
}
