import {Controller, GET, Inject, POST} from "@typeix/resty";
import {IncomingMessage, ServerResponse} from "http";
import {ApiExcludeController} from "@typeix/resty-swagger";
import {Identity} from "@typeix/resty-security";
import {ChannelsService} from "@app/services/channels.service";
import {ThreadsService} from "@app/services/threads.service";
import {TokensService} from "@app/services/tokens.service";
import {UsersService} from "@app/services/users.service";
import {STOMP_PATH} from "@app/config";
import {TemplateEngineService} from "@app/ui/templating-engine.service";
import {readFormBody, field} from "@app/ui/form-body";
import {clearSessionCookie, readCookie, redirect, writeSessionCookie} from "@app/ui/http-helpers";
import {assetVersion} from "@app/ui/asset-version";

interface Session {
  token: string;
  identity: Identity;
}

/**
 * The browser-facing surface: server-rendered pages plus the form posts behind
 * them.
 *
 * These routes are `allow()` in `security-rules.ts` because a browser
 * authenticates with a **cookie**, not an `Authorization` header. Each page
 * resolves its own session, which is also why a signed-out visitor gets a `303`
 * to `/login` rather than a JSON `401` — the right answer for a page, the wrong
 * one for an API.
 *
 * `@ApiExcludeController` keeps the HTML routes out of the OpenAPI document,
 * which describes the JSON API.
 */
@ApiExcludeController()
@Controller({path: "/"})
export class UiController {

  @Inject() private engine: TemplateEngineService;
  @Inject() private tokens: TokensService;
  @Inject() private users: UsersService;
  @Inject() private channels: ChannelsService;
  @Inject() private threads: ThreadsService;

  /**
   * `GET /` — send the visitor to the right page.
   *
   * A redirect rather than a page of its own, so the two landing states keep one
   * URL each and a bookmark to `/` always works.
   */
  @GET()
  async index(@Inject() request: IncomingMessage, @Inject() response: ServerResponse): Promise<void> {
    redirect(response, await this.sessionOf(request) ? "/chat" : "/login", 302);
  }

  /**
   * `GET /login` — the sign-in page, or a bounce to the chat.
   *
   * The error message rides in the query string because this is a `GET` that
   * follows a form post: `renderPage` only renders, it never holds state, so the
   * one thing a failed login needs to carry is the reason and the username that
   * was typed.
   */
  @GET("login")
  async loginPage(@Inject() request: IncomingMessage, @Inject() response: ServerResponse): Promise<void> {
    if (await this.sessionOf(request)) {
      redirect(response, "/chat", 302);
      return;
    }
    this.renderAuth(request, response, "login", "Sign in");
  }

  /**
   * `GET /register` — the account-creation page.
   *
   * A view of its own rather than a disclosure on `/login`: the two forms ask for
   * different fields, fail for different reasons, and a link is a better
   * affordance than a collapsed `<details>`. Signed-in visitors are sent to the
   * chat, exactly as on `/login`.
   */
  @GET("register")
  async registerPage(@Inject() request: IncomingMessage, @Inject() response: ServerResponse): Promise<void> {
    if (await this.sessionOf(request)) {
      redirect(response, "/chat", 302);
      return;
    }
    this.renderAuth(request, response, "register", "Create account");
  }

  /**
   * `GET /chat` — the application shell, rendered with its initial state.
   *
   * Everything the page needs for a first paint is fetched here — user, channels,
   * threads — so the browser script only has to add what a page load cannot:
   * history for the selected conversation and live frames.
   *
   * Two session edge cases resolve to the login page rather than an error: no
   * cookie at all, and a valid token whose account no longer exists. The second one
   * also clears the cookie, otherwise the browser would keep presenting a token
   * that can never work.
   *
   * The token is passed into the template because the browser needs the same JWT
   * for the STOMP `CONNECT` frame — the documented trade-off of not setting
   * `HttpOnly` on the cookie.
   */
  @GET("chat")
  async chatPage(@Inject() request: IncomingMessage, @Inject() response: ServerResponse): Promise<void> {
    const session = await this.sessionOf(request);
    if (!session) {
      redirect(response, "/login", 302);
      return;
    }
    const user = await this.users.findById(TokensService.userIdOf(session.identity));
    if (!user) {
      clearSessionCookie(response);
      redirect(response, "/login", 302);
      return;
    }
    const [channels, threads] = await Promise.all([
      this.channels.listFor(user.id),
      this.threads.listForUser(user.id)
    ]);
    this.renderPage(response, "chat", {
      title: "Chat",
      bodyClass: "chat-page",
      token: session.token,
      stompPath: STOMP_PATH,
      user: {...UsersService.publicView(user), initial: this.initialOf(user.displayName)},
      channels: channels.map(channel => ({
        id: channel.id,
        slug: channel.slug,
        name: channel.name,
        isPrivate: channel.visibility === "private"
      })),
      threads: threads.map(thread => ({
        id: thread.id,
        title: thread.title,
        isPrivate: thread.visibility === "private"
      }))
    });
  }

