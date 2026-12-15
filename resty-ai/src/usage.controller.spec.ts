/**
 * The reporting controller, booted for real.
 *
 * The claims worth testing here are the negative ones: that the ledger and the audit trail are not
 * reachable by a caller who is not an admin, and that the listing cannot leak a password hash. A
 * positive assertion on a reporting endpoint proves little; the value is in what it refuses.
 *
 * The database is unreachable under this harness, so the ledger reads come back empty. That is the
 * degraded mode working, and it is what the specs assert rather than working around.
 */

import {startTestServer, ACCOUNTS, TestServer} from "@app/test/test-server";

describe("the reporting controller", () => {
  let server: TestServer;

  beforeAll(async () => {
    server = await startTestServer();
  }, 60000);

  afterAll(async () => {
    await server.close();
  });

  describe("the health probe", () => {
    /**
     * Open by rule, and it reports the declared providers. A container that is up but has no provider
     * configured is not healthy in any useful sense, so the probe says rather than merely answering 200.
     */
    /**
     * The harness declares a `fake` family alongside the three real ones, so four answer here. Asserting
     * the declared set rather than an exact list keeps the spec honest about what it booted.
     */
    it("answers without a credential and names the providers", async () => {
      const response = await server.get("/health");
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.status).toBe("ok");
      expect(body.providers).toEqual(expect.arrayContaining(["cloud", "claude", "local"]));
    });

    it("lists the aliases a route can name", async () => {
      const body = await (await server.get("/health")).json();
      expect(body.models).toContain("fast");
      expect(body.models).toContain("smart");
    });
  });

  describe("whoami", () => {
    it("tells a caller what it may run", async () => {
      const body = await (await server.get("/whoami", ACCOUNTS.bob)).json();
      expect(body.caller).toBe("bob");
      expect(body.grants).toContain("orders:read");
      expect(body.tools).not.toContain("orders.refund");
    });

    it("challenges an anonymous caller", async () => {
      expect((await server.get("/whoami")).status).toBe(401);
    });
  });

  describe("the admin surface", () => {
    /**
     * 401 for an anonymous caller and 403 for an identified one without the grant. Two different
     * problems, and a client can tell "log in" from "not allowed" without reading a status table.
     */
    it("challenges an anonymous caller with 401", async () => {
      expect((await server.get("/admin/users")).status).toBe(401);
    });

    it("refuses an identified non-admin with 403", async () => {
      expect((await server.get("/admin/users", ACCOUNTS.ada)).status).toBe(403);
      expect((await server.get("/admin/usage", ACCOUNTS.ada)).status).toBe(403);
      expect((await server.get("/admin/audit", ACCOUNTS.ada)).status).toBe(403);
    });

    it("lists the accounts to an admin, without their hashes", async () => {
      const response = await server.get("/admin/users", ACCOUNTS.admin);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.accounts.map((item: any) => item.name)).toEqual(["ada", "bob", "admin"]);
      expect(JSON.stringify(body)).not.toContain("scrypt$");
    });

    /**
     * These two are slow, and the cost is not the application's.
     *
     * No mongo is reachable under this harness, so the first ledger read pays the driver's own
     * server-selection timeout before the degraded path answers. The cooldown added to
     * `MongoDataSource` makes that a **once per process** cost rather than once per request, which is
     * why the later audit read is faster — but the first one still waits.
     *
     * A live database would make both fast; the timeout is a property of the environment, not of the
     * code under test.
     */
    it("reports the ledger to an admin", async () => {
      const response = await server.get("/admin/usage", ACCOUNTS.admin);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body).toHaveProperty("rows");
      expect(body).toHaveProperty("totals");
    });

    it("reports the audit trail to an admin", async () => {
      const response = await server.get("/admin/audit", ACCOUNTS.admin);
      expect(response.status).toBe(200);
      expect(await response.json()).toHaveProperty("denials");
    });
  });
});
