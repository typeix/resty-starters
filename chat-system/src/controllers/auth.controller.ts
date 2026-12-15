/**
 * Token issuing for the JSON API.
 *
 * Registration and login accept a JSON body and answer with a bearer token. The
 * domain logic lives in `UsersService`, so this file is only transport.
 *
 * There is no `LoginChecker` in the security configuration because credentials
 * arrive as a JSON body rather than an `Authorization: Basic` header: the
 * controller verifies the password itself and hands back a token. The body is
 * bound with `@Body()`, which resty added in 9.5.0-rc.4, replacing the hand-rolled
 * reader this file used before — a malformed payload now answers 400 instead of
 * escaping as a `SyntaxError`, and the payload is read after the security
 * interceptor, so a rejected request is never buffered.
 */

import {Body, Controller, GET, Inject, POST} from "@typeix/resty";
import {RouterError} from "@typeix/resty";
import {CurrentIdentity, Identity} from "@typeix/resty-security";
import {ApiBearerAuth, ApiOperation, ApiResponse, ApiTags} from "@typeix/resty-swagger";
import {UsersService} from "@app/services/users.service";
import {TokensService} from "@app/services/tokens.service";
import {ChannelsService} from "@app/services/channels.service";
import {CredentialsBody} from "@app/controllers/body.types";

@ApiTags("auth")
@Controller({path: "/auth"})
export class AuthController {

  @Inject() private usersService: UsersService;
  @Inject() private tokensService: TokensService;
  @Inject() private channelsService: ChannelsService;

  /**
   * `POST /auth/register` — create an account and return a token.
   *
   * Registration also applies the first usable state: the new user joins the
   * `general` channel, so the very first page load has somewhere to type. The
   * token is returned here rather than requiring a follow-up login, because the
   * password was just supplied.
   *
   * Validation errors surface as `RouterError` from `UsersService` (400 for a bad
   * username or short password, 409 for a taken one) and resty turns them into the
   * status codes documented below.
   */
  @POST("register")
  @ApiOperation({
    summary: "Register a user",
    description: "Creates the account, joins it to the default `general` channel and answers a token."
  })
  @ApiResponse({status: 201, description: "account created"})
  @ApiResponse({status: 400, description: "invalid username or password"})
  @ApiResponse({status: 409, description: "username taken"})
  async register(@Body({type: CredentialsBody, required: true}) credentials: CredentialsBody): Promise<Record<string, any>> {
    const user = await this.usersService.register({
      username: credentials.username,
      password: credentials.password,
      displayName: credentials.displayName
    });
    await this.channelsService.ensureDefaultChannel(user.id);
    return {
      user: UsersService.publicView(user),
      accessToken: this.tokensService.issue(user),
      tokenType: "Bearer"
    };
  }

  /**
   * `POST /auth/login` — exchange credentials for a token.
   *
   * A failed login answers 401 with a single message for both "unknown user" and
   * "wrong password"; distinguishing them would turn the endpoint into a username
   * oracle.
   */
  @POST("login")
  @ApiOperation({summary: "Exchange credentials for a JWT"})
  @ApiResponse({status: 200, description: "token"})
  @ApiResponse({status: 401, description: "wrong username or password"})
  async login(@Body({type: CredentialsBody, required: true}) credentials: CredentialsBody): Promise<Record<string, any>> {
    const user = await this.usersService.authenticate(credentials.username, credentials.password);
    if (!user) {
      throw new RouterError("invalid username or password", 401);
    }
    return {
      user: UsersService.publicView(user),
      accessToken: this.tokensService.issue(user),
      tokenType: "Bearer"
    };
  }

  /**
   * `GET /auth/me` — the caller, resolved from the token.
   *
   * The id is read from the `uid` claim and then looked up again: a token can
   * outlive its account, and answering from the claim alone would keep a deleted
   * user "logged in" until the token expired.
   */
  @GET("me")
  @ApiBearerAuth()
  @ApiOperation({summary: "The authenticated user"})
  @ApiResponse({status: 200, description: "the caller"})
  async me(@CurrentIdentity() identity: Identity): Promise<Record<string, any>> {
    const user = await this.usersService.requireById(TokensService.userIdOf(identity));
    return {user: UsersService.publicView(user)};
  }
}
