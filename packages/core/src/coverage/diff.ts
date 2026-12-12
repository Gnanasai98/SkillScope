import type { TestRunResult } from "../testing/runner.js";
import type { Verdict } from "./coverage.js";

export interface VerdictChange {
  instructionId: number;
  line: number;
  text: string;
  before: Verdict | "missing";
  after: Verdict | "missing";
}

export interface RunDiff {
  before: { id: string; status: string; coverage: number | null };
  after: { id: string; status: string; coverage: number | null };
  changed: VerdictChange[];
  assertionChanges: Array<{ label: string; before: boolean | null; after: boolean | null }>;
}

/**
 * F-28: compares two runs. Instructions are matched by text, so a run made
 * before an edit still lines up with one made after lines moved.
 */
export function diffRuns(a: TestRunResult, b: TestRunResult): RunDiff {
  const key = (t: string) => t.toLowerCase().replace(/\s+/g, " ").trim();
  const before = new Map((a.coverage?.verdicts ?? []).map((v) => [key(v.text), v]));
  const after = new Map((b.coverage?.verdicts ?? []).map((v) => [key(v.text), v]));
  const changed: VerdictChange[] = [];
  for (const [k, v] of after) {
    const old = before.get(k);
    if (!old || old.verdict !== v.verdict) changed.push({ instructionId: v.instructionId, line: v.line, text: v.text, before: old?.verdict ?? "missing", after: v.verdict });
  }
  for (const [k, v] of before) {
    if (!after.has(k)) changed.push({ instructionId: v.instructionId, line: v.line, text: v.text, before: v.verdict, after: "missing" });
  }
  const labels = new Set([...a.assertions.map((x) => x.label), ...b.assertions.map((x) => x.label)]);
  const assertionChanges = [...labels]
    .map((label) => ({ label, before: a.assertions.find((x) => x.label === label)?.pass ?? null, after: b.assertions.find((x) => x.label === label)?.pass ?? null }))
    .filter((x) => x.before !== x.after);
  return {
    before: { id: a.id, status: a.status, coverage: a.coverage?.percent ?? null },
    after: { id: b.id, status: b.status, coverage: b.coverage?.percent ?? null },
    changed,
    assertionChanges,
  };
}
