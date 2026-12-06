/**
 * Channel listing, creation and history.
 *
 * Access decisions are delegated to `ChatPolicy` for reads and to
 * `ChannelsService.isOwner` for membership changes; the controller only maps
 * request to call. `list` returns public channels plus the private ones the caller
 * belongs to, which is why it needs the user id rather than a filter parameter.
 */

import {Controller, GET, Inject, POST, PathParam, ResolvedRoute, IResolvedRoute} from "@typeix/resty";
import {RouterError} from "@typeix/resty";
import {CurrentIdentity, Identity} from "@typeix/resty-security";
import {ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags} from "@typeix/resty-swagger";
import {IncomingMessage} from "http";
import {ChannelsService} from "~/services/channels.service";
import {MessagesService} from "~/services/messages.service";
import {ChatPolicy} from "~/services/chat-policy.service";
import {UsersService} from "~/services/users.service";
import {TokensService} from "~/services/tokens.service";
import {readJsonBody} from "~/controllers/json-body";

@ApiTags("channels")
@Controller({path: "/channels"})
export class ChannelsController {

  @Inject() private channelsService: ChannelsService;
  @Inject() private messagesService: MessagesService;
  @Inject() private policy: ChatPolicy;
  @Inject() private usersService: UsersService;

  /**
   * `GET /channels` — what the sidebar shows.
   *
   * Filtering happens in the service query, not here: an in-memory filter would
   * have to load every private channel first, which is the data the rule exists to
   * hide. The response lists the fields the UI needs and omits `createdAt`.
   */
  @GET()
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Channels visible to the caller",
    description: "Every public channel plus the private ones the caller belongs to."
  })
  @ApiResponse({status: 200, description: "channels"})
  async list(@CurrentIdentity() identity: Identity): Promise<Record<string, any>> {
    const userId = TokensService.userIdOf(identity);
    const channels = await this.channelsService.listFor(userId);
    return {
      channels: channels.map(channel => ({
        id: channel.id,
        slug: channel.slug,
        name: channel.name,
        visibility: channel.visibility,
        ownerId: channel.ownerId
      }))
    };
  }

  /**
   * `POST /channels` — create a channel, the caller becomes its owner.
   *
   * A slug collision answers 409 from the service rather than being pre-checked
   * here, so the rule lives with the write.
   */
  @POST()
  @ApiBearerAuth()
  @ApiOperation({summary: "Create a channel"})
  @ApiResponse({status: 201, description: "created"})
  @ApiResponse({status: 409, description: "slug taken"})
  async create(
    @CurrentIdentity() identity: Identity,
    @Inject() request: IncomingMessage
  ): Promise<Record<string, any>> {
    const body = await readJsonBody<{slug?: string; name?: string; visibility?: "public" | "private"}>(request);
    const channel = await this.channelsService.create(body, TokensService.userIdOf(identity));
    return {channel: {id: channel.id, slug: channel.slug, visibility: channel.visibility}};
  }

  /**
   * `POST /channels/:id/members` — invite a user to a channel.
   *
   * Owner-only, and checked here rather than in a rule: the rule would have to
   * load the channel to compare `ownerId`, so the check costs the same in one place
   * where the error message can be specific. Membership is what makes a private
   * channel readable, so this is the endpoint that widens access.
   */
  @POST("<id>/members")
  @ApiBearerAuth()
  @ApiOperation({summary: "Add a member to a channel, owner only"})
  @ApiParam({name: "id", type: Number})
  @ApiResponse({status: 201, description: "member added"})
  @ApiResponse({status: 403, description: "not the channel owner"})
  @ApiResponse({status: 404, description: "unknown user"})
  async addMember(
    @PathParam("id") id: number,
    @CurrentIdentity() identity: Identity,
    @Inject() request: IncomingMessage
  ): Promise<Record<string, any>> {
    const userId = TokensService.userIdOf(identity);
    const body = await readJsonBody<{username?: string}>(request);
    if (!await this.channelsService.isOwner(Number(id), userId)) {
      throw new RouterError("forbidden: only the channel owner may add members", 403);
    }
    const user = await this.usersService.findByUsername((body.username ?? "").trim());
    if (!user) {
      throw new RouterError("user not found", 404);
    }
    await this.channelsService.addMember(Number(id), user.id);
    return {channelId: Number(id), member: UsersService.publicView(user)};
  }

  /**
   * `GET /channels/:id/messages` — history, guarded by `ChatPolicy`.
   *
   * `?limit=` is parsed as a number and clamped inside the service, so a missing,
   * non-numeric or absurd value cannot reach the query builder. A private channel
   * answers 403 here even when the channel exists, which is the point of routing
   * the check through the policy rather than comparing `visibility` inline.
   */
  @GET("<id>/messages")
  @ApiBearerAuth()
  @ApiOperation({summary: "Channel messages"})
  @ApiParam({name: "id", type: Number})
  @ApiResponse({status: 200, description: "messages"})
  @ApiResponse({status: 403, description: "private channel"})
  async messages(
    @PathParam("id") id: number,
    @CurrentIdentity() identity: Identity,
    @ResolvedRoute() route: IResolvedRoute
  ): Promise<Record<string, any>> {
    const userId = TokensService.userIdOf(identity);
    const channel = await this.policy.assertReadChannel(Number(id), userId);
    const limit = Number(route?.url?.searchParams?.get("limit") ?? 50);
    return {
      channel: {id: channel.id, slug: channel.slug},
      messages: await this.messagesService.listChannel(channel.id, limit)
    };
  }
}
