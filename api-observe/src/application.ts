import { RootModule } from "@typeix/resty";
import { ObserveConfiguration } from "@typeix/resty-observe";
import { OrdersController } from "@app/controllers/rest/orders.controller";
import { TracesController } from "@app/controllers/rest/traces.controller";
import { OrdersService } from "@app/modules/orders/orders.service";
import { SERVICE_NAME, SERVICE_VERSION, tracerProvider } from "@app/modules/telemetry/tracing";

/**
 * The whole telemetry wiring: one decorator on the root module.
 *
 * **There is no pipe and no router option.** `@ObserveConfiguration` contributes a provider under
 * the `TELEMETRY` token during the `after-graph` bootstrap phase, the way `@SecurityConfiguration`
 * installs the guard chain. From then on `Router#requestHandler` calls `getTelemetry(injector)` on
 * every request and creates a server span named `HTTP <METHOD> <path>` with the route attributes;
 * if no provider had been published, that call returns `undefined` and the request path is a no-op.
 *
 * **The provider is passed explicitly rather than resolved through `@opentelemetry/api`.** The
 * decorator accepts a `tracer`, a `tracerProvider` (this case) or an `api`; without any of them it
 * tries to `require("@opentelemetry/api")` lazily and, if that fails, publishes nothing instead of
 * failing the boot. Passing the provider here makes the example self-contained and keeps the tracer
 * in this process's `spanExporter` where `GET /admin/spans` can read it.
 *
 * **`tracerProvider` is a module-level constant, not built inside `bootstrap`.** The decorator is a
 * class decorator evaluated when this module is imported and it snapshots its config right then —
 * before any async boot step runs. That is also why `tracing.ts` creates the exporter and provider
 * at import time.
 */
@ObserveConfiguration({
  serviceName: SERVICE_NAME,
  version: SERVICE_VERSION,
  tracerProvider
})
@RootModule({
  /**
   * `OrdersService` is an ordinary module provider: only `OrdersController` injects it. The service
   * still reaches the telemetry provider, because its module injector's parent chain ends at the
   * shared injector where `@ObserveConfiguration` published it — which is what `getTelemetry` walks.
   */
  providers: [OrdersService],
  controllers: [OrdersController, TracesController]
})
export class Application {
}
