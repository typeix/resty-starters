/**
 * Public slice: the health probe and an anonymous route.
 *
 * Both routes are `allow()`-ish in `security-rules.ts`, which is the only place
 * that decides access — a module never carries its own policy.
 */

import {Module} from "@typeix/resty";
import {HealthController} from "~/modules/public/health.controller";
import {PublicController} from "~/modules/public/public.controller";

@Module({
  path: "/",
  providers: [],
  controllers: [HealthController, PublicController]
})
export class PublicModule {
}
