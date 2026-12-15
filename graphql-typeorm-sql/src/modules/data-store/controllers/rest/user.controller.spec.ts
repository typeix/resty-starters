import {Injector} from "@typeix/resty";
import {UserController} from "@app/modules/data-store/controllers/rest/user.controller";
import {UserService} from "@app/modules/data-store/services/user.service";
import {User} from "@app/modules/data-store/entity/user.entity";

/**
 * The two POST routes differ only in transaction handling, so the tests assert
 * *which* collaborator each one writes through: `createUser` takes a repository
 * bound to the request transaction, `createUserWithDefaultTransactionLevel`
 * goes through the service and therefore commits on its own.
 */
async function controllerWith(userServiceMock: object) {
  const injector = await Injector.createAndResolve(UserController, [
    {
      provide: UserService,
      useValue: userServiceMock
    }
  ]);
  return injector.get(UserController);
}

describe("UserController", () => {

  describe("GET users", () => {
    it("hands the service promise back to resty", async () => {
      const users = [Object.assign(new User(), {id: 1})];
      const controller = await controllerWith({find: async () => users});
      await expect(controller.users()).resolves.toEqual(users);
    });
  });

  describe("POST users", () => {
    it("saves through the repository it was given", async () => {
      const save = jest.fn(async (user: User) => user);
      const controller = await controllerWith({});
      const user = await controller.createUser({save} as any);
      expect(save).toHaveBeenCalledTimes(1);
      expect(user.firstName).toEqual("Igor");
      expect(user.lastName).toEqual("Surname");
      expect(user.age).toEqual(100);
    });

    it("does not touch the UserService, so the write stays in the transaction", async () => {
      const save = jest.fn(async (user: User) => user);
      const serviceSave = jest.fn();
      const controller = await controllerWith({save: serviceSave});
      await controller.createUser({save} as any);
      expect(serviceSave).not.toHaveBeenCalled();
    });
  });

  describe("POST users-default-transaction", () => {
    it("saves through the UserService instead", async () => {
      const serviceSave = jest.fn(async (user: User) => user);
      const controller = await controllerWith({save: serviceSave});
      const user = await controller.createUserWithDefaultTransactionLevel();
      expect(serviceSave).toHaveBeenCalledTimes(1);
      expect(user.age).toEqual(100);
    });

    it("builds the same entity shape as the transactional route", async () => {
      const seen: Array<User> = [];
      const capture = async (user: User) => {
        seen.push(user);
        return user;
      };
      const controller = await controllerWith({save: capture});
      await controller.createUser({save: capture} as any);
      await controller.createUserWithDefaultTransactionLevel();
      expect(seen).toHaveLength(2);
      expect(seen[0]).toEqual(seen[1]);
    });
  });
});