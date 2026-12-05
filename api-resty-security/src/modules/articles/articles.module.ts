import {Module} from "@typeix/resty";
import {ArticlesController} from "~/modules/articles/articles.controller";

@Module({
  path: "/",
  providers: [],
  controllers: [ArticlesController]
})
export class ArticlesModule {
}
