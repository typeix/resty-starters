import { SpanKind, SpanStatusCode } from "@opentelemetry/api";
import { toSpanView } from "@app/modules/telemetry/span-view";

/**
 * A fake finished span carrying the fields `toSpanView` reads. The real shape comes from the
 * OpenTelemetry SDK and is asserted over HTTP in `observe-spec.ts`; this unit spec covers the
 * mapping branches that a single request never reaches — every kind, every status code and the
 * stacktrace stripping on an exception event.
 */
function fakeSpan(overrides: any = {}): any {
  return {
    name: "HTTP GET /orders/ORD-1",
    kind: SpanKind.SERVER,
    status: { code: SpanStatusCode.OK },
    spanContext: () => ({ traceId: "trace-1", spanId: "span-1" }),
    duration: [0, 1234567],
    startTime: [1700000000, 500000000],
    attributes: { "http.request.method": "GET" },
    events: [],
    ...overrides
  };
}

describe("toSpanView", () => {

  it("should map the SDK span into a JSON friendly view", () => {
    const span = fakeSpan({
      status: { code: SpanStatusCode.ERROR, message: "boom" },
      events: [{
        name: "exception",
        attributes: {
          "exception.type": "Error",
          "exception.message": "boom",
          "exception.stacktrace": "Error: boom\n    at somewhere"
        }
      }]
    });

    expect(toSpanView(span)).toEqual({
      name: "HTTP GET /orders/ORD-1",
      kind: "server",
      status: "error",
      message: "boom",
      traceId: "trace-1",
      spanId: "span-1",
      durationMs: 1.235,
      startTime: new Date(1700000000500).toISOString(),
      attributes: { "http.request.method": "GET" },
      events: [{ name: "exception", attributes: { "exception.type": "Error", "exception.message": "boom" } }]
    });
  });

  it("should map every span kind and status code, and omit an empty message", () => {
    expect(toSpanView(fakeSpan({ kind: SpanKind.INTERNAL })).kind).toBe("internal");
    expect(toSpanView(fakeSpan({ kind: SpanKind.CLIENT })).kind).toBe("client");
    expect(toSpanView(fakeSpan({ kind: SpanKind.PRODUCER })).kind).toBe("producer");
    expect(toSpanView(fakeSpan({ kind: SpanKind.CONSUMER })).kind).toBe("consumer");
    expect(toSpanView(fakeSpan({ kind: 99 })).kind).toBe("99");

    expect(toSpanView(fakeSpan({ status: { code: SpanStatusCode.UNSET } })).status).toBe("unset");
    expect(toSpanView(fakeSpan({ status: { code: 99 } })).status).toBe("unknown");
    expect(toSpanView(fakeSpan({ status: { code: SpanStatusCode.OK, message: "" } })).message).toBeUndefined();
  });
});
