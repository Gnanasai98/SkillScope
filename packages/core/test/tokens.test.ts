import { describe, expect, it } from "vitest";
import { estimateTokens } from "../src/index.js";

describe("estimateTokens", () => {
  it("is zero for empty text", () => expect(estimateTokens("")).toBe(0));
  it("lands near 1.3 tokens per English word", () => {
    const text = "The quick brown fox jumps over the lazy dog. ".repeat(20);
    const words = text.trim().split(/\s+/).length;
    const t = estimateTokens(text);
    expect(t / words).toBeGreaterThan(1.0);
    expect(t / words).toBeLessThan(1.6);
  });
  it("merges repeated symbols like --- and ###", () => {
    expect(estimateTokens("---")).toBe(1);
  });
});
