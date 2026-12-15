import {Inject, Injectable} from "@typeix/resty";
import {RouterError} from "@typeix/resty";
import {ChatChannel} from "@app/data-store/entities/chat-channel.entity";
import {ChatThread} from "@app/data-store/entities/chat-thread.entity";
import {ChannelsService} from "@app/services/channels.service";
import {ThreadsService} from "@app/services/threads.service";

/**
 * One place that decides visibility, used by REST, by STOMP `@OnSubscribe` and
 * by STOMP `@Destination`.
 *
 * Duplicating these two rules in three call sites is how a chat system leaks a
 * private thread: a guard that drifts from the HTTP check. Keeping them here
 * means a test of this class covers every entry point.
 */
@Injectable()
export class ChatPolicy {

  @Inject() private channelsService: ChannelsService;
  @Inject() private threadsService: ThreadsService;

  /**
   * Topic a channel publishes to.
   *
   * The publish side and the `@OnSubscribe` guard both build the name through
   * this method, so a destination cannot be produced in one shape and parsed in
   * another.
   */
  static channelDestination(channelId: number): string {
    return `/topic/channel.${channelId}`;
  }

  /** Topic a thread publishes to, paired with the guard in `canSubscribe`. */
  static threadDestination(threadId: number): string {
    return `/topic/thread.${threadId}`;
  }

  /**
   * May this caller read the channel?
   *
   * A public channel is readable by any identified caller; a private one only by
   * its members. Takes the already-loaded channel because every caller has it,
   * and treats a missing channel or a `0` id as "no".
   */
  async canReadChannel(channel: ChatChannel | null, userId: number): Promise<boolean> {
    if (!channel || !userId) {
      return false;
    }
    return channel.visibility === "public" || await this.channelsService.isMember(channel.id, userId);
  }

  /**
   * May this caller read the thread?
   *
   * Two rules compose here: a `private` thread is exactly its member list,
   * whatever the parent channel allows; a `public` thread inherits the channel's
   * visibility. That is why a private thread inside a public channel stays
   * private, and a public thread inside a private channel stays restricted.
   */
  async canReadThread(thread: ChatThread | null, userId: number): Promise<boolean> {
    if (!thread || !userId) {
      return false;
    }
    if (thread.visibility === "private") {
      // a private thread is exactly its member list, whatever the channel says
      return this.threadsService.isMember(thread.id, userId);
    }
    return this.canReadChannel(await this.channelsService.findById(thread.channelId), userId);
  }

  /**
   * `canReadChannel` as a guard: 404 for an unknown channel, 403 for a denial.
   *
   * Returns the channel so a handler can use it without a second lookup. The
   * 404/403 split is deliberate — an unknown id is a client error about the
   * resource, a denial is an authorisation error, and clients act on them
   * differently.
   */
  async assertReadChannel(channelId: number, userId: number): Promise<ChatChannel> {
    const channel = await this.channelsService.requireById(channelId);
    if (!await this.canReadChannel(channel, userId)) {
      throw new RouterError("forbidden: channel is private", 403);
    }
    return channel;
  }

  /**
   * `canReadThread` as a guard, with the same 404/403 split as
   * `assertReadChannel`. Returns the thread for reuse by the caller.
   */
  async assertReadThread(threadId: number, userId: number): Promise<ChatThread> {
    const thread = await this.threadsService.requireById(threadId);
    if (!await this.canReadThread(thread, userId)) {
      throw new RouterError("forbidden: thread is private", 403);
    }
    return thread;
  }

  /**
   * The STOMP destination names the resource, so a subscription is authorised by
   * the same rules a REST read would use.
   *
   * Anything that is not a recognised chat topic is refused rather than allowed:
   * a destination that nobody thought about must not become a way in.
   */
  async canSubscribe(destination: string, userId: number): Promise<boolean> {
    const channel = /^\/topic\/channel\.(\d+)$/.exec(destination);
    if (channel) {
      return this.canReadChannel(await this.channelsService.findById(Number(channel[1])), userId);
    }
    const thread = /^\/topic\/thread\.(\d+)$/.exec(destination);
    if (thread) {
      return this.canReadThread(await this.threadsService.findById(Number(thread[1])), userId);
    }
    // anything else is not a chat destination and is refused rather than allowed
    return false;
  }
}
