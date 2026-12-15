import {UserResolver} from "@app/modules/data-store/controllers/graphql/user.resolver";
import {UserService} from "@app/modules/data-store/services/user.service";
import {User} from "@app/modules/data-store/entity/user.entity";

/**
 * The resolver declares no type binding, because `users` is a root query rather
 * than a field of another type. The service is stubbed so the assertion stays on
 * what the resolver contributes — forwarding to the service — and not on the
 * schema `@typeix/resty-graphql` builds from its metadata.
 */
function resolverWith(options: {find?: () => Promise<Array<User>>} = {}) {
  const userService = {
    find: options.find ?? (async () => [] as Array<User>)
  } as unknown as UserService;
  const resolver = new UserResolver();
  Object.assign(resolver, {userService});
  return {resolver, userService};
}

describe("UserResolver", () => {

  describe("users", () => {
    it("returns the users the service finds", async () => {
      const users = [Object.assign(new User(), {id: 1, firstName: "Igor"})];
      const {resolver} = resolverWith({find: async () => users});
      await expect(resolver.users()).resolves.toEqual(users);
    });

    it("resolves to an empty list rather than rejecting when there are none", async () => {
      const {resolver} = resolverWith();
      await expect(resolver.users()).resolves.toEqual([]);
    });

    it("delegates to the service instead of touching a repository", async () => {
      const find = jest.fn(async () => [] as Array<User>);
      const {resolver} = resolverWith({find});
      await resolver.users();
      expect(find).toHaveBeenCalledTimes(1);
    });
  });
});