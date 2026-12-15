/**
 * Router rule that resolves a URL against stored data instead of a fixed pattern.
 *
 * This is the dynamic router example: the known paths live in `UrlDataStoreService`
 * (standing in for a database), and this rule is asked about a request alongside the
 * static routes — it answers only for stored paths and returns null for everything else,
 * leaving the rest of the routing untouched. Any number of stored paths is served by the
 * one handler it was configured with, so a new page is a row, not a route definition.
 *
 * The rule is registered in `Application#afterConstruct`, which is also why it takes
 * its handler from `config` rather than from a decorator of its own.
 */

import {
  IRoute,
  Injectable,
  IResolvedRoute,
  Inject,
  RouteConfig,
  IRouteConfig, Injector
} from "@typeix/resty";
import {InMemoryCacheService} from "@app/components/in-memory-cache.service";
import {UrlDataStoreService} from "@app/components/url-data-store.service";

/**
 * Dynamic route rule
 * @constructor
 * @function
 * @name DynamicRouteRule
 *
 * @description
 * Here we can define dynamic route rule which has to implement Route
 */
@Injectable()
export class DynamicRouteRule implements IRoute {

  @Inject() cache: InMemoryCacheService;
  @Inject() datastore: UrlDataStoreService;
  @Inject() injector: Injector;
  @RouteConfig() config: IRouteConfig;
  /**
   * Dynamic parse request example
   * @param uri
   * @param method
   * @param headers
   * @returns {Promise<{method: string, params: {}, route: string}>}
   */
  async parseRequest(uri: URL, method: string, headers: { [key: string]: any }): Promise<IResolvedRoute> {
    if (await this.datastore.isValid(uri.pathname) && this.config.method === method) {
      return {
        injector: this.injector,
        method,
        headers,
        url: uri,
        params: {},
        path: uri.pathname,
        handler: this.config.handler
      };
    }
    return null;
  }

}
