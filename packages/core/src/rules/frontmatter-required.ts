import type { Rule, RuleReport } from "../lint/engine.js";
import { lineRange, range } from "../types.js";

/** F-02: a skill must have frontmatter with name and description. */
export const frontmatterRequired: Rule<Record<string, never>> = {
  id: "frontmatter-required",
  description: "SKILL.md must start with YAML frontmatter that has a name and a description.",
  defaultSeverity: "error",
  defaultOptions: {},
  feature: "F-02",
  run({ doc }) {
    const fm = doc.frontmatter;
    if (!fm) {
      return [
        {
          message: "Missing frontmatter. Start the file with ---, then name: and description:, then ---.",
          range: lineRange(doc, 0),
          fixes: [
            {
              title: "Add frontmatter",
              edits: [{ range: range(0, 0, 0, 0), newText: "---\nname: my-skill\ndescription: What this skill does. Use when ...\n---\n\n" }],
            },
          ],
        },
      ];
    }
    if (fm.error) {
      return [{ message: `Invalid frontmatter: ${fm.error.message}`, range: lineRange(doc, Math.min(fm.startLine + fm.error.line, doc.lines.length - 1)) }];
    }
    const out: RuleReport[] = [];
    const data = fm.data ?? {};
    for (const key of ["name", "description"]) {
      const value = data[key];
      if (value === undefined || value === null || (typeof value === "string" && value.trim() === "")) {
        const r = fm.keyRanges[key];
        out.push({
          message: `Frontmatter is missing "${key}".`,
          range: r ? shift(r, fm.startLine + 1) : lineRange(doc, fm.startLine),
        });
      } else if (typeof value !== "string") {
        out.push({ message: `"${key}" must be a string.`, range: shift(fm.valueRanges[key]!, fm.startLine + 1) });
      }
    }
    return out;
  },
};

/** Moves a frontmatter-relative range (1-based YAML lines) into document lines. */
export function shift(r: { start: { line: number; column: number }; end: { line: number; column: number } }, offset: number) {
  return range(r.start.line - 1 + offset, r.start.column, r.end.line - 1 + offset, r.end.column);
}
