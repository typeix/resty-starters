/**
 * The user, as three things at once.
 *
 * `@Entity`/`@Column` feed TypeORM, `@ObjectType`/`@Field` feed the GraphQL schema
 * and `@ApiSchema`/`@ApiProperty` feed the OpenAPI document for the REST routes.
 * All three are metadata only; nothing runs until a consumer reads it, which is why
 * one class can serve every protocol without a mapper.
 *
 * The trade-off is that the database shape and the API shape become the same
 * shape. Fine for a starter, and it makes the choice explicit.
 */

import {Column, Entity, PrimaryGeneratedColumn} from "typeorm";
import {Field, ObjectType} from "@typeix/resty-graphql";
import {ApiProperty, ApiSchema} from "@typeix/resty-swagger";

@Entity()
@ObjectType()
@ApiSchema({name: "User"})
export class User {

  @PrimaryGeneratedColumn()
  @Field()
  @ApiProperty({example: 1, readOnly: true})
  id: number;

  @Column()
  @Field()
  @ApiProperty({example: "Igor"})
  firstName: string;

  @Column()
  @Field()
  @ApiProperty({example: "Surname"})
  lastName: string;

  @Column()
  @Field()
  @ApiProperty({example: 100})
  age: number;

}
