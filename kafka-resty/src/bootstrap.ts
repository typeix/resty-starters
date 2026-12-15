import {pipeServer} from "@typeix/resty";
import {pipeSwagger} from "@typeix/resty-swagger";
import {pipeKafka} from "@typeix/resty-kafka";
import {createServer} from "http";
import {Kafka} from "kafkajs";
import {AppModule} from "@app/app.module";

/**
 * Topic the application publishes to and consumes from.
 *
 * Created at boot so a fresh broker works. Without it the consumer's first metadata request fails with
 * `This server does not host this topic-partition` and kafkajs rejects the promise, which took the
 * process down before a single request could be served — reproducible after `docker compose down -v`,
 * when the topic does not exist yet. Auto-create on the broker would eventually make the topic, but
 * only on the first *produce*, and a consumer that subscribes first still races it.
 */
const ORDERS_TOPIC = "orders.created";

/**
 * Make sure the topic exists before the consumers subscribe.
 *
 * Best-effort by design: a broker that refuses `createTopics` (auto-create already made it, or the
 * principal lacks the ACL) is not a reason to fail the boot, so the error is logged and the consumer
 * gets its chance anyway.
 *
 * @param brokers the broker list, matching the module configuration
 * @param clientId the client id to connect with
 */
async function ensureTopic(brokers: Array<string>, clientId: string): Promise<void> {
  const admin = new Kafka({brokers, clientId}).admin();
  try {
    await admin.connect();
    await admin.createTopics({
      topics: [{topic: ORDERS_TOPIC, numPartitions: 1}],
      /** a topic that already exists is the normal case, not an error */
      waitForLeaders: false
    });
  } catch (error) {
    console.warn(`could not create "${ORDERS_TOPIC}" (continuing): ${(error as Error).message}`);
  } finally {
    await admin.disconnect();
  }
}

/**
 * Bootstraps server
 *
 * One process, one module graph, two ways in. The order matters and is the documented pattern:
 *
 * 1. `ensureTopic` creates the topic, so the consumer below does not race a broker that has never
 *    seen it;
 * 2. `pipeServer` builds the module injector and installs the REST routes;
 * 3. `pipeKafka` reuses that injector, so `OrdersService` is one instance for both sides;
 * 4. `pipeSwagger` documents the REST routes. A `@KafkaController` is not an `@Controller`, so no
 *    topic appears in the OpenAPI document — Kafka has no HTTP surface to document.
 *
 * `pipeKafka` takes **no server and no port**, unlike `pipeGrpc`. Kafka has no inbound listener: the
 * broker fans records out to whoever joined the group, so there is nothing to bind. Consumers start in
 * the background and the returned handle is what a process needs to stop cleanly and to answer a
 * readiness probe.
 */
async function bootstrap() {
  const brokers = [process.env.KAFKA_BROKERS ?? "localhost:9092"];
  await ensureTopic(brokers, "kafka-resty-bootstrap");

  const http = createServer();
  await pipeServer(http, AppModule);

  const kafka = await pipeKafka(AppModule);

  await pipeSwagger(http, AppModule, {
    path: "/docs",
    yaml: true,
    info: {
      title: "REST and Kafka",
      version: "1.0.0",
      description: "A REST endpoint publishing to Kafka and a Kafka listener consuming it, on one module graph"
    }
  });

  http.listen(Number(process.env.PORT ?? 8080));

  /**
   * `health()` reports every group's connectivity, assignments and lag — the equivalent of a
   * readiness probe for a consumer, and the fastest way to see that a worker joined and was assigned a
   * partition rather than assuming it.
   */
  const snapshot = kafka.health();
  console.log(`REST listening on ${Number(process.env.PORT ?? 8080)}`);
  for (const group of snapshot.groups ?? []) {
    console.log(`kafka group "${group.groupId}": ${JSON.stringify(group)}`);
  }

  /**
   * Drain before exit. `stop()` leaves the groups and revokes every worker rather than abandoning it,
   * so an `afterRevoke` hook runs and in-flight records settle. Killing the process outright would
   * drop them and let the broker redeliver on another member.
   */
  process.on("SIGTERM", async () => {
    await kafka.stop();
    http.close();
  });
}

export default bootstrap();
