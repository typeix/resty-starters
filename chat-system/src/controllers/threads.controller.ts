/**
 * Thread listing, creation, membership and history.
 *
 * A private thread is exactly its member list, so every handler here resolves
 * access through `ChatPolicy` instead of comparing visibility itself — creating a
 * thread first asserts read access to the parent channel.
 */

import {Controller, GET, Inject, POST, PathParam, ResolvedRoute, IResolvedRoute} from "@typeix/resty";
import {RouterError} from "@typeix/resty";
import {CurrentIdentity, Identity} from "@typeix/resty-security";
import {ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags} from "@typeix/resty-swagger";
import {IncomingMessage} from "http";
import {ThreadsService} from "~/services/threads.service";
import {MessagesService} from "~/services/messages.service";
import {ChatPolicy} from "~/services/chat-policy.service";
import {UsersService} from "~/services/users.service";
import {TokensService} from "~/services/tokens.service";
import {readJsonBody} from "~/controllers/json-body";

@ApiTags("threads")
@Controller({path: "/threads"})
export class ThreadsController {

  @Inject() private threadsService: ThreadsService;
  @Inject() private messagesService: MessagesService;
  @Inject() private policy: ChatPolicy;
  @Inject() private usersService: UsersService;

  /**
   * `GET /threads` — threads the caller belongs to.
   *
   * Driven entirely by the membership table, so a private thread cannot appear
   * here for a non-member. Unlike channels there is no "public" fallback: a thread
   * is always scoped to who chose to join it.
   */
  @GET()
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Threads the caller participates in",
    description: "Private threads are only listed for their members."
  })
  @ApiResponse({status: 200, description: "threads"})
  async list(@CurrentIdentity() identity: Identity): Promise<Record<string, any>> {
    const threads = await this.threadsService.listForUser(TokensService.userIdOf(identity));
    return {
      threads: threads.map(thread => ({
        id: thread.id,
        channelId: thread.channelId,
        title: thread.title,
        visibility: thread.visibility
      }))
    };
  }

  /**
   * `POST /threads` — open a thread inside a channel the caller can read.
   *
   * Two authorisation points, both required: `assertReadChannel` proves the caller
   * may touch the parent channel at all, and `ThreadsService.create` then makes the
   * creator a member so the thread is readable afterwards. Invited members arrive
   * as usernames and are resolved to ids here, which is why an unknown one is a
   * 404 about the member rather than a silent skip.
   *
   * `visibility` defaults to `private` in the service — a conversation that does
   * not state its audience gets the narrower one.
   */
  @POST()
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Create a thread",
    description: [
      "`visibility: \"private\"` is the private-conversation case: only the creator and the",
      "listed members may read it. Creating a thread requires read access to its channel."
    ].join(" ")
  })
  @ApiResponse({status: 201, description: "created"})
  @ApiResponse({status: 403, description: "no access to the channel"})
  async create(
    @CurrentIdentity() identity: Identity,
    @Inject() request: IncomingMessage
  ): Promise<Record<string, any>> {
    const userId = TokensService.userIdOf(identity);
    const input = await readJsonBody<{
      channelId?: number;
      title?: string;
      visibility?: "public" | "private";
      members?: Array<string>;
    }>(request);
    const channel = await this.policy.assertReadChannel(Number(input.channelId), userId);
    const memberIds: Array<number> = [];
    for (const username of input.members ?? []) {
      const user = await this.usersService.findByUsername(String(username).trim());
      if (!user) {
        throw new RouterError(`unknown member: ${username}`, 404);
      }
      memberIds.push(user.id);
    }
    const thread = await this.threadsService.create({
      channelId: channel.id,
      title: input.title,
      visibility: input.visibility,
      memberIds
    }, userId);
    return {
      thread: {
        id: thread.id,
        channelId: thread.channelId,
        title: thread.title,
        visibility: thread.visibility
      }
    };
  }

  /**
   * `POST /threads/:id/members` — invite someone into a thread.
   *
   * `assertReadThread` is the whole permission model here: only a current member
   * may widen the member list, so a non-member cannot invite themselves. Adding an
   * existing member is a no-op rather than an error, which keeps the endpoint safe
   * to retry.
   */
  @POST("<id>/members")
  @ApiBearerAuth()
  @ApiOperation({summary: "Add a member to a thread"})
  @ApiParam({name: "id", type: Number})
  @ApiResponse({status: 201, description: "member added"})
  @ApiResponse({status: 403, description: "no access to the thread"})
  async addMember(
    @PathParam("id") id: number,
    @CurrentIdentity() identity: Identity,
    @Inject() request: IncomingMessage
  ): Promise<Record<string, any>> {
    const userId = TokensService.userIdOf(identity);
    const body = await readJsonBody<{username?: string}>(request);
    await this.policy.assertReadThread(Number(id), userId);
    const user = await this.usersService.findByUsername((body.username ?? "").trim());
    if (!user) {
      throw new RouterError("user not found", 404);
    }
    await this.threadsService.addMember(Number(id), user.id);
    return {threadId: Number(id), member: UsersService.publicView(user)};
  }

  /**
   * `GET /threads/:id/messages` — history of a private conversation.
   *
   * The guard is the same one the STOMP subscription uses, so a client cannot read
   * history over HTTP that it would be refused over a WebSocket, or the reverse.
   */
  @GET("<id>/messages")
  @ApiBearerAuth()
  @ApiOperation({summary: "Thread messages"})
  @ApiParam({name: "id", type: Number})
  @ApiResponse({status: 200, description: "messages"})
  @ApiResponse({status: 403, description: "private thread"})
  async messages(
    @PathParam("id") id: number,
    @CurrentIdentity() identity: Identity,
    @ResolvedRoute() route: IResolvedRoute
  ): Promise<Record<string, any>> {
    const userId = TokensService.userIdOf(identity);
    const thread = await this.policy.assertReadThread(Number(id), userId);
    const limit = Number(route?.url?.searchParams?.get("limit") ?? 50);
    return {
      thread: {id: thread.id, title: thread.title, visibility: thread.visibility},
      messages: await this.messagesService.listThread(thread.id, limit)
    };
  }
}
