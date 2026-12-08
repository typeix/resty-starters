/**
 * Domain service shared by both transports.
 *
 * Registered in `shared_providers`, so the injector builds **one instance for the process** and
 * both the REST controller and the gRPC controllers resolve the same object. That is the point of
 * mounting the two pipes on one module graph: the counter a REST caller increments is the counter a
 * gRPC caller reads.
 *
 * A singleton is the right lifetime for stateless domain logic and for anything that owns a
 * connection pool. Per-call state belongs in `@GrpcController({providers: [...]})` instead, which
 * the binder rebuilds for every rpc.
 */

import {Injectable} from "@typeix/di";

/**
 * Counts greetings per name and renders the greeting text.
 */
@Injectable()
export class GreetingService {
  /**
   * Greetings seen so far, keyed by the name greeted.
   */
  private readonly counts: Map<string, number> = new Map();

  /**
   * Render the greeting for a name.
   *
   * @param name who is being greeted
   * @param locale optional locale tag, echoed back so the caller can see metadata reached the handler
   * @returns the message and the epoch milliseconds it was rendered at
   */
  greet(name: string, locale?: string): {message: string; greetedAt: string} {
    const trimmed = name.trim();
    if (trimmed === "") {
      throw new Error("name is required");
    }
    const count = this.count(trimmed) + 1;
    this.counts.set(trimmed, count);
    const suffix = locale === undefined ? "" : ` (${locale})`;
    return {
      message: `Hello, ${trimmed}${suffix} — this is greeting number ${count}`,
      greetedAt: String(Date.now())
    };
  }

  /**
   * How many times a name has been greeted.
   *
   * @param name the name to look up
   * @returns the count, `0` when the name was never greeted
   */
  count(name: string): number {
    return this.counts.get(name.trim()) ?? 0;
  }

  /**
   * Forget every counter.
   *
   * Exists for the test suite, which needs a clean slate between cases without rebuilding the
   * injector.
   */
  reset(): void {
    this.counts.clear();
  }
}
