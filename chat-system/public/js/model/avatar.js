/**
 * Tinted-initials avatars, matching the "Slate" design reference.
 *
 * The tint comes from an FNV-1a hash of the name, so a conversation keeps its
 * colour across reloads without storing one. The server renders the identical SVG
 * through the `{{avatar}}` handlebars helper — same hash, same eight pairs — which
 * is why the rendered list and the live messages agree.
 *
 * A class of statics keeps the palette and the hash together and uninstantiable.
 */
import {Dom} from "../core/dom.js";

const TINTS = Object.freeze([
  Object.freeze(["#DBEAFE", "#1D4ED8"]),
  Object.freeze(["#EDE9FE", "#6D28D9"]),
  Object.freeze(["#CFFAFE", "#0E7490"]),
  Object.freeze(["#DCFCE7", "#15803D"]),
  Object.freeze(["#FEF3C7", "#B45309"]),
  Object.freeze(["#FCE7F3", "#BE185D"]),
  Object.freeze(["#E2E8F0", "#334155"]),
  Object.freeze(["#FFE4E6", "#BE123C"])
]);

const FONT = "-apple-system,Segoe UI,Inter,Helvetica,Arial,sans-serif";

export class Avatar {

  constructor() {
    throw new TypeError("Avatar is a static namespace and cannot be instantiated");
  }

  /**
   * FNV-1a, 32-bit — the same function `templating-engine.service.ts` runs
   * server-side, which is what keeps the two renderings in sync.
   *
   * @param {string} value
   * @returns {number}
   */
  static hash(value) {
    let result = 2166136261;
    for (let index = 0; index < value.length; index++) {
      result ^= value.charCodeAt(index);
      result = Math.imul(result, 16777619);
    }
    return result >>> 0;
  }

  /** first letter of the first two words, upper-cased */
  static initials(name) {
    const parts = String(name || "?").trim().split(/\s+/);
    return ((parts[0] || "?")[0] + (parts[1] ? parts[1][0] : "")).toUpperCase();
  }

  /** the tint pair for a name, as `[background, ink]` */
  static tint(name) {
    return TINTS[Avatar.hash(String(name || "?")) % TINTS.length];
  }

  /**
   * The avatar SVG for a name.
   *
   * Built with `createElementNS` so the page needs no `innerHTML` at all: the
   * initials go in through `textContent`, so a display name containing markup
   * renders as text.
   *
   * @param {string} name
   * @returns {SVGSVGElement}
   */
  static svg(name) {
    const [background, ink] = Avatar.tint(name);

    const svg = Dom.svg("svg", {viewBox: "0 0 48 48", "aria-hidden": "true"});
    svg.append(Dom.svg("rect", {width: "48", height: "48", fill: background}));

    const text = Dom.svg("text", {
      x: "24",
      y: "24",
      "text-anchor": "middle",
      "dominant-baseline": "central",
      "font-size": "17",
      "font-weight": "650",
      fill: ink,
      "font-family": FONT
    });
    text.textContent = Avatar.initials(name);
    svg.append(text);

    return svg;
  }
}
