/**
 * Module graph of the starter.
 *
 * One graph serves both sides. `@KafkaConfiguration` sits beside `@RootModule` the way
 * `@SwaggerConfiguration` and `@GrpcConfiguration` do, so `pipeKafka(Application)` needs no transport
 * options at the call site.
 *
 * `OrdersService` is in `shared_providers`, which is what makes the REST controller and the Kafka
 * controller resolve **the same instance**. Without that the consumer would write to a different
 * ledger than the endpoint reads, and the round trip could not be asserted.
 *
 * The broker itself comes from the workspace `docker-compose.yml`:
 *
 * ```shell
 * docker compose up -d --wait kafka
 * ```
 */

import {Logger, RootModule} from "@typeix/resty";
import {KafkaConfiguration} from "@typeix/resty-kafka";
import {OrdersListenerController} from "@app/controllers/kafka/orders.listener";
import {OrdersController} from "@app/controllers/rest/orders.controller";
import {OrdersService} from "@app/services/orders.service";

/**
 * Kafka transport configuration.
 *
 * `brokers` is the only required option. `commit` defaults to `"after-success"` — the offset moves
 * after the handler returned, so a crash replays the record and delivery is at-least-once. The
 * package always sets `autoCommit: false` itself, because kafkajs would otherwise commit before the
 * handler ran and make every strategy at-most-once.
 *
 * `brokers` can also be overridden per environment with `KAFKA_BROKERS`, which is what a CI job
 * pointing at a different broker needs.
 */
@KafkaConfiguration({
  brokers: [process.env.KAFKA_BROKERS ?? "localhost:9092"],
  clientId: "kafka-resty",
  commit: "after-success",
  /**
   * Three attempts after the first, so a transient failure retries rather than dead-lettering
   * immediately. A throw the policy calls permanent skips the retries.
   */
  retry: {attempts: 3, backoff: {initial: 200, max: 2000, factor: 2}}
})
@RootModule({
  imports: [],
  controllers: [OrdersController, OrdersListenerController],
  providers: [],
  shared_providers: [
    OrdersService,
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
