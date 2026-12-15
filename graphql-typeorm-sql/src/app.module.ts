/**
 * Root module.
 *
 * Imports `PgModule` and provides nothing domain specific: the data source,
 * service, REST controller and resolver are all declared inside the feature
 * module, which is where the GraphQL server finds them. `Logger` is shared so one
 * transport instance serves both protocols.
 */

import {
  Logger,
  RootModule
} from "@typeix/resty";
import {AppController} from "@app/app.controller";
import {AppService} from "@app/app.service";
import {PgModule} from "@app/modules/data-store/pg.module";

@RootModule({
  imports: [PgModule],
  controllers: [AppController],
  providers: [
    AppService
  ],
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
export class AppModule{
}
