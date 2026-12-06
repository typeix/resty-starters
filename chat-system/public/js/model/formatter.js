/**
 * Inline message formatting: `*bold*`, `_italic_`, `` `code` ``, `[label](url)`.
 *
 * A class rather than a set of functions because the token patterns are stateful:
 * a `/g` regex carries `lastIndex` between `exec` calls, so sharing one instance
 * across two concurrent renders would interleave matches. One `Formatter` per
 * consumer keeps that state private.
 *
 * Safety: every node is created with `createElement`/`createTextNode`, so a
 * message body can never become live HTML. Only `http`, `https` and `mailto`
 * become anchors — `[x](javascript:…)` stays plain text.
 */
import {Dom} from "../core/dom.js";

const LINK = /^\[([^\]]+)\]\(([^)]+)\)$/;

/** schemes that may become a real link */
const WITH_LINKS = /(\*[^*\n]+\*)|(_[^_\n]+_)|(\[[^\]\n]+\]\((?:https?:\/\/|mailto:)[^)\s]+\))/g;
const CODE = /`[^`\n]+`/g;

export class Formatter {

  constructor() {
    /** @private */ this._emphasis = new RegExp(WITH_LINKS.source, "g");
    /** @private */ this._code = new RegExp(CODE.source, "g");
    /** @private */ this._link = LINK;
  }

  /**
   * Render `text` into `target`.
   *
   * Two passes, because a single alternation matches the *leftmost* token rather
   * than the first alternative: with one pattern a `*` before a code span
   * swallowed the backticks and the code was never recognised. Code spans are
   * therefore extracted first, with their contents taken verbatim.
   *
   * @param {HTMLElement} target
   * @param {string} text
   */
  into(target, text) {
    let cursor = 0;
    let match;

    this._code.lastIndex = 0;
    while ((match = this._code.exec(text)) !== null) {
      if (match.index > cursor) {
        this._emphasisInto(target, text.slice(cursor, match.index));
      }
      target.append(Dom.el("code", {text: match[0].slice(1, -1)}));
      cursor = match.index + match[0].length;
    }

    if (cursor < text.length) {
      this._emphasisInto(target, text.slice(cursor));
    }
  }

  /** a detached fragment, for a caller that wants the nodes before insertion */
  fragment(text) {
    const fragment = document.createDocumentFragment();
    const holder = Dom.el("span");
    this.into(holder, text);
    fragment.append(...holder.childNodes);
    return fragment;
  }

  /**
   * Bold, italic and links, over text that contains no code spans.
   *
   * A marker inside a word is not formatting — `snake_case_name` must stay one
   * identifier — so a `_` or `*` with a word character on both sides is skipped
   * *without consuming it*, which lets the token fall into the next plain run.
   *
   * @private
   */
  _emphasisInto(target, text) {
    let cursor = 0;
    let match;

    this._emphasis.lastIndex = 0;
    while ((match = this._emphasis.exec(text)) !== null) {
      const token = match[0];
      const marker = token[0];

      if (marker === "_" || marker === "*") {
        const before = text.charAt(match.index - 1);
        const after = text.charAt(match.index + token.length);
        if (/\w/.test(before) && /\w/.test(after)) {
          continue;
        }
      }

      if (match.index > cursor) {
        target.append(document.createTextNode(text.slice(cursor, match.index)));
      }
      target.append(this._nodeFor(token));
      cursor = match.index + token.length;
    }

    if (cursor < text.length) {
      target.append(document.createTextNode(text.slice(cursor)));
    }
  }

  /** @private */
  _nodeFor(token) {
    const marker = token[0];

    if (marker === "*") {
      return Dom.el("strong", {text: token.slice(1, -1)});
    }
    if (marker === "_") {
      return Dom.el("em", {text: token.slice(1, -1)});
    }

    const [, label, href] = this._link.exec(token);
    return Dom.el("a", {
      text: label,
      props: {href, target: "_blank", rel: "noopener noreferrer"}
    });
  }
}
