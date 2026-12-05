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
