# REST and Kafka in one process

A starter where a REST endpoint **publishes to Kafka** and a Kafka controller **consumes** the record,
both on one typeix module graph.

`OrdersService` sits in `shared_providers`, so the REST controller and the listener resolve **the same
instance**. That is what makes the round trip observable: `POST /orders` publishes, the listener
consumes, and `GET /orders/:id/consumed` shows the record arriving.

Requires Node.js `^26.0.0` and a broker from the workspace `docker-compose.yml`.

## What it shows

| File | Demonstrates |
|---|---|
| `src/controllers/rest/orders.controller.ts` | publishing with `KafkaProducer`, `<id>` routes, `@Body()` |
| `src/controllers/kafka/orders.listener.ts` | `@KafkaController`, `@Topic`, `@KafkaBody`, `@KafkaKey`, `@OnKafkaError` |
| `src/app.module.ts` | `@KafkaConfiguration` beside `@RootModule`, `shared_providers` as the singleton |
| `src/bootstrap.ts` | `pipeServer` then `pipeKafka` on one graph, topic creation, graceful stop |
| `src/test/orders.spec.ts` | the wiring, driven through the package's `MemoryBroker` |

## Running it

```bash
docker compose up -d --wait kafka     # from the workspace root
npm install
npm run build
npm start
```

REST listens on `8080` (`PORT` overrides); the broker is `localhost:9092` (`KAFKA_BROKERS` overrides).
Swagger is at <http://localhost:8080/docs>.

```bash
# publish
curl -s -X POST localhost:8080/orders -H 'content-type: application/json' \
     -d '{"total":4200,"customer":"ada"}'
# {"published":{"id":"order-1796761511754","total":4200,"customer":"ada"},"topic":"orders.created"}

# what the listener consumed
curl -s localhost:8080/orders/order-1796761511754/consumed

# consumer counters
curl -s localhost:8080/orders/stats
```

## Notes worth knowing

**`pipeKafka` takes no server and no port**, unlike `pipeGrpc`. Kafka has no inbound listener — the
broker fans records out to whoever joined the group — so there is nothing to bind. Call `pipeServer`
first and `pipeKafka` reuses the same module injector.

**Create the topic before the consumers subscribe.** A broker that has never seen the topic answers the
consumer's metadata request with `This server does not host this topic-partition`, and kafkajs rejects
the promise and takes the process down. Reproducible after `docker compose down -v`. `bootstrap.ts`
creates it, best-effort.

**Routes match in declaration order.** A bare `<id>` is greedy, so `/orders/stats` and
`/orders/<id>/consumed` must be declared *before* it. Verify a pattern with
`new RouteParser(path).isValid(url)` rather than assuming — an unconstrained `<>` compiles to
`([\s\S]+)` and eats the whole tail.

**resty uses `<id>` placeholders, not `:id`.** `@GET(":id")` never registers a route at all.

**The partition key is the order id.** Kafka only orders within a partition, so every record sharing a
key lands on one partition. A keyless record is spread round-robin and has no ordering guarantee.

**The commit strategy is the caller's contract.** `commit: "after-success"` moves the offset after the
handler returned, so a crash replays the record — delivery is at-least-once, and handlers must be
idempotent. The package always sets `autoCommit: false` itself.

**`fromBeginning` defaults to the current end of the partition.** `true` re-reads the whole topic
whenever a *new* group starts, which fills the ledger with records already handled.

## Delivery semantics

`@typeix/resty-kafka` 9.5.0 redelivered every record indefinitely: `group.ts` set
`eachBatchAutoResolve: false` and never called `batch.resolveOffset()`, so one published record produced
**532 duplicate handler invocations**. **Fixed in 9.5.1**, which resolves the batch in both branches of
`handleBatch`.

The reason it was so hard to see is worth knowing, because the failure mode can recur. Nothing errors:
`CURRENT-OFFSET` advanced, `LAG` stayed 0, the group had one stable member, and no dead-letter topic
appeared. The offset **commits** correctly — it is the in-process *fetch cursor* that never moved, because
committing and resolving are two different things. If a handler ever looks like it is firing repeatedly,
count its invocations against distinct offsets rather than trusting `health()`.

`fromBeginning` defaults to the current end of the partition. `true` re-reads the whole topic whenever a
*new* group starts, which fills the ledger with records already handled.

## Not covered here

`@ServerStream`-style batching (`@Topic(topic, {batch: true})` with `@KafkaBatch()`), `commit: "manual"`
with `@KafkaContextParam().commitOffsets()`, per-controller interceptors, `scope: "message"` and
`"singleton"`, the dead-letter topic and `@OnKafkaError` rescue paths, and the `@SecurityConfiguration`
bridge. See the package README in the typeix monorepo.