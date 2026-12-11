import {GuardBuilder} from "@typeix/resty-security";

/**
 * The rule list of the application, exported so the unit spec can assert the **real** rules instead
 * of a copy that drifts from `application.ts`.
 *
 * Two ordering rules apply:
 *
 * - **Declaration order**: the first matching rule wins, so a specific pattern must come before the
 *   general one that would also match it.
 * - **Fallback**: `anyRequest` is last and catches everything else. A registered route that matches
 *   nothing is denied, so an endpoint added later is protected by default.
 *
 * **A route rule is not the whole story here, and this file is the place to say so.** These rules
 * decide who may reach `POST /agent/support`. They say nothing about which *tool* the model then
 * calls — that decision is made inside the tool, by `ToolPolicyService`, because the model chooses
 * the tool and no HTTP rule can see the choice. Securing the endpoint without securing the tools
 * would leave a caller who may chat holding every tool the route exposes.
 */
export function securityRules(guards: GuardBuilder): void {
  guards
    // ---- public ---------------------------------------------------------
    .match("/health", "allow()")
    // ---- documentation of a protected API -------------------------------
    .match("/docs/**", "allow()")
    // ---- the agent ------------------------------------------------------
    /**
     * `identified()` rather than `may('ai:chat')`, and the distinction is deliberate.
     *
     * A route rule that lets a guest through turns a method-level `@Guard` denial into a **403**, so
     * an anonymous caller could not tell "log in" from "not allowed". With the identification check
     * in the rule, an anonymous caller is challenged with 401 and an identified caller without the
     * grant still gets 403 from `@Guard("may('ai:chat')")` on the method.
     */
    .match("/agent/**", "identified()")
    // ---- the read-only reporting endpoints ------------------------------
    /** an admin surface: the ledger and the audit trail are not for a support caller */
    .match("/admin/**", "inGrant('ADMIN')")
    // ---- everything else needs a caller ---------------------------------
    .anyRequest("identified()");
}
