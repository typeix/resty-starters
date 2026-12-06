/**
 * The conversation header and the details panel (which becomes a drawer below
 * 1240 px).
 *
 * The two are one view because they describe the same thing: the header shows the
 * name and the connection state, the panel shows the facts. Keeping them together
 * means a selection updates exactly one object.
 */
import {Dom} from "../core/dom.js";
import {View} from "./view.js";

const STATE_TEXT = Object.freeze({
  idle: "Connecting…",
  connecting: "Connecting…",
  live: "Live",
  down: "Offline"
});

/** css class per state; `idle`/`connecting` share the neutral one */
const STATE_CLASS = Object.freeze({
  idle: "conn",
  connecting: "conn",
  live: "conn live",
  down: "conn down"
});

export class DetailsPanel extends View {

  /**
   * @param {object} options
   * @param {HTMLElement} options.header   the `.thead` element
   * @param {HTMLElement} options.drawer   the mobile drawer
   * @param {HTMLElement} options.scrim    the drawer's backdrop
   */
  constructor({header, drawer, scrim}) {
    super(header);

    /** @private */ this._drawer = drawer;
    /** @private */ this._scrim = scrim;
    /** @private */ this._title = Dom.qs("#thName", header);
    /** @private */ this._subtitle = Dom.qs("#thSub", header);
    /** @private */ this._pill = Dom.qs("#connState", header);
    /** @private */ this._drawerBody = Dom.qs("#drBody", drawer);

    this._bindDrawer();
  }

  /**
   * Describe the open conversation.
   *
   * @param {{kind: "channel"|"thread", label: string, isPrivate: boolean}} detail
   */
  describe({kind, label, isPrivate}) {
    const sigil = kind === "channel" ? "#" : "";

    this._title.textContent = `${sigil}${label}`;
    this._subtitle.textContent = this._subtitleFor(kind, isPrivate);
    document.title = `${sigil}${label} · typeix chat`;
  }

  /**
   * Fill the facts panel and its drawer twin.
   *
   * @param {{name: string, type: string, visibility: string, count: string}} detail
   */
  fill(detail) {
    this._setFact("dName", detail.name);
    this._setFact("dType", detail.type);
    this._setFact("dVis", detail.visibility);
    this._setFact("dCount", detail.count);

    const section = Dom.el("div", {className: "sect"});
    for (const [label, value] of this._facts(detail)) {
      section.append(Dom.el("div", {
        className: "dkv",
        children: [Dom.el("span", {className: "k", text: label}), Dom.el("span", {className: "v", text: value})]
      }));
    }

    Dom.clear(this._drawerBody);
    this._drawerBody.append(section);
  }

  /**
   * Reflect the transport state in the header pill.
   *
   * @param {{state: string, message?: string}} connection
   */
  showConnection({state, message}) {
    this._pill.textContent = state === "down" && message ? message : (STATE_TEXT[state] || STATE_TEXT.idle);
    this._pill.className = STATE_CLASS[state] || STATE_CLASS.idle;
  }

  /** @private */
  _subtitleFor(kind, isPrivate) {
    if (kind === "channel") {
      return isPrivate ? "Private channel · members only" : "Public channel";
    }
    return isPrivate ? "Private thread · members only" : "Public thread";
  }

  /** @private */
  _facts({name, type, visibility, count}) {
    return [["Name", name], ["Type", type], ["Visibility", visibility], ["Messages", count]];
  }

  /** @private */
  _setFact(id, value) {
    Dom.qs(`#${id}`).textContent = value;
  }

  /** @private */
  _bindDrawer() {
    const open = () => {
      this._drawer.setAttribute("aria-hidden", "false");
      this._drawer.classList.add("on");
      this._scrim.classList.add("on");
    };
    const close = () => {
      this._drawer.setAttribute("aria-hidden", "true");
      this._drawer.classList.remove("on");
      this._scrim.classList.remove("on");
    };

    this.listen(Dom.qs("#detailsBtn"), "click", open);
    this.listen(Dom.qs("#drawerClose"), "click", close);
    this.listen(this._scrim, "click", close);
    this.listen(document, "keydown", (event) => {
      if (event.key === "Escape") {
        close();
      }
    });
  }
}
