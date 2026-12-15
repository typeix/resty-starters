import {Injector} from "@typeix/resty";
import {identityOf} from "@typeix/resty-security";
import {TenantController} from "@app/modules/tenants/tenant.controller";
import {OrganisationController} from "@app/modules/tenants/organisation.controller";

const ada = identityOf({
  name: "ada",
  grants: ["ROLE_EDITOR"],
  attributes: {tenant: "acme", org: "acme", email: "ada@acme.test"}
});

describe("TenantController", () => {
  let controller: TenantController;

  beforeEach(async () => {
    controller = (await Injector.createAndResolve(TenantController, [])).get(TenantController);
  });

  it("greets the tenant from the route parameter", () => {
    expect(controller.banner("globex")).toEqual({
      tenant: "globex",
      banner: "Welcome to globex"
    });
  });

  it("returns the profile of the caller's own tenant", () => {
    expect(controller.profile("acme", ada)).toEqual({
      tenant: "acme",
      caller: "ada",
      email: "ada@acme.test",
      grants: ["ROLE_EDITOR"]
    });
  });

  it("omits the email when the identity has no attributes", () => {
    expect(controller.profile("acme", identityOf({name: "bare"})).email).toBeUndefined();
  });

  it("omits the email when attributes are undefined", () => {
    const bare = {...identityOf({name: "bare"}), attributes: undefined};
    expect(controller.profile("acme", bare).email).toBeUndefined();
  });
});

describe("OrganisationController", () => {
  let controller: OrganisationController;

  beforeEach(async () => {
    controller = (await Injector.createAndResolve(OrganisationController, [])).get(OrganisationController);
  });

  it("returns the settings of the organisation", () => {
    expect(controller.settings("acme", ada)).toEqual({
      org: "acme",
      caller: "ada",
      retentionDays: 30,
      features: ["articles", "reports"]
    });
  });

  it("echoes whichever org the route names, the rule is what restricts it", () => {
    expect(controller.settings("globex", ada).org).toEqual("globex");
  });
});
