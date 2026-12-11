import {createServer} from "http";
import {Logger, pipeServer} from "@typeix/resty";
import {pipeAI} from "@typeix/resty-ai";
import {pipeSwagger} from "@typeix/resty-swagger";
import {Application} from "~/application";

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
 * 3. `pipeSwagger` documents what steps 1 and 2 registered, and must run last for the document to
 *    contain both.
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

  await pipeAI(http, Application);

  await pipeSwagger(http, Application);

  const port = Number(process.env.PORT ?? 8080);
  http.listen(port);
  logger.info(`resty-ai listening on ${port}`);
  logger.info("seeded accounts: ada, bob, admin — the password is the account name");

  process.on("SIGTERM", () => {
    http.close();
  });
}

export default bootstrap();
