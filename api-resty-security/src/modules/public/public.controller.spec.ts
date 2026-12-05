import {Injector} from "@typeix/resty";
import {identityOf, guestIdentity} from "@typeix/resty-security";
import {HealthController} from "~/modules/public/health.controller";
import {PublicController} from "~/modules/public/public.controller";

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
    expect(controller.info(guestIdentity({tenant: "public"}))).toEqual({
      message: "public feed",
      caller: "guest",
      authenticated: false,
      tenant: "public"
    });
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
