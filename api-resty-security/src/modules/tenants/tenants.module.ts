/**
 * Multi-tenant slice.
 *
 * Tenant isolation lives entirely in the rules: `"#tenant == identity.tenant"`
 * compares a route parameter with a claim, so neither controller needs to know
 * about tenancy at all.
 */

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
