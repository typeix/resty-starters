import { CacheStore } from "@typeix/resty-caching";

/**
 * The generation a tag set belongs to.
 *
 * Declared here rather than imported: `@typeix/resty-caching` exports `CacheStore` but not
 * `TagScope`, and a custom store has to match the signature the package calls it with.
 */
interface TagScope {
  policy: string;
  version: number;
}

/**
 * A store that forwards to whichever backend is discovered, and answers as a miss until then.
 *
 * **It exists because of a timing constraint, not because a proxy is nice.** `@CachingConfiguration`
 * is a class decorator, so its declaration is frozen when the module is *imported* — long before
 * `bootstrap` can await a Redis probe. `CacheHub.fromConfig` then resolves every declared store
 * eagerly inside a `before-graph` contributor. A store that is not ready yet therefore has to be a
 * real object at decoration time.
 *
 * The hub builds it lazily, in a `useFactory`, and only calls into it when something injects
 * `CacheHub` — which is at the first cached call, by which time the probe has finished. Until then
 * every method reports "absent", so the application serves from the source of truth exactly as it
 * would with `failOpen` on: a cache that is not there yet degrades latency, never correctness.
 *
 * **Why not just declare `{type: "redis"}` and let the package open it?** It refuses to. That is
 * deliberate — a framework that opened a connection would choose the client library, the retry policy
 * and the TLS settings for every application — and `CacheHub.createStore` says so in the error.
 */
export class LateBoundStore implements CacheStore {

  /**
   * `redis` while the probe is running, so `/admin/health` can report what is happening rather than
   * lying about a backend that does not exist yet.
   */
  readonly kind = "redis";

  private target: CacheStore | undefined;

  /**
   * The store in use, `undefined` before the handover.
   */
  get bound(): CacheStore | undefined {
    return this.target;
  }

  /**
   * Hand the discovered store over. Idempotent, because a restart of the probe must not undo a
   * handover that already happened.
   */
  bind(store: CacheStore): void {
    this.target = store;
  }

  async get(key: string): Promise<Buffer | undefined> {
    return this.target === undefined ? undefined : await this.target.get(key);
  }

  async set(key: string, payload: Buffer, ttlMs: number): Promise<void> {
    if (this.target === undefined) {
      return;
    }
    await this.target.set(key, payload, ttlMs);
  }

  async del(keys: Array<string>): Promise<number> {
    return this.target === undefined ? 0 : await this.target.del(keys);
  }

  async addTag(key: string, tags: Array<string>, generation?: TagScope): Promise<void> {
    await this.target?.addTag(key, tags, generation);
  }

  async tagsOfKey(key: string): Promise<Array<string>> {
    return this.target === undefined ? [] : await this.target.tagsOfKey(key);
  }

  async keysOfTag(tag: string, generation?: TagScope): Promise<Array<string>> {
    return this.target === undefined ? [] : await this.target.keysOfTag(tag, generation);
  }

  async forgetTag(tag: string, generation?: TagScope): Promise<void> {
    await this.target?.forgetTag(tag, generation);
  }

  async untag(key: string): Promise<void> {
    await this.target?.untag(key);
  }

  async version(name: string): Promise<number> {
    return this.target === undefined ? 0 : await this.target.version(name);
  }

  async bumpVersion(name: string): Promise<number> {
    return this.target === undefined ? 0 : await this.target.bumpVersion(name);
  }
}
