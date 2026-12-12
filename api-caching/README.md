# A cache you can prove is working

A starter for `@typeix/resty-caching`, where every caching decision is attached to a **method** rather
than to a route — and where `/admin/reads` counts how many times each method actually reached the
source of truth, because a hit counter alone cannot tell you the expensive part did not run.

Three policies over **two stores**: `product` and `transient` on memory, `listing` on Redis. The same
`@Cached` decorator serves all three, and `GET /admin/health` reports which backend answered.

Requires Node.js `^26.0.0`. **No Redis and no database needed** to boot or to test.

## What it shows

| File | Demonstrates |
|---|---|
| `src/modules/products/product.service.ts` | every decorator: `@Cached`, `@CacheWrite`, `@CacheDrop`, tags, `allEntries`, `before`, a conditional key |
| `src/application.ts` | `@CachingConfiguration` — three policies, two stores, a namespace function |
| `src/controllers/rest/catalogue.controller.ts` | the routes, one per case, annotated for Swagger |
| `src/controllers/rest/cache.controller.ts` | the counters, the store size, the flush |
| `src/modules/cache/mini-redis.ts` | a `RedisClientLike` over a socket, because the package opens no connection |
| `src/modules/cache/late-bound-store.ts` | why the Redis store has to be a placeholder at decoration time |

## Running it

```bash
npm install
npm start
```

Listens on `8080` (`PORT` overrides). Swagger is at <http://localhost:8080/docs>.

Redis is optional:

```bash
docker compose up -d --wait redis     # from the workspace root, then restart the app
```

Without it the application logs `no Redis at redis://127.0.0.1:6379 — starting without it` and every
route still works.

## Testing it

Start the server first:

```bash
npm install && npm start     # listens on 8080, Swagger at /docs
```

### Every route

Twelve declared by the two controllers — six catalogue routes and six cache routes — plus the `/docs`
UI that `bootstrap.ts` mounts. `GET /docs/openapi.json` lists twelve paths, because `/docs` is the
document's own endpoint and not one of its entries. All run with **no Redis**.

| Route | Case |
|---|---|
| `GET /products/<sku>` | read-through, plus negative caching |
| `GET /stock/<sku>` | a policy with negative caching **off** |
| `GET /products?page=&size=` | a page, tagged as a whole |
| `PUT /products/<sku>` | write-through |
| `POST /products/<sku>/remove` | drop by the key the read used |
| `POST /products/<sku>/restock?units=` | drop a **tag** |
| `POST /products/<sku>/inspect?debug=` | a conditional key that bypasses the cache |
| `GET /admin/health` | which store each policy resolved to |
| `GET /admin/stats` | hits, misses, writes, drops, errors |
| `GET /admin/reads` | how many times the source was reached |
| `GET /admin/entries` | live entries in the default store |
| `POST /admin/reset` | forget the counters |
| `POST /admin/flush` | drop the whole `product` policy |

Plus `GET /docs`, the Swagger UI.

### The one that matters: the cache is actually being used

```bash
curl -s -X POST localhost:8080/admin/reset > /dev/null

curl -s localhost:8080/products/SKU-1     # miss
curl -s localhost:8080/admin/reads
# {"find:SKU-1":1}

curl -s localhost:8080/products/SKU-1     # hit — served from the cache
curl -s localhost:8080/admin/reads
# {"find:SKU-1":1}                        <- still 1: the source was reached once
```

`reads` is the assertion. `GET /admin/stats` reports `hits`, and a hit proves an entry was found — but
only the counter proves `ProductService.find` did not run again.

### Negative caching

A sku that does not exist is remembered, so a scan for missing ids cannot reach the store once per hit.

```bash
curl -s -o /dev/null -w "%{http_code}\n" localhost:8080/products/NOPE   # 404
curl -s -o /dev/null -w "%{http_code}\n" localhost:8080/products/NOPE   # 404
curl -s localhost:8080/admin/reads
# {"find:NOPE":1}                                                       <- read once, two 404s
```

`product` declares `negativeTtl: 5`, so the `null` is stored for five seconds. The `transient` policy
declares none, which is why `GET /stock/<sku>` retries a miss every time.

### A conditional key

Returning `null` from a key function **skips the operation** — the method runs, nothing is stored,
nothing is evicted.

```bash
curl -s -X POST localhost:8080/products/SKU-1/inspect
# {"sku":"SKU-1","debug":false}

curl -s -X POST "localhost:8080/products/SKU-1/inspect?debug=true"
curl -s -X POST "localhost:8080/products/SKU-1/inspect?debug=true"
curl -s localhost:8080/admin/reads
# {"inspect:SKU-1:true":2}      <- both debug calls reached the source
```

Note what is *absent*: no `inspect:SKU-1:false`. The plain call shares the key `find` wrote, so it is
served from the same entry — which is exactly why the read's key function and the drop's have to agree.

### Tag invalidation

