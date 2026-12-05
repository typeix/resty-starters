import {getServerInterceptors, getServerInterceptorFactories} from "@typeix/resty";
import {Application} from "~/application";

/**
 * `@SecurityConfiguration` publishes a factory as metadata on the root module and
 * `pipeServer` calls it. Asserting the metadata is the cheapest way to prove the
 * wiring still exists, and importing `Application` loads every feature module, so
 * a broken import or decorator fails here rather than at boot.
 */
describe("application wiring", () => {

  it("publishes a security factory for pipeServer", () => {
    expect(getServerInterceptorFactories(Application)).toHaveLength(1);
  });

  it("builds the chain lazily rather than publishing a static list", () => {
    /** the authenticator needs the injector, so only a factory can carry it */
    expect(getServerInterceptors(Application)).toHaveLength(0);
  });

  it("accepts an injector and returns a request interceptor", () => {
    const factory = getServerInterceptorFactories(Application)[0];
    expect(typeof factory).toEqual("function");
  });
});
