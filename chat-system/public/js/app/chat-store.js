/**
 * Application state, as one observable object.
 *
 * Subclasses `EventTarget` so a view subscribes to `selection`/`connection`
 * changes instead of being told by whoever mutated the state — the difference
 * between an observable store and a pile of callbacks. State is replaced through
 * setters, never mutated from outside, so there is exactly one place a change can
 * originate.
 *
 * Emits:
 * - `selection`  detail `{kind, id, label, isPrivate}` or `null`
 * - `connection` detail `{state, message?}`
 */
export class ChatStore extends EventTarget {

  /**
   * @param {{user: object, channels: object[], threads: object[]}} initial
   */
  constructor({user, channels = [], threads = []}) {
    super();

    /** @private */ this._user = user;
    /** @private */ this._channels = [...channels];
    /** @private */ this._threads = [...threads];
    /** @private */ this._selection = null;
    /** @private */ this._connection = {state: "idle"};
  }

  get user() {
    return this._user;
  }

  get channels() {
    return [...this._channels];
  }

  get threads() {
    return [...this._threads];
  }

  get selection() {
    return this._selection;
  }

  get connection() {
    return {...this._connection};
  }

  /** the channel a new thread should default to */
  get defaultChannelId() {
    return this._channels.length ? this._channels[0].id : null;
  }

  /**
   * Open a conversation.
   *
   * Re-selecting the same conversation is a no-op: the caller may be reacting to
   * a click that changed nothing, and re-emitting would refetch its history.
   *
   * @param {{kind: "channel"|"thread", id: number, label: string, isPrivate: boolean}} selection
   */
  select(selection) {
    if (this._selection && this._selection.kind === selection.kind && this._selection.id === selection.id) {
      return;
    }
    this._selection = {...selection};
    this._emit("selection", this._selection);
  }

  /**
   * Record a transport state change.
   *
   * @param {string} state
   * @param {string} [message]
   */
  setConnection(state, message) {
    if (this._connection.state === state && this._connection.message === message) {
      return;
    }
    this._connection = {state, message};
    this._emit("connection", this._connection);
  }

  /** @private */
  _emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, {detail}));
  }
}
