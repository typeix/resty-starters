import {Field, ObjectType} from "@typeix/resty-graphql";
import {ApiProperty, ApiSchema} from "@typeix/resty-swagger";
import {Permission} from "~/data/permission.entity";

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
