/**
 * Application entry point.
 *
 * Creates the HTTP server, hands it to resty, mounts the Swagger page and starts
 * listening on port 8080. The bootstrap promise is the default export, so an
 * importer can await a listening server instead of racing it.
 *
 * `pipeServer` resolves the root injector before it returns, which means the async
 * `DataSource` has already connected by the time `listen()` runs: a bad database
 * configuration fails startup rather than the first request.
 */

import {pipeServer} from "@typeix/resty";
import {pipeSwagger} from "@typeix/resty-swagger";
import {AppModule} from "@app/app.module";
import {createServer} from "http";

/**
 * Bootstraps server
 *
 * Swagger is mounted after `pipeServer`, the document is generated from the
 * routes the router actually registered.
 *
 * @function
 * @name bootstrap
 *
 */
async function bootstrap() {
  const server = createServer();
  await pipeServer(server, AppModule);
  await pipeSwagger(server, AppModule, {
    path: "/docs",
    yaml: true,
    info: {
      title: "TypeORM API",
      version: "1.0.0",
      description: "resty starter with TypeORM, Postgres and OpenAPI documentation"
    }
  });
  server.listen(8080);
}

export default bootstrap();
