/**
 * The engine reaches the handler through **ordinary injection**.
 *
 * On 9.6.0 that was impossible. `pipeAI` published `AiEngine` after `pipeServer` had built the graph, so
 * an `@Inject()` field resolved too early and the application failed to boot; the handler had to dig the
 * engine out of `ctx.injector` behind a `try`, and carry a "no engine is published" branch nobody could
 * prove was dead code. 9.6.1 registers `AiEngine` as a boot provider through `@AIConfiguration`, so it is
 * injected and that branch is gone.
 *
 * Driving `/agent/classify` is the assertion that matters. If injection ever regresses the controller
 * cannot be constructed, so this spec stops passing rather than a hand-rolled lookup quietly coming back.
 *
 * **A separate file, because one process boots the application once.** `pipeServer` stores the module
 * injector on the root module class, so a second boot in one file re-resolves the shared providers into
 * an injector that already owns them. `agent.spec.ts` already boots twice; this needs its own module
 * registry. See `agent-config.spec.ts` for the same constraint.
 */

import {startTestServer, ACCOUNTS, TestServer} from "@app/test/test-server";

describe("the injected engine", () => {
  let server: TestServer;

  beforeAll(async () => {
    server = await startTestServer();
  }, 60000);

  afterAll(async () => {
    await server.close();
  });

  it("constructs the controller, which only happens if every injected field resolved", async () => {
    const response = await server.post("/agent/classify", {prompt: "my invoice is wrong"}, ACCOUNTS.ada);
    expect(response.status).toBe(200);
    /** no "no engine is published" branch survives, so a 200 proves the field resolved */
    expect(JSON.stringify(await response.json())).not.toContain("no engine is published");
  });
});
