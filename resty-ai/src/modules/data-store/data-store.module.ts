/**
 * Feature module for the data store.
 *
 * **Nothing is declared here.** The three services and the connection are in the root module's
 * `shared_providers`, and the reason is a property of `@typeix/resty-ai` that a probe surfaced:
 * `AiToolScope` builds a toolset's injector from the **module** injector of the module declaring the
 * toolset, and a module's own `providers` are not reachable through that path. A toolset asking for a
 * sibling provider fails at boot with `No provider ToolAuditService on class ToolPolicyService`.
 *
 * The whole graph a tool touches therefore has to be process-wide: policy → audit → data source.
 * Declaring them in a feature module instead would look tidier and would not boot.
 *
 * This module is kept because it is the natural home for the data store in a larger application, and
 * because an empty module documents the constraint rather than hiding it.
 */

import {Module} from "@typeix/resty";

@Module({
  providers: [],
  exports: []
})
export class DataStoreModule {
}
