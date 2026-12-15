/**
 * Root module.
 *
 * Imports `MongoModule` and injects `UserService` from it, which works because the
 * feature module **exports** that provider. `Logger` is shared so one transport
 * instance serves every module rather than one per import.
 */

import {Logger, RootModule} from "@typeix/resty";
import {AppController} from "@app/app.controller";
import {AppService} from "@app/app.service";
import {MongoModule} from "@app/modules/data-store/mongo.module";

@RootModule({
  imports: [MongoModule],
  controllers: [AppController],
  providers: [AppService],
  shared_providers: [
    {
      provide: Logger,
      useFactory: () => {
        return new Logger({
          options: {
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
