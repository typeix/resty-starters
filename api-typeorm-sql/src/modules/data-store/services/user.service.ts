/**
 * Repository access for users.
 *
 * Every method resolves its repository through `PgDataSource`, so the connection and
 * the driver stay out of the controller. That repository is bound to the shared
 * `DataSource`, not to a transaction: `save()` commits on its own, which is exactly
 * what the `users-default-transaction` route demonstrates.
 *
 * `getRepository()` is `protected` so the query details stay inside the service.
 */

import {Inject, Injectable} from "@typeix/resty";
import {User} from "@app/modules/data-store/entity/user.entity";
import {PgDataSource} from "@app/modules/data-store/configs/pgdatasource.config";
import {Repository} from "typeorm";

@Injectable()
export class UserService {

  @Inject() pgDataSource: PgDataSource;

  async find(): Promise<Array<User>> {
    return this.getRepository().find();
  }

  async save(entity: User): Promise<User> {
    return this.getRepository().save(entity);
  }

  protected getRepository(): Repository<User> {
    return this.pgDataSource.getRepository(User);
  }
}
