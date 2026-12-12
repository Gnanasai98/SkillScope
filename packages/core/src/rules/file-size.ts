import type { Rule, RuleReport } from "../lint/engine.js";
import { lineRange } from "../types.js";

export interface FileSizeOptions {
  maxLines: number;
  maxTokens: number;
}

/** F-08: flags SKILL.md files that are too long to load reliably. */
export const fileSize: Rule<FileSizeOptions> = {
  id: "file-size",
  description: "SKILL.md stays under a line and token budget.",
  defaultSeverity: "warning",
  defaultOptions: { maxLines: 500, maxTokens: 6000 },
  feature: "F-08",
  run({ doc, options }) {
    const out: RuleReport[] = [];
    const lines = doc.lines.length;
    const r = lineRange(doc, 0);
    if (lines > options.maxLines) {
      out.push({
        message: `File has ${lines} lines (limit ${options.maxLines}). Move detailed sections into reference files under references/ and link them, so the agent loads them only when needed.`,
        range: r,
      });
    }
    if (doc.tokens > options.maxTokens) {
      out.push({
        message: `File is about ${doc.tokens.toLocaleString("en-US")} tokens (limit ${options.maxTokens.toLocaleString("en-US")}). Every token is loaded each time the skill triggers.`,
        range: r,
      });
    }
    return out;
  },
};
