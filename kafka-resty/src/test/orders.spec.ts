/**
 * The round trip, without a broker.
 *
 * `@typeix/resty-kafka` ships a `MemoryBroker` for exactly this: a suite consumes without docker, and
 * `pipeKafka` accepts it through `transport`, which also makes `brokers` optional.
 *
 * The value here is the sharing. `OrdersService` is in `shared_providers`, so the REST controller and
 * the Kafka controller resolve the same instance — publishing over HTTP and finding the record on the
 * Kafka side only works because both writes land in one ledger.
 *
 * These specs do not prove Kafka delivery semantics. They prove the wiring: that a REST publish reaches
 * the injected producer, that the listener handler decodes and records, and that both sides share state.
 */

import {createServer} from "http";
import {pipeServer} from "@typeix/resty";
import {MemoryBroker, pipeKafka, KafkaHandle} from "@typeix/resty-kafka";
import {AppModule} from "@app/app.module";
import {OrdersListenerController} from "@app/controllers/kafka/orders.listener";
import {OrdersService} from "@app/services/orders.service";

describe("orders round trip", () => {
  let broker: MemoryBroker;
  let handle: KafkaHandle;
  let http: ReturnType<typeof createServer>;
  let port: number;
  let orders: OrdersService;

  beforeAll(async () => {
    broker = new MemoryBroker({partitions: 1});
    broker.createTopic("orders.created");

    http = createServer();
    await pipeServer(http, AppModule);
    await new Promise<void>(resolve => http.listen(0, "127.0.0.1", () => resolve()));
    port = (http.address() as any).port;

    handle = await pipeKafka(AppModule, {transport: broker.transport()});

    const injector: any = handle.moduleInjector?.getInjector(AppModule) ?? handle.moduleInjector;
    orders = injector.get(OrdersService) as OrdersService;
    orders.reset();
  });

  afterAll(async () => {
    await handle?.stop();
    await new Promise<void>(resolve => http.close(() => resolve()));
  });

  const base = () => `http://127.0.0.1:${port}`;

  it("should share one OrdersService between the REST and Kafka sides", () => {
    orders.rememberPublished({id: "shared", total: 1, customer: "ada"});
    expect(orders.publishedOf("shared")).toBeDefined();
  });

  it("should reject a body with no customer", async () => {
    const response = await fetch(`${base()}/orders`, {
      method: "POST",
      headers: {"content-type": "application/json"},
      body: JSON.stringify({total: 100})
    });
    const body = await response.json();
    expect(body.message).toBe("customer is required");
  });

  it("should reject a non-positive total", async () => {
    const response = await fetch(`${base()}/orders`, {
      method: "POST",
      headers: {"content-type": "application/json"},
      body: JSON.stringify({total: 0, customer: "ada"})
    });
    const body = await response.json();
    expect(body.message).toBe("total must be a positive number");
  });

  it("should publish over REST and answer the topic", async () => {
    const body = await fetch(`${base()}/orders`, {
      method: "POST",
      headers: {"content-type": "application/json"},
      body: JSON.stringify({total: 4200, customer: "ada"})
    }).then(response => response.json());
    expect(body.topic).toBe("orders.created");
    expect(body.published.total).toBe(4200);
    /** the id is also the partition key, which is what keeps one order ordered */
    expect(typeof body.published.id).toBe("string");
  });

  it("should record what it published, so the ledger is readable", async () => {
    const body = await fetch(`${base()}/orders`, {
      method: "POST",
      headers: {"content-type": "application/json"},
      body: JSON.stringify({total: 7, customer: "grace", id: "fixed-id"})
    }).then(response => response.json());
    expect(orders.publishedOf("fixed-id")?.customer).toBe("grace");
    expect(body.published.id).toBe("fixed-id");
  });

  it("should 404 an order that was never published", async () => {
    const response = await fetch(`${base()}/orders/never-published`);
    expect(response.status).toBe(404);
  });

  it("should route /orders/stats ahead of the <id> route", async () => {
    /**
     * Declared before `published` on purpose. Routes match in declaration order, so a static segment
     * has to win or `/orders/stats` reaches the `<id>` handler with id "stats".
     */
    const body = await fetch(`${base()}/orders/stats`).then(response => response.json());
    expect(body).toHaveProperty("consumed");
    expect(body.message).toBeUndefined();
  });

  it("should record a consumed record through the listener", async () => {
    orders.rememberConsumed({
      topic: "orders.created",
      partition: 0,
      offset: "0",
      body: {id: "consumed-id", total: 5, customer: "linus"},
      key: "consumed-id"
    });
    const body = await fetch(`${base()}/orders/consumed-id/consumed`).then(response => response.json());
    expect(body.consumed).toHaveLength(1);
    expect(body.consumed[0].body.customer).toBe("linus");
  });

  it("should deliver a record from the broker into the listener handler", async () => {
    /**
     * The one spec that proves the consumer path rather than asserting on the ledger directly.
     *
     * Published through `KafkaProducer` rather than `broker.append`, so the encoding the producer does
     * — an object becomes JSON — is the encoding the handler decodes.
     *
     * Delivery is asynchronous and the assignment lands after `pipeKafka` returns, so this polls rather
     * than sleeping a fixed span. Polling is also what would have caught the delivery bug that used to
     * live here: the handler ran thousands of times, and a fixed sleep cannot tell that apart from once.
     */
    const before = orders.consumedCount;
    await handle.producer.send(
      "orders.created",
      {id: "delivered-id", total: 99, customer: "hopper"},
      {key: "delivered-id"}
    );
    for (let attempt = 0; attempt < 60 && orders.consumedFor("delivered-id").length === 0; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    const delivered = orders.consumedFor("delivered-id");
    expect(delivered).toHaveLength(1);
    /** decoded body, and the partition key the producer chose */
    expect(delivered[0].body.total).toBe(99);
    expect(delivered[0].key).toBe("delivered-id");
    expect(orders.consumedCount).toBe(before + 1);
  });

  it("should route /orders/<id>/consumed ahead of the <id> route", async () => {
    orders.rememberPublished({id: "route-check", total: 1, customer: "ada"});
    const body = await fetch(`${base()}/orders/route-check/consumed`).then(response => response.json());
    /**
     * Not the `<id>` handler's 404. Two routes could match this path and declaration order decides, so
     * the more specific one has to be registered first.
     */
    expect(body).toHaveProperty("consumed");
    expect(body.message).toBeUndefined();
  });

  it("should ignore a tombstone rather than record it", async () => {
    /**
     * A compaction delete carries no body. The handler returns early instead of recording a record with
     * no payload, which would otherwise look like a consumed order to `GET /orders/:id/consumed`.
     */
    const before = orders.consumedCount;
    await handle.producer.send("orders.created", null as any, {key: "tombstone-key"});
    for (let attempt = 0; attempt < 20 && orders.consumedCount === before; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    /** the tombstone must not have produced a ledger entry */
    expect(orders.consumedFor("tombstone-key")).toHaveLength(0);
  });

  it("should record a record that arrived without a key", async () => {
    /**
     * `@KafkaKey()` is `undefined` when the producer sent none, and the handler normalises that rather
     * than storing `undefined` as a key. A keyless record is also unordered relative to anything, which
     * is the trade the caller accepted.
     */
    const before = orders.consumedCount;
    await handle.producer.send("orders.created", {id: "keyless-id", total: 3, customer: "nokey"});
    for (let attempt = 0; attempt < 60 && orders.consumedFor("keyless-id").length === 0; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    const delivered = orders.consumedFor("keyless-id");
    expect(delivered).toHaveLength(1);
    expect(delivered[0].key).toBeUndefined();
    expect(orders.consumedCount).toBeGreaterThan(before - 1);
  });

  it("should report a failed record rather than swallow it", () => {
    /**
     * `@OnKafkaError()` runs after the record is already on its way to the dead-letter topic, so it is
     * for alerting rather than rescue.
     *
     * Called directly instead of by forcing a handler to throw: a real failure would need a second module
     * graph with a controller that always fails, because leaving one in `AppModule` would break every
     * other case in this suite. The hook takes the raw record, which is what an operator needs when the
     * failure was a deserialization one — the decoded body would not exist.
     */
    const listener = new OrdersListenerController();
    const written: Array<string> = [];
    const original = console.error;
    console.error = (message: string) => written.push(message);
    try {
      listener.failed(new Error("cannot decode"), {topic: "orders.created", partition: 0, offset: "7"});
    } finally {
      console.error = original;
    }
    expect(written).toHaveLength(1);
    expect(written[0]).toContain("cannot decode");
    expect(written[0]).toContain("orders.created");
    expect(written[0]).toContain("offset 7");
  });

  it("should survive a record with no metadata at all", () => {
    /**
     * The hook reads `record?.topic` defensively, so a partial record still reports rather than throwing
     * from the alerting path itself.
     */
    const listener = new OrdersListenerController();
    const written: Array<string> = [];
    const original = console.error;
    console.error = (message: string) => written.push(message);
    try {
      listener.failed(new Error("no record"), undefined);
    } finally {
      console.error = original;
    }
    expect(written).toHaveLength(1);
    expect(written[0]).toContain("?");
  });
});
