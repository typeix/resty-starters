import {UserService} from "@app/modules/data-store/services/user.service";
import {User} from "@app/modules/data-store/entity/user.entity";
import {MongoDataSource} from "@app/modules/data-store/configs/mongo-data-source.service";
import {MongoRepository} from "typeorm";

/**
 * The service is a thin delegation layer: it resolves a Mongo repository through
 * `MongoDataSource` and forwards the call. Stubbing the data source keeps the
 * assertions on that delegation — in particular on *which* entity target is
 * asked for, which is the one detail a real connection would hide.
 */
function serviceWith(options: {
  find?: () => Promise<Array<User>>;
  save?: (entity: User) => Promise<User>;
} = {}) {
  const repository = {
    find: options.find ?? (async () => [] as Array<User>),
    save: options.save ?? (async (entity: User) => entity)
  };
  const getMongoRepository = jest.fn(() => repository as unknown as MongoRepository<User>);
  const mongoDataSource = {getMongoRepository} as unknown as MongoDataSource;
  const service = new UserService();
  Object.assign(service, {mongoDataSource});
  return {service, getMongoRepository};
}

describe("UserService", () => {

  describe("find", () => {
    it("returns whatever the repository finds", async () => {
      const users = [Object.assign(new User(), {firstName: "Igor"})];
      const {service} = serviceWith({find: async () => users});
      await expect(service.find()).resolves.toEqual(users);
    });

    it("asks the data source for the User repository, not for some other entity", async () => {
      const {service, getMongoRepository} = serviceWith();
      await service.find();
      expect(getMongoRepository).toHaveBeenCalledWith(User);
    });
  });

  describe("save", () => {
    it("forwards the entity and returns the saved document", async () => {
      const entity = Object.assign(new User(), {firstName: "Ada"});
      const saved = Object.assign(new User(), {firstName: "Ada", age: 100});
      const {service} = serviceWith({save: async () => saved});
      await expect(service.save(entity)).resolves.toEqual(saved);
    });

    it("passes the very entity it was given, so the generated id comes back populated", async () => {
      const entity = Object.assign(new User(), {firstName: "Ada"});
      const save = jest.fn(async (given: User) => given);
      const {service} = serviceWith({save});
      await service.save(entity);
      expect(save).toHaveBeenCalledWith(entity);
    });

    it("asks the data source for the repository before writing", async () => {
      const {service, getMongoRepository} = serviceWith();
      await service.save(Object.assign(new User(), {firstName: "Ada"}));
      expect(getMongoRepository).toHaveBeenCalledWith(User);
    });
  });
});