/**
 * Platform slice: API key, files, versioning, query and method rules.
 *
 * Every route here exists to demonstrate one rule shape (header, query, method,
 * wildcard path). Grouping them in one module keeps them out of the domain modules,
 * which stay readable.
 */

import {Module} from "@typeix/resty";
import {ApiKeyController, FilesController} from "@app/modules/platform/platform-files.controller";
import {ExportController, SearchController, VersionedController} from "@app/modules/platform/platform-versioned.controller";

@Module({
  path: "/",
  providers: [],
  controllers: [ApiKeyController, FilesController, VersionedController, SearchController, ExportController]
})
export class PlatformModule {
}
