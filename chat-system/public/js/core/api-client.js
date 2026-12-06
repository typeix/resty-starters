/**
 * REST client.
 *
 * Owns the bearer token so no caller sees it, turns every non-2xx response into a
 * typed `ApiError` carrying the status, and accepts an `AbortSignal` so a caller
 * can cancel a request it no longer cares about.
 */

/**
 * A failed API call.
 *
 * Carrying `status` is what lets a caller distinguish "not allowed" (403) from
 * "not found" (404) without re-parsing the body, and `cause` keeps the original
 * rejection for a stack trace without losing this frame.
 */
export class ApiError extends Error {

  /**
   * @param {string} message
   * @param {{status?: number, path?: string, cause?: Error}} [meta]
   */
  constructor(message, {status, path, cause} = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.path = path;
    if (cause) {
      this.cause = cause;
    }
  }

  /** a denial rather than a client mistake */
  get isForbidden() {
    return this.status === 403;
  }

  get isUnauthorized() {
    return this.status === 401;
  }
}

export class ApiClient {

  /**
   * @param {{token: string, baseURL?: string}} options
   */
  constructor({token, baseURL = ""}) {
    /** @private */ this._token = token;
    /** @private */ this._base = baseURL;
  }

  /** @param {string} path @param {{signal?: AbortSignal}} [options] */
  get(path, {signal} = {}) {
    return this.request(path, {method: "GET", signal});
  }

  /**
   * @param {string} path
   * @param {object} body
   * @param {{signal?: AbortSignal}} [options]
   */
  post(path, body, {signal} = {}) {
    return this.request(path, {
      method: "POST",
      headers: {"content-type": "application/json"},
      body: JSON.stringify(body),
      signal
    });
  }

  /**
   * Send a request and decode the reply.
   *
   * `204` resolves to `null` because a few routes answer without a body; an
   * unparseable error body still produces a useful message rather than a JSON
   * syntax error.
   *
   * @param {string} path
   * @param {RequestInit} [init]
   * @returns {Promise<any>}
   */
  async request(path, init = {}) {
    let response;

    try {
      response = await fetch(this._base + path, {
        ...init,
        headers: {authorization: `Bearer ${this._token}`, ...(init.headers || {})}
      });
    } catch (cause) {
      /** an aborted request is a normal outcome, not a failure to report */
      if (cause.name === "AbortError") {
        throw cause;
      }
      throw new ApiError("network error", {path, cause});
    }

    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new ApiError(payload.message || `request failed: ${response.status}`, {
        status: response.status,
        path
      });
    }

    return response.status === 204 ? null : response.json();
  }
}
