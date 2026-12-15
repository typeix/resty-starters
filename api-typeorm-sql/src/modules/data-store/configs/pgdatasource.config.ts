/**
 * The Postgres connection, exposed as a provider.
 *
 * `useFactory` is async, so the injector awaits `initialize()` while resolving the
 * module and no consumer can receive a connection that is still opening. The
 * `DataSource` is created once and shared by everything in `PgModule`.
 *
 * `logging` is decided here, not in `ormconfig.json`, to keep production quiet. The
 * rest of the options are spread unchanged: they point at compiled `dist/` globs,
 * so the application needs a build, and `migrationsRun` makes startup apply any
 * pending migration.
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
