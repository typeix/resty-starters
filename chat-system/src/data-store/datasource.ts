import {DataSource} from "typeorm";
import {DB} from "@app/config";
import {ChatUser} from "@app/data-store/entities/chat-user.entity";
import {ChatChannel, ChatChannelMember} from "@app/data-store/entities/chat-channel.entity";
import {ChatThread, ChatThreadMember} from "@app/data-store/entities/chat-thread.entity";
import {ChatMessage} from "@app/data-store/entities/chat-message.entity";
import {ChatSchema1733500000000} from "@app/data-store/migrations/1733500000000-ChatSchema";

export const ENTITIES = [
  ChatUser,
  ChatChannel,
  ChatChannelMember,
  ChatThread,
  ChatThreadMember,
  ChatMessage
];

export const MIGRATIONS = [ChatSchema1733500000000];

/**
 * Entities and migrations are passed as **classes**, not as `dist/**\/*.js`
 * globs. TypeORM then reads the metadata without touching the filesystem, so
 * running from source, from `dist/` and from a migration CLI all agree — the
 * "No metadata for X" failure mode of glob-based configs cannot happen here.
 */
export function createDataSource(options: {logging?: boolean} = {}): DataSource {
  return new DataSource({
    type: "postgres",
    ...DB,
    entities: ENTITIES,
    migrations: MIGRATIONS,
    synchronize: false,
    migrationsRun: false,
    logging: options.logging ?? false
  });
}

/** used by `npm run migration:run` through the TypeORM CLI */
export default createDataSource();
