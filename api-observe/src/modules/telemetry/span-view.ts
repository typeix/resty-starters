import type { ReadableSpan } from "@opentelemetry/sdk-trace-node";

/**
 * One event on a span, as the admin endpoint renders it.
 */
export interface SpanEventView {
  name: string;
  attributes: Record<string, any>;
}

/**
 * A finished span in JSON shape, for `GET /admin/spans`.
 *
 * OpenTelemetry's `ReadableSpan` is not JSON friendly: times are `[seconds, nanoseconds]` tuples,
 * span kind and status are numeric enums, and the span carries SDK internals (`_spanProcessor`,
 * resource, limits). This view is the stable public shape the endpoint returns and the spec asserts.
 */
export interface SpanView {
  name: string;
  kind: string;
  status: string;
  message?: string;
  traceId: string;
  spanId: string;
  durationMs: number;
  startTime: string;
  attributes: Record<string, any>;
  events: Array<SpanEventView>;
}

/**
 * Span kinds as OpenTelemetry numbers them.
 */
const KIND_NAMES: Record<number, string> = {
  0: "internal",
  1: "server",
  2: "client",
  3: "producer",
  4: "consumer"
};

/**
 * Span status codes as OpenTelemetry numbers them.
 */
const STATUS_NAMES: Record<number, string> = {
  0: "unset",
  1: "ok",
  2: "error"
};

/**
 * The response of `GET /admin/spans`.
 */
export interface SpanList {
  total: number;
  returned: number;
  spans: Array<SpanView>;
}

/**
 * Convert an `HrTime` tuple (`[seconds, nanoseconds]`) to milliseconds.
 * @param time the tuple
 */
function hrTimeToMs(time: [number, number]): number {
  return time[0] * 1000 + time[1] / 1e6;
}

/**
 * Render one finished span as the JSON view the admin endpoint returns.
 *
 * The stacktrace attribute on an `exception` event is dropped on purpose: the message is what
 * identifies the failure, and the stack is already in the server log. Keeping it would make every
 * error span dozens of lines long in the HTTP response.
 *
 * @param span the finished OpenTelemetry span
 */
export function toSpanView(span: ReadableSpan): SpanView {
  const context = span.spanContext();
  const status = span.status?.code ?? 0;
  const view: SpanView = {
    name: span.name,
    kind: KIND_NAMES[span.kind] ?? String(span.kind),
    status: STATUS_NAMES[status] ?? "unknown",
    traceId: context.traceId,
    spanId: context.spanId,
    durationMs: Math.round(hrTimeToMs(span.duration) * 1000) / 1000,
    startTime: new Date(hrTimeToMs(span.startTime)).toISOString(),
    attributes: {...span.attributes},
    events: span.events.map(event => {
      const attributes: Record<string, any> = {...event.attributes};
      delete attributes["exception.stacktrace"];
      return { name: event.name, attributes };
    })
  };
  if (typeof span.status?.message === "string" && span.status.message.length > 0) {
    view.message = span.status.message;
  }
  return view;
}
