import { Controller, GET, getTelemetry, Inject, Injector, POST, QuerySchema } from "@typeix/resty";
import { ApiOperation, ApiResponse, ApiTags } from "@typeix/resty-swagger";
import { spanExporter, SERVICE_NAME } from "@app/modules/telemetry/tracing";
import { SpanList, toSpanView } from "@app/modules/telemetry/span-view";
import { spanQuerySchema, SpanQuery } from "@app/modules/telemetry/span-query";

/**
 * The recorded spans, made visible without an external collector.
 *
 * The in-memory exporter collects everything the router and the services emit; these routes read
 * it back. This is why the other controller can be believed: a route can be "instrumented" and
 * still produce no span, and `/admin/spans` is the check that it did — the same role `/admin/reads`
 * plays for the cache starter.
 */
@ApiTags("traces")
@Controller({ path: "/admin" })
export class TracesController {

  /**
   * The per-request injector, which is what `getTelemetry` walks up to reach the shared provider.
   */
  @Inject() private readonly injector: Injector;

  @GET("health")
  @ApiOperation({
    summary: "Liveness, and whether a telemetry provider is published",
    description: "Reports the service name, the exporter kind and the number of finished spans. " +
      "The request asking is itself traced, and its span finishes after the response is written, so " +
      "it is not counted here."
  })
  @ApiResponse({
    status: 200,
    description: "the tracing status",
    schema: {
      type: "object",
      properties: {
        status: { type: "string" },
        service: { type: "string" },
        telemetry: { type: "string" },
        exporter: { type: "string" },
        spans: { type: "number" }
      }
    }
  })
  async health(): Promise<{ status: string; service: string; telemetry: string; exporter: string; spans: number }> {
    return {
      status: "ok",
      service: SERVICE_NAME,
      /**
       * `getTelemetry` is the same optional lookup the router uses. It answers `openTelemetry` here
       * because `@ObserveConfiguration` published the provider; without the decorator it would be
       * `absent` and the application would still serve every route.
       */
      telemetry: getTelemetry(this.injector) === undefined ? "absent" : "openTelemetry",
      exporter: "in-memory",
      spans: spanExporter.getFinishedSpans().length
    };
  }

  @GET("spans")
  @ApiOperation({
    summary: "The finished spans, newest first",
    description: "Reads the in-memory exporter. `@QuerySchema(spanQuerySchema)` validates `name` " +
      "(a substring filter) and `limit` (a positive integer, default 50) and lets resty-swagger " +
      "derive the query parameters from the same schema, so no `@ApiQuery` is needed. The request " +
      "asking for spans is itself traced; its own server span ends after the response, so it " +
      "appears on the next call rather than on this one."
  })
  @ApiResponse({
    status: 200,
    description: "the recorded spans",
    schema: {
      type: "object",
      properties: {
        total: { type: "number" },
        returned: { type: "number" },
        spans: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string" },
              kind: { type: "string" },
              status: { type: "string" },
              message: { type: "string", nullable: true },
              traceId: { type: "string" },
              spanId: { type: "string" },
              durationMs: { type: "number" },
              startTime: { type: "string" },
              attributes: { type: "object" },
              events: { type: "array", items: { type: "object" } }
            }
          }
        }
      }
    }
  })
  async spans(@QuerySchema(spanQuerySchema) query: SpanQuery): Promise<SpanList> {
    const all = spanExporter.getFinishedSpans();
    const filter = query.name !== undefined && query.name.length > 0 ? query.name : undefined;
    const limit = query.limit ?? 50;
    const matched = all
      .filter(span => filter === undefined || span.name.includes(filter))
      .map(toSpanView)
      .reverse();
    const page = matched.slice(0, limit);
    return { total: all.length, returned: page.length, spans: page };
  }

  @POST("reset")
  @ApiOperation({
    summary: "Forget the recorded spans, so a caller can assert on deltas",
    description: "Calls `reset()` on the in-memory exporter. Spans only — the application keeps " +
      "tracing. This request is itself traced, so its own server span is recorded after the reset " +
      "has run and is the one span left behind."
  })
  @ApiResponse({ status: 200, description: "reset" })
  async reset(): Promise<{ reset: boolean }> {
    spanExporter.reset();
    return { reset: true };
  }
}
