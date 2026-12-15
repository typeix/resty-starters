/**
 * Feature module for the data store.
 *
 * Exports only `UserService`: the controller needs the service, not the
 * connection, so the data source stays private to this module. Exporting the
 * connection as well would widen the surface for no reason.
 */

import {Module} from "@typeix/resty";
import {MongoDataSource} from "@app/modules/data-store/configs/mongo-data-source.service";
import {UserService} from "@app/modules/data-store/services/user.service";



@Module({
  providers: [
    MongoDataSource,
    UserService
  ],
  exports: [UserService]
})
export class MongoModule {

}
