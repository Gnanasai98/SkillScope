import type { SkillDocument } from "../parser.js";
import type { ModelProvider, Usage } from "../providers/types.js";
import { extractJson } from "../testing/judge.js";

export const CONTRADICTION_PROMPT_VERSION = "contradictions-v1";

export interface Contradiction {
  a: { id: number; line: number; text: string };
  b: { id: number; line: number; text: string };
  reason: string;
}

const SYSTEM = `You review the instructions of an AI agent skill and find pairs that conflict: following one makes it impossible or unclear to follow the other.
Ignore pairs that only differ in scope (a general rule and a stated exception are not a conflict).
Reply with only a JSON array, no other text:
[{"a": 3, "b": 17, "reason": "one sentence on why they conflict"}]
Reply [] when there are no conflicts.`;

/** F-12: asks a model for conflicting instruction pairs. */
export async function findContradictions(doc: SkillDocument, model: { provider: ModelProvider; model: string }, signal?: AbortSignal): Promise<{ pairs: Contradiction[]; usage: Usage }> {
  const list = doc.instructions.map((i) => `${i.id}. ${i.text}`).join("\n");
  const res = await model.provider.chat({
    model: model.model,
    system: SYSTEM,
    messages: [{ role: "user", content: `<instructions>\n${list}\n</instructions>` }],
    maxTokens: 8000,
    signal,
  });
  const parsed = extractJson(res.text);
  const byId = new Map(doc.instructions.map((i) => [i.id, i]));
  const pairs: Contradiction[] = [];
  if (Array.isArray(parsed)) {
    for (const p of parsed) {
      const a = byId.get(Number((p as { a?: unknown }).a));
      const b = byId.get(Number((p as { b?: unknown }).b));
      if (!a || !b || a.id === b.id) continue;
      pairs.push({ a: { id: a.id, line: a.line, text: a.text }, b: { id: b.id, line: b.line, text: b.text }, reason: String((p as { reason?: unknown }).reason ?? "") });
    }
  }
  return { pairs, usage: res.usage };
}
