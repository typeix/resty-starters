/**
 * Permission model shared by the graphql and OpenAPI schemas.
 *
 * `@ObjectType()` registers the class as a graphql output type and
 * `@ApiSchema({name: "Permission"})` fixes the OpenAPI component name, so the SDL
 * type and the `/docs` schema stay identical. `@Field()` on a `number` produces
 * `Float!` rather than `ID!`: the type registry maps `Number` to `GraphQLFloat`,
 * and fields are non-null unless declared otherwise.
 *
 * `@ApiProperty({example})` only feeds the OpenAPI examples.
 */

import {Field, ObjectType} from "@typeix/resty-graphql";
import {ApiProperty, ApiSchema} from "@typeix/resty-swagger";

@ObjectType()
@ApiSchema({name: "Permission"})
export class Permission {

  @Field()
  @ApiProperty({example: 1})
  id: number;

  @Field()
  @ApiProperty({example: "GetAction"})
  action: string;

  static new(id: number, name: string): Permission {
    let obj = new Permission();
    obj.id = id;
    obj.action = name;
    return obj;
  }
}
