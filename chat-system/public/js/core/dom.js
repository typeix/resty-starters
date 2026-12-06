/**
 * DOM kernel.
 *
 * A `class` with only static members is the namespace idiom: it groups the
 * primitives, cannot be instantiated (the constructor throws), and keeps the
 * "no untrusted HTML" rule in one auditable place — every builder here uses
 * `createElement`/`createTextNode`/`setAttribute`, and nothing in this codebase
 * ever assigns `innerHTML`.
 *
 * Written for the ES2019 baseline: `class` syntax, getters, static methods and
 * strict mode, without class fields or `#private`, which postdate the target.
 */

/**
 * @typedef {object} ElementSpec
 * @property {string} [text]            set as `textContent`, so it is escaped
 * @property {string} [className]       `class` attribute shorthand
 * @property {Object<string, *>} [props] assigned as DOM properties (`value`, `disabled`, …)
 * @property {Object<string, string>} [attrs] `setAttribute` pairs, for anything without a property
 * @property {Object<string, string>} [dataset] `data-*` pairs
 * @property {Node[]} [children]
 */

export class Dom {

  /** a namespace, not a value */
  constructor() {
    throw new TypeError("Dom is a static namespace and cannot be instantiated");
  }

  /**
   * Build an element.
   *
   * `props` are assigned as properties because that is how `className`, `value`
   * and `disabled` are *meant* to be set; `attrs` covers the remainder such as
   * `role` or `aria-*`, which have no property.
   *
   * @param {string} tag
   * @param {ElementSpec} [spec]
   * @returns {HTMLElement}
   */
  static el(tag, spec = {}) {
    const node = document.createElement(tag);
    const {text, className, props, attrs, dataset, children} = spec;

    if (text !== undefined) {
      node.textContent = String(text);
    }
    if (className !== undefined) {
      node.className = className;
    }
    if (props) {
      Object.assign(node, props);
    }
    if (attrs) {
      for (const [name, value] of Object.entries(attrs)) {
        node.setAttribute(name, String(value));
      }
    }
    if (dataset) {
      Object.assign(node.dataset, dataset);
    }
    if (children) {
      node.append(...children);
    }

    return node;
  }

  /** SVG needs `createElementNS` and has no properties, only attributes */
  static svg(tag, attrs = {}) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [name, value] of Object.entries(attrs)) {
      node.setAttribute(name, String(value));
    }
    return node;
  }

  /** first match, or `null` */
  static qs(selector, root = document) {
    return root.querySelector(selector);
  }

  /** all matches as a real array, so `map`/`filter`/`some` work */
  static qsa(selector, root = document) {
    return Array.from(root.querySelectorAll(selector));
  }

  static clear(node) {
    node.replaceChildren();
  }

  static remove(node) {
    if (node && node.parentNode) {
      node.parentNode.removeChild(node);
    }
  }

  /**
   * Is the scroller within `slack` pixels of its end?
   *
   * Used to decide whether a live message should follow the conversation or
   * leave a reader who scrolled up where they are.
   */
  static nearBottom(node, slack = 90) {
    return node.scrollHeight - node.scrollTop - node.clientHeight < slack;
  }

  static scrollToEnd(node) {
    node.scrollTop = node.scrollHeight;
  }

  /**
   * Run a mutation in one animation frame.
   *
   * Several live frames can arrive in the same tick; coalescing the DOM work
   * keeps the layout pass to one per frame instead of one per message.
   *
   * @param {() => void} mutate
   */
  static nextFrame(mutate) {
    requestAnimationFrame(mutate);
  }
}
