# Tracing you can see

A starter for `@typeix/resty-observe`, where tracing is one decorator on the root module and every
request produces a span — and where `GET /admin/spans` makes the recorded spans readable, so a
route being "configured for observability" can be told apart from a route that actually emitted one.

The router wraps every request in a server span. Annotating a route handler with `@TracedRequest`
from `@typeix/resty-observe` adds a span at the request-interceptor level; annotating a service
method with `@TracedMethod` adds a nested DI-method-interceptor span around that work. All three
levels share one trace, because nested spans inherit the active request's context. No collector, no
database and no external service are needed to boot or to test.

Requires Node.js `^26.0.0`.

## What it shows

| File | Demonstrates |
|---|---|
| `src/application.ts` | `@ObserveConfiguration({serviceName, version, tracerProvider})` — the whole wire-up |
| `src/modules/telemetry/tracing.ts` | `NodeTracerProvider` + `SimpleSpanProcessor` + `InMemorySpanExporter` (SDK 2 `spanProcessors`) |
| `src/controllers/rest/orders.controller.ts` | `@TracedRequest` on route handlers: span kind, start attributes, result and error attributes |
| `src/modules/orders/orders.service.ts` | `@TracedMethod` on service methods, including a `client` span around the payment gateway; reads args from the `Method` descriptor |
| `src/controllers/rest/traces.controller.ts` | `/admin/spans`, `/admin/reset`, `/admin/health`; `@QuerySchema` with zod |
| `src/modules/telemetry/span-query.ts` | the Standard Schema behind the spans query, also used by resty-swagger |
| `src/modules/telemetry/span-view.ts` | `ReadableSpan` to JSON: `HrTime` tuples, numeric kind/status enums |

## Running it

```bash
npm install
npm start
```

Listens on `8080` (`PORT` overrides). Swagger is at <http://localhost:8080/docs>. No service has to
be started first and no OpenTelemetry collector is required.

## Testing it

Start the server first:

```bash
npm install && npm start     # listens on 8080, Swagger at /docs
```

### Every route

Five declared routes plus the `/docs` UI that `bootstrap.ts` mounts. `GET /docs/openapi.json`
lists five paths, because `/docs` is the document's own endpoint and not one of its entries.

| Route | Case |
|---|---|
| `GET /orders/<id>` | server span + internal `orders.find` (`@TracedRequest`) + nested `orders.lookup` (`@TracedMethod`); 404 when the order is missing |
| `POST /orders` | server span + internal `orders.place` (`@TracedRequest`) + nested client `payments.authorize` (`@TracedMethod`) |
| `GET /admin/health` | service name, telemetry status, exporter kind, finished span count |
| `GET /admin/spans?name=&limit=` | the finished spans, newest first; query validated by zod |
| `POST /admin/reset` | empty the exporter |

Plus `GET /docs`, the Swagger UI.

### The one that matters: a request produces spans

```bash
curl -s -X POST localhost:8080/admin/reset > /dev/null
curl -s localhost:8080/orders/ORD-1
# {"id":"ORD-1","sku":"keyboard","quantity":1,"total":8900,"status":"open"}

curl -s 'localhost:8080/admin/spans?name=HTTP&limit=1'
```

The response is the newest span, rendered as JSON:

```json
{
  "name": "HTTP GET /orders/ORD-1",
  "kind": "server",
  "status": "ok",
  "traceId": "…",
  "spanId": "…",
  "durationMs": 0.4,
  "startTime": "2026-12-14T15:55:00.000Z",
  "attributes": {
    "http.request.method": "GET",
    "http.route": "/orders/ORD-1",
    "url.path": "/orders/ORD-1",
    "typeix.controller": "OrdersController",
    "typeix.handler": "find",
    "http.response.status_code": 200
  },
  "events": []
}
```

`GET /admin/spans?name=orders.find` shows the internal span declared by `@TracedRequest` on the
handler — same request, separate span, with `order.id` from the path parameter and `order.found`
from `resultAttributes`. `GET /admin/spans?name=orders.lookup` shows the nested `@TracedMethod`
span opened by `OrdersService#find`. All three spans share one `traceId`; the lookup's parent is
`orders.find`, whose parent is the server span.

