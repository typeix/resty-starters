/**
 * Method interceptor that renders an action's return value through Handlebars.
 *
 * The action returns plain data and stays unaware of the view: `@Render("name")` names
 * the template, the interceptor compiles it with that data and hands the finished
 * buffer to `method.transform`, so the rest of the pipeline sees an ordinary return
 * value — a rendered page is not a special case for the response handling.
 */

import {
  createMethodInterceptor,
  Inject,
  Injectable, Interceptor, Method
} from "@typeix/resty";
import {TemplateEngineService} from "@app/components/templating-engine.service";

/**
 * @constructor
 * @function
 * @name RenderInterceptor
 *
 * @description
 * Renders `decoratorArgs.value` with the action result, one template per action
 */
@Injectable()
export class RenderInterceptor implements Interceptor {
  @Inject() engine: TemplateEngineService;
  /**
   * @function
   * @name RenderInterceptor#invoke
   *
   * @description
   * Runs the action first — a handler that throws never reaches the template
   * @param method
   * @returns {Promise<any>}
   */
  async invoke(method: Method): Promise<any> {
    const data = await method.invoke();
    const result = await this.engine.compileAndRender(method.decoratorArgs.value, data);
    return await method.transform(result);
  }
}

/**
 * Decorator factory binding a template name to the render interceptor
 * @function
 * @name Render
 * @param value template name without the `.hbs` suffix
 *
 * @description
 * The decorated action returns plain data; the interceptor renders that data
 * through `TemplateEngineService` and passes the resulting buffer down the
 * chain. Keeping the template name in the decorator is what lets the handler
 * stay free of markup.
 */
export function Render(value: string) {
  return createMethodInterceptor(Render, RenderInterceptor, {value});
}

