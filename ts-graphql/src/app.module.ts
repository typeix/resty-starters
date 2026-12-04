import {Logger, RootModule} from "@typeix/resty";
import {UserController} from "./controllers/rest/user.controller";
import {UserService} from "./services/user.service";
import {PermissionService} from "~/services/permission.service";
import {PermissionController} from "~/controllers/rest/permission.controller";
import {UserResolver} from "~/controllers/graphql/user.resolver";
import {PermissionResolver} from "~/controllers/graphql/permission.resolver";

@RootModule({
  imports: [],
  controllers: [UserController, PermissionController],
  providers: [UserService, PermissionService, UserResolver, PermissionResolver],
  shared_providers: [
    {
      provide: Logger,
      useFactory: () => {
        return new Logger({
          options: {
            transport: {
              target: "pino-pretty",
              options: {
                colorize: true
              }
            }
          }
        });
      }
    }
  ]
})
export class AppModule {
}
