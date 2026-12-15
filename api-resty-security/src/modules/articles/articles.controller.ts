import {Controller, DELETE, GET, Inject, PathParam, POST} from "@typeix/resty";
import {CurrentIdentity, Guard, GuardResult, Identity, Open} from "@typeix/resty-security";
import {ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags} from "@typeix/resty-swagger";
import {AuditService} from "@app/services/audit.service";

interface Article {
  id: string;
  title: string;
  owner: string;
}

@ApiTags("articles")
@Controller({path: "/articles", providers: [AuditService]})
export class ArticlesController {

  @Inject() private audit: AuditService;

  private readonly articles: Array<Article> = [
    {id: "article-1", title: "Writing a starter", owner: "ada"},
    {id: "article-2", title: "Auditing grants", owner: "bob"}
  ];

  @GET()
  @ApiBearerAuth()
  @ApiOperation({summary: "List articles, any identified caller"})
  @ApiResponse({status: 200, description: "articles"})
  list(@CurrentIdentity() who: Identity): Record<string, any> {
    return {caller: who.name, articles: this.articles};
  }

  @GET("feed")
  @Open()
  @ApiOperation({
    summary: "Public feed, opened at method level",
    description: [
      "`@Open()` is `@Guard(\"allow()\")`.",
      "It cannot rescue a request the filter chain already denied: the chain runs as a request",
      "interceptor and returns before the handler, so a route rule still wins.",
      "This route therefore also has `.match(\"/articles/feed\", \"allow()\")` in the rule list;",
      "the decorator documents the intent and protects the handler if the rule list changes."
    ].join(" ")
  })
  @ApiResponse({status: 200, description: "public articles"})
  feed(): Record<string, any> {
    return {articles: this.articles.map(({id, title}) => ({id, title}))};
  }

  @GET("<id>")
  @Guard("inGrant('EDITOR')")
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Read one article, editor only",
    description: "The route rule only asks for `identified()`; `@Guard` narrows it further."
  })
  @ApiParam({name: "id", type: String, example: "article-1"})
  @ApiResponse({status: 200, description: "article"})
  @ApiResponse({status: 403, description: "not an editor"})
  read(@PathParam("id") id: string): Record<string, any> {
    const article = this.articles.find(item => item.id === id);
    return {
      article: article ?? null,
      found: article !== undefined,
      audit: this.audit.record("article.read", {id})
    };
  }

  @POST()
  @Guard("may('article:write')")
  @ApiBearerAuth()
  @ApiOperation({summary: "Create an article, needs article:write"})
  @ApiResponse({status: 200, description: "created article"})
  create(@CurrentIdentity() who: Identity): Record<string, any> {
    const article: Article = {
      id: `article-${this.articles.length + 1}`,
      title: "draft",
      owner: who.name
    };
    this.articles.push(article);
    return {created: true, article, audit: this.audit.record("article.created", {id: article.id})};
  }

  @DELETE("<id>")
  /**
   * Decorator order is interceptor order: the rule declared last runs first.
   * Declaring `@Guard` last makes the grant check run before the handler, so a
   * caller without `article:delete` never triggers the write, and only an owned
   * result is accepted afterwards. The other order lets `@GuardResult` wrap
   * `@Guard`, which runs the handler before the grant check.
   */
  @GuardResult("result.owner == identity.name")
  @Guard("may('article:delete')")
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Delete an article you own",
    description: [
      "`@Guard` runs before the handler, `@GuardResult` after it, because `result` only exists then.",
      "ada may delete `article-1`; deleting bob's `article-2` answers 403 even though",
      "ada holds `article:delete`."
    ].join(" ")
  })
  @ApiParam({name: "id", type: String, example: "article-1"})
  @ApiResponse({status: 200, description: "deleted"})
  @ApiResponse({status: 403, description: "not the owner"})
  remove(@PathParam("id") id: string): Record<string, any> {
    const article = this.articles.find(item => item.id === id);
    return {
      id,
      owner: article?.owner ?? "unknown",
      deleted: article !== undefined
    };
  }
}
