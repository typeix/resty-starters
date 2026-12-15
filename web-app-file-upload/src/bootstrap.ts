/**
 * Process entry point.
 *
 * Kept out of `Application` so tests can build the app over `fakeHttp` instead of
 * binding a port: `pipeServer` returns the injector without listening, and only this
 * module decides to `listen(8080)`.
 *
 * Swagger is piped after the server so the document is generated from the routes the
 * router already registered, including everything the imported modules prefixed.
 */

import {Application} from "@app/application";
import {pipeServer} from "@typeix/resty";
import {pipeSwagger} from "@typeix/resty-swagger";
import {createServer} from "http";
/**
 * Bootstraps server
 *
 * @function
 * @name bootstrap
 *
 * @description
 * Creates server instance on port 8080
 * We always use separate bootstrap file to bootstrap application because of testing or server side fakeHttp feature.
 * We will be able to simulate server side request with fakeHttp
 *
 * Swagger is mounted after pipeServer, the document is built from the routes the router registered.
 */
async function bootstrap() {
  const server = createServer();
  const injector = await pipeServer(server, Application);
  await pipeSwagger(server, Application, {
    path: "/docs",
    yaml: true,
    info: {
      title: "File Upload starter",
      version: "1.0.0",
      description: "Handlebars templating, static assets and a busboy multipart upload, documented with OpenAPI"
    }
  });
  server.on("error", e => console.error(e));
  server.listen(8080);
  return injector;
}

export default bootstrap();
