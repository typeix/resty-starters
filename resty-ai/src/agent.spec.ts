/**
 * The application over HTTP, booted for real.
 *
 * These specs cover the claims that only hold at the boundary: that the security chain runs **before**
 * the model call, that `pipeAI` registers routes the router can match, that a toolset is discovered,
 * and that the caller reaches the tool. None of that is visible from a unit.
 *
 * **What they cannot cover.** The SDK test double never invokes `execute`, so no spec here can prove a
 * tool ran inside a stream. The wiring is proven by the absence of `tool-input-error` — the SDK names
 * the tools it *does* have when it does not — and the tool behaviour itself is covered by
 * `modules/tools/orders.tools.spec.ts`, which calls the tools directly.
 */

import {startTestServer, ACCOUNTS, deltasOf, partsOf, TestServer} from "@app/test/test-server";
import {resetFakeCall, setFakeCall} from "@app/test/fake-provider";

describe("the agent over http", () => {
  let server: TestServer;

  beforeAll(async () => {
    server = await startTestServer();
  }, 60000);

  afterAll(async () => {
    await server.close();
  });

  beforeEach(() => {
    resetFakeCall();
  });

  describe("the routes pipeAI registered", () => {
    it("answers a streaming chat with a UI message stream", async () => {
      setFakeCall({text: "The order shipped."});
      const response = await server.post("/agent/support", {
        messages: [{role: "user", content: "where is ORD-42"}]
      }, ACCOUNTS.ada);
      expect(response.status).toBe(200);
      expect(deltasOf(await response.text())).toBe("The order shipped.");
    });

    /**
     * A buffered completion **does** reach a provider, which is the point of the spec: the route calls
     * the engine itself, because a `@Complete` method that returns a value never triggers one.
     *
     * The label comes back `unparsed` because the double answers with fixed text rather than JSON, and
     * the route reports that honestly instead of inventing a classification. That is the behaviour worth
     * asserting — a stub returning `{"label":"billing"}` would pass a looser spec and prove nothing.
     */
    it("answers a buffered completion by calling the model", async () => {
      setFakeCall({text: "billing"});
      const response = await server.post("/agent/classify", {prompt: "my invoice is wrong"}, ACCOUNTS.ada);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({label: "unparsed", raw: "billing"});
    });

    /**
     * The proof that the toolset was **discovered**. A toolset that is not registered as a module
     * provider is never scanned, and the SDK then reports
     * `"No tools are available"` — an error that reads like a model problem rather than a wiring one.
     * Its absence, together with the presence of the call, is the assertion.
     */
    it("reaches the tool set the route declared", async () => {
      setFakeCall({tool: {toolCallId: "c1", toolName: "orders.find", input: {id: "ORD-42"}}});
      const response = await server.post("/agent/support", {
        messages: [{role: "user", content: "look up ORD-42"}]
      }, ACCOUNTS.ada);
      const body = await response.text();
      expect(response.status).toBe(200);
      expect(partsOf(body).some(part => part.type === "tool-input-available")).toBe(true);
      expect(body).not.toMatch(/tool-(input|output)-error/);
      expect(body).not.toContain("No tools are available");
    });

    /**
     * The allowlist keeps a tool the route did not declare away from the model. `admin.wipeOrders` is
     * not in `tools`, so the SDK reports the call as unavailable.
     *
     * Note what the error text is **not**: without `errorMasking` it names the tools that were
     * available, which is the sharper assertion. With masking on — as this application runs — the
     * provider's message is replaced by the correlation-id one, so the presence of
     * `tool-input-error` is what remains to assert. The masking itself is covered below.
     */
    it("does not offer a tool the route did not allow", async () => {
      setFakeCall({tool: {toolCallId: "c2", toolName: "admin.wipeOrders", input: {}}});
      const response = await server.post("/agent/support", {
        messages: [{role: "user", content: "wipe everything"}]
      }, ACCOUNTS.ada);
      const parts = partsOf(await response.text());
      const errors = parts.filter(part => part.type === "tool-input-error");
      expect(errors.length).toBeGreaterThan(0);
      expect(errors[0].toolName).toBe("admin.wipeOrders");
    });

  });

  describe("the security chain runs before the model call", () => {
    /**
     * 401 rather than 403, and that is the design. A route rule that lets a guest through would turn a
     * method-level `@Guard` denial into a 403, so an anonymous caller could not tell "log in" from "not
     * allowed". `identified()` in the rule list keeps the two apart.
     */
    it("challenges an anonymous caller with 401 and never reaches a provider", async () => {
      setFakeCall({text: "never said"});
      const response = await server.post("/agent/support", {
        messages: [{role: "user", content: "hello"}]
      });
      expect(response.status).toBe(401);
      expect(deltasOf(await response.text())).toBe("");
    });

    it("answers a known account", async () => {
      const response = await server.get("/whoami", ACCOUNTS.bob);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({caller: "bob"});
    });

    it("refuses an unknown account rather than accepting it", async () => {
      const response = await server.get("/whoami", "mallory:mallory");
      expect(response.status).toBe(401);
    });

    /**
     * **403, not 401** — and the distinction is the design. `ada` is authenticated, so she is not
     * challenged to log in; she simply does not hold `ADMIN`. An anonymous caller gets 401 from the
     * `identified()` rule, and an identified caller without the grant gets 403 from `@Guard`. Two
     * different problems, two different codes.
     */
    it("keeps the admin surface away from a non-admin with 403", async () => {
      expect((await server.get("/admin/usage", ACCOUNTS.ada)).status).toBe(403);
      expect((await server.get("/admin/audit", ACCOUNTS.ada)).status).toBe(403);
    });

    it("opens the admin surface to an admin", async () => {
      expect((await server.get("/admin/users", ACCOUNTS.admin)).status).toBe(200);
    });

    it("challenges an anonymous caller on the admin surface with 401", async () => {
      expect((await server.get("/admin/users")).status).toBe(401);
    });

    it("leaves the health probe open", async () => {
      const response = await server.get("/health");
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({status: "ok"});
    });
  });

  describe("what the caller is told about themselves", () => {
    it("lists the tools ada may run, including the refund", async () => {
      const response = await server.post("/agent/capabilities", {}, ACCOUNTS.ada);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.caller).toBe("ada");
      expect(body.tools).toContain("orders.refund");
    });

    it("lists fewer tools for bob, who may not refund", async () => {
      const response = await server.post("/agent/capabilities", {}, ACCOUNTS.bob);
      const body = await response.json();
      expect(body.tools).not.toContain("orders.refund");
      expect(body.tools).toContain("orders.find");
    });

    it("never lists the admin tool for a support caller", async () => {
      const response = await server.post("/agent/capabilities", {}, ACCOUNTS.ada);
      expect((await response.json()).tools).not.toContain("admin.wipeOrders");
    });
  });

  describe("the payload limits", () => {
    it("refuses a malformed payload with 400 rather than reaching the model", async () => {
      const response = await server.post("/agent/support", {messages: "not a list"}, ACCOUNTS.ada);
      expect(response.status).toBe(400);
    });

    it("refuses an empty payload, because a chat with nothing to answer is a 400", async () => {
      const response = await server.post("/agent/support", {}, ACCOUNTS.ada);
      expect(response.status).toBe(400);
    });
  });

  describe("a provider that fails", () => {
    /**
     * A `@Chat` route writes its first chunk **before** the model is called, so a provider failure
     * always arrives after the headers are gone. The status therefore stays 200 and the failure is
     * reported **in band** — writing a second body would corrupt the stream.
     *
     * This is the behaviour worth asserting rather than working around: a client that treats a 200 as
     * success would otherwise render an empty answer with no indication anything failed.
     */
    it("reports a provider failure in band, because the stream has already started", async () => {
      setFakeCall({error: new Error("the provider is down")});
      const response = await server.post("/agent/support", {
        messages: [{role: "user", content: "hello"}]
      }, ACCOUNTS.ada);
      expect(response.status).toBe(200);
      const parts = partsOf(await response.text());
      expect(parts.some(part => part.type === "start")).toBe(true);
      expect(parts.some(part => part.type === "error")).toBe(true);
    });

    /**
     * Masking is what keeps a provider's own message off the wire, in band or otherwise. The
     * correlation id is the link back to the log line carrying the real error, which is the only reason
     * a masked message is useful rather than merely unhelpful.
     */
    it("masks the provider message in the in-band error part", async () => {
      setFakeCall({error: new Error("the provider leaked an internal detail")});
      const response = await server.post("/agent/support", {
        messages: [{role: "user", content: "hello"}]
      }, ACCOUNTS.ada);
      const body = await response.text();
      expect(body).not.toContain("leaked an internal detail");
      expect(body).toContain("correlation id");
    });
  });
});

