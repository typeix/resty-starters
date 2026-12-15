import {UserService} from "@app/modules/data-store/services/user.service";
import {User} from "@app/modules/data-store/entity/user.entity";
import {PgDataSource} from "@app/modules/data-store/configs/pgdatasource.config";
import {Repository} from "typeorm";

/**
 * The service is a thin delegation layer: it resolves a repository through
 * `PgDataSource` and forwards the call. Stubbing the data source keeps the
 * assertions on that delegation — in particular on *which* entity target is
 * asked for, which is the one detail a real connection would hide.
 *
 * The stub is typed by behaviour rather than as a `Partial<Repository<User>>`,
 * because TypeORM declares `save` with an array overload first and a partial of
 * that union rejects a single-entity stub.
 */
function serviceWith(options: {
  find?: () => Promise<Array<User>>;
  save?: (entity: User) => Promise<User>;
} = {}) {
  const repository = {
    find: options.find ?? (async () => [] as Array<User>),
    save: options.save ?? (async (entity: User) => entity)
  };
  const getRepository = jest.fn(() => repository as unknown as Repository<User>);
  const pgDataSource = {getRepository} as unknown as PgDataSource;
  const service = new UserService();
  Object.assign(service, {pgDataSource});
  return {service, getRepository};
}

describe("UserService", () => {

  describe("find", () => {
    it("returns whatever the repository finds", async () => {
      const users = [Object.assign(new User(), {id: 1, firstName: "Igor"})];
      const {service} = serviceWith({find: async () => users});
      await expect(service.find()).resolves.toEqual(users);
    });

    it("asks the data source for the User repository, not for some other entity", async () => {
      const {service, getRepository} = serviceWith();
      await service.find();
      expect(getRepository).toHaveBeenCalledWith(User);
    });
  });

  describe("save", () => {
    it("forwards the entity and returns the saved row", async () => {
      const entity = Object.assign(new User(), {id: 7, firstName: "Ada"});
      const saved = Object.assign(new User(), {id: 7, firstName: "Ada", age: 100});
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
      const {service, getRepository} = serviceWith();
      await service.save(Object.assign(new User(), {firstName: "Ada"}));
      expect(getRepository).toHaveBeenCalledWith(User);
    });
  });
});