  /**
   * `POST /login` — form login.
   *
   * A failure redirects back to `/login` with the reason instead of answering an
   * error status: a browser posting an HTML form expects a page it can show, and a
   * `401` body would be rendered as raw text. Success sets the cookie and goes to
   * the chat with `303`, so a refresh does not repost the form.
   *
   * The submitted username rides back in the query string so a failed attempt
   * keeps the field filled; it is re-escaped by the template on render.
   */
  @POST("login")
  async login(@Inject() request: IncomingMessage, @Inject() response: ServerResponse): Promise<void> {
    const form = await readFormBody(request);
    const username = field(form, "username");
    const user = await this.users.authenticate(username, form.get("password") ?? "");
    if (!user) {
      redirect(response, "/login?" + new URLSearchParams({
        error: "Invalid username or password",
        username
      }).toString());
      return;
    }
    writeSessionCookie(response, this.tokens.issue(user));
    redirect(response, "/chat");
  }

  /**
   * `POST /register` — form registration, also signing the new user in.
   *
   * Separate from `/login` in both directions: its own page, its own endpoint, and
   * its own failure target. The `try` covers everything from validation to the
   * default channel, because a form post reports a problem by re-rendering — a
   * duplicate username and a weak password both come back on the **register** page
   * rather than as a status code the browser cannot display, or as a message on a
   * page the user is no longer looking at.
   */
  @POST("register")
  async register(@Inject() request: IncomingMessage, @Inject() response: ServerResponse): Promise<void> {
    const form = await readFormBody(request);
    const username = field(form, "username");
    const displayName = (form.get("displayName") ?? "").trim();
    try {
      const user = await this.users.register({
        username,
        password: field(form, "password"),
        displayName: displayName || undefined
      });
      await this.channels.ensureDefaultChannel(user.id);
      writeSessionCookie(response, this.tokens.issue(user));
      redirect(response, "/chat");
    } catch (error) {
      const message = error instanceof Error ? error.message : "registration failed";
      redirect(response, "/register?" + new URLSearchParams({error: message, username, displayName}).toString());
    }
  }

  /**
   * `POST /logout` — drop the cookie.
   *
   * Clearing the cookie is the whole logout: the token stays technically valid
   * until it expires, but nothing in the browser presents it any more. A real
   * revocation list is out of scope here and noted in the README.
   */
  @POST("logout")
  logout(@Inject() response: ServerResponse): void {
    clearSessionCookie(response);
    redirect(response, "/login");
  }

  /**
   * the cookie, when it holds a token this key still accepts.
   *
   * Verification is the same `JwtVerifier` the API uses, so a token minted for the
   * REST surface works as a cookie and vice versa — one identity, two transports.
   */
  private async sessionOf(request: IncomingMessage): Promise<Session | null> {
    const token = readCookie(request);
    if (!token) {
      return null;
    }
    const identity = await this.tokens.verify(token);
    return identity ? {token, identity} : null;
  }

  /** the single letter Slack-style avatars show */
  private initialOf(name: string): string {
    return (name ?? "?").trim().charAt(0).toUpperCase() || "?";
  }

  /**
   * Render one of the two auth pages with whatever the last post left behind.
   *
   * Both pages share this: the difference is the template and the title. Query
   * values are put through the template's escaping, so a `username` containing
   * markup is rendered as text, not as HTML.
   */
  private renderAuth(
    request: IncomingMessage,
    response: ServerResponse,
    template: "login" | "register",
    title: string
  ): void {
    const url = new URL(`http://localhost${request.url ?? "/"}`);
    this.renderPage(response, template, {
      title,
      bodyClass: "auth-page",
      error: url.searchParams.get("error"),
      form: {
        username: url.searchParams.get("username") ?? "",
        displayName: url.searchParams.get("displayName") ?? ""
      }
    });
  }

  /**
   * Render a template straight onto the response.
   *
   * Bypasses the `@Render` interceptor on purpose: these handlers already hold the
   * response object for the redirects, and returning a buffer would make resty
   * write a second time. `Content-Length` is set explicitly because the body is a
   * buffer, not a stream.
   */
  private renderPage(response: ServerResponse, template: string, data: Record<string, any>): void {
    /**
     * `assetVersion` is injected here rather than at each call site: every page
     * includes the layout, so every page needs the cache-busting value, and a new
     * page should not have to remember it.
     */
    const html = this.engine.compileAndRender(template, {...data, assetVersion: assetVersion()});
    response.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Length": html.length,
      /** the page embeds `?v=`, but the document itself must not be cached either */
      "Cache-Control": "no-cache"
    });
    response.end(html);
  }
}
