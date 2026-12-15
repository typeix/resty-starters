/**
 * Root module.
 *
 * `PgModule` is imported, and a module only sees what it declares plus what its
 * imports export — that is why `UserService` is injectable here without being
 * declared again.
 *
 * `Logger` is a shared provider, so one pino-pretty transport serves the whole
 * application instead of one per module injector.
 */

import {Logger, RootModule} from "@typeix/resty";
import {AppController} from "@app/app.controller";
import {AppService} from "@app/app.service";
import {PgModule} from "@app/modules/data-store/pg.module";

@RootModule({
  imports: [PgModule],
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
