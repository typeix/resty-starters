import {Inject, Injectable, Injector} from "@typeix/resty";
import {IDENTITY, IDENTITY_CONTEXT, Identity, IdentityContext, guestIdentity} from "@typeix/resty-security";

/**
 * Request scoped audit log.
 *
 * Declared in `@Controller({providers: [AuditService]})`, so resty builds it
 * from the per-request injector. That is the only way it can see the identity:
 * a service in a module `providers` array is a singleton created from the
 * module injector, which never holds a request identity and would always log
 * the guest.
 */
@Injectable()
export class AuditService {

  @Inject() private injector: Injector;

  record(event: string, detail: Record<string, any> = {}): Record<string, any> {
    const identity = this.currentIdentity();
    /**
     * Detail is spread first so a caller cannot forge `actor`, `grants` or
     * `authenticated` through the payload: in an audit log the recorded facts win.
     */
    return {
      ...detail,
      event,
      actor: identity.name,
      grants: identity.grants,
      authenticated: identity.authenticated
    };
  }

  /**
   * Read the value token first, fall back to the mutable context.
   *
   * `IDENTITY` is what the chain publishes for `@CurrentIdentity()`;
   * `IDENTITY_CONTEXT` is the holder the chain writes into.
   */
  private currentIdentity(): Identity {
    if (this.injector.has(IDENTITY)) {
      return this.injector.get(IDENTITY) as Identity;
    }
    if (this.injector.has(IDENTITY_CONTEXT)) {
      return (this.injector.get(IDENTITY_CONTEXT) as IdentityContext).identity;
    }
    return guestIdentity();
  }
}
