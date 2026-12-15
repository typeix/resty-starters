import {Injector} from "@typeix/resty";
import {identityOf} from "@typeix/resty-security";
import {AdminController} from "@app/modules/admin/admin.controller";
import {ReportsController} from "@app/modules/admin/reports.controller";

const admin = identityOf({name: "admin", grants: ["ROLE_ADMIN"]});
const bob = identityOf({name: "bob", grants: ["ROLE_AUDITOR"]});

describe("AdminController", () => {
  let controller: AdminController;

  beforeEach(async () => {
    controller = (await Injector.createAndResolve(AdminController, [])).get(AdminController);
  });

  it("reports statistics for the caller", () => {
    const result = controller.stats(admin);
    expect(result.caller).toEqual("admin");
    expect(result.users).toEqual(3);
    expect(result.articles).toEqual(2);
  });

  it("reports the uptime as a number", () => {
    expect(typeof controller.stats(admin).uptime).toEqual("number");
  });
});

describe("ReportsController", () => {
  let controller: ReportsController;

  beforeEach(async () => {
    controller = (await Injector.createAndResolve(ReportsController, [])).get(ReportsController);
  });

  it("reports the summary for an auditor", () => {
    expect(controller.summary(bob)).toEqual({
      caller: "bob",
      period: "2026-12",
      articles: 2,
      published: 1
    });
  });
});
