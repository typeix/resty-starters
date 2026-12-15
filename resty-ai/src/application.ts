/**
 * The root module, and the four declarations that make this starter what it is.
 *
 * `@AIConfiguration` declares the providers; `@SecurityConfiguration` declares the rules and the
 * authenticator; `@RootModule` wires the feature modules together; and `pipeAI` serves the routes.
 * The order the decorators are applied in does not matter, but the order `pipe*` runs in does:
 * `pipeServer` first, because it builds the module injector, then `pipeAI`, which reads controllers
 * and toolsets out of the live injector.
 *
 * **Why the middleware chain is declared here.** `@AIConfiguration({middleware})` wraps every model
 * of every provider, and it is the only place that can — a route cannot, and neither can the engine.
 * The ceiling and the timing hooks live in `ai.middleware.ts`; note that neither can see the request,
 * because the objects come from this literal and are built once at boot.
 *
 * **Why `errorMasking` is on.** A provider error after the first chunk has been flushed cannot carry
 * a status, so the package reports it in band. With masking off that in-band part would carry the
 * provider's own message, which can name a model, a quota or an internal id. Masking replaces it with
 * a correlation id and logs the real error against that id.
 *
 * **The three seeded accounts** are `ada` (may read and refund), `bob` (may read) and `admin` (both,
 * plus `ai:admin`). The gap between `ada` and `bob` is what makes the tool authorization visible
 * without reading a policy file.
 */

import {Logger, RootModule} from "@typeix/resty";
import {AIConfiguration} from "@typeix/resty-ai";
import {
  DefaultAuthenticator,
  LoginChecker,
  ScryptPasswordHasher,
  SecurityConfiguration,
  guestIdentity
} from "@typeix/resty-security";
import {UsersStore} from "@app/modules/identity/users.store";
import {securityRules} from "@app/security-rules";
import {tokenCeiling, timingMiddleware} from "@app/modules/agents/ai.middleware";
import {DataStoreModule} from "@app/modules/data-store/data-store.module";
import {ToolsModule} from "@app/modules/tools/tools.module";
import {AgentModule} from "@app/modules/agents/agent.module";
import {OrdersService} from "@app/modules/tools/orders.service";
import {ToolPolicyService} from "@app/modules/tools/tool-policy.service";
import {ToolContextService} from "@app/modules/tools/tool-context.service";
import {MongoDataSource} from "@app/modules/data-store/configs/mongo-data-source.service";
import {UsageLedgerService} from "@app/modules/data-store/services/usage-ledger.service";
import {ToolAuditService} from "@app/modules/data-store/services/tool-audit.service";
import {ConversationService} from "@app/modules/data-store/services/conversation.service";
import {UsageController} from "@app/modules/usage/usage.controller";

