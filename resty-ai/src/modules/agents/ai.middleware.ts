/**
 * SDK middlewares wrapped around **every** model of **every** provider.
 *
 * `@AIConfiguration({middleware})` hands the chain to the SDK provider registry, and the registry
 * applies it once per model id. There is no second place to configure it, so a route, an
 * `@AIModel()` parameter and the engine all get it — they resolve their model through the registry.
 *
 * Two things about the chain that are easy to get wrong:
 *
 * - **It is an order, not a set.** The first middleware transforms first and the last sits directly
 *   around the model, so each `transformParams` sees the output of the one before it. That is why
 *   `pipeAI` *concatenates* an explicit argument onto the declared chain rather than replacing it.
 * - **A middleware cannot see the request.** The objects come from the configuration literal and are
 *   built once at boot, and the hooks receive nothing but the call. A per request concern belongs in
 *   a tool, an interceptor or `@AiContext()`. These two therefore ceiling and log — they cannot
 *   attribute, and attribution is what the Mongo ledger is for.
 *
 * `doGenerate()` and `doStream()` take no argument: the parameters are already bound.
 */

import {Logger} from "@typeix/resty";

/**
 * The hard ceiling, in tokens.
 *
 * A route may ask for fewer. It cannot ask for more, which is the difference between a default and a
 * limit — `limits.maxOutputTokens` on `@AIConfiguration` is a default that a route option overrides,
 * and this is not.
 */
const TOKEN_CEILING = 1024;

/**
 * Refuse to generate more than the ceiling.
 *
 * `transformParams` runs before every call, buffered or streamed, so one middleware covers both.
 */
export const tokenCeiling = {
  specificationVersion: "v4",
  transformParams: async ({params}: any): Promise<any> => ({
    ...params,
    maxOutputTokens: Math.min(params.maxOutputTokens ?? TOKEN_CEILING, TOKEN_CEILING)
  })
};

/**
 * What every call cost, by model.
 *
 * `wrapStream` measures the time to the **first chunk**, not to the end of the generation:
 * `doStream()` resolves once the provider has set the call up, before the deltas flow. Reading it as
 * "how long the generation took" would be wrong, and the field is named accordingly.
 *
 * The logger is captured at module load rather than injected, because a middleware is a plain object in
 * a configuration literal and the injector does not build it. `@AIConfiguration` is evaluated before any
 * injector exists, so the only logger available here is one this file owns.
 */
/**
 * Build the timing middleware around a logger.
 *
 * @param logger where the durations go
 */
export function timingMiddlewareWith(logger: Logger): any {
  const elapsed = (model: any): string => `${model?.provider ?? "?"}>${model?.modelId ?? "?"}`;
  return {
    specificationVersion: "v4",
    wrapGenerate: async ({doGenerate, model}: any): Promise<any> => {
      const started = Date.now();
      try {
        return await doGenerate();
      } finally {
        logger.info({model: elapsed(model), ms: Date.now() - started, kind: "generate"}, "ai call");
      }
    },
    wrapStream: async ({doStream, model}: any): Promise<any> => {
      const started = Date.now();
      try {
        return await doStream();
      } finally {
        logger.info({
          model: elapsed(model),
          msToFirstChunk: Date.now() - started,
          kind: "stream"
        }, "ai stream set up");
      }
    }
  };
}

export const timingMiddleware = timingMiddlewareWith(new Logger({options: {level: "info"}}));
