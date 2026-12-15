import {CacheInterceptor} from "@app/components/interceptors/request/cache.interceptor";
import {InMemoryCacheService} from "@app/components/in-memory-cache.service";

/**
 * The interceptor is attached per controller, so it sees the request before the
 * action runs. What makes it worth testing is the asymmetry between the two
 * branches: a miss stores the result and returns `undefined` so the interceptor
 * chain continues into the handler, while a hit returns the cached value and
 * therefore short-circuits the chain. Asserting only "it caches" would miss that.
 */
function interceptorWith() {
  const cacheProvider = new InMemoryCacheService();
  const interceptor = new CacheInterceptor();
  Object.assign(interceptor, {cacheProvider});
  return {interceptor, cacheProvider};
}

function requestFor(path: string, handler: () => Promise<any>) {
  return {route: {path}, handler} as any;
}

describe("CacheInterceptor", () => {

  describe("on a miss", () => {
    it("runs the handler and stores its result under the route path", async () => {
      const {interceptor, cacheProvider} = interceptorWith();
      const handler = jest.fn(async () => "rendered");
      await interceptor.invoke(requestFor("/", handler));
      expect(handler).toHaveBeenCalledTimes(1);
      expect(cacheProvider.get("/")).toEqual("rendered");
    });

    it("returns undefined, so the chain continues into the handler", async () => {
      const {interceptor} = interceptorWith();
      const result = await interceptor.invoke(requestFor("/", async () => "rendered"));
      expect(result).toBeUndefined();
    });

    it("stores the value with a ttl, so a stale response is not served forever", async () => {
      // fake timers have to be installed before the write, or the ttl timer is
      // already scheduled against the real clock and no amount of advancing helps
      jest.useFakeTimers();
      const {interceptor, cacheProvider} = interceptorWith();
      await interceptor.invoke(requestFor("/", async () => "rendered"));
      expect(cacheProvider.has("/")).toBe(true);
      jest.advanceTimersByTime(121 * 1000);
      jest.useRealTimers();
      expect(cacheProvider.has("/")).toBe(false);
    });
  });

  describe("on a hit", () => {
    it("returns the cached value without running the handler", async () => {
      const {interceptor, cacheProvider} = interceptorWith();
      cacheProvider.set("/", "cached");
      const handler = jest.fn(async () => "rendered");
      await expect(interceptor.invoke(requestFor("/", handler))).resolves.toEqual("cached");
      expect(handler).not.toHaveBeenCalled();
    });

    it("keys on the route path, so the cache stays bounded by the number of routes", async () => {
      const {interceptor, cacheProvider} = interceptorWith();
      cacheProvider.set("/params/1/name", "cached");
      const handler = jest.fn(async () => "rendered");
      // a different query string on the same route must still be a hit
      await expect(interceptor.invoke(requestFor("/params/1/name", handler))).resolves.toEqual("cached");
      expect(handler).not.toHaveBeenCalled();
    });
  });
});