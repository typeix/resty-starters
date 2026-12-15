/**
 * The agent endpoints.
 *
 * Two shapes, and the difference between them is worth being deliberate about:
 *
 * - `@Chat` **streams**. The response is written by the resty-ai wrapper, never by the router, so an
 *   error that arrives mid stream is reported in band rather than as a JSON body.
 * - `@Complete` **buffers**. The return value travels back through the router like any other resty
 *   handler result, so it is serialised, logged and covered by the framework's error pipeline.
 *
 * `support` is also where the caller is bound for the tools. `@AiContext()` carries a lazy
 * `identity()` that reads the request injector **after** the security guard chain has run, and
 * `ToolContextService.bind` records it against the request — the only object both the controller and
 * the tool scope can see. Without that bind every tool would refuse, because a tool cannot reach the
 * request injector on its own. See `ToolContextService` for why.
 *
 * `@Guard` on a `@Chat` method works, and that is not obvious: `pipeAI` registers the route through
 * resty's own `createRouteHandler`, so the interceptor chain — and with it the guard chain — runs
 * before the wrapper builds the model call. A caller the rules refuse never reaches a provider.
 */

import { Inject } from "@typeix/resty";
import {
  AIController,
  AiContext,
  AiModelRegistry,
  AiRequestContext,
  AiEngine,
  AiUsageTracker,
  Chat,
  Complete,
  Messages,
  Prompt
} from "@typeix/resty-ai";
import { ApiBody, ApiOperation, ApiResponse } from "@typeix/resty-swagger";
import { Guard, Identity } from "@typeix/resty-security";
import { z } from "zod";
import { ToolContextService } from "@app/modules/tools/tool-context.service";
import { ToolPolicyService } from "@app/modules/tools/tool-policy.service";
import { UsageLedgerService } from "@app/modules/data-store/services/usage-ledger.service";

/**
 * The shape `classify` is asked to produce.
 *
 * `Output.object` needs a zod schema, and the same schema is what a `@Complete` route documents, so
 * one declaration serves the model and the caller.
 */
const ClassificationSchema = z.object({
  label: z.string().describe("one of \"billing\", \"technical\", \"other\""),
  confidence: z.number().describe("how sure the model is, 0 to 1")
});

/**
 * One conversation turn, as `@Messages()` accepts it.
 *
 * `content` is either a string or the `useChat` part array, which is why it is documented as a union
 * rather than as one of the two.
 */
const MessageSchema = {
  type: "object",
  required: ["role"],
  properties: {
    role: {type: "string", description: "\"user\", \"assistant\" or \"system\""},
    content: {
      description: "a string, or an array of `{type: \"text\", text}` parts",
      oneOf: [{type: "string"}, {type: "array", items: {type: "object"}}]
    }
  }
};

/**
 * The payload of a `@Messages()` route.
 *
 * Both envelopes are accepted by `extractMessages`: a bare array, or an object carrying `messages`.
 * Documenting only one would tell callers the other is refused, and it is not.
 */
const MessagesBodySchema = {
  oneOf: [
    {type: "array", items: MessageSchema, description: "a bare array of messages"},
    {
      type: "object",
      required: ["messages"],
      properties: {messages: {type: "array", items: MessageSchema}},
      description: "or the same list under a \"messages\" key"
    }
  ]
};

/**
 * The payload of a `@Prompt()` route.
 *
 * `extractPrompt` reads `prompt`, or a bare string, or the text of the last user message — in that
 * order. The reflected type is `string`, which is the least of the three, so the union is declared.
 */
const PromptBodySchema = {
  oneOf: [
    {type: "object", required: ["prompt"], properties: {prompt: {type: "string"}}},
    {type: "string", description: "a bare prompt string"},
    {type: "array", items: MessageSchema, description: "a transcript; the last user message is used"}
  ]
};

@AIController({ path: "/agent" })
export class AgentController {
  @Inject() private readonly context: ToolContextService;
  @Inject() private readonly policy: ToolPolicyService;
  @Inject() private readonly usage: UsageLedgerService;
  @Inject() private readonly registry: AiModelRegistry;
  @Inject() private readonly engine: AiEngine;
  @Inject() private readonly tracker: AiUsageTracker;

  /**
   * The streaming support endpoint, and the one the tools belong to.
   *
   * `tools` is an **allowlist**, and it is not an authorization — `admin.wipeOrders` is simply not
   * listed here, and the policy would refuse it anyway. Both layers matter: the allowlist keeps the
   * model from being offered something it must not have, and the policy keeps a compromised prompt
   * from reaching something the caller may not touch.
   *
   * `maxSteps: 4` is what lets a tool run at all. A tool call ends a step, and the SDK needs another
   * step to act on the result; without it the model asks for a tool and the stream ends.
   *
   * @param messages the conversation, read after every interceptor by resty's `@Body()`
   * @param ctx the request context, carrying the identity and the abort signal
   */
  @Chat({
    model: "fast",
    system: "You are a support agent. Answer from the tools, never from guesswork.",
    tools: ["orders.find", "orders.stats", "orders.refund", "help.topics"],
    maxSteps: 4,
    temperature: 0.2
  })
  @ApiOperation({
    summary: "Stream a support answer",
    description: "Streams UI message chunks. A failed model call is reported **in band** with a 200, " +
      "because the first part is written before the provider is contacted and the status can no longer change."
  })
  @ApiBody({schema: MessagesBodySchema, description: "the conversation"})
  @ApiResponse({status: 200, description: "a UI message stream: `text-delta` parts, then `finish`"})
  @ApiResponse({status: 400, description: "a payload that is neither a message array nor an object carrying one"})
  @ApiResponse({status: 401, description: "no credential, or one the rules refuse"})
  @Guard("may('ai:chat')")
  async support(@Messages() messages: Array<any>, @AiContext() ctx: AiRequestContext): Promise<void> {
    /**
     * Bind the caller before anything can call a tool. `identity()` is lazy on purpose: the guard
     * chain runs inside resty's interceptor chain, so the value is not on the injector when the
     * context is built.
     */
    this.context.bind(ctx.request, ctx.identity());
  }

  /**
   * A buffered classification.
   *
   * `output` asks the provider for structured output. Note what happens when the model cannot honour
   * it: a provider behind an OpenAI compatible shim declares no `structuredOutput` capability, and
   * `pipeAI` reports that at **boot** rather than letting a tool list be silently ignored.
   *
   * @param prompt the text to classify
   */
  @Complete({
    model: "smart",
    output: { schema: ClassificationSchema }
  })
  @ApiOperation({
    summary: "Classify a support request",
    description: "Buffered, so a failed call is a real status — 500 here, with the correlation id — " +
      "rather than an error part inside a stream."
  })
  @ApiBody({schema: PromptBodySchema, description: "the text to classify"})
  @ApiResponse({
    status: 200,
    description: "the classification",
    schema: {
      type: "object",
      required: ["label", "confidence"],
      properties: {
        label: {type: "string", description: "one of \"billing\", \"technical\", \"other\""},
        confidence: {type: "number", description: "how sure the model is, 0 to 1"},
        raw: {type: "string", description: "present only when the answer could not be parsed"}
      }
    }
  })
  @ApiResponse({status: 500, description: "the provider failed; the message is masked and the id is in the log"})
  @Guard("may('ai:chat')")
  async classify(@Prompt() prompt: string, @AiContext() ctx: AiRequestContext): Promise<any> {
    const result = await this.engine.generate({
      prompt,
      system: "Classify the support request. Answer with a JSON object: {\"label\": …, \"confidence\": …}",
      abortSignal: ctx.abortSignal
    });
    return this.parseClassification(result?.text);
  }

  /**
   * What this caller may actually do.
   *
   * Answers the question the authorization raises: not "which tools exist" but "which of them can
   * **you** run". `ada` and `bob` both reach `/agent`, and this is where the difference between them
   * becomes visible without reading a policy file.
   *
   * @param ctx the request context
   */
  @Complete({ model: "fast" })
  @ApiOperation({
    summary: "The tools this caller may run",
    description: "Answers \"which of the tools the route exposes can **you** run\", not \"which tools exist\". " +
      "`ada` and `bob` both reach `/agent`; the difference between their lists is the whole policy."
  })
  @ApiResponse({
    status: 200,
    description: "the caller and their allowed tools",
    schema: {
      type: "object",
      required: ["caller", "tools"],
      properties: {
        caller: {type: "string"},
        tools: {type: "array", items: {type: "string"}}
      }
    }
  })
  async capabilities(@AiContext() ctx: AiRequestContext): Promise<{ caller: string; tools: Array<string> }> {
    const who = ctx.identity() as Identity | undefined;
    return { caller: who?.name ?? "guest", tools: this.policy.allowedFor(who) };
  }

  /**
   * What the models are, and what they can do.
   *
   * `registry.list()` is every declared namespace plus the aliases; `capabilitiesOf` is what a route
   * would be checked against at boot. Together they answer "why did my tool list get ignored" without
   * a log dive.
   */
  @Complete({ model: "fast" })
  @ApiOperation({
    summary: "The declared models and providers",
    description: "Every declared namespace plus the aliases. It reports the alias **names**, not what " +
      "they resolve to, so `FAST_MODEL=…` cannot be confirmed here — read the log for that."
  })
  @ApiResponse({
    status: 200,
    description: "the model ids and provider names",
    schema: {
      type: "object",
      required: ["models", "providers"],
      properties: {
        models: {type: "array", items: {type: "string"}},
        providers: {type: "array", items: {type: "string"}}
      }
    }
  })
  async models(): Promise<{ models: Array<string>; providers: Array<string> }> {
    return { models: this.registry.list(), providers: this.registry.providerNames() };
  }

  /**
   * Spend so far, from the in-process tracker.
   *
   * `AiUsageTracker` is an observability aid — it keeps the last thousand calls and says so itself.
   * The durable figure is {@link ledger}, which reads the Mongo ledger and can attribute it to a
   * caller. Showing both is the point: they answer different questions and disagree after a restart.
   */
  @Complete({ model: "fast" })
  @ApiOperation({
    summary: "Spend so far, in process",
    description: "The `AiUsageTracker`: the last thousand calls, empty after a restart. The durable " +
      "figure is `/agent/ledger`, and the two disagree by design."
  })
  @ApiResponse({
    status: 200,
    description: "the totals",
    schema: {
      type: "object",
      required: ["calls", "inputTokens", "outputTokens", "totalTokens"],
      properties: {
        calls: {type: "number"},
        inputTokens: {type: "number"},
        outputTokens: {type: "number"},
        totalTokens: {type: "number"}
      }
    }
  })
  async spend(): Promise<{ calls: number; inputTokens: number; outputTokens: number; totalTokens: number }> {
    return this.tracker.totals();
  }

  /**
   * What this caller has spent, read back from the Mongo ledger.
   *
   * The durable half of {@link spend}. The two disagree after a restart by design: the tracker is
   * in-process and bounded, the ledger is not. A caller sees their own total only — the endpoint takes
   * no name to ask about, because letting one caller read another's spend would be a leak.
   *
   * @param ctx the request context, carrying the identity
   */
  @Complete({ model: "fast" })
  @ApiOperation({
    summary: "What this caller has spent",
    description: "Read back from the Mongo ledger, so it survives a restart. The route takes **no name " +
      "to ask about** — letting one caller read another's spend would be a leak. Degrades to zero with " +
      "no database rather than failing."
  })
  @ApiResponse({
    status: 200,
    description: "the caller and their token total",
    schema: {
      type: "object",
      required: ["caller", "tokens"],
      properties: {
        caller: {type: "string"},
        tokens: {type: "number"}
      }
    }
  })
  async ledger(@AiContext() ctx: AiRequestContext): Promise<{ caller: string; tokens: number }> {
    const who = ctx.identity() as Identity | undefined;
    const caller = who?.name ?? "guest";
    return { caller, tokens: await this.usage.tokensFor(caller) };
  }

  /**
   * Read a classification out of a model's answer.
   *
   * A model answers with text, and text is not JSON. It may wrap the object in prose, fence it in a code
   * block, or — with a provider that has no structured-output support — ignore the instruction entirely.
   * So the first `{` to the last `}` is extracted rather than assumed, and anything unparseable comes back
   * as an explicit `unparsed` rather than a thrown error or a silently wrong label.
   *
   * @param text what the model returned
   */
  private parseClassification(text: unknown): { label: string; confidence: number; raw?: string } {
    const value = typeof text === "string" ? text : JSON.stringify(text ?? "");
    const start = value.indexOf("{");
    const end = value.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        const parsed = JSON.parse(value.slice(start, end + 1));
        if (typeof parsed?.label === "string") {
          return { label: parsed.label, confidence: Number(parsed.confidence ?? 0) };
        }
      } catch {
        /** fall through to the unparsed branch */
      }
    }
    return { label: "unparsed", confidence: 0, raw: value.slice(0, 200) };
  }
}
