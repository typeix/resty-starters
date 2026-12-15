/**
 * Repository access for users.
 *
 * `getRepository()` is `protected` and exists once, so a future change — a default
 * filter, a soft delete, a different connection — touches one method instead of
 * every call site.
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
