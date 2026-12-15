/**
 * The middleware chain, which wraps every model of every provider.
 *
 * The ceiling is the interesting one, because it is a **limit** rather than a default:
 * `limits.maxOutputTokens` on `@AIConfiguration` is a default a route option overrides, and this is not.
 * A middleware declared outermost cannot be raised back by one declared after it, because by the time
 * the inner `transformParams` runs the ceiling has already been applied — which is why the chain is an
 * order and not a set.
 *
 * The hooks are called directly rather than through a real model, because what is under test is the
 * transformation and not the SDK's plumbing.
 */

import {timingMiddleware, timingMiddlewareWith, tokenCeiling} from "@app/modules/agents/ai.middleware";

/**
 * `Logger.info` returns the logger, so a stub that returns nothing would not satisfy the type. The
 * return value is irrelevant to the middleware — it logs and moves on — but the signature has to match.
 */
function loggerStub(): any {
  const logger: any = {info: () => logger, warn: () => logger, error: () => logger};
  return logger;
}

describe("the token ceiling", () => {
  it("declares the v4 specification version", () => {
    expect(tokenCeiling.specificationVersion).toBe("v4");
  });

  it("caps a request below the ceiling", async () => {
    const params = await tokenCeiling.transformParams({params: {maxOutputTokens: 100}});
    expect(params.maxOutputTokens).toBe(100);
  });

  it("refuses to raise a request above the ceiling", async () => {
    const params = await tokenCeiling.transformParams({params: {maxOutputTokens: 99999}});
    expect(params.maxOutputTokens).toBe(1024);
  });

  /**
   * A route that declares nothing still gets the ceiling, which is the difference between a default and
   * a limit.
   */
  it("applies to a call that declares no limit at all", async () => {
    const params = await tokenCeiling.transformParams({params: {}});
    expect(params.maxOutputTokens).toBe(1024);
  });

  it("leaves the other settings alone", async () => {
    const params = await tokenCeiling.transformParams({params: {maxOutputTokens: 5000, temperature: 0.2}});
    expect(params.temperature).toBe(0.2);
    expect(params.maxOutputTokens).toBe(1024);
  });
});

describe("the timing middleware", () => {
  it("declares the v4 specification version", () => {
    expect(timingMiddlewareWith(loggerStub()).specificationVersion).toBe("v4");
  });

  /**
   * The exported instance is what `@AIConfiguration` declares. It exists so the chain can be written as
   * a plain array in the configuration literal, where no injector is available to build one.
   */
  it("exports a ready-made instance for the configuration literal", () => {
    expect(timingMiddleware.specificationVersion).toBe("v4");
  });

  it("logs a buffered call with its duration and model", async () => {
    const logged: Array<any> = [];
    const middleware = timingMiddlewareWith({info: (...args: Array<any>) => {
 logged.push(args); 
}} as any);
    await middleware.wrapGenerate({
      doGenerate: async () => ({ok: true}),
      model: {provider: "fake", modelId: "m1"}
    });
    expect(logged).toHaveLength(1);
    expect(logged[0][0]).toMatchObject({model: "fake>m1", kind: "generate"});
    expect(logged[0][0].ms).toBeGreaterThanOrEqual(0);
  });

  /**
   * `doStream()` resolves once the provider has set the call up, before the deltas flow — so what this
   * measures is the time to the **first chunk**, and the field is named for it. Reading it as "how long
   * the generation took" would be wrong.
   */
  it("logs a stream set-up, named for what it measures", async () => {
    const logged: Array<any> = [];
    const middleware = timingMiddlewareWith({info: (...args: Array<any>) => {
 logged.push(args); 
}} as any);
    await middleware.wrapStream({
      doStream: async () => ({ok: true}),
      model: {provider: "fake", modelId: "m1"}
    });
    expect(logged).toHaveLength(1);
    expect(logged[0][0]).toMatchObject({kind: "stream"});
    expect(logged[0][0]).toHaveProperty("msToFirstChunk");
    expect(logged[0][0]).not.toHaveProperty("ms");
  });

  /**
   * A call that throws must still be logged, or the failures are the ones missing from the record. The
   * `finally` is what makes that true, and the error still propagates.
   */
  it("logs a call that fails, and lets the failure through", async () => {
    const logged: Array<any> = [];
    const middleware = timingMiddlewareWith({info: (...args: Array<any>) => {
 logged.push(args); 
}} as any);
    await expect(middleware.wrapGenerate({
      doGenerate: async () => {
        throw new Error("down");
      },
      model: {provider: "fake", modelId: "m1"}
    })).rejects.toThrow("down");
    expect(logged).toHaveLength(1);
  });

  it("survives a model it cannot describe", async () => {
    const logged: Array<any> = [];
    const middleware = timingMiddlewareWith({info: (...args: Array<any>) => {
 logged.push(args); 
}} as any);
    await middleware.wrapGenerate({doGenerate: async () => ({}), model: undefined});
    expect(logged[0][0].model).toBe("?>?");
  });
});

/**
 * The logger the middleware captures. A middleware is a plain object in a configuration literal, so the
 * injector does not build it and it cannot `@Inject()` one.
 */
