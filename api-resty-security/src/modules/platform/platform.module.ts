import {Module} from "@typeix/resty";
import {ApiKeyController, FilesController} from "~/modules/platform/platform-files.controller";
import {ExportController, SearchController, VersionedController} from "~/modules/platform/platform-versioned.controller";

@Module({
  path: "/",
  providers: [],
  controllers: [ApiKeyController, FilesController, VersionedController, SearchController, ExportController]
})
export class PlatformModule {
}
