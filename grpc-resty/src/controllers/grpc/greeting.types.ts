/**
 * Wire types for the greeting proto.
 *
 * The `.proto` file is the source of truth; these interfaces exist so a controller can be typed
 * without a code-generation step. `@typeix/resty-grpc` does not read them — the binder hands over
 * whatever the decoder produced — so they must be kept in step with `proto/greeting.proto` by hand.
 *
 * Two conventions to notice, both loader defaults rather than free choices:
 *
 * - `keepCase: true` keeps the proto's field names, so `greeted_at` stays `greeted_at` here rather
 *   than becoming `greetedAt`.
 * - `longs: String` makes `int64` a `string` in TypeScript, because a `Long` object serializes to
 *   `{low, high, unsigned}` in JSON, which no client expects.
 */

/**
 * Request of `greeting.GreetingService/Greet`.
 */
export interface GreetRequest {
  /**
   * Who is being greeted.
   */
  name: string;
  /**
   * Optional locale tag. Declared `optional` in the proto, so it is absent rather than empty.
   */
  locale?: string;
}

/**
 * Reply of `greeting.GreetingService/Greet`.
 */
export interface GreetReply {
  /**
   * The rendered greeting.
   */
  message: string;
  /**
   * Epoch milliseconds the greeting was rendered at, as a string.
   */
  greeted_at: string;
}

/**
 * Request of `greeting.GreetingService/Count`.
 */
export interface CountRequest {
  /**
   * The name to count.
   */
  name: string;
}

/**
 * Reply of `greeting.GreetingService/Count`.
 */
export interface CountReply {
  /**
   * How many times the name has been greeted.
   */
  count: number;
}
