/**
 * Per-route transaction support.
 *
 * `@Transactional(User)` attaches this interceptor to a single handler and passes the
 * entity class through `args`. For each request it opens a query runner, starts a
 * `READ COMMITTED` transaction and replaces the `Repository` token in the request
 * injector with one bound to that query runner. The replacement is what makes the
 * handler's `Repository<User>` parameter take part in the transaction: resty resolves
 * handler arguments only after the interceptors have run.
 *
 * `release()` in `finally` returns the connection to the pool on every path.
 */

import {
  addRequestInterceptor,
  Inject,
  Injectable,
  Injector,
  InterceptedRequest,
  RequestInterceptor
} from "@typeix/resty";
import {Repository} from "typeorm";
import {PgDataSource} from "@app/modules/data-store/configs/pgdatasource.config";



@Injectable()
class TransactionalInterceptor implements RequestInterceptor {

  @Inject() injector: Injector;
  @Inject() config: PgDataSource;

  async invoke(request: InterceptedRequest): Promise<any> {
    const queryRunner = this.config.getDataSource().createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction("READ COMMITTED");
    try {
      const type = request.args.type;
      // A repository taken from the runner's manager shares the open transaction;
      // the data source's own repository would commit outside it.
      const repository: Repository<typeof type> = await queryRunner.manager.getRepository(type);
      this.injector.set(Repository, repository);
      await request.handler();
      await queryRunner.commitTransaction();
    } catch {
      // The rollback is the point; the error itself is dropped, so a failed save
      // still answers with an empty body because the starter has no error mapping.
      await queryRunner.rollbackTransaction();
    } finally {
      await queryRunner.release();
    }
  }

}

/**
 * Transactional
 * @param type
 * @constructor
 */
export function Transactional<T>(type: T) {
  return addRequestInterceptor(TransactionalInterceptor, {type});
}


