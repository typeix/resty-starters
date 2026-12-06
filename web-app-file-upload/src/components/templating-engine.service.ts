/**
 * Handlebars compilation bound to the `views` directory.
 *
 * Templates are compiled on first use and kept by absolute path in `templates`, so a
 * page render costs a map lookup instead of a disk read plus a parse. Compilation is
 * lazy rather than done at startup: an edited template is picked up on the next
 * process start without a separate build step, and a broken one fails its own request.
 */

import {normalize} from "path";
import {readFile} from "fs";
import {Injectable} from "@typeix/resty";
import {compile} from "handlebars";


/**
 * Template engine
 * @constructor
 * @function
 * @name TemplateEngineService
 *
 * @description
 * Load and compile templates from disk
 */
@Injectable()
export class TemplateEngineService {

  /**
   * Compiled templates by absolute path, shared by every request
   */
  templates: Map<string, HandlebarsTemplateDelegate> = new Map();

  /**
   * Gets template path
   * @return {String}
   */
  static getTemplatePath(name: String): string {
    return normalize(process.cwd() + "/views/" + name + ".hbs");
  }

  /**
   * Read file from disk
   * @param template
   */
  async readFile(template: String): Promise<HandlebarsTemplateDelegate> {
    const path = TemplateEngineService.getTemplatePath(template);
    if (this.templates.has(path)) {
      return Promise.resolve(this.templates.get(path));
    }
    return new Promise((resolve, reject) => {
      readFile(path, {encoding: "utf8"},
        (err, data) => {
          if (err) {
            reject(err);
          } else {
            const tpl = compile(data);
            this.templates.set(path, tpl);
            resolve(tpl);
          }
        }
      );
    });
  }

  /**
   * Load template from disk
   * @param template
   * @param data
   * @returns {NodeJS.ReadableStream}
   */
  async compileAndRender(template: String, data: any): Promise<Buffer> {
    const tpl = await this.readFile(template);
    const html = tpl(data);
    return Buffer.from(html);
  }
}
