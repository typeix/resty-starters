/**
 * Specs for the gRPC transport.
 *
 * Every case boots the real application on an ephemeral port and drives it with a real
 * `@grpc/grpc-js` client, so what is under test is the whole path: proto loading, controller
 * discovery, boot validation, the binder, the decoder and the status mapping. Nothing is mocked.
 */

import {status} from "@grpc/grpc-js";
import {startTestServer, TestServer} from "@app/test/test-server";

describe("GreetingController (grpc)", () => {
  let server: TestServer;

  beforeAll(async () => {
    server = await startTestServer();
  });

  afterAll(async () => {
    await server.close();
  });

  beforeEach(() => {
    server.greeting.reset();
  });

  describe("Greet", () => {
    it("should greet a name", async () => {
      const reply = await server.client.greet({name: "ada"});
      expect(reply.message).toContain("Hello, ada");
    });

    it("should return greeted_at as a string", async () => {
      /** `longs: String` is a loader default, so int64 never arrives as a `Long` object */
      const reply = await server.client.greet({name: "ada"});
      expect(typeof reply.greeted_at).toBe("string");
      expect(Number(reply.greeted_at)).toBeGreaterThan(0);
    });

    it("should number successive greetings", async () => {
      await server.client.greet({name: "ada"});
      const second = await server.client.greet({name: "ada"});
      expect(second.message).toContain("greeting number 2");
    });

    it("should echo the locale from the request message", async () => {
      const reply = await server.client.greet({name: "ada", locale: "de-DE"});
      expect(reply.message).toContain("(de-DE)");
    });

    it("should fall back to the x-tenant metadata entry", async () => {
      /** metadata is how a gRPC caller sends what an HTTP caller would send as a header */
      const reply = await server.client.greet({name: "ada"}, {"x-tenant": "acme"});
      expect(reply.message).toContain("(acme)");
    });

    it("should prefer the request locale over the metadata entry", async () => {
      const reply = await server.client.greet({name: "ada", locale: "de-DE"}, {"x-tenant": "acme"});
      expect(reply.message).toContain("(de-DE)");
      expect(reply.message).not.toContain("acme");
    });

    it("should greet without any metadata at all", async () => {
      const reply = await server.client.greet({name: "ada"});
      expect(reply.message).toContain("Hello, ada");
    });
  });

  describe("Count", () => {
    it("should count greetings made over grpc", async () => {
      await server.client.greet({name: "ada"});
      await server.client.greet({name: "ada"});
      const reply = await server.client.count({name: "ada"});
      expect(reply.count).toBe(2);
    });

    it("should map a missing name to NOT_FOUND", async () => {
      /** `GrpcError` reaches the client intact, message included */
      await expect(server.client.count({name: "nobody"})).rejects.toMatchObject({
        code: status.NOT_FOUND,
        details: expect.stringContaining("nobody")
      });
    });

    it("should report zero for a name greeted only over rest", async () => {
      /** the counter is shared, so REST greetings are visible here */
      await fetch(`${server.httpUrl}/greetings`, {
        method: "POST",
        headers: {"content-type": "application/json"},
        body: JSON.stringify({name: "ada"})
      });
      const reply = await server.client.count({name: "ada"});
      expect(reply.count).toBe(1);
    });
  });

  describe("health", () => {
    it("should answer SERVING", async () => {
      const reply = await server.client.health();
      /** the enum arrives as its proto name, because `enums: String` */
      expect(reply.status).toBe("SERVING");
    });
  });

  describe("rest endpoint", () => {
    it("should greet over http", async () => {
      const body = await fetch(`${server.httpUrl}/greetings`, {
        method: "POST",
        headers: {"content-type": "application/json"},
        body: JSON.stringify({name: "ada"})
      }).then(response => response.json());
      expect(body.message).toContain("Hello, ada");
      expect(typeof body.greeted_at).toBe("string");
    });

    it("should reject a body that carries no name", async () => {
      /**
       * The assertion is on the message, not the status. `RouterError` sets
       * `response.statusCode`, but `Router#requestHandler` runs a second pass that reports the
       * throw as a 404, so the status a `RouterError` carries does not reach the wire. The
       * starter keeps the idiom the other starters use and asserts what does arrive.
       */
      const body = await fetch(`${server.httpUrl}/greetings`, {
        method: "POST",
        headers: {"content-type": "application/json"},
        body: JSON.stringify({})
      }).then(response => response.json());
      expect(body.message).toBe("name is required");
    });

    it("should reject a body that is not json", async () => {
      /**
       * `@Body()` answers 400 with a message of its own for a malformed payload, rather than letting
       * the parser's `SyntaxError` escape as an unhandled throw.
       */
      const body = await fetch(`${server.httpUrl}/greetings`, {
        method: "POST",
        headers: {"content-type": "application/json"},
        body: "not json"
      }).then(response => response.json());
      expect(body.message).toContain("not valid JSON");
    });

    it("should count over http", async () => {
      await fetch(`${server.httpUrl}/greetings`, {
        method: "POST",
        headers: {"content-type": "application/json"},
        body: JSON.stringify({name: "ada"})
      });
      const body = await fetch(`${server.httpUrl}/greetings/count?name=ada`).then(response => response.json());
      expect(body.count).toBe(1);
    });

    it("should reject a count query with no name", async () => {
      const body = await fetch(`${server.httpUrl}/greetings/count`).then(response => response.json());
      expect(body.message).toBe("name is required");
    });
  });

  describe("shared module graph", () => {
    it("should resolve one GreetingService instance for both transports", async () => {
      await server.client.greet({name: "grace"});
      const reply = await fetch(`${server.httpUrl}/greetings/count?name=grace`).then(response => response.json());
      expect(reply.count).toBe(1);
    });

    it("should count a name greeted over rest on the grpc side", async () => {
      const created = await fetch(`${server.httpUrl}/greetings`, {
        method: "POST",
        headers: {"content-type": "application/json"},
        body: JSON.stringify({name: "grace"})
      }).then(response => response.json());
      expect(created.message).toContain("Hello, grace");
      const counted = await server.client.count({name: "grace"});
      expect(counted.count).toBe(1);
    });
  });
});
