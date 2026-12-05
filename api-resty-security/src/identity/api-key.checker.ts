import {CredentialChecker, Identity, identityOf} from "@typeix/resty-security";

interface KeyRecord {
  org: string;
  grants: Array<string>;
}

/**
 * Custom credential checker: `<org>:<secret>` presented as a bearer token.
 *
 * `@typeix/resty-security` ships `LoginChecker` (`Basic name:password`),
 * `TokenChecker` and `JwtTokenChecker`. Anything else is this seam: answer
 * `supports(kind)` and `check(value)`, return `null` to reject.
 *
 * The kind is `token` because the filter chain only produces two kinds, `login`
 * (Basic) and `token` (Bearer `<anything>`). A dedicated `X-Api-Key` header is
 * therefore expressed as a **rule** (`header('x-api-key') == '...'`), which the
 * static API key route in `PlatformController` demonstrates.
 */
export class ApiKeyChecker implements CredentialChecker {

  private readonly keys: Map<string, KeyRecord>;

  constructor(keys: Map<string, KeyRecord>) {
    this.keys = keys;
  }

  supports(kind: string): boolean {
    return kind === "token";
  }

  async check(value: string): Promise<Identity | null> {
    const record = this.keys.get(value);
    if (record === undefined) {
      return null;
    }
    return identityOf({
      name: `key:${record.org}`,
      grants: record.grants,
      attributes: {tenant: record.org, org: record.org, kind: "api-key"}
    });
  }
}
