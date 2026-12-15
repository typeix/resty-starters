/**
 * Feature module for the data store.
 *
 * Declares the data source, the service, the REST controller **and** the resolver
 * together: they belong to one domain, and both transports read the same entity
 * metadata. `pipeGraphQL` finds the resolver here, so nothing has to be
 * re-exported for the schema.
 */

import {Module} from "@typeix/resty";
import {PgDataSource} from "@app/modules/data-store/configs/pgdatasource.config";
import {UserController} from "@app/modules/data-store/controllers/rest/user.controller";
import {UserService} from "@app/modules/data-store/services/user.service";
import {UserResolver} from "@app/modules/data-store/controllers/graphql/user.resolver";

@Module({
  controllers: [UserController],
  providers: [
    PgDataSource,
    UserService,
    UserResolver
  ]
})
export class PgModule {

}
