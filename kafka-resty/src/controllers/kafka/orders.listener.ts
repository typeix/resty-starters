/**
 * The Kafka side: consume what the REST endpoint published.
 *
 * `@KafkaController` takes a **consumer group**, not a port. Kafka has no inbound listener, so there is
 * nothing to bind: the broker fans records out to whoever joined the group, and one worker is created
 * per partition assignment. A rebalance creates a fresh worker and revokes the old one, which is why
 * the default scope is `"partition"` rather than `"singleton"`.
 *
 * Idempotency is the caller's responsibility. The default commit strategy is `"after-success"`, so a
 * crash after handling but before the commit replays the record — and with more than one instance in
 * the group, two workers can see the same record. This handler tolerates that by keying on the order
 * id.
 */

import {Inject} from "@typeix/di";
import {
  KafkaBody,
  KafkaController,
  KafkaKey,
  KafkaMessage,
  KafkaOffset,
  KafkaPartition,
  OnKafkaError,
  Topic
} from "@typeix/resty-kafka";
import {OrderCreated, OrdersService} from "@app/services/orders.service";

/**
 * Must match the topic `OrdersController` publishes to.
 */
const ORDERS_TOPIC = "orders.created";

/**
 * Consumes order events in the `orders-worker` group.
 */
@KafkaController({
  groupId: "orders-worker",
  /**
   * Read from the current end of each partition, the default.
   *
   * `fromBeginning: true` is tempting for an example but wrong here: the group's offset is committed
   * per group, so every restart of a *new* group re-reads the whole topic and the ledger fills with
   * records already handled. A starter that restarts often should not do that by default.
   */
  fromBeginning: false
})
export class OrdersListenerController {
  /**
   * The shared ledger, the same instance the REST controller reads.
   */
  @Inject() private orders: OrdersService;

  /**
   * Handle one order event.
   *
   * The parameters show what the record carries beyond its body:
   *
   * - `@KafkaBody()` is the decoded payload — an object here, because the producer JSON-encoded it;
   * - `@KafkaKey()` is the partition key the producer chose, the order id;
   * - `@KafkaPartition()` and `@KafkaOffset()` locate the record, which is what an operator asks for
   *   when replaying or debugging. The offset is a **string** because Kafka offsets exceed 2^53.
   *
   * @param body the decoded event
   * @param key the partition key
   * @param partition the partition it arrived on
   * @param offset its offset in that partition
   */
  @Topic(ORDERS_TOPIC)
  async created(
    @KafkaBody() body: OrderCreated,
    @KafkaKey() key: string,
    @KafkaPartition() partition: number,
    @KafkaOffset() offset: string
  ): Promise<void> {
    /**
     * A tombstone carries no body. Skipping it rather than throwing keeps a compaction delete from
     * being retried forever into the dead-letter topic.
     */
    if (body === null || body === undefined) {
      return;
    }
    this.orders.rememberConsumed({
      topic: ORDERS_TOPIC,
      partition,
      offset,
      body,
      key: key === undefined || key === null ? undefined : String(key)
    });
  }

  /**
   * A record that could not be handled, after the retry policy gave up.
   *
   * resty-kafka has already published the record to the dead-letter topic by the time this runs, so
   * the hook is for alerting, not for rescue. `@KafkaMessage()` gives the raw record as sent, which is
   * what an operator needs to see when the failure was a deserialization one — the decoded body would
   * not exist.
   *
   * @param error what went wrong
   * @param record the raw record, undecoded
   */
  @OnKafkaError()
  failed(error: Error, @KafkaMessage() record: any): void {
    /**
     * Deliberately minimal: a starter should not invent an alerting pipeline. The point is that the
     * hook exists and that a failure here is observable rather than silent.
     */
    console.error(
      `[orders-worker] record failed after retries: ${error.message} ` +
      `(topic ${record?.topic ?? "?"} partition ${record?.partition ?? "?"} offset ${record?.offset ?? "?"})`
    );
  }
}
