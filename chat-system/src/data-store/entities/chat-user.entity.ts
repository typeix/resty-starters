/**
 * Account row.
 *
 * `passwordHash` never leaves the process: every response goes through
 * `UsersService.publicView`, and the `ui` tests assert the field is absent from
 * the rendered page and the JSON.
 */

import {Entity, Column, PrimaryGeneratedColumn, CreateDateColumn} from "typeorm";

@Entity({name: "chat_users"})
export class ChatUser {

  @PrimaryGeneratedColumn()
  id: number;

  @Column({unique: true})
  username: string;

  @Column()
  displayName: string;

  @Column()
  passwordHash: string;

  @CreateDateColumn()
  createdAt: Date;
}
