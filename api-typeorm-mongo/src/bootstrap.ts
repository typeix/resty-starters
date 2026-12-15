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
      title: "TypeORM Mongo API",
      version: "1.0.0",
      description: "resty starter with TypeORM, MongoDB and OpenAPI documentation"
    }
  });
  server.listen(8080);
}

export default bootstrap();
