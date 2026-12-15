import { Module } from "@typeix/modules";
import { ProductService } from "@app/modules/products/product.service";

/**
 * The products module.
 *
 * Deliberately an **imported** module rather than the root: `@CachingConfiguration` publishes
 * `CacheHub` as a shared provider, and a hub registered only on the root module injector would be
 * invisible from here. That the service below resolves one at all is the assertion this layout makes.
 */
@Module({
  providers: [ProductService]
})
export class ProductsModule {
}
