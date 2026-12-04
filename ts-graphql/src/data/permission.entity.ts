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
