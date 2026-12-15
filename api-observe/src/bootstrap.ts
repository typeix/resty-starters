import { createServer } from "http";
import { Logger, pipeServer } from "@typeix/resty";
import { pipeSwagger } from "@typeix/resty-swagger";
import { Application } from "@app/application";
import { SERVICE_NAME } from "@app/modules/telemetry/tracing";

/**
 * Boot the order service.
 *
 * **Tracing needs no step here.** `@ObserveConfiguration` publishes the provider while
 * `pipeServer` builds the graph, so the first request after boot is already traced. The only
 * teardown worth doing is closing the HTTP listener on `SIGINT`.
 *
 * The in-memory exporter holds every finished span until some client calls `POST /admin/reset`.
 * That is fine for a local example and for the suite; a deployment replaces the processor with a
 * `BatchSpanProcessor` and an OTLP exporter, which is a change inside `modules/telemetry/tracing.ts`
 * and nowhere else.
 */
async function bootstrap(): Promise<void> {
  const http = createServer();

  const serverInjector = await pipeServer(http, Application);
  const logger = serverInjector.getInjector(Application).get(Logger);

  await pipeSwagger(http, Application);

  const port = Number(process.env.PORT ?? 8080);
  http.listen(port);
  logger.info(`api-observe listening on ${port}`);
  logger.info(`tracing: ${SERVICE_NAME} via @typeix/resty-observe (in-memory exporter)`);
  logger.info("inspect spans at GET /admin/spans, reset them with POST /admin/reset");

  process.on("SIGINT", () => {
    logger.info("shutting down");
    http.close(() => process.exit(0));
  });
}

bootstrap().catch(error => {
  console.error(error);
  process.exit(1);
});
