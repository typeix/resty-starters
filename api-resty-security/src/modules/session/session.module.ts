import {Module} from "@typeix/resty";
import {SessionController} from "@app/modules/session/session.controller";

/**
 * `UsersStore` and `DefaultAuthenticator` are shared providers of the root
 * module, so nothing has to be declared here: an imported module resolves them
 * through the shared injector, and `DefaultAuthenticator` is the same instance
 * the filter chain uses.
 */
@Module({
  path: "/",
  providers: [],
  controllers: [SessionController]
})
export class SessionModule {
}
