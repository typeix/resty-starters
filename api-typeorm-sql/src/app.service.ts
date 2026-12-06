/**
 * Minimal provider behind the health route.
 *
 * It exists so `AppController` depends on an injected class rather than returning a
 * literal, matching how the other routes reach their services.
 */

import {Injectable} from "@typeix/resty";

@Injectable()
export class AppService {
  getHello(): string {
    return "Hello World!";
  }
}
