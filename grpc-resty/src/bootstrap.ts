import { Logger, pipeServer } from "@typeix/resty";
import { pipeSwagger } from "@typeix/resty-swagger";
import { grpcServer, pipeGrpc, shutdownGrpc } from "@typeix/resty-grpc";
import { createServer } from "http";
import { AppModule } from "@app/app.module";

/**
 * Bootstraps server
 *
 * Two listeners, one module graph. The order is the whole story:
 *
 * 1. `pipeServer` builds the module injector, installs the routes and publishes the injector on the
 *    root module;
 * 2. `pipeGrpc` finds that injector and reuses it, so a `shared_providers` service is one instance
 *    for both transports rather than one per pipe;
 * 3. `pipeSwagger` documents the HTTP routes. It describes REST only — a `@GrpcController` is not an
 *    `@Controller`, so rpcs never enter the OpenAPI document, and the gRPC surface is what
 *    `reflection: true` and `grpcurl` are for.
 *
 * gRPC owns its own listener: one port cannot serve both protocols, because grpc-js does the
 * framing. `pipeGrpc` returns the bound port, and `port: 0` lets the OS choose, which is what a test
 * wants.
 *
 * A gRPC-only service skips step 1 entirely — `pipeGrpc` builds the injector itself through
 * `createModuleInjector`, which is why `@typeix/resty` exports it since 9.5.0.
 */
async function bootstrap() {
  const http = createServer();
  const serverInjector = await pipeServer(http, AppModule);
  const logger = serverInjector.getInjector(AppModule).get(Logger);
  /**
   * `grpcServer` rather than `new Server()`: transport options such as
   * `maxReceiveMessageLength` and `keepalive` are read by the grpc-js `Server` **constructor**, and
   * `Server` has no `setOptions`. `pipeGrpc` refuses a configuration whose options cannot reach the
   * server instead of silently dropping a limit the service believes it has.
   */
  const grpc = grpcServer();
  const { port } = await pipeGrpc(grpc, AppModule, { port: Number(process.env.GRPC_PORT ?? 50051) });

  await pipeSwagger(http, AppModule, {
    path: "/docs",
    yaml: true,
    info: {
      title: "REST and gRPC",
      version: "1.0.0",
      description: "REST over HTTP and gRPC over its own port, sharing one typeix module graph"
    }
  });

  http.listen(Number(process.env.PORT ?? 8080));
  logger.info(`REST listening on ${Number(process.env.PORT ?? 8080)}, gRPC listening on ${port}`);

  /**
   * Drain before exit. Killing the process outright drops every in-flight call; `tryShutdown` lets
   * them finish and the timeout guarantees the process eventually exits.
   *
   * `health?.setStatus("NOT_SERVING")` first is what tells a Kubernetes probe to stop routing here,
   * so a rolling deploy stops sending traffic before the calls are drained.
   */
  process.on("SIGTERM", async () => {
    await shutdownGrpc(grpc, { timeoutMs: 10_000 });
    http.close();
  });
}

export default bootstrap();
