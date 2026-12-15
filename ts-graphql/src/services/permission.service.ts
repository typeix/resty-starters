/**
 * In-memory permission store.
 *
 * `find(user?)` always returns the two static permissions and appends a
 * user-specific one when a parent is supplied. REST calls it without an argument,
 * while the `User.permissions` field resolver passes the current user, which is
 * why the extra entry only appears in graphql field selections.
 */

import {Injectable, isTruthy} from "@typeix/resty";
import {Permission} from "@app/data/permission.entity";
import {User} from "@app/data/user.entity";

@Injectable()
export class PermissionService {
  find(user?: User): Array<Permission> {
    return [
      Permission.new(1, "GetAction"),
      Permission.new(2, "GetOtherAction")

    ].concat(isTruthy(user) ? [Permission.new(3, "PermissionForUser-" + user.firstName)] : []);
  }
}
