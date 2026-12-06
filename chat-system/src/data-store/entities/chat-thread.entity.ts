import {Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, Index} from "typeorm";

/**
 * A thread is a focused discussion inside a channel.
 *
 * `private` threads are the private-conversation case: only their members may
 * read them, even when the parent channel is public. `public` threads are
 * readable by anyone who may read the channel.
 */
@Entity({name: "chat_threads"})
export class ChatThread {

  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  channelId: number;

  @Column()
  title: string;

  @Column({type: "varchar", length: 16})
  visibility: "public" | "private";

  @Column()
  createdById: number;

  @CreateDateColumn()
  createdAt: Date;
}

@Entity({name: "chat_thread_members"})
@Index(["threadId", "userId"], {unique: true})
export class ChatThreadMember {

  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  threadId: number;

  @Column()
  userId: number;

  @CreateDateColumn()
  createdAt: Date;
}
