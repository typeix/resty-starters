/**
 * Module graph of the starter.
 *
 * Both resolvers are registered in `providers`: the graphql server scans the
 * provider and controller lists of every module in the graph, then resolves each
 * resolver class through the injector, so a resolver missing here has no schema
 * entry and no instance. The rest controllers stay in `controllers`.
 *
 * Overriding `Logger` with `pino-pretty` changes the transport for every injected
 * logger, including the ones used by resolvers and interceptors.
 */

import {Logger, RootModule} from "@typeix/resty";
import {UserController} from "@app/controllers/rest/user.controller";
import {UserService} from "@app/services/user.service";
import {PermissionService} from "@app/services/permission.service";
import {PermissionController} from "@app/controllers/rest/permission.controller";
import {UserResolver} from "@app/controllers/graphql/user.resolver";
import {PermissionResolver} from "@app/controllers/graphql/permission.resolver";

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
