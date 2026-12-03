import {Column, Entity, ObjectIdColumn} from "typeorm";
import {ObjectId} from "mongodb";

@Entity()
export class User {

  @ObjectIdColumn()
  id: ObjectId;

  @Column()
  firstName: string;

  @Column()
  lastName: string;

  @Column()
  age: number;

}
