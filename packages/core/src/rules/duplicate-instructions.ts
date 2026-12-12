import type { Rule, RuleReport } from "../lint/engine.js";
import type { Instruction } from "../parser.js";
import { lineRange, range } from "../types.js";

export interface DuplicateOptions {
  /** Similarity at or above this is a near duplicate (0 to 1). */
  similarity: number;
  /** Instructions with fewer words are ignored. */
  minWords: number;
}

export function normalizeInstruction(text: string): string {
  return text
    .toLowerCase()
    .replace(/[`*_~"'“”‘’]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function bigrams(words: string[]): Set<string> {
  const set = new Set<string>();
  if (words.length === 1) set.add(words[0]!);
  for (let i = 0; i < words.length - 1; i++) set.add(`${words[i]} ${words[i + 1]}`);
  return set;
}

/** Dice coefficient over word bigrams: 1 for identical, 0 for nothing shared. */
export function similarity(a: string, b: string): number {
  const ba = bigrams(a.split(" "));
  const bb = bigrams(b.split(" "));
  if (ba.size === 0 || bb.size === 0) return 0;
  let shared = 0;
  for (const g of ba) if (bb.has(g)) shared++;
  return (2 * shared) / (ba.size + bb.size);
}

/** F-09: finds repeated and near-identical instructions. */
export const duplicateInstructions: Rule<DuplicateOptions> = {
  id: "duplicate-instructions",
  description: "Flags instructions that repeat an earlier one exactly or nearly.",
  defaultSeverity: "warning",
  defaultOptions: { similarity: 0.85, minWords: 4 },
  feature: "F-09",
  run({ doc, options }) {
    const out: RuleReport[] = [];
    const t = options.similarity;
    const rangeOf = (i: Instruction) => lineRange(doc, i.line, i.endLine);
    const items = doc.instructions
      .map((ins) => {
        const norm = normalizeInstruction(ins.text);
        return { ins, norm, words: norm ? norm.split(" ").length : 0 };
      })
      .filter((x) => x.words >= options.minWords);

    // Global bigram frequency, so each set can be ordered rarest-first for prefix filtering.
    const freq = new Map<string, number>();
    const sets = items.map((x) => {
      const set = bigrams(x.norm.split(" "));
      for (const g of set) freq.set(g, (freq.get(g) ?? 0) + 1);
      return set;
    });

    const seen = new Map<string, Instruction>();
    // Prefix index: bigram -> indices of earlier unique instructions that have it in their prefix.
    const index = new Map<string, number[]>();
    items.forEach((x, i) => {
      const first = seen.get(x.norm);
      if (first) {
        out.push({
          message: `Duplicate instruction: same as line ${first.line + 1}.`,
          range: rangeOf(x.ins),
          severity: "warning",
          related: [{ message: "First copy", range: rangeOf(first) }],
          fixes: [{ title: "Remove duplicate instruction", edits: [{ range: range(x.ins.line, 0, x.ins.endLine + 1, 0), newText: "" }], preferred: true }],
        });
        return;
      }
      seen.set(x.norm, x.ins);
      const set = sets[i]!;
      const ordered = [...set].sort((a, b) => freq.get(a)! - freq.get(b)! || (a < b ? -1 : 1));
      // Dice >= t needs an overlap of at least t*|a|/(2-t), so two matching sets share a bigram within this prefix.
      const minOverlap = Math.ceil((t * ordered.length) / (2 - t));
      const prefix = ordered.slice(0, Math.max(1, ordered.length - minOverlap + 1));
      const candidates = new Set<number>();
      for (const g of prefix) for (const j of index.get(g) ?? []) candidates.add(j);
      let best: { j: number; sim: number } | undefined;
      for (const j of [...candidates].sort((a, b) => a - b)) {
        const other = sets[j]!;
        let shared = 0;
        for (const g of set) if (other.has(g)) shared++;
        const sim = (2 * shared) / (set.size + other.size);
        if (sim >= t) {
          best = { j, sim };
          break;
        }
      }
      if (best) {
        const c = items[best.j]!;
        out.push({
          message: `Near-duplicate instruction (${Math.round(best.sim * 100)}% similar to line ${c.ins.line + 1}). Merge them so the agent gets one clear rule.`,
          range: rangeOf(x.ins),
          severity: "info",
          related: [{ message: "Similar instruction", range: rangeOf(c.ins) }],
          fixes: [{ title: "Remove near-duplicate instruction", edits: [{ range: range(x.ins.line, 0, x.ins.endLine + 1, 0), newText: "" }] }],
        });
      }
      for (const g of prefix) {
        const list = index.get(g);
        if (list) list.push(i);
        else index.set(g, [i]);
      }
    });
    return out;
  },
};
