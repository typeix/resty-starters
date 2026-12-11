/**
 * A conversation, and the reason it is stored at all.
 *
 * A `@Chat` route is stateless: the caller sends the whole transcript every time. That is fine for a
 * demo and wrong for a product, because the transcript then lives only in the browser and a caller
 * can send anything as history. Persisting the turns server side lets a later request be authorised
 * against what was **actually said**, and gives an approval round trip somewhere to keep its pending
 * state between the two HTTP calls it spans.
 *
 * `messages` is the raw UI message array as it arrived. Converting to model messages is the SDK's job
 * at call time, and storing the converted form would throw away the part ids `useChat` needs.
 */

import {Column, Entity, ObjectIdColumn} from "typeorm";
import {ObjectId} from "mongodb";
import {ApiProperty, ApiSchema} from "@typeix/resty-swagger";

@Entity()
@ApiSchema({name: "Conversation"})
export class Conversation {

  @ObjectIdColumn()
  @ApiProperty({
    type: String,
    description: "Mongo ObjectId serialized as a 24 character hex string",
    example: "65a4f0c2b1e4f6a3d8c9e125",
    readOnly: true
  })
  id: ObjectId;

  @Column({unique: true})
  @ApiProperty({example: "c7f1a2", description: "the id the client sends back on the next turn"})
  conversationId: string;

  @Column()
  @ApiProperty({example: "ada", description: "the caller who owns the transcript"})
  owner: string;

  @Column({default: "cloud>gpt-5-mini"})
  @ApiProperty({example: "cloud>gpt-5-mini", description: "the model the conversation was held with"})
  model: string;

  @Column({default: "[]"})
  @ApiProperty({example: "[]", description: "the transcript, UI message array as JSON"})
  messages: string;

  @Column({default: 0})
  @ApiProperty({example: 2, description: "how many turns have been exchanged"})
  turns: number;

  @Column({default: 0})
  @ApiProperty({example: 312, description: "tokens spent on this conversation so far"})
  tokens: number;

  @Column({default: "open"})
  @ApiProperty({example: "open", description: "\"open\" or \"closed\""})
  state: string;

  @Column({default: () => "CURRENT_TIMESTAMP"})
  @ApiProperty({example: "2026-12-10T09:00:00.000Z", readOnly: true})
  at: Date;
}
