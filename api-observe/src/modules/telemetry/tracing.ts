import { InMemorySpanExporter, NodeTracerProvider, SimpleSpanProcessor } from "@opentelemetry/sdk-trace-node";

/**
 * The service name handed to `@ObserveConfiguration`, and therefore the tracer name used for every
 * span this process creates.
 */
export const SERVICE_NAME = "api-observe";

/**
 * Version passed to `getTracer` and recorded on each span's instrumentation scope.
 */
export const SERVICE_VERSION = "1.0.0";

/**
 * The in-process span collector behind `GET /admin/spans`.
 *
 * `InMemorySpanExporter` keeps finished spans in an array in this process and is meant for tests and
 * examples; a real deployment swaps it for an OTLP or console exporter. Keeping it here makes the
 * tracing **observable over HTTP without an external collector**: `GET /admin/spans` reads what the
 * router recorded, which is what lets the suite assert that a span was created and what it carries.
 *
 * It holds references until `reset()` is called, so the admin reset route exists to bound memory
 * and to give tests a clean slate.
 */
export const spanExporter = new InMemorySpanExporter();

/**
 * The tracer provider the application publishes to `@typeix/resty-observe`.
 *
 * `SimpleSpanProcessor` exports every span **synchronously when it ends**, so by the time the next
 * HTTP request arrives the previous request's span is already in `spanExporter`. A
 * `BatchSpanProcessor` would be the production choice, but it flushes on a timer and a test reading
 * `/admin/spans` right after a request would race it.
 *
 * The SDK is version 2, where processors are passed to the constructor as `spanProcessors`; the
 * older `addSpanProcessor()` method no longer exists. `provider.register()` is deliberately not
 * called: `@ObserveConfiguration` resolves a tracer straight from the provider, and registering
 * would only be needed for libraries that look up the global OpenTelemetry API.
 */
export const tracerProvider = new NodeTracerProvider({
  spanProcessors: [new SimpleSpanProcessor(spanExporter)]
});
