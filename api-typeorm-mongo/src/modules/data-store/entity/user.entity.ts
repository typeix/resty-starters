/**
 * Entity and its OpenAPI schema.
 *
 * `@ObjectIdColumn()` marks the Mongo primary key: TypeORM generates the
 * `ObjectId` on insert, and it serialises to a 24-character hex string.
 *
 * `@ApiProperty({type: String})` on `id` is **required**. Without an explicit type
 * the schema registry treats `ObjectId` as a model, registers it as a component
 * and emits a meaningless object schema; declaring the serialised form keeps the
 * document truthful.
 */

import {Column, Entity, ObjectIdColumn} from "typeorm";
import {ObjectId} from "mongodb";
import {ApiProperty, ApiSchema} from "@typeix/resty-swagger";

@Entity()
@ApiSchema({name: "User"})
export class User {

  @ObjectIdColumn()
  @ApiProperty({
    type: String,
    description: "Mongo ObjectId serialized as a 24 character hex string",
    example: "65a4f0c2b1e4f6a3d8c9e123",
    readOnly: true
  })
  id: ObjectId;

  @Column()
  @ApiProperty({example: "Igor"})
  firstName: string;

  @Column()
  @ApiProperty({example: "Surname"})
  lastName: string;

  @Column()
  @ApiProperty({example: 100})
  age: number;

}
