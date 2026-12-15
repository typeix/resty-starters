import { createServer } from "http";
import { pipeServer } from "@typeix/resty";
import { pipeSwagger } from "@typeix/resty-swagger";
import { CacheHub, MemoryCacheStore } from "@typeix/resty-caching";
import { Application } from "@app/application";
import { ProductService } from "@app/modules/products/product.service";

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

  it("should write through an update and cache what the store produced", async () => {
    /** read first, so the write has an entry to invalidate and the counter exists to compare against */
    await get("/products/SKU-2");
    const updated = await fetch(`http://127.0.0.1:${port}/products/SKU-2`, {
      method: "PUT",
      headers: {"content-type": "application/json"},
      body: JSON.stringify({price: 19900})
    });
    expect(updated.status).toBe(200);
    /**
     * The response is the **stored** row, not the request: `price` changed and `name` and `stock`
     * survived, which is what write-through means.
     */
    expect((await updated.json()).price).toBe(19900);

    await get("/products/SKU-2");
    /**
     * One source read for two HTTP reads: `@CacheWrite` refreshed the entry the read had cached, so the
     * second GET was served from the cache rather than going back to the table.
     */
    expect(products.counts()["find:SKU-2"]).toBe(1);
  });

  it("should drop the key the read used when a product is removed", async () => {
    await get("/products/SKU-1");
    expect(products.counts()["find:SKU-1"]).toBe(1);
    await get("/products/SKU-1/remove", "POST");
    await get("/products/SKU-1");

    /**
     * `remove` receives no product, so it cannot name the tags of the entry it invalidates — it
     * recomputes the same key the read computed. The second read therefore reaches the source, and
     * comes back as a remembered `null` rather than the deleted row.
     */
    expect(products.counts()["find:SKU-1"]).toBe(2);
    expect((await get("/products/SKU-1")).status).toBe(404);
  });

  it("should refuse to retire a product that still has stock", async () => {
    /**
     * `SKU-3` is seeded with no stock, so it retires — asserted first, because an earlier test may
     * already have removed or restocked it and this suite shares one `Application`.
     */
    expect(products.counts()["retire:SKU-3"]).toBeUndefined();
    const retired = await get("/products/SKU-3/retire", "POST");
    expect(retired.status).toBe(200);
    expect(products.counts()["retire:SKU-3"]).toBe(1);

    /**
     * A product with stock is refused. `SKU-2` is restocked here rather than assumed, so the test does
     * not depend on what an earlier one left behind.
     */
    await get("/products/SKU-2/restock?units=100", "POST");
    const refused = await get("/products/SKU-2/retire", "POST");
    expect(refused.status).not.toBe(200);
  });

  it("should replace the catalogue and invalidate the whole policy", async () => {
    await get("/products/SKU-1");
    const imported = await get("/admin/import", "POST");
    expect(imported.status).toBe(200);
    expect(imported.body.imported).toBe(2);

    /**
     * The generation bump is what makes an import cheap: `SKU-1` is gone from the table and `SKU-9`
     * exists, and neither needed a delete. The old key is unreachable rather than removed, so the
     * second read of `SKU-1` misses and comes back as a remembered `null`.
     */
    expect((await get("/products/SKU-1")).status).toBe(404);
    expect((await get("/products/SKU-9")).status).toBe(200);
  });

  it("should answer 404 for a sku that does not exist, and remember the miss", async () => {
    expect((await get("/products/NOPE")).status).toBe(404);
    expect((await get("/products/NOPE")).status).toBe(404);
    expect(products.counts()["find:NOPE"]).toBe(1);
  });

  it("should cache a stock figure like any other value", async () => {
    /**
     * `stockOf` answers `{sku, stock: 0}` for a missing sku — an **object**, not `null`. Negative
     * caching keys on a `null` result specifically, so this is an ordinary cacheable value and the
     * second read is served from the cache. The policy comparison is in `find`, which does return `null`.
     */
    expect((await get("/stock/NOPE")).body).toEqual({sku: "NOPE", stock: 0});
    expect((await get("/stock/NOPE")).body).toEqual({sku: "NOPE", stock: 0});
    expect(products.counts()["stock:NOPE"]).toBe(1);

    /**
     * An existing sku reports its real figure. `SKU-8` is used rather than `SKU-1` because other tests
     * in this suite retire and restock `SKU-1`, and one `Application` is shared across all of them.
     */
    expect((await get("/stock/SKU-8")).body).toEqual({sku: "SKU-8", stock: 7});
  });

  it("should report the counters and the store size for both store kinds", async () => {
    await get("/products/SKU-1");
    const stats = await get("/admin/stats");
    expect(stats.body).toMatchObject({errors: 0});
    expect(typeof stats.body.hits).toBe("number");

    /**
     * `entries` narrows on `instanceof MemoryCacheStore`, because `clear()` and `size()` are memory
     * store methods rather than part of the `CacheStore` contract. The `primary` store is memory, so
     * this takes the narrowed branch; the `listing` policy is on `LateBoundStore`, which has no size.
     */
    const entries = await get("/admin/entries");
    expect(entries.body.kind).toBe("memory");
    expect(typeof entries.body.size).toBe("number");
  });

  it("should default the page parameters when the query string is absent", async () => {
    /**
     * `list` reads the query string off `@ResolvedRoute`, because resty has no `@Query` decorator.
     * With no parameters at all the `?? 1` and `?? 10` defaults apply, and the route still answers —
     * which is the branch a caller hits by simply asking for the catalogue.
     */
    const bare = await get("/products");
    expect(bare.status).toBe(200);
    expect(bare.body).toMatchObject({page: 1, size: 10});

    const explicit = await get("/products?page=1&size=2");
    expect(explicit.body).toMatchObject({page: 1, size: 2});
  });

  it("should document every route, including the ones the cache serves", async () => {
    const document = await fetch(`http://127.0.0.1:${port}/docs/openapi.json`).then(response => response.json());
    expect(Object.keys(document.paths).sort()).toEqual([
      "/admin/entries", "/admin/flush", "/admin/health", "/admin/import", "/admin/reads",
      "/admin/reset", "/admin/stats",
      /**
       * The document normalises a constrained placeholder to `{sku}` — the constraint is a routing
       * concern and OpenAPI has no syntax for one, so the path in the document is not the path in
       * the decorator.
       */
      "/products", "/products/{sku}", "/products/{sku}/inspect", "/products/{sku}/remove",
      "/products/{sku}/restock", "/products/{sku}/retire", "/stock/{sku}"
    ]);

    /**
     * `@ApiResponse({type: Product})` registers the model and emits its `$ref`; a hand-written
     * `schema: {$ref: ...}` skips the registry and leaves a dangling reference Swagger UI reports
     * as "Could not resolve reference". Every component the routes reference must be present.
     */
    expect(Object.keys(document.components.schemas).sort()).toEqual([
      "CataloguePage", "ErrorResponse", "Product", "ProductInput"
    ]);
    const refs: Array<string> = [];
    const collect = (value: any): void => {
      if (Array.isArray(value)) {
        value.forEach(collect);
      } else if (value !== null && typeof value === "object") {
        if (typeof value.$ref === "string") {
          refs.push(value.$ref);
        }
        Object.values(value).forEach(collect);
      }
    };
    collect(document.paths);
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) {
      expect(ref.startsWith("#/components/schemas/")).toBe(true);
      expect(document.components.schemas[ref.slice("#/components/schemas/".length)]).toBeDefined();
    }
  });
});
