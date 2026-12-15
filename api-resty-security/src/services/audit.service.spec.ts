import {Injector} from "@typeix/resty";
import {IDENTITY, IDENTITY_CONTEXT, IdentityContext, identityOf} from "@typeix/resty-security";
import {AuditService} from "@app/services/audit.service";

const ada = identityOf({name: "ada", grants: ["ROLE_EDITOR"]});

/**
 * The service reads the identity from the request injector, so each test builds
 * one and sets whatever the chain would have published on it.
 */
async function serviceWith(setup: (injector: Injector) => void = () => undefined): Promise<AuditService> {
  const injector = await Injector.createAndResolve(AuditService, []);
  setup(injector);
  return injector.get(AuditService);
}

describe("AuditService", () => {

  it("records the guest when the injector holds no identity", async () => {
    const audit = await serviceWith();
    expect(audit.record("article.read")).toEqual({
      event: "article.read",
      actor: "guest",
      grants: [],
      authenticated: false
    });
  });

  it("prefers the IDENTITY value token", async () => {
    const audit = await serviceWith(injector => injector.set(IDENTITY, ada));
    expect(audit.record("article.read").actor).toEqual("ada");
  });

  it("prefers IDENTITY over a contradicting context", async () => {
    const audit = await serviceWith(injector => {
      const context = new IdentityContext();
      context.setIdentity(identityOf({name: "from-context"}));
      injector.set(IDENTITY_CONTEXT, context);
      injector.set(IDENTITY, ada);
    });
    expect(audit.record("article.read").actor).toEqual("ada");
  });

  it("falls back to the mutable context when the value token is absent", async () => {
    const audit = await serviceWith(injector => {
      const context = new IdentityContext();
      context.setIdentity(ada);
      injector.set(IDENTITY_CONTEXT, context);
    });
    expect(audit.record("article.read").actor).toEqual("ada");
  });

  it("carries the grants and the authenticated flag", async () => {
    const audit = await serviceWith(injector => injector.set(IDENTITY, ada));
    const entry = audit.record("article.read");
    expect(entry.grants).toEqual(["ROLE_EDITOR"]);
    expect(entry.authenticated).toBe(true);
  });

  it("merges the detail into the entry", async () => {
    const audit = await serviceWith(injector => injector.set(IDENTITY, ada));
    expect(audit.record("article.read", {id: "article-1"})).toEqual({
      event: "article.read",
      actor: "ada",
      grants: ["ROLE_EDITOR"],
      authenticated: true,
      id: "article-1"
    });
  });

  it("does not let detail overwrite the recorded actor", async () => {
    const audit = await serviceWith(injector => injector.set(IDENTITY, ada));
    expect(audit.record("article.read", {actor: "spoofed"}).actor).toEqual("ada");
  });

  it("reads the identity per call, not once at construction", async () => {
    const injector = await Injector.createAndResolve(AuditService, []);
    const audit = injector.get(AuditService);
    expect(audit.record("first").actor).toEqual("guest");
    injector.set(IDENTITY, ada);
    expect(audit.record("second").actor).toEqual("ada");
  });
});
