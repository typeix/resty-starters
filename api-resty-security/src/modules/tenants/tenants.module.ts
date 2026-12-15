/**
 * Multi-tenant slice.
 *
 * Tenant isolation lives entirely in the rules: `"#tenant == identity.tenant"`
 * compares a route parameter with a claim, so neither controller needs to know
 * about tenancy at all.
 */

import {Module} from "@typeix/resty";
import {TenantController} from "@app/modules/tenants/tenant.controller";
import {OrganisationController} from "@app/modules/tenants/organisation.controller";

@Module({
  path: "/",
  providers: [],
  controllers: [TenantController, OrganisationController]
})
export class TenantsModule {
}
