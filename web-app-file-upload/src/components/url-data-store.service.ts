/**
 * Stand-in for the persistence layer behind `DynamicRouteRule`.
 *
 * A real implementation would look the path up in a table of slug and handler rows;
 * the fixed array keeps the routing example self contained and runnable. `isValid` is
 * the only question the rule ever asks, so replacing this with a repository means
 * keeping a single method signature.
 */

import {Injectable, inArray} from "@typeix/resty";

/**
 * Dynamic router database service mock
 * @constructor
 * @function
 * @name DynamicRouteRule
 *
 * @description
 * This is just mock example to display how data could be stored in db
 */
@Injectable()
export class UrlDataStoreService {

  data: Array<string> = ["/dynamic", "/dynamic-simulation", "/dynamic-db-simulation"];
  /**
   * Check whether a path is stored
   * @param url
   * @returns {Promise<boolean>}
   */
  async isValid(url: string): Promise<boolean> {
    return inArray(this.data, url);
  }
}
