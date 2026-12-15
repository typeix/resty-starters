/**
 * The connection, and the lazy-connect behaviour that lets the application boot without one.
 *
 * The connection is **injected** through the constructor rather than patched into the `typeorm` module:
 * `DataSource` is a getter-only re-export there, so assigning to it throws. Injecting the factory is
 * also the better shape — the spec drives the retry and caching logic without a socket, and the
 * production path is unchanged.
 *
 * What is ours to test is the logic around the connection: that concurrent callers share one attempt,
 * that a failure is not cached as permanent, and that a missing database degrades instead of crashing
 * the process. A live mongo is not available to a spec at all — the driver's handshake is rejected under
 * jest's module registry while the identical code connects fine under plain node.
 */

import {MongoDataSource} from "@app/modules/data-store/configs/mongo-data-source.service";

/**
 * A data source whose connection factory does what the spec says.
 *
 * @param open the factory the service will call instead of building a `DataSource`
 */
function sourceWith(open: () => Promise<any>): {
  source: MongoDataSource;
  warnings: Array<any>;
  open: jest.Mock;
} {
  const warnings: Array<any> = [];
  const mock = jest.fn(open);
  const source = new MongoDataSource();
  source.setConnectionFactory(mock as any);
  Object.assign(source, {logger: {warn: (...args: Array<any>) => warnings.push(args), error: () => undefined}});
  return {source, warnings, open: mock};
}

describe("MongoDataSource", () => {

  it("connects once and reuses the connection", async () => {
    const {source, open} = sourceWith(async () => ({tag: "open"}));
    const first = await source.connection();
    const second = await source.connection();
    expect(first).toBe(second);
    expect(open).toHaveBeenCalledTimes(1);
  });

  /**
   * Two requests arriving together must not each open a connection; the second would be rejected for an
   * already-open one. The cached promise is what prevents that.
   */
  it("shares one attempt between concurrent callers", async () => {
    let resolveOpen: (value: any) => void = () => undefined;
    const {source} = sourceWith(() => new Promise(resolve => {
      resolveOpen = resolve;
    }));
    const first = source.connection();
    const second = source.connection();
    resolveOpen({tag: "open"});
    const [a, b] = await Promise.all([first, second]);
    expect(a).toBe(b);
  });

  /**
   * The behaviour that keeps the starter runnable: a database that is down costs a log line, not a boot
   * failure. Every write above this class is already fire-and-forget, so an eager connect would make
   * that false.
   */
  it("reports a failure as a warning and hands back nothing", async () => {
    const {source, warnings} = sourceWith(async () => {
      throw new Error("ECONNREFUSED");
    });
    await expect(source.connection()).resolves.toBeUndefined();
    expect(warnings).toHaveLength(1);
  });

  /**
   * A failure is **not** cached. A database that was down at boot and is up a minute later should be
   * used, not remembered as broken for the lifetime of the process.
   */
  /**
   * The cooldown is what stops a down database from costing every request the driver's own
   * server-selection timeout — about 20 seconds under jest. A burst of calls after a failure makes one
   * attempt, not one per request.
   */
  it("does not retry inside the cooldown", async () => {
    const {source, open} = sourceWith(async () => {
      throw new Error("ECONNREFUSED");
    });
    await expect(source.connection()).resolves.toBeUndefined();
    await expect(source.connection()).resolves.toBeUndefined();
    await expect(source.connection()).resolves.toBeUndefined();
    expect(open).toHaveBeenCalledTimes(1);
  });

  /**
   * Recovery still works: once the cooldown has passed the next call tries again, so a database that was
   * down at boot and is up later is used rather than remembered as broken for the process lifetime.
   */
  it("tries again once the cooldown has passed", async () => {
    let attempts = 0;
    const {source} = sourceWith(async () => {
      attempts++;
      if (attempts === 1) {
        throw new Error("ECONNREFUSED");
      }
      return {tag: "open"};
    });
    await expect(source.connection()).resolves.toBeUndefined();
    const realNow = Date.now;
    /** move the clock past the cooldown rather than sleeping through it */
    Date.now = () => realNow() + 10_000;
    try {
      await expect(source.connection()).resolves.toBeDefined();
    } finally {
      Date.now = realNow;
    }
    expect(attempts).toBe(2);
  });

  /**
   * The connect budget, and the reason it exists.
   *
   * `MongoDriver#buildConnectionOptions` copies only the names on its `validOptionNames` whitelist, and
   * `serverSelectionTimeoutMS` is **not** on it — so the obvious fix of passing it is silently dropped,
   * and the driver spends its own 30 second server-selection wait whenever nothing is listening. That
   * wait is on the request path, which is why the ledger and audit endpoints used to hang for half a
   * minute and the suite took 37 seconds where every other starter takes 7.
   *
   * The race bounds the wait instead of the driver. The losing attempt keeps running and is picked up on
   * a later call if it connects, so a database that comes back late is still used.
   */
  it("stops waiting after the connect budget", async () => {
    const started = Date.now();
    const {source} = sourceWith(() => new Promise(resolve => setTimeout(() => resolve({tag: "late"}), 30000)));
    await expect(source.connection()).resolves.toBeUndefined();
    expect(Date.now() - started).toBeLessThan(6000);
  });

  it("still uses a connection that arrives inside the budget", async () => {
    const {source} = sourceWith(async () => ({tag: "open"}));
    await expect(source.connection()).resolves.toMatchObject({tag: "open"});
  });

  it("hands back no repository when there is no connection", async () => {
    const {source} = sourceWith(async () => {
      throw new Error("ECONNREFUSED");
    });
    await expect(source.repository(class {})).resolves.toBeUndefined();
    await expect(source.entityManager()).resolves.toBeUndefined();
  });

  it("hands back a repository when connected", async () => {
    const repository = {tag: "repo"};
    const {source} = sourceWith(async () => ({getMongoRepository: () => repository}));
    await expect(source.repository(class {})).resolves.toBe(repository);
  });

  it("exposes the entity manager once connected", async () => {
    const manager = {tag: "manager"};
    const {source} = sourceWith(async () => ({mongoManager: manager}));
    await expect(source.entityManager()).resolves.toBe(manager);
  });
});
