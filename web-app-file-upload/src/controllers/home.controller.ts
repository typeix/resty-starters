/**
 * Renders the starter's pages through Handlebars.
 *
 * Each action returns data and `@Render` turns it into HTML, which keeps the view name
 * next to the route instead of burying it in the action body. `CacheInterceptor` is
 * attached to the controller, so both pages are cached without repeating a decorator
 * per action.
 *
 * The params action is the interesting one: the numeric id is constrained in the route
 * pattern, so `/params/x/name` never reaches it.
 */

import {Inject, Controller, GET, PathParam, ResolvedRoute, IResolvedRoute} from "@typeix/resty";
import {ApiOperation, ApiParam, ApiResponse, ApiTags} from "@typeix/resty-swagger";
import {TemplateEngineService} from "@app/components/templating-engine.service";
import {CacheInterceptor} from "@app/components/interceptors/request/cache.interceptor";
import {Render} from "@app/components/interceptors/method/render.interceptor";


/**
 * Controller example
 * @constructor
 * @function
 * @name HomeController
 *
 * @description
 * Define controller, assign action and inject your services.
 * Each request create new instance of controller, your Injected type is injected by top level injector if is not defined
 * as local instance as providers to this controllers.
 *
 * Controllers can be Inherited by thy don't necessary need's to be inherited
 */
@ApiTags("pages")
@Controller({
  path: "/",
  interceptors: [CacheInterceptor]
})
export class HomeController {

  @Inject() engine: TemplateEngineService;
  @ResolvedRoute() route: IResolvedRoute;


  /**
   * @function
   * @name HomeController#actionId
   *
   * @description
   * Renders the home template with the id and name captured from the URL
   * @param id
   * @param name
   * @returns {Promise<any>}
   */
  @Render("home_id")
  @GET("/params/<id:(\\d+)>/<name>")
  @ApiOperation({summary: "Render the home template with route parameters", operationId: "getHomeWithParams"})
  @ApiParam({name: "id", type: Number, description: "numeric id", example: 1})
  @ApiParam({name: "name", type: String, description: "name rendered into the template", example: "typeix"})
  @ApiResponse({status: 200, description: "rendered html page", contentType: "text/html", schema: {type: "string"}})
  async actionId(@PathParam("id") id: number, @PathParam("name") name: string): Promise<any> {
    return {
      id,
      name,
      title: "Template engine with typeix",
      href: this.route.url.href
    };
  }

  /**
   * Rendering Template
   */
  @GET()
  @ApiOperation({summary: "Render the home page", operationId: "getHome"})
  @ApiResponse({status: 200, description: "rendered html page", contentType: "text/html", schema: {type: "string"}})
  async actionIndex(): Promise<Buffer> {
    return await this.engine.compileAndRender("home_id", {
      id: "NO_ID",
      name: "this is home page",
      title: "Home page example",
      href: this.route.url.href
    });
  }
}
