import {Server} from "http";
import {postGraphQL, startTestServer, stopTestServer} from "@app/controllers/graphql/test/graphql-test-server";

describe("UserResolver", () => {
  let server: Server;
  let port: number;

  beforeEach(async () => {
    ({server, port} = await startTestServer());
  });

  afterEach(async () => {
    await stopTestServer(server);
  });

  describe("Integration", () => {
    test("GetUsers", async () => {
      const result = await postGraphQL(port, `
        query GetUsers {
          users {
            id,
            firstName,
            lastName,
            age
          }
        }
      `);
      expect(result).toEqual({
        "data": {
          "users": [
            {
              "age": 30,
              "firstName": "John",
              "id": 1,
              "lastName": "Doe"
            },
            {
              "age": 31,
              "firstName": "Tifany",
              "id": 2,
              "lastName": "Doe"
            }
          ]
        }
      });
    });

    test("GetUsersByName", async () => {
      const result = await postGraphQL(port, `
        query GetUsers {
          users(firstName: "John") {
            firstName
          }
        }
      `);
      expect(result).toEqual({"data": {"users": [{"firstName": "John"}]}});
    });

    test("UserPermissions", async () => {
      const result = await postGraphQL(port, `
        query GetUsers {
          users {
            permissions {
              action
            }
          }
        }
      `);
      expect(result.data.users[0].permissions).toContainEqual({action: "PermissionForUser-John"});
    });
  });
});
