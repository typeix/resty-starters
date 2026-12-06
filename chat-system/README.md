<p align="center">
  <a href="https://typeix.com" target="blank">
    <img src="https://avatars.githubusercontent.com/u/38910665?s=200&v=4" width="120" alt="Typeix Logo" />
  </a>
</p>
<p align="center">
A progressive <a href="https://nodejs.org" target="_blank">Node.js</a>
tools for building efficient and scalable applications.
</p>

# chat-system

A chat application with **registration and login**, **public and private channels**, **private threads**, and
live delivery over **STOMP on WebSockets** using
[`@typeix/resty-stomp`](https://typeix.com/packages/resty-stomp/) with an **ActiveMQ Artemis** relay.

Postgres owns the history, the broker owns the fan-out. A message is written first and published second, so
history and live frames never disagree about what exists.

## Description

| Concern | Where it lives |
|---|---|
| **Browser UI** | `src/controllers/ui.controller.ts`, `views/*.hbs`, `public/chat.{js,css}` |
| Accounts, tokens | `src/controllers/auth.controller.ts`, `src/services/tokens.service.ts` |
| Channels, membership | `src/controllers/channels.controller.ts`, `src/services/channels.service.ts` |
| Threads, membership | `src/controllers/threads.controller.ts`, `src/services/threads.service.ts` |
| Messages, history | `src/services/messages.service.ts` |
| **Who may read what** | `src/services/chat-policy.service.ts` |
| Live transport | `src/stomp/chat.stomp-controller.ts` |
| Schema | `src/data-store/entities/*`, `src/data-store/migrations/1733500000000-ChatSchema.ts` |

`ChatPolicy` is the single gate. REST, `@OnSubscribe` and the STOMP `@Destination` handlers all call it, so a
private thread cannot leak through one path while another path happens to be correct.

## UI

The app is usable in a browser, using the **Slate** design system from [`demo.html`](demo.html): a 64 px icon
rail, a conversation list with search and filters, the thread pane, and a details panel.

Pages are **server-rendered with handlebars**; the client script only adds what a page load cannot — history for
the selected conversation and live frames over STOMP.

```text
┌────┬──────────────────┬──────────────────────────────────────┬───────────────┐
│ ▣  │ Messages      ＋ │ ←  # general          ● Live   ▤     │ Details       │
│    ├──────────────────┼──────────────────────────────────────┼───────────────┤
│ ⌂  │ ⌕ Search…        │        ────── Today ──────           │ Name  #general│
│    │ All │Channels│…  │  ▣ Ada    09:12                      │ Type  Channel │
│    │                  │    the Slate design is the shipped…  │ Visibility p. │
│    │ CHANNELS      ＋  │  ▣ Grace  09:14                      │ Messages   4  │
│    │ ▸ # general      │    both panes render server-side…    │               │
│    │ ▸ # random       │  ▣ Ada    09:18   (mine)             │ Signed in     │
│    │ THREADS       ＋  │    formatting: `code`, _emphasis_…    │ Ada Lovelace  │
│    ├──────────────────┤                                      │ @ada          │
│    │ Ada  @ada        │ ┌────────────────────────────────┐ ➤ │               │
└────┴──────────────────┴──────────────────────────────────────┴───────────────┘
```

Design notes:

* **Palette** is Slate's: `#2563EB` accent on a `#F6F7F9` canvas, hairline `#E7E9EE` borders and two-step
  elevation. `public/chat.css` is the demo's stylesheet verbatim, so the shipped UI cannot drift from the
  reference; anything the demo did not need (sign-in, conversation groups) is in an "application additions"
  section at the bottom of that file.
* **Four regions**, as in the design: `.rail`, `.list`, `.thread`, `.details`. Below 1240 px the details panel
  collapses into a drawer, and below 900 px the list and thread become separate panes switched with
  `body[data-view]`.
* **Avatars** are the design's tinted initials: a hash of the display name picks one of eight tint pairs, so no
  image host or upload is needed. The server renders them for conversation rows via `{{avatar name}}`; the client
  builds the identical SVG with `createElementNS` for live messages.
* **Inline formatting** — `*bold*`, `_italic_`, `` `code` `` and `[label](https://…)` render in message bodies.
  Only `http`, `https` and `mailto` become links, and a marker inside a word is left alone, so `snake_case_name`
  stays an identifier. Code spans are extracted before emphasis, because a single regex matches the *leftmost*
  token rather than the first alternative.
* **Day dividers** appear when the calendar day changes between messages.
* **Composer** is a `textarea` that grows with its content: Enter sends, Shift+Enter adds a line. It is rendered
  up front but locked ("Select a channel to start talking"), so choosing a conversation does not shift the layout.
* **Errors are toasts** in the design's style, not `alert()`, which would steal focus mid-typing.
* Scrollbars use the design's `.scroll` utilities; `prefers-reduced-motion` disables the transitions.

`demo.html` is kept as the design reference and is **not** served: it carries the demo's seeded data, the
"Baseline Lab" token controls and its own script. The app ships `public/chat.css` plus the modules in
`public/js/`.

### Client architecture

The browser client is sixteen **ES modules** in four layers, loaded with `<script type="module">`. No bundler, no
build step, and the browser fetches only what the entry point reaches.

```text
public/js/
├─ main.js                        entry point: `new Application(window.CHAT).start()`
├─ app/                           composition + state
│  ├─ application.js              Application — builds collaborators, wires them, owns the history fetch
│  └─ chat-store.js               ChatStore extends EventTarget — the single source of truth
├─ core/                          no knowledge of the chat domain
│  ├─ dom.js                      Dom — static namespace: el/svg/qs/clear/nearBottom/nextFrame
│  ├─ api-client.js               ApiClient + ApiError — token, JSON, AbortSignal, typed failures
│  ├─ stomp-transport.js          StompTransport extends EventTarget — topic state, subscribe, publish
│  └─ toast-host.js               ToastHost — transient notices + screen-reader announcement
├─ model/                         pure presentation logic
│  ├─ avatar.js                   Avatar — FNV-1a tint, initials, SVG (mirrors the server helper)
│  ├─ formatter.js                Formatter — two-pass code/emphasis/links, per-instance regex state
│  └─ timeline.js                 Timeline — calendar-day keys, "Today"/"Yesterday"
└─ ui/                            one class per region, all extending View
   ├─ view.js                     View extends EventTarget — AbortSignal listener lifecycle, emit()
   ├─ message-list.js             MessageList — day dividers, "You", coalesced appends
   ├─ conversation-list.js        ConversationList — selection, filters, search, empty panel
   ├─ composer.js                 Composer — autosize, Enter to send, emits `send`
   ├─ details-panel.js            DetailsPanel — header, facts panel, mobile drawer
   └─ new-conversation-forms.js   NewConversationForms — emits `create-channel` / `create-thread`
```

Four decisions carry the architecture:

**State is observable, not pushed.** `ChatStore extends EventTarget`; a setter emits `selection`/`connection`, and
`Application` is the only listener. Views never mutate state directly, and re-selecting the same conversation is a
no-op so a redundant click cannot trigger a refetch.

**Views have a lifecycle.** `View extends EventTarget` and passes `this.signal` — from an `AbortController` — to every
`addEventListener`. `destroy()` aborts it and detaches every listener at once, so there is no per-view unsubscribe
list to forget. Views *emit* intents (`select`, `send`, `create-thread`) and never call the API or the transport.

**One-way imports.** `application.js` is the only module that imports from `ui/`, and nothing under `ui/`, `core/` or
`model/` imports `app/`. That is asserted by a test, not just by convention.

**Effects are cancellable and coalesced.** Opening a conversation aborts the previous history request, so a slow
response cannot paint over a newer selection; live frames are queued into one `requestAnimationFrame`, so ten
messages arriving together cost one layout pass instead of ten.

| Route | What it does |
|---|---|
| `GET /` | redirects to `/chat` or `/login` |
| `GET /login` | sign-in page |
| `POST /login` | form post, sets the session cookie, `303 → /chat`, errors back to `/login` |
| `GET /register` | account-creation page |
| `POST /register` | creates the account, joins `general`, sets the cookie, `303 → /chat`, errors back to `/register` |
| `POST /logout` | clears the cookie, `303 → /login` |
| `GET /chat` | the chat page, rendered with the user, channels and threads |
| `GET /assets/<path>` | the stylesheet, the `js/` module tree and `stomp.umd.min.js` |

Open `http://localhost:8080/`, register, and pick a channel. The composer publishes over STOMP; the message is
persisted first, so a reload still shows it.

**Rendering is on the server.** `UiController` returns data and `TemplateEngineService` renders `views/*.hbs` into a
buffer. `views/partials/layout.hbs` is a *block* partial — the pages wrap their markup in
`{{#> layout}} … {{/layout}}` and the layout inserts it with `{{> @partial-block}}` (not `{{{body}}}`, which is
Express's convention, not handlebars').

**Escaping.** Three different sinks, three different defences:

* text in the template — `{{value}}` escapes HTML, so a channel named `<img onerror=…>` renders as text;
* state in the `<script>` block — `{{{json value}}}` uses a `json` helper that escapes `<` to `\u003c`, so a value
  containing `</script>` cannot break out of the tag;
* message bodies in the browser — `model/formatter.js` builds DOM nodes with `textContent`, never `innerHTML`.

All three are covered by tests (`ui` describe block, including an XSS case).

**Sign-in and registration are separate views with separate endpoints.** `/login` and `/register` are two pages,
each posting to its own route, because they ask for different fields and fail for different reasons — a duplicate
username belongs on the page that asked for it, not on the sign-in form the visitor is no longer looking at. Each
`POST` redirects failures back to its own page with `?error=`, plus the typed `username`/`displayName` so the fields
survive the round trip. A signed-in visitor hitting either page is sent to `/chat`.

**The session cookie is not `HttpOnly`.** The browser needs the same JWT to open the STOMP connection, and STOMP has
no cookie channel, so the token is also embedded in the page's `window.CHAT`. That is a deliberate starter-level
trade-off: a production build would mint a short-lived, single-use STOMP ticket instead of reusing the page token.

**The UI routes are `allow()` in the rule list.** A page authenticates with a cookie, not an `Authorization`
header, and `UiController` resolves that cookie itself — a signed-out visitor gets a `302` to `/login`, because a
JSON `401` would leave a browser staring at an error body.

## Access model

| Resource | Who may read | Who may write |
|---|---|---|
| `public` channel | any authenticated user | any authenticated user |
| `private` channel | its members | its members |
| `public` thread | anyone who may read the channel | anyone who may read the channel |
| `private` thread | **only its member list** | only its member list |

A private thread inside a public channel is still private; a public thread inside a private channel is still
limited by the channel. Both directions are pinned by `src/services/chat-policy.spec.ts`.

## Running

The repository root has a `docker-compose.yml` that already provides Postgres and ActiveMQ Artemis:

```shell
cd ..
docker compose up -d --wait postgres activemq
cd chat-system
npm install
npm run start
```

The app applies its migration on boot, so an empty database becomes a working schema.

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8080` | HTTP + WebSocket port |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | `localhost` / `5432` / `postgres` / `admin` / `typeix` | Postgres |
| `JWT_SECRET` | demo value | signing key, **override in any real deployment** |
| `STOMP_RELAY_URL` | `stomp://127.0.0.1:61613` | broker relay; `off` uses the in-process router |
| `STOMP_RELAY_LOGIN` / `STOMP_RELAY_PASSCODE` | `artemis` / `artemis` | relay credentials |

!!! warning "The relay is not optional at boot"
    With a relay configured, `pipeStomp` **rejects** if the broker is unreachable and the application does not
    start. That is deliberate — a chat service that silently stops delivering is worse than one that refuses to
    boot. Set `STOMP_RELAY_URL=off` to run without a broker.

## REST API

| Method | Path | Notes |
|---|---|---|
| `POST` | `/auth/register` | `{username, password, displayName?}` → user + token; joins `general` |
| `POST` | `/auth/login` | `{username, password}` → token |
| `GET` | `/auth/me` | the caller |
| `GET` | `/channels` | public channels + the caller's private ones |
| `POST` | `/channels` | `{slug, name?, visibility?}` |
| `POST` | `/channels/<id>/members` | owner only, `{username}` |
| `GET` | `/channels/<id>/messages` | `?limit=` (1–200) |
| `POST` | `/threads` | `{channelId, title, visibility?, members?: [username]}` |
| `GET` | `/threads` | threads the caller belongs to |
| `POST` | `/threads/<id>/members` | `{username}` |
| `GET` | `/threads/<id>/messages` | `?limit=` |
| `GET` | `/health` | open |
| `GET` | `/docs` | OpenAPI document |

```shell
B=http://localhost:8080
curl -s -X POST $B/auth/register -H 'content-type: application/json' \
  -d '{"username":"ada","password":"password123","displayName":"Ada"}'
TOKEN=$(curl -s -X POST $B/auth/login -H 'content-type: application/json' \
  -d '{"username":"ada","password":"password123"}' | jq -r .accessToken)
curl -s -H "authorization: Bearer $TOKEN" $B/channels
```

## STOMP over WebSockets

Endpoint `ws://localhost:8080/stomp`, STOMP 1.2. With `@stomp/stompjs`:

```ts
const client = new Client({
  brokerURL: "ws://localhost:8080/stomp",
  connectHeaders: {login: "ada", passcode: jwt},   // the JWT travels in `passcode`
  reconnectDelay: 5000
});

client.onConnect = () => {
  client.subscribe("/topic/channel.1", message => render(message.body));
  client.subscribe("/topic/thread.7", message => render(message.body));
  client.publish({destination: "/app/channel/1/messages", body: JSON.stringify({body: "hello"})});
};
```

| Frame | Destination | Effect |
|---|---|---|
| `SUBSCRIBE` | `/topic/channel.<id>` | live channel messages, guarded by channel visibility |
| `SUBSCRIBE` | `/topic/thread.<id>` | live thread messages, guarded by thread membership |
| `SEND` | `/app/channel/<id>/messages` | persist, then publish to `/topic/channel.<id>` |
| `SEND` | `/app/thread/<id>/messages` | persist, then publish to `/topic/thread.<id>` |

The body may be a JSON envelope (`{"body":"…"}`) or plain text. The published frame **is** the persisted message,
so what a subscriber receives is exactly what `GET …/messages` returns later.

Authentication is the `CONNECT` frame: `passcode` carries the JWT. An invalid token closes the connection before
any subscription exists. Authorisation is `@OnSubscribe`, which returns `false` for a destination the caller may
not read — the subscription is refused with an `ERROR` frame and nothing is ever delivered for it.

### Verified round trip

```
1) bob connects with his JWT            → CONNECTED
2) bob subscribes /topic/thread.1       → allowed (member)
3) bob sends /app/thread/1/messages     → received:
   {"id":1,"body":"hello via stomp","threadId":1,"author":{"username":"bob2",...}}
   and GET /threads/1/messages returns the same row
4) carol subscribes /topic/thread.1     → ERROR: subscription to "/topic/thread.1" was refused
```

## Why a broker instead of the in-process hub

`StompHub` keeps topics and queues inside the process: nothing survives a restart and a second instance does not
share them. With `relay` configured the broker owns them, so scaling out is a matter of starting another
instance. `pipeStomp` puts the relay under the same injectable token, so the controller code is identical either
way — which is what `STOMP_RELAY_URL=off` demonstrates in the tests.

## Tests

```bash
npm run test        # 27 unit tests: ChatPolicy matrix, token signing/verification
npm run test:e2e    # 52 e2e tests: REST, access control, STOMP, rendered UI and assets
npm run test:cov    # unit tests with a 90% gate on the pure logic
```

The e2e suite boots a real server on port `0` against real Postgres with `STOMP_RELAY_URL=off`, so it needs no
broker. The relay path is verified manually against the compose Artemis instance — the same split
`@typeix/resty-stomp` uses for its own suite (fake broker in CI, real broker separately).

`test:cov` measures `chat-policy.service.ts` and `tokens.service.ts`, the two modules whose logic is more than a
database call. Controllers, services and the transport are covered by the e2e suite instead; a percentage over
thin wrappers would suggest precision that is not there.

## Known limitation: long-idle relay sessions

The relay works for active chats (verified round trip above), but a session that stays **idle for ~60s** breaks.
The chain, reconstructed from `docker logs` and the app log:

1. `StompClient` can write a `heart-beat` header but never emits heartbeat frames, so the starter sends `0,0` and
   the connection relies on traffic to look alive.
2. Artemis therefore treats the upstream session as idle and closes it after its 60s connection TTL:
   `AMQ229014: Did not receive data … within the 60000ms connection TTL`.
3. The relay reconnects, but re-sends `SUBSCRIBE` with the **previous** subscription id, and Artemis rejects it:
   `There already is a subscription for: session-1:sub-0`.
4. The client's subscription is now dead on the broker side. Publishes are persisted (the REST read still shows
   them) but never delivered to that subscriber. A publish that lands inside the reconnect window fails outright
   with `broker is disconnected, cannot send SEND` — so during that ~1s gap a `@Destination` handler can drop a
   message that never reached Postgres either.

