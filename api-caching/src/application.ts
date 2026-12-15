import { CachingConfiguration } from "@typeix/resty-caching";
import { RootModule } from "@typeix/resty";
import { ProductsModule } from "@app/modules/products/products.module";
import { CatalogueController } from "@app/controllers/rest/catalogue.controller";
import { CacheController } from "@app/controllers/rest/cache.controller";
import { LateBoundStore } from "@app/modules/cache/late-bound-store";
import { ProductService } from "@app/modules/products/product.service";

/**
 * The Redis store, shared by the declaration below and by `bootstrap`, which binds the real one once
 * the probe finishes.
 *
 * A module level constant rather than a field, because the decorator is evaluated when this module is
 * imported and both readers need the same object.
 */
export const redisStore = new LateBoundStore();

/**
 * The whole declaration of the cache, on the root module.
 *
 * **Three policies, because a policy is a named bundle and the cases need different bundles.**
 * `product` is the long-lived read path with negative caching on; `transient` is the same read with
 * negative caching off, which is what a stock figure wants; `listing` is short with jitter, which is
 * what a page wants when a warm-up writes many of them at once.
 *
 * **Two stores, and a policy names one.** `listing` runs on Redis while `product` and `transient` stay
 * on memory, which is how the difference between the two backends becomes observable at runtime: the
 * same `@Cached` decorator, the same hub, and `GET /admin/health` reports which store answered.
 *
 * **`namespace` is a function, and that is the deploy trick.** It is read once per boot, so
 * `APP_NAMESPACE` in the namespace makes every key from the previous release unreachable without a
 * single delete — a whole-cache invalidation that costs one restart.
 *
 * **`failOpen` defaults to true and is left alone on purpose.** A store that is down answers the
 * fallback and counts an error, so a cache outage costs latency and never availability. Setting it
 * `false` would turn Redis into a new single point of failure for a read path.
 */
@CachingConfiguration({
  stores: {
    primary: { type: "memory" },
    /**
     * A ready made store rather than `{type: "redis"}`.
     *
     * The package refuses the latter without a client and says why: it opens no connections of its
     * own, so the application supplies one. `LateBoundStore` is that store — it forwards to Redis once
     * `bootstrap` has probed for it, and answers "absent" until then.
     */
    redis: { store: redisStore }
  },
  defaultStore: "primary",
  policies: {
    product: { store: "primary", ttl: 60, negativeTtl: 5 },
    transient: { store: "primary", ttl: 10 },
    listing: { store: "redis", ttl: 15, jitter: 0.2 }
  },
  namespace: () => process.env.APP_NAMESPACE ?? "app",
  compressOver: 4096,
  maxKeyLength: 512
})
@RootModule({
  /**
   * `ProductService` is shared rather than declared on `ProductsModule` alone.
   *
   * Both controllers are on the **root** module and constructor-inject it, and a module's own
   * `providers` are not visible to the root injector — the same reason `grpc-resty` shares
   * `GreetingService` across its REST and gRPC controllers. `ProductsModule` still declares it, so the
   * module is self contained; `shared_providers` is what makes one instance serve both.
   */
  shared_providers: [ProductService],
  controllers: [CatalogueController, CacheController],
  imports: [ProductsModule]
})
export class Application {
}
