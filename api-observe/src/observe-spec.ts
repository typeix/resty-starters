import { createServer } from "http";
import { SpanKind, SpanStatusCode } from "@opentelemetry/api";
import type { ReadableSpan } from "@opentelemetry/sdk-trace-node";
import { pipeServer } from "@typeix/resty";
import { pipeSwagger } from "@typeix/resty-swagger";
import { Application } from "@app/application";
import { spanExporter } from "@app/modules/telemetry/tracing";

/**
 * The tracing behaviour, asserted over HTTP so the decorator, the router and the admin routes are
 * all in the path.
 *
 * **One process boots the application once.** `pipeServer` stores the module injector on the root
 * module class, and a second boot throws, so every case here shares one `Application` and clears
 * the in-memory exporter between cases instead of rebuilding the graph.
 */
describe("api-observe", () => {

  let port: number;
  let http: ReturnType<typeof createServer>;
  let injector: any;

  beforeAll(async () => {
    http = createServer();
    injector = await pipeServer(http, Application);
    await pipeSwagger(http, Application);
    await new Promise<void>(resolve => http.listen(0, "127.0.0.1", resolve));
    port = (http.address() as any).port;
  });

  beforeEach(() => {
    /**
     * Reset the exporter directly rather than through `POST /admin/reset`: the reset request is
     * itself traced, and its span would be the one span left behind in every case.
     */
    spanExporter.reset();
  });

  afterAll(async () => {
    /**
     * Both halves have to go. The listener is the obvious handle; the injector is the one that
     * would otherwise keep jest alive, which is why a spec that only closes the server still hangs.
     */
    await new Promise<void>(resolve => http.close(() => resolve()));
    await injector?.destroy?.();
  });

  /**
   * One request, answered as parsed JSON. `body` is sent as JSON when present.
   */
  async function request(path: string, method = "GET", body?: any): Promise<{ status: number; body: any }> {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const text = await response.text();
    let parsed: any;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
    return { status: response.status, body: parsed };
  }

  /** the spans the exporter has recorded so far */
  function finished(): Array<ReadableSpan> {
    return spanExporter.getFinishedSpans();
  }

  /**
   * The one recorded span with this exact name. `toSpanView` and the OTel SDK both keep the name
   * verbatim, so an exact match is unambiguous in this suite.
   */
  function spanNamed(name: string): ReadableSpan {
    const span = finished().find(item => item.name === name);
    expect(span).toBeDefined();
    return span;
  }

  /** the attributes of the `exception` event recorded by `recordException` */
  function exceptionOf(span: ReadableSpan): Record<string, any> {
    return span.events.find(event => event.name === "exception")?.attributes;
  }

  /**
   * Assert that `child` is a nested span of `parent`: same trace, and the child's parent context
   * carries the parent's span id. Since `9.8.0` spans started through the `Telemetry` contract
   * nest through the framework's async context, so one request is a single trace with a tree.
   */
  function expectNested(child: ReadableSpan, parent: ReadableSpan): void {
    expect(child.spanContext().traceId).toBe(parent.spanContext().traceId);
    expect(child.parentSpanContext?.spanId).toBe(parent.spanContext().spanId);
  }

  it("should trace a request with a server span, a TracedRequest span and a nested TracedMethod span", async () => {
    const response = await request("/orders/ORD-1");
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ id: "ORD-1", sku: "keyboard", total: 8900, status: "open" });

    const server = spanNamed("HTTP GET /orders/ORD-1");
    expect(server.kind).toBe(SpanKind.SERVER);
    expect(server.attributes).toMatchObject({
      "http.request.method": "GET",
      "http.route": "/orders/ORD-1",
      "url.path": "/orders/ORD-1",
      "typeix.controller": "OrdersController",
      "typeix.handler": "find",
      "http.response.status_code": 200
    });
    expect(server.status.code).toBe(SpanStatusCode.OK);

    /**
     * `orders.find` is the span declared by `@TracedRequest` on the controller method. It is an
     * **internal** span, not another server span — the router owns the server span only.
     */
    const find = spanNamed("orders.find");
    expect(find.kind).toBe(SpanKind.INTERNAL);
    expect(find.attributes).toMatchObject({ "order.id": "ORD-1", "order.found": true });
    expect(find.status.code).toBe(SpanStatusCode.OK);
    expectNested(find, server);

    /**
     * `orders.lookup` is the span declared by `@TracedMethod` on `OrdersService#find`. It is a DI
     * method interceptor span, nested under the `@TracedRequest` span.
     */
    const lookup = spanNamed("orders.lookup");
    expect(lookup.kind).toBe(SpanKind.INTERNAL);
    expect(lookup.attributes).toMatchObject({ "order.id": "ORD-1", "order.found": true });
    expect(lookup.status.code).toBe(SpanStatusCode.OK);
    expectNested(lookup, find);

    expect(finished()).toHaveLength(3);
  });

  it("should record a TracedRequest span and a nested TracedMethod client span around placing an order", async () => {
    const placed = await request("/orders", "POST", { sku: "keyboard", quantity: 2 });
    expect(placed.status).toBe(200);
    expect(placed.body).toMatchObject({ sku: "keyboard", quantity: 2, total: 17800, status: "paid" });
    expect(placed.body.id).toMatch(/^ORD-\d+$/);

    const server = spanNamed("HTTP POST /orders");
    expect(server.kind).toBe(SpanKind.SERVER);
    expect(server.attributes).toMatchObject({
      "http.request.method": "POST",
      "http.route": "/orders",
      "typeix.controller": "OrdersController",
      "typeix.handler": "place",
      "http.response.status_code": 200
    });
    expect(server.status.code).toBe(SpanStatusCode.OK);

    /**
     * The body is not parsed when the interceptor starts the span, so results are recorded through
     * `resultAttributes` after the handler returned.
     */
    const place = spanNamed("orders.place");
    expect(place.kind).toBe(SpanKind.INTERNAL);
    expect(place.attributes).toMatchObject({
      "order.id": placed.body.id,
      "order.sku": "keyboard",
      "order.quantity": 2,
      "order.total": 17800
    });
    expect(place.status.code).toBe(SpanStatusCode.OK);
    expect(place.events).toEqual([]);
    expectNested(place, server);

    /**
     * `payments.authorize` is the `client` span declared by `@TracedMethod` on the service's
     * private `authorize` method. The method interceptor's argument hook sees the amount and the
     * order id; the authorization string comes from the method result.
     */
    const payment = spanNamed("payments.authorize");
    expect(payment.kind).toBe(SpanKind.CLIENT);
    expect(payment.attributes).toMatchObject({
      "payment.provider": "acme-pay",
      "payment.amount": 17800,
      "payment.currency": "EUR",
      "payment.authorization": `AUTH-${placed.body.id}`
    });
    expect(payment.status.code).toBe(SpanStatusCode.OK);
    expectNested(payment, place);

    expect(finished()).toHaveLength(3);
  });

  it("should record a missing order as an error on both the server and the annotated span", async () => {
    const response = await request("/orders/NOPE");
    expect(response.status).toBe(404);

    const server = spanNamed("HTTP GET /orders/NOPE");
    expect(server.status.code).toBe(SpanStatusCode.ERROR);
    expect(server.status.message).toContain("Order NOPE does not exist");
    expect(exceptionOf(server)["exception.message"]).toContain("Order NOPE does not exist");
    /**
     * Since 9.8.0 the server span is a global middleware that runs around routing and
     * records the response status code after the terminal operation, so the error path carries
     * `http.response.status_code` too (it did not in rc.0).
     */
    expect(server.attributes["http.response.status_code"]).toBe(404);

    const find = spanNamed("orders.find");
    expect(find.status.code).toBe(SpanStatusCode.ERROR);
    expect(find.attributes).toMatchObject({ "order.id": "NOPE", "order.found": false });
    expect(exceptionOf(find)["exception.message"]).toContain("Order NOPE does not exist");
    expectNested(find, server);

    const lookup = spanNamed("orders.lookup");
    expect(lookup.status.code).toBe(SpanStatusCode.ERROR);
    expect(lookup.attributes).toMatchObject({ "order.id": "NOPE", "order.found": false });
    expect(exceptionOf(lookup)["exception.message"]).toContain("Order NOPE does not exist");
    expectNested(lookup, find);
  });

  it("should record the gateway failure on the annotated span and the server span", async () => {
    const response = await request("/orders", "POST", { sku: "dock", quantity: 5 });
    /**
     * A thrown non-`RouterError` is reported as 500 by the router's error pass (an `@OnError` route
     * would map the code); the trace is where the real failure is visible.
     */
    expect(response.status).toBe(500);
    expect(response.body.message).toContain("payment gateway rejected the charge of 64500");

    const place = spanNamed("orders.place");
    expect(place.status.code).toBe(SpanStatusCode.ERROR);
    expect(place.attributes).toMatchObject({ "order.rejected": "payment-refused" });
    expect(place.attributes["order.id"]).toBeUndefined();
    expect(exceptionOf(place)["exception.message"]).toContain("payment gateway rejected the charge of 64500");

    const payment = spanNamed("payments.authorize");
    expect(payment.kind).toBe(SpanKind.CLIENT);
    expect(payment.attributes).toMatchObject({ "payment.amount": 64500, "payment.currency": "EUR" });
    expect(payment.attributes["payment.authorization"]).toBeUndefined();
    expect(payment.status.code).toBe(SpanStatusCode.ERROR);
    expect(exceptionOf(payment)["exception.message"]).toContain("payment gateway rejected the charge of 64500");
    expectNested(payment, place);

    const server = spanNamed("HTTP POST /orders");
    expect(server.status.code).toBe(SpanStatusCode.ERROR);
    expect(server.status.message).toContain("payment gateway rejected the charge of 64500");
    expectNested(place, server);
  });

  it("should classify an unknown sku before the order is stored", async () => {
    const response = await request("/orders", "POST", { sku: "unknown" });
    expect(response.status).toBe(404);
    expect(response.body.message).toContain("Unknown sku unknown");

    const place = spanNamed("orders.place");
    expect(place.attributes).toMatchObject({ "order.rejected": "unknown-sku" });
    expect(place.status.code).toBe(SpanStatusCode.ERROR);
    expect(exceptionOf(place)["exception.message"]).toContain("Unknown sku unknown");
    expect(finished().some(span => span.name === "payments.authorize")).toBe(false);
    expect(finished()).toHaveLength(2);
  });

  it("should expose the recorded spans over HTTP, newest first and filtered by name", async () => {
    const placed = await request("/orders", "POST", { sku: "monitor", quantity: 1 });
    expect(placed.status).toBe(200);

    const filtered = await request("/admin/spans?name=orders.place&limit=1");
    expect(filtered.status).toBe(200);
    expect(filtered.body).toMatchObject({ total: 3, returned: 1 });
    expect(filtered.body.spans).toHaveLength(1);
    const view = filtered.body.spans[0];
    expect(view).toMatchObject({
      name: "orders.place",
      kind: "internal",
      status: "ok",
      attributes: {
        "order.id": placed.body.id,
        "order.sku": "monitor",
        "order.quantity": 1,
        "order.total": 24900
      }
    });
    expect(typeof view.durationMs).toBe("number");
    expect(Number.isNaN(Date.parse(view.startTime))).toBe(false);
    expect(view.events).toEqual([]);

    /**
     * The listing call itself was traced too, and its span finished after its response — so the
     * next listing sees it as the newest span, and `limit` caps what comes back.
     */
    const next = await request("/admin/spans?limit=1");
    expect(next.body.total).toBe(4);
    expect(next.body.returned).toBe(1);
    expect(next.body.spans[0].name).toBe("HTTP GET /admin/spans");
  });

  it("should expose an error span with its status and exception over HTTP", async () => {
    await request("/orders/NOPE");
    const listed = await request("/admin/spans?name=orders.find");
    const span = listed.body.spans.find((item: any) => item.name === "orders.find");
    expect(span).toMatchObject({
      name: "orders.find",
      kind: "internal",
      status: "error",
      message: "Order NOPE does not exist",
      attributes: { "order.id": "NOPE", "order.found": false }
    });
    expect(span.events).toEqual([
      {
        name: "exception",
        attributes: { "exception.type": "404", "exception.message": "Order NOPE does not exist" }
      }
    ]);
  });

  it("should reject a query that does not satisfy the Standard Schema with 400", async () => {
    const listed = await request("/admin/spans?limit=abc");
    expect(listed.status).toBe(400);
    expect(listed.body.statusCode).toBe(400);
    expect(listed.body.message).toContain("limit");
    expect(Array.isArray(listed.body.issues)).toBe(true);
  });

  it("should report the service, exporter and span count on health", async () => {
    /**
     * `spans` is 0 even though the health request is already traced: its own server span has not
     * ended while the handler runs.
     */
    const health = await request("/admin/health");
    expect(health.status).toBe(200);
    expect(health.body).toEqual({
      status: "ok",
      service: "api-observe",
      telemetry: "openTelemetry",
      exporter: "in-memory",
      spans: 0
    });
  });

  it("should clear the exported spans on reset", async () => {
    await request("/orders/ORD-1");
    expect(finished().length).toBeGreaterThan(0);

    const reset = await request("/admin/reset", "POST");
    expect(reset.status).toBe(200);
    expect(reset.body).toEqual({ reset: true });

    /**
     * The reset ran inside its own request, so once that response is out its server span ends and
     * is the one span left behind — which proves the reset removed everything older.
     */
    await new Promise<void>(resolve => setImmediate(resolve));
    expect(finished().map(span => span.name)).toEqual(["HTTP POST /admin/reset"]);
  });

  it("should document every route and infer the span query parameters", async () => {
    const response = await request("/docs/openapi.json");
    expect(response.status).toBe(200);
    const document = response.body;
    expect(Object.keys(document.paths).sort()).toEqual([
      "/admin/health", "/admin/reset", "/admin/spans", "/orders", "/orders/{id}"
    ]);
    /**
     * `name` and `limit` come from `@QuerySchema(spanQuerySchema)`: resty-swagger converts the
     * Standard Schema into inline query parameters without any `@ApiQuery`.
     */
    const parameters = document.paths["/admin/spans"].get.parameters;
    expect(parameters.map((item: any) => item.name).sort()).toEqual(["limit", "name"]);
    expect(parameters.every((item: any) => item.in === "query")).toBe(true);

    /**
     * `@ApiResponse({type: Order})` registers the model and emits the `$ref`; a hand-written
     * `schema: {$ref: ...}` skips the registry and leaves a dangling reference Swagger UI reports
     * as "Could not resolve reference". Every ref in the document must resolve.
     */
    expect(Object.keys(document.components.schemas).sort()).toEqual(["ErrorResponse", "Order", "OrderInput"]);
    const refs: Array<string> = [];
    const collect = (value: any): void => {
      if (Array.isArray(value)) {
        value.forEach(collect);
      } else if (value !== null && typeof value === "object") {
        if (typeof value.$ref === "string") {
          refs.push(value.$ref);
        }
        Object.values(value).forEach(collect);
      }
    };
    collect(document.paths);
    expect(refs.length).toBeGreaterThan(0);
    for (const ref of refs) {
      expect(ref.startsWith("#/components/schemas/")).toBe(true);
      expect(document.components.schemas[ref.slice("#/components/schemas/".length)]).toBeDefined();
    }
  });
});
