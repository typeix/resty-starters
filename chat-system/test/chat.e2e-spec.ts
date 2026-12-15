import {createServer, Server} from "http";
import {Socket} from "net";
import {AddressInfo} from "net";
import {pipeServer} from "@typeix/resty";
import {pipeStomp} from "@typeix/resty-stomp";
import {Client} from "@stomp/stompjs";
import {Application} from "@app/application";
import {Database} from "@app/data-store/database";

/**
 * Real listener on port 0, in-process STOMP router (the relay is disabled by
 * `test/env.js`), real Postgres.
 *
 * The relay is deliberately not exercised here: `pipeStomp` refuses to start
 * when the broker is unreachable, and a CI run must not depend on the ActiveMQ
 * container. The relay path is verified manually and documented in the README.
 */
let server: Server;
let port: number;

const TABLES = [
  "chat_messages",
  "chat_thread_members",
  "chat_threads",
  "chat_channel_members",
  "chat_channels",
  "chat_users"
];

interface Reply {
  status: number;
  body: any;
}

/** sockets the server accepted, so teardown can destroy upgraded ones explicitly */
const sockets = new Set<Socket>();

beforeAll(async () => {
  await Database.start({runMigrations: true});
  await Database.get().query(`TRUNCATE ${TABLES.join(", ")} RESTART IDENTITY CASCADE`);
  server = createServer();
  server.on("connection", socket => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
  });
  await pipeServer(server, Application);
  await pipeStomp(server, Application, {});
  await new Promise<void>(resolve => server.listen(0, resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(async () => {
  /**
   * A STOMP connection is upgraded, and `server.close()` waits for it forever —
   * `closeAllConnections()` does not touch upgraded sockets. Destroying them from
   * the connection set is what makes the close callback fire, otherwise the hook
   * times out and Jest marks the suite failed even though every assertion passed.
   */
  for (const socket of sockets) {
    socket.destroy();
  }
  await new Promise<void>(resolve => server.close(() => resolve()));
  await Database.stop();
});

async function call(path: string, init: RequestInit = {}): Promise<Reply> {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, init);
  const text = await response.text();
  let body: any = text;
  try {
    body = JSON.parse(text);
  } catch {
    /* keep text */
  }
  return {status: response.status, body};
}

function json(method: string, payload: any): RequestInit {
  return {
    method,
    headers: {"content-type": "application/json"},
    body: typeof payload === "string" ? payload : JSON.stringify(payload)
  };
}

function auth(token: string, init: RequestInit = {}): RequestInit {
  /**
   * Headers must be merged **last**: `{headers: {...}, ...init}` would let the
   * call's own `content-type` header replace the whole header object and drop
   * the Authorization header, which is a silent 401 in every authenticated test.
   */
  return {
    ...init,
    headers: {authorization: `Bearer ${token}`, ...(init.headers as Record<string, string> ?? {})}
  };
}

async function register(username: string): Promise<{token: string; id: number}> {
  const reply = await call("/auth/register", json("POST", {
    username,
    password: "password123",
    displayName: username.toUpperCase()
  }));
  expect(reply.status).toBe(200);
  return {token: reply.body.accessToken, id: reply.body.user.id};
}

describe("registration and login", () => {

  it("registers a user, returns a token and joins general", async () => {
    const reply = await call("/auth/register", json("POST", {
      username: "alice", password: "password123", displayName: "Alice"
    }));
    expect(reply.status).toBe(200);
    expect(reply.body.user).toEqual({id: 1, username: "alice", displayName: "Alice"});
    expect(reply.body.tokenType).toEqual("Bearer");
    expect(typeof reply.body.accessToken).toEqual("string");

    const channels = await call("/channels", auth(reply.body.accessToken));
    expect(channels.body.channels.map((c: any) => c.slug)).toEqual(["general"]);
  });

  it("never returns the password hash", async () => {
    const reply = await call("/auth/register", json("POST", {username: "hashtest", password: "password123"}));
    expect(JSON.stringify(reply.body)).not.toContain("scrypt$");
  });

  it("defaults displayName to the username", async () => {
    const reply = await call("/auth/register", json("POST", {username: "nodefault", password: "password123"}));
    expect(reply.body.user.displayName).toEqual("nodefault");
  });

  it("rejects a duplicate username with 409", async () => {
    expect((await call("/auth/register", json("POST", {username: "alice", password: "password123"}))).status)
      .toEqual(409);
  });

  it("rejects a short password with 400", async () => {
    expect((await call("/auth/register", json("POST", {username: "shortpw", password: "short"}))).status)
      .toEqual(400);
  });

  it("rejects an invalid username with 400", async () => {
    expect((await call("/auth/register", json("POST", {username: "bad name!", password: "password123"}))).status)
      .toEqual(400);
  });

  it("rejects a malformed JSON body with 400", async () => {
    expect((await call("/auth/register", json("POST", "{not json"))).status).toEqual(400);
  });

  it("rejects a JSON array body with 400", async () => {
    expect((await call("/auth/register", json("POST", "[1,2,3]"))).status).toEqual(400);
  });

  it("logs in with the right password", async () => {
    const reply = await call("/auth/login", json("POST", {username: "alice", password: "password123"}));
    expect(reply.status).toEqual(200);
    expect(reply.body.user.username).toEqual("alice");
  });

  it("answers 401 for a wrong password", async () => {
    expect((await call("/auth/login", json("POST", {username: "alice", password: "nope"}))).status).toEqual(401);
  });

  it("answers 401 for an unknown user", async () => {
    expect((await call("/auth/login", json("POST", {username: "nobody", password: "password123"}))).status)
      .toEqual(401);
  });

  it("serves /auth/me only with a token", async () => {
    const {token} = await register("me-user");
    expect((await call("/auth/me")).status).toEqual(401);
    const reply = await call("/auth/me", auth(token));
    expect(reply.status).toEqual(200);
    expect(reply.body.user.username).toEqual("me-user");
  });

  it("rejects a forged token", async () => {
    const {token} = await register("forge-user");
    const forged = `${token.slice(0, -4)}aaaa`;
    expect((await call("/auth/me", auth(forged))).status).toEqual(401);
  });
});

describe("channels", () => {

  let alice: string;
  let bob: string;
  let bobId: number;

  beforeAll(async () => {
    alice = (await call("/auth/login", json("POST", {username: "alice", password: "password123"}))).body.accessToken;
    const reply = await call("/auth/register", json("POST", {username: "bob", password: "password123"}));
    bob = reply.body.accessToken;
    bobId = reply.body.user.id;
  });

  it("creates a private channel", async () => {
    const reply = await call("/channels", auth(alice, json("POST", {
      slug: "secret", name: "Secret", visibility: "private"
    })));
    expect(reply.status).toEqual(200);
    expect(reply.body.channel).toEqual({id: 2, slug: "secret", visibility: "private"});
  });

  it("hides a private channel from a non-member", async () => {
    const reply = await call("/channels", auth(bob));
    expect(reply.body.channels.map((c: any) => c.slug)).not.toContain("secret");
  });

  it("answers 403 when a non-member reads a private channel", async () => {
    expect((await call("/channels/2/messages", auth(bob))).status).toEqual(403);
  });

  it("lets the owner add a member, and the member may read after that", async () => {
    const add = await call("/channels/2/members", auth(alice, json("POST", {username: "bob"})));
    expect(add.status).toEqual(200);
    expect(add.body.member).toEqual({id: bobId, username: "bob", displayName: "bob"});
    expect((await call("/channels/2/messages", auth(bob))).status).toEqual(200);
  });

  it("answers 403 when a non-owner adds a member", async () => {
    expect((await call("/channels/2/members", auth(bob, json("POST", {username: "alice"})))).status)
      .toEqual(403);
  });

  it("answers 404 for an unknown member", async () => {
    expect((await call("/channels/2/members", auth(alice, json("POST", {username: "ghost"})))).status)
      .toEqual(404);
  });

  it("rejects a duplicate slug with 409", async () => {
    expect((await call("/channels", auth(alice, json("POST", {slug: "secret"})))).status).toEqual(409);
  });

  it("rejects an invalid slug with 400", async () => {
    expect((await call("/channels", auth(alice, json("POST", {slug: "Bad Slug"})))).status).toEqual(400);
  });

  it("includes the private channel for its members", async () => {
    const reply = await call("/channels", auth(bob));
    expect(reply.body.channels.map((c: any) => c.slug)).toEqual(["general", "secret"]);
  });
});

describe("threads", () => {

  let aliceToken: string;
  let bobToken: string;
  let carolToken: string;

  beforeAll(async () => {
    aliceToken = (await call("/auth/login", json("POST", {username: "alice", password: "password123"}))).body.accessToken;
    bobToken = (await call("/auth/login", json("POST", {username: "bob", password: "password123"}))).body.accessToken;
    carolToken = (await register("carol")).token;
  });

  it("creates a private thread with an explicit member list", async () => {
    const reply = await call("/threads", auth(aliceToken, json("POST", {
      channelId: 1, title: "Budget talk", visibility: "private", members: ["bob"]
    })));
    expect(reply.status).toEqual(200);
    expect(reply.body.thread).toMatchObject({channelId: 1, visibility: "private", title: "Budget talk"});
  });

  it("lists a private thread only for its members", async () => {
    const bob = await call("/threads", auth(bobToken));
    expect(bob.body.threads.map((t: any) => t.title)).toEqual(["Budget talk"]);
    const carol = await call("/threads", auth(carolToken));
    expect(carol.body.threads).toEqual([]);
  });

  it("answers 403 for a non-member reading a private thread", async () => {
    expect((await call("/threads/1/messages", auth(carolToken))).status).toEqual(403);
    expect((await call("/threads/1/messages", auth(bobToken))).status).toEqual(200);
  });

  it("adds a member to a thread", async () => {
    const reply = await call("/threads/1/members", auth(aliceToken, json("POST", {username: "carol"})));
    expect(reply.status).toEqual(200);
    expect((await call("/threads/1/messages", auth(carolToken))).status).toEqual(200);
  });

  it("creates a public thread readable by any channel reader", async () => {
    const reply = await call("/threads", auth(aliceToken, json("POST", {
      channelId: 1, title: "Announcements", visibility: "public"
    })));
    expect(reply.status).toEqual(200);
    const carolView = await call(`/threads/${reply.body.thread.id}/messages`, auth(carolToken));
    expect(carolView.status).toEqual(200);
  });

  it("refuses a thread in a channel the caller cannot read", async () => {
    expect((await call("/threads", auth(carolToken, json("POST", {
      channelId: 2, title: "Sneaky", visibility: "private"
    })))).status).toEqual(403);
  });

  it("rejects a too short title with 400", async () => {
    expect((await call("/threads", auth(aliceToken, json("POST", {channelId: 1, title: "ab"})))).status)
      .toEqual(400);
  });

  it("answers 404 for an unknown member", async () => {
    expect((await call("/threads", auth(aliceToken, json("POST", {
      channelId: 1, title: "With ghost", members: ["ghost"]
    })))).status).toEqual(404);
  });
});

describe("ui", () => {

  interface RawPage {
    status: number;
    html: string;
    location: string | null;
    cookie: string;
  }

  /** a page request as a browser makes it: no automatic redirect following */
  async function page(path: string, cookie = ""): Promise<RawPage> {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      headers: cookie ? {cookie} : {},
      redirect: "manual"
    });
    return {
      status: response.status,
      html: await response.text(),
      location: response.headers.get("location"),
      cookie: (response.headers.getSetCookie?.() ?? []).map(c => c.split(";")[0]).join("; ")
    };
  }

  /** a form post, which is urlencoded and answers with a redirect */
  async function submit(path: string, fields: Record<string, string>): Promise<RawPage> {
    const response = await fetch(`http://127.0.0.1:${port}${path}`, {
      method: "POST",
      headers: {"content-type": "application/x-www-form-urlencoded"},
      body: new URLSearchParams(fields).toString(),
      redirect: "manual"
    });
    return {
      status: response.status,
      html: await response.text(),
      location: response.headers.get("location"),
      cookie: (response.headers.getSetCookie?.() ?? []).map(c => c.split(";")[0]).join("; ")
    };
  }

  /** the state block the page hands to the module entry point */
  function stateOf(html: string): any {
    const match = /window\.CHAT = (\{[\s\S]*?\n {2}\});/.exec(html);
    return match ? JSON.parse(match[1].replace(/(\w+):/g, '"$1":')) : null;
  }

  it("redirects a visitor to /login", async () => {
    const response = await page("/");
    expect(response.status).toEqual(302);
    expect(response.location).toEqual("/login");
  });

  it("renders sign-in as its own view, posting to /login", async () => {
    const response = await page("/login");
    expect(response.status).toEqual(200);
    expect(response.html).toContain("Sign in to your workspace");
    expect(response.html).toContain("action=\"/login\"");
    expect(response.html).toContain("href=\"/register\"");
    /** the register form lives on the other page, not in a disclosure here */
    expect(response.html).not.toContain("action=\"/register\"");
  });

  it("renders registration as its own view, posting to /register", async () => {
    const response = await page("/register");
    expect(response.status).toEqual(200);
    expect(response.html).toContain("Create your account");
    expect(response.html).toContain("action=\"/register\"");
    expect(response.html).toContain("href=\"/login\"");
    expect(response.html).not.toContain("action=\"/login\"");
  });

  it("keeps /chat behind a session and redirects instead of answering 401", async () => {
    const response = await page("/chat");
    expect(response.status).toEqual(302);
    expect(response.location).toEqual("/login");
  });

  it("registers through the form, sets a cookie and redirects", async () => {
    const response = await submit("/register", {
      username: "ui-user", password: "password123", displayName: "UI User"
    });
    expect(response.status).toEqual(303);
    expect(response.location).toEqual("/chat");
    expect(response.cookie).toMatch(/^chat_token=/);
  });

  it("renders the chat page with the session and the initial state", async () => {
    const login = await submit("/login", {username: "ui-user", password: "password123"});
    const response = await page("/chat", login.cookie);
    expect(response.status).toEqual(200);
    expect(response.html).toContain("typeix chat");
    const state = stateOf(response.html);
    expect(state.user.username).toEqual("ui-user");
    expect(state.stompPath).toEqual("/stomp");
    expect(state.token).toMatch(/^eyJ/);
    expect(state.channels.map((c: any) => c.name)).toContain("General");
  });

  it("uses the token it renders for the API", async () => {
    const login = await submit("/login", {username: "ui-user", password: "password123"});
    const state = stateOf((await page("/chat", login.cookie)).html);
    const me = await call("/auth/me", auth(state.token));
    expect(me.status).toEqual(200);
    expect(me.body.user.username).toEqual("ui-user");
  });

  it("escapes user data in the markup", async () => {
    /** a channel name is user input and must never become live HTML */
    const login = await submit("/login", {username: "ui-user", password: "password123"});
    const state = stateOf((await page("/chat", login.cookie)).html);
    await call("/channels", auth(state.token, json("POST", {
      slug: "ui-xss", name: "<img src=x onerror=alert(1)>"
    })));
    const html = (await page("/chat", login.cookie)).html;
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;img");
  });

  it("re-renders the login page with an error for bad credentials", async () => {
    const response = await submit("/login", {username: "ui-user", password: "wrong"});
    expect(response.status).toEqual(303);
    expect(response.location).toMatch(/^\/login\?error=/);
    const rendered = await page(response.location);
    expect(rendered.html).toContain("Invalid username or password");
  });

  it("reports a duplicate username on the register page and keeps the typed fields", async () => {
    /**
     * Self-contained on purpose: registering the name here rather than relying on
     * an earlier test means this assertion holds when the file is run in isolation
     * (`jest -t`), not only in declaration order.
     */
    const name = `dup${Date.now().toString().slice(-6)}`;
    expect((await submit("/register", {username: name, password: "password123"})).location).toEqual("/chat");

    const response = await submit("/register", {
      username: name, password: "password123", displayName: "Duplicate"
    });
    expect(response.location).toMatch(/^\/register\?/);
    /** the query is form-encoded, so `+` is a space — parse it, do not just decode */
    const error = new URLSearchParams(response.location.split("?")[1]).get("error");
    expect(error).toContain("already taken");

    const rendered = await page(response.location);
    expect(rendered.html).toContain(`value="${name}"`);
  });

  it("clears the cookie on logout and sends the visitor back to /login", async () => {
    const logout = await submit("/logout", {});
    expect(logout.status).toEqual(303);
    expect(logout.location).toEqual("/login");
    const after = await page("/chat", logout.cookie);
    expect(after.status).toEqual(302);
  });

  it("ignores a forged cookie and redirects", async () => {
    const response = await page("/chat", "chat_token=not-a-token");
    expect(response.status).toEqual(302);
    expect(response.location).toEqual("/login");
  });

  it("serves the stylesheet and the stomp bundle", async () => {
    const css = await fetch(`http://127.0.0.1:${port}/assets/chat.css`);
    expect(css.status).toEqual(200);
    expect(css.headers.get("content-type")).toContain("text/css");

    const bundle = await fetch(`http://127.0.0.1:${port}/assets/stomp.umd.min.js`);
    expect(bundle.status).toEqual(200);
    expect((await bundle.text()).length).toBeGreaterThan(10000);
  });

  it("undoes the shell's overflow clip on the auth pages", async () => {
    /**
     * Slate's global `body` rule is `display:flex;overflow:hidden`, which is right
     * for the 100vh app shell and wrong for a centred card: content taller than the
     * viewport is clipped *and* unscrollable, so the link at the bottom of the card
     * cannot be clicked and an error message above it is cut off.
     *
     * The override is three declarations and all three are load-bearing, so they are
     * asserted on the shipped stylesheet — re-extracting the demo CSS is exactly how
     * this regressed once already.
     */
    const sheet = await (await fetch(`http://127.0.0.1:${port}/assets/chat.css`)).text();
    const rule = /body\.auth-page\{[^}]*\}/.exec(sheet);
    expect(rule).not.toBeNull();
    expect(rule[0]).toContain("overflow-y:auto");
    expect(rule[0]).toContain("height:auto");
    /** a centred grid item overflows both ways and clips the top; margin does not */
    expect(sheet).toMatch(/\.auth-card\{[^}]*margin:auto/);
  });

  it("keeps every absolute pseudo-element inside a positioned ancestor", async () => {
    /**
     * A decorative `::after` declared `position:absolute; inset:0` is harmless while
     * its element is positioned — it paints inside the element's own box. Un-position
     * the element and `inset:0` resolves against the **initial containing block**, so
     * the decoration becomes a full-viewport overlay. On the auth pages a
     * `position:static` override on `.logo` did exactly that: a 45%-white gradient
     * covered the card, invisible against white but swallowing every click on the
     * Sign in button and the "Create an account" link.
     *
     * Two invariants, both static properties of the stylesheet — which is why the
     * computed-style tests could not see it:
     *
     * 1. no rule declares `position:static`, because `static` is the initial value
     *    and writing it only ever removes a positioning context;
     * 2. every `::before`/`::after` with `inset:` belongs to a positioned base.
     */
    const sheet = await (await fetch(`http://127.0.0.1:${port}/assets/chat.css`)).text();

    /**
     * Comments are stripped first: they can mention `position:static` while
     * explaining why it is wrong, and the parse below would attribute that text to
     * whichever selector follows.
     */
    const source = sheet.replace(/\/\*[\s\S]*?\*\//g, "");

    /** selector -> declarations, for the simple rules this stylesheet uses */
    const rules = new Map<string, string>();
    for (const match of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const selector = match[1].trim();
      rules.set(selector, `${rules.get(selector) ?? ""} ${match[2]}`);
    }

    /** `static` is the default, so naming it is always an override worth reviewing */
    const unpositioned = [...rules]
      .filter(([, body]) => /position\s*:\s*static/.test(body))
      .map(([selector]) => selector);
    expect(unpositioned).toEqual([]);

    const floating = [];
    for (const [selector, body] of rules) {
      if (!/::(before|after)/.test(selector) || !/inset\s*:/.test(body)) {
        continue;
      }
      const base = selector.replace(/::(before|after).*$/, "").trim();
      if (!/position\s*:\s*(relative|absolute|fixed|sticky)/.test(rules.get(base) ?? "")) {
        floating.push(selector);
      }
    }
    expect(floating).toEqual([]);
  });

  it("inlines the critical affordances so they survive a missing stylesheet", async () => {
    /**
     * A page whose stylesheet did not load falls back to `cursor: default` on a
     * `<button>`, which reads as "not clickable". The affordance rules are
     * therefore duplicated inline in the layout: hand over buttons and links,
     * I-beam over text fields, barred over a disabled control. They are the same
     * declarations as `chat.css`, and only those — no layout lives here.
     */
    for (const path of ["/login", "/register"]) {
      const html = (await page(path)).html;
      const inline = /<style>([\s\S]*?)<\/style>/.exec(html);

      expect({path, inline: Boolean(inline)}).toEqual({path, inline: true});
      expect(inline[1]).toMatch(/\.auth-card button[^{]*\{[^}]*cursor: pointer/);
      expect(inline[1]).toMatch(/\.auth-card a[^{]*\{[^}]*cursor: pointer/);
      expect(inline[1]).toMatch(/\.auth-card a \{ text-decoration: underline/);
      expect(inline[1]).toMatch(/cursor: text/);
      expect(inline[1]).toMatch(/cursor: not-allowed/);
      /** the inline block must not carry layout, or it would drift from the design */
      expect(inline[1]).not.toMatch(/padding|margin|width|display\s*:/);
    }
  });

  it("gives every auth control the cursor its affordance implies", async () => {
    /**
     * The browser default for a text field is `cursor:auto`, which is an arrow over
     * the padding and an I-beam only over the text — so the field does not read as
     * editable. Each control therefore names its cursor, and the links underline:
     * `text-decoration:none` plus a colour made them look like coloured text.
     *
     * Asserted on the shipped stylesheet for the same reason as the overflow test:
     * this file starts from the design reference's CSS.
     */
    const sheet = await (await fetch(`http://127.0.0.1:${port}/assets/chat.css`)).text();

    expect(sheet).toMatch(/body\.auth-page [^{]*\{[^}]*cursor:text/);
    expect(sheet).toMatch(/body\.auth-page [^{]*button\{[^}]*cursor:pointer/);
    expect(sheet).toMatch(/body\.auth-page a\{[^}]*cursor:pointer[^}]*text-decoration:underline/);
    expect(sheet).toMatch(/:disabled[^{]*\{[^}]*cursor:not-allowed/);
  });

  it("versions the stylesheet and asks the browser to revalidate", async () => {
    /**
     * A cached `chat.css` makes a fix look broken, which is exactly how the cursor
     * and link changes appeared to have no effect. Two defences: the page links the
     * file with its mtime as `?v=`, and both the page and the asset are served
     * `no-cache` so the browser revalidates instead of trusting its copy.
     */
    const login = await fetch(`http://127.0.0.1:${port}/login`);
    const html = await login.text();

    expect(login.headers.get("cache-control")).toEqual("no-cache");
    expect(html).toMatch(/href="\/assets\/chat\.css\?v=\d+"/);

    const css = await fetch(`http://127.0.0.1:${port}/assets/chat.css`);
    expect(css.headers.get("cache-control")).toEqual("no-cache");
    expect(css.headers.get("last-modified")).toBeTruthy();
    expect(css.headers.get("content-type")).toContain("text/css");
  });

  it("submits both auth forms with a real button and real links", async () => {
    /**
     * A submit button keeps Enter-to-submit and the `required` checks; a link is an
     * anchor so it navigates, middle-clicks and can be copied. Neither is faked with
     * the other element.
     */
    for (const path of ["/login", "/register"]) {
      const html = (await page(path)).html;

      expect({path, button: /<button type="submit" class="auth-submit">/.test(html)})
        .toEqual({path, button: true});
      expect({path, insideForm: /<form method="post" action="\/\w+" class="auth-form">[\s\S]*?auth-submit/.test(html)})
        .toEqual({path, insideForm: true});
      expect({path, link: /<a class="auth-link" href="\/(login|register)">/.test(html)})
        .toEqual({path, link: true});
    }
  });

  it("serves the client as ES modules the page imports", async () => {
    /** the chat page loads one entry point as a module; nothing is bundled */
    const login = await submit("/login", {username: "ui-user", password: "password123"});
    const html = (await page("/chat", login.cookie)).html;
    expect(html).toContain("type=\"module\"");
    expect(html).toContain("src=\"/assets/js/main.js\"");

    const entry = await fetch(`http://127.0.0.1:${port}/assets/js/main.js`);
    expect(entry.status).toEqual(200);
    expect(entry.headers.get("content-type")).toContain("javascript");

    const source = await entry.text();
    expect(source).toMatch(/^import \{Application\} from "\.\/app\/application\.js";$/m);
    /** the entry point only composes; it touches no DOM itself */
    expect(source).not.toContain("querySelector");
  });

  it("serves every module of the layered client", async () => {
    /**
     * The tree is app/ core/ model/ ui/ plus the entry point. Every file has to be
     * reachable through `/assets`: a missing module is a blank page with a console
     * error, not a server fault, so it needs a test.
     */
    const modules = [
      "main",
      "app/application", "app/chat-store",
      "core/api-client", "core/dom", "core/stomp-transport", "core/toast-host",
      "model/avatar", "model/formatter", "model/timeline",
      "ui/composer", "ui/conversation-list", "ui/details-panel", "ui/message-list",
      "ui/new-conversation-forms", "ui/view"
    ];

    for (const name of modules) {
      const response = await fetch(`http://127.0.0.1:${port}/assets/js/${name}.js`);
      expect({name, status: response.status}).toEqual({name, status: 200});
      expect({name, sized: (await response.text()).length > 200}).toEqual({name, sized: true});
    }
  });

  it("writes the client as classes on a layered import graph", async () => {
    /** architecture guard: no IIFE, `class` where there is behaviour, one-way imports */
    const read = async (name) =>
      (await fetch(`http://127.0.0.1:${port}/assets/js/${name}.js`)).text();

    const [application, view, store, entry] = await Promise.all(
      ["app/application", "ui/view", "app/chat-store", "main"].map(read)
    );

    for (const source of [application, view, store]) {
      expect(source).toMatch(/^export class \w+/m);
      expect(source).not.toContain("(function () {");
    }

    /** the store is observable, and views inherit a listener lifecycle */
    expect(store).toContain("extends EventTarget");
    expect(view).toContain("AbortController");
    /** the composition root is the only module allowed to import views */
    expect(entry).not.toContain("/ui/");
  });

  it("serves no module that assigns HTML from data", async () => {
    /**
     * The formatter is the only place user text becomes markup, so its guarantees
     * are asserted across every shipped module: no HTML-string assignment, and
     * links only recognised for a scheme allowlist.
     */
    const modules = [
      "main", "app/application", "app/chat-store", "core/api-client", "core/dom",
      "core/stomp-transport", "core/toast-host", "model/avatar", "model/formatter",
      "model/timeline", "ui/composer", "ui/conversation-list", "ui/details-panel",
      "ui/message-list", "ui/new-conversation-forms", "ui/view"
    ];
    const sources = await Promise.all(
      modules.map(async (name) => (await fetch(`http://127.0.0.1:${port}/assets/js/${name}.js`)).text())
    );
    const all = sources.join("\n");

    expect(all).not.toMatch(/\.(innerHTML|outerHTML)\s*=/);
    expect(all).not.toContain("insertAdjacentHTML(");
    expect(all).toContain("createElementNS");
    expect(all).toContain("noopener noreferrer");
    /** the anchor pattern is `[label](https?://…|mailto:…)` and nothing else */
    expect(all).toContain("(?:https?:\\/\\/|mailto:)");
  });



  it("refuses a module path that escapes public/", async () => {
    /** the route now accepts slashes, so the resolved path is checked against its root */
    for (const attempt of ["js/../package.json", "js/../../package.json", "..%2Fpackage.json"]) {
      const response = await fetch(`http://127.0.0.1:${port}/assets/${attempt}`);
      expect({attempt, status: response.status}).toEqual({attempt, status: 404});
    }
  });

  it("renders the Slate shell with a locked composer before a selection", async () => {
    const login = await submit("/login", {username: "ui-user", password: "password123"});
    const html = (await page("/chat", login.cookie)).html;
    /** the four regions of the design: rail, conversation list, thread, details */
    expect(html).toContain("class=\"rail\"");
    expect(html).toContain("class=\"list\"");
    expect(html).toContain("class=\"thread\"");
    expect(html).toContain("class=\"details\"");
    expect(html).toContain("cwrap is-locked");
    expect(html).toContain("Select a channel to start talking");
    expect(html).toContain("id=\"toasts\"");
  });

  it("renders a conversation row per channel with the tinted avatar", async () => {
    const login = await submit("/login", {username: "ui-user", password: "password123"});
    const html = (await page("/chat", login.cookie)).html;
    expect(html).toContain("data-kind=\"channel\"");
    expect(html).toContain("data-label");
    /** `{{avatar name}}` emits the same 48×48 tinted square the design uses */
    expect(html).toMatch(/<rect width="48" height="48" fill="#[0-9A-F]{6}"\/>/);
  });

  it("answers 404 for an unknown asset", async () => {
    expect((await fetch(`http://127.0.0.1:${port}/assets/missing.js`)).status).toEqual(404);
  });

  it("cannot be used to read outside public/", async () => {
    /** the route pattern has no slash, and the pattern is what enforces it */
    expect((await fetch(`http://127.0.0.1:${port}/assets/..%2Fpackage.json`)).status).toEqual(404);
  });
});

describe("stomp", () => {

  let bobToken: string;
  let carolToken: string;
  let bob: Client;

  async function connect(token: string, login: string): Promise<Client> {
    const client = new Client({
      brokerURL: `ws://127.0.0.1:${port}/stomp`,
      connectHeaders: {login, passcode: token},
      reconnectDelay: 0,
      debug: () => undefined
    });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("stomp connect timeout")), 10000);
      client.onConnect = () => {
 clearTimeout(timer); resolve(); 
};
      client.onStompError = frame => {
 clearTimeout(timer); reject(new Error(frame.headers.message)); 
};
      client.onWebSocketClose = () => {
 clearTimeout(timer); reject(new Error("socket closed")); 
};
      client.activate();
    });
    return client;
  }

  /**
   * A protocol error is followed by the server closing the socket, and
   * `deactivate()` on an already-closed client never settles — so closing is
   * raced against a timer instead of awaited directly.
   */
  async function safeDeactivate(client: Client): Promise<void> {
    if (!client.active) {
      return;
    }
    await Promise.race([
      client.deactivate(),
      new Promise<void>(resolve => setTimeout(resolve, 1000))
    ]);
  }

  /** resolves with the ERROR frame message, or "CLOSED" if the socket just drops */
  function nextError(client: Client): Promise<string> {
    return new Promise<string>(resolve => {
      client.onStompError = frame => resolve(frame.headers.message ?? "ERROR");
      client.onWebSocketClose = () => resolve("CLOSED");
    });
  }

  function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | "TIMEOUT"> {
    return Promise.race([promise, new Promise<"TIMEOUT">(resolve => setTimeout(() => resolve("TIMEOUT"), ms))]);
  }

  beforeAll(async () => {
    bobToken = (await call("/auth/login", json("POST", {username: "bob", password: "password123"}))).body.accessToken;
    carolToken = (await call("/auth/login", json("POST", {username: "carol", password: "password123"}))).body.accessToken;
    bob = await connect(bobToken, "bob");
  });

  afterAll(async () => {
    await safeDeactivate(bob);
  });

  it("refuses a connection without a passcode", async () => {
    await expect(connect("", "anonymous")).rejects.toThrow();
  });

  it("refuses a connection with an invalid token", async () => {
    await expect(connect("not-a-token", "bob")).rejects.toThrow();
  });

  it("persists a channel message and publishes it to subscribers", async () => {
    const delivered = new Promise<string>(resolve => {
      bob.subscribe("/topic/channel.1", message => resolve(message.body));
    });
    bob.publish({destination: "/app/channel/1/messages", body: JSON.stringify({body: "hello general"})});
    const frame = await Promise.race([
      delivered,
      new Promise<string>(resolve => setTimeout(() => resolve("TIMEOUT"), 8000))
    ]);
    expect(frame).not.toEqual("TIMEOUT");
    const payload = JSON.parse(frame);
    expect(payload.body).toEqual("hello general");
    expect(payload.author.username).toEqual("bob");

    const history = await call("/channels/1/messages", auth(bobToken));
    expect(history.body.messages.map((m: any) => m.body)).toContain("hello general");
  });

  it("accepts a bare body as well as a JSON envelope", async () => {
    const delivered = new Promise<string>(resolve => {
      const sub = bob.subscribe("/topic/channel.1", message => {
        sub.unsubscribe();
        resolve(message.body);
      });
    });
    bob.publish({destination: "/app/channel/1/messages", body: "plain text"});
    const frame = await Promise.race([
      delivered,
      new Promise<string>(resolve => setTimeout(() => resolve("TIMEOUT"), 8000))
    ]);
    expect(JSON.parse(frame).body).toEqual("plain text");
  });

  it("refuses a message from a caller who cannot read the channel", async () => {
    const client = await connect(carolToken, "carol");
    const outcome = nextError(client);
    client.publish({destination: "/app/channel/2/messages", body: "sneaky"});
    expect(await withTimeout(outcome, 8000)).not.toEqual("TIMEOUT");

    /** the security-relevant assertion: nothing was written */
    const history = await call("/channels/2/messages", auth(bobToken));
    expect(history.body.messages.map((m: any) => m.body)).not.toContain("sneaky");
    await safeDeactivate(client);
  });

  it("refuses a subscription to a private thread for a non-member", async () => {
    const owner = (await call("/auth/login", json("POST", {username: "alice", password: "password123"}))).body.accessToken;
    const reply = await call("/threads", auth(owner, json("POST", {
      channelId: 1, title: "Bob only", visibility: "private", members: ["bob"]
    })));
    expect(reply.status).toEqual(200);
    const threadId = reply.body.thread.id;

    const client = await connect(carolToken, "carol");
    let leaked = false;
    const outcome = nextError(client);
    client.subscribe(`/topic/thread.${threadId}`, () => {
 leaked = true; 
});
    const message = await withTimeout(outcome, 8000);
    expect(message).not.toEqual("TIMEOUT");
    expect(String(message)).toMatch(/refused|CLOSED/);
    expect(leaked).toBe(false);
    await safeDeactivate(client);
  });
});
