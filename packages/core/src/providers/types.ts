/** Provider-neutral chat types. Every model call in SkillScope goes through ModelProvider. */

export interface ToolSpec {
  name: string;
  description: string;
  /** JSON Schema for the tool input. */
  inputSchema: Record<string, unknown>;
}

export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export type ChatMessage =
  | { role: "user"; content: string }
  | {
      role: "assistant";
      content: string;
      toolCalls?: ToolCall[];
      /** The provider's own message content, replayed unchanged on the next turn (keeps thinking blocks valid). */
      providerData?: unknown;
    }
  | { role: "tool"; toolCallId: string; name: string; content: string; isError?: boolean };

export interface ChatRequest {
  model: string;
  system?: string;
  messages: ChatMessage[];
  tools?: ToolSpec[];
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export type StopReason = "end" | "tool_use" | "max_tokens" | "refusal" | "other";

export interface ChatResponse {
  text: string;
  toolCalls: ToolCall[];
  stopReason: StopReason;
  usage: Usage;
  providerData?: unknown;
}

export interface ModelProvider {
  /** "anthropic", "openai", "ollama", "mock" ... */
  readonly id: string;
  chat(request: ChatRequest): Promise<ChatResponse>;
  /** Exact token count, when the provider offers one. */
  countTokens?(text: string, model: string): Promise<number>;
}

/** Errors from a provider, with a message that is safe to show (never contains the key). */
export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly provider: string,
    public readonly status?: number,
  ) {
    super(message);
  }
}

export function addUsage(a: Usage, b: Usage): Usage {
  return { inputTokens: a.inputTokens + b.inputTokens, outputTokens: a.outputTokens + b.outputTokens };
}
