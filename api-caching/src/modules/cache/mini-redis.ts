import { RedisClientLike } from "@typeix/resty-caching";
import { createConnection, Socket } from "net";

/**
 * The smallest Redis client that satisfies `RedisClientLike`.
 *
 * **The package deliberately owns no Redis dependency.** `CacheHub.createStore` refuses a store
 * declared `{type: "redis"}` without a ready client and says so, because a framework that opened a
 * connection of its own would decide the client library, the retry policy and the TLS settings for
 * every application. So the client lives here.
 *
 * `RedisClientLike` is a nine-method *subset* — `get`, `set`, `unlink?`, `del?`, `sadd`, `smembers`,
 * `srem`, `incr` — which is why `ioredis` or `redis` v5 both satisfy it with no adapter class. Only
 * the subset is implemented here, over a socket, so the starter needs no new dependency and boots
 * with nothing installed.
 *
 * **Commands are pipelined per call and answered in order.** Redis is single threaded and answers in
 * request order, so one connection can serve concurrent calls without a pool as long as each command
 * is written and read as a unit. A production client multiplexes and reconnects; this one does not,
 * which is the honest trade for a starter.
 */
export class MiniRedis implements RedisClientLike {

  private socket: Socket | undefined;

  private readonly pending: Array<{ resolve: (value: any) => void; reject: (error: Error) => void }> = [];

  private writing = false;

  constructor(private readonly url: string) {
  }

  /**
   * Write one command and await its reply.
   */
  async command(...args: Array<string>): Promise<any> {
    const socket = await this.connect();
    return new Promise((resolve, reject) => {
      this.pending.push({ resolve, reject });
      socket.write(`*${args.length}\r\n${args.map(argument => `$${Buffer.byteLength(argument)}\r\n${argument}\r\n`).join("")}`);
    });
  }

  async get(key: string): Promise<string | null> {
    return await this.command("GET", key);
  }

  async set(key: string, value: string, mode: "PX", ttlMs: number): Promise<any> {
    return await this.command("SET", key, value, mode, String(ttlMs));
  }

  /**
   * `UNLINK` rather than `DEL`: freeing a large value runs on a background thread instead of blocking
   * the server that is serving every other request.
   */
  async unlink(keys: Array<string>): Promise<number> {
    if (keys.length === 0) {
      return 0;
    }
    return await this.command("UNLINK", ...keys);
  }

  async sadd(key: string, members: Array<string>): Promise<number> {
    if (members.length === 0) {
      return 0;
    }
    return await this.command("SADD", key, ...members);
  }

  async smembers(key: string): Promise<Array<string>> {
    return (await this.command("SMEMBERS", key)) ?? [];
  }

  async srem(key: string, members: Array<string>): Promise<number> {
    if (members.length === 0) {
      return 0;
    }
    return await this.command("SREM", key, ...members);
  }

  async incr(key: string): Promise<number> {
    return await this.command("INCR", key);
  }

  /**
   * Close the socket, so a spec and the process can exit without a handle left open.
   */
  close(): void {
    this.socket?.end();
    this.socket = undefined;
  }

  /**
   * Connect lazily, so an application that never caches still boots without a server.
   */
  private connect(): Promise<Socket> {
    if (this.socket !== undefined && !this.socket.destroyed) {
      return Promise.resolve(this.socket);
    }
    const match = /redis:\/\/([^:/]+):(\d+)/.exec(this.url);
    const host = match?.[1] ?? "127.0.0.1";
    const port = Number(match?.[2] ?? 6379);
    return new Promise((resolve, reject) => {
      const socket = createConnection({ host, port });
      socket.setNoDelay(true);
      socket.once("connect", () => {
        this.socket = socket;
        this.read(socket);
        resolve(socket);
      });
      /**
       * A refused connection is a *cache* failure, not an application failure: the hub's `failOpen`
       * turns it into a miss and counts an error. Rejecting here rather than throwing keeps that path
       * working, which is the whole point of `failOpen`.
       */
      socket.once("error", (error: Error) => {
        socket.destroy();
        reject(error);
      });
    });
  }

  /**
   * Decode one RESP reply.
   *
   * Only the five types a cache needs: simple string, error, integer, bulk string and array. The
   * rest (`+`/`-` aside) would mean this starter was reimplementing a client badly.
   */
  private decode(buffer: Buffer, offset: number): { value: any; offset: number } {
    const end = buffer.indexOf("\r\n", offset, "utf8");
    if (end === -1) {
      throw new Error("MiniRedis: incomplete reply");
    }
    const line = buffer.subarray(offset, end).toString("utf8");
    const next = end + 2;
    switch (line[0]) {
      case "+":
        return { value: line.slice(1), offset: next };
      case "-":
        return { value: new Error(line.slice(1)), offset: next };
      case ":":
        return { value: Number(line.slice(1)), offset: next };
      case "$": {
        const length = Number(line.slice(1));
        if (length === -1) {
          return { value: null, offset: next };
        }
        return { value: buffer.subarray(next, next + length).toString("utf8"), offset: next + length + 2 };
      }
      case "*": {
        const count = Number(line.slice(1));
        if (count === -1) {
          return { value: null, offset: next };
        }
        const items: Array<any> = [];
        let cursor = next;
        for (let index = 0; index < count; index++) {
          const decoded = this.decode(buffer, cursor);
          items.push(decoded.value);
          cursor = decoded.offset;
        }
        return { value: items, offset: cursor };
      }
      default:
        throw new Error(`MiniRedis: unexpected reply type "${line[0]}"`);
    }
  }

  /**
   * Accumulate bytes until a whole reply arrives, then hand it to the waiter.
   */
  private read(socket: Socket): void {
    let buffer = Buffer.alloc(0);
    socket.on("data", (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (this.pending.length > 0) {
        let decoded;
        try {
          decoded = this.decode(buffer, 0);
        } catch {
          return;
        }
        buffer = buffer.subarray(decoded.offset);
        const waiter = this.pending.shift();
        if (waiter === undefined) {
          return;
        }
        if (decoded.value instanceof Error) {
          waiter.reject(decoded.value);
        } else {
          waiter.resolve(decoded.value);
        }
      }
    });
    socket.on("close", () => {
      this.socket = undefined;
      for (const waiter of this.pending.splice(0)) {
        waiter.reject(new Error("MiniRedis: connection closed"));
      }
    });
    socket.on("error", () => {
      this.socket = undefined;
    });
  }

}
