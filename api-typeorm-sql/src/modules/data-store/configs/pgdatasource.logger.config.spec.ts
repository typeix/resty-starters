import {PgDataSourceLogger} from "@app/modules/data-store/configs/pgdatasource.logger.config";

/**
 * TypeORM calls this interface for every query, migration and schema change, and
 * the whole point of the class is to forward each callback to the right resty
 * `Logger` level. The logger is stubbed because the assertions are about that
 * routing, not about pino.
 *
 * The SQL text is passed through `cli-highlight`, so assertions match on the
 * prefix rather than the whole string: whether the highlighted output carries
 * ANSI codes depends on the terminal, and a test that guessed would be flaky.
 */
function loggerWith() {
  const logger = {info: jest.fn(), warn: jest.fn(), error: jest.fn()};
  const typeormLogger = new PgDataSourceLogger();
  Object.assign(typeormLogger, {logger});
  return {typeormLogger, logger};
}

/** A query runner tagged by resty carries the request that caused the query. */
function runnerWith(url?: string) {
  return {data: url ? {request: {url}} : {}} as any;
}

describe("PgDataSourceLogger", () => {

  describe("log", () => {
    it("sends a warn level to Logger.warn", () => {
      const {typeormLogger, logger} = loggerWith();
      typeormLogger.log("warn", "careful");
      expect(logger.warn).toHaveBeenCalledWith("careful");
      expect(logger.info).not.toHaveBeenCalled();
    });

    it("sends log and info to Logger.info", () => {
      const {typeormLogger, logger} = loggerWith();
      typeormLogger.log("log", "a message");
      typeormLogger.log("info", "another");
      expect(logger.info).toHaveBeenNthCalledWith(1, "a message");
      expect(logger.info).toHaveBeenNthCalledWith(2, "another");
      expect(logger.warn).not.toHaveBeenCalled();
    });
  });

  describe("logQuery", () => {
    it("prefixes the SQL with Query: and writes it at info level", () => {
      const {typeormLogger, logger} = loggerWith();
      typeormLogger.logQuery("SELECT 1");
      expect(logger.info).toHaveBeenCalledWith(expect.stringContaining("Query: SELECT 1"));
    });

    it("carries no request prefix when the runner is untagged", () => {
      const {typeormLogger, logger} = loggerWith();
      typeormLogger.logQuery("SELECT 1", [], runnerWith());
      expect(logger.info).toHaveBeenCalledWith(expect.stringContaining("Query: SELECT 1"));
      expect(logger.info.mock.calls[0][0]).not.toContain("(");
    });

    it("prefixes the query with the request url when the runner is tagged", () => {
      const {typeormLogger, logger} = loggerWith();
      typeormLogger.logQuery("SELECT 1", [], runnerWith("/users"));
      expect(logger.info).toHaveBeenCalledWith(
        expect.stringContaining("(/users) Query: SELECT 1")
      );
    });
  });

  describe("logQueryError", () => {
    it("writes both the failing query and the error at error level", () => {
      const {typeormLogger, logger} = loggerWith();
      const error = new Error("duplicate key");
      typeormLogger.logQueryError(error, "INSERT INTO user VALUES (1)");
      expect(logger.error).toHaveBeenCalledTimes(2);
      expect(logger.error).toHaveBeenNthCalledWith(1, expect.stringContaining("Query: INSERT"));
      expect(logger.error).toHaveBeenNthCalledWith(2, error);
    });

    it("accepts a plain string error as well as an Error", () => {
      const {typeormLogger, logger} = loggerWith();
      typeormLogger.logQueryError("boom", "SELECT 1");
      expect(logger.error).toHaveBeenNthCalledWith(2, "boom");
    });
  });

  describe("logQuerySlow", () => {
    it("raises a slow query to warn level", () => {
      const {typeormLogger, logger} = loggerWith();
      typeormLogger.logQuerySlow(1500, "SELECT pg_sleep(1)");
      expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("Slow Query: SELECT"));
      expect(logger.info).not.toHaveBeenCalled();
    });
  });

  describe("logSchemaBuild", () => {
    it("raises a schema build to warn level", () => {
      const {typeormLogger, logger} = loggerWith();
      typeormLogger.logSchemaBuild("CREATE TABLE user");
      expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("Schema Build: CREATE TABLE"));
    });
  });

  describe("logMigration", () => {
    it("labels the migration and writes it at info level", () => {
      const {typeormLogger, logger} = loggerWith();
      typeormLogger.logMigration("CREATE TABLE user");
      expect(logger.info).toHaveBeenCalledWith(expect.stringContaining("Migration: CREATE TABLE"));
    });

    it("prefixes a migration with the request url when the runner is tagged", () => {
      const {typeormLogger, logger} = loggerWith();
      typeormLogger.logMigration("CREATE TABLE user", runnerWith("/migrate"));
      expect(logger.info).toHaveBeenCalledWith(
        expect.stringContaining("(/migrate) Migration: CREATE TABLE")
      );
    });
  });
});