@AIConfiguration({
  /**
   * `>` rather than the SDK's default `:`, because a model id like `gpt-5-mini` reads badly after a
   * colon and a namespace with a colon in it would be ambiguous.
   */
  separator: ">",
  /**
   * Three families, and the third is the one that makes the example runnable.
   *
   * `cloud` and `claude` read their keys from the conventional environment variables and are what a
   * real deployment declares. `local` is an `openai-compatible` descriptor pointed at an Ollama-style
   * endpoint, so the starter boots and answers with **no key at all** — the same wire format, and
   * `maxRetries: 0` from the preset, because a retry storm against a server that is down is worse
   * than one clear error.
   *
   * `capabilities` says what the local family **cannot** do. A shim behind the OpenAI wire format is
   * not the first party model, and `pipeAI` turns that into a boot diagnostic rather than letting a
   * structured-output request be silently ignored.
   */
  providers: [
    {name: "cloud", type: "openai", apiKey: process.env.OPENAI_API_KEY},
    {name: "claude", type: "anthropic", apiKey: process.env.ANTHROPIC_API_KEY},
    {
      name: "local",
      type: "openai-compatible",
      baseURL: process.env.LOCAL_AI_BASE_URL ?? "http://127.0.0.1:11434/v1",
      models: ["llama3.2:3b"],
      capabilities: {structuredOutput: false, reasoning: false}
    }
  ],
  /**
   * Aliases, so a route says what it wants rather than what it runs on.
   *
   * `fast` is the local model and `smart` the cloud one; swapping either is a one-line change here and
   * no route edit. An alias is resolved by the registry, so `@Chat({model: "fast"})` reads as a name
   * and not as a namespace.
   */
  aliases: {
    fast: process.env.FAST_MODEL ?? "local>llama3.2:3b",
    smart: process.env.SMART_MODEL ?? "cloud>gpt-5-mini"
  },
  default: "fast",
  /**
   * The chain, outermost first.
   *
   * The ceiling is declared first so it is the outermost transform: a middleware added later cannot
   * raise it back, because by the time its `transformParams` runs the ceiling has already been
   * applied. Declaring it last would make it decorative.
   *
   * The logger is built here rather than injected, because a middleware is a plain object in a
   * configuration literal and the injector does not construct it.
   *
   * The two orderings are independent: `tokenCeiling` is outermost because it is a `transformParams`,
   * and the logger is second because it only wraps `doGenerate`/`doStream`. Swapping them would change
   * nothing here, but a second transform later would.
   */
  middleware: [tokenCeiling, timingMiddleware],
  limits: {
    maxSteps: 4,
    maxOutputTokens: 512,
    timeoutMs: 30000,
    /** a payload over this is refused with 413 before anything is buffered */
    maxBodyBytes: 64 * 1024
  },
  stream: "ui",
  errorMasking: true,
  maskedMessage: "The assistant is unavailable. Quote the correlation id when reporting this."
})
@SecurityConfiguration({
  /**
   * **The factory parameters are positional, so `providers` names them.**
   *
   * Without it, `createGuardChain` resolves the arguments from the `shared_providers` list in
   * declaration order — `tokens.slice(0, factory.length)` — and the parameter's *type* is irrelevant.
   * A factory written as `(store: UsersStore) => …` therefore receives whatever sits at index 0, which
   * in this module is the `Logger`, and the first authenticated request fails with
   * `this.store.passwordOf is not a function`. Declaring `providers` is what makes the binding explicit
   * and immune to reordering the shared list.
   *
   * One checker is enough here; `api-resty-security` shows the JWT and API-key ones side by side. The
   * hasher reads the cost parameters out of the stored hash rather than from its own options.
   */
  providers: [UsersStore],
  authenticator: (store: UsersStore) => {
    const authenticator = new DefaultAuthenticator();
    authenticator.add(new LoginChecker(store, new ScryptPasswordHasher()));
    return authenticator;
  },
  /** anonymous callers carry an attribute, so an open route can still match on it */
  guestFactory: () => guestIdentity({tenant: "public", channel: "web"}),
  guards: securityRules
})
@RootModule({
  imports: [DataStoreModule, ToolsModule, AgentModule],
  controllers: [UsageController],
  providers: [],
  shared_providers: [
    /**
     * **Order is dependency order, and it is enforced.**
     * `createAndResolveSharedProviders` resolves this list *in order*, so a provider that injects
     * another must be declared after it. `ToolPolicyService` injects `ToolAuditService`, which injects
     * `MongoDataSource`; declaring the policy first fails at boot with
     * `No provider ToolAuditService on class ToolPolicyService`. `Logger` is first because everything
     * injects it — resty pushes one automatically when it is missing, and declaring it keeps the order
     * explicit rather than relying on that.
     *
     * **Why the data and tool services are shared rather than in their feature modules.**
     * `AiToolScope` builds a toolset's injector from the *module* injector of the module declaring the
     * toolset, and a module's own `providers` are not reachable through that path — a toolset asking
     * for a sibling fails at boot with `No provider ToolPolicyService on class OrdersTools`. The whole
     * graph a tool touches has to be process-wide.
     *
     * Sharing also means one instance for the authenticator chain, so a controller in any imported
     * module resolves the very objects the security chain uses.
     */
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
    },
    UsersStore,
    DefaultAuthenticator,
    MongoDataSource,
    UsageLedgerService,
    ToolAuditService,
    ConversationService,
    ToolContextService,
    OrdersService,
    ToolPolicyService
  ]
})
export class Application {
}
