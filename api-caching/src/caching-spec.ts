import { createServer } from "http";
import { pipeServer } from "@typeix/resty";
import { pipeSwagger } from "@typeix/resty-swagger";
import { CacheHub, MemoryCacheStore } from "@typeix/resty-caching";
import { Application } from "~/application";
import { ProductService } from "~/modules/products/product.service";

/**
 * The caching behaviour, asserted through HTTP so the decorators, the hub and the routes are all in
 * the path.
 *
 * **One process boots the application once.** `pipeServer` stores the module injector on the root
 * module class, and a second boot throws, so every case here shares one `Application` and resets the
 * service counters between cases instead of rebuilding the graph.
 */
describe("api-caching", () => {

  let port: number;
  let products: ProductService;
  let hub: CacheHub;
  let http: ReturnType<typeof createServer>;
  let injector: any;

  beforeAll(async () => {
    http = createServer();
    injector = await pipeServer(http, Application);
    await pipeSwagger(http, Application);
    const moduleInjector = injector.getInjector(Application);
    products = moduleInjector.get(ProductService);
    hub = moduleInjector.get(CacheHub);
    await new Promise<void>(resolve => http.listen(0, "127.0.0.1", resolve));
    port = (http.address() as any).port;
  });

  beforeEach(() => {
    products.resetCounts();
  });

  afterAll(async () => {
    /**
     * Both halves have to go. The listener is the obvious handle; the injector is the one that would
     * otherwise keep jest alive, which is why a spec that only closes the server still hangs.
     */
    const store = hub.storeOf("primary");
    if (store instanceof MemoryCacheStore) {
      store.clear();
    }
    await new Promise<void>(resolve => http.close(() => resolve()));
    await injector?.destroy?.();
  });

  /**
   * One request, answered as parsed JSON.
   */
  async function get(path: string, method = "GET"): Promise<{ status: number; body: any }> {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, { method });
    const text = await response.text();
    let body: any;
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
    return { status: response.status, body };
  }

  it("should serve the second read from the cache and not touch the store", async () => {
    const first = await get("/products/SKU-1");
    expect(first.status).toBe(200);
    expect((await get("/products/SKU-1")).body).toEqual(first.body);
    expect(products.counts()["find:SKU-1"]).toBe(1);
  });

  it("should remember a miss for negativeTtl rather than retry the source", async () => {
    expect((await get("/products/NOPE")).status).toBe(404);
    expect((await get("/products/NOPE")).status).toBe(404);
    expect(products.counts()["find:NOPE"]).toBe(1);
  });

  it("should skip the cache when the key function returns null", async () => {
    await get("/products/SKU-1/inspect", "POST");
    await get("/products/SKU-1/inspect?debug=true", "POST");
    await get("/products/SKU-1/inspect?debug=true", "POST");
    /**
     * The debug calls are keyed `null`, so neither is stored and neither is served: both reach the
     * store. The plain call shares the key `find` wrote, which is why it shows no read of its own.
     */
    expect(products.counts()["inspect:SKU-1:true"]).toBe(2);
    expect(products.counts()["inspect:SKU-1:false"]).toBeUndefined();
  });

  it("should retire a tag set when the arguments cannot enumerate it", async () => {
    await get("/products?page=1&size=10");
    const before = hub.stats().writes;
    expect(before).toBeGreaterThan(0);
    await get("/products/SKU-2/restock?units=5", "POST");
    expect(hub.stats().drops).toBeGreaterThan(0);
  });

  it("should report which store each policy resolved to", async () => {
    const { body } = await get("/admin/health");
    expect(body.status).toBe("ok");
    expect(body.stores.product).toBe("memory");
    expect(body.stores.transient).toBe("memory");
    /**
     * `listing` names the redis store. The kind is `redis` whether or not a server is reachable,
     * because `LateBoundStore` reports the backend it is *declared* for — which is what makes the
     * declaration visible rather than the connection.
     */
    expect(body.stores.listing).toBe("redis");
  });

  it("should invalidate the policy on an explicit flush", async () => {
    await get("/products/SKU-3");
    expect(products.counts()["find:SKU-3"]).toBe(1);
    await get("/admin/flush", "POST");
    await get("/products/SKU-3");

    /**
     * The assertion is on the **read counter**, not on the entry count, and the difference matters.
     *
     * `allEntries` is O(1): it bumps the policy generation and moves on, leaving the old keys in the
     * store until their ttl expires. `MemoryCacheStore.size()` counts live *entries*, so it still
     * reports one — the key is unreachable, not deleted. What proves the flush worked is that the
     * second read had to go back to the source.
     */
    expect(products.counts()["find:SKU-3"]).toBe(2);
  });

  it("should document every route, including the ones the cache serves", async () => {
    const document = await fetch(`http://127.0.0.1:${port}/docs/openapi.json`).then(response => response.json());
    expect(Object.keys(document.paths).sort()).toEqual([
      "/admin/entries", "/admin/flush", "/admin/health", "/admin/reads", "/admin/reset", "/admin/stats",
      /**
       * The document normalises a constrained placeholder to `{sku}` — the constraint is a routing
       * concern and OpenAPI has no syntax for one, so the path in the document is not the path in
       * the decorator.
       */
      "/products", "/products/{sku}", "/products/{sku}/inspect", "/products/{sku}/remove",
      "/products/{sku}/restock", "/stock/{sku}"
    ]);
  });
});
