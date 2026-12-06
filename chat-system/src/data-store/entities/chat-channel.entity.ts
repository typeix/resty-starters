import {Entity, Column, PrimaryGeneratedColumn, CreateDateColumn, Index} from "typeorm";

/**
 * A channel is a room. `visibility` decides who may read it:
 * `public` for any authenticated user, `private` for its members only.
 */
@Entity({name: "chat_channels"})
export class ChatChannel {

  @PrimaryGeneratedColumn()
  id: number;

  @Column({unique: true})
  slug: string;

  @Column()
  name: string;

  @Column({type: "varchar", length: 16})
  visibility: "public" | "private";

  @Column({nullable: true})
  ownerId: number;

  @CreateDateColumn()
  createdAt: Date;
}

@Entity({name: "chat_channel_members"})
@Index(["channelId", "userId"], {unique: true})
export class ChatChannelMember {

  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  channelId: number;

  @Column()
  userId: number;

  @Column({type: "varchar", length: 16, default: "member"})
  role: "owner" | "member";

  @CreateDateColumn()
  createdAt: Date;
}
