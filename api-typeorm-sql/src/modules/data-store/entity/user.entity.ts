/**
 * User entity and its OpenAPI schema.
 *
 * `@ApiSchema({name: "User"})` fixes the component name that
 * `@ApiResponse({type: User})` refers to, so renaming it changes the document.
 *
 * `id` is `readOnly` because Postgres generates it. `@Column()` without options lets
 * TypeORM infer `integer` / `varchar` from the property types, which is what the
 * migration declares. The table itself is not created from here: `synchronize` is
 * off and the migration owns the schema.
 */

import {Column, Entity, PrimaryGeneratedColumn} from "typeorm";
import {ApiProperty, ApiSchema} from "@typeix/resty-swagger";

@Entity()
@ApiSchema({name: "User"})
export class User {

  @PrimaryGeneratedColumn()
  @ApiProperty({example: 1, readOnly: true})
  id: number;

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
