import {Inject, Injectable} from "@typeix/resty";
import {User} from "~/modules/data-store/entity/user.entity";
import {MongoDataSource} from "~/modules/data-store/configs/mongo-data-source.service";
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
