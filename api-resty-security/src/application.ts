import {Logger, RootModule} from "@typeix/resty";
import {
  DefaultAuthenticator,
  JwtTokenChecker,
  LoginChecker,
  ScryptPasswordHasher,
  SecurityConfiguration
} from "@typeix/resty-security";
import {guestIdentity} from "@typeix/resty-security";
import {UsersStore} from "~/identity/users.store";
import {ApiKeyChecker} from "~/identity/api-key.checker";
import {createJwtVerifier} from "~/identity/tokens";
import {securityRules} from "~/security-rules";
import {corsPolicy} from "~/browser-policy";
import {BrowserModule} from "~/modules/browser/browser.module";
import {PublicModule} from "~/modules/public/public.module";
import {SessionModule} from "~/modules/session/session.module";
import {ArticlesModule} from "~/modules/articles/articles.module";
import {AdminModule} from "~/modules/admin/admin.module";
import {TenantsModule} from "~/modules/tenants/tenants.module";
import {PlatformModule} from "~/modules/platform/platform.module";

/**
 * One rule list for the whole application, published as a global request
 * interceptor by `pipeServer`. The rules themselves live in `security-rules.ts`,
 * so the unit spec can assert the same list this module installs.
 */
@SecurityConfiguration({
  /**
   * Checkers are tried in order, first non-null answer wins:
   * `Bearer <jwt>` → `Bearer org:secret` → `Basic name:password`.
   */
  authenticator: (store: UsersStore, authenticator: DefaultAuthenticator) => authenticator
    .add(new JwtTokenChecker(createJwtVerifier()))
    .add(new ApiKeyChecker(new Map([
      ["acme:abc123", {org: "acme", grants: ["ROLE_SERVICE", "file:read", "article:read"]}],
      ["globex:xyz789", {org: "globex", grants: ["ROLE_SERVICE", "file:read"]}]
    ])))
    .add(new LoginChecker(store, new ScryptPasswordHasher())),
  /** anonymous callers carry an attribute, so an open route can still match on it */
  guestFactory: () => guestIdentity({tenant: "public", channel: "web"}),
  /**
   * Cross-origin policy, written by the same chain so it covers every route,
   * including `/docs`. Declaring it also registers the `OPTIONS` preflight rule:
   * the router matches methods strictly, so a preflight would otherwise 404
   * before any interceptor ran.
   */
  cors: corsPolicy,
  guards: securityRules
})
@RootModule({
  imports: [
    PublicModule,
    SessionModule,
    ArticlesModule,
    AdminModule,
    TenantsModule,
    PlatformModule,
    BrowserModule
  ],
  controllers: [],
  providers: [],
  shared_providers: [
    /**
     * Declaration order is the factory argument order: `store` first, then
     * `authenticator`. Both are shared, so a controller in any imported module
     * injects the very instances the chain uses.
     */
    UsersStore,
    DefaultAuthenticator,
    {
      provide: Logger,
      useFactory: () => {
        return new Logger({
          options: {
            level: "info"
          }
        });
      }
    }
  ]
})
export class Application {
}
