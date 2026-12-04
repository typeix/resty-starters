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
