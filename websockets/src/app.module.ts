/**
 * Root module: one graph, two protocols.
 *
 * `AppControllerSocket` sits in the same `controllers` array as the HTTP
 * controller — the module does not distinguish transports, only the pipe that
 * registers the class does. Both therefore share the providers below.
 *
 * `Logger` is a `shared_providers` entry so the socket handler and the HTTP
 * controller log through one instance and one transport.
 */

import {Logger, RootModule} from "@typeix/resty";
import {AppController} from "@app/app.controller";
import {AppService} from "@app/app.service";
import {AppControllerSocket} from "@app/app.controller-socket";

@RootModule({
  imports: [],
  controllers: [AppController, AppControllerSocket],
  providers: [AppService],
  shared_providers: [
    {
      provide: Logger,
      useFactory: () => {
        return new Logger({
          options: {
            level: "debug",
            transport: {
              target: "pino-pretty",
              options: {
                colorize: true
              }
            }
          }
        });
      }
    }
  ]
})
export class AppModule {
}
