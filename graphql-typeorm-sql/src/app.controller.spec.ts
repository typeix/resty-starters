import {Injector} from "@typeix/resty";
import {AppController} from "@app/app.controller";
import {AppService} from "@app/app.service";
import {UserService} from "@app/modules/data-store/services/user.service";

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
});
