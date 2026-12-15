/**
 * Root module: the HTTP controller and the Socket.IO controller share one
 * injector, so a provider injected over a socket is the same instance the HTTP
 * side sees.
 *
 * `Logger` is shared rather than module-local: one transport, not one per
 * protocol.
 */

import {Logger, RootModule} from "@typeix/resty";
import {AppController} from "@app/app.controller";
import {AppService} from "@app/app.service";
import {AppControllerSocketIO} from "@app/app.controller-socket-io";

@RootModule({
  imports: [],
  controllers: [AppController, AppControllerSocketIO],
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
