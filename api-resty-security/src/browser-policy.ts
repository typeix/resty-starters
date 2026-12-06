/**
 * The cross-origin (CORS) and cross-site (CSRF) policy of the browser routes.
 *
 * Kept next to `security-rules.ts` for the same reason that file exists: both
 * `application.ts` and the interceptor that enforces the policy import these
 * **same objects**, so the specifications assert what actually runs instead of a
 * copy that can drift.
 *
 * Neither policy is authorization. CORS tells a *browser* whether it may hand a
 * response to script, and CSRF stops a browser from replaying its own cookie;
 * `curl` and any server-side client ignore both. `security-rules.ts` still
 * decides who gets data.
 */

import {CorsConfig, CsrfConfig} from "@typeix/resty-security";

/**
 * Origins allowed to call the browser routes.
 *
 * `3000` is the usual development server, `8080` is this starter itself. Both
 * are listed because every origin has to be named: with `credentials: true` the
 * `*` wildcard is invalid, since a browser refuses
 * `Access-Control-Allow-Origin: *` on a credentialed request.
 */
export const BROWSER_ORIGINS: Array<string> = [
  "http://localhost:3000",
  "http://localhost:8080"
];

/**
 * Cross-origin policy, installed on the root module so `pipeServer` applies it
 * to every route the chain covers — including `/docs`.
 *
 * `x-csrf-token` appears twice on purpose: `headers` lets a preflight approve it
 * as a *request* header, `exposeHeaders` lets script read it off the *response*.
 * `credentials: true` is what makes the browser send and accept the CSRF cookie
 * at all.
 */
export const corsPolicy: CorsConfig = {
  origins: BROWSER_ORIGINS,
  methods: ["GET", "POST", "OPTIONS"],
  headers: ["content-type", "x-csrf-token"],
  exposeHeaders: ["x-csrf-token"],
  credentials: true,
  maxAge: 600
};

/**
 * Cross-site request forgery policy for the browser routes.
 *
 * `httpOnly` stays `false`: a double-submit token only works when the page can
 * read the cookie and echo it in the `x-csrf-token` header. `checkOrigin` is
 * left on, so a state-changing request carrying neither `Origin` nor `Referer`
 * is refused before the token is even looked at.
 *
 * `allowedOrigins` repeats the CORS list because the two checks answer different
 * questions — CORS "may script read the response", CSRF "did this request come
 * from our own page" — and deriving one from the other would hide that a site
 * can be allowed to read without being allowed to write.
 */
export const csrfPolicy: CsrfConfig = {
  cookie: {name: "csrf", sameSite: "lax", httpOnly: false},
  header: "x-csrf-token",
  methods: ["POST", "PUT", "PATCH", "DELETE"],
  checkOrigin: true,
  allowedOrigins: BROWSER_ORIGINS
};
