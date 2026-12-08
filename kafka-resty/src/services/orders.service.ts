/**
 * The round trip this starter is about.
 *
 * A REST call publishes an event to Kafka, and a Kafka controller consumes it. The service holds the
 * published events and the consumed ones, which is what lets a test — and a browser — assert that a
 * record actually made the journey rather than assuming it from a 201 response.
 *
 * Registered in `shared_providers`, so the REST controller and the Kafka controller resolve the same
 * instance. That sharing is the point: without it the consumer would write to a different store than
 * the endpoint reads, and the example would prove nothing.
 */

import {Injectable} from "@typeix/di";

/**
 * An event published to Kafka.
 */
export interface OrderCreated {
  /**
   * Identifier, also used as the partition key.
   */
  id: string;
  /**
   * Order total in the smallest unit, as an integer.
   */
  total: number;
  /**
   * Who placed it.
   */
  customer: string;
}

/**
 * A record the Kafka controller consumed.
 */
export interface ConsumedEvent {
  /**
   * Topic it arrived on.
   */
  topic: string;
  /**
   * Partition it arrived on.
   */
  partition: number;
  /**
   * Offset within that partition.
   */
  offset: string;
  /**
   * The decoded body.
   */
  body: OrderCreated;
  /**
   * The partition key the producer chose.
   */
  key?: string;
}

/**
 * Publishes order events and keeps the ledger a REST caller can read back.
 */
@Injectable()
export class OrdersService {
  /**
   * Events published, keyed by id.
   */
  private readonly published: Map<string, OrderCreated> = new Map();

  /**
   * Records consumed, in arrival order.
   */
  private readonly consumed: Array<ConsumedEvent> = [];

  /**
   * How many records have been consumed in total.
   */
  get consumedCount(): number {
    return this.consumed.length;
  }

  /**
   * Record an event as published.
   *
   * Kept separate from `publish` so the caller controls when the ledger is written, and so a test can
   * inspect it without a broker.
   *
   * @param event the event about to be published
   */
  rememberPublished(event: OrderCreated): void {
    this.published.set(event.id, event);
  }

  /**
   * An event that was published.
   *
   * @param id the order id
   * @returns the event, or `undefined` when it was never published
   */
  publishedOf(id: string): OrderCreated | undefined {
    return this.published.get(id);
  }

  /**
   * Record a consumed record.
   *
   * @param event what arrived
   */
  rememberConsumed(event: ConsumedEvent): void {
    this.consumed.push(event);
  }

  /**
   * Records consumed for one order id.
   *
   * @param id the order id
   * @returns every matching record, oldest first
   */
  consumedFor(id: string): Array<ConsumedEvent> {
    return this.consumed.filter(event => event.body?.id === id);
  }

  /**
   * Forget everything.
   *
   * Exists for the test suite, which needs a clean ledger between cases without rebuilding the
   * injector — a rebalance would otherwise be the only way to reset a partition-scoped worker.
   */
  reset(): void {
    this.published.clear();
    this.consumed.length = 0;
  }
}
