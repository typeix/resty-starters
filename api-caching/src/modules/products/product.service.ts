import { Injectable } from "@typeix/di";
import { Cached, CacheDrop, CacheWrite } from "@typeix/resty-caching";
import { CataloguePage, Product } from "@app/modules/products/product";

/**
 * The catalogue, and the caching decisions attached to each path.
 *
 * Every method counts its own calls to the source of truth in `reads`, which is the only honest way
 * to show a cache working: `hits` on the hub proves an entry was found, but only the counter proves
 * the expensive part did not run. The counters are per process and are reset by `POST /admin/reset`,
 * which a spec uses between cases.
 *
 * **The key functions matter more than the decorators.** A `remove(sku)` cannot repeat the tags of the
 * entry it invalidates, because it never received the product — so the drop recomputes the *same key*
 * the read computed, from the same argument. Where the arguments cannot enumerate the affected set,
 * a tag is used instead, and `@CacheDrop({tags})` retires the whole set.
 */
@Injectable()
export class ProductService {

  /** how many times each method actually reached the store, per sku or per argument */
  private readonly reads: Map<string, number> = new Map();

  private readonly table: Map<string, Product> = this.seed();

  /**
   * Read-through: the canonical case.
   *
   * `key` is explicit because the default encodes the arguments in order, which is enough here but
   * would be wrong the moment a second method shared the policy. `tags` groups the entry under the
   * sku so a later drop can retire it without knowing the key.
   */
  @Cached("product", { key: ([sku]) => sku, tags: ([sku]) => [`sku:${sku}`, "catalogue"] })
  async find(sku: string): Promise<Product> {
    this.count(`find:${sku}`);
    const row = this.table.get(sku);
    if (row === undefined) {
      /**
       * `null` is cacheable and `undefined` is not. Returning `null` stores a negative entry for
       * `negativeTtl` seconds, so a scan for missing skus cannot reach the store once per hit;
       * returning `undefined` would store nothing and the executor would run the method again.
       */
      return null;
    }
    return {...row, reads: this.reads.get(`find:${sku}`) ?? 0};
  }

  /**
   * A policy with no negative caching, so a miss is retried every time.
   *
   * Same shape as `find` but a different policy, which is what shows a policy is a *named bundle* of
   * store, ttl, jitter and negativeTtl rather than a global setting.
   */
  @Cached("transient", { key: ([sku]) => sku })
  async stockOf(sku: string): Promise<{ sku: string; stock: number }> {
    this.count(`stock:${sku}`);
    const row = this.table.get(sku);
    return { sku, stock: row?.stock ?? 0 };
  }

  /**
   * A short ttl with jitter, which is the pairing that exists to stop a stampede.
   *
   * Every entry written by a warm-up would otherwise expire in the same millisecond and hit the store
   * together. `jitter: 0.2` spreads each expiry by ±20%.
   */
  @Cached("listing", { key: ([page, size]) => `${page}:${size}`, tags: () => ["catalogue"] })
  async page(page: number, size: number): Promise<CataloguePage> {
    this.count("page");
    const items = [...this.table.values()].slice((page - 1) * size, page * size);
    return Object.assign(new CataloguePage(), { page, size, items });
  }

  /**
   * Write-through: the value cached is what the store produced.
   *
   * Not what the caller sent — an update path may apply defaults, a trigger or a server-side
   * timestamp, and caching the request would document the wrong thing.
   */
  @CacheWrite("product", { key: ([sku]) => sku, tags: ([sku]) => [`sku:${sku}`, "catalogue"] })
  async save(sku: string, input: Partial<Product>): Promise<Product> {
    this.count(`save:${sku}`);
    const current = this.table.get(sku);
    if (current === undefined) {
      throw new Error(`Product ${sku} does not exist`);
    }
    const next = {...current, ...input, sku} as Product;
    this.table.set(sku, next);
    return {...next, reads: this.reads.get(`find:${sku}`) ?? 0};
  }

  /**
   * The precise invalidation: the key is recomputed, not guessed.
   *
   * A `remove(sku)` has no product to read tags from, so it cannot name the tag it invalidates. It
   * *can* build the same key the read built, from the same argument, which is what `key` does here.
   */
  @CacheDrop("product", { key: ([sku]) => sku })
  async remove(sku: string): Promise<void> {
    this.count(`remove:${sku}`);
    this.table.delete(sku);
  }

