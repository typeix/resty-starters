/**
 * Feature module mounted under `/admin`.
 *
 * The module `path` is a prefix, not a route: `AdminHomeController` declares
 * `@Controller({path: "/"})` and its actions are reachable as `/admin`, `/admin/fire`
 * and `/admin/throw`. Prefixing here rather than in every `@GET` is what allows the
 * same "/" controller to exist in this module and in the root module without the
 * routes colliding.
 */

import {Module} from "@typeix/resty";
import {AdminHomeController} from "@app/modules/admin/controllers/admin-home.controller";

/**
 * Application entry point
 * @constructor
 * @function
 * @name Application
 *
 * @description
 * \@Module is used to define application entry point class
 */
@Module({
  path: "admin",
  controllers: [AdminHomeController],
  providers: []
})
export class AdminModule {}
