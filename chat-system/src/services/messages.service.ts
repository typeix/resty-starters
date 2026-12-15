import {Inject, Injectable} from "@typeix/resty";
import {RouterError} from "@typeix/resty";
import {DataSource, In, Repository} from "typeorm";
import {ChatMessage} from "@app/data-store/entities/chat-message.entity";
import {ChatUser} from "@app/data-store/entities/chat-user.entity";

export interface MessageView {
  id: number;
  body: string;
  createdAt: Date;
  channelId: number | null;
  threadId: number | null;
  author: {id: number; username: string; displayName: string};
}

const MAX_BODY = 4000;

@Injectable()
export class MessagesService {

  @Inject() private dataSource: DataSource;

  /** message table access */
  get messages(): Repository<ChatMessage> {
    return this.dataSource.getRepository(ChatMessage);
  }

  /** author lookup for the view mapping; private because only `view` needs it */
  private get users(): Repository<ChatUser> {
    return this.dataSource.getRepository(ChatUser);
  }

  /**
   * Persist a channel message.
   *
   * Written before anything is published: the STOMP handlers call this, then
   * publish the returned row, which is what keeps a live frame and the history
   * read from disagreeing. `threadId` is explicitly `null` because the database
   * enforces "channel xor thread".
   */
  postToChannel(channelId: number, authorId: number, body: string): Promise<ChatMessage> {
    this.validate(body);
    return this.messages.save(this.messages.create({channelId, threadId: null, authorId, body: body.trim()}));
  }

  /**
   * Persist a thread message, the mirror of `postToChannel`: `channelId` is
   * `null`, so the same table serves both conversations without a second read
   * path.
   */
  postToThread(threadId: number, authorId: number, body: string): Promise<ChatMessage> {
    this.validate(body);
    return this.messages.save(this.messages.create({channelId: null, threadId, authorId, body: body.trim()}));
  }

  /**
   * History of a channel, oldest first.
   *
   * Ordered by `id` rather than `createdAt`: ids are monotonic and indexed, so
   * two messages inserted in the same millisecond still have a stable order. The
   * limit is clamped by `pageSize`.
   */
  async listChannel(channelId: number, limit = 50): Promise<Array<MessageView>> {
    return this.view(await this.messages.find({
      where: {channelId},
      order: {id: "ASC"},
      take: this.pageSize(limit)
    }));
  }

  /** History of a thread, same ordering and clamping as `listChannel`. */
  async listThread(threadId: number, limit = 50): Promise<Array<MessageView>> {
    return this.view(await this.messages.find({
      where: {threadId},
      order: {id: "ASC"},
      take: this.pageSize(limit)
    }));
  }

  /**
   * The shape published over STOMP, so a REST read and a live frame agree.
   *
   * The STOMP handlers publish this rather than the entity: a frame carrying the
   * author's display name is what a client renders, and building it in one place
   * means a subscriber sees exactly what `GET …/messages` would return.
   */
  async viewOf(message: ChatMessage): Promise<MessageView> {
    const [view] = await this.view([message]);
    return view;
  }

  /**
   * Map rows to the public shape, resolving authors in one query.
   *
   * One extra query for the authors instead of a join per row: the message count
   * is bounded by `take`, the author count is not. A message whose author has
   * been deleted still renders, with `unknown` as the name, rather than
   * disappearing from the history.
   */
  private async view(rows: Array<ChatMessage>): Promise<Array<MessageView>> {
    if (!rows.length) {
      return [];
    }
    const ids = [...new Set(rows.map(row => row.authorId))];
    const authors = new Map((await this.users.find({where: {id: In(ids)}})).map(user => [user.id, user]));
    return rows.map(row => {
      const author = authors.get(row.authorId);
      return {
        id: row.id,
        body: row.body,
        createdAt: row.createdAt,
        channelId: row.channelId ?? null,
        threadId: row.threadId ?? null,
        author: {
          id: author?.id ?? row.authorId,
          username: author?.username ?? "unknown",
          displayName: author?.displayName ?? "unknown"
        }
      };
    });
  }

  /**
   * Clamp a client-supplied `?limit=` to 1–200.
   *
   * Without the clamp a caller could ask for the whole table, and a `NaN` from a
   * non-numeric parameter would reach TypeORM as an invalid `take`.
   */
  private pageSize(limit: number): number {
    const value = Number.isFinite(limit) ? Math.floor(limit) : 50;
    return Math.min(Math.max(value, 1), 200);
  }

  /**
   * Reject an empty or oversized body before it reaches the database.
   *
   * Called from both `postTo*` methods rather than only from a controller,
   * because the STOMP handlers write through the same path and must get the same
   * 400-level refusal.
   */
  private validate(body: string): void {
    const text = (body ?? "").trim();
    if (text.length === 0) {
      throw new RouterError("message body must not be empty", 400);
    }
    if (text.length > MAX_BODY) {
      throw new RouterError(`message body must be at most ${MAX_BODY} characters`, 400);
    }
  }
}
