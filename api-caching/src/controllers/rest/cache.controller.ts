import { Controller, GET, POST } from "@typeix/resty";
import { ApiOperation, ApiResponse } from "@typeix/resty-swagger";
import { CacheHub, CacheStats, MemoryCacheStore } from "@typeix/resty-caching";
import { Inject } from "@typeix/di";
import { ProductService } from "@app/modules/products/product.service";

/**
 * The cache made visible: counters, the store's own size, and the two ways to empty it.
 *
 * This controller is why the other one can be believed. `CacheHub.stats()` counts hits, misses,
 * writes, drops and swallowed errors, and `ProductService.counts()` counts how many times each method
 * actually reached the source of truth — the two together are the difference between "the cache is
 * configured" and "the cache is working".
 */
@Controller({ path: "/admin" })
export class CacheController {

  @Inject() private readonly hub: CacheHub;

  constructor(private readonly products: ProductService) {
  }

  @GET("health")
  @ApiOperation({
    summary: "Liveness, and which store each policy resolved to",
    description: "The three policies run on **two different stores** — `product` and `transient` on memory, " +
      "`listing` on Redis — so this is where you see which backend actually answered. `redis` reads " +
      "`unbound` until `bootstrap` finishes probing for a server."
  })
  @ApiResponse({
    status: 200,
    description: "the store of each policy",
    schema: {
      type: "object",
      properties: {
        status: { type: "string" },
        stores: {
          type: "object",
          properties: {
            product: { type: "string" },
            transient: { type: "string" },
            listing: { type: "string" }
          }
        }
      }
    }
  })
  async health(): Promise<{ status: string; stores: Record<string, string> }> {
    const stores: Record<string, string> = {};
    for (const policy of ["product", "transient", "listing"]) {
      stores[policy] = this.hub.policyOf(policy).target.kind;
    }
    return { status: "ok", stores };
  }

  @GET("stats")
  @ApiOperation({
    summary: "Hit, miss, write, drop and error counters",
    description: "Per process. `errors` counts operations the store failed and `failOpen` swallowed, so a " +
      "non-zero value with a healthy response is the cache degrading rather than failing."
  })
  @ApiResponse({
    status: 200,
    description: "the counters",
    schema: {
      type: "object",
      properties: {
        hits: { type: "number" }, misses: { type: "number" }, writes: { type: "number" },
        drops: { type: "number" }, errors: { type: "number" }
      }
    }
  })
  async stats(): Promise<CacheStats> {
    return this.hub.stats();
  }

  @GET("reads")
  @ApiOperation({
    summary: "How many times each method reached the source of truth",
    description: "The honest measure. A hub `hits` count proves an entry was found; this proves the " +
      "expensive part did not run. `PUT /admin/reset` clears both so a spec can assert on deltas."
  })
  @ApiResponse({ status: 200, description: "the per-method read counters" })
  async reads(): Promise<Record<string, number>> {
    return this.products.counts();
  }

  @GET("entries")
  @ApiOperation({
    summary: "How many live entries the default store holds",
    description: "The **count** only. `MemoryCacheStore` exposes `size()` and `clear()` for a test and " +
      "nothing else — there is no key enumeration, and a Redis store could not offer one without `SCAN`. " +
      "The count is enough to show an entry appearing and a drop removing it."
  })
  @ApiResponse({
    status: 200,
    description: "the store kind and its live entry count",
    schema: {
      type: "object",
      properties: { kind: { type: "string" }, size: { type: "integer", nullable: true } }
    }
  })
  async entries(): Promise<{ kind: string; size: number | null }> {
    const store = this.hub.storeOf("primary");
    if (!(store instanceof MemoryCacheStore)) {
      return { kind: store?.kind ?? "unknown", size: null };
    }
    return { kind: store.kind, size: store.size() };
  }

  @POST("reset")
  @ApiOperation({
    summary: "Forget the counters, so a caller can assert on deltas",
    description: "Counters only — it does **not** empty the cache. `POST /admin/flush` does that, and the " +
      "two are separate on purpose: resetting a measurement should not change the system being measured."
  })
  @ApiResponse({ status: 200, description: "reset" })
  async reset(): Promise<{ reset: boolean }> {
    this.products.resetCounts();
    return { reset: true };
  }

  @POST("flush")
  @ApiOperation({
    summary: "Drop every entry of the `product` policy",
    description: "The blunt instrument, reached deliberately rather than by a forgotten option. O(1): the " +
      "policy moves to the next generation and the old keys become unreachable instead of being enumerated."
  })
  @ApiResponse({ status: 200, description: "flushed" })
  async flush(): Promise<{ flushed: boolean }> {
    await this.hub.drop("product", { allEntries: true }, []);
    return { flushed: true };
  }
}
