/**
 * Module graph of the starter.
 *
 * One graph serves both transports. `@GrpcConfiguration` sits beside `@RootModule` exactly the way
 * `@SwaggerConfiguration` does, so `pipeGrpc(server, Application)` needs no transport options at the
 * call site.
 *
 * `GreetingService` is in `shared_providers`, which is what makes it a **process-wide singleton**:
 * the REST controller and both rpcs resolve the same instance, so the counter a REST caller
 * increments is the counter a gRPC caller reads.
 *
 * The two controllers are deliberately named the same (`GreetingController`) in different folders —
 * they are unrelated classes and are registered separately, one as a REST route and one as a proto
 * service.
 */

import {Logger, RootModule} from "@typeix/resty";
import {GrpcConfiguration} from "@typeix/resty-grpc";
import {GreetingController as GrpcGreetingController} from "@app/controllers/grpc/greeting.controller";
import {GreetingController as RestGreetingController} from "@app/controllers/rest/greeting.controller";
import {GreetingService} from "@app/services/greeting.service";

/**
 * gRPC transport configuration.
 *
 * `protoPath` globs are resolved from `process.cwd()`, so they are written relative to the package
 * root — `proto/`, not `src/proto/`.
 *
 * `reflection: true` is what lets `grpcurl` list and describe the service without generated stubs.
 * It needs `@grpc/reflection`, an **optional** dependency of `@typeix/resty-grpc`, which is why that
 * package is a devDependency here: asking for reflection without it is a boot error naming the
 * package rather than a module-not-found stack.
 *
 * `credentials` defaults to `insecure`, which is right for local development and for a service
 * behind a TLS-terminating proxy. A real TLS listener needs `mode: "tls"` with `key` and `cert`;
 * declaring that mode without them throws at class definition, not at first call.
 */
@GrpcConfiguration({
  protoPath: ["proto/**/*.proto"],
  credentials: {mode: "insecure"},
  health: true,
  reflection: true
})
@RootModule({
  imports: [],
  controllers: [RestGreetingController, GrpcGreetingController],
  providers: [],
  shared_providers: [
    GreetingService,
    {
      provide: Logger,
      useFactory: () => {
        return new Logger({
          options: {
            transport: {
              target: "pino-pretty",
              options: {
                colorize: true
              }
            }
          }
        });
      }
    }
  ]
})
export class AppModule {
}
