/**
 * The database connection, expressed as a provider.
 *
 * Wrapping the `DataSource` in an injectable means the injector owns its lifecycle: `useFactory` is
 * async, so no request can be served before `initialize()` resolves, and every consumer receives the
 * same handle.
 *
 * `getMongoRepository` keeps the driver detail in one place — a service asks for a repository, not
 * for a connection. Only the services are exported from the module, so nothing outside the feature
 * module sees this class at all.
 *
 * ## The connection is optional, and that is deliberate
 *
 * Every ledger and audit write is already fire-and-forget, so a missing database costs a log line
 * rather than a request. Connecting eagerly would make that false: `DataSource.initialize()` rejects,
 * the factory throws, and the whole application fails to boot because a reporting table is unreachable.
 *
 * So `repository()` connects **on first use** and returns `undefined` when it cannot. The three
 * services above this one already treat a failure as non-fatal; this makes the absence of a database a
 * degraded mode rather than a crash, which is what lets the starter boot — and its specs run — with no
 * container up.
 *
 * The mongodb driver's handshake is also rejected under jest's module registry ("Missing required
 * sub-document 'driver' in the client metadata document") while the identical code connects fine under
 * plain node, so a lazy connection is what keeps the unit specs honest as well.
 */

import {Inject, Injectable, Logger} from "@typeix/resty";
import {DataSource, DataSourceOptions, EntityTarget, MongoEntityManager, MongoRepository} from "typeorm";
import * as mongoConfig from "@app/ormconfig.json";

/**
 * How long a failed connection attempt is remembered before another is made.
 *
 * Long enough that a burst of requests does not each pay the driver's server-selection timeout, short
 * enough that a database which comes back is picked up without a restart.
 */
const RETRY_AFTER_MS = 5000;

/**
 * How long a connection attempt may take before the caller stops waiting.
 *
 * Generous for a loopback database, short enough that a caller on the request path never notices — the
 * ledger and audit endpoints answer from the degraded path in milliseconds instead of hanging out the
 * driver's 30 second server-selection wait.
 */
const CONNECT_BUDGET_MS = 2500;

/**
 * Resolve with `undefined` rather than let `promise` keep the caller waiting past `ms`.
 *
 * A race, not a cancellation: the losing attempt keeps running in the background and, if it eventually
 * connects, {@link MongoDataSource.connection} picks it up on the next call. That is the desired
 * behaviour — a database that comes back late should still be used — and it is why this needs no
 * teardown.
 *
 * @param ms the budget
 * @param promise the attempt to bound
 */
async function within(ms: number, promise: Promise<any>): Promise<any> {
  let timer: NodeJS.Timeout;
  try {
    return await Promise.race([
      promise,
      new Promise(resolve => {
        timer = setTimeout(() => resolve(undefined), ms);
        /**
         * The timer must not hold the event loop open. An unref'd timer lets a process exit even while
         * a connection attempt is still in flight, which matters for a short-lived spec run.
         */
        timer.unref?.();
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

@Injectable()
export class MongoDataSource {

  @Inject() private readonly logger: Logger;

  private dataSource: DataSource | undefined;
  private connecting: Promise<DataSource | undefined> | undefined;
  private open: (() => Promise<DataSource>) | undefined;
  private failedAt: number | undefined;

  /**
   * Replaces the connection factory, for a spec only.
   *
   * **Not a constructor parameter, and that is forced.** Any declared parameter — optional, defaulted,
   * whatever — lands in `design:paramtypes`, and the injector tries to resolve it. A function-typed one
   * resolves as `Function`, which no injector has, and the whole application fails to boot with
   * `No provider Function on class Function`. A field is not a declared parameter, so this is the only
   * shape that lets a spec substitute the connection without a production cost.
   *
   * `DataSource` cannot be patched into the `typeorm` module either: it is a getter-only re-export.
   */
  setConnectionFactory(open: () => Promise<DataSource>): void {
    this.open = open;
  }

  /**
   * The connection, or `undefined` when it could not be made.
   *
   * Concurrent callers share one attempt. Without the cached promise, two requests arriving together
   * would each call `initialize()` and the second would be rejected for an already-open connection.
   *
   * @returns the data source, or `undefined`
   */
  async connection(): Promise<DataSource | undefined> {
    if (this.dataSource !== undefined) {
      return this.dataSource;
    }
    /**
     * A failed attempt is remembered for {@link RETRY_AFTER_MS} rather than retried on the next call.
     *
     * Without the cooldown, a database that is down makes **every request** wait for the driver's own
     * server-selection timeout — about 20 seconds under jest, several seconds otherwise — because the
     * handshake is retried per call. The retry-on-recovery behaviour below still holds; it is only
     * throttled, which is what a lazy connect should do when the thing it connects to is gone.
     */
    if (this.failedAt !== undefined && Date.now() - this.failedAt < RETRY_AFTER_MS) {
      return undefined;
    }
    if (this.connecting === undefined) {
      this.connecting = this.connect();
      /**
       * The attempt is dropped once it settles **without a connection**, so a transient outage is
       * retried on the next call. Caching the rejected-or-empty promise would make a database that was
       * down for one second unavailable for the lifetime of the process — which is the opposite of what
       * a lazy connect is for.
       *
       * `finally` rather than a `catch`, because the failure path returns `undefined` instead of
       * throwing and would never reach a `catch`.
       */
      this.connecting.finally(() => {
        if (this.dataSource === undefined) {
          this.connecting = undefined;
          this.failedAt = Date.now();
        }
      });
    }
    return await this.connecting;
  }

  /**
   * A repository, or `undefined` when there is no connection.
   *
   * Callers must handle `undefined`; every service in this module does, and writes are non-fatal.
   *
   * @param entity the entity to read
   */
  async repository<T>(entity: EntityTarget<T>): Promise<MongoRepository<T> | undefined> {
    const source = await this.connection();
    return source === undefined ? undefined : source.getMongoRepository(entity);
  }

  /**
   * The entity manager, when connected.
   */
  async entityManager(): Promise<MongoEntityManager | undefined> {
    const source = await this.connection();
    return source === undefined ? undefined : source.mongoManager;
  }

  /**
   * Try once, and report the failure without throwing.
   *
   * The attempt is **not** cached as a failure: a database that was down at boot and is up a minute
   * later should be used, not remembered as broken for the lifetime of the process.
   */
  private async connect(): Promise<DataSource | undefined> {
    try {
      this.dataSource = await within(CONNECT_BUDGET_MS, (this.open ?? (() => new DataSource(
        <DataSourceOptions>{
          ...mongoConfig,
          /**
           * `connectTimeoutMS` bounds the socket. It does **not** bound server selection, which is the
           * wait that matters when nothing is listening: the driver spends its own
           * `serverSelectionTimeoutMS` — 30000 by default — trying to find a server before it gives up.
           *
           * That option cannot simply be set here. `MongoDriver#buildConnectionOptions` copies only the
           * names in its `validOptionNames` whitelist, and `serverSelectionTimeoutMS` is **not** on it,
           * so passing it is silently dropped. Hence `CONNECT_BUDGET_MS` racing the attempt below.
           */
          connectTimeoutMS: CONNECT_BUDGET_MS,
          logging: process.env.NODE_ENV !== "prod"
        }
      ).initialize()))());
      return this.dataSource;
    } catch (error) {
      this.logger?.warn(
        {err: error},
        "mongo is unreachable, the usage ledger and the audit trail are disabled — " +
        "the agent itself still serves requests"
      );
      return undefined;
    }
  }
}
