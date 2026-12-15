/**
 * Browser slice: the cookie-authenticated surface that CORS and CSRF apply to.
 *
 * The module declares nothing but its controller. Access is still decided in
 * `security-rules.ts` (`/browser/**` is `allow()`), because a module in this
 * starter never carries its own policy — CSRF is an extra gate inside the
 * controller, not a replacement for the rule list.
 */

import {Module} from "@typeix/resty";
import {BrowserController} from "@app/modules/browser/browser.controller";

@Module({
  path: "/",
  providers: [],
  controllers: [BrowserController]
})
export class BrowserModule {
}
