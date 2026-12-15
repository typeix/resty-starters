import {pipeServer} from "@typeix/resty";
import {AppModule} from "@app/app.module";
import {createServer} from "http";
import {pipeWebSocket as pipeSocketIO} from "@typeix/resty-socket-io";
import {pipeSwagger} from "@typeix/resty-swagger";
/**
 * Bootstraps server
 *
 * Swagger is mounted after `pipeServer`, it documents the http routes. The socket.io
 * endpoint is described in the document info, OpenAPI has no vocabulary for socket events.
 *
 * @function
 * @name bootstrap
 *
 */
async function bootstrap() {
  const server = createServer();
  await pipeServer(server, AppModule);
  await pipeSocketIO(server, AppModule);
  await pipeSwagger(server, AppModule, {
    path: "/docs",
    yaml: true,
    info: {
      title: "Socket.io starter",
      version: "1.0.0",
      description: "http health check plus a socket.io endpoint, which listens on the message event and answers with RECEIVED: <payload>"
    }
  });
  server.listen(8080);
}

export default bootstrap();
