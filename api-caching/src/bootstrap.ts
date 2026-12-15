import { createServer } from "http";
import { Logger, pipeServer } from "@typeix/resty";
import { pipeSwagger } from "@typeix/resty-swagger";
import { Application, redisStore } from "@app/application";
import { redisClient } from "@app/modules/cache/redis-store";

/**
 * Boot the catalogue service.
 *
 * **There is no caching pipe.** `@typeix/resty-caching` is transport agnostic — it is used by services
 * and repositories as much as by controllers — so `@CachingConfiguration` on the root module publishes
 * `CacheHub` as a shared provider during the boot and the decorators find it through the method
 * injector. The steps here are the same three every resty starter has, plus the Redis probe.
 *
 * **The probe runs before `pipeServer`, and that ordering is load bearing.** `@CachingConfiguration`
 * freezes its declaration when the module is imported, so the `redis` store has to be a real object by
 * then; `LateBoundStore` is. The hub is built lazily in a `useFactory`, so binding the discovered
 * client before the graph is built means the first cached call already reaches Redis.
 *
 * **Nothing here is required.** With no Redis listening the application comes up on the memory store,
 * every route still answers, and `GET /admin/health` reports which store the policy resolved to.
 */
async function bootstrap(): Promise<void> {
  const http = createServer();

  const found = await redisClient(process.env.REDIS_URL ?? "redis://127.0.0.1:6379");
  if (found === undefined) {
    // the `listing` policy stays on an empty store; `failOpen` keeps it a latency cost, not an outage
    console.warn("no Redis at " + (process.env.REDIS_URL ?? "redis://127.0.0.1:6379") + " — starting without it");
  } else {
    redisStore.bind(found.store);
  }

  const serverInjector = await pipeServer(http, Application);
  const logger = serverInjector.getInjector(Application).get(Logger);

  await pipeSwagger(http, Application);

  const port = Number(process.env.PORT ?? 8080);
  http.listen(port);
  logger.info(`api-caching listening on ${port}`);
  logger.info("policies: product (60s, negative 5s, memory), transient (10s, memory), listing (15s ±20%, redis)");
  logger.info(`redis store: ${redisStore.bound === undefined ? "not bound" : "bound"}`);

  process.on("SIGINT", () => {
    logger.info("shutting down");
    found?.client.close();
    http.close(() => process.exit(0));
  });
}

bootstrap().catch(error => {
  console.error(error);
  process.exit(1);
});
