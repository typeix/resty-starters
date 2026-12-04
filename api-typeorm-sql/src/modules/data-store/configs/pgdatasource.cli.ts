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
