import type { ModelProvider, Usage } from "../providers/types.js";

/** Bump when the judge prompt changes, so stored runs record which prompt graded them. */
export const JUDGE_PROMPT_VERSION = "judge-v1";

export const JUDGE_SYSTEM_PROMPT = `You grade the output of an AI assistant against one expectation written in plain English.
Read the transcript and decide whether the expectation is met.
Reply with only a JSON object, no other text:
{"verdict": "pass" or "fail", "reason": "one short sentence explaining why"}`;

export interface JudgeResult {
  pass: boolean;
  reason: string;
  /** Set when the judge reply could not be read; the assertion then fails. */
  malformed?: boolean;
  usage: Usage;
}

/** F-21: asks the judge model whether the output meets the expectation. */
export async function judgeExpectation(
  judge: ModelProvider,
  model: string,
  transcriptText: string,
  expectation: string,
  signal?: AbortSignal,
): Promise<JudgeResult> {
  const res = await judge.chat({
    model,
    system: JUDGE_SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: `<transcript>\n${transcriptText}\n</transcript>\n\n<expectation>\n${expectation}\n</expectation>\n\nDoes the transcript meet the expectation? Reply with the JSON object only.`,
      },
    ],
    maxTokens: 4000,
    signal,
  });
  const parsed = extractJson(res.text);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { pass: false, malformed: true, reason: `Judge reply was not valid JSON: ${truncate(res.text, 120)}`, usage: res.usage };
  }
  const obj = parsed as Record<string, unknown>;
  const verdict = String(obj.verdict ?? "").toLowerCase();
  if (verdict !== "pass" && verdict !== "fail") {
    return { pass: false, malformed: true, reason: `Judge reply had no pass/fail verdict: ${truncate(res.text, 120)}`, usage: res.usage };
  }
  return { pass: verdict === "pass", reason: String(obj.reason ?? "").trim() || "(no reason given)", usage: res.usage };
}

/** Finds the first JSON value in a model reply: a ```json fence, the whole text, or the first {...} / [...] span. */
export function extractJson(text: string): unknown {
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const candidates = [fence?.[1], text];
  for (const c of candidates) {
    if (!c) continue;
    try {
      return JSON.parse(c.trim());
    } catch {
      /* try next */
    }
  }
  // Try whichever bracket opens first, so an array of objects is not read as its first object.
  const pairs = ([["{", "}"], ["[", "]"]] as const)
    .map(([open, close]) => ({ open, close, at: text.indexOf(open) }))
    .filter((p) => p.at >= 0)
    .sort((a, b) => a.at - b.at);
  for (const { close, at } of pairs) {
    const end = text.lastIndexOf(close);
    if (end > at) {
      try {
        return JSON.parse(text.slice(at, end + 1));
      } catch {
        /* keep looking */
      }
    }
  }
  return undefined;
}

export function truncate(s: string, n: number): string {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > n ? `${one.slice(0, n - 1)}…` : one;
}
