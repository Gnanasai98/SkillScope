import { ChatRequest, ChatResponse, ModelProvider } from "./types.js";

export type MockHandler = (req: ChatRequest, callIndex: number) => Partial<ChatResponse> | string;

/**
 * Deterministic provider for tests. Pass a handler, or a list of replies used in order
 * (the last one repeats).
 */
export class MockProvider implements ModelProvider {
  readonly id = "mock";
  readonly calls: ChatRequest[] = [];
  private readonly handler: MockHandler;

  constructor(handler: MockHandler | Array<Partial<ChatResponse> | string>) {
    if (Array.isArray(handler)) {
      const replies = handler;
      this.handler = (_req, i) => replies[Math.min(i, replies.length - 1)] ?? "";
    } else {
      this.handler = handler;
    }
  }

  async chat(req: ChatRequest): Promise<ChatResponse> {
    if (req.signal?.aborted) throw new Error("Run cancelled.");
    const index = this.calls.length;
    this.calls.push(req);
    const r = this.handler(req, index);
    const reply = typeof r === "string" ? { text: r } : r;
    const toolCalls = reply.toolCalls ?? [];
    return {
      text: reply.text ?? "",
      toolCalls,
      stopReason: reply.stopReason ?? (toolCalls.length ? "tool_use" : "end"),
      usage: reply.usage ?? { inputTokens: Math.ceil(JSON.stringify(req.messages).length / 4), outputTokens: Math.ceil((reply.text ?? "").length / 4) },
    };
  }

  async countTokens(text: string): Promise<number> {
    return Math.ceil(text.length / 4);
  }
}
