import type { Rule, RuleReport } from "../lint/engine.js";
import { lineRange } from "../types.js";

export interface SectionSizeOptions {
  maxLines: number;
}

/** F-08: flags sections that should move into a reference file. */
export const sectionSize: Rule<SectionSizeOptions> = {
  id: "section-size",
  description: "Each section stays short; long ones belong in reference files.",
  defaultSeverity: "warning",
  defaultOptions: { maxLines: 150 },
  feature: "F-08",
  run({ doc, options }) {
    const out: RuleReport[] = [];
    for (const s of doc.sections) {
      // Measure the section's own content, excluding subsections, so a parent is not flagged for its children.
      const lines = s.ownEndLine - s.line + 1;
      if (lines > options.maxLines) {
        out.push({
          message: `Section "${s.title}" is ${lines} lines (limit ${options.maxLines}). Move it to references/${slug(s.title)}.md and link it from here.`,
          range: lineRange(doc, s.line),
        });
      }
    }
    return out;
  },
};

export function slug(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "section"
  );
}
