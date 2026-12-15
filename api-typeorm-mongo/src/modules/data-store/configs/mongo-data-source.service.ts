/**
 * The database connection, expressed as a provider.
 *
 * Wrapping the `DataSource` in an injectable means the injector owns its
 * lifecycle: `useFactory` is async, so no request can be served before
 * `initialize()` resolves, and every consumer receives the same handle.
 *
 * `getRepository`-style accessors keep the driver detail in one place — a service
 * asks for a repository, not for a connection. Only `UserService` is exported from
 * the module, so nothing outside the feature module sees this class at all.
 *
 * The JSON file is the starter's single connection config; the local alias
 * `pgConfig` is historical and refers to that same file.
 */

import {CreateProvider, Injectable} from "@typeix/resty";
import {DataSource, DataSourceOptions, EntityTarget, MongoEntityManager, MongoRepository} from "typeorm";
import * as pgConfig from "@app/ormconfig.json";

@Injectable()
export class MongoDataSource {

  @CreateProvider({
    provide: DataSource,
    useFactory: async () => {
      return await new DataSource(<DataSourceOptions>{
        ...pgConfig,
        logging: process.env.NODE_ENV !== "prod"
      }).initialize();
    },
    providers: []
  }) private dataSource: DataSource;

  getDataSource(): DataSource {
    return this.dataSource;
  }

  getEntityManager(): MongoEntityManager {
    return this.dataSource.mongoManager;
  }

  getMongoRepository<T>(entity: EntityTarget<T>): MongoRepository<T> {
    return this.dataSource.getMongoRepository(entity);
  }
}
