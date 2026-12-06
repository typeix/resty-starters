import {MigrationInterface, QueryRunner, Table, TableIndex, TableForeignKey} from "typeorm";

/**
 * Chat schema.
 *
 * Tables are prefixed `chat_` because this starter shares the `typeix`
 * database with `api-typeorm-sql` and `graphql-typeorm-sql`, whose migration
 * already owns a table named `user`.
 */
export class ChatSchema1733500000000 implements MigrationInterface {

  name = "ChatSchema1733500000000";

  /**
   * Create the six chat tables, their indexes and the message-owner constraint.
   *
   * Order matters: foreign keys are added after both endpoints exist, so
   * `chat_channel_members` can reference `chat_channels` and `chat_users` in the
   * same run. Every table is prefixed `chat_` because this starter shares the
   * `typeix` database with `api-typeorm-sql`, whose migration already owns a table
   * named `user`.
   *
   * The `CHK_chat_messages_single_owner` check makes "channel xor thread" the
   * database's job, so a service bug cannot produce a message no read path finds.
   */
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.createTable(new Table({
      name: "chat_users",
      columns: [
        {name: "id", type: "int", isPrimary: true, isGenerated: true, generationStrategy: "increment"},
        {name: "username", type: "varchar", isNullable: false, isUnique: true},
        {name: "displayName", type: "varchar", isNullable: false},
        {name: "passwordHash", type: "varchar", isNullable: false},
        {name: "createdAt", type: "timestamptz", isNullable: false, default: "now()"}
      ]
    }));

    await queryRunner.createTable(new Table({
      name: "chat_channels",
      columns: [
        {name: "id", type: "int", isPrimary: true, isGenerated: true, generationStrategy: "increment"},
        {name: "slug", type: "varchar", isNullable: false, isUnique: true},
        {name: "name", type: "varchar", isNullable: false},
        {name: "visibility", type: "varchar", length: "16", isNullable: false},
        {name: "ownerId", type: "int", isNullable: true},
        {name: "createdAt", type: "timestamptz", isNullable: false, default: "now()"}
      ]
    }));
    await queryRunner.createIndex("chat_channels", new TableIndex({
      name: "IDX_chat_channels_visibility",
      columnNames: ["visibility"]
    }));

    await queryRunner.createTable(new Table({
      name: "chat_channel_members",
      columns: [
        {name: "id", type: "int", isPrimary: true, isGenerated: true, generationStrategy: "increment"},
        {name: "channelId", type: "int", isNullable: false},
        {name: "userId", type: "int", isNullable: false},
        {name: "role", type: "varchar", length: "16", isNullable: false, default: "'member'"},
        {name: "createdAt", type: "timestamptz", isNullable: false, default: "now()"}
      ]
    }));
    await queryRunner.createIndex("chat_channel_members", new TableIndex({
      name: "UQ_chat_channel_members", columnNames: ["channelId", "userId"], isUnique: true
    }));
    await queryRunner.createForeignKey("chat_channel_members", new TableForeignKey({
      name: "FK_chat_channel_members_channel",
      columnNames: ["channelId"], referencedTableName: "chat_channels",
      referencedColumnNames: ["id"], onDelete: "CASCADE"
    }));
    await queryRunner.createForeignKey("chat_channel_members", new TableForeignKey({
      name: "FK_chat_channel_members_user",
      columnNames: ["userId"], referencedTableName: "chat_users",
      referencedColumnNames: ["id"], onDelete: "CASCADE"
    }));

    await queryRunner.createTable(new Table({
      name: "chat_threads",
      columns: [
        {name: "id", type: "int", isPrimary: true, isGenerated: true, generationStrategy: "increment"},
        {name: "channelId", type: "int", isNullable: false},
        {name: "title", type: "varchar", isNullable: false},
        {name: "visibility", type: "varchar", length: "16", isNullable: false},
        {name: "createdById", type: "int", isNullable: false},
        {name: "createdAt", type: "timestamptz", isNullable: false, default: "now()"}
      ]
    }));
    await queryRunner.createIndex("chat_threads", new TableIndex({
      name: "IDX_chat_threads_channel", columnNames: ["channelId"]
    }));
    await queryRunner.createForeignKey("chat_threads", new TableForeignKey({
      name: "FK_chat_threads_channel",
      columnNames: ["channelId"], referencedTableName: "chat_channels",
      referencedColumnNames: ["id"], onDelete: "CASCADE"
    }));

    await queryRunner.createTable(new Table({
      name: "chat_thread_members",
      columns: [
        {name: "id", type: "int", isPrimary: true, isGenerated: true, generationStrategy: "increment"},
        {name: "threadId", type: "int", isNullable: false},
        {name: "userId", type: "int", isNullable: false},
        {name: "createdAt", type: "timestamptz", isNullable: false, default: "now()"}
      ]
    }));
    await queryRunner.createIndex("chat_thread_members", new TableIndex({
      name: "UQ_chat_thread_members", columnNames: ["threadId", "userId"], isUnique: true
    }));
    await queryRunner.createForeignKey("chat_thread_members", new TableForeignKey({
      name: "FK_chat_thread_members_thread",
      columnNames: ["threadId"], referencedTableName: "chat_threads",
      referencedColumnNames: ["id"], onDelete: "CASCADE"
    }));

    await queryRunner.createTable(new Table({
      name: "chat_messages",
      columns: [
        {name: "id", type: "int", isPrimary: true, isGenerated: true, generationStrategy: "increment"},
        {name: "channelId", type: "int", isNullable: true},
        {name: "threadId", type: "int", isNullable: true},
        {name: "authorId", type: "int", isNullable: false},
        {name: "body", type: "text", isNullable: false},
        {name: "createdAt", type: "timestamptz", isNullable: false, default: "now()"}
      ],
      /**
       * A message belongs to a channel *or* a thread. The constraint makes the
       * invariant the database's job, so a bug in a service cannot produce an
       * orphaned row that no read path can find.
       */
      checks: [{
        name: "CHK_chat_messages_single_owner",
        expression: `("channelId" IS NULL) <> ("threadId" IS NULL)`
      }]
    }));
    await queryRunner.createIndex("chat_messages", new TableIndex({
      name: "IDX_chat_messages_channel", columnNames: ["channelId", "createdAt"]
    }));
    await queryRunner.createIndex("chat_messages", new TableIndex({
      name: "IDX_chat_messages_thread", columnNames: ["threadId", "createdAt"]
    }));
    await queryRunner.createForeignKey("chat_messages", new TableForeignKey({
      name: "FK_chat_messages_author",
      columnNames: ["authorId"], referencedTableName: "chat_users",
      referencedColumnNames: ["id"], onDelete: "CASCADE"
    }));
  }

  /**
   * Drop everything in reverse creation order.
   *
   * `true` as the second argument means "if exists", so a partially applied
   * migration can still be rolled back. Messages go first because they hold the
   * only foreign key into users that is not cascading from a membership table.
   */
  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.dropTable("chat_messages", true);
    await queryRunner.dropTable("chat_thread_members", true);
    await queryRunner.dropTable("chat_threads", true);
    await queryRunner.dropTable("chat_channel_members", true);
    await queryRunner.dropTable("chat_channels", true);
    await queryRunner.dropTable("chat_users", true);
  }
}
