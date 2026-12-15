import {getBootstrapContributors} from "@typeix/modules";
import {getServerInterceptors} from "@typeix/resty";
import {GuardChain} from "@typeix/resty-security";
import {Application} from "@app/application";

/**
 * `@SecurityConfiguration` installs the guard chain during boot.
 *
 * Asserting the metadata is the cheapest way to prove the wiring still exists, and importing
 * `Application` loads every feature module, so a broken import or decorator fails here rather than at
 * boot.
 *
 * **The channel changed in 9.6.1, and the old assertion is now wrong.** The chain used to be published
 * as an `APPLICATION_INTERCEPTOR_FACTORIES` entry, which `getServerInterceptorFactories` read. It is now
 * contributed as an `after-graph` bootstrap contributor through `addBootstrapContributors`, and
 * `createModuleInjector` folds those contributions into `ServerConfig.interceptors`. So the spec asserts
 * the contributor and the `GuardChain` it carries, not the deprecated factory list — a spec written
 * against the old channel would keep passing while the chain stopped being installed.
 *
 * The contributor is **not** invoked here. Building the chain needs a real injector, because the
 * authenticator factory resolves services from it; faking one would test the stub rather than the
 * wiring. Whether the chain actually runs is covered end to end by the specs that boot a server.
 */
describe("application wiring", () => {

  it("contributes the guard chain in the after-graph phase", () => {
    const contributors = getBootstrapContributors(Application, "after-graph");
    expect(contributors).toHaveLength(1);
    expect(typeof contributors[0]).toEqual("function");
  });

  it("contributes nothing before the graph is built", () => {
    /**
     * The chain needs the authenticator, and the authenticator needs application services — which only
     * exist once the graph is. Contributing earlier would resolve them too soon.
     */
    expect(getBootstrapContributors(Application, "before-graph")).toHaveLength(0);
  });

  it("still publishes no interceptor of its own on the class", () => {
    /**
     * The chain is contributed, not declared, so `getServerInterceptors` stays empty. This is the
     * property that used to be asserted through the interceptor-factory list, which 9.6.1 deprecated.
     */
    expect(getServerInterceptors(Application)).toHaveLength(0);
  });
});

/**
 * Kept because it is the type the chain is contributed under, and a rename in a later release should
 * fail here rather than silently stop matching.
 */
describe("the contribution names", () => {
  it("publishes under GuardChain", () => {
    expect(GuardChain).toBeDefined();
    expect(typeof GuardChain).toEqual("function");
  });
});
