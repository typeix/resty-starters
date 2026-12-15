/**
 * Articles slice.
 *
 * The only module whose handler carries method-level guards (`@Guard`,
 * `@GuardResult`, `@Open`), which is why it doubles as the example of narrowing a
 * route rule from inside a controller.
 */

import {Module} from "@typeix/resty";
import {ArticlesController} from "@app/modules/articles/articles.controller";

@Module({
  path: "/",
  providers: [],
  controllers: [ArticlesController]
})
export class ArticlesModule {
}
