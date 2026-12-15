/**
 * Feature module for the tools and their authorization.
 *
 * **The toolsets are `providers` here, and that is not optional.** `scanToolsets` walks the
 * `providers` and `controllers` of each *module* record, so a toolset listed only under
 * `@AIController({providers: […]})` is never discovered — the route then answers with a
 * `tool-input-error` part reading "No tools are available", which reads like a model problem rather
 * than a registration one. Verified by probe.
 *
 * Listing the same toolset under both a module and a controller throws at boot instead:
 * `the tool name "X" is declared by Y and again elsewhere`.
 *
 * **What the toolsets depend on is declared elsewhere.** `OrdersService`, `ToolPolicyService` and
 * `ToolContextService` live in the root module's `shared_providers`, because a tool's injector cannot
 * resolve a sibling of its own module — see `DataStoreModule` for the probe that showed it.
 */

import {Module} from "@typeix/resty";
import {OrdersTools} from "@app/modules/tools/orders.tools";
import {AdminTools, HelpTools} from "@app/modules/tools/admin.tools";

@Module({
  providers: [
    OrdersTools,
    AdminTools,
    HelpTools
  ],
  exports: []
})
export class ToolsModule {
}
