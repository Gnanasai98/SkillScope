import OpenAI from "openai";
import { ChatRequest, ChatResponse, ModelProvider, ProviderError, StopReason } from "./types.js";

export interface OpenAIProviderOptions {
  apiKey: string;
  baseURL?: string;
  /** Provider id shown in errors; "ollama" when pointed at a local server. */
  id?: string;
}

/** OpenAI Chat Completions. Also serves Ollama and other OpenAI-compatible local servers. */
export class OpenAIProvider implements ModelProvider {
  readonly id: string;
  private readonly client: OpenAI;

  constructor(opts: OpenAIProviderOptions) {
    this.id = opts.id ?? "openai";
    this.client = new OpenAI({ apiKey: opts.apiKey, baseURL: opts.baseURL });
  }

  async chat(req: ChatRequest): Promise<ChatResponse> {
    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [];
    if (req.system) messages.push({ role: "system", content: req.system });
    for (const m of req.messages) {
      if (m.role === "user") messages.push({ role: "user", content: m.content });
      else if (m.role === "assistant") {
        messages.push({
          role: "assistant",
          content: m.content || null,
          ...(m.toolCalls?.length
            ? { tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: "function" as const, function: { name: c.name, arguments: JSON.stringify(c.input) } })) }
            : {}),
        });
      } else messages.push({ role: "tool", tool_call_id: m.toolCallId, content: m.content });
    }
    const tools: OpenAI.Chat.ChatCompletionTool[] | undefined = req.tools?.map((t) => ({
      type: "function",
      function: { name: t.name, description: t.description, parameters: t.inputSchema },
    }));
    let res: OpenAI.Chat.ChatCompletion;
    try {
      res = await this.client.chat.completions.create(
        {
          model: req.model,
          messages,
          ...(tools && tools.length ? { tools } : {}),
          ...(this.id === "openai" ? { max_completion_tokens: req.maxTokens ?? 16000 } : { max_tokens: req.maxTokens ?? 16000 }),
        },
        { signal: req.signal },
      );
    } catch (err) {
      throw this.wrap(err);
    }
    const choice = res.choices[0];
    const msg = choice?.message;
    const toolCalls = (msg?.tool_calls ?? [])
      .filter((c): c is OpenAI.Chat.ChatCompletionMessageFunctionToolCall => c.type === "function")
      .map((c) => ({ id: c.id, name: c.function.name, input: safeJson(c.function.arguments) }));
    return {
      text: msg?.content ?? "",
      toolCalls,
      stopReason: mapStop(choice?.finish_reason),
      usage: { inputTokens: res.usage?.prompt_tokens ?? 0, outputTokens: res.usage?.completion_tokens ?? 0 },
    };
  }

  private wrap(err: unknown): ProviderError {
    const name = this.id === "ollama" ? "Ollama" : "OpenAI";
    if (err instanceof OpenAI.AuthenticationError) return new ProviderError(`${name} rejected the API key. Run 'SkillScope: Set API Key' to update it.`, this.id, 401);
    if (err instanceof OpenAI.RateLimitError) return new ProviderError(`${name} rate limit reached. Wait a moment and run again.`, this.id, 429);
    if (err instanceof OpenAI.APIUserAbortError) return new ProviderError("Run cancelled.", this.id);
    if (err instanceof OpenAI.APIConnectionError)
      return new ProviderError(this.id === "ollama" ? "Could not reach Ollama. Is it running (ollama serve)?" : `Could not reach the ${name} API.`, this.id);
    if (err instanceof OpenAI.APIError) return new ProviderError(`${name} API error: ${err.message}`, this.id, err.status as number | undefined);
    return new ProviderError(`${name}: ${(err as Error).message}`, this.id);
  }
}

function safeJson(s: string): Record<string, unknown> {
  try {
    const v = JSON.parse(s);
    return v && typeof v === "object" ? (v as Record<string, unknown>) : { value: v };
  } catch {
    return { _raw: s };
  }
}

function mapStop(reason: string | null | undefined): StopReason {
  switch (reason) {
    case "stop":
      return "end";
    case "tool_calls":
    case "function_call":
      return "tool_use";
    case "length":
      return "max_tokens";
    case "content_filter":
      return "refusal";
    default:
      return "other";
  }
}
