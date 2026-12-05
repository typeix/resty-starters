import {Module} from "@typeix/resty";
import {TenantController} from "~/modules/tenants/tenant.controller";
import {OrganisationController} from "~/modules/tenants/organisation.controller";

@Module({
  path: "/",
  providers: [],
  controllers: [TenantController, OrganisationController]
})
export class TenantsModule {
}
