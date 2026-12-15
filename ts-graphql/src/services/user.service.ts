/**
 * In-memory user store.
 *
 * `findByName` treats a missing, empty or otherwise falsy name as "no filter"
 * (`isFalsy` covers `null`, `undefined` and `""`), so the optional graphql
 * `firstName` argument returns the full list when it is omitted. Both REST and
 * graphql go through this service, so the demo records are defined once.
 */

import {Injectable, isFalsy} from "@typeix/resty";
import {User} from "@app/data/user.entity";

@Injectable()
export class UserService {
  find(): Array<User> {
    return [
      User.new(1, "John", "Doe", 30),
      User.new(2, "Tifany", "Doe", 31)
    ];
  }

  findByName(firstName: string): Array<User> {
    return this.find().filter(item => isFalsy(firstName) || item.firstName === firstName);
  }
}
