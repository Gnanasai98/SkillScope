import type { Rule, RuleReport } from "../lint/engine.js";
import { shift } from "./frontmatter-required.js";

export interface NameOptions {
  maxLength: number;
  reservedWords: string[];
}

/** F-02: name format follows the Agent Skills spec (lowercase, digits, hyphens; 64 chars max). */
export const frontmatterName: Rule<NameOptions> = {
  id: "frontmatter-name",
  description: "Skill name uses only lowercase letters, numbers and hyphens, and fits the length limit.",
  defaultSeverity: "error",
  defaultOptions: { maxLength: 64, reservedWords: ["anthropic", "claude"] },
  feature: "F-02",
  run({ doc, options }) {
    const fm = doc.frontmatter;
    const name = fm?.data?.name;
    if (!fm || typeof name !== "string" || !name.trim()) return [];
    const r = shift(fm.valueRanges.name!, fm.startLine + 1);
    const out: RuleReport[] = [];
    if (name.length > options.maxLength) {
      out.push({ message: `Name is ${name.length} characters; the limit is ${options.maxLength}.`, range: r });
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) {
      const suggestion = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      out.push({
        message: "Name may only use lowercase letters, numbers and single hyphens, and cannot start or end with a hyphen.",
        range: r,
        fixes: suggestion ? [{ title: `Rename to "${suggestion}"`, edits: [{ range: r, newText: suggestion }], preferred: true }] : undefined,
      });
    }
    for (const word of options.reservedWords) {
      if (name.toLowerCase().includes(word)) {
        out.push({ message: `Name cannot contain the reserved word "${word}".`, range: r });
      }
    }
    if (/<[^>]+>/.test(name)) out.push({ message: "Name cannot contain XML tags.", range: r });
    return out;
  },
};
