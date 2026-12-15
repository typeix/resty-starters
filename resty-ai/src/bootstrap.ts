import {createServer} from "http";
import {getRouteDefinitions, Injector, Logger, pipeServer} from "@typeix/resty";
import {getAIRouteDefinitions, pipeAI} from "@typeix/resty-ai";
import {SwaggerModule} from "@typeix/resty-swagger";
import {Application} from "@app/application";

/**
 * Bootstraps the server.
 *
 * The order is the whole story:
 *
 * 1. `pipeServer` builds the module injector, installs the routes and publishes the injector on the
 *    root module. The security chain is installed here, because `@SecurityConfiguration` is read by
 *    `pipeServer` and turns into a global request interceptor;
 * 2. `pipeAI` finds that injector and registers the `@Chat` / `@Complete` routes through resty's own
 *    `createRouteHandler`. That is why the guard chain covers the AI endpoints — a handler registered
 *    with `router.post` directly would bypass the pipeline entirely;
 * 3. the OpenAPI document is assembled from **both** halves and mounted with `SwaggerModule.setup`,
 *    which is what `pipeSwagger` does internally. `pipeSwagger` cannot be used here: it builds its
 *    document from `getRouteDefinitions`, and `pipeAI` lands each route on the router as a bare rule,
 *    so that scanner sees an `@AIController` as a controller with no routes on it. `getAIRouteDefinitions`
 *    is the second half — without it the document lists the five resty routes and none of the `/agent/*`
 *    ones, which reads as an unregistered endpoint rather than as a documentation gap.
 *
 * **`pipeAI` reads the live module injector**, so controllers and toolsets are discovered from what
 * dependency injection actually provides rather than from the class decorators. A toolset that is not
 * registered as a module provider is therefore missing at boot, and the route reports
 * "No tools are available" at request time.
 *
 * No `tryShutdown` here, unlike `grpc-resty`: an AI request holds an upstream connection rather than a
 * server socket, and the abort signal wired to the response already stops a generation when the client
 * goes away.
 */
async function bootstrap(): Promise<void> {
  const http = createServer();
  const serverInjector = await pipeServer(http, Application);
  const logger = serverInjector.getInjector(Application).get(Logger);

  const moduleInjector = await pipeAI(http, Application);

  const document = SwaggerModule.createDocumentFromDefinitions(
    [
      ...getRouteDefinitions(moduleInjector),
      /** the root module, because `pipeAI` composes every AI path against its path */
      ...getAIRouteDefinitions(moduleInjector, Application)
    ],
    {
      info: {
        title: "Secured AI agent",
        version: "1.0.0",
        description: "A resty agent whose tools each carry their own authorization, on @typeix/resty-ai"
      }
    }
  );
  /**
   * The cast is at a library seam, not here: `SwaggerModule.setup` declares its injector as
   * `Injector`, while the `registerSwaggerRoutes` it forwards to accepts `Injector | SyncInjector`.
   * `pipeAI` hands back the union, so the narrower public signature is the one that complains.
   */
  SwaggerModule.setup("/docs", moduleInjector.getInjector(Application) as Injector, document, {yaml: true});

  const port = Number(process.env.PORT ?? 8080);
  http.listen(port);
  logger.info(`resty-ai listening on ${port}`);
  logger.info(`Swagger UI available at http://localhost:${port}/docs`);
  logger.info("seeded accounts: ada, bob, admin — the password is the account name");

  process.on("SIGTERM", () => {
    http.close();
  });
}

export default bootstrap();
