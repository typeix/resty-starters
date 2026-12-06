/**
 * The message feed for the open conversation.
 *
 * Owns three pieces of behaviour that are easy to get wrong:
 *
 * - **day dividers** — the last rendered day is tracked in a field instead of
 *   being re-derived from the DOM, so an appended message cannot miss a boundary;
 * - **follow only when at the bottom** — a reader who scrolled up is not yanked
 *   back by an incoming frame;
 * - **coalesced appends** — several frames in one tick are painted together, so
 *   the layout pass runs once per frame rather than once per message.
 */
import {Dom} from "../core/dom.js";
import {Avatar} from "../model/avatar.js";
import {Formatter} from "../model/formatter.js";
import {Timeline} from "../model/timeline.js";
import {View} from "./view.js";

export class MessageList extends View {

  /**
   * @param {object} options
   * @param {HTMLElement} options.scroller the `.feed` element that scrolls
   * @param {HTMLElement} options.list     the `.feed-in` element that holds rows
   * @param {number} [options.viewerId]    current user id, for the "You" label
   */
  constructor({scroller, list, viewerId}) {
    super(list);

    /** @private */ this._scroller = scroller;
    /** @private */ this._viewerId = viewerId;
    /** @private */ this._formatter = new Formatter();
    /** @private */ this._lastDay = null;
    /** @private */ this._pending = [];
    /** @private */ this._frame = 0;
  }

  /**
   * Replace the feed with one conversation's history.
   *
   * @param {object[]} messages
   * @param {string} label conversation label, for the empty state
   */
  renderHistory(messages, label) {
    this._cancelPending();
    Dom.clear(this.root);
    this._lastDay = null;

    if (!messages || messages.length === 0) {
      this.root.append(this._emptyState(label));
      return;
    }

    const fragment = document.createDocumentFragment();
    for (const message of messages) {
      this._appendTo(fragment, message);
    }
    this.root.append(fragment);

    Dom.scrollToEnd(this._scroller);
  }

  /**
   * Append one live message.
   *
   * Queued rather than painted immediately: `requestAnimationFrame` collapses a
   * burst into one layout pass, and the follow decision is taken at paint time so
   * it reflects where the reader actually is when the rows appear.
   *
   * @param {object} message
   */
  append(message) {
    this._pending.push(message);
    if (this._frame) {
      return;
    }
    this._frame = requestAnimationFrame(() => {
      this._frame = 0;
      this._flush();
    });
  }

  /**
   * Show a read failure where the history would have been.
   *
   * @param {string} heading
   * @param {string} detail
   */
  renderError(heading, detail) {
    this._cancelPending();
    Dom.clear(this.root);
    this._lastDay = null;
    this.root.append(Dom.el("div", {
      className: "empty",
      children: [Dom.el("h4", {text: heading}), Dom.el("p", {text: detail})]
    }));
  }

  /** empty the feed, e.g. while a selection is loading */
  reset() {
    this._cancelPending();
    Dom.clear(this.root);
    this._lastDay = null;
  }

  destroy() {
    this._cancelPending();
    super.destroy();
  }

  /**
   * Paint everything queued in this tick.
   * @private
   */
  _flush() {
    if (!this._pending.length) {
      return;
    }

    const follow = Dom.nearBottom(this._scroller);
    Dom.remove(Dom.qs(".empty", this.root));

    const fragment = document.createDocumentFragment();
    for (const message of this._pending) {
      this._appendTo(fragment, message);
    }
    this.root.append(fragment);
    this._pending.length = 0;

    if (follow) {
      Dom.scrollToEnd(this._scroller);
    }
  }

  /**
   * Append one row, plus a divider when the calendar day changed.
   *
   * @param {Node} parent
   * @param {object} message
   * @private
   */
  _appendTo(parent, message) {
    const at = new Date(message.createdAt);

    if (Timeline.crossesBoundary(this._lastDay, at)) {
      parent.append(Dom.el("div", {
        className: "daysep",
        children: [Dom.el("span", {text: Timeline.label(at)})]
      }));
      this._lastDay = at;
    }

    parent.append(this._row(message, at));
  }

  /**
   * One message row.
   * @private
   */
  _row(message, at) {
    const mine = Boolean(this._viewerId) && message.author.id === this._viewerId;
    const text = Dom.el("div", {className: "msg-text"});
    this._formatter.into(text, message.body);

    const head = Dom.el("div", {
      className: "msg-head",
      children: [
        Dom.el("span", {className: "msg-name", text: mine ? "You" : message.author.displayName}),
        Dom.el("span", {
          className: "msg-time",
          text: at.toLocaleTimeString(undefined, {hour: "2-digit", minute: "2-digit"})
        })
      ]
    });

    return Dom.el("div", {
      className: mine ? "msg mine" : "msg",
      dataset: {mid: String(message.id)},
      attrs: {title: at.toLocaleString()},
      children: [
        Dom.el("span", {className: "av", children: [Avatar.svg(message.author.displayName)]}),
        Dom.el("div", {className: "msg-body", children: [head, text]})
      ]
    });
  }

  /** @private */
  _emptyState(label) {
    const sigil = label.startsWith("#") ? label : `#${label}`;
    return Dom.el("div", {
      className: "empty",
      children: [
        Dom.el("h4", {text: `${sigil} is all yours`}),
        Dom.el("p", {text: "This is the very beginning of the conversation. Type below to get it started."})
      ]
    });
  }

  /** @private */
  _cancelPending() {
    if (this._frame) {
      cancelAnimationFrame(this._frame);
      this._frame = 0;
    }
    this._pending.length = 0;
  }
}
