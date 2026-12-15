/**
 * The payload limits, booted with a deliberately small one.
 *
 * A separate file because `maxBodyBytes` has to be declared on the boot, and one process can only boot
 * the application once — see `agent-config.spec.ts` for why.
 *
 * The 413 is the one AI failure that reaches the client with a **real status**. A provider failure
 * always arrives after the first chunk of a `@Chat` stream, so its status is already gone; a payload
 * refused on size never reaches the model at all, so the router still owns the response.
 */

import {startTestServer, ACCOUNTS, TestServer} from "@app/test/test-server";

describe("the agent with a small payload limit", () => {
  let server: TestServer;

  beforeAll(async () => {
    server = await startTestServer({limits: {maxBodyBytes: 64}});
  }, 60000);

  afterAll(async () => {
    await server.close();
  });

  /**
   * Checked against the declared `content-length` **before** anything is buffered, which is the whole
   * point: a large upload should cost a header read, not a memory allocation.
   */
  it("refuses an oversized payload with 413", async () => {
    const response = await server.post("/agent/support", {
      messages: [{role: "user", content: "x".repeat(500)}]
    }, ACCOUNTS.ada);
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({statusCode: 413});
  });

  it("still accepts a payload under the limit", async () => {
    const response = await server.post("/agent/support", {
      messages: [{role: "user", content: "hi"}]
    }, ACCOUNTS.ada);
    expect(response.status).toBe(200);
  });
});
