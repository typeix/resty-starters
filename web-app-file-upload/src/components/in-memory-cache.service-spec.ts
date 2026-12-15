import {InMemoryCacheService} from "@app/components/in-memory-cache.service";

/**
 * The cache is the one provider the starter keeps in-process, so its contract is
 * worth pinning down: a Redis or Memcached client dropped in behind the same
 * surface has to behave identically. Expiry is tested with fake timers because a
 * real TTL would make the suite sleep.
 */
describe("InMemoryCacheService", () => {
  let cache: InMemoryCacheService;

  beforeEach(() => {
    cache = new InMemoryCacheService();
  });

  afterEach(() => {
    cache.clear();
    jest.useRealTimers();
  });

  describe("set and get", () => {
    it("returns the value it was given", () => {
      cache.set("key", "value");
      expect(cache.get("key")).toEqual("value");
    });

    it("returns undefined for a key that was never set", () => {
      expect(cache.get("nope")).toBeUndefined();
    });

    it("returns itself, so writes can be chained", () => {
      expect(cache.set("a", 1)).toBe(cache);
    });

    it("overwrites an existing key", () => {
      cache.set("key", "first");
      cache.set("key", "second");
      expect(cache.get("key")).toEqual("second");
    });

    it("stores values that are not strings", () => {
      const value = {nested: [1, 2]};
      cache.set("key", value);
      expect(cache.get("key")).toBe(value);
    });
  });

  describe("has", () => {
    it("is true for a stored key and false for an absent one", () => {
      cache.set("key", "value");
      expect(cache.has("key")).toBe(true);
      expect(cache.has("nope")).toBe(false);
    });
  });

  describe("delete", () => {
    it("reports whether the key was there", () => {
      cache.set("key", "value");
      expect(cache.delete("key")).toBe(true);
      expect(cache.delete("key")).toBe(false);
    });

    it("removes the value", () => {
      cache.set("key", "value");
      cache.delete("key");
      expect(cache.get("key")).toBeUndefined();
    });
  });

  describe("expiry", () => {
    it("drops the key once the ttl has elapsed", () => {
      jest.useFakeTimers();
      cache.set("key", "value", 1);
      expect(cache.get("key")).toEqual("value");
      jest.advanceTimersByTime(1000);
      expect(cache.get("key")).toBeUndefined();
    });

    it("keeps the key while the ttl has not elapsed", () => {
      jest.useFakeTimers();
      cache.set("key", "value", 2);
      jest.advanceTimersByTime(1500);
      expect(cache.get("key")).toEqual("value");
    });

    it("keeps the key indefinitely when no ttl is given", () => {
      jest.useFakeTimers();
      cache.set("key", "value");
      jest.advanceTimersByTime(60000);
      expect(cache.get("key")).toEqual("value");
    });

    it("cancels the pending expiry when the key is deleted first", () => {
      jest.useFakeTimers();
      cache.set("key", "value", 1);
      cache.set("other", "value", 1);
      cache.delete("key");
      jest.advanceTimersByTime(1000);
      expect(cache.get("key")).toBeUndefined();
      expect(cache.get("other")).toBeUndefined();
    });
  });

  describe("clear", () => {
    it("empties the cache", () => {
      cache.set("a", 1);
      cache.set("b", 2);
      cache.clear();
      expect(cache.has("a")).toBe(false);
      expect(cache.has("b")).toBe(false);
    });

    it("cancels the pending expiries of keys it dropped", () => {
      jest.useFakeTimers();
      cache.set("a", 1, 1);
      cache.clear();
      jest.advanceTimersByTime(1000);
      expect(cache.has("a")).toBe(false);
    });
  });
});