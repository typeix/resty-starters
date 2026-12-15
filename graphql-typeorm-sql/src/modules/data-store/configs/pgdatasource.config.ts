/**
 * The database connection, expressed as a provider.
 *
 * `useFactory` is async, so the injector awaits `initialize()` and no request can be
 * served against a half-open pool. Its `providers` list supplies the TypeORM logger
 * and the injector, and the logger arrives as the factory argument — TypeORM then
 * writes through `@typeix/logger` like the rest of the application.
 *
 * `logging` is off for `NODE_ENV=prod` so production logs do not carry every query.
 *
 * Connection settings come from `src/ormconfig.json`, the same file the CLI
 * datasource imports, so runtime and migrations cannot disagree.
 */

import {CreateProvider, Injectable, Injector} from "@typeix/resty";
import {
  DataSource,
  Logger,
  EntityManager,
  DataSourceOptions, EntityTarget, Repository
} from "typeorm";
import * as pgConfig from "@app/ormconfig.json";
import {PgDataSourceLogger} from "@app/modules/data-store/configs/pgdatasource.logger.config";

@Injectable()
export class PgDataSource {

  @CreateProvider({
    provide: DataSource,
    useFactory: async (logger: Logger) => {
      return await new DataSource(<DataSourceOptions>{
        ...pgConfig,
        logging: process.env.NODE_ENV !== "prod",
        logger
      }).initialize();
    },
    providers: [PgDataSourceLogger, Injector]
  }) private dataSource: DataSource;

  getDataSource(): DataSource {
    return this.dataSource;
  }

  getEntityManager(): EntityManager {
    return this.dataSource.manager;
  }

  getRepository<T>(entity: EntityTarget<T>): Repository<T> {
    return this.dataSource.manager.getRepository(entity);
  }
}
