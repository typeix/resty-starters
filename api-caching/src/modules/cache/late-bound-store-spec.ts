import { LateBoundStore } from "@app/modules/cache/late-bound-store";
import { MemoryCacheStore } from "@typeix/resty-caching";

/**
 * The store that forwards once a backend is discovered.
 *
 * Every method has to be exercised in **both** states, because the whole file is one guard: before
 * `bind` it must answer "absent" and never throw, and after it must delegate byte for byte. A method
 * that forgot the guard would turn a cache that is not ready into a request failure, which is exactly
 * what `failOpen` exists to prevent.
 */
describe("LateBoundStore", () => {

  let store: LateBoundStore;

  beforeEach(() => {
    store = new LateBoundStore();
  });

  it("should report the backend it is declared for, before anything is bound", () => {
    expect(store.kind).toBe("redis");
    expect(store.bound).toBeUndefined();
  });

  it("should answer absent for every read before it is bound", async () => {
    expect(await store.get("any")).toBeUndefined();
    expect(await store.tagsOfKey("any")).toEqual([]);
    expect(await store.keysOfTag("tag", {policy: "product", version: 0})).toEqual([]);
    expect(await store.version("product")).toBe(0);
    expect(await store.del(["any"])).toBe(0);
    expect(await store.bumpVersion("product")).toBe(0);
  });

  it("should swallow every write before it is bound", async () => {
    await expect(store.set("k", Buffer.from("v"), 1000)).resolves.toBeUndefined();
    await expect(store.addTag("k", ["t"], {policy: "product", version: 0})).resolves.toBeUndefined();
    await expect(store.untag("k")).resolves.toBeUndefined();
    await expect(store.forgetTag("t", {policy: "product", version: 0})).resolves.toBeUndefined();
  });

  it("should delegate to the bound store once it is", async () => {
    const real = new MemoryCacheStore();
    store.bind(real);
    expect(store.bound).toBe(real);

    await store.set("k", Buffer.from("v"), 60000);
    expect((await store.get("k"))?.toString()).toBe("v");
    expect(real.size()).toBe(1);
  });

  it("should carry tags and the generation through to the bound store", async () => {
    const real = new MemoryCacheStore();
    store.bind(real);
    const generation = {policy: "product", version: 0};

    await store.set("k", Buffer.from("v"), 60000);
    await store.addTag("k", ["catalogue"], generation);
    expect(await store.keysOfTag("catalogue", generation)).toContain("k");
    expect(await store.tagsOfKey("k")).toContain("product:v0:catalogue");

    expect(await store.bumpVersion("product")).toBe(1);
    expect(await store.version("product")).toBe(1);
  });

  it("should drop members through the bound store", async () => {
    const real = new MemoryCacheStore();
    store.bind(real);
    await store.set("k", Buffer.from("v"), 60000);
    await store.addTag("k", ["catalogue"], {policy: "product", version: 0});

    expect(await store.del(["k"])).toBe(1);
    expect(await store.get("k")).toBeUndefined();

    await store.untag("k");
    await store.forgetTag("catalogue", {policy: "product", version: 0});
  });

  it("should survive a re-bind without losing the newer store", async () => {
    const first = new MemoryCacheStore();
    const second = new MemoryCacheStore();
    store.bind(first);
    await store.set("k", Buffer.from("first"), 60000);

    store.bind(second);
    await store.set("k", Buffer.from("second"), 60000);
    expect((await store.get("k"))?.toString()).toBe("second");
    expect(first.size()).toBe(1);
  });
});