Measured timeline from one run (uptime seconds after boot):

```
+2s    chat connected
+63s   AMQ229014 … 60000ms connection TTL
+64s   There already is a subscription for: session-1:sub-0   (retried once per second)
+75s   broker is disconnected, cannot send SEND
+140s  AMQ229014 again — the cycle repeats
```

Two `@typeix/resty-stomp` fixes would close this: emit heartbeat frames when a non-zero interval is negotiated, and
use a fresh subscription id (or `UNSUBSCRIBE` first) when a relay session is re-established. Broker-side knobs do
**not** help — `connectionTTL=0` and `connectionTTL=-1` on the STOMP acceptor were both measured and both were
ignored, so the fix belongs in the client.

Until then:

* `STOMP_RELAY_URL=off` runs the in-process `StompHub`, which has no such failure mode — this is what the e2e suite
  uses, and what a demo should use.
* With a relay, a client should reconnect periodically (a `location.reload()` or a fresh `Client`) rather than idle
  for minutes.

## Pitfalls this starter demonstrates

**Class emit order matters.** `ChannelsService` injects `ChannelMembership`; if the membership class is declared
*below* the service in the same file, `@Inject()`'s emitted `__metadata("design:type", …)` runs before the class
binding is initialised and the import throws `Cannot access 'ChannelMembership' before initialization`. Declare
the membership class first.

