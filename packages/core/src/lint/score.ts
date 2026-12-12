import type { SkillDocument } from "../parser.js";
import type { LintIssue } from "./engine.js";

export interface ScorePart {
  name: "length" | "duplicates" | "clarity" | "modularity" | "frontmatter";
  score: number;
  max: number;
  notes: string[];
}

export interface StructureScore {
  score: number;
  parts: ScorePart[];
}

/** F-16: a 0 to 100 score from size, duplicates, vagueness and modularity. */
export function structureScore(doc: SkillDocument, issues: LintIssue[]): StructureScore {
  const count = (id: string, sev?: string) => issues.filter((i) => i.ruleId === id && (!sev || i.severity === sev)).length;
  const parts: ScorePart[] = [];

  // Length: 25 points. Full marks up to 300 lines, zero at 1,500.
  const lines = doc.lines.length;
  const lengthScore = clamp(25 * (1 - (lines - 300) / 1200), 0, 25);
  parts.push({ name: "length", score: lengthScore, max: 25, notes: [`${lines} lines, about ${doc.tokens} tokens`] });

  // Duplicates: 20 points, minus 4 per exact and 1.5 per near duplicate.
  const exact = count("duplicate-instructions", "warning");
  const near = count("duplicate-instructions", "info");
  parts.push({
    name: "duplicates",
    score: clamp(20 - exact * 4 - near * 1.5, 0, 20),
    max: 20,
    notes: [`${exact} exact and ${near} near duplicates`],
  });

  // Clarity: 25 points, scaled by vague words per 100 instructions.
  const vague = count("vague-wording");
  const perHundred = doc.instructions.length ? (vague / doc.instructions.length) * 100 : 0;
  parts.push({ name: "clarity", score: clamp(25 - perHundred * 1.25, 0, 25), max: 25, notes: [`${vague} vague phrases in ${doc.instructions.length} instructions`] });

  // Modularity: 20 points. Long sections cost points; references to other files earn them back on big skills.
  const longSections = count("section-size");
  const refs = doc.links.filter((l) => !/^[a-z]+:/i.test(l.target) && !l.target.startsWith("#")).length;
  let modularity = 20 - longSections * 5;
  const notes = [`${longSections} oversized sections`, `${refs} links to reference files`];
  if (lines > 300 && refs === 0) {
    modularity -= 6;
    notes.push("Large skill with no reference files");
  }
  parts.push({ name: "modularity", score: clamp(modularity, 0, 20), max: 20, notes });

  // Frontmatter: 10 points.
  const fmProblems = count("frontmatter-required") * 5 + count("frontmatter-name") * 3 + count("weak-description") * 3 + count("frontmatter-description") * 2;
  parts.push({ name: "frontmatter", score: clamp(10 - fmProblems, 0, 10), max: 10, notes: [fmProblems ? "Frontmatter or description issues found" : "Frontmatter looks good"] });

  for (const p of parts) p.score = Math.round(p.score);
  return { score: parts.reduce((a, p) => a + p.score, 0), parts };
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}
