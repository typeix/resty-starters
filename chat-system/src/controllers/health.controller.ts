/**
 * Liveness probe, open.
 *
 * The only chat route that needs neither a cookie nor a bearer token.
 */

import {Controller, GET} from "@typeix/resty";
import {ApiOperation, ApiResponse, ApiTags} from "@typeix/resty-swagger";

@ApiTags("health")
@Controller({path: "/health"})
export class HealthController {

  /**
   * `GET /health` — 200 while the process is up.
   *
   * Deliberately shallow: it answers without touching Postgres or the broker, so a
   * failing dependency shows up as a failing feature rather than as a container
   * the orchestrator restarts. `uptime` is the process uptime in seconds and makes
   * a restart visible in the response.
   */
  @GET()
  @ApiOperation({summary: "Liveness probe, open"})
  @ApiResponse({status: 200, description: "service is up"})
  check(): Record<string, any> {
    return {status: "ok", uptime: Math.round(process.uptime())};
  }
}
