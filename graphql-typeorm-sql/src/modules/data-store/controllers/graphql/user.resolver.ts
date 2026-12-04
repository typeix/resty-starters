import {Inject, Injectable} from "@typeix/resty";
import {Query, Resolver} from "@typeix/resty-graphql";
import {User} from "~/modules/data-store/entity/user.entity";
import {UserService} from "~/modules/data-store/services/user.service";

@Injectable()
@Resolver()
export class UserResolver {
  @Inject() userService: UserService;

  @Query(() => [User])
  async users(): Promise<Array<User>> {
    return await this.userService.find();
  }
}
