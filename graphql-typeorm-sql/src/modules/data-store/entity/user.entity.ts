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
