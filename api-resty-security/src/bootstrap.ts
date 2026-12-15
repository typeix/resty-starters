import {pipeServer} from "@typeix/resty";
import {pipeSwagger} from "@typeix/resty-swagger";
import {Application} from "@app/application";
import {createServer} from "http";

/**
 * Bootstraps server
 *
 * Authentication and authorization come from `@SecurityConfiguration` on the
 * root module: `pipeServer` reads the published chain and installs it as a
 * global interceptor, so no options are passed here.
 *
 * Swagger is mounted after `pipeServer`, which means its routes go through the
 * same chain. `/docs/**` is declared `allow()` in `security-rules.ts`, so this
 * starter's documentation is reachable without a credential; changing that one
 * rule to `inGrant('DEVELOPER')` puts the page behind the chain instead.
 *
 * @function
 * @name bootstrap
 *
 */
async function bootstrap() {
  const server = createServer();
  await pipeServer(server, Application);
  await pipeSwagger(server, Application, {
    path: "/docs",
    yaml: true,
    info: {
      title: "Resty security API",
      version: "1.0.0",
      description: "Authentication and authorization examples built on @typeix/resty-security"
    }
  });
  server.listen(8080);
}

export default bootstrap();
