/**
 * Request interceptor that answers a repeated request from the in-memory cache.
 *
 * Attached per controller (`interceptors: [CacheInterceptor]` on `HomeController`),
 * so it sees the request before the action runs and can skip the rendering work
 * entirely on a hit. The key is the matched route path rather than the full URL,
 * which bounds the cache by the number of routes; the 120 second TTL is the demo
 * value, not a considered one.
 */

import {InMemoryCacheService} from "@app/components/in-memory-cache.service";
import {Injectable, Inject, RequestInterceptor, InterceptedRequest} from "@typeix/resty";

/**
 * @constructor
 * @function
 * @name CacheInterceptor
 *
 * @description
 * Cache filter example
 */
@Injectable()
export class CacheInterceptor implements RequestInterceptor {
  @Inject() cacheProvider: InMemoryCacheService;

  /**
   * @function
   * @name CacheInterceptor#invoke
   *
   * @description
   * Serves a cached response, otherwise runs the handler and stores its result
   * @param method
   * @returns {Promise<any>}
   */
  async invoke(method: InterceptedRequest): Promise<any> {
    if (await this.cacheProvider.has(method.route.path)) {
      return await this.cacheProvider.get(method.route.path);
    } else {
      this.cacheProvider.set(method.route.path, await method.handler(), 120);
    }
  }
}
