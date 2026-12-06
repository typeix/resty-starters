/**
 * The message composer.
 *
 * A `textarea` that grows with its content: a chat box should not scroll
 * internally before it has to. Enter sends and Shift+Enter inserts a line, which
 * is the convention every chat client shares.
 *
 * Emits `send` with the trimmed text; the caller decides whether it can actually
 * be delivered, so the view never has to know about the transport.
 */
import {View} from "./view.js";

const MAX_HEIGHT = 180;

export class Composer extends View {

  /**
   * @param {object} options
   * @param {HTMLTextAreaElement} options.input
   * @param {HTMLButtonElement} options.button
   * @param {HTMLElement} options.wrapper the `.cwrap` element, unlocked on selection
   */
  constructor({input, button, wrapper}) {
    super(input);

    /** @private */ this._input = input;
    /** @private */ this._button = button;
    /** @private */ this._wrapper = wrapper;

    this.listen(input, "input", () => this._autosize());
    this.listen(input, "keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        this._submit();
      }
    });
    this.listen(button, "click", () => this._submit());
  }

  /**
   * Enable the controls for a selected conversation.
   *
   * The composer renders locked rather than hidden, so choosing a conversation
   * does not shift the layout — hence an explicit unlock instead of toggling
   * `hidden`.
   *
   * @param {string} placeholder
   */
  unlock(placeholder) {
    this._input.disabled = false;
    this._button.disabled = false;
    this._input.placeholder = placeholder;
    this._wrapper.classList.remove("is-locked");
    this._input.focus();
  }

  /** clear the box and restore its height after a send */
  clear() {
    this._input.value = "";
    this._autosize();
    this._input.focus();
  }

  /** @private */
  _submit() {
    const text = this._input.value.trim();
    if (text) {
      this.emit("send", text);
    }
  }

  /** @private */
  _autosize() {
    this._input.style.height = "auto";
    this._input.style.height = `${Math.min(this._input.scrollHeight, MAX_HEIGHT)}px`;
  }
}