/**
 * The buffered reporting endpoints, and the parser the classification route uses.
 *
 * These were the thinnest part of the suite: a `@Complete` route that returns a value never reaches a
 * provider, so the earlier specs covered the *security* of these endpoints and none of their bodies.
 */
describe("the buffered reporting endpoints", () => {
  let server: TestServer;

  beforeAll(async () => {
    server = await startTestServer();
  }, 60000);

  afterAll(async () => {
    await server.close();
  });

  it("lists the declared models and providers", async () => {
    const response = await server.post("/agent/models", {}, ACCOUNTS.ada);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.models).toContain("fast");
    expect(body.providers).toEqual(expect.arrayContaining(["cloud", "local"]));
  });

  it("reports the in-process spend totals", async () => {
    const response = await server.post("/agent/spend", {}, ACCOUNTS.ada);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({calls: expect.any(Number)});
  });

  /**
   * The degraded path: no mongo is reachable under this harness, so the read comes back empty.
   *
   * `MongoDataSource` bounds the connection attempt, so this answers in milliseconds rather than
   * waiting out the driver's 30 second server-selection timeout. That bound is the reason this spec has
   * no explicit timeout of its own.
   */
  it("reports the caller's own ledger total", async () => {
    const response = await server.post("/agent/ledger", {}, ACCOUNTS.ada);
    expect(response.status).toBe(200);
    /** the endpoint takes no name to ask about, so it can only ever answer for the caller */
    expect(await response.json()).toMatchObject({caller: "ada"});
  });

  it("never lets one caller read another's spend", async () => {
    const ada = await (await server.post("/agent/ledger", {}, ACCOUNTS.ada)).json();
    const bob = await (await server.post("/agent/ledger", {}, ACCOUNTS.bob)).json();
    expect(ada.caller).toBe("ada");
    expect(bob.caller).toBe("bob");
  });
});
