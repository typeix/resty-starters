import {Injector} from "@typeix/resty";
import {UserService} from "@app/services/user.service";
import {UserController} from "@app/controllers/rest/user.controller";

describe("UserController", () => {
  let userController: UserController;
  let userService: UserService;

  beforeEach(async () => {
    const injector = await Injector.createAndResolve(UserController, [UserService]);
    userController = injector.get(UserController);
    userService = injector.get(UserService);
  });

  it("should return users", () => {
    expect(userController.users()).toEqual(userService.find());
  });
});
