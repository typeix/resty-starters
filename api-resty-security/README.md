<p align="center">
  <a href="https://typeix.com" target="blank">
    <img src="https://avatars.githubusercontent.com/u/38910665?s=200&v=4" width="120" alt="Typeix Logo" />
  </a>
</p>
<p align="center">
A progressive <a href="https://nodejs.org" target="_blank">Node.js</a>
tools for building efficient and scalable applications.
</p>

# api-resty-security

Identity and access control built on [`@typeix/resty-security`](https://typeix.com/packages/resty-security/).
Every example of the package README lives here as a runnable route, split into feature modules.

No database: identities are an in-memory `IdentityStore`, so the starter runs with `npm install && npm start`.

## Description

One `@SecurityConfiguration` on the root module publishes a single rule list. `pipeServer` installs it as a
**global request interceptor**, so it wraps controllers, imported modules and the routes `pipeSwagger` registers.

- **Rules**: first match wins, anything unmatched is denied.
- **Authentication**: JWT, Basic login, opaque bearer token, and a custom checker.
- **Authorization**: roles, permissions, tenant and attribute comparisons, header/query/method gates.
- **Method level**: `@Guard`, `@GuardResult`, `@Open`, `@CurrentIdentity`.
- **Browser transport**: CORS with a router-registered preflight rule, and CSRF (double-submit token plus origin
  check) on the one cookie-authenticated surface.

Demo accounts (password `secret` for all): `ada`, `bob`, `admin`.

## Installation

```bash
$ npm install
```

## Running the app

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run build && npm run start:prod
```

## Examples

Each row is a working route in this starter. Login first:

```shell
B=http://localhost:8080
TOKEN=$(curl -s -u ada:secret -X POST $B/session/token | jq -r .accessToken)
```

| Example | Route | Rule |
|---|---|---|
| Public API | `GET /health` | `allow()` |
| Anonymous with attributes | `GET /public/info` | `guest() and identity.tenant == 'public'` |
| Basic login → JWT | `POST /session/token` | fallback `identified()` |
| Read the identity | `GET /session/me` | `@CurrentIdentity()` |
| JWT bearer | any protected route | `Authorization: Bearer <jwt>` |
| Static API key | `GET /api/catalog` | `header('x-api-key') == 'secret-key'` |
| Custom checker | `Bearer acme:abc123` | `ApiKeyChecker` |
| Roles | `GET /admin/stats` | `inGrant('ADMIN')` |
| Any-of roles | `GET /reports/summary` | `inAnyGrant('ADMIN','AUDITOR')` |
| Permissions | `POST /articles` | `may('article:write')` |
| Method restriction | `POST /export` | `method != 'POST' or may('export:write')` |
| Tenant attribute | `GET /t/<tenant>/profile` | `#tenant == identity.tenant` |
| Organisation attribute | `GET /org/<org>/settings` | `#org == identity.org` |
| Versioned API by header | `GET /v2/articles` | `header('x-api-version') == '2'` |
| Query string | `GET /search?admin=true` | `query('admin') != 'true' or inGrant('ADMIN')` |
| Wildcard path | `GET /files/<path>` | `may('file:read')` |
| Specific before general | `GET /files/private/<path>` | `inGrant('ADMIN')` |
| Identification before a method guard | `GET /articles/<id>` | `identified() and (method != 'DELETE' or may('article:delete'))` |
| Method guard | `GET /articles/<id>` | `@Guard("inGrant('EDITOR')")` |
| Result guard | `DELETE /articles/<id>` | `@GuardResult("result.owner == identity.name")` |
| Open method | `GET /articles/feed` | `@Open()` plus `match("/articles/feed", "allow()")` |
| Documentation | `GET /docs` | `allow()` — this starter documents itself |
| Request scoped service | `GET /articles` | `AuditService` reads `IDENTITY_CONTEXT` |
| CORS on a real request | any route with `Origin` | `cors` on `@SecurityConfiguration` |
| CORS preflight | `OPTIONS /browser/submit` | `CorsPreflightRule` — 204 allowed, 403 rejected |
| CSRF token issue | `GET /browser/page` | `allow()` — sets `csrf` cookie and `x-csrf-token` |
| CSRF-checked write | `POST /browser/submit` | `allow()`, then `CsrfGuard`: 403 without a matching token |

### Try the interesting ones

```shell
# ada may delete her own article, not bob's
curl -X DELETE -H "authorization: Bearer $TOKEN" $B/articles/article-1   # 200
curl -X DELETE -H "authorization: Bearer $TOKEN" $B/articles/article-2   # 403

# bob is an auditor, ada is not
BOB=$(curl -s -u bob:secret -X POST $B/session/token | jq -r .accessToken)
curl -H "authorization: Bearer $BOB" $B/reports/summary                 # 200
curl -H "authorization: Bearer $TOKEN" $B/reports/summary               # 403

# wrong tenant, even with a valid token
curl -H "authorization: Bearer $TOKEN" $B/t/acme/profile                # 200
curl -H "authorization: Bearer $TOKEN" $B/t/globex/profile              # 403
```

### CORS and CSRF

CORS is a response header the chain writes; CSRF is a cookie the browser attaches by itself. Neither replaces the
rule list, so `/browser/**` is `allow()` and the CSRF check is the only gate there.

```shell
# an allowed origin is echoed, a rejected one gets no allow-origin at all
curl -si -H "origin: http://localhost:3000" $B/health | grep -i 'access-control'
curl -si -H "origin: http://evil.example"   $B/health | grep -i 'access-control'

# a preflight no route claims is answered by the rule registered on the router
curl -si -X OPTIONS $B/browser/submit \
  -H "origin: http://localhost:3000" \
  -H "access-control-request-method: POST" \
  -H "access-control-request-headers: x-csrf-token"                      # 204

# collect the token, then write with it
curl -s -c /tmp/csrf.jar $B/browser/page > /dev/null
STS=$(awk '/csrf/ {print $7}' /tmp/csrf.jar)
curl -s -b /tmp/csrf.jar -H "origin: http://localhost:3000" \
  -H "x-csrf-token: $STS" -X POST $B/browser/submit                     # 200
curl -s -b /tmp/csrf.jar -H "origin: http://localhost:3000" \
  -X POST $B/browser/submit                                            # 403 missing csrf token
curl -s -b /tmp/csrf.jar -H "origin: http://evil.example" \
  -H "x-csrf-token: $STS" -X POST $B/browser/submit                     # 403 cross-origin
```

The token is logged on a safe method and only rotated when the client has none, so two open tabs keep working.
`httpOnly` is deliberately `false`: a double-submit token is only useful if the page can read it.

## Where the rules live

`src/application.ts` holds the whole rule list, ordered specific → general, with `anyRequest("identified()")`
last. Modules only contribute controllers:

```text
src
├─ application.ts                     # @SecurityConfiguration + RootModule
├─ bootstrap.ts                       # pipeServer → pipeSwagger
├─ security-rules.ts                  # the rule list, exported for the spec
├─ browser-policy.ts                  # CORS + CSRF policy, shared by app and guard
├─ identity
│  ├─ users.store.ts                  # IdentityStore, scrypt hashes computed lazily
│  ├─ api-key.checker.ts              # custom CredentialChecker
│  └─ tokens.ts                       # JwtVerifier, signJwt wrapper
├─ services/audit.service.ts          # request scoped, reads the identity
└─ modules
   ├─ public    → /health, /public/**
   ├─ session   → /session/token, /session/me, /session/accounts
   ├─ articles  → /articles, @Guard, @GuardResult, @Open
   ├─ admin     → /admin/**, /reports/**
   ├─ tenants   → /t/<tenant>/**, /org/<org>/**
   ├─ platform  → /api/**, /files/**, /v2/**, /search, /export
   └─ browser   → /browser/**, CSRF-guarded write on a cookie credential
```

## Pitfalls this starter demonstrates

**Grants are prefixed.** `inGrant('DEVELOPER')` checks `ROLE_DEVELOPER`. A store that returns `DEVELOPER`
without the prefix does not match, which is a silent 403 and not an error.

**An audit entry is written before `detail` is merged.** `AuditService.record` spreads the payload first,
so a caller cannot forge `actor`, `grants` or `authenticated` through it.

**A query rule gates every request to the path.** `query('admin') == 'true' and inGrant('ADMIN')` denies
`?admin=false` too, because the rule matches the path and then evaluates. Use the negated form for a
conditional branch: `query('admin') != 'true' or inGrant('ADMIN')`.

**`@Open()` cannot rescue a route-level deny.** The chain is a request interceptor: it returns before the
handler, so `match("/articles/feed", "deny()")` still answers 401 for a guest even though the method carries
`@Open()`. Verified against this starter. `@Open()` documents intent and guards the handler if the rule list
changes; the route rule has to allow the request.

**A custom checker only sees `login` and `token`.** The chain parses `Authorization` into Basic (`login`) and
Bearer (`token`), so a custom header is expressed as a **rule** — `/api/**` reads `x-api-key` directly — while
a custom checker works on the bearer value (`Bearer org:secret` here).

**Swagger goes through the chain.** `pipeSwagger` runs after `pipeServer`, so `/docs` is matched by the rule
list like any other route. This starter declares it `allow()`, which makes the document public; changing that
one rule to `inGrant('DEVELOPER')` puts it behind the chain without touching `bootstrap.ts`.

**A controller interceptor never runs behind a global one.** `@Controller({interceptors})` is silently skipped in this
starter. `createRouteHandler` puts the global chain and the controller interceptors into one `Executor`, whose
`execute` walks them in order and **returns on the first defined result**. `GuardChain` is first and returns the
handler's value, so the second interceptor is never invoked — reproduced with a two-interceptor probe that recorded
`["global", "handler"]` and never the controller interceptor. Method-level interceptors are appended to the same list
and are skipped the same way. That is why CSRF is a request-scoped `CsrfGuard` that the handler calls.

**CSRF only applies to a cookie credential.** A Bearer token is not CSRF-able: a cross-site page cannot set an
`Authorization` header. Turning on `csrf` for the whole application would break every `curl` example here and the
login POST without closing a hole, so the guard is scoped to `/browser/**`.

**CORS is not authorization.** It tells a browser whether to hand a response to script; `curl` and any server-side
client ignore every header. `curl -H "origin: …"` is useful for seeing what the chain writes, not for testing access.

**`useFactory` authenticators must be synchronous.** The sync injector does not await, so an `async` factory
hands the chain a promise instead of an authenticator.

## Test

```bash
$ npm run test        # 157 unit tests, no server
$ npm run test:e2e    # 58 HTTP assertions against a real listener
$ npm run test:cov    # unit tests with coverage, 90% thresholds enforced
```

| File | Level | Covers |
|---|---|---|
| `src/security-rules.spec.ts` | unit | every rule, built from the **real** `securityRules` export |
| `src/identity/tokens.spec.ts` | unit | signing, verification, algorithm confusion, expiry, issuer/audience |
| `src/identity/users.store.spec.ts` | unit | lookup, lazily cached scrypt hashes, no secrets in `describe()` |
| `src/identity/api-key.checker.spec.ts` | unit | custom credential checker |
| `src/services/audit.service.spec.ts` | unit | identity resolution from `IDENTITY`, context fallback, guest |
| `src/modules/**/*.spec.ts` | unit | controller behaviour, including `@Guard`/`@GuardResult` denials |
| `src/modules/browser/*.spec.ts` | unit | token issue and rotation, origin check, token mismatch, 403 instead of a plain error |
| `src/application.spec.ts` | wiring | the security factory is published for `pipeServer` |
| `test/app.e2e-spec.ts` | e2e | status codes, credential parsing, token validation, CORS headers and preflight, CSRF flow |

The rules spec imports `securityRules` from `src/security-rules.ts`, the same function `application.ts`
installs, so the assertions cannot drift from the real policy.

`@Guard` and `@GuardResult` are DI method interceptors, so they run even when a test calls a controller
method directly and every call returns a promise. That is why controller specs `await`, and why a denial
is asserted as a rejection carrying `code: 403`.

## Gotchas that only show up in tests

**Decorator order is interceptor order.** The rule declared *last* runs *first*. `remove()` declares
`@GuardResult` above `@Guard` so the grant is checked before the handler; the other order runs the
handler first, which for a mutating endpoint means a write before authorization.

**A route rule that allows a guest hides the difference between 401 and 403.** With
`method != 'DELETE' or may(...)` an anonymous read reached the method guard and answered 403. Adding
`identified()` to the rule restores the challenge: anonymous 401, identified-but-insufficient 403.

**`@Open()` cannot override a route rule.** The chain is a request interceptor and returns before the
handler, so a denied route stays denied. `@Open()` protects the handler, not the route.

**Trailing slashes:** a trailing slash in a *pattern* is normalised away, but `/health/` as a *request*
does not match the pattern `/health` and falls through to the fallback. Use `/health/**` to cover both.

**Rules only cover registered routes.** A path no controller declares is answered by the router with
404 before any interceptor runs, so `anyRequest` protects endpoints, not typos.

## Stay in touch

* Author - [Igor Ivanovic](https://twitter.com/igorzg1987)
* Website - [https://typeix.com](https://typeix.com)
* Twitter - [@typeixframework](https://twitter.com/typeixframework)

## License

Typeix is [MIT licensed](../../LICENCE).
