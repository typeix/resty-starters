# REST and gRPC in one process

A starter that serves **REST over HTTP and gRPC over its own port** from one typeix application, with
a single module graph behind both.

The point of the example is the sharing. `GreetingService` sits in `shared_providers`, so the REST
controller and both rpcs resolve **the same instance**: a `POST /greetings` and a `Greet` rpc read
and write the same counters, and neither transport duplicates any domain logic.

Requires Node.js `^26.0.0`.

## What it shows

| File | Demonstrates |
|---|---|
| `proto/greeting.proto` | the proto as the source of truth; `optional`, `int64` |
| `src/app.module.ts` | `@GrpcConfiguration` beside `@RootModule`, `shared_providers` as the singleton |
| `src/controllers/grpc/greeting.controller.ts` | `@GrpcController`, `@Unary`, `@GrpcMessage`, `@GrpcMetadataValue`, `GrpcError` |
| `src/controllers/rest/greeting.controller.ts` | a REST controller over the same service, body read from `IncomingMessage` |
| `src/bootstrap.ts` | `pipeServer` then `pipeGrpc` on one graph, `grpcServer`, graceful shutdown |
| `src/test/greeting.controller-spec.ts` | both transports driven through a real `@grpc/grpc-js` client |

## Running it

```bash
npm install
npm run build
npm start
```

REST listens on `8080` (`PORT` overrides) and gRPC on `50051` (`GRPC_PORT` overrides). Swagger is at
<http://localhost:8080/docs>.

```bash
# REST
curl -s -X POST localhost:8080/greetings -H "content-type: application/json" -d "{"name":"ada"}"
# {"message":"Hello, ada — this is greeting number 1","greeted_at":"1796748663916"}

curl -s "localhost:8080/greetings/count?name=ada"
# {"count":1}

# gRPC — `reflection: true` is why grpcurl needs no stubs
grpcurl -plaintext -d "{"name":"ada"}" localhost:50051 greeting.GreetingService/Greet
grpcurl -plaintext -d "{"service":""}" localhost:50051 grpc.health.v1.Health/Check
# {"status":"SERVING"}
grpcurl -plaintext localhost:50051 list
```

The same counter, from either side:

```bash
curl -s -X POST localhost:8080/greetings -H "content-type: application/json" -d "{"name":"ada"}" > /dev/null
grpcurl -plaintext -d "{"name":"ada"}" localhost:50051 greeting.GreetingService/Count
# {"count":"1"}
```

## Tests

```bash
npm test        # 18 specs, both transports on ephemeral ports
npm run test:cov
```

The specs boot the real application and drive it with a genuine `@grpc/grpc-js` client built from
the same proto, so proto loading, discovery, boot validation, the binder, the decoder and the status
mapping are all under test. Nothing is mocked, and both listeners bind port `0` so suites cannot
collide.

## Notes worth knowing

**Order matters.** `pipeServer` first, then `pipeGrpc`. `pipeServer` builds the module injector and
publishes it on the root module; `pipeGrpc` finds it and reuses it, which is what makes the service a
singleton across both transports. A gRPC-only service skips `pipeServer` entirely — `pipeGrpc` builds
the injector itself through `createModuleInjector`, which is why `@typeix/resty` exports it since
9.5.0.

**Two ports, always.** One port cannot serve both protocols, because grpc-js owns the framing.

**`protoPath` resolves from `process.cwd()`**, so the glob is written relative to the package root
(`proto/`, not `src/proto/`).

**Use `grpcServer`, not `new Server()`.** Transport options such as `maxReceiveMessageLength` and
`keepalive` are read by the grpc-js `Server` **constructor**, and `Server` has no `setOptions`.
`pipeGrpc` refuses a configuration whose options cannot reach the server rather than silently
dropping a limit the service believes it has.

**`partialServices` defaults to `false`**, so every rpc declared in the proto needs a handler or the
process fails to boot — a startup error naming the rpc, not a runtime `UNIMPLEMENTED`.

**Reflection needs `@grpc/reflection`**, an optional dependency of `@typeix/resty-grpc`, which is why
it is a devDependency here. Asking for reflection without the package is a boot error naming the
package rather than a module-not-found stack.

**Health is not listed by reflection.** `ReflectionService` indexes the application"s package
definition, while health is registered from its own proto, so `grpcurl list` shows your services but
not `grpc.health.v1.Health`. A probe calls it by name, which needs no discovery.

**A REST body is read from an injected `IncomingMessage`.** `@typeix/resty` exports no `@Body` or
`@Query` decorator — only `@PathParam` — so a bare `body: GreetBody` parameter has nothing to bind to
and the injector fails with `No provider Object on provider undefined`. Query strings come off
`@ResolvedRoute`.

**A `RouterError` status does not reach the wire.** `RouterError` sets `response.statusCode`, but
`Router#requestHandler` then runs a second pass that reports the throw as a 404. The starter keeps
the idiom the other starters use and asserts on the response body instead; see the comment in
`src/test/greeting.controller-spec.ts`.

**`GrpcError` is the error the caller should act on.** It reaches the client with its status and
message intact. Any other throw is treated as a bug: the client gets `UNKNOWN` with the message
replaced, which is what `errorMasking` (default `"status"`) controls.

## Not covered here

The other shapes `@typeix/resty-grpc` supports, for when this starter is enough:
`@ServerStream`, `@ClientStream` and `@BidiStream`, `inferMethods`, per-rpc interceptors,
`@GrpcDeadline` cancellation, per-call `providers`, and the `@SecurityConfiguration` bridge that
applies one rule list to both ports. See the package README in the typeix monorepo.