**`@SecurityConfiguration` resolves factory arguments positionally** from `shared_providers`, not by name. Putting
the `DataSource` first hands the factory a `DataSource` where it expects an authenticator, and the symptom is
`authenticator.add is not a function`.

**resty does not parse request bodies.** A `POST` handler receives the raw `IncomingMessage`;
`src/controllers/json-body.ts` reads JSON and `src/ui/form-body.ts` reads urlencoded form posts — an HTML form
cannot send `application/json`, so the UI needs both.

**`registerHelper` must be called on the Handlebars instance.** `import {registerHelper} from "handlebars"` and a
bare call throws `Cannot read properties of undefined (reading 'helpers')`, because the method needs `this`. Use
`import * as Handlebars from "handlebars"` and `Handlebars.registerHelper(...)`.

**A block partial needs `{{> @partial-block}}`, not `{{{body}}}`.** `{{{body}}}` is Express's convention; with a
block partial it renders an empty page and no error — the symptom is a correct `<head>` and an empty `<body>`.

**`{{json …}}` needs triple-stache.** `{{{json value}}}` emits raw JSON; `{{json value}}` HTML-escapes the quotes and
the page's `window.CHAT` becomes a syntax error.

**Never reuse a class name across two elements.** In the earlier layout the sidebar button and the conversation
pane were both `class="workspace"`; the later rule silently flattened the button into a column with a white
background. A quick guard while writing CSS:
`grep -oE '^\.[a-z-]+' chat.css | sort | uniq -d`. The same trap exists when porting a design: Slate already
ships `.list`, `.thread` and `.details`, so a new rule with one of those names changes the whole shell.

