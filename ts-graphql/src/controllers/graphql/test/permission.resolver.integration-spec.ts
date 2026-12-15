import {Server} from "http";
import {postGraphQL, startTestServer, stopTestServer} from "@app/controllers/graphql/test/graphql-test-server";

describe("PermissionResolver", () => {
  let server: Server;
  let port: number;

  beforeEach(async () => {
    ({server, port} = await startTestServer());
  });

  afterEach(async () => {
    await stopTestServer(server);
  });

  describe("Integration", () => {
    test("GetPermissions", async () => {
      const result = await postGraphQL(port, `
        query GetPermissions {
          permissions {
            id,
            action
          }
        }
      `);
      expect(result).toEqual({
        "data": {
          "permissions": [
            {"action": "GetAction", "id": 1},
            {"action": "GetOtherAction", "id": 2}
          ]
        }
      });
    });
  });
});
