/**
 * Base class for every view.
 *
 * Two things every view needs: a place to hang DOM listeners and a way to remove
 * all of them at once. `AbortController` gives both — the signal is passed to
 * `addEventListener`, and aborting it detaches every listener that used it. That
 * is the whole reason this base exists; a view that unsubscribes by hand leaks the
 * first listener somebody forgets.
 *
 * Views also act as event sources (`dispatchEvent` from `EventTarget`), so the
 * composition root can wire `view` → `store` → `view` without the views knowing
 * about each other.
 */
export class View extends EventTarget {

  /**
   * @param {HTMLElement} root the element this view owns
   */
  constructor(root) {
    super();

    if (new.target === View) {
      throw new TypeError("View is abstract; extend it");
    }

    /** the element this view renders into */
    this.root = root;
    /** @private */ this._abort = new AbortController();
  }

  /** signal for listeners this view owns; aborted by `destroy()` */
  get signal() {
    return this._abort.signal;
  }

  get destroyed() {
    return this.signal.aborted;
  }

  /**
   * Attach a listener that is removed automatically on `destroy()`.
   *
   * @param {EventTarget} target
   * @param {string} type
   * @param {EventListener} handler
   * @param {AddEventListenerOptions} [options]
   * @returns {EventListener} the handler, for symmetry with `addEventListener`
   */
  listen(target, type, handler, options = {}) {
    target.addEventListener(type, handler, {...options, signal: this.signal});
    return handler;
  }

  /**
   * Emit an event from this view.
   *
   * @param {string} type
   * @param {*} [detail]
   */
  emit(type, detail) {
    this.dispatchEvent(new CustomEvent(type, {detail}));
  }

  /** detach every listener this view owns */
  destroy() {
    this._abort.abort();
  }
}