**Do not restate a rule the ported stylesheet already has.** `.composer textarea` and `.msg-text code` are in the
demo's CSS; adding near-identical declarations in the application section shadows them with slightly different
values and makes the two files disagree. Only add what the reference genuinely lacks.

**A stale test file can keep a suite red while every test passes.** The scaffold's `test/app.e2e-spec.ts`
imported a `src/app.module` that had long been replaced by `application.ts`, so it failed to compile — Jest
reported `2 failed` suites while the reported test count was green. Check `Test Suites:` and not just `Tests:`.

**A ported stylesheet's global rules leak into new pages.** Slate sets
`body{display:flex;overflow:hidden}` for its 100vh app shell. A centred auth card inherits
`overflow:hidden`, so on a viewport shorter than the card the bottom — including the "Create an account"
link — is clipped *and* unscrollable, and an error message above the form is cut off the top. The auth page
therefore overrides three declarations: `height:auto` (let the document grow), `overflow-y:auto` (restore
scrolling) and `margin:auto` on the card instead of `place-items:center` (a centred grid item overflows both
ways and clips the top, `margin:auto` collapses to zero when there is no room). Asserted on the shipped
stylesheet by the `ui` suite, because re-extracting the demo CSS is how it regressed once.

**A STOMP connection keeps `server.close()` from ever completing.** Upgraded sockets are not closed by
`closeAllConnections()`, so the e2e `afterAll` has to destroy the sockets it tracked, otherwise the hook times out
and the suite is marked failed.

**A refused subscription closes the connection**, because STOMP has no "deny this one subscription" answer.
Clients should reconnect; `@stomp/stompjs` does that with `reconnectDelay`.

**`deactivate()` on an already-closed client never settles**, which hangs a test rather than failing it. The e2e
suite races it against a timer.

**Do not advertise a `heart-beat` you do not send.** `@StompConfiguration({heartbeat: [...]})` and
`BrokerConfig.heartbeat` both negotiate an interval, but this version of `resty-stomp` emits no heartbeat frames.
Offering 10s shortened Artemis's idle TTL from 60s to 20s — advertising made the connection die *faster*. Both are
left at `0,0` here.

**The `auth()` test helper must merge headers last** — `{headers: {...}, ...init}` lets a call's `content-type`
replace the whole header object and drop `Authorization`, turning every authenticated test into a silent 401.

## Stay in touch

* Author - [Igor Ivanovic](https://twitter.com/igorzg1987)
* Website - [https://typeix.com](https://typeix.com)

## License

Typeix is [MIT licensed](../../LICENCE).
