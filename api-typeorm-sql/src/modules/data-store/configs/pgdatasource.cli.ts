/**
 * CLI entry point for the migration commands.
 *
 * `package.json` passes this file with `-d`, which is required: TypeORM 1.x no
 * longer discovers an `ormconfig.json` by itself, so a `DataSource` has to be handed
 * to the CLI explicitly. This one is separate from the application's data source so
 * the commands can work against TypeScript sources without a build.
 */

import {DataSource, DataSourceOptions} from "typeorm";
import * as config from "../../../ormconfig.json";

/**
 * DataSource used only by the typeorm CLI (migration:run / migration:create).
 * The CLI runs against TypeScript sources, so entities and migrations point to src.
 */
export default new DataSource(<DataSourceOptions>{
  ...config,
  logging: false,
  entities: ["src/modules/data-store/entity/**/*.ts"],
  migrations: ["src/modules/data-store/migration/**/*.ts"],
  subscribers: []
});
