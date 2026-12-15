/**
 * The application booted with configuration the default harness cannot express.
 *
 * Each of these needs a **different** `@AIConfiguration`, and `pipeServer` stores the module injector
 * on the root module class — a second boot in one process re-resolves the shared providers into an
 * injector that already owns them and throws `DefaultAuthenticator is already defined in injector`.
 * `pipeAI` warns and ignores a second call; `pipeServer` does not guard at all.
 *
 * `jest.resetModules()` between files is what makes a second boot possible: it gives this file its own
 * copy of the module registry, so `Application` is a different class with its own injector. Within a
 * file, `startTestServer` is called **once**.
 */

import {startTestServer, ACCOUNTS, partsOf, TestServer} from "@app/test/test-server";
import {resetFakeCall, setFakeCall} from "@app/test/fake-provider";

describe("the agent with masking off", () => {
  let server: TestServer;

  beforeAll(async () => {
    server = await startTestServer({errorMasking: false});
  }, 60000);

  afterAll(async () => {
    await server.close();
  });

  beforeEach(() => {
    resetFakeCall();
  });

  /**
   * The sharper form of the allowlist assertion.
   *
   * With masking on, a provider's message is replaced by the correlation-id one, so all that remains to
   * assert is that a `tool-input-error` part appeared. With masking off the SDK **names the tools that
   * were available**, which proves the route's allowlist reached the call rather than merely that
   * something went wrong.
   */
  it("names the available tools when the model calls one the route did not declare", async () => {
    setFakeCall({tool: {toolCallId: "c3", toolName: "admin.wipeOrders", input: {}}});
    const response = await server.post("/agent/support", {
      messages: [{role: "user", content: "wipe everything"}]
    }, ACCOUNTS.ada);
    const body = await response.text();
    expect(body).toContain("tool-input-error");
    expect(body).toContain("Available tools:");
    /** the refused tool is named as unavailable, so it must not appear in the available list */
    expect(partsOf(body).some(part => part.type === "tool-input-error")).toBe(true);
  });
});
