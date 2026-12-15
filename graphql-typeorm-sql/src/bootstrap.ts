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
    title: "TypeORM GraphQL API"
  });
  await pipeSwagger(server, AppModule, {
    path: "/docs",
    yaml: true,
    info: {
      title: "TypeORM GraphQL API",
      version: "1.0.0",
      description: "rest endpoints of the graphql starter on top of typeorm and postgres"
    }
  });
  server.listen(8080);
}

export default bootstrap();
