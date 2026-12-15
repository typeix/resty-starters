/**
 * One transaction per request, as a request interceptor.
 *
 * The interesting line is `this.injector.set(Repository, repository)`: a request has
 * its own injector scope, so overriding the `Repository` token there means
 * `@Inject() repository: Repository<User>` in the controller resolves to the
 * repository bound to **this** query runner rather than to the shared data source.
 * The controller stays free of transaction plumbing and the interceptor is reusable
 * for any entity by passing a different type.
 *
 * `release()` belongs in `finally`: a leaked query runner keeps a pooled
 * connection open and the pool drains under load. Errors are swallowed after the
 * rollback on purpose — the handler's own error handling decides the response.
 */

import {
  addRequestInterceptor,
  Inject,
  Injectable,
  Injector,
  InterceptedRequest,
  RequestInterceptor
} from "@typeix/resty";
import {PgDataSource} from "@app/modules/data-store/configs/pgdatasource.config";
import {Repository} from "typeorm";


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
      const repository: Repository<typeof type> = await queryRunner.manager.getRepository(type);
      this.injector.set(Repository, repository);
      await request.handler();
      await queryRunner.commitTransaction();
    } catch {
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

