/**
 * Feature module for the data store.
 *
 * Both providers are exported. `UserService` is what `AppController` injects, and
 * `PgDataSource` has to be reachable from the request injector because the
 * `Transactional` interceptor injects it — a module exposes only what it exports.
 */

import {Module} from "@typeix/resty";
import {PgDataSource} from "@app/modules/data-store/configs/pgdatasource.config";
import {UserService} from "@app/modules/data-store/services/user.service";


@Module({
  providers: [
    PgDataSource,
    UserService
  ],
  exports: [PgDataSource, UserService]
})
export class PgModule {

}
