import {pipeServer} from "@typeix/resty";
import {pipeSwagger} from "@typeix/resty-swagger";
import {pipeStomp} from "@typeix/resty-stomp";
import {createServer} from "http";
import {Application} from "@app/application";
import {Database} from "@app/data-store/database";
import {
  STOMP_RELAY_LOGIN,
  STOMP_RELAY_PASSCODE,
  STOMP_RELAY_URL,
  relayEnabled
} from "@app/config";

/**
 * Bootstraps server
 *
 * Order matters three times:
 *
 * 1. the database is started **before** `pipeServer`, so the `DataSource`
 *    provider is resolvable synchronously;
 * 2. `pipeServer` builds the injector and installs the security chain;
 * 3. `pipeStomp` attaches the chat transport to the same injector.
 *
 * With `STOMP_RELAY_URL` set (the default, pointing at the compose ActiveMQ)
 * the broker owns topics and queues. `STOMP_RELAY_URL=off` keeps everything in
 * process, which is what the test suite uses.
 */
async function bootstrap() {
  const server = createServer();
  await Database.start({runMigrations: true});
  await pipeServer(server, Application);
  await pipeStomp(server, Application, relayEnabled() ? {
    relay: {
      url: STOMP_RELAY_URL,
      login: STOMP_RELAY_LOGIN,
      passcode: STOMP_RELAY_PASSCODE,
      /**
       * Do **not** advertise a `heart-beat` here. `StompClient` writes that
       * header when `heartbeat` is set but never emits heartbeat frames, so
       * Artemis computes a TTL of twice the offered interval and drops a session
       * that promised liveness it did not deliver — advertising 10s shortened
       * the TTL from 60s to 20s. The broker-side fix is `connectionTTL=0` on the
       * STOMP acceptor (see `docker-compose.yml`).
       */
      reconnectDelay: 1000
    }
  } : {});
  await pipeSwagger(server, Application, {
    path: "/docs",
    yaml: true,
    info: {
      title: "Chat system",
      version: "1.0.0",
      description: "REST for registration and history, STOMP over WebSockets for live messages"
    }
  });
  server.listen(Number(process.env.PORT ?? 8080));
}

export default bootstrap();
