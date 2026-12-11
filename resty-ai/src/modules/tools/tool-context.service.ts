/**
 * How a tool learns **who** is calling it.
 *
 * This file exists because the obvious approach does not work, and the failure is silent. Four facts,
 * each verified by probing a running server rather than read off the source:
 *
 * 1. A tool method is invoked as `instance[method](input, execution)` — two positional arguments and
 *    nothing else (`packages/resty-ai/src/tools/toolset.ts`). It does **not** go through resty's
 *    parameter pipeline, so `@CurrentIdentity()` or any other parameter decorator on a tool method
 *    silently receives `undefined`. TypeScript cannot catch it, because the call site is a dynamic
 *    index into the instance.
 *
 * 2. `AiToolScope` builds its child injector from the **module** injector and binds the request and
 *    the response on it. The security guard chain writes `IDENTITY` onto the **request** injector — a
 *    different object — so the identity is not reachable from a tool by injection.
 *
 * 3. The request object carries no `injector` property either: `Router#pipe` does
 *    `injector.set(request.constructor, request)`, so the mapping lives in the injector and not on
 *    the request. `request.injector` is `undefined`.
 *
 * 4. `IncomingMessage` **can** be injected into a toolset — that is the one thing the tool scope
 *    guarantees — but **not** into a `shared_providers` service, which is built once and has no
 *    request. Verified: injecting it into a shared service fails at boot with
 *    `No provider IncomingMessage on class IncomingMessage`.
 *
 * So the identity travels from the route to the tool **explicitly**. The route handler is the only
 * place the identity exists — `@AiContext()` carries a lazy `identity()` that reads the request
 * injector after the guard chain has run — so it calls {@link ToolContextService.bind} with the
 * request as the key, and the toolset reads it back with the request it injected.
 *
 * The key is the request object, held in a `WeakMap`, because the two sides resolve **different
 * instances** of this service: the controller's comes from the request injector, the toolset's from
 * the tool scope's child injector. The request is the only object both can see, and a `WeakMap` means
 * an entry cannot outlive it.
 *
 * The identity always comes from the **request**, never from the model. That is the basis of the tool
 * authorization — the model supplies the input, the framework supplies the caller, and a tool must
 * never accept a caller as an argument.
 */

import {Injectable} from "@typeix/resty";
import {Identity} from "@typeix/resty-security";

/**
 * The caller bound to each request, keyed by the request object.
 */
const CALLERS = new WeakMap<object, Identity | undefined>();

@Injectable()
export class ToolContextService {

  /**
   * Record the caller for this request.
   *
   * Called by the route handler, which is the only place the identity is available.
   *
   * @param request the request object, used as the key
   * @param identity what the guard chain resolved, possibly undefined for a guest
   */
  bind(request: unknown, identity: Identity | undefined): void {
    if (request !== null && typeof request === "object") {
      CALLERS.set(request as object, identity);
    }
  }

  /**
   * The caller bound to this request.
   *
   * @param request the request object the tool is serving
   * @returns the identity, or `undefined` when nothing bound one — which the policy refuses
   */
  callerOf(request: unknown): Identity | undefined {
    if (request === null || typeof request !== "object") {
      return undefined;
    }
    return CALLERS.get(request as object);
  }

  /**
   * Whether a caller was bound for this request.
   *
   * Distinguished from {@link callerOf} returning `undefined`, because "bound as a guest" and "never
   * bound at all" are different failures and the audit row should say which.
   *
   * @param request the request object
   */
  hasCaller(request: unknown): boolean {
    return request !== null && typeof request === "object" && CALLERS.has(request as object);
  }
}