  /**
   * Tag invalidation: retire every entry of a set the arguments cannot enumerate.
   *
   * `restock` knows which sku it changed but not which cached *pages* mentioned it, so it drops the
   * `catalogue` tag and every page and product entry carrying it goes with it.
   */
  @CacheDrop("product", { tags: () => ["catalogue"] })
  async restock(sku: string, units: number): Promise<Product> {
    this.count(`restock:${sku}`);
    const row = this.table.get(sku);
    if (row === undefined) {
      throw new Error(`Product ${sku} does not exist`);
    }
    row.stock += units;
    return {...row};
  }

  /**
   * The blunt instrument, and the reason it is explicit.
   *
   * `allEntries` is O(1) — the policy moves to the next generation and the old keys become
   * unreachable — but it throws away every entry of the policy, so it belongs on an import or a
   * deploy, not on a forgotten option.
   */
  @CacheDrop("product", { allEntries: true })
  async importAll(rows: Array<Product>): Promise<number> {
    this.count("importAll");
    for (const row of rows) {
      this.table.set(row.sku, {...row});
    }
    return rows.length;
  }

  /**
   * Evict *before* the method runs, for a path that must not leave a readable entry behind.
   *
   * The default is after, so a rejected operation keeps a good entry. `before: true` suits a delete
   * that may fail half way: the entry is already gone either way.
   */
  @CacheDrop("product", { key: ([sku]) => sku, before: true })
  async retire(sku: string): Promise<void> {
    this.count(`retire:${sku}`);
    const row = this.table.get(sku);
    /**
     * A product that still has stock cannot be retired, so the refusal is `stock > 0` — the opposite
     * of the obvious reading, and worth stating because `?.stock === 0` reads as the check and is not.
     * An unknown sku has nothing to retire and is accepted, which is what makes this idempotent.
     */
    if (row !== undefined && row.stock > 0) {
      throw new Error(`Product ${sku} still has ${row.stock} in stock and cannot be retired`);
    }
    this.table.delete(sku);
  }

  /**
   * A conditional key: returning `null` skips the cache entirely.
   *
   * An anonymous or a debug request should not populate a shared entry, so the key function returns
   * `null` for it and the method runs every time. Nothing is stored and nothing is evicted.
   */
  @Cached("product", { key: ([sku, debug]) => (debug === true ? null : sku) })
  async inspect(sku: string, debug?: boolean): Promise<{ sku: string; debug: boolean }> {
    this.count(`inspect:${sku}:${debug === true}`);
    return { sku, debug: debug === true };
  }

  /**
   * A method that returns `undefined`.
   *
   * `undefined` is not cacheable — the executor treats it as "not computed" — so the value is
   * returned and nothing is stored. It is here because the alternative reads as a broken cache.
   */
  @Cached("product", { key: ([sku]) => sku })
  async touch(sku: string): Promise<void> {
    this.count(`touch:${sku}`);
  }

  /** the read counters, for `GET /admin/reads` */
  counts(): Record<string, number> {
    return Object.fromEntries([...this.reads.entries()].sort());
  }

  /** forget the counters, so a spec can assert on deltas */
  resetCounts(): void {
    this.reads.clear();
  }
  /**
   * Build the seeded rows.
   *
   * A method rather than a field initialiser because `Object.assign` on a `Product` needs the class to
   * be defined, and a field initialiser runs before the decorators of the class below it are applied.
   */
  private seed(): Map<string, Product> {
    const rows = new Map<string, Product>();
    for (const row of [
      { sku: "SKU-1", name: "Espresso machine", stock: 12, price: 42900 },
      { sku: "SKU-2", name: "Grinder", stock: 4, price: 18900 },
      { sku: "SKU-3", name: "Tamper", stock: 0, price: 3500 }
    ]) {
      rows.set(row.sku, Object.assign(new Product(), row));
    }
    return rows;
  }

  /** how many times a method reached the store */
  private count(name: string): void {
    this.reads.set(name, (this.reads.get(name) ?? 0) + 1);
  }

}
