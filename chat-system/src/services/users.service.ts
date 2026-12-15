import {Inject, Injectable} from "@typeix/resty";
import {RouterError} from "@typeix/resty";
import {ScryptPasswordHasher} from "@typeix/resty-security";
import {DataSource, Repository} from "typeorm";
import {ChatUser} from "@app/data-store/entities/chat-user.entity";

export interface RegisterInput {
  username: string;
  password: string;
  displayName?: string;
}

const USERNAME = /^[a-zA-Z0-9._-]{3,32}$/;

@Injectable()
export class UsersService {

  @Inject() private dataSource: DataSource;

  private readonly hasher = new ScryptPasswordHasher();

  /** user table access */
  get repository(): Repository<ChatUser> {
    return this.dataSource.getRepository(ChatUser);
  }

  /** the public shape of a user: never the hash */
  static publicView(user: ChatUser): {id: number; username: string; displayName: string} {
    return {id: user.id, username: user.username, displayName: user.displayName};
  }

  /**
   * Registration.
   *
   * Validation is explicit rather than delegated to a validator library: the
   * starter has three rules and a dependency would hide them. The unique check
   * runs before the insert so the client gets a 409 with a readable message
   * instead of a driver-level duplicate-key error.
   */
  async register(input: RegisterInput): Promise<ChatUser> {
    const username = (input.username ?? "").trim();
    const password = input.password ?? "";
    if (!USERNAME.test(username)) {
      throw new RouterError("username must be 3-32 characters of a-z, 0-9, dot, dash or underscore", 400);
    }
    if (password.length < 8) {
      throw new RouterError("password must be at least 8 characters", 400);
    }
    if (await this.findByUsername(username)) {
      throw new RouterError("username already taken", 409);
    }
    const user = this.repository.create({
      username,
      displayName: (input.displayName ?? username).trim() || username,
      passwordHash: await this.hasher.hash(password)
    });
    return this.repository.save(user);
  }

  /**
   * returns null for an unknown name or a wrong password — the caller answers 401
   *
   * One deliberate behaviour: an unknown account and a wrong password produce the
   * same `null`, so neither response tells a caller which usernames exist.
   */
  async authenticate(username: string, password: string): Promise<ChatUser | null> {
    const user = await this.findByUsername((username ?? "").trim());
    if (!user) {
      return null;
    }
    return await this.hasher.verify(password ?? "", user.passwordHash) ? user : null;
  }

  /** lookup by name; used by registration, login and the "add member" routes */
  findByUsername(username: string): Promise<ChatUser | null> {
    return this.repository.findOne({where: {username}});
  }

  /** lookup by id; the STOMP `@OnConnect` uses it to confirm the token's subject matters */
  findById(id: number): Promise<ChatUser | null> {
    return this.repository.findOne({where: {id}});
  }

  /**
   * the throwing variant, for handlers that cannot continue without a user.
   *
   * A token can outlive its account, so `GET /auth/me` and the UI page resolve
   * the id again instead of trusting the claim alone.
   */
  async requireById(id: number): Promise<ChatUser> {
    const user = await this.findById(id);
    if (!user) {
      throw new RouterError("user not found", 404);
    }
    return user;
  }

}
