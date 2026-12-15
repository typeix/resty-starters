import {Inject, Injectable, Logger} from "@typeix/resty";
import {RouterError} from "@typeix/resty";
import {
  Destination,
  FrameBody,
  FrameHeader,
  FrameHeaders,
  FrameParam,
  OnConnect,
  OnDisconnect,
  OnSubscribe,
  StompController,
  StompHub,
  StompLink
} from "@typeix/resty-stomp";
import {STOMP_PATH} from "@app/config";
import {ChatPolicy} from "@app/services/chat-policy.service";
import {MessagesService} from "@app/services/messages.service";
import {TokensService} from "@app/services/tokens.service";
import {UsersService} from "@app/services/users.service";

/**
 * The chat transport.
 *
 * One controller instance per connection, created in a child injector, so
 * `this.link` is that client's socket and `attributes` is that client's
 * identity. Everything else is a normal provider.
 *
 * Authentication happens in `@OnConnect`: the client sends `passcode` as its
 * JWT, and a rejected token closes the connection before any subscription can
 * be registered. Authorisation happens in two more places — `@OnSubscribe` for
 * reading a destination, and the `@Destination` handlers for writing — both
 * asking `ChatPolicy`, the same object the REST controllers use.
 */
@Injectable()
@StompController({path: STOMP_PATH})
export class ChatStompController {

  @Inject() private link: StompLink;
  @Inject() private hub: StompHub;
  @Inject() private logger: Logger;
  @Inject() private tokens: TokensService;
  @Inject() private users: UsersService;
  @Inject() private messages: MessagesService;
  @Inject() private policy: ChatPolicy;

  /**
   * STOMP has no `Authorization` header convention for WebSockets, so the JWT
   * travels in `passcode`, which every client can set. `login` is accepted for
   * clients that insist on sending one, but the token is what is trusted.
   */
  @OnConnect()
  async connect(@FrameHeaders() headers: Record<string, string>): Promise<object> {
    const token = (headers.passcode ?? "").replace(/^Bearer\s+/i, "").trim();
    const identity = await this.tokens.verify(token);
    if (!identity) {
      throw new RouterError("chat: invalid or missing passcode", 401);
    }
    const user = await this.users.findById(TokensService.userIdOf(identity));
    if (!user) {
      throw new RouterError("chat: unknown user", 401);
    }
    this.link.identity = identity;
    this.logger.info({user: user.username, connection: this.link.id}, "chat connected");
    return {uid: user.id, username: user.username};
  }

  /**
   * Refusing here prevents the subscription, so a client that guesses a private
   * destination learns nothing: it never receives a message for it.
   */
  @OnSubscribe("/topic/**")
  async guard(@FrameHeader("destination") destination: string): Promise<boolean> {
    const allowed = await this.policy.canSubscribe(destination ?? "", this.uid());
    if (!allowed) {
      this.logger.warn({destination, uid: this.uid()}, "chat subscription refused");
    }
    return allowed;
  }

  /** send to a channel: persist first, then fan out to its subscribers */
  @Destination("/app/channel/<id>/messages")
  async sendToChannel(
    @FrameParam("id") id: string,
    @FrameBody("utf8") raw: string
  ): Promise<void> {
    const channelId = Number(id);
    const uid = this.uid();
    await this.policy.assertReadChannel(channelId, uid);
    const message = await this.messages.postToChannel(channelId, uid, this.bodyOf(raw));
    this.hub.publish(ChatPolicy.channelDestination(channelId), await this.messages.viewOf(message));
  }

  /** send to a thread: same policy as reading it */
  @Destination("/app/thread/<id>/messages")
  async sendToThread(
    @FrameParam("id") id: string,
    @FrameBody("utf8") raw: string
  ): Promise<void> {
    const threadId = Number(id);
    const uid = this.uid();
    await this.policy.assertReadThread(threadId, uid);
    const message = await this.messages.postToThread(threadId, uid, this.bodyOf(raw));
    this.hub.publish(ChatPolicy.threadDestination(threadId), await this.messages.viewOf(message));
  }

  /**
   * The socket closed — log it, nothing to clean up.
   *
   * Subscriptions belong to the connection, so the broker releases them. This hook
   * exists so a disconnect is visible in the log next to the matching `connected`
   * line, which is what makes a reconnect loop diagnosable.
   */
  @OnDisconnect()
  bye(): void {
    this.logger.info({connection: this.link.id}, "chat disconnected");
  }

  /**
   * the numeric id resolved in `@OnConnect` and stored on the connection.
   *
   * Read from `link.attributes` rather than from a field so it survives whatever
   * scope the handler runs in. Throws instead of defaulting: an unauthenticated
   * connection must not silently write as user `undefined`.
   */
  private uid(): number {
    const uid = this.link.attributes?.uid;
    if (typeof uid !== "number") {
      throw new RouterError("chat: connection is not authenticated", 401);
    }
    return uid;
  }

  /**
   * Accept both a JSON envelope (`{"body":"hi"}`) and a bare body, because
   * `@stomp/stompjs` users often publish plain text.
   */
  private bodyOf(raw: string): string {
    const text = (raw ?? "").trim();
    if (!text.startsWith("{")) {
      return text;
    }
    try {
      const parsed = JSON.parse(text);
      return typeof parsed?.body === "string" ? parsed.body : text;
    } catch {
      return text;
    }
  }
}
