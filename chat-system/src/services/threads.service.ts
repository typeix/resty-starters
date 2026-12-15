import {Inject, Injectable} from "@typeix/resty";
import {RouterError} from "@typeix/resty";
import {DataSource, Repository} from "typeorm";
import {ChatThread, ChatThreadMember} from "@app/data-store/entities/chat-thread.entity";

export interface CreateThreadInput {
  channelId: number;
  title?: string;
  visibility?: "public" | "private";
  memberIds?: Array<number>;
}

/** declared before `ThreadsService` for the same emit-order reason as `ChannelMembership` */
@Injectable()
export class ThreadMembership {

  @Inject() private dataSource: DataSource;

  /** membership table access */
  get repository(): Repository<ChatThreadMember> {
    return this.dataSource.getRepository(ChatThreadMember);
  }

  /**
   * Add a user to a thread, idempotently.
   *
   * `ThreadsService.create` adds the creator and then every invited member, and a
   * creator who lists themselves would otherwise hit the unique index. Returning
   * the existing row makes the loop safe.
   */
  async add(threadId: number, userId: number): Promise<ChatThreadMember> {
    const existing = await this.repository.findOne({where: {threadId, userId}});
    if (existing) {
      return existing;
    }
    return this.repository.save(this.repository.create({threadId, userId}));
  }

  /** the predicate behind every private-thread read, in REST and in STOMP */
  async has(threadId: number, userId: number): Promise<boolean> {
    return await this.repository.count({where: {threadId, userId}}) > 0;
  }

  /** ids of the threads this user participates in, used by `listForUser` */
  async threadIdsOf(userId: number): Promise<Array<number>> {
    const rows = await this.repository.find({where: {userId}});
    return rows.map(row => row.threadId);
  }
}

@Injectable()
export class ThreadsService {

  @Inject() private dataSource: DataSource;
  @Inject() private members: ThreadMembership;

  /** thread table access */
  get threads(): Repository<ChatThread> {
    return this.dataSource.getRepository(ChatThread);
  }

  /**
   * The creator is always a member. A `private` thread is only visible to its
   * members, while a `public` thread follows the channel's visibility.
   *
   * `private` is the default when the client omits `visibility`: a conversation
   * that forgets to say who may read it should be the narrower one. The caller is
   * responsible for checking channel access first — `ThreadsController` does that
   * before calling in.
   */
  async create(input: CreateThreadInput, createdById: number): Promise<ChatThread> {
    const title = (input.title ?? "").trim();
    if (title.length < 3 || title.length > 120) {
      throw new RouterError("title must be 3-120 characters", 400);
    }
    const visibility = input.visibility ?? "private";
    if (visibility !== "public" && visibility !== "private") {
      throw new RouterError("visibility must be public or private", 400);
    }
    const thread = await this.threads.save(this.threads.create({
      channelId: input.channelId,
      title,
      visibility,
      createdById
    }));
    await this.members.add(thread.id, createdById);
    for (const memberId of input.memberIds ?? []) {
      await this.members.add(thread.id, memberId);
    }
    return thread;
  }

  /** `null` rather than a throw, for callers that treat absence as "no access" */
  findById(id: number): Promise<ChatThread | null> {
    return this.threads.findOne({where: {id}});
  }

  /** the throwing variant, used by `ChatPolicy.assertReadThread` */
  async requireById(id: number): Promise<ChatThread> {
    const thread = await this.findById(id);
    if (!thread) {
      throw new RouterError("thread not found", 404);
    }
    return thread;
  }

  /**
   * Threads of one channel, newest first.
   *
   * Returns every thread regardless of visibility: this is the admin-shaped read,
   * not something a route exposes today. A listing for a user must go through
   * `listForUser` or `ChatPolicy`, which filter on membership.
   */
  listForChannel(channelId: number): Promise<Array<ChatThread>> {
    return this.threads.find({where: {channelId}, order: {createdAt: "DESC"}});
  }

  /**
   * Threads the user participates in, across channels.
   *
   * This is what the sidebar lists, so it must never return a private thread the
   * user is not a member of — the membership table is the only source, and the
   * empty-array early return avoids an `IN ()` query.
   */
  async listForUser(userId: number): Promise<Array<ChatThread>> {
    const ids = await this.members.threadIdsOf(userId);
    if (!ids.length) {
      return [];
    }
    return this.threads.find({where: ids.map(id => ({id})), order: {createdAt: "DESC"}});
  }

  /**
   * Add a member to a thread.
   *
   * No existence check on the thread: `ThreadsController` calls
   * `ChatPolicy.assertReadThread` first, which 404s for an unknown id before this
   * is reached.
   */
  addMember(threadId: number, userId: number): Promise<ChatThreadMember> {
    return this.members.add(threadId, userId);
  }

  /** membership predicate used by `ChatPolicy` */
  isMember(threadId: number, userId: number): Promise<boolean> {
    return this.members.has(threadId, userId);
  }
}
