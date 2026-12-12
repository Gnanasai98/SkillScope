/**
 * USD per million tokens. Snapshot of published list prices (November 2026);
 * unknown models return undefined and the UI shows tokens only.
 */
const PRICES: Record<string, { input: number; output: number }> = {
  "claude-fable-5-2": { input: 8, output: 40 },
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-opus-5": { input: 5, output: 25 },
  "claude-opus-4-8": { input: 5, output: 25 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-sonnet-5": { input: 2, output: 10 },
  "claude-sonnet-4-6": { input: 3, output: 15 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-haiku-4-5": { input: 1, output: 5 },
};

export function priceFor(model: string): { input: number; output: number } | undefined {
  const bare = model.replace(/^[a-z]+:/, "");
  if (bare.startsWith("ollama") || model.startsWith("ollama:")) return { input: 0, output: 0 };
  return PRICES[bare];
}

export function costUsd(model: string, inputTokens: number, outputTokens: number): number | undefined {
  const p = priceFor(model);
  if (!p) return undefined;
  return (inputTokens * p.input + outputTokens * p.output) / 1_000_000;
}
