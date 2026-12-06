/**
 * Toast host.
 *
 * `alert()` steals focus mid-typing, so problems surface as a transient notice.
 * The same text is mirrored into a visually hidden `role="status"` element, which
 * is what announces it to a screen reader.
 */
import {Dom} from "./dom.js";

export class ToastHost {

  /**
   * @param {HTMLElement} host       the `.toasts` container
   * @param {HTMLElement} [announcer] a visually hidden live region
   * @param {{visibleMs?: number, max?: number}} [options]
   */
  constructor(host, announcer, {visibleMs = 5000, max = 3} = {}) {
    /** @private */ this._host = host;
    /** @private */ this._announcer = announcer;
    /** @private */ this._visibleMs = visibleMs;
    /** @private */ this._max = max;
  }

  /**
   * Show one notice.
   *
   * @param {string} message
   */
  show(message) {
    const dismiss = Dom.el("button", {
      text: "\u00d7",
      className: "tx",
      props: {type: "button"},
      attrs: {"aria-label": "Dismiss"}
    });

    const toast = Dom.el("div", {
      className: "toast",
      children: [Dom.el("span", {text: message, className: "tm"}), dismiss]
    });

    const close = () => Dom.remove(toast);
    dismiss.addEventListener("click", close);
    setTimeout(close, this._visibleMs);

    this._host.append(toast);

    /** keep the stack bounded, oldest first, so an error loop cannot fill the viewport */
    while (this._host.children.length > this._max) {
      this._host.firstElementChild.remove();
    }

    if (this._announcer) {
      this._announcer.textContent = message;
    }
  }
}