### Placing an order produces three spans

```bash
curl -s -X POST localhost:8080/orders \
  -H 'content-type: application/json' \
  -d '{"sku":"keyboard","quantity":2}'

curl -s 'localhost:8080/admin/spans'
```

| Span | Kind | Source | Attributes |
|---|---|---|---|
| `HTTP POST /orders` | `server` | router global middleware | method, route, controller, handler, response status 200 |
| `orders.place` | `internal` | `@TracedRequest` on the controller | `order.id`, `order.sku`, `order.quantity`, `order.total` |
| `payments.authorize` | `client` | `@TracedMethod` on `OrdersService#authorize` | `payment.provider`, `payment.amount`, `payment.currency`, `payment.authorization` |

`orders.place` is declared on the controller method with `@TracedRequest`:

```ts
@POST("orders")
@TracedRequest("orders.place", {
  resultAttributes: order => ({
    "order.id": order.id,
    "order.sku": order.sku,
    "order.quantity": order.quantity,
    "order.total": order.total
  }),
  errorAttributes: error => ({
    "order.rejected": error instanceof RouterError ? "unknown-sku" : "payment-refused"
  })
})
async place(@Body({ type: OrderInput }) input: OrderInput): Promise<Order> { ... }
```

`payments.authorize` is declared on the service method with `@TracedMethod`, using the `Method`
descriptor's `methodArgs` instead of a request object:

```ts
@TracedMethod("payments.authorize", {
  kind: "client",
  attributes: method => ({
    "payment.provider": "acme-pay",
    "payment.amount": method.methodArgs[0],
    "payment.currency": "EUR"
  }),
  resultAttributes: authorization => ({ "payment.authorization": authorization })
})
private async authorize(amount: number, orderId: string): Promise<string> { ... }
```

The request-level attributes that depend on the **result** use `resultAttributes` because a request
interceptor runs before the body is parsed: `@Body()`/`@Query()` are resolved immediately before the
handler, after every interceptor. `attributes` can still read path parameters, the URL query string
and the headers; `errorAttributes` classifies a thrown failure. A method-interceptor span sees the
arguments directly in `method.methodArgs`.

### A missing order is an error span on both levels

```bash
curl -s -o /dev/null -w "%{http_code}\n" localhost:8080/orders/NOPE   # 404
curl -s 'localhost:8080/admin/spans?name=orders.find'
```

`HTTP GET /orders/NOPE`, `orders.find` and the nested `orders.lookup` all have `"status": "error"`,
a `message`, and an `exception` event with `exception.type` and `exception.message`. Both annotated
spans carry `order.found: false`.

Two framework facts are visible here:

- **The server span carries the response status code on both paths.** Since `@typeix/resty@9.8.0`
  the server span is a global middleware around routing, so `http.response.status_code` is set after
  the terminal operation even when the handler threw — the error span records the exception, an
  error status and the 404 on the wire. (`rc.0` set that attribute only when the handler returned.)
- **A thrown handler error's wire status follows its type.** A `RouterError` keeps its own code
  (the missing order is a 404), while any other thrown error becomes a 500 unless an `@OnError`
  route handles it (the file upload starter has one). The trace is where the actual failure is
  visible.

### A refused payment stops before the order is stored

```bash
curl -s -X POST localhost:8080/orders \
  -H 'content-type: application/json' \
  -d '{"sku":"dock","quantity":5}'
# 500 with message: payment gateway rejected the charge of 64500 cents (limit 50000)

curl -s 'localhost:8080/admin/spans?name=orders.place'
```

`orders.place` has `order.rejected: "payment-refused"`, error status and the exception event; the
nested `payments.authorize` client span has `payment.amount: 64500`, error status and the same
exception. An unknown sku stops earlier: `orders.place` is marked `order.rejected: "unknown-sku"`
and `payments.authorize` is never created. The server span records the same exception; without an
`@OnError` route the wire status is 404 for the unknown sku (`RouterError`) and 500 for the refused
payment (plain `Error`).

