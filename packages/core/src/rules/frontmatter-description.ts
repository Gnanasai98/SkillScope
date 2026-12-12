import type { Rule, RuleReport } from "../lint/engine.js";
import { shift } from "./frontmatter-required.js";

export interface DescriptionOptions {
  maxLength: number;
}

/** F-02: description length and content limits. */
export const frontmatterDescription: Rule<DescriptionOptions> = {
  id: "frontmatter-description",
  description: "Description fits the length limit and has no XML tags.",
  defaultSeverity: "warning",
  defaultOptions: { maxLength: 1024 },
  feature: "F-02",
  run({ doc, options }) {
    const fm = doc.frontmatter;
    const desc = fm?.data?.description;
    if (!fm || typeof desc !== "string" || !desc.trim()) return [];
    const r = shift(fm.valueRanges.description!, fm.startLine + 1);
    const out: RuleReport[] = [];
    if (desc.length > options.maxLength) {
      out.push({ message: `Description is ${desc.length} characters; the limit is ${options.maxLength}. Agents may truncate or reject it.`, range: r });
    }
    if (/<[^>]+>/.test(desc)) out.push({ message: "Description cannot contain XML tags.", range: r, severity: "error" });
    return out;
  },
};
