/**
 * Liveness probe.
 *
 * Deliberately open: a probe that needs a token cannot tell a healthy service from
 * a broken auth chain.
 */

import {Controller, GET} from "@typeix/resty";
import {ApiOperation, ApiResponse, ApiTags} from "@typeix/resty-swagger";

@ApiTags("public")
@Controller({path: "/health"})
export class HealthController {

  @GET()
  @ApiOperation({
    summary: "Liveness probe, open to everyone",
    description: "Matched by `.match(\"/health\", \"allow()\")`, the only rule that bypasses every check."
  })
  @ApiResponse({status: 200, description: "service is up"})
  check(): Record<string, any> {
    return {status: "ok", uptime: Math.round(process.uptime())};
  }
}
