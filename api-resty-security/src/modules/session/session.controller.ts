import {Controller, GET, Inject, POST} from "@typeix/resty";
import {CurrentIdentity, DefaultAuthenticator, Identity} from "@typeix/resty-security";
import {ApiBearerAuth, ApiOperation, ApiResponse, ApiTags} from "@typeix/resty-swagger";
import {UsersStore} from "@app/identity/users.store";
import {issueToken} from "@app/identity/tokens";

@ApiTags("session")
@Controller({path: "/session"})
export class SessionController {

  /**
   * The injector built this instance, so it is the very object the filter chain
   * authenticates with: one authenticator, not a second copy.
   */
  @Inject() private authenticator: DefaultAuthenticator;
  @Inject() private usersStore: UsersStore;

  @POST("token")
  @ApiOperation({
    summary: "Exchange Basic credentials for a JWT",
    description: [
      "The filter chain already authenticated the request,",
      "so the handler only has to read the identity and sign it.",
      "Send `Authorization: Basic base64(ada:secret)`."
    ].join(" ")
  })
  @ApiResponse({status: 200, description: "signed JWT"})
  @ApiResponse({status: 401, description: "missing or wrong credentials"})
  issue(@CurrentIdentity() who: Identity): Record<string, any> {
    return {
      tokenType: "Bearer",
      expiresIn: 3600,
      accessToken: issueToken(who)
    };
  }

  @GET("me")
  @ApiBearerAuth()
  @ApiOperation({summary: "Read the identity of the current request"})
  @ApiResponse({status: 200, description: "identity"})
  me(@CurrentIdentity() who: Identity): Record<string, any> {
    return {
      name: who.name,
      grants: who.grants,
      attributes: who.attributes,
      authenticated: who.authenticated,
      issuedAt: who.issuedAt,
      expiresAt: who.expiresAt
    };
  }

  @GET("accounts")
  @ApiBearerAuth()
  @ApiOperation({summary: "Demo accounts and the grants they carry"})
  @ApiResponse({status: 200, description: "accounts without secrets"})
  accounts(): Record<string, any> {
    return {
      checkers: this.checkerCount(),
      accounts: this.usersStore.describe()
    };
  }

  /**
   * `checkers` is not part of the public type: this only proves that the controller
   * and the chain share one instance.
   */
  private checkerCount(): number {
    return (this.authenticator as unknown as {checkers: Array<unknown>}).checkers.length;
  }
}