### The request asking for spans is traced too

```bash
curl -s localhost:8080/admin/spans > /dev/null
curl -s 'localhost:8080/admin/spans?limit=1'
```

The newest span is the **previous** `/admin/spans` call: its server span ends after its response is
written, so it is not in the page it returned, but it is in the next one. `POST /admin/reset` works
the same way — it clears everything older and leaves its own server span behind:

```bash
curl -s -X POST localhost:8080/admin/reset
curl -s localhost:8080/admin/health
# {"status":"ok","service":"api-observe","telemetry":"openTelemetry","exporter":"in-memory","spans":1}
```

### Query validation comes from the schema

`GET /admin/spans?limit=abc` answers 400 with the zod issues and `statusCode: 400`, because
`@QuerySchema(spanQuerySchema)` validates the raw `URLSearchParams` object before the handler runs.
The same schema is what documents `name` and `limit` on `/admin/spans` in the OpenAPI document — no
`@ApiQuery` is needed.

## How the wiring works

**One decorator.** `@ObserveConfiguration` contributes a provider under the `TELEMETRY` token in the
`after-graph` bootstrap phase, the same hook `@SecurityConfiguration` and `@CachingConfiguration`
use. `Router#requestHandler` looks it up with `getTelemetry(injector)` on every request. With no
provider published, that returns `undefined` and requests behave exactly as before — telemetry is
optional by construction.

**Tracer resolution.** The decorator accepts a `tracer` (wins over everything), a `tracerProvider`
(what this starter passes), an `api` object, or nothing — in which case it tries to
`require("@opentelemetry/api")` lazily and publishes nothing when the package is absent.
`provider.register()` is deliberately not called: it is only needed when other libraries look up
the global OpenTelemetry API.

**In-memory exporter.** `InMemorySpanExporter` keeps finished spans in this process so the admin
routes can read them back. `SimpleSpanProcessor` exports synchronously when a span ends, so the
next request sees the previous one's span without polling. For a real deployment swap the pair for
`BatchSpanProcessor` + an OTLP exporter — that is a change in `src/modules/telemetry/tracing.ts`
and nowhere else.

**OpenTelemetry SDK version notes.** The starter installs `@opentelemetry/sdk-trace-node@^2.12.1`
and is pinned to `@opentelemetry/api@~1.9.0`: the SDK 2.x peer range is `>=1.0.0 <1.10.0`, so a caret
on `api` would resolve 1.10 and fail peer resolution. SDK 2 takes processors in the constructor
(`new NodeTracerProvider({spanProcessors: [...]})`); the older `addSpanProcessor()` method no
longer exists. Also note that SDK 2 reports `startTime`, `endTime` and `duration` as
`[seconds, nanoseconds]` tuples, not `Date`s — `span-view.ts` converts them.

**Annotated spans (`@TracedRequest` and `@TracedMethod`).** Both ship in `@typeix/resty-observe`:

- **`@TracedRequest(name, options)`** is a controller-method decorator that calls
  `addRequestInterceptor` from `@typeix/resty` with `TracedInterceptor`. Resty collects request
  interceptors declared on a controller method in `createRouteHandler` and runs them before the
  handler. `TracedInterceptor.invoke(request)` starts a span on `getTelemetry(request.injector)`,
  awaits `request.handler()`, applies `resultAttributes` or `errorAttributes`, sets the status,
  records the exception on failure and always ends the span in `finally`.
- **`@TracedMethod(name, options)`** is a `@typeix/di` method interceptor (`TracedMethodInterceptor`).
  It wraps any injector-built class method — a controller action or a service method — in a span
  nested under the active request span. The method must be `async` / return a `Promise`; a
  synchronous method is refused at decoration time. Its attribute callbacks receive the `Method`
  descriptor, so `method.methodArgs` exposes the arguments.

