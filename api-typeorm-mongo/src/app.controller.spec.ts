import {Injector} from "@typeix/resty";
import {AppController} from "@app/app.controller";
import {AppService} from "@app/app.service";
import {UserService} from "@app/modules/data-store/services/user.service";
import {MongoDataSource} from "@app/modules/data-store/configs/mongo-data-source.service";
import {User} from "@app/modules/data-store/entity/user.entity";

describe("AppController", () => {
  let appController: AppController;

  beforeEach(async () => {
    const injector = await Injector.createAndResolve(AppController, [
      {
        provide: MongoDataSource,
        useValue: {}
      },
      AppService,
      UserService
    ]);
    appController = injector.get(AppController);
  });

  describe("root", () => {
    it("should return Hello World!", () => {
      expect(appController.getHello()).toBe("Hello World!");
    });
  });

  /**
   * The controller translates HTTP into a `UserService` call and never touches
   * the driver, so the stub below stands in for the whole data store.
   */
  describe("users", () => {
    it("getUsers() hands the service promise back to resty", async () => {
      const users = [Object.assign(new User(), {firstName: "Igor"})];
      const controller = await controllerWith({find: async () => users});
      await expect(controller.getUsers()).resolves.toEqual(users);
    });

    it("createUser() builds the entity and saves it through the service", async () => {
      const save = jest.fn(async (user: User) => user);
      const controller = await controllerWith({save});
      const user = await controller.createUser();
      expect(save).toHaveBeenCalledTimes(1);
      expect(user.firstName).toEqual("Igor");
      expect(user.lastName).toEqual("Surname");
      expect(user.age).toEqual(100);
    });

    it("createUser() does not read the collection first", async () => {
      const find = jest.fn();
      const controller = await controllerWith({find, save: async (user: User) => user});
      await controller.createUser();
      expect(find).not.toHaveBeenCalled();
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