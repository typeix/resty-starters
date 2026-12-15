import {Injector} from "@typeix/resty";
import {identityOf, guestIdentity} from "@typeix/resty-security";
import {HealthController} from "@app/modules/public/health.controller";
import {PublicController} from "@app/modules/public/public.controller";

describe("HealthController", () => {
  let controller: HealthController;

  beforeEach(async () => {
    controller = (await Injector.createAndResolve(HealthController, [])).get(HealthController);
  });

  it("reports ok", () => {
    expect(controller.check().status).toEqual("ok");
  });

  it("reports the process uptime as a number", () => {
    expect(typeof controller.check().uptime).toEqual("number");
    expect(controller.check().uptime).toBeGreaterThanOrEqual(0);
  });
});

describe("PublicController", () => {
  let controller: PublicController;

  beforeEach(async () => {
    controller = (await Injector.createAndResolve(PublicController, [])).get(PublicController);
  });

  it("describes the guest caller", () => {
    const who = guestIdentity({tenant: "public"});
    expect(controller.info(who)).toEqual({
      message: "public feed",
      caller: "guest",
      authenticated: false,
      tenant: "public",
      /** the resolved identity is echoed back, so a caller can inspect what the chain saw */
      who
    });
  });

  it("echoes the same identity instance the chain resolved", () => {
    const who = identityOf({name: "ada", grants: ["ROLE_EDITOR"], attributes: {tenant: "acme"}});
    expect(controller.info(who).who).toBe(who);
  });

  it("passes through the tenant attribute the rule matches on", () => {
    expect(controller.info(guestIdentity({tenant: "globex"})).tenant).toEqual("globex");
  });

  it("omits the tenant when the identity carries none", () => {
    expect(controller.info(identityOf({name: "ada"})).tenant).toBeUndefined();
  });

  it("omits the tenant when the identity has no attributes at all", () => {
    const bare = {...identityOf({name: "bare"}), attributes: undefined};
    expect(controller.info(bare).tenant).toBeUndefined();
  });

  it("reports an authenticated caller as authenticated", () => {
    expect(controller.info(identityOf({name: "ada"})).authenticated).toBe(true);
  });
});
