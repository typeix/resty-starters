import {Logger, RootModule} from "@typeix/resty";
import {DefaultAuthenticator, JwtTokenChecker, SecurityConfiguration} from "@typeix/resty-security";
import {StompConfiguration} from "@typeix/resty-stomp";
import {DataSource} from "typeorm";
import {STOMP_PATH} from "@app/config";
import {securityRules} from "@app/security-rules";
import {Database} from "@app/data-store/database";
import {TokensService} from "@app/services/tokens.service";
import {UsersService} from "@app/services/users.service";
import {ChannelsService, ChannelMembership} from "@app/services/channels.service";
import {ThreadsService, ThreadMembership} from "@app/services/threads.service";
import {MessagesService} from "@app/services/messages.service";
import {ChatPolicy} from "@app/services/chat-policy.service";
import {HealthController} from "@app/controllers/health.controller";
import {AuthController} from "@app/controllers/auth.controller";
import {ChannelsController} from "@app/controllers/channels.controller";
import {ThreadsController} from "@app/controllers/threads.controller";
import {UiController} from "@app/controllers/ui.controller";
import {AssetsController} from "@app/controllers/assets.controller";
import {TemplateEngineService} from "@app/ui/templating-engine.service";
import {ChatStompController} from "@app/stomp/chat.stomp-controller";

/**
 * REST authentication: one checker, JWT only.
 *
 * There is no `LoginChecker` because login is `POST /auth/login` with a JSON
 * body rather than an `Authorization: Basic` header — `AuthController` verifies
 * the password itself and hands back a token.
 */
@SecurityConfiguration({
  authenticator: (tokens: TokensService, authenticator: DefaultAuthenticator) => authenticator
    .add(new JwtTokenChecker(tokens.verifier)),
  guards: securityRules
})
/**
 * `heartbeat` is left at the default `[0, 0]` on purpose.
 *
 * `@typeix/resty-stomp` accepts a heart-beat interval and negotiates it, but
 * this version does not emit the EOL frames the negotiation promises — neither
 * on the server side nor in the relay client. Advertising a non-zero interval
 * therefore makes clients (and Artemis) wait for traffic that never arrives and
 * drop the connection as idle. With `0,0` both sides agree not to expect
 * heartbeats, and the connection lives until TCP decides otherwise.
 */
@StompConfiguration({path: STOMP_PATH})
@RootModule({
  imports: [],
  controllers: [
    HealthController,
    AuthController,
    ChannelsController,
    ThreadsController,
    UiController,
    AssetsController,
    ChatStompController
  ],
  providers: [
    UsersService,
    ChannelMembership,
    ChannelsService,
    ThreadMembership,
    ThreadsService,
    MessagesService,
    ChatPolicy,
    TemplateEngineService
  ],
  shared_providers: [
    /**
     * Declaration order **is** the authenticator factory's argument order:
     * `shared_providers` is sliced positionally, so `(tokens, authenticator)`
     * receives these two first. Putting the `DataSource` here first would hand
     * the factory a `DataSource` where it expects an authenticator.
     */
    TokensService,
    DefaultAuthenticator,
    /**
     * The handle is resolved synchronously from `Database`, which `bootstrap`
     * initialised before `pipeServer`. That is what keeps the security factory
     * synchronous while every service still receives a real `DataSource`.
     */
    {provide: DataSource, useFactory: () => Database.get()},
    {
      provide: Logger,
      useFactory: () => new Logger({options: {level: process.env.LOG_LEVEL ?? "debug"}})
    }
  ]
})
export class Application {
}