`restock` knows which sku changed but not which cached **pages** mentioned it, so it drops the `catalogue`
tag and every entry carrying it goes with it.

```bash
curl -s "localhost:8080/products?page=1&size=10" > /dev/null
curl -s -X POST "localhost:8080/products/SKU-2/restock?units=5" > /dev/null
curl -s localhost:8080/admin/stats
# {"hits":3,"misses":3,"writes":3,"drops":1,"errors":0}
```

### The blunt instrument, and what it does not do

```bash
curl -s -X POST localhost:8080/admin/flush
curl -s localhost:8080/admin/entries
# {"kind":"memory","size":1}          <- NOT zero, and that is correct
```

`allEntries` is **O(1)**: the policy moves to the next generation and the old keys become unreachable
instead of being enumerated and deleted. They are still in the store until their ttl expires, so
`size()` — which counts live *entries* — still reports one. What proves the flush worked is the next
read:

```bash
curl -s -X POST localhost:8080/admin/reset > /dev/null
curl -s localhost:8080/products/SKU-3 > /dev/null     # reads: 1
curl -s -X POST localhost:8080/admin/flush > /dev/null
curl -s localhost:8080/products/SKU-3 > /dev/null
curl -s localhost:8080/admin/reads
# {"find:SKU-3":2}                   <- had to go back to the source
```

## Redis

`listing` names the `redis` store. The package **refuses** a store declared `{type: "redis"}` without a
client and says why — it opens no connections of its own, so the application supplies one:

```
Cache store "redis" is declared as redis without a client -
this package does not open connections, pass {store: new RedisCacheStore(client)}
```

So `src/modules/cache/mini-redis.ts` implements `RedisClientLike` — nine methods, over a socket, in
about 200 lines, with no new dependency. `ioredis` or `redis` v5 would satisfy the same interface with
no adapter, and that is what a real deployment would use.

**The awkward part is timing, and it is worth understanding.** `@CachingConfiguration` is a class
decorator, so its declaration is frozen when the module is *imported* — before `bootstrap` can await a
probe for a server. `CacheHub.fromConfig` then resolves every declared store eagerly. A store that is
not ready yet therefore has to be a real object at decoration time, which is what
`late-bound-store.ts` is: it reports "absent" until `bootstrap` binds the real one. The hub is built
lazily in a `useFactory`, so the first cached call already reaches Redis.

```bash
docker compose up -d --wait redis && npm start
curl -s localhost:8080/admin/health
# {"status":"ok","stores":{"product":"memory","transient":"memory","listing":"redis"}}
```

`listing` reports `redis` whether or not a server is reachable, because the store reports the backend it
is *declared* for — which is what makes the declaration visible rather than the connection.

## Notes worth knowing

**`@Cached` needs a `Promise`-returning method.** A synchronous method is refused at *decoration* time,
because the DI executor never awaits a sync chain and the interceptor would return a `Promise` where
the declaration says otherwise. Two caching decorators on one method are refused for the same reason:
every interceptor runs before the handler, so the first to call `transform()` would decide the result
with no way to see it in a test.

**`@CacheDrop` demands `key`, `tags` or `allEntries`.** There is no implicit flush — "no key and no
tags" used to mean "wipe the policy", which turned a forgotten option into a cache wipe.

**A `key` function that returns `null` skips the call**, and one that returns an array addresses several
entries. `undefined` would become the literal string `"undefined"`, so every call with a missing id
would share one entry.

**`undefined` is not cacheable.** The executor treats it as "not computed" and would run the method
again, so `touch()` stores nothing and returns the value.

**A policy name that is not declared fails loudly** rather than falling back to defaults, because a typo
would otherwise cache something with the wrong ttl and read as "the cache is ignoring my setting".

**The namespace is read once per boot**, so `APP_NAMESPACE` in it invalidates the whole cache on a deploy
without a single delete.

**`failOpen` is on by default and left alone.** A store that is down answers the fallback and counts an
error, so an outage costs latency and never availability. Setting it `false` would make Redis a new
single point of failure for a read path.

## Tests

```bash
npm test          # 12 specs, 2 suites, no network, no Redis
```

`mini-redis-spec.ts` runs `MiniRedis` and `RedisCacheStore` against a **real RESP server** built in the
suite, rather than a mock of the client — so a mistake in the encoder or the decoder shows up as a wrong
answer instead of being hidden behind a fake that agrees with it. It asserts `UNLINK` rather than `DEL`,
tag sets in both directions, and the generation `INCR`.

`caching-spec.ts` boots the application once and asserts the behaviour over HTTP, because
`pipeServer` stores the module injector on the root class and a second boot throws.

## Not covered here

`@typeix/resty-aws-lambda`, the other new package in 9.7.0; a Redis Cluster, though the store already
writes hash-tagged keys so a cluster needs no code change; and single-flight contention, which the hub
handles with a `lockTimeout` but which needs concurrent callers to observe.