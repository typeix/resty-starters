/**
 * A model that answers from memory, so no spec touches a network.
 *
 * `@typeix/resty-ai` reaches the SDK through `require`, and the SDK is ESM only — which is why this
 * starter's jest config transforms `ai`, `@ai-sdk/*`, `@workflow` and `zod` with `babel-jest`. The
 * test doubles live behind the `ai/test` subpath, which the CommonJS resolution does not see, so they
 * are reached with a `require` and an untyped binding rather than an import that would not typecheck.
 *
 * **One caveat that shapes every tool assertion in this suite.** `MockLanguageModelV4` does **not**
 * drive tool execution: the framework's own spec records that a standalone probe against the SDK
 * showed a registered tool producing no part and an unregistered one producing an error, "with
 * `execute` never called in either case". So a spec here can prove a toolset *reached* the SDK —
 * `tool-input-available` present, `tool-input-error` absent — but anything that happens **inside** a
 * tool is tested by calling the tool directly. Both halves are covered, and the split is deliberate
 * rather than a gap.
 */

/**
 * The v4 usage shape, nested per token direction.
 */
export const USAGE = {
  inputTokens: {total: 11, noCache: 11, cacheRead: 0, cacheWrite: 0},
  outputTokens: {total: 7, text: 7, reasoning: 0}
};

/**
 * What the next stream should emit, set per spec.
 *
 * Module state rather than a parameter, because the provider is built once at boot and the spec that
 * configures it runs before the request.
 */
export interface FakeCall {
  /** text to stream, when the model answers */
  text?: string;
  /** the tool call to emit, when the model asks for one */
  tool?: {toolCallId: string; toolName: string; input?: any};
  /** throw instead of answering */
  error?: Error;
}

let pending: FakeCall = {};

/**
 * Set what the next call does.
 *
 * @param call the behaviour, `{}` answers with the default text
 */
export function setFakeCall(call: FakeCall): void {
  pending = call ?? {};
}

/**
 * Forget the configured behaviour.
 */
export function resetFakeCall(): void {
  pending = {};
}

/**
 * The provider factory `@AIConfiguration` declares.
 *
 * Registered under the name `fake`, so a spec application declares
 * `{name: "fake", type: "factory", factory: fakeProvider}` and no key is ever read.
 */
export function fakeProvider(): any {
  const {MockLanguageModelV4, MockProviderV4} = require("ai/test");

  const model = new MockLanguageModelV4({
    provider: "fake",
    modelId: "m1",
    doStream: async (): Promise<any> => {
      if (pending.error !== undefined) {
        throw pending.error;
      }
      const parts: Array<any> = [{type: "stream-start", warnings: []}];
      if (pending.tool !== undefined) {
        parts.push({
          type: "tool-call",
          toolCallId: pending.tool.toolCallId,
          toolName: pending.tool.toolName,
          input: JSON.stringify(pending.tool.input ?? {})
        });
      } else {
        parts.push(
          {type: "text-start", id: "0"},
          {type: "text-delta", id: "0", delta: pending.text ?? "Hello from the starter"},
          {type: "text-end", id: "0"}
        );
      }
      parts.push({
        type: "finish",
        finishReason: pending.tool === undefined ? "stop" : "tool-calls",
        usage: USAGE
      });
      return {
        stream: new ReadableStream({
          start(controller): void {
            for (const part of parts) {
              controller.enqueue(part);
            }
            controller.close();
          }
        })
      };
    },
    doGenerate: async (): Promise<any> => {
      if (pending.error !== undefined) {
        throw pending.error;
      }
      return {
        content: [{type: "text", text: pending.text ?? "Hello from the starter"}],
        finishReason: "stop",
        usage: USAGE
      };
    }
  });

  return new MockProviderV4({languageModels: {m1: model}});
}
