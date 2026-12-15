/**
 * The HTTP side: publish an order event to Kafka.
 *
 * The controller does not talk to `kafkajs`. It injects `KafkaProducer`, which `pipeKafka` attaches a
 * transport to before the application starts — so the producer is process wide, batches across
 * records and topics, and a handler never opens a connection per request.
 *
 * Two details that are easy to get wrong:
 *
 * - The **partition key** is the order id. Kafka only preserves order within a partition, so every
 *   record sharing a key lands on the same partition and stays ordered relative to the others.
 *   A keyless record is spread round-robin and has no ordering guarantee at all.
 * - The body is encoded by the producer: an object becomes JSON, a string UTF-8, a `Buffer` unchanged.
 *   The consumer declares the type it expects and decodes it on the way in.
 */

import {Body, Controller, GET, Inject, POST, PathParam, RouterError} from "@typeix/resty";
import {KafkaProducer} from "@typeix/resty-kafka";
import {ApiBody, ApiOperation, ApiParam, ApiProperty, ApiResponse, ApiTags} from "@typeix/resty-swagger";
import {OrderCreated, OrdersService} from "@app/services/orders.service";

/**
 * Topic every order event is published to.
 *
 * A constant rather than a literal in three places, so the publisher and the consumer cannot drift.
 */
export const ORDERS_TOPIC = "orders.created";

/**
 * Body of `POST /orders`.
 *
 * A class with `@ApiProperty` on every field: `@Body` decodes at runtime, but the OpenAPI document is
 * generated from the annotations. Undecorated fields yield `{"type":"object","properties":{}}` and a
 * Swagger body editor with nothing in it.
 */
export class CreateOrderBody {
  /**
   * Order total in the smallest unit.
   */
  @ApiProperty({type: Number, required: true, description: "order total in the smallest unit"})
  total?: number;

  /**
   * Who placed the order.
   */
  @ApiProperty({type: String, required: true, description: "who placed the order"})
  customer?: string;

  /**
   * Optional explicit order id. Generated when omitted.
   */
  @ApiProperty({type: String, required: false, description: "explicit order id, generated when omitted"})
  id?: string;
}

/**
 * REST surface for publishing order events.
 */
@ApiTags("orders")
@Controller({path: "/orders"})
export class OrdersController {
  /**
   * The shared ledger, the same instance the Kafka controller writes to.
   */
  @Inject() private orders: OrdersService;

  /**
   * The producer `pipeKafka` attached.
   */
  @Inject() private kafka: KafkaProducer;

  /**
   * Publish an order event.
   *
   * The 201 means **published**, not consumed. Kafka is asynchronous: the record is on its way to a
   * partition and nothing here waits for a handler, because there is no handler to wait for — the
   * broker decides who consumes it. `GET /orders/:id/consumed` is how a caller finds out.
   *
   * @param body the order to publish
   * @returns the event that was published, and the topic it went to
   */
  @POST()
  @ApiOperation({
    summary: "Publish an order event",
    description: "Publishes to `orders.created` and answers 201. The record is not consumed yet: Kafka is asynchronous."
  })
  @ApiBody({type: CreateOrderBody, required: true})
  @ApiResponse({status: 201, description: "published"})
  @ApiResponse({status: 400, description: "invalid order"})
  async create(@Body({type: CreateOrderBody, required: true}) body: CreateOrderBody): Promise<Record<string, any>> {
    const total = Number(body?.total);
    const customer = (body?.customer ?? "").trim();
    if (!Number.isFinite(total) || total <= 0) {
      throw new RouterError("total must be a positive number", 400);
    }
    if (customer === "") {
      throw new RouterError("customer is required", 400);
    }
    const event: OrderCreated = {
      id: (body.id ?? "").trim() || `order-${Date.now()}`,
      total,
      customer
    };
    /**
     * The key is the order id, which is what makes every event for one order stay ordered.
     */
    await this.kafka.send(ORDERS_TOPIC, event, {key: event.id});
    this.orders.rememberPublished(event);
    return {published: event, topic: ORDERS_TOPIC};
  }

  /**
   * Whether the listener has consumed an order yet — the half of the round trip REST cannot see.
   *
   * Declared **before** `published` on purpose. Routes are matched in declaration order, so the bare
   * `<id>` route would otherwise be tested first and swallow this path.
   *
   * @param id the order id
   * @returns every record consumed for that order
   */
  @GET("<id>/consumed")
  @ApiOperation({
    summary: "Records consumed for an order",
    description: "Empty until the Kafka listener has handled the record. This is how a caller closes the loop."
  })
  @ApiParam({name: "id", type: String})
  @ApiResponse({status: 200, description: "the consumed records"})
  consumed(@PathParam("id") id: string): Record<string, any> {
    return {id, consumed: this.orders.consumedFor(id)};
  }

  /**
   * How many records the listener has consumed in total, a cheap liveness signal for the consumer
   * side of the process.
   *
   * Also declared before `published`: a static segment must win over the placeholder.
   */
  @GET("/stats")
  @ApiOperation({summary: "Consumer counters"})
  @ApiResponse({status: 200, description: "the counters"})
  stats(): Record<string, any> {
    return {consumed: this.orders.consumedCount};
  }

  /**
   * What has been published for an order.
   *
   * Declared **last**, because it is the catch-all of the three. Two things keep it honest:
   *
   * - the placeholder is constrained, `<id:([\w-]+)>`, so the capture cannot cross a slash. An
   *   unqualified `<id>` compiles to `([\s\S]+)` instead, which is greedy and would swallow
   *   `/consumed` and `/stats` whole;
   * - the routes above are declared first, and matching is in declaration order — the first rule that
   *   matches wins, so a catch-all declared early would make everything after it unreachable.
   *
   * @param id the order id
   * @returns the published event
   * @throws RouterError when no event carries that id
   */
  @GET("<id:([\\w-]+)>")
  @ApiOperation({summary: "An event that was published"})
  @ApiParam({name: "id", type: String})
  @ApiResponse({status: 200, description: "the event"})
  @ApiResponse({status: 404, description: "unknown order"})
  published(@PathParam("id") id: string): Record<string, any> {
    const event = this.orders.publishedOf(id);
    if (event === undefined) {
      throw new RouterError(`no event published for "${id}"`, 404);
    }
    return {published: event, topic: ORDERS_TOPIC};
  }
}
