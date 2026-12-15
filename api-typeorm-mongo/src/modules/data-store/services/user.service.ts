/**
 * Repository access for users.
 *
 * `find()` without a filter loads the whole collection — acceptable for a starter
 * that seeds two documents, but a real application belongs to the caller of
 * `getRepository()`, which is why that method is `protected` and exists once.
 */

import {Inject, Injectable} from "@typeix/resty";
import {User} from "@app/modules/data-store/entity/user.entity";
import {MongoDataSource} from "@app/modules/data-store/configs/mongo-data-source.service";
import {MongoRepository} from "typeorm";

@Injectable()
export class UserService {

  @Inject() mongoDataSource: MongoDataSource;

  async find(): Promise<Array<User>> {
    return this.getRepository().find();
  }

  async save(entity: User): Promise<User> {
    return this.getRepository().save(entity);
  }

  protected getRepository(): MongoRepository<User> {
    return this.mongoDataSource.getMongoRepository(User);
  }
}
