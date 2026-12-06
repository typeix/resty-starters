import {GuardBuilder} from "@typeix/resty-security";

/**
 * REST rules.
 *
 * The STOMP transport is not covered by these rules: it is authorised in
 * `ChatStompController` through the same `ChatPolicy`. Only
 * `@StompController` handles `/stomp`, and the upgrade never reaches the router.
 *
 * The browser surface (`/`, `/login`, `/register`, `/logout`, `/chat`,
 * `/assets/**`) is `allow()` because a page authenticates with a **cookie**, not
 * an `Authorization` header. `UiController` resolves that cookie itself and
 * redirects to `/login` when it is missing or invalid, which is the correct
 * answer for a page — a JSON `401` would leave a browser staring at an error
 * body.
 */
export function securityRules(guards: GuardBuilder): void {
  guards
    .match("/health", "allow()")
    .match("/auth/register", "allow()", ["POST"])
    .match("/auth/login", "allow()", ["POST"])
    .match("/docs/**", "allow()")
    // browser surface: HTML, cookie-based session, static assets
    .match("/", "allow()")
    .match("/login", "allow()")
    .match("/register", "allow()")
    .match("/logout", "allow()")
    .match("/chat", "allow()")
    .match("/assets/**", "allow()")
    .anyRequest("identified()");
}
