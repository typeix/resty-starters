import {Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, Index} from "typeorm";

/**
 * One message, either in a channel or in a thread.
 *
 * Exactly one of `channelId` and `threadId` is set; the migration enforces it
 * with a check constraint. Keeping both in one table means a thread and its
 * channel use the same read path, ordering and pagination.
 */
@Entity({name: "chat_messages"})
@Index(["channelId", "createdAt"])
@Index(["threadId", "createdAt"])
export class ChatMessage {

  @PrimaryGeneratedColumn()
  id: number;

  @Column({nullable: true})
  channelId: number;

  @Column({nullable: true})
  threadId: number;

  @Column()
  authorId: number;

  @Column({type: "text"})
  body: string;

  @CreateDateColumn()
  createdAt: Date;
}
