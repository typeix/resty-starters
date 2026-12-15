import { CacheStore, RedisCacheStore } from "@typeix/resty-caching";
import { MiniRedis } from "@app/modules/cache/mini-redis";

/**
 * The Redis client and the store built on it, or `undefined` when no server answered.
 *
 * **A cache starter that will not boot without a container is a worse starter.** `REDIS_URL` names the
 * server; when nothing is listening the application comes up on the memory store alone and every route
 * still works, which is the same degradation `failOpen` gives at request time.
 *
 * The probe is one `PING` with a short budget rather than a TCP connect, because a port can be open
 * and the server still refusing commands. The client is kept either way — `MiniRedis` reconnects
 * lazily on the next command — so a server that starts later is picked up without a restart.
 */
export async function redisClient(url: string, timeoutMs = 1500): Promise<{ client: MiniRedis; store: CacheStore } | undefined> {
  const client = new MiniRedis(url);
  const probe = client.command("PING").then(() => true).catch(() => false);
  const timedOut = new Promise(resolve => setTimeout(() => resolve(false), timeoutMs));
  const alive = await Promise.race([probe, timedOut]);
  if (alive !== true) {
    client.close();
    return undefined;
  }
  return { client, store: new RedisCacheStore(client) };
}
