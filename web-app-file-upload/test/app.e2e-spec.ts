/**
 * End-to-end smoke test for the starter.
 *
 * Unlike the unit and integration specs, which resolve controllers through the
 * injector directly, this boots the whole `Application` through `fakeHttpServer` —
 * so `afterConstruct` runs and the `DynamicRouteRule` is registered. That is the
 * only place the dynamic routes can be asserted: they are added at runtime from a
 * stored path list, so no `@Controller` declares them and a controller-scoped test
 * would never see them.
 */

import {fakeHttpServer, FakeServerApi} from "@typeix/resty";
import {Application} from "@app/application";

describe("Application (e2e)", () => {
  let app: FakeServerApi;

  beforeEach(async () => {
    app = await fakeHttpServer(Application);
  });

  it("GET / renders the home page", async () => {
    const response = await app.GET("/");
    expect(response.getStatusCode()).toEqual(200);
    expect(response.getBody().toString()).toContain("<title>Home page example</title>");
  });

  it("GET /dynamic is answered by DynamicRouteRule, not by a controller", async () => {
    const response = await app.GET("/dynamic");
    expect(response.getStatusCode()).toEqual(200);
    expect(response.getBody().toString()).toContain("Current route: http://localhost/dynamic");
  });

  it("GET /not-stored is left to the router and answers 404", async () => {
    const response = await app.GET("/not-stored");
    expect(response.getStatusCode()).toEqual(404);
  });
});