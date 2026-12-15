/**
 * User model shared by the graphql and OpenAPI schemas.
 *
 * `@Field(() => [Permission])` needs the explicit thunk: `Array<Permission>`
 * reflects as `Array`, the element type is erased, the graphql registry throws on
 * a bare `Array` and the OpenAPI resolver would fall back to `items: {}`. The
 * same `() => [Permission]` shape is required by `@ApiProperty`.
 *
 * `permissions` keeps its `[]` initialiser so REST responses always carry the
 * field, while `UserResolver.permissions` overrides it for graphql queries.
 */

import {Field, ObjectType} from "@typeix/resty-graphql";
import {ApiProperty, ApiSchema} from "@typeix/resty-swagger";
import {Permission} from "@app/data/permission.entity";

@ObjectType()
@ApiSchema({name: "User"})
export class User {

  @Field()
  @ApiProperty({example: 1})
  id: number;

  @Field()
  @ApiProperty({example: "John"})
  firstName: string;

  @Field()
  @ApiProperty({example: "Doe"})
  lastName: string;

  @Field()
  @ApiProperty({example: 30})
  age: number;

  @Field(() => [Permission])
  @ApiProperty({type: () => [Permission]})
  permissions: Array<Permission> = [];

  static new(id: number, firstName: string, lastName: string, age: number): User {
    let obj = new User();
    obj.id = id;
    obj.firstName = firstName;
    obj.lastName = lastName;
    obj.age = age;
    return obj;
  }
}
