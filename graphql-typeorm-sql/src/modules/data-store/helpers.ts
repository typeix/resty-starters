/**
 * Provider factory for a repository token.
 *
 * `useFactory` receives `PgDataSource` from its own `providers` list, so the
 * resulting repository is bound to an entity without a service having to ask for
 * the data source. Not used by the starter's own services — they take the data
 * source directly — but kept as the alternative pattern for code that wants a
 * `Repository<T>` injected by entity type.
 */

import {IProvider} from "@typeix/resty";
import {ObjectType} from "typeorm";
import {PgDataSource} from "@app/modules/data-store/configs/pgdatasource.config";

/**
 * @function
 * @name createRepositoryFactory
 * @param Class
 * @description
 * Create Repository
 */
export function createRepositoryFactory<T>(Class: ObjectType<T>): IProvider {
  return {
    provide: Class,
    useFactory: (config: PgDataSource) => config.getRepository(Class),
    providers: [PgDataSource]
  };
}
