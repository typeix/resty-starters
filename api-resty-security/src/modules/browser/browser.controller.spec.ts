import {BROWSER_ORIGINS} from "@app/browser-policy";
import {BrowserController} from "@app/modules/browser/browser.controller";
import {CSRF_TOKEN_HEADER, CsrfGuard} from "@app/modules/browser/csrf.guard";

/**
 * The controller itself holds no policy — every assertion below is either "the
 * guard ran first" or "the response shape is stable". The guard's behaviour is
 * covered in `csrf.guard.spec.ts`, and the wiring end to end in the e2e suite.
 */
describe("BrowserController", () => {
  let controller: BrowserController;
  let guard: {apply: jest.Mock};

  beforeEach(() => {
    guard = {apply: jest.fn()};
    controller = new BrowserController();
    controller.csrf = <CsrfGuard><unknown>guard;
  });

  it("applies the guard before describing the page", () => {
    controller.page();
    expect(guard.apply).toHaveBeenCalledTimes(1);
  });

  it("describes the token contract the guard applies", () => {
    expect(controller.page()).toEqual({
      message: "browser page",
      cookie: "csrf",
      header: CSRF_TOKEN_HEADER,
      origins: BROWSER_ORIGINS,
      next: `POST /browser/submit with the cookie and a matching ${CSRF_TOKEN_HEADER} header`
    });
  });

  it("publishes the same origins the policy allows", () => {
    expect(controller.page().origins).toBe(BROWSER_ORIGINS);
  });

  it("applies the guard before acknowledging a submit", () => {
    controller.submit();
    expect(guard.apply).toHaveBeenCalledTimes(1);
  });

  it("carries no security logic in the guarded handler", () => {
    expect(controller.submit()).toEqual({
      message: "accepted",
      note: "the CSRF check passed, the handler did no security work"
    });
  });
});
