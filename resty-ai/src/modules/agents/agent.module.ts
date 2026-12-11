/**
 * Feature module for the agent endpoints.
 *
 * Imports the two feature modules it depends on. `ToolsModule` exports `ToolPolicyService` and
 * `ToolContextService`, which the controller needs in order to bind the caller — a controller in one
 * module cannot see a provider of a sibling module, which is why the export matters.
 */

import {Module} from "@typeix/resty";
import {AgentController} from "~/modules/agents/agent.controller";
import {ToolsModule} from "~/modules/tools/tools.module";
import {DataStoreModule} from "~/modules/data-store/data-store.module";

@Module({
  imports: [ToolsModule, DataStoreModule],
  controllers: [AgentController],
  providers: []
})
export class AgentModule {
}
