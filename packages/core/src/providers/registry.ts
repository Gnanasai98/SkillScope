import { AnthropicProvider } from "./anthropic.js";
import { OpenAIProvider } from "./openai.js";
import { ModelProvider, ProviderError } from "./types.js";

export type ProviderId = "anthropic" | "openai" | "ollama" | "mock";

export const PROVIDER_IDS: ProviderId[] = ["anthropic", "openai", "ollama"];

export interface ResolvedModel {
  provider: ProviderId;
  model: string;
}

/**
 * Works out the provider from a model name. An explicit prefix wins
 * ("openai:gpt-5", "ollama:llama3.2"); otherwise claude-* is Anthropic and
 * gpt-*, o1/o3/o4-* are OpenAI.
 */
export function resolveModel(spec: string): ResolvedModel {
  const m = /^(anthropic|openai|ollama|mock):(.+)$/.exec(spec.trim());
  if (m) return { provider: m[1] as ProviderId, model: m[2]! };
  const s = spec.trim();
  if (s === "mock") return { provider: "mock", model: "mock" };
  if (/^claude-/i.test(s)) return { provider: "anthropic", model: s };
  if (/^(gpt-|o\d|chatgpt-)/i.test(s)) return { provider: "openai", model: s };
  throw new ProviderError(`Cannot tell which provider serves "${spec}". Prefix it, for example "anthropic:${s}" or "ollama:${s}".`, "unknown");
}

export interface ProviderFactoryOptions {
  /** Returns the API key for a provider, or undefined when none is set. Keys come from SecretStorage or the environment, never settings. */
  getKey: (provider: ProviderId) => Promise<string | undefined>;
  ollamaBaseUrl?: string;
  /** Used for model "mock" (tests and demos). */
  mock?: ModelProvider;
}

export class ProviderRegistry {
  private readonly cache = new Map<string, ModelProvider>();
  constructor(private readonly opts: ProviderFactoryOptions) {}

  async forModel(spec: string): Promise<{ provider: ModelProvider; model: string }> {
    const { provider, model } = resolveModel(spec);
    return { provider: await this.get(provider), model };
  }

  async get(id: ProviderId): Promise<ModelProvider> {
    const cached = this.cache.get(id);
    if (cached) return cached;
    let p: ModelProvider;
    switch (id) {
      case "mock":
        if (!this.opts.mock) throw new ProviderError("No mock provider configured.", "mock");
        p = this.opts.mock;
        break;
      case "ollama":
        p = new OpenAIProvider({ id: "ollama", apiKey: "ollama", baseURL: this.opts.ollamaBaseUrl ?? "http://localhost:11434/v1" });
        break;
      case "anthropic":
      case "openai": {
        const key = await this.opts.getKey(id);
        if (!key) {
          const name = id === "anthropic" ? "Anthropic" : "OpenAI";
          throw new ProviderError(`No ${name} API key set. Run 'SkillScope: Set API Key' in VS Code, or set ${id === "anthropic" ? "ANTHROPIC_API_KEY" : "OPENAI_API_KEY"} for the CLI.`, id);
        }
        p = id === "anthropic" ? new AnthropicProvider({ apiKey: key }) : new OpenAIProvider({ apiKey: key });
        break;
      }
    }
    this.cache.set(id, p);
    return p;
  }

  /** Drop cached clients, for example after a key changes. */
  clear(): void {
    this.cache.clear();
  }
}
