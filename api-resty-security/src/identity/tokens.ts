import {Identity, JwtVerifier, signJwt} from "@typeix/resty-security";

/**
 * Demo signing key.
 *
 * A real deployment reads it from the environment and never ships a default;
 * the fallback exists so `npm start` works out of the box.
 */
export const JWT_SECRET = process.env.JWT_SECRET ?? "typeix-resty-security-demo-secret";
export const JWT_ISSUER = "https://security.example.com";
export const JWT_AUDIENCE = "resty-security-demo";

/**
 * One verifier shared by the authenticator and by the tests.
 *
 * `algorithms` is an allowlist, not a preference: the header `alg` is checked
 * **against** it and never selects how the signature is verified. Without it an
 * `RS256` service would accept an `HS256` token signed with its public key.
 */
export function createJwtVerifier(): JwtVerifier {
  return new JwtVerifier({
    algorithms: ["HS256"],
    secret: JWT_SECRET,
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    clockTolerance: 5,
    minValidity: 10
  });
}

/**
 * Mint a token for an identity, used by `POST /session/token` and by the tests.
 *
 * `sub` becomes `Identity.name` when the token is verified, and the grants and
 * attributes claims are mapped back onto the identity. `issuedAt: 0` makes the
 * signer emit `iat` (now + 0s); without it the verifier leaves `issuedAt`
 * undefined, because only a claim that is present can be mapped.
 */
export function issueToken(identity: Identity, expiresIn = 3600): string {
  return signJwt(
    {
      sub: identity.name,
      grants: identity.grants,
      attributes: identity.attributes ?? {},
      iss: JWT_ISSUER,
      aud: JWT_AUDIENCE
    },
    {algorithm: "HS256", secret: JWT_SECRET, expiresIn, issuedAt: 0}
  );
}