Both accept `kind` (`internal` default, `client`, `server`), `attributes` (static record or
function), `resultAttributes` and `errorAttributes`. Every telemetry call is guarded, so a missing
provider, a throwing tracer or a throwing attribute function never changes the method's result or
error.

**Nesting works without `provider.register()`.** `@typeix/router` carries an `AsyncLocalStorage`
context (`runInTelemetrySpan`), and the OpenTelemetry adapter passes the parent context explicitly
as the third argument to `tracer.startSpan`. A `@TracedMethod` span inherits the `@TracedRequest`
span's context and ends up a child of it; the `@TracedRequest` span itself is a child of the server
span. Inspect `span.traceId` / `parentSpanContext` on the recorded spans to see the tree.

**One `@TracedRequest` per method, and it competes with other request interceptors.** In resty,
`InterceptedRequest.handler` is the executor's `invoke`, which runs the final handler directly; the
first interceptor that calls it and returns a defined result ends the chain. `@TracedRequest`
refuses a second decoration on the same method at definition time. For the same reason a global
interceptor that returns a result (such as the security guard chain installed by
`@SecurityConfiguration`) short-circuits controller-level `@TracedRequest` spans — use
`@TracedMethod` for spans that must survive that chain, since DI method interceptors run inside the
handler call, not as a request-interceptor step.

## Notes worth knowing

**`@TracedRequest` runs before the body is parsed.** Request interceptors run before `@Body()` and
`@Query()` are bound, so `attributes` there cannot read the parsed body; use `resultAttributes` or
`errorAttributes`, or move the span into the service as a `@TracedMethod`.

**Response models are registered by `type`, not by a hand-written `$ref`.** `@ApiResponse({type:
Order})` resolves the class through the schema registry, which both adds `Order` to
`components.schemas` and emits the `$ref`. Writing `schema: {$ref: "#/components/schemas/Order"}`
skips registration, leaving a dangling reference that Swagger UI reports as *"Could not resolve
reference ... key not found"*.

**`@ApiProperty({enum})` expects a TypeScript enum object, not an array.** `enum: ["open", "paid"]`
is read with `Object.keys` and the numeric keys are filtered out, producing an empty `enum: []` in
the document. Declaring `enum OrderStatus { OPEN = "open", PAID = "paid" }` and passing
`enum: OrderStatus` produces `{"type":"string","enum":["open","paid"]}`.

**`@Query({type: SomeClass})` is not expanded by the document builder yet.**
`resolveSchema` resolves a class to a `$ref`, while the query inference expects inline
`schema.properties`; the route works at runtime but is skipped in the document with a diagnostic.
`@QuerySchema` with a Standard Schema (zod here) does not have that problem, because
`schemaToJsonSchema` returns the object schema inline. That is why the spans query uses zod.

**The exporter holds every span until reset.** That is fine for an example and for tests; a long
running service should use a batch processor and an exporter that ships spans out of the process.

**Typed statuses live on the span, not in the wire status.** A thrown non-`RouterError` is a 500
on the wire without an `@OnError` route, but the span says `status: "error"` with the exception — a
good reminder that the trace is the authoritative record of what went wrong.

## Tests

```bash
npm test          # 13 specs, 2 suites, no network, no collector
```

`observe-spec.ts` boots the application once and asserts the behaviour over HTTP: the server span
attributes, both `@TracedRequest` spans, both nested `@TracedMethod` spans, the parent/child
`traceId`/`parentSpanContext` nesting, the error cases, the admin listing/reset/health routes, and
that `/admin/spans` documents `name` and `limit` from the schema.

`span-view-spec.ts` covers the view mapping, including the branches a request does not reach: every
span kind and status code.

## Not covered here

An OTLP exporter and a running collector; `@ObserveConfiguration` resolving the global
`@opentelemetry/api` tracer; the `ai.chat`, `ai.complete` and `tool <name>` spans that
`@typeix/resty-ai` emits when a provider is published under the same token; and
`@typeix/resty-observe`'s span attributes for GraphQL routes, which this starter does not mount.
