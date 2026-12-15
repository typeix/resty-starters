/**
 * Process entrypoint of the starter.
 *
 * The default export already invokes `bootstrap()`, so importing this module
 * starts the server as a side effect instead of exposing a reusable factory.
 * `pipeGraphQL` and `pipeSwagger` run after `pipeServer` because both read the
 * module injector it attaches to `AppModule` and throw when it is absent.
 *
 * The listen port is fixed at 8080 to keep the starter single-command; a real
 * deployment would read it from the environment.
 */

import {pipeServer} from "@typeix/resty";
import {pipeGraphQL} from "@typeix/resty-graphql";
import {pipeSwagger} from "@typeix/resty-swagger";
import {AppModule} from "@app/app.module";
import {createServer} from "http";

/**
 * Bootstraps server
 *
 * GraphQL and Swagger are mounted after `pipeServer`, which stores the module
 * injector both of them read the application from. Swagger documents the rest
 * routes only, the graphql endpoint publishes its own playground and SDL.
 *
 * @function
 * @name bootstrap
 *
 */
async function bootstrap() {
  const server = createServer();
  await pipeServer(server, AppModule);
  await pipeGraphQL(server, AppModule, {
    path: "/graphql",
    sdl: true,
    title: "Resty starter GraphQL"
  });
  await pipeSwagger(server, AppModule, {
    path: "/docs",
    yaml: true,
    info: {
      title: "Resty starter GraphQL",
      version: "1.0.0",
      description: "rest endpoints of the graphql starter, the schema is served on /graphql"
    }
  });
  server.listen(8080);
}

export default bootstrap();
