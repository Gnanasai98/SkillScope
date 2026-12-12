import Anthropic from "@anthropic-ai/sdk";
import { ChatRequest, ChatResponse, ModelProvider, ProviderError, StopReason } from "./types.js";

export interface AnthropicProviderOptions {
  apiKey: string;
  baseURL?: string;
}

export class AnthropicProvider implements ModelProvider {
  readonly id = "anthropic";
  private readonly client: Anthropic;

  constructor(opts: AnthropicProviderOptions) {
    this.client = new Anthropic({ apiKey: opts.apiKey, baseURL: opts.baseURL });
  }

  async chat(req: ChatRequest): Promise<ChatResponse> {
    const messages = toAnthropicMessages(req);
    const tools: Anthropic.Tool[] | undefined = req.tools?.map((t) => ({
      name: t.name,
      description: t.description,
      input_schema: t.inputSchema as Anthropic.Tool.InputSchema,
    }));
    let response: Anthropic.Message;
    try {
      response = await this.client.messages.create(
        {
          model: req.model,
          max_tokens: req.maxTokens ?? 16000,
          system: req.system,
          messages,
          ...(tools && tools.length ? { tools } : {}),
        },
        { signal: req.signal },
      );
    } catch (err) {
      throw wrapError(err);
    }
    const text = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n");
    const toolCalls = response.content
      .filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use")
      .map((b) => ({ id: b.id, name: b.name, input: (b.input ?? {}) as Record<string, unknown> }));
    return {
      text,
      toolCalls,
      stopReason: mapStop(response.stop_reason),
      usage: { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens },
      providerData: response.content,
    };
  }

  async countTokens(text: string, model: string): Promise<number> {
    try {
      const res = await this.client.messages.countTokens({ model, messages: [{ role: "user", content: text }] });
      return res.input_tokens;
    } catch (err) {
      throw wrapError(err);
    }
  }
}

function toAnthropicMessages(req: ChatRequest): Anthropic.MessageParam[] {
  const out: Anthropic.MessageParam[] = [];
  for (const m of req.messages) {
    if (m.role === "user") {
      out.push({ role: "user", content: m.content });
    } else if (m.role === "assistant") {
      if (Array.isArray(m.providerData)) {
        out.push({ role: "assistant", content: m.providerData as Anthropic.ContentBlockParam[] });
      } else {
        const content: Anthropic.ContentBlockParam[] = [];
        if (m.content) content.push({ type: "text", text: m.content });
        for (const c of m.toolCalls ?? []) content.push({ type: "tool_use", id: c.id, name: c.name, input: c.input });
        out.push({ role: "assistant", content });
      }
    } else {
      const block: Anthropic.ToolResultBlockParam = { type: "tool_result", tool_use_id: m.toolCallId, content: m.content, is_error: m.isError };
      const last = out[out.length - 1];
      // All tool results for one assistant turn go in a single user message.
      if (last && last.role === "user" && Array.isArray(last.content) && last.content.every((b) => b.type === "tool_result")) {
        last.content.push(block);
      } else {
        out.push({ role: "user", content: [block] });
      }
    }
  }
  return out;
}

function mapStop(reason: Anthropic.StopReason | null): StopReason {
  switch (reason) {
    case "end_turn":
    case "stop_sequence":
      return "end";
    case "tool_use":
      return "tool_use";
    case "max_tokens":
      return "max_tokens";
    case "refusal":
      return "refusal";
    default:
      return "other";
  }
}

function wrapError(err: unknown): ProviderError {
  if (err instanceof Anthropic.AuthenticationError) return new ProviderError("Anthropic rejected the API key. Run 'SkillScope: Set API Key' to update it.", "anthropic", 401);
  if (err instanceof Anthropic.RateLimitError) return new ProviderError("Anthropic rate limit reached. Wait a moment and run again.", "anthropic", 429);
  if (err instanceof Anthropic.NotFoundError) return new ProviderError(`Anthropic: ${err.message}. Check the model name.`, "anthropic", 404);
  if (err instanceof Anthropic.APIUserAbortError) return new ProviderError("Run cancelled.", "anthropic");
  if (err instanceof Anthropic.APIError) return new ProviderError(`Anthropic API error: ${err.message}`, "anthropic", err.status as number | undefined);
  if (err instanceof Anthropic.APIConnectionError) return new ProviderError("Could not reach the Anthropic API. Check your network.", "anthropic");
  return new ProviderError(`Anthropic: ${(err as Error).message}`, "anthropic");
}
