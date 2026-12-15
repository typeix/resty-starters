import {pipeServer} from "@typeix/resty";
import {AppModule} from "@app/app.module";
import {createServer} from "http";
import {pipeWebSocket} from "@typeix/resty-ws";
import {pipeSwagger} from "@typeix/resty-swagger";

/**
 * Bootstraps server
 *
 * Swagger is mounted after `pipeServer`, it documents the http routes. The websocket
 * endpoint on `/ws` is described in the document info, OpenAPI has no vocabulary for
 * socket frames.
 *
 * @function
 * @name bootstrap
 *
 */
async function bootstrap() {
  const server = createServer();
  await pipeServer(server, AppModule);
  await pipeWebSocket(server, AppModule);
  await pipeSwagger(server, AppModule, {
    path: "/docs",
    yaml: true,
    info: {
      title: "Websockets starter",
      version: "1.0.0",
      description: "http health check plus a websocket endpoint on /ws, which accepts text frames and answers with RECEIVED: <payload>"
    }
  });
  server.listen(8080);
}

export default bootstrap();
