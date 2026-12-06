/**
 * STOMP transport.
 *
 * Subclasses `EventTarget`, so consumers subscribe to `state` and `message`
 * events instead of having callbacks injected — which means a view can be
 * destroyed without the transport holding a reference to it.
 *
 * Emits:
 * - `state`   detail `{state: "connecting"|"live"|"down", message?: string}`
 * - `message` detail `{kind, id, message}` for the conversation it is subscribed to
 */

/** the UMD bundle is a classic script, so its export arrives as a global */
const BUNDLE_GLOBAL = "StompJs";

export class StompTransport extends EventTarget {

  /**
   * Topic a conversation publishes to; mirrors `ChatPolicy.channelDestination`.
   * @param {"channel"|"thread"} kind
   * @param {number} id
   */
  static topicOf(kind, id) {
    return `/topic/${kind}.${id}`;
  }

  /**
   * Destination a message is sent to; mirrors the controller's `@Destination`.
   * @param {"channel"|"thread"} kind
   * @param {number} id
   */
  static destinationOf(kind, id) {
    return `/app/${kind}/${id}/messages`;
  }

  /**
   * @param {object} options
   * @param {string} options.stompPath  e.g. `/stomp`
   * @param {string} options.token      JWT, sent as the STOMP `passcode`
   * @param {string} options.username   `login` header value
   * @param {number} [options.reconnectDelay]
   */
  constructor({stompPath, token, username, reconnectDelay = 5000}) {
    super();

    const StompJs = globalThis[BUNDLE_GLOBAL];
    if (!StompJs) {
      throw new Error(`${BUNDLE_GLOBAL} is not loaded; the UMD bundle must precede the module entry point`);
    }

    /** @private */ this._StompJs = StompJs;
    /** @private */ this._subscription = null;
    /** @private */ this._target = {kind: null, id: null};
    /** @private */ this._client = new StompJs.Client({
      brokerURL: `${location.protocol === "https:" ? "wss://" : "ws://"}${location.host}${stompPath}`,
      connectHeaders: {login: username, passcode: token},
      reconnectDelay,
      /**
       * `0,0` on purpose: `resty-stomp` negotiates the header but emits no
       * heartbeat frames, so offering an interval only makes the broker close an
       * idle session sooner.
       */
      heartbeatIncoming: 0,
      heartbeatOutgoing: 0
    });

    this._client.onConnect = () => this._handleConnect();
    this._client.onWebSocketClose = () => this._emitState("down", "Reconnecting…");
    this._client.onStompError = (frame) => this._emitState("down", frame.headers.message || "Connection error");
  }

  get connected() {
    return Boolean(this._client.connected);
  }

  /** the conversation whose topic is currently subscribed */
  get target() {
    return {...this._target};
  }

  /** open the socket; safe to call once from the composition root */
  connect() {
    this._emitState("connecting");
    this._client.activate();
  }

  /**
   * Subscribe to one conversation, replacing any previous subscription.
   *
   * A conversation is only ever one topic at a time, so replacing rather than
   * accumulating is both simpler and what prevents a leak when the reader clicks
   * through the list.
   *
   * @param {"channel"|"thread"} kind
   * @param {number} id
   */
  subscribe(kind, id) {
    this._target = {kind, id};

    if (!this.connected) {
      /** the connect handler resumes from `_target` once the socket is up */
      return;
    }

    this._subscription?.unsubscribe();
    this._subscription = this._client.subscribe(StompTransport.topicOf(kind, id), (frame) => {
      try {
        this.dispatchEvent(new CustomEvent("message", {detail: {kind, id, message: JSON.parse(frame.body)}}));
      } catch {
        /**
         * A frame this client cannot parse is ignored: one bad payload must not
         * tear down a working subscription.
         */
      }
    });
  }

  /**
   * Publish a message body.
   *
   * @param {string} body
   * @throws {Error} when the socket is not connected, so the caller can tell the
   *   user the message was not sent instead of swallowing it
   */
  publish(body) {
    const {kind, id} = this._target;
    if (!this.connected || !kind) {
      throw new Error("not connected");
    }
    this._client.publish({destination: StompTransport.destinationOf(kind, id), body: JSON.stringify({body})});
  }

  /** close the socket and drop the subscription */
  dispose() {
    this._subscription?.unsubscribe();
    this._subscription = null;
    this._client.deactivate();
  }

  /**
   * A CONNECT succeeded — including after a reconnect, which is exactly when the
   * subscription has to be restored.
   * @private
   */
  _handleConnect() {
    this._emitState("live");
    if (this._target.kind) {
      this.subscribe(this._target.kind, this._target.id);
    }
  }

  /** @private */
  _emitState(state, message) {
    this.dispatchEvent(new CustomEvent("state", {detail: {state, message}}));
  }
}
