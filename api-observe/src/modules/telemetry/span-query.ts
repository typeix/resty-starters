import { z } from "zod";

/**
 * The query string of `GET /admin/spans`, as a Standard Schema.
 *
 * `@QuerySchema` from resty validates the raw `URLSearchParams` object with this schema and delivers
 * the parsed result, so `limit` reaches the handler as a number and a bad value is a 400 instead of
 * a silently ignored filter. The same schema lets `@typeix/resty-swagger` expand the object into one
 * documented query parameter per property — with `@Query({type: SpanQuery})` a class resolves to a
 * `$ref`, which the query inference cannot expand.
 *
 * `z.coerce.number()` is what turns the string `"1"` from `URLSearchParams` into `1`.
 */
export const spanQuerySchema = z.object({
  name: z.string().optional(),
  limit: z.coerce.number().int().positive().optional()
});

/**
 * The parsed query object the handler receives.
 */
export type SpanQuery = z.infer<typeof spanQuerySchema>;
