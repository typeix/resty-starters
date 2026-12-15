/**
 * The persisted half of usage tracking.
 *
 * `AiUsageTracker` from `@typeix/resty-ai` records the last thousand calls in a process-local array
 * and says so in its own source: "an observability aid, not a billing ledger". This service is the
 * ledger, and the split is deliberate — the tracker answers "what is happening right now" in O(1)
 * with no I/O on the request path, while this writes a durable row that survives a restart and can be
 * attributed to a caller.
 *
 * Writes are **fire and forget on purpose**. A model call that took four seconds should not gain a
 * database round trip on its way out, and a ledger write failing must not turn a successful answer
 * into a 500. The failure is logged instead, which is the honest trade: the caller gets their
 * answer, and the gap is visible in the log rather than silently swallowed.
 */

import {Inject, Injectable, Logger} from "@typeix/resty";
import {UsageRecord} from "@app/modules/data-store/entity/usage-record.entity";
import {MongoDataSource} from "@app/modules/data-store/configs/mongo-data-source.service";

@Injectable()
export class UsageLedgerService {

  @Inject() private readonly mongoDataSource: MongoDataSource;
  @Inject() private readonly logger: Logger;

  /**
   * Append one finished call to the ledger.
   *
   * Never throws. The returned promise resolves once the write has been **attempted**, so a caller
   * can await it in a spec without the assertion depending on a database being reachable.
   *
   * @param record the call to record; `at` and `id` are left to Mongo
   */
  async append(record: Partial<UsageRecord>): Promise<void> {
    try {
      const repository = await this.mongoDataSource.repository(UsageRecord);
      if (repository === undefined) {
        return;
      }
      await repository.insert(<UsageRecord>record);
    } catch (error) {
      this.logger.error(
        {
          err: error,
          model: record.model,
          caller: record.caller
        },
        "the usage ledger write failed, the call itself succeeded"
      );
    }
  }

  /**
   * Total tokens spent by one caller.
   *
   * @param caller the identity name to sum over
   * @returns the number of tokens, 0 when nothing has been recorded
   */
  async tokensFor(caller: string): Promise<number> {
    const repository = await this.mongoDataSource.repository(UsageRecord);
    if (repository === undefined) {
      return 0;
    }
    /**
     * `find`, not `createQueryBuilder`. The Mongo driver implements neither, and a query builder throws
     * `TypeORMError: Query Builder is not supported by MongoDB` at **runtime** rather than at boot — so
     * the endpoint would answer 500 only once someone actually asked.
     */
    const rows = await repository.find({where: {caller}});
    return rows.reduce((total, row) => total + Number(row.totalTokens ?? 0), 0);
  }

  /**
   * The most recent calls, newest first.
   *
   * @param limit how many rows to return
   */
  async recent(limit: number): Promise<Array<UsageRecord>> {
    const repository = await this.mongoDataSource.repository(UsageRecord);
    if (repository === undefined) {
      return [];
    }
    return await repository.find({order: {at: "DESC"}, take: limit});
  }
}
