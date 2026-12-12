import type { Rule, RuleReport } from "../lint/engine.js";
import { shift } from "./frontmatter-required.js";

export interface WeakDescriptionOptions {
  minLength: number;
}

export const GOOD_DESCRIPTION_EXAMPLE =
  "Extracts text and tables from PDF files, fills PDF forms and merges documents. Use when the user works with PDF files or mentions PDFs, forms or document extraction.";

const WHEN_CLAUSE =
  /\b(use (this|it)?\s*(skill\s*)?(when|whenever|for|if|to)|use when|when (the )?(user|you|asked|working|someone|a user)|whenever|trigger(s|ed)? (when|on|by)|if the user|for (requests|tasks|questions) (about|that|involving)|invoke (when|for)|load (when|for)|applies when)\b/i;

/** F-11: warns when the description will not tell the agent when to load the skill. */
export const weakDescription: Rule<WeakDescriptionOptions> = {
  id: "weak-description",
  description: "Description says what the skill does and when to use it.",
  defaultSeverity: "warning",
  defaultOptions: { minLength: 40 },
  feature: "F-11",
  run({ doc, options }) {
    const fm = doc.frontmatter;
    const desc = fm?.data?.description;
    if (!fm || typeof desc !== "string" || !desc.trim()) return [];
    const r = shift(fm.valueRanges.description!, fm.startLine + 1);
    const out: RuleReport[] = [];
    const example = `\n\nGood example:\n"${GOOD_DESCRIPTION_EXAMPLE}"`;
    if (desc.trim().length < options.minLength) {
      out.push({
        message: `Description is only ${desc.trim().length} characters. The agent picks skills from this text alone, so say what the skill does and when to use it.${example}`,
        range: r,
      });
    }
    if (!WHEN_CLAUSE.test(desc)) {
      out.push({
        message: `Description has no when-to-use clause (for example "Use when the user asks to ..."). Without it the agent may not load the skill at the right time.${example}`,
        range: r,
      });
    }
    return out;
  },
};
