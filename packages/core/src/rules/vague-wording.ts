import type { QuickFix, Rule, RuleReport } from "../lint/engine.js";
import { isInCode } from "../parser.js";
import { range } from "../types.js";

export interface VagueOptions {
  /** Words and phrases to flag. Replaces the default list. */
  words: string[];
  /** Extra words added to the list. */
  extraWords: string[];
}

export const DEFAULT_VAGUE_WORDS = [
  "maybe",
  "perhaps",
  "try to",
  "try and",
  "if possible",
  "where possible",
  "when possible",
  "as needed",
  "as appropriate",
  "if appropriate",
  "if needed",
  "if necessary",
  "where appropriate",
  "should probably",
  "probably",
  "ideally",
  "might want to",
  "consider",
  "feel free to",
  "generally",
  "usually",
  "somewhat",
  "etc",
  "and so on",
  "as much as possible",
  "reasonable",
];

/** Suggested rewrites. An empty string means "delete the phrase". */
const REWRITES: Record<string, string> = {
  "try to": "",
  "try and": "",
  "if possible": "",
  "where possible": "",
  "when possible": "",
  "should probably": "must",
  probably: "",
  maybe: "",
  perhaps: "",
  "might want to": "must",
  "feel free to": "you may",
  ideally: "",
  "as much as possible": "",
};

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** F-10: flags weak wording in instructions. Text in code blocks and inline code is ignored. */
export const vagueWording: Rule<VagueOptions> = {
  id: "vague-wording",
  description: "Flags hedging words (maybe, try to, if possible) that make instructions optional.",
  defaultSeverity: "warning",
  defaultOptions: { words: DEFAULT_VAGUE_WORDS, extraWords: [] },
  feature: "F-10",
  run({ doc, options }) {
    const words = [...new Set([...options.words, ...options.extraWords])].sort((a, b) => b.length - a.length);
    if (words.length === 0) return [];
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(${words.map(escape).join("|")})(?![\\p{L}\\p{N}])`, "giu");
    const out: RuleReport[] = [];
    const fmEnd = doc.frontmatter ? doc.frontmatter.endLine : -1;
    for (const ins of doc.instructions) {
      for (let line = ins.line; line <= ins.endLine; line++) {
        if (line <= fmEnd || isInCode(doc, line)) continue;
        const text = doc.lines[line] ?? "";
        const masked = text.replace(/`[^`]*`/g, (m) => " ".repeat(m.length));
        for (const m of masked.matchAll(pattern)) {
          const phrase = m[0];
          const col = m.index ?? 0;
          const r = range(line, col, line, col + phrase.length);
          const key = phrase.toLowerCase();
          const fixes: QuickFix[] = [];
          if (key in REWRITES) {
            const replacement = REWRITES[key]!;
            // When deleting, also remove one adjacent space so the sentence reads cleanly.
            let end = col + phrase.length;
            let start = col;
            if (replacement === "") {
              if (text[end] === " ") end++;
              else if (text[start - 1] === " ") start--;
            }
            fixes.push({
              title: replacement ? `Replace "${phrase}" with "${replacement}"` : `Remove "${phrase}"`,
              edits: [{ range: range(line, start, line, end), newText: replacement }],
              preferred: true,
            });
          }
          out.push({
            message: `Vague wording "${phrase}" lets the agent treat this instruction as optional. State exactly what to do and when.`,
            range: r,
            fixes,
          });
        }
      }
    }
    return out;
  },
};
