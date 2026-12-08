/**
 * Request bodies of the JSON API.
 *
 * These are **classes** carrying `@ApiProperty`, not interfaces. `@Body({type})` hands the type to
 * `Object.assign(new type(), parsed)`, so it needs a constructor that runs without arguments, and
 * the OpenAPI document is generated from `@ApiProperty` — a class with undecorated fields produces
 * `{"type": "object", "properties": {}}`, which is a Swagger body editor with nothing in it.
 *
 * `required: false` is stated explicitly on optional fields: `@ApiProperty` marks every annotated
 * field required by default, so omitting it would tell Swagger the client must send it.
 */

import {ApiProperty} from "@typeix/resty-swagger";

/**
 * Body of `POST /auth/register` and `POST /auth/login`.
 */
export class CredentialsBody {
  /**
   * The account name.
   */
  @ApiProperty({type: String, required: true, description: "the account name"})
  username?: string;

  /**
   * The password, checked by `UsersService`.
   */
  @ApiProperty({type: String, required: true, description: "the password"})
  password?: string;

  /**
   * Optional display name, used by registration only.
   */
  @ApiProperty({type: String, required: false, description: "optional display name"})
  displayName?: string;
}

/**
 * Body of `POST /channels`.
 *
 * Mirrors what `ChannelsService.create` reads. The whole decoded object is passed straight through,
 * so these names are the contract the service depends on, not a documentation convenience.
 */
export class CreateChannelBody {
  /**
   * URL slug of the new channel; a collision answers 409.
   */
  @ApiProperty({type: String, required: true, description: "the channel slug"})
  slug?: string;

  /**
   * Display name shown in the sidebar.
   */
  @ApiProperty({type: String, required: true, description: "the channel name"})
  name?: string;

  /**
   * Whether membership is required to read it.
   *
   * Typed as the union the service expects, not `string`: `ChannelsService.create` takes
   * `CreateChannelInput.visibility`, and a widened `string` is not assignable to it. The literal
   * union is also what makes the OpenAPI `enum` below the single source of the accepted values.
   */
  @ApiProperty({type: String, required: false, description: "`public` or `private`", enum: ["public", "private"]})
  visibility?: "public" | "private";
}

/**
 * Body of `POST /channels/:id/members`.
 */
export class AddMemberBody {
  /**
   * Account to add to the channel.
   */
  @ApiProperty({type: String, required: true, description: "the account to add"})
  username?: string;
}

/**
 * Body of `POST /threads`.
 *
 * `members` is a list of account names rather than ids: the handler resolves each one and answers
 * 404 for an unknown name, so the caller never has to look an id up first.
 */
export class CreateThreadBody {
  /**
   * Channel the thread belongs to.
   */
  @ApiProperty({type: Number, required: true, description: "the channel to thread under"})
  channelId?: number;

  /**
   * Title of the thread.
   */
  @ApiProperty({type: String, required: true, description: "title of the thread"})
  title?: string;

  /**
   * Who may read it. Defaults to `private` in the service, so the narrower audience wins
   * when this is omitted. Typed as the union `CreateThreadInput.visibility` expects.
   */
  @ApiProperty({type: String, required: false, description: "`public` or `private`", enum: ["public", "private"]})
  visibility?: "public" | "private";

  /**
   * Accounts to seed with access.
   */
  @ApiProperty({type: String, isArray: true, required: false, description: "accounts to seed with access"})
  members?: Array<string>;
}
