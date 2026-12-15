import { Injector } from "@typeix/resty";
import { AppController } from "@app/app.controller";
import { AppService } from "@app/app.service";
import { UserService } from "@app/modules/data-store/services/user.service";
import { User } from "@app/modules/data-store/entity/user.entity";

describe("AppController", () => {

  it("should return Hello World!", async () => {
    const userServiceMock = {
      find: () => undefined
    };
    const injector = await Injector.createAndResolve(AppController, [
      AppService,
      {
        provide: UserService,
        useValue: userServiceMock
      }
    ]);
    const controller = injector.get(AppController);
    expect(controller.getHello()).toBe("Hello World!");
  });

  /**
   * The two POST routes differ only in transaction handling, so the tests assert
   * *which* collaborator each one writes through: `createUser` takes a repository
   * bound to the request transaction, `createUserWithDefaultTransactionLevel`
   * goes through the service and therefore commits on its own.
   */
  describe("users", () => {
    it("getUsers() hands the service promise back to resty", async () => {
      const users = [Object.assign(new User(), {id: 1})];
      const find = jest.fn(async () => users);
      const controller = await controllerWith({find});
      await expect(controller.getUsers()).resolves.toEqual(users);
    });

    it("createUser() saves through the repository it was given", async () => {
      const save = jest.fn(async (user: User) => user);
      const controller = await controllerWith({});
      const user = await controller.createUser({save} as any);
      expect(save).toHaveBeenCalledTimes(1);
      expect(user.firstName).toEqual("Igor");
      expect(user.lastName).toEqual("Surname");
      expect(user.age).toEqual(100);
    });

    it("createUser() does not touch the UserService, so the write stays in the transaction", async () => {
      const save = jest.fn(async (user: User) => user);
      const serviceSave = jest.fn();
      const controller = await controllerWith({save: serviceSave});
      await controller.createUser({save} as any);
      expect(serviceSave).not.toHaveBeenCalled();
    });

    it("createUserWithDefaultTransactionLevel() saves through the UserService instead", async () => {
      const serviceSave = jest.fn(async (user: User) => user);
      const controller = await controllerWith({save: serviceSave});
      const user = await controller.createUserWithDefaultTransactionLevel();
      expect(serviceSave).toHaveBeenCalledTimes(1);
      expect(user.age).toEqual(100);
    });

    it("both POST routes build the same entity shape", async () => {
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

async function controllerWith(userServiceMock: object) {
  const injector = await Injector.createAndResolve(AppController, [
    AppService,
    {
      provide: UserService,
      useValue: userServiceMock
    }
  ]);
  return injector.get(AppController);
}
