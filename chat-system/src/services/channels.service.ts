import {Inject, Injectable} from "@typeix/resty";
import {RouterError} from "@typeix/resty";
import {DataSource, In, Repository} from "typeorm";
import {ChatChannel, ChatChannelMember} from "@app/data-store/entities/chat-channel.entity";

export interface CreateChannelInput {
  /** validated at runtime, so the type stays honest about what a client may omit */
  slug?: string;
  name?: string;
  visibility?: "public" | "private";
}

const SLUG = /^[a-z0-9][a-z0-9-]{1,47}$/;

/**
 * Declared **before** `ChannelsService` on purpose: the emitted
 * `__metadata("design:type", ChannelMembership)` of the service runs while the
 * module is still evaluating, so a class declared later is in the temporal dead
 * zone and the import throws `Cannot access 'ChannelMembership' before
 * initialization`.
 */
@Injectable()
export class ChannelMembership {

  @Inject() private dataSource: DataSource;

  /** membership table access */
  get repository(): Repository<ChatChannelMember> {
    return this.dataSource.getRepository(ChatChannelMember);
  }

  /**
   * Add a user to a channel, idempotently.
   *
   * `ensureDefaultChannel` runs on every registration and every boot-time path,
   * so a duplicate insert would throw on the unique index. Returning the existing
   * row instead makes the call safe to repeat, and it keeps the original `role`
   * rather than downgrading an owner to member.
   */
  async join(channelId: number, userId: number, role: "owner" | "member"): Promise<ChatChannelMember> {
    const existing = await this.repository.findOne({where: {channelId, userId}});
    if (existing) {
      return existing;
    }
    return this.repository.save(this.repository.create({channelId, userId, role}));
  }

  /** the membership predicate `ChatPolicy` asks for every read of a private channel */
  async has(channelId: number, userId: number): Promise<boolean> {
    return await this.repository.count({where: {channelId, userId}}) > 0;
  }

  /** ids of the channels this user belongs to, used to widen `listFor` */
  async channelIdsOf(userId: number): Promise<Array<number>> {
    const rows = await this.repository.find({where: {userId}});
    return rows.map(row => row.channelId);
  }

  /**
   * Members of a channel, oldest first.
   *
   * Not exposed by a route today; kept next to `join` so a members panel has one
   * obvious place to read from.
   */
  async membersOf(channelId: number): Promise<Array<ChatChannelMember>> {
    return this.repository.find({where: {channelId}, order: {createdAt: "ASC"}});
  }
}

@Injectable()
export class ChannelsService {

  @Inject() private dataSource: DataSource;
  @Inject() private members: ChannelMembership;

  /** channel table access */
  get channels(): Repository<ChatChannel> {
    return this.dataSource.getRepository(ChatChannel);
  }

  /**
   * Every registered user lands in `general`, which is created on first use.
   * That keeps the app usable after a single `POST /auth/register`.
   *
   * The creator becomes `owner`; everyone after that joins as `member`. The row
   * is looked up before insert rather than relying on a conflict handler, because
   * this runs concurrently for two users registering at the same moment.
   */
  async ensureDefaultChannel(userId: number): Promise<ChatChannel> {
    let channel = await this.channels.findOne({where: {slug: "general"}});
    if (!channel) {
      channel = await this.channels.save(this.channels.create({
        slug: "general",
        name: "General",
        visibility: "public",
        ownerId: userId
      }));
    }
    await this.members.join(channel.id, userId, channel.ownerId === userId ? "owner" : "member");
    return channel;
  }

  /**
   * Create a channel and make the creator its owner.
   *
   * Validation is inline for the same reason as in `UsersService`: three rules are
   * clearer here than behind a dependency. The slug is lower-cased before
   * validation so `General` and `general` cannot both exist.
   */
  async create(input: CreateChannelInput, ownerId: number): Promise<ChatChannel> {
    const slug = (input.slug ?? "").trim().toLowerCase();
    if (!SLUG.test(slug)) {
      throw new RouterError("slug must be 2-48 characters of a-z, 0-9 and dash", 400);
    }
    const visibility = input.visibility ?? "public";
    if (visibility !== "public" && visibility !== "private") {
      throw new RouterError("visibility must be public or private", 400);
    }
    if (await this.channels.findOne({where: {slug}})) {
      throw new RouterError("channel slug already exists", 409);
    }
    const channel = await this.channels.save(this.channels.create({
      slug,
      name: (input.name ?? slug).trim() || slug,
      visibility,
      ownerId
    }));
    await this.members.join(channel.id, ownerId, "owner");
    return channel;
  }

  /**
   * Public channels plus the private ones the user belongs to.
   *
   * One query with an `OR`: the alternative — filter in memory — would download
   * every private channel's name first, which is exactly the data the
   * restriction exists to hide.
   */
  async listFor(userId: number): Promise<Array<ChatChannel>> {
    const ids = await this.members.channelIdsOf(userId);
    return this.channels.find({
      where: [{visibility: "public"}, ...(ids.length ? [{id: In(ids)}] : [])],
      order: {name: "ASC"}
    });
  }

  /** `null` rather than a throw, for callers that treat absence as "no access" */
  findById(id: number): Promise<ChatChannel | null> {
    return this.channels.findOne({where: {id}});
  }

  /** the throwing variant, for handlers that need a channel to continue */
  async requireById(id: number): Promise<ChatChannel> {
    const channel = await this.findById(id);
    if (!channel) {
      throw new RouterError("channel not found", 404);
    }
    return channel;
  }

  /**
   * Add a member to an existing channel.
   *
   * `requireById` first so an unknown id is a 404 rather than a foreign-key
   * error. Authorisation is the caller's job — `ChannelsController` checks the
   * owner before calling this.
   */
  async addMember(channelId: number, userId: number): Promise<ChatChannelMember> {
    await this.requireById(channelId);
    return this.members.join(channelId, userId, "member");
  }

  /** membership predicate used by `ChatPolicy` */
  isMember(channelId: number, userId: number): Promise<boolean> {
    return this.members.has(channelId, userId);
  }

  /**
   * owner check, used before a membership change.
   *
   * Compares against `ownerId` on the channel rather than the membership `role`,
   * so a channel created before roles existed still has an owner.
   */
  async isOwner(channelId: number, userId: number): Promise<boolean> {
    const channel = await this.findById(channelId);
    return channel?.ownerId === userId;
  }
}
