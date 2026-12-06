/**
 * Calendar-day boundaries, used for the dividers in a message feed.
 *
 * A day is identified by its local calendar date rather than by a timestamp
 * range, so daylight-saving shifts cannot put two messages from one day into
 * different buckets.
 */
export class Timeline {

  constructor() {
    throw new TypeError("Timeline is a static namespace and cannot be instantiated");
  }

  /**
   * Comparable identity for the calendar day of a date.
   *
   * @param {Date} date
   * @returns {string}
   */
  static key(date) {
    return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  }

  /**
   * Human label for a day boundary: "Today", "Yesterday", or a long date.
   *
   * @param {Date} date
   * @param {Date} [now]  injected so a test does not depend on the clock
   * @returns {string}
   */
  static label(date, now = new Date()) {
    if (Timeline.key(date) === Timeline.key(now)) {
      return "Today";
    }
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    if (Timeline.key(date) === Timeline.key(yesterday)) {
      return "Yesterday";
    }
    return date.toLocaleDateString(undefined, {month: "long", day: "numeric", year: "numeric"});
  }

  /** `true` when the two dates fall on different calendar days */
  static crossesBoundary(previous, next) {
    return !previous || Timeline.key(previous) !== Timeline.key(next);
  }
}
