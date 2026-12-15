import {Injectable} from "@typeix/resty";
import {DataSource} from "typeorm";
import {createDataSource} from "@app/data-store/datasource";

/**
 * Process-wide database handle.
 *
 * It is initialised in `bootstrap` **before** `pipeServer`, which is what lets
 * every provider below take a `DataSource` through a synchronous `useFactory`.
 * That matters because resty-security's authenticator factory must not be
 * async — it is called by the sync injector, which does not await.
 */
@Injectable()
export class Database {

  private static current: DataSource | null = null;

  /**
   * Open the connection, once per process.
   *
   * Idempotent on purpose: `bootstrap` calls it, and the e2e suite calls it again
   * from `beforeAll`, so a second call must return the live handle rather than
   * opening a second pool and leaking the first.
   *
   * Migrations run after `initialize()` and before the handle is published, so no
   * caller can observe a connected database with a stale schema.
   */
  static async start(options: {logging?: boolean; runMigrations?: boolean} = {}): Promise<DataSource> {
    if (Database.current?.isInitialized) {
      return Database.current;
    }
    const dataSource = createDataSource({logging: options.logging});
    await dataSource.initialize();
    if (options.runMigrations !== false) {
      await dataSource.runMigrations({transaction: "each"});
    }
    Database.current = dataSource;
    return dataSource;
  }

  /**
   * The live handle, for a synchronous `useFactory`.
   *
   * Throws rather than returning `undefined`: a provider that resolved to nothing
   * would fail later with an unrelated TypeORM error, and "call start() first"
   * says exactly what went wrong.
   */
  static get(): DataSource {
    if (!Database.current) {
      throw new Error("database is not initialized, call Database.start() before pipeServer");
    }
    return Database.current;
  }

  /**
   * Close the pool.
   *
   * Called by the e2e `afterAll`; without it Jest keeps a connection open and the
   * run hangs instead of finishing.
   */
  static async stop(): Promise<void> {
    if (Database.current?.isInitialized) {
      await Database.current.destroy();
    }
    Database.current = null;
  }
}
