/**
 * TypeORM's logger, bridged to the application logger.
 *
 * TypeORM calls this interface for queries, slow queries, errors, migrations and
 * schema changes; every callback is forwarded to the shared resty `Logger` (wired to
 * pino-pretty in the root module), so SQL lands in the same stream as request logs.
 * SQL text is syntax-highlighted with `cli-highlight` before it is written.
 */

import {Logger as TypeOrmLogger, QueryRunner} from "typeorm";
import {Inject, Injectable, Logger} from "@typeix/resty";
/**
 * `import * as chalk` compiles to the `__importStar` helper, which rebuilds the module object
 * from `Object.getOwnPropertyNames`. chalk exports its styles as non enumerable getters, so the
 * namespace copy has no `white` and the first logged query throws "chalk.white is not a function".
 */
import chalk = require("chalk");
const highlight = require("cli-highlight").highlight;

@Injectable()
export class PgDataSourceLogger implements TypeOrmLogger {
  @Inject() logger: Logger;

  log(level: "log" | "info" | "warn", message: any, queryRunner?: QueryRunner): any {
    const info = this.getRunnerInfo(queryRunner);
    if (level === "warn") {
      this.logger.warn(info  + message);
    } else {
      this.logger.info(info + message);
    }
  }

  logMigration(message: string, queryRunner?: QueryRunner): any {
    const info = this.getRunnerInfo(queryRunner);
    this.logger.info(info + "Migration: " + chalk.white(highlight(message, {language: "sql", ignoreIllegals: true})));
  }

  logQuery(query: string, parameters?: any[], queryRunner?: QueryRunner): any {
    const info = this.getRunnerInfo(queryRunner);
    this.logger.info(info + "Query: " + chalk.white(highlight(query, {language: "sql", ignoreIllegals: true})));
  }

  logQueryError(error: string | Error, query: string, parameters?: any[], queryRunner?: QueryRunner): any {
    const info = this.getRunnerInfo(queryRunner);
    this.logger.error(info + "Query: " + chalk.white(highlight(query, {language: "sql", ignoreIllegals: true})));
    this.logger.error(error);
  }

  logQuerySlow(time: number, query: string, parameters?: any[], queryRunner?: QueryRunner): any {
    const info = this.getRunnerInfo(queryRunner);
    this.logger.warn(info + "Slow Query: " + chalk.white(highlight(query, {language: "sql", ignoreIllegals: true})));
  }

  logSchemaBuild(message: string, queryRunner?: QueryRunner): any {
    const info = this.getRunnerInfo(queryRunner);
    this.logger.warn(info + "Schema Build: " + chalk.white(highlight(message, {language: "sql", ignoreIllegals: true})));
  }


  // The URL prefix only exists when the query runner was tagged with a request;
  // resty does not tag it, so in this starter the prefix is normally empty.
  protected getRunnerInfo(queryRunner?: QueryRunner) {
    return queryRunner && queryRunner.data["request"] ? "(" + queryRunner.data["request"].url + ") " : "";
  }
}
