import {fakeHttpServer, FakeServerApi} from "@typeix/resty";
import {AppModule} from "@app/app.module";

/**
 * Boot smoke test for the root module graph.
 *
 * `fakeHttpServer` resolves `AppModule` the way `pipeServer` does, so a broken
 * import, a provider that is declared but not exported, or a `shared_providers`
 * entry whose factory cannot run fails here rather than at `npm start`. That is
 * the part of the module no controller spec can reach: the http controller is
 * resolved on its own in `app.controller.spec.ts`, and the socket.io controller
 * is only ever built by the socket.io pipe inside a real connection.
 *
 * The e2e spec in `test/` asserts the route payload; this one asserts that the
 * graph assembles at all.
 */
describe("AppModule", () => {
  let app: FakeServerApi;

  beforeEach(async () => {
    app = await fakeHttpServer(AppModule);
  });

  it("assembles the root module, including its shared Logger", async () => {
    const response = await app.GET("/");
    expect(response.getStatusCode()).toEqual(200);
  });

  it("leaves the health route reachable through the assembled graph", async () => {
    const response = await app.GET("/");
    expect(response.getBody().toString()).toEqual("Hello World!");
  });
});
