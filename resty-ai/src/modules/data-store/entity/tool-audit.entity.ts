/**
 * One tool call, and the authorization decision that preceded it.
 *
 * A tool is a capability the model can invoke, so an audit row is written for **both** outcomes: a
 * grant and a denial. Recording only the calls that ran would make a denial invisible, and a denial
 * is the interesting event — it is either an attack or a misconfigured grant.
 *
 * `input` is stored as a JSON string rather than a nested document. Mongo would accept a nested
 * object, but a tool input is arbitrary JSON that the schema of each tool already describes, and a
 * string keeps the collection schemaless without pretending to know its shape.
 */

import {Column, Entity, ObjectIdColumn} from "typeorm";
import {ObjectId} from "mongodb";
import {ApiProperty, ApiSchema} from "@typeix/resty-swagger";

@Entity()
@ApiSchema({name: "ToolAudit"})
export class ToolAudit {

  @ObjectIdColumn()
  @ApiProperty({
    type: String,
    description: "Mongo ObjectId serialized as a 24 character hex string",
    example: "65a4f0c2b1e4f6a3d8c9e124",
    readOnly: true
  })
  id: ObjectId;

  @Column()
  @ApiProperty({example: "orders.refund", description: "the tool the model asked for"})
  tool: string;

  @Column()
  @ApiProperty({example: "ada", description: "the caller the model acts on behalf of"})
  caller: string;

  @Column()
  @ApiProperty({example: "granted", description: "\"granted\" or \"denied\""})
  decision: string;

  @Column({default: ""})
  @ApiProperty({example: "orders:refund", description: "the permission the rule asked for"})
  permission: string;

  @Column({default: ""})
  @ApiProperty({example: "", description: "why a call was refused, empty when it was granted"})
  reason: string;

  @Column({default: ""})
  @ApiProperty({example: "{\"id\":\"ORD-42\"}", description: "the validated input, JSON encoded"})
  input: string;

  @Column({default: false})
  @ApiProperty({example: false, description: "whether the tool declared needsApproval"})
  approvalRequired: boolean;

  @Column({default: () => "CURRENT_TIMESTAMP"})
  @ApiProperty({example: "2026-12-10T09:00:00.000Z", readOnly: true})
  at: Date;
}
