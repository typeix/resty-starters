/**
 * The conversation list: selection, the All/Channels/Threads filter and search.
 *
 * Emits `select` with the clicked conversation rather than opening it — the
 * composition root decides what a selection means, so this view stays a pure
 * presentation of the list it was given.
 *
 * Filtering only toggles `display`: every row is already in the DOM, so the list
 * cannot disagree with the server about what exists.
 */
import {Dom} from "../core/dom.js";
import {View} from "./view.js";

const ALL = "all";

export class ConversationList extends View {

  /**
   * @param {object} options
   * @param {HTMLElement} options.root    the `.convos` container
   * @param {HTMLElement} options.search  the search input
   * @param {HTMLElement} options.tabs    the tab bar
   */
  constructor({root, search, tabs}) {
    super(root);

    /** @private */ this._search = search;
    /** @private */ this._tabs = Dom.qsa(".tab", tabs);
    /** @private */ this._filter = ALL;
    /** @private */ this._query = "";
    /** @private */ this._bound = new WeakSet();

    this._bindRows();
    this._bindTabs();
    this.listen(search, "input", (event) => {
      this._query = event.target.value.trim().toLowerCase();
      this._apply();
    });
  }

  /**
   * Highlight the conversation the reader is looking at.
   *
   * @param {"channel"|"thread"} kind
   * @param {number} id
   */
  setActive(kind, id) {
    for (const row of this._rows()) {
      row.classList.toggle("on", row.dataset.kind === kind && Number(row.dataset.id) === Number(id));
    }
  }

  /** clear both filters, back to "All" with an empty query */
  reset() {
    this._filter = ALL;
    this._query = "";
    this._search.value = "";
    for (const tab of this._tabs) {
      tab.classList.toggle("on", tab.dataset.f === ALL);
    }
    this._apply();
  }

  /** @private */
  _rows() {
    return Dom.qsa(".conv", this.root);
  }

  /**
   * Bind a row, at most once.
   *
   * `WeakSet` rather than a flag on the element: the bookkeeping stays out of the
   * DOM, so nothing a user script or a test could set can confuse it.
   * @private
   */
  _bindRow(row) {
    if (this._bound.has(row)) {
      return;
    }
    this._bound.add(row);

    const open = () => this.emit("select", {
      kind: row.dataset.kind,
      id: Number(row.dataset.id),
      label: Dom.qs("[data-label]", row).textContent,
      isPrivate: row.dataset.private === "true"
    });

    this.listen(row, "click", open);
    this.listen(row, "keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        open();
      }
    });
  }

  /** @private */
  _bindRows() {
    for (const row of this._rows()) {
      this._bindRow(row);
    }
  }

  /** @private */
  _bindTabs() {
    for (const tab of this._tabs) {
      this.listen(tab, "click", () => {
        this._filter = tab.dataset.f;
        for (const other of this._tabs) {
          other.classList.toggle("on", other === tab);
        }
        this._apply();
      });
    }
  }

  /**
   * Apply the filter and keep the empty panel in sync.
   * @private
   */
  _apply() {
    for (const row of this._rows()) {
      const byKind = this._filter === ALL || row.dataset.kind === this._filter;
      const byText = !this._query || Dom.qs("[data-label]", row).textContent.toLowerCase().includes(this._query);
      row.style.display = byKind && byText ? "" : "none";
    }

    for (const group of Dom.qsa(".conv-group", this.root)) {
      const visible = Dom.qsa(".conv", group).some((row) => row.style.display !== "none");
      group.style.display = visible ? "" : "none";
    }

    const anyVisible = this._rows().some((row) => row.style.display !== "none");
    const panel = Dom.qs(".conv-empty-all", this.root);

    if (anyVisible) {
      Dom.remove(panel);
      return;
    }
    if (!panel) {
      this.root.append(this._emptyPanel());
    }
  }

  /** @private */
  _emptyPanel() {
    const reset = Dom.el("button", {text: "Reset filters", className: "btn sm", props: {type: "button"}});
    this.listen(reset, "click", () => this.reset());

    return Dom.el("div", {
      className: "empty conv-empty-all",
      children: [
        Dom.el("h4", {text: "No conversations"}),
        Dom.el("p", {text: "Nothing matches this filter."}),
        reset
      ]
    });
  }
}
