import { createServer, Server } from "net";
import { MiniRedis } from "@app/modules/cache/mini-redis";
import { RedisCacheStore } from "@typeix/resty-caching";

/**
 * A Redis-shaped server for the suite: enough RESP for `MiniRedis` and `RedisCacheStore` to run
 * against something that is not a stub of itself.
 *
 * It speaks the wire protocol rather than mocking the client, so a mistake in the encoder or the
 * decoder shows up as a wrong answer instead of being hidden behind a fake that agrees with it.
 */
class FakeRedis {

  /** commands received, so a spec can assert on UNLINK rather than DEL */
  readonly commands: Array<string> = [];

  server: Server;

  port = 0;

  private readonly strings: Map<string, { value: string; expiresAt: number }> = new Map();

  private readonly sets: Map<string, Set<string>> = new Map();

  async listen(): Promise<void> {
    this.server = createServer(socket => {
      let buffer: Buffer<ArrayBufferLike> = Buffer.alloc(0);
      socket.on("data", (chunk: Buffer) => {
        buffer = Buffer.concat([buffer, chunk]);
        const parsed = this.parse(buffer);
        if (parsed === undefined) {
          return;
        }
        buffer = parsed.rest;
        this.reply(socket, parsed.args);
      });
    });
    await new Promise<void>(resolve => this.server.listen(0, "127.0.0.1", resolve));
    const address = this.server.address();
    this.port = typeof address === "object" ? address.port : 0;
  }

  close(): void {
    this.server?.close();
  }

  private reply(socket: any, args: Array<string>): void {
    const [command, ...rest] = args;
    this.commands.push(command);
    switch (command) {
      case "PING":
        socket.write("+PONG\r\n");
        return;
      case "GET": {
        const entry = this.strings.get(rest[0]);
        if (entry === undefined || entry.expiresAt <= Date.now()) {
          socket.write("$-1\r\n");
          return;
        }
        socket.write(`$${Buffer.byteLength(entry.value)}\r\n${entry.value}\r\n`);
        return;
      }
      case "SET":
        this.strings.set(rest[0], { value: rest[1], expiresAt: Date.now() + Number(rest[3]) });
        socket.write("+OK\r\n");
        return;
      case "UNLINK":
      case "DEL":
        socket.write(`:${rest.filter(key => this.strings.delete(key)).length}\r\n`);
        return;
      case "SADD": {
        const set = this.sets.get(rest[0]) ?? new Set<string>();
        let added = 0;
        for (const member of rest.slice(1)) {
          if (!set.has(member)) {
            set.add(member);
            added++;
          }
        }
        this.sets.set(rest[0], set);
        socket.write(`:${added}\r\n`);
        return;
      }
      case "SMEMBERS":
        const members = [...(this.sets.get(rest[0]) ?? [])];
        const body = members.map(member => `$${member.length}\r\n${member}\r\n`).join("");
        socket.write(`*${members.length}\r\n${body}`);
        return;
      case "SREM": {
        const set = this.sets.get(rest[0]);
        let removed = 0;
        for (const member of rest.slice(1)) {
          if (set?.delete(member)) {
            removed++;
          }
        }
        socket.write(`:${removed}\r\n`);
        return;
      }
      case "INCR": {
        const next = Number(this.strings.get(rest[0])?.value ?? 0) + 1;
        this.strings.set(rest[0], { value: String(next), expiresAt: Date.now() + 600000 });
        socket.write(`:${next}\r\n`);
        return;
      }
      default:
        socket.write(`-ERR unknown command '${command}'\r\n`);
    }
  }

  /**
   * Parse one complete inline-free RESP array of bulk strings.
   */
  private parse(buffer: Buffer): { args: Array<string>; rest: Buffer<ArrayBufferLike> } | undefined {
    if (buffer.subarray(0, 1).toString() !== "*") {
      return undefined;
    }
    const head = buffer.indexOf("\r\n");
    if (head === -1) {
      return undefined;
    }
    const count = Number(buffer.subarray(1, head).toString());
    const args: Array<string> = [];
    let cursor = head + 2;
    for (let index = 0; index < count; index++) {
      if (buffer.subarray(cursor, cursor + 1).toString() !== "$") {
        return undefined;
      }
      const lengthEnd = buffer.indexOf("\r\n", cursor);
      if (lengthEnd === -1) {
        return undefined;
      }
      const length = Number(buffer.subarray(cursor + 1, lengthEnd).toString());
      const start = lengthEnd + 2;
      if (buffer.length < start + length + 2) {
        return undefined;
      }
      args.push(buffer.subarray(start, start + length).toString());
      cursor = start + length + 2;
    }
    return { args, rest: buffer.subarray(cursor) };
  }

}

describe("MiniRedis", () => {

  let fake: FakeRedis;
  let client: MiniRedis;

  beforeEach(async () => {
    fake = new FakeRedis();
    await fake.listen();
    client = new MiniRedis(`redis://127.0.0.1:${fake.port}`);
  });

  afterEach(() => {
    client.close();
    fake.close();
  });

  it("should round trip a value through the store", async () => {
    const store = new RedisCacheStore(client);
    await store.set("k", Buffer.from("hello"), 60000);
    expect((await store.get("k"))?.toString()).toBe("hello");
  });

  it("should answer undefined for a key that is absent", async () => {
    const store = new RedisCacheStore(client);
    expect(await store.get("missing")).toBeUndefined();
  });

  it("should remove with UNLINK, not DEL", async () => {
    const store = new RedisCacheStore(client);
    await store.set("k", Buffer.from("v"), 60000);
    expect(await store.del(["k"])).toBe(1);
    expect(fake.commands).toContain("UNLINK");
    expect(fake.commands).not.toContain("DEL");
  });

  it("should track tags in both directions", async () => {
    const store = new RedisCacheStore(client);
    await store.set("k", Buffer.from("v"), 60000);
    await store.addTag("k", ["catalogue"], { policy: "product", version: 0 });
    expect(await store.keysOfTag("catalogue", { policy: "product", version: 0 })).toContain("k");
    expect(await store.tagsOfKey("k")).toContain("product:v0:catalogue");
  });

  it("should count a generation with INCR", async () => {
    const store = new RedisCacheStore(client);
    expect(await store.version("product")).toBe(0);
    expect(await store.bumpVersion("product")).toBe(1);
    expect(await store.version("product")).toBe(1);
  });

  it("should not write a command for an empty collection", async () => {
    /**
     * The guards exist so an empty tag list never reaches the server: `SADD key` with no members is a
     * protocol error, and `UNLINK` with none is a round trip for nothing.
     */
    expect(await client.sadd("k", [])).toBe(0);
    expect(await client.srem("k", [])).toBe(0);
    expect(await client.unlink([])).toBe(0);
    expect(await client.smembers("nothing")).toEqual([]);
    expect(fake.commands.filter(command => ["SADD", "SREM", "UNLINK"].includes(command))).toEqual([]);
  });

  it("should reject when no server is listening", async () => {
    /**
     * Port 1 is reserved and never listening. A refused connection has to surface as a **rejection**,
     * because the hub's `failOpen` turns it into a miss — a thrown synchronous error would escape the
     * guard entirely and fail the request.
     */
    const absent = new MiniRedis("redis://127.0.0.1:1");
    await expect(absent.get("k")).rejects.toThrow();
    absent.close();
  });

  it("should decode an error reply as a rejection", async () => {
    /** an unknown command answers `-ERR`, which the decoder turns into an Error */
    await expect(client.command("NOSUCHCOMMAND")).rejects.toThrow(/unknown command/i);
  });
});
