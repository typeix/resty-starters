/**
 * A persisted model call.
 *
 * `AiUsageTracker` keeps the last thousand records **in process** and says so itself: it is an
 * observability aid, not a ledger. This entity is the ledger. Every call the agent service makes is
 * appended here as well, which is what makes the spend attributable to a caller and outliving a
 * restart — the two things an array in memory cannot do.
 *
 * `@ObjectIdColumn()` marks the Mongo primary key. `@ApiProperty({type: String})` on `id` is
 * **required**: without an explicit type the schema registry treats `ObjectId` as a model, registers
 * it as a component and emits a meaningless object schema, so Swagger renders the field as an empty
 * object rather than as the hex string it actually serialises to.
 */

import {Column, Entity, ObjectIdColumn} from "typeorm";
import {ObjectId} from "mongodb";
import {ApiProperty, ApiSchema} from "@typeix/resty-swagger";

@Entity()
@ApiSchema({name: "UsageRecord"})
export class UsageRecord {

  @ObjectIdColumn()
  @ApiProperty({
    type: String,
    description: "Mongo ObjectId serialized as a 24 character hex string",
    example: "65a4f0c2b1e4f6a3d8c9e123",
    readOnly: true
  })
  id: ObjectId;

  @Column()
  @ApiProperty({example: "cloud>gpt-5-mini", description: "the model id the call was made with"})
  model: string;

  @Column()
  @ApiProperty({example: "chat /agent/support", description: "the route the call came from"})
  route: string;

  @Column()
  @ApiProperty({example: "ada", description: "the caller the spend is attributed to"})
  caller: string;

  @Column()
  @ApiProperty({example: "chat", description: "\"chat\" streams, \"complete\" buffers"})
  kind: string;

  @Column({type: "bigint", default: 0})
  @ApiProperty({example: 128, description: "prompt tokens"})
  inputTokens: number;

  @Column({type: "bigint", default: 0})
  @ApiProperty({example: 64, description: "generated tokens"})
  outputTokens: number;

  @Column({type: "bigint", default: 0})
  @ApiProperty({example: 192, description: "input plus output"})
  totalTokens: number;

  @Column({default: 0})
  @ApiProperty({example: 812, description: "wall clock milliseconds the call took"})
  durationMs: number;

  @Column()
  @ApiProperty({example: "granted", description: "\"granted\", \"denied\" or \"approved\""})
  outcome: string;

  @Column({default: () => "CURRENT_TIMESTAMP"})
  @ApiProperty({example: "2026-12-10T09:00:00.000Z", readOnly: true})
  at: Date;
}
