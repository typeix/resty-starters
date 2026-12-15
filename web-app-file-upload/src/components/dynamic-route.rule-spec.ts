import {DynamicRouteRule} from "@app/components/dynamic-route.rule";
import {UrlDataStoreService} from "@app/components/url-data-store.service";

/**
 * The dynamic rule is asked about every request alongside the static routes, so
 * its negative answers matter as much as its positive one: it must return null
 * for anything it does not own and leave the rest of the routing untouched.
 *
 * `config` comes from `@RouteConfig()` and `injector`/`handler` from the
 * registration in `Application#afterConstruct`, so all three are stubbed here.
 */
function ruleWith(method = "GET") {
  const rule = new DynamicRouteRule();
  Object.assign(rule, {
    datastore: new UrlDataStoreService(),
    injector: {} as any,
    config: {method} as any,
    handler: (() => ({})) as any
  });
  return rule;
}

function uriFor(pathname: string) {
  return new URL("http://localhost" + pathname);
}

describe("DynamicRouteRule", () => {

  describe("parseRequest", () => {
    it("answers a stored path and hands back the resolved route", async () => {
      const rule = ruleWith("GET");
      const uri = uriFor("/dynamic");
      const resolved = await rule.parseRequest(uri, "GET", {});
      expect(resolved).not.toBeNull();
      expect(resolved!.url).toBe(uri);
      expect(resolved!.method).toEqual("GET");
      expect(resolved!.params).toEqual({});
    });

    it("answers every path the store knows about", async () => {
      const rule = ruleWith("GET");
      for (const pathname of ["/dynamic", "/dynamic-simulation", "/dynamic-db-simulation"]) {
        expect(await rule.parseRequest(uriFor(pathname), "GET", {})).not.toBeNull();
      }
    });

    it("returns null for a path the store does not know", async () => {
      const rule = ruleWith("GET");
      expect(await rule.parseRequest(uriFor("/not-stored"), "GET", {})).toBeNull();
    });

    it("returns null for a stored path requested with another method", async () => {
      const rule = ruleWith("GET");
      expect(await rule.parseRequest(uriFor("/dynamic"), "POST", {})).toBeNull();
    });

    it("passes the request headers through to the resolved route", async () => {
      const rule = ruleWith("GET");
      const headers = {"x-test": "1"};
      const resolved = await rule.parseRequest(uriFor("/dynamic"), "GET", headers);
      expect(resolved!.headers).toEqual(headers);
    });
  });
});