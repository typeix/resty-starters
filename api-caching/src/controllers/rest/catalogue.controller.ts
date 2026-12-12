import { Body, Controller, GET, IResolvedRoute, PathParam, POST, PUT, ResolvedRoute, RouterError } from "@typeix/resty";
import { ApiOperation, ApiQuery, ApiResponse, ApiTags } from "@typeix/resty-swagger";
import { Product, ProductInput } from "~/modules/products/product";
import { ProductService } from "~/modules/products/product.service";

/**
 * The rows `POST /admin/import` writes.
 *
 * A second sku set so an import is visibly different from the seeded catalogue: after one, `SKU-9`
 * resolves and `SKU-1` does not, which is what makes the generation bump observable.
 */
function defaultCatalogue(): Array<Product> {
  return [
    Object.assign(new Product(), { sku: "SKU-9", name: "Descaler", stock: 30, price: 1200 }),
    Object.assign(new Product(), { sku: "SKU-8", name: "Milk jug", stock: 7, price: 2400 })
  ];
}

/**
 * The read and write paths, one per caching case.
 *
 * The shape is uniform: a route that reads goes through `@Cached`, a route that changes goes through
 * `@CacheWrite` or `@CacheDrop`, and `GET /admin/reads` reports how many times the source of truth was
 * actually touched. Without that last route every other route here would be indistinguishable from a
 * cache that does nothing.
 */
@ApiTags("catalogue")
@Controller({ path: "/" })
export class CatalogueController {

  constructor(private readonly products: ProductService) {
  }

  @GET("products/<sku:([A-Za-z0-9-]+)>")
  @ApiOperation({
    summary: "One product, read through the cache",
    description: "The second call is served from the cache and does **not** reach the store — compare " +
      "`GET /admin/reads`. A sku that does not exist is remembered for the policy's `negativeTtl`, so " +
      "a scan for missing skus cannot reach the store once per hit."
  })
  @ApiResponse({ status: 200, description: "the product", schema: { $ref: "#/components/schemas/Product" } })
  @ApiResponse({ status: 404, description: "no such sku; the miss is cached as a negative entry" })
  async find(@PathParam("sku") sku: string): Promise<Product> {
    const product = await this.products.find(sku);
    if (product === null) {
      /**
       * A `RouterError` carries the status to the wire. A bare `Error` would escape as a 500 — and the
       * 404 here is also what makes the negative cache entry visible: the miss is remembered, so a
       * scan for missing skus stops reaching the store after the first pass.
       */
      throw new RouterError(`Product ${sku} does not exist`, 404);
    }
    return product;
  }

  @GET("stock/<sku:([A-Za-z0-9-]+)>")
  @ApiOperation({
    summary: "A stock figure, on the policy without negative caching",
    description: "Same read as `products/:sku` under a different policy: short ttl, and a miss is " +
      "**retried** every time rather than remembered. That difference is the whole point of a named policy."
  })
  @ApiResponse({
    status: 200,
    description: "the stock figure",
    schema: {
      type: "object",
      properties: { sku: { type: "string" }, stock: { type: "number" } }
    }
  })
  async stock(@PathParam("sku") sku: string): Promise<{ sku: string; stock: number }> {
    return this.products.stockOf(sku);
  }

  @GET("products")
  @ApiOperation({
    summary: "One page of the catalogue, tagged as a whole",
    description: "Tagged `catalogue` rather than keyed on the arguments, because two callers asking for " +
      "the same page in different orders produce different arguments and the same page. `POST /admin/restock` " +
      "retires the tag and every page goes with it."
  })
  @ApiQuery({ name: "page", description: "one based", required: false })
  @ApiQuery({ name: "size", description: "how many per page", required: false })
  @ApiResponse({ status: 200, description: "the page", schema: { $ref: "#/components/schemas/CataloguePage" } })
  /**
   * The query string comes off `@ResolvedRoute`, because resty has no `@Query` decorator —
   * `@PathParam` binds a path *segment* only, and asking it for `page` fails at request time with
   * `No provider @typeix:param:page`.
   */
  async list(@ResolvedRoute() route: IResolvedRoute): Promise<unknown> {
    const params = route?.url?.searchParams;
    return this.products.page(Number(params?.get("page") ?? 1), Number(params?.get("size") ?? 10));
  }

  @PUT("products/<sku:([A-Za-z0-9-]+)>")
  @ApiOperation({
    summary: "Update a product, write-through",
    description: "Caches what the store produced, not what the caller sent — an update path may apply a " +
      "default or a server-side timestamp, and the cache should document the result, not the request."
  })
  @ApiResponse({ status: 200, description: "the stored product", schema: { $ref: "#/components/schemas/Product" } })
  async save(@PathParam("sku") sku: string, @Body({ type: ProductInput }) input: ProductInput): Promise<Product> {
    return this.products.save(sku, input);
  }

  @POST("products/<sku:([A-Za-z0-9-]+)>/remove")
  @ApiOperation({
    summary: "Delete a product, dropping the key it was stored under",
    description: "A delete receives no product, so it cannot name the tags of the entry it invalidates. " +
      "It recomputes the **same key** the read computed, from the same argument — which is why the read's " +
      "`key` function and this one have to agree."
  })
  @ApiResponse({ status: 200, description: "deleted" })
  async remove(@PathParam("sku") sku: string): Promise<void> {
    await this.products.remove(sku);
  }

  @POST("products/<sku:([A-Za-z0-9-]+)>/restock")
  @ApiOperation({
    summary: "Restock, dropping every entry tagged catalogue",
    description: "The service knows which sku changed but not which cached pages mentioned it, so it drops " +
      "the `catalogue` tag and all of them are retired together."
  })
  @ApiQuery({ name: "units", description: "how many to add", required: false })
  @ApiResponse({ status: 200, description: "the updated product", schema: { $ref: "#/components/schemas/Product" } })
  async restock(@PathParam("sku") sku: string, @ResolvedRoute() route: IResolvedRoute): Promise<Product> {
    return this.products.restock(sku, Number(route?.url?.searchParams?.get("units") ?? 1));
  }

  @POST("products/<sku:([A-Za-z0-9-]+)>/inspect")
  @ApiOperation({
    summary: "A conditional key: `?debug=true` bypasses the cache",
    description: "The key function returns `null` for a debug request, which skips the operation entirely — " +
      "the method runs, nothing is stored and nothing is evicted. That is how a conditional cache entry is expressed."
  })
  @ApiQuery({ name: "debug", description: "skip the cache for this call", required: false })
  @ApiResponse({
    status: 200,
    description: "what the call did",
    schema: {
      type: "object",
      properties: { sku: { type: "string" }, debug: { type: "boolean" } }
    }
  })
  async inspect(@PathParam("sku") sku: string, @ResolvedRoute() route: IResolvedRoute): Promise<unknown> {
    return this.products.inspect(sku, route?.url?.searchParams?.get("debug") === "true");
  }

  @POST("admin/import")
  @ApiOperation({
    summary: "Replace the catalogue, dropping the whole policy",
    description: "`allEntries: true` is the blunt instrument, and it belongs here rather than on a route " +
      "that changes one product: an import invalidates everything the old catalogue implied. It is O(1) — " +
      "the policy moves to the next generation instead of enumerating keys."
  })
  @ApiResponse({ status: 200, description: "how many rows were written" })
  async importAll(): Promise<{ imported: number }> {
    return { imported: await this.products.importAll(defaultCatalogue()) };
  }

  @POST("products/<sku:([A-Za-z0-9-]+)>/retire")
  @ApiOperation({
    summary: "Retire a product, evicting **before** the method runs",
    description: "The opposite default of `remove`. A delete that may fail half way should not leave a " +
      "readable entry behind, so the entry is gone either way; `retire` also refuses a product that still " +
      "has stock, and that refusal must not have thrown away a good entry."
  })
  @ApiResponse({ status: 200, description: "retired" })
  @ApiResponse({ status: 500, description: "the product still has stock" })
  async retire(@PathParam("sku") sku: string): Promise<void> {
    await this.products.retire(sku);
  }
}
