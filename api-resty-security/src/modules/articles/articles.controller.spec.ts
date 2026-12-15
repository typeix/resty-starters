import {Injector} from "@typeix/resty";
import {IDENTITY, Identity, identityOf} from "@typeix/resty-security";
import {ArticlesController} from "@app/modules/articles/articles.controller";
import {AuditService} from "@app/services/audit.service";

const ada = identityOf({
  name: "ada",
  grants: ["ROLE_EDITOR", "article:write", "article:delete"],
  attributes: {tenant: "acme"}
});
const bob = identityOf({name: "bob", grants: ["ROLE_VIEWER", "article:read"]});

/**
 * `@Guard` / `@GuardResult` are DI method interceptors, so they run even when a
 * test calls the method directly and every call returns a promise. That is why
 * these tests await, and why a denial is asserted as a rejection — the same
 * RouterError the chain would translate into 403.
 */
async function controllerFor(identity: Identity): Promise<ArticlesController> {
  const injector = await Injector.createAndResolve(ArticlesController, [AuditService]);
  injector.set(IDENTITY, identity);
  return injector.get(ArticlesController);
}

describe("ArticlesController", () => {

  describe("list", () => {
    it("reports the caller and the seeded articles", async () => {
      const controller = await controllerFor(ada);
      const result = await controller.list(ada);
      expect(result.caller).toEqual("ada");
      expect(result.articles).toHaveLength(2);
    });

    it("is available to any identity", async () => {
      const controller = await controllerFor(bob);
      expect((await controller.list(bob)).articles).toHaveLength(2);
    });
  });

  describe("feed", () => {
    it("returns only the public fields", async () => {
      const controller = await controllerFor(ada);
      expect(await controller.feed()).toEqual({
        articles: [
          {id: "article-1", title: "Writing a starter"},
          {id: "article-2", title: "Auditing grants"}
        ]
      });
    });

    it("does not leak the owner", async () => {
      const controller = await controllerFor(ada);
      expect(JSON.stringify(await controller.feed())).not.toContain("owner");
    });

    it("is open to a visitor without grants", async () => {
      const controller = await controllerFor(identityOf({name: "guest"}));
      expect((await controller.feed()).articles).toHaveLength(2);
    });
  });

  describe("read", () => {
    it("returns the article and an audit trail", async () => {
      const controller = await controllerFor(ada);
      const result = await controller.read("article-1");
      expect(result.found).toBe(true);
      expect(result.article.owner).toEqual("ada");
      expect(result.audit).toMatchObject({event: "article.read", actor: "ada", id: "article-1"});
    });

    it("reports a missing article without throwing", async () => {
      const controller = await controllerFor(ada);
      const result = await controller.read("nope");
      expect(result.found).toBe(false);
      expect(result.article).toBeNull();
    });

    it("denies a caller without the EDITOR role", async () => {
      const controller = await controllerFor(bob);
      await expect(controller.read("article-1")).rejects.toMatchObject({
        code: 403,
        message: "Forbidden: inGrant('EDITOR')"
      });
    });
  });

  describe("create", () => {
    it("appends an article owned by the caller", async () => {
      const controller = await controllerFor(ada);
      const result = await controller.create(ada);
      expect(result.created).toBe(true);
      expect(result.article.owner).toEqual("ada");
      expect((await controller.list(ada)).articles).toHaveLength(3);
    });

    it("records the creation", async () => {
      const controller = await controllerFor(ada);
      expect((await controller.create(ada)).audit).toMatchObject({
        event: "article.created",
        actor: "ada"
      });
    });

    it("derives the id from the current length", async () => {
      const controller = await controllerFor(ada);
      expect((await controller.create(ada)).article.id).toEqual("article-3");
    });

    it("denies a caller without article:write", async () => {
      const controller = await controllerFor(bob);
      await expect(controller.create(bob)).rejects.toMatchObject({
        code: 403,
        message: "Forbidden: may('article:write')"
      });
    });
  });

  describe("remove", () => {
    it("allows deleting an article the caller owns", async () => {
      const controller = await controllerFor(ada);
      expect(await controller.remove("article-1")).toEqual({
        id: "article-1",
        owner: "ada",
        deleted: true
      });
    });

    it("denies deleting an article owned by somebody else", async () => {
      const controller = await controllerFor(ada);
      await expect(controller.remove("article-2")).rejects.toMatchObject({
        code: 403,
        message: "Forbidden: result.owner == identity.name"
      });
    });

    it("checks the grant before touching the result", async () => {
      const controller = await controllerFor(bob);
      await expect(controller.remove("article-1")).rejects.toMatchObject({
        code: 403,
        message: "Forbidden: may('article:delete')"
      });
    });

    it("denies a caller holding the grant but not owning the article", async () => {
      const carol = identityOf({name: "carol", grants: ["article:delete"]});
      const controller = await controllerFor(carol);
      await expect(controller.remove("article-1")).rejects.toMatchObject({
        code: 403,
        message: "Forbidden: result.owner == identity.name"
      });
    });

    it("only runs the handler for a caller that passes the grant", async () => {
      /**
       * `@Guard` is declared last, so it is the outermost interceptor and the
       * handler never runs for a caller without `article:delete`.
       */
      const controller = await controllerFor(bob);
      await expect(controller.remove("nope")).rejects.toMatchObject({code: 403});
    });

    it("treats a missing article as unowned and denies it", async () => {
      /** covers the `unknown` owner branch: no owner can match the caller's name */
      const controller = await controllerFor(ada);
      await expect(controller.remove("nope")).rejects.toMatchObject({
        code: 403,
        message: "Forbidden: result.owner == identity.name"
      });
    });
  });
});
