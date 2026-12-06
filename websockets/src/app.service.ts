/**
 * Trivial provider, kept so the starter shows the injectable -> controller path
 * rather than returning a literal from the controller directly.
 */

import {Injectable} from "@typeix/resty";

@Injectable()
export class AppService {
  getHello(): string {
    return "Hello World!";
  }
}
