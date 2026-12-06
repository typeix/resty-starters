/**
 * Composition root.
 *
 * Builds every collaborator, wires them, and starts the transport. This is the
 * only module that knows all the others: views emit intents, the store holds
 * state, the API and the transport perform effects. Nothing below this layer
 * imports anything from it, so a view can be tested with a fake store.
 *
 * The history fetch is cancelled when another conversation is opened mid-flight,
 * which is what stops a slow response from painting over a newer selection.
 */
import {Dom} from "../core/dom.js";
import {ApiClient} from "../core/api-client.js";
import {StompTransport} from "../core/stomp-transport.js";
import {ToastHost} from "../core/toast-host.js";
import {ChatStore} from "./chat-store.js";
import {MessageList} from "../ui/message-list.js";
import {ConversationList} from "../ui/conversation-list.js";
import {Composer} from "../ui/composer.js";
import {DetailsPanel} from "../ui/details-panel.js";
import {NewConversationForms} from "../ui/new-conversation-forms.js";

export class Application {

  /**
   * @param {object} page the `window.CHAT` payload rendered into the page
   */
  constructor(page) {
    this.page = page;

    /** @private */ this._api = new ApiClient({token: page.token});
    /** @private */ this._toast = new ToastHost(Dom.qs("#toasts"), Dom.qs("#live"));
    /** @private */ this._store = new ChatStore({
      user: page.user,
      channels: page.channels,
      threads: page.threads
    });
    /** @private */ this._history = null;

    /** @private */ this._messages = new MessageList({
      scroller: Dom.qs("#feed"),
      list: Dom.qs("#feedIn"),
      viewerId: page.user.id
    });
    /** @private */ this._conversations = new ConversationList({
      root: Dom.qs("#convos"),
      search: Dom.qs("#q"),
      tabs: Dom.qs("#tabs")
    });
    /** @private */ this._composer = new Composer({
      input: Dom.qs("#input"),
      button: Dom.qs("#sendBtn"),
      wrapper: Dom.qs("#cwrap")
    });
    /** @private */ this._details = new DetailsPanel({
      header: Dom.qs(".thead"),
      drawer: Dom.qs("#drawer"),
      scrim: Dom.qs("#scrim")
    });
    /** @private */ this._forms = new NewConversationForms({
      channelForm: Dom.qs("#channelForm"),
      threadForm: Dom.qs("#threadForm"),
      newChannelButton: Dom.qs("#newChannelBtn")
    });

    /** @private */ this._transport = new StompTransport({
      stompPath: page.stompPath,
      token: page.token,
      username: page.user.username
    });
  }

  /** wire the collaborators and open the socket */
  start() {
    this._wireStore();
    this._wireViews();
    this._wireTransport();
    this._transport.connect();
    this._details.showConnection(this._store.connection);
  }

  /** tear everything down; here for symmetry and for a future client-side router */
  stop() {
    this._transport.dispose();
    for (const view of [this._messages, this._conversations, this._composer, this._details, this._forms]) {
      view.destroy();
    }
  }

  /** @private */
  _wireStore() {
    this._store.addEventListener("selection", (event) => this._open(event.detail));
    this._store.addEventListener("connection", (event) => this._details.showConnection(event.detail));
  }

  /** @private */
  _wireViews() {
    this._conversations.addEventListener("select", (event) => this._store.select(event.detail));

    this._composer.addEventListener("send", (event) => this._send(event.detail));

    this._forms.addEventListener("create-channel", async (event) => {
      try {
        await this._api.post("/channels", event.detail);
        location.reload();
      } catch (error) {
        this._toast.show(error.message);
      }
    });

    this._forms.addEventListener("create-thread", async (event) => {
      const selection = this._store.selection;
      const channelId = selection?.kind === "channel" ? selection.id : this._store.defaultChannelId;

      if (!channelId) {
        this._toast.show("Select a channel first, then create a thread in it.");
        return;
      }

      try {
        await this._api.post("/threads", {...event.detail, channelId});
        location.reload();
      } catch (error) {
        this._toast.show(error.message);
      }
    });

    this._bindBackButton();
  }

  /** @private */
  _wireTransport() {
    this._transport.addEventListener("state", (event) => {
      this._store.setConnection(event.detail.state, event.detail.message);
    });

    this._transport.addEventListener("message", (event) => {
      const {kind, id, message} = event.detail;
      const selection = this._store.selection;
      /** a frame for a conversation the reader already left is stale by definition */
      if (selection && selection.kind === kind && selection.id === id) {
        this._messages.append(message);
      }
    });
  }

  /**
   * React to a selection: describe it, load its history, subscribe to its topic.
   * @private
   */
  _open(selection) {
    const {kind, id, label, isPrivate} = selection;

    this._conversations.setActive(kind, id);
    document.body.dataset.view = "thread";
    this._details.describe(selection);

    this._composer.unlock(`Message ${kind === "channel" ? "#" : ""}${label}`);
    this._messages.reset();
    this._transport.subscribe(kind, id);

    this._loadHistory(kind, id, label, isPrivate);
  }

  /**
   * Fetch history, cancelling any previous request.
   *
   * Without the abort a reader clicking quickly could see the third conversation
   * showing the first one's messages, because responses are not ordered.
   * @private
   */
  async _loadHistory(kind, id, label, isPrivate) {
    this._history?.abort();
    this._history = new AbortController();

    const path = kind === "channel" ? `/channels/${id}/messages` : `/threads/${id}/messages`;

    try {
      const {messages = []} = await this._api.get(path, {signal: this._history.signal});
      this._messages.renderHistory(messages, label);
      this._details.fill({
        name: label,
        type: kind === "channel" ? "Channel" : "Thread",
        visibility: isPrivate ? "private" : "public",
        count: String(messages.length)
      });
    } catch (error) {
      if (error.name === "AbortError") {
        return;
      }
      this._messages.renderError("Cannot read this conversation", error.message);
      this._toast.show(error.message);
    }
  }

  /** @private */
  _send(text) {
    try {
      this._transport.publish(text);
      this._composer.clear();
    } catch {
      this._toast.show("Not connected — the message was not sent.");
    }
  }

  /** below 900 px the list and the thread are separate panes */
  _bindBackButton() {
    this._messages.listen(Dom.qs("#backBtn"), "click", () => {
      document.body.dataset.view = "list";
    });
  }
}
