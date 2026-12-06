/**
 * The two "new …" forms.
 *
 * They are mutually exclusive disclosures, so one class owns both: opening one
 * closes the other, and there is no way to see a form the list is not showing.
 *
 * Emits `create-channel` and `create-thread` with the parsed payload. The view
 * does not call the API — the caller decides what a submission means and how to
 * report a failure.
 */
import {Dom} from "../core/dom.js";
import {View} from "./view.js";

export class NewConversationForms extends View {

  /**
   * @param {object} options
   * @param {HTMLElement} options.channelForm
   * @param {HTMLElement} options.threadForm
   * @param {HTMLElement} options.newChannelButton  the header "+" button
   */
  constructor({channelForm, threadForm, newChannelButton}) {
    super(channelForm);

    /** @private */ this._forms = [channelForm, threadForm];
    /** @private */ this._channelForm = channelForm;
    /** @private */ this._threadForm = threadForm;

    for (const button of Dom.qsa("[data-form]", document)) {
      this.listen(button, "click", () => {
        this.toggle(button.dataset.form === "channel" ? channelForm : threadForm);
      });
    }
    this.listen(newChannelButton, "click", () => this.toggle(channelForm));

    this.listen(channelForm, "submit", (event) => {
      event.preventDefault();
      this._submitChannel();
    });
    this.listen(threadForm, "submit", (event) => {
      event.preventDefault();
      this._submitThread();
    });
  }

  /**
   * Show one form and hide the other; toggling the open one closes it.
   *
   * @param {HTMLElement} form
   */
  toggle(form) {
    const show = !form.classList.contains("on");
    for (const other of this._forms) {
      other.classList.remove("on");
    }
    form.classList.toggle("on", show);
    if (show) {
      Dom.qs("input", form)?.focus();
    }
  }

  /** @private */
  _submitChannel() {
    const form = this._channelForm;
    const slug = form.elements.slug.value.trim();
    this.emit("create-channel", {
      slug,
      name: slug,
      visibility: form.elements.private.checked ? "private" : "public"
    });
  }

  /** @private */
  _submitThread() {
    const form = this._threadForm;
    this.emit("create-thread", {
      title: form.elements.title.value.trim(),
      visibility: form.elements.public.checked ? "public" : "private",
      members: form.elements.members.value
        .split(",")
        .map((name) => name.trim())
        .filter(Boolean)
    });
  }
}
