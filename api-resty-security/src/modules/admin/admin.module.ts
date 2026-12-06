/**
 * Administrative slice.
 *
 * Both routes are gated by the rule list (`inGrant('ADMIN')` and
 * `inAnyGrant('ADMIN','AUDITOR')`), not by anything in this module.
 */

import {Module} from "@typeix/resty";
import {AdminController} from "~/modules/admin/admin.controller";
import {ReportsController} from "~/modules/admin/reports.controller";

@Module({
  path: "/",
  providers: [],
  controllers: [AdminController, ReportsController]
})
export class AdminModule {
}
