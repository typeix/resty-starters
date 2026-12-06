/**
 * Process local cache with optional per key expiry.
 *
 * Deliberately a `Map`, so the starter needs no infrastructure to run, but it keeps
 * the surface a Redis or Memcached client would offer (`has`, `get`, `set`, `delete`,
 * `clear`) — swapping the provider in `shared_providers` is enough to move the cache
 * out of the process.
 *
 * Expiry timers are `unref`ed on purpose: eviction is housekeeping and must not keep
 * the event loop alive, otherwise tests and graceful shutdown would hang until the
 * last TTL elapsed.
 */

import {Injectable} from "@typeix/resty";
/**
 * @constructor
 * @function
 * @name InMemoryCacheService
 *
 * @description
 * This is just an caching provider example, usually this should be Redis, Memcached etc. provider
 */
@Injectable()
export class InMemoryCacheService {

  private _cache: Map<string, string> = new Map();
  private _timers: Map<string, NodeJS.Timer | number> = new Map();

  /**
     * Clear cache
     */
  clear(): void {
    this._timers.forEach(timer => clearTimeout(<number>timer));
    this._timers.clear();
    this._cache.clear();
  }

  /**
     * Delete cache by key
     * @param key
     * @returns {boolean}
     */
  delete(key: string): boolean {
    if (this._timers.has(key)) {
      clearTimeout(<number>this._timers.get(key));
      this._timers.delete(key);
    }
    return this._cache.delete(key);
  }


  /**
   * Get cache by key
   * @param key
   * @returns the stored value, or undefined when the key is absent or expired
   */
  get(key: string): any {
    return this._cache.get(key);
  }

  /**
     * Check if cache key is there
     * @param key
     * @returns {boolean}
     */
  has(key: string): boolean {
    return this._cache.has(key);
  }

  /**
     * Set value in chache
     * @param key
     * @param value
     * @param timeoutInSec
     * @returns {InMemoryCacheService}
     */
  set(key: string, value: any, timeoutInSec = 0): this {
    if (timeoutInSec > 0) {
      const timer = setTimeout(() => this.delete(key), 1000 * timeoutInSec);
      // expiration is housekeeping only, it must not keep the process alive (graceful shutdown, test runners)
      if (typeof timer === "object" && typeof timer.unref === "function") {
        timer.unref();
      }
      this._timers.set(key, timer);
    }
    this._cache.set(key, value);
    return this;
  }

}
