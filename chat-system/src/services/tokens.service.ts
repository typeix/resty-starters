import {Injectable} from "@typeix/resty";
import {Identity, JwtVerifier, identityOf, signJwt} from "@typeix/resty-security";
import {JWT_AUDIENCE, JWT_ISSUER, JWT_SECRET, TOKEN_TTL} from "@app/config";

/**
 * Token issuing and verification, shared by the REST api and the STOMP layer.
 *
 * One verifier with one algorithm allowlist: the header `alg` is checked
 * against it and never selects how the signature is verified.
 */
@Injectable()
export class TokensService {

  readonly verifier = new JwtVerifier({
    algorithms: ["HS256"],
    secret: JWT_SECRET,
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
    clockTolerance: 5,
    minValidity: 10
  });

  /**
   * The numeric user id carried in the `uid` attribute.
   *
   * Throws on a missing or non-numeric `uid`: a token that verified its signature
   * but carries no usable id cannot address a row, and silently defaulting to
   * `undefined` would turn into a query for `id = NULL`.
   */
  static userIdOf(identity: Identity): number {
    const uid = identity?.attributes?.uid;
    if (typeof uid !== "number") {
      throw new Error("identity carries no uid attribute");
    }
    return uid;
  }

  /**
   * An identity for a caller who is not authenticated.
   *
   * Used where a handler needs the `Identity` shape but no token exists; it grants
   * nothing, so `ChatPolicy` still refuses every private resource for it.
   */
  static anonymous(username: string, id: number): Identity {
    return identityOf({name: username, grants: [], attributes: {uid: id}});
  }

  /**
   * `sub` is the username because that is what `Identity.name` becomes, and the
   * numeric id travels as an attribute so a handler never has to query by name.
   */
  issue(user: {id: number; username: string}): string {
    return signJwt(
      {
        sub: user.username,
        attributes: {uid: user.id},
        grants: [],
        iss: JWT_ISSUER,
        aud: JWT_AUDIENCE
      },
      {algorithm: "HS256", secret: JWT_SECRET, expiresIn: TOKEN_TTL, issuedAt: 0}
    );
  }

  /** null instead of a throw: callers decide whether it is a 401 or an ERROR frame */
  async verify(token: string): Promise<Identity | null> {
    return this.verifier.resolve(token);
  }
}
