import {IResolvedRoute, Injector} from "@typeix/resty";
import {guestIdentity, identityOf} from "@typeix/resty-security";
import {
  ApiKeyController,
  FilesController
} from "@app/modules/platform/platform-files.controller";
import {
  ExportController,
  SearchController,
  VersionedController
} from "@app/modules/platform/platform-versioned.controller";

const ada = identityOf({name: "ada", grants: ["article:read", "file:read"]});

/** The route object resty injects, reduced to the single field the handler reads. */
function routeWith(query: string): IResolvedRoute {
  return {url: new URL(`http://127.0.0.1/search${query}`)} as unknown as IResolvedRoute;
}

describe("ApiKeyController", () => {
  let controller: ApiKeyController;

  beforeEach(async () => {
    controller = (await Injector.createAndResolve(ApiKeyController, [])).get(ApiKeyController);
  });

  it("returns the catalog", () => {
    expect(controller.catalog(identityOf({name: "guest"})).catalog).toEqual(["widget", "gadget"]);
  });

  it("reports that the key rule establishes no identity", () => {
    /** the key rule never runs the authenticator, so the caller stays the guest */
    const result = controller.catalog(guestIdentity());
    expect(result.authenticated).toBe(false);
    expect(result.caller).toEqual("guest");
  });
});

describe("FilesController", () => {
  let controller: FilesController;

  beforeEach(async () => {
    controller = (await Injector.createAndResolve(FilesController, [])).get(FilesController);
  });

  it("returns a multi segment path unchanged", () => {
    expect(controller.file("manuals/start.md", ada)).toEqual({
      path: "manuals/start.md",
      visibility: "public",
      caller: "ada"
    });
  });

  it("marks the private branch as private", () => {
    expect(controller.privateFile("reports/q4.pdf")).toEqual({
      path: "reports/q4.pdf",
      visibility: "private"
    });
  });
});

describe("VersionedController", () => {
  let controller: VersionedController;

  beforeEach(async () => {
    controller = (await Injector.createAndResolve(VersionedController, [])).get(VersionedController);
  });

  it("returns the version 2 payload", () => {
    expect(controller.articles()).toEqual({
      version: 2,
      articles: [{id: "article-1"}, {id: "article-2"}]
    });
  });
});

describe("SearchController", () => {
  let controller: SearchController;

  beforeEach(async () => {
    controller = (await Injector.createAndResolve(SearchController, [])).get(SearchController);
  });

  it("reads the admin flag from the query string", () => {
    expect(controller.search(routeWith("?admin=true"), ada).adminMode).toBe(true);
    expect(controller.search(routeWith("?admin=false"), ada).adminMode).toBe(false);
  });

  it("treats a missing flag as not admin", () => {
    expect(controller.search(routeWith(""), ada).adminMode).toBe(false);
  });

  it("reports the caller", () => {
    expect(controller.search(routeWith("?admin=false"), ada).caller).toEqual("ada");
  });
});

describe("ExportController", () => {
  let controller: ExportController;

  beforeEach(async () => {
    controller = (await Injector.createAndResolve(ExportController, [])).get(ExportController);
  });

  it("exports over GET", () => {
    expect(controller.list()).toEqual({exported: 2, format: "json"});
  });

  it("queues an export over POST", () => {
    expect(controller.create(ada)).toEqual({queued: true, by: "ada"});
  });
});
