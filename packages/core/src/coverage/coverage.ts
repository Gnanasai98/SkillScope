import type { Instruction, SkillDocument } from "../parser.js";
import type { ModelProvider, Usage } from "../providers/types.js";
import { addUsage } from "../providers/types.js";
import { extractJson } from "../testing/judge.js";
import { matchGlob } from "../testing/glob.js";

/** Bump when the coverage prompt changes. */
export const COVERAGE_PROMPT_VERSION = "coverage-v1";

export type Verdict = "followed" | "skipped" | "not_applicable" | "unclear";

export interface InstructionVerdict {
  instructionId: number;
  line: number;
  endLine: number;
  text: string;
  verdict: Verdict;
  reason: string;
  source: "judge" | "deterministic";
  /** Index of the transcript entry that best supports the verdict, if the judge gave one. */
  evidence?: number;
}

export interface CoverageReport {
  verdicts: InstructionVerdict[];
  /** followed / (followed + skipped), 0 to 100; null when nothing applied. */
  percent: number | null;
  counts: Record<Verdict, number>;
  promptVersion: string;
  usage: Usage;
}

export interface CoverageEvidence {
  filesCreated: string[];
  toolsCalled: string[];
}

export const COVERAGE_SYSTEM_PROMPT = `You audit whether an AI assistant followed the instructions of a skill during one run.
You get the numbered instructions and the transcript of the run (numbered entries).
For every instruction decide:
- "followed": the transcript shows the assistant did what the instruction says.
- "skipped": the instruction applied to this run but the assistant did not follow it.
- "not_applicable": the instruction did not apply to this task.
Judge only from the transcript. Give a one-line reason that points at what you saw.
Reply with only a JSON array, one object per instruction, no other text:
[{"id": 1, "verdict": "followed", "reason": "...", "evidence": 3}]
"evidence" is the number of the transcript entry that supports the verdict, or null.`;

const CHUNK = 60;

/**
 * F-25: asks the judge for a verdict per instruction, then lets deterministic
 * evidence (files created, tools called) override it where it applies.
 */
export async function computeCoverage(
  doc: SkillDocument,
  transcriptText: string,
  evidence: CoverageEvidence,
  judge: { provider: ModelProvider; model: string },
  signal?: AbortSignal,
): Promise<CoverageReport> {
  const instructions = doc.instructions;
  let usage: Usage = { inputTokens: 0, outputTokens: 0 };
  const verdicts: InstructionVerdict[] = [];
  for (let i = 0; i < instructions.length; i += CHUNK) {
    const chunk = instructions.slice(i, i + CHUNK);
    const list = chunk.map((ins) => `${ins.id}. [${ins.section || "top"}] ${ins.text}`).join("\n");
    const res = await judge.provider.chat({
      model: judge.model,
      system: COVERAGE_SYSTEM_PROMPT,
      messages: [{ role: "user", content: `<instructions>\n${list}\n</instructions>\n\n<transcript>\n${transcriptText}\n</transcript>\n\nReturn the JSON array now.` }],
      maxTokens: 16000,
      signal,
    });
    usage = addUsage(usage, res.usage);
    const parsed = extractJson(res.text);
    const byId = new Map<number, { verdict?: unknown; reason?: unknown; evidence?: unknown }>();
    if (Array.isArray(parsed)) for (const v of parsed) if (v && typeof v === "object" && "id" in v) byId.set(Number((v as { id: unknown }).id), v as never);
    for (const ins of chunk) {
      const v = byId.get(ins.id);
      const verdict = normalizeVerdict(v?.verdict);
      verdicts.push({
        instructionId: ins.id,
        line: ins.line,
        endLine: ins.endLine,
        text: ins.text,
        verdict: verdict ?? "unclear",
        reason: verdict ? String(v?.reason ?? "").trim() || "(no reason given)" : parsed === undefined ? "Judge reply could not be read" : "Judge gave no verdict for this instruction",
        source: "judge",
        evidence: typeof v?.evidence === "number" ? v.evidence : undefined,
      });
    }
  }
  applyDeterministic(verdicts, instructions, evidence);
  return summarize(verdicts, usage);
}

function normalizeVerdict(v: unknown): Verdict | undefined {
  const s = String(v ?? "").toLowerCase().replace(/[\s-]+/g, "_");
  if (s === "followed" || s === "skipped" || s === "not_applicable") return s;
  if (s === "na" || s === "n/a") return "not_applicable";
  return undefined;
}

const FILE_VERB = /\b(create|save|write|generate|produce|export|output)s?\b/i;
const FILE_MENTION = /`([^`\s]+\.[a-z0-9]{1,5})`|\b([\w*-]+\.(?:pdf|md|json|csv|xlsx|docx|pptx|png|jpg|svg|html|txt|py|js|ts|yaml|yml|zip))\b|\b(?:an?|the)\s+(pdf|csv|json|markdown|excel|word|png|html)\s+file\b/gi;
const KIND_EXT: Record<string, string> = { pdf: "pdf", csv: "csv", json: "json", markdown: "md", excel: "xlsx", word: "docx", png: "png", html: "html" };

/** File patterns an instruction asks the assistant to create, e.g. "Save the result as `report.pdf`" gives ["report.pdf"]. */
export function filePatternsIn(text: string): string[] {
  if (!FILE_VERB.test(text)) return [];
  const out: string[] = [];
  for (const m of text.matchAll(FILE_MENTION)) {
    if (m[1] || m[2]) out.push((m[1] ?? m[2])!);
    else if (m[3]) out.push(`*.${KIND_EXT[m[3].toLowerCase()]}`);
  }
  return out;
}

/** Tool names mentioned in backticks, e.g. "Call `write_file`". */
function toolMentions(text: string, toolsCalled: string[]): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/`([\w.-]+)`/g)) if (toolsCalled.includes(m[1]!)) out.push(m[1]!);
  return out;
}

export function applyDeterministic(verdicts: InstructionVerdict[], instructions: Instruction[], ev: CoverageEvidence): void {
  const byId = new Map(instructions.map((i) => [i.id, i]));
  for (const v of verdicts) {
    const ins = byId.get(v.instructionId);
    if (!ins) continue;
    const patterns = filePatternsIn(ins.text);
    if (patterns.length) {
      // Prefer an exact name match; fall back to the same extension (names are often templated, e.g. invoice-<client>.pdf).
      const exact = ev.filesCreated.filter((f) => patterns.some((p) => matchGlob(p, f)));
      const sameExt = ev.filesCreated.filter((f) => patterns.some((p) => matchGlob(`*${p.slice(p.lastIndexOf("."))}`, f)));
      const found = exact.length ? exact : sameExt;
      if (found.length) {
        v.verdict = "followed";
        v.reason = `File created: ${found.join(", ")}`;
        v.source = "deterministic";
        continue;
      }
      if (v.verdict === "followed") {
        v.verdict = "skipped";
        v.reason = `Judge said followed, but no file matching ${patterns.join(", ")} was created`;
        v.source = "deterministic";
        continue;
      }
    }
    const tools = toolMentions(ins.text, ev.toolsCalled);
    if (tools.length && v.verdict !== "followed") {
      v.verdict = "followed";
      v.reason = `Tool called: ${tools.join(", ")}`;
      v.source = "deterministic";
    }
  }
}

export function summarize(verdicts: InstructionVerdict[], usage: Usage): CoverageReport {
  const counts: Record<Verdict, number> = { followed: 0, skipped: 0, not_applicable: 0, unclear: 0 };
  for (const v of verdicts) counts[v.verdict]++;
  const applicable = counts.followed + counts.skipped;
  return {
    verdicts,
    percent: applicable ? Math.round((counts.followed / applicable) * 1000) / 10 : null,
    counts,
    promptVersion: COVERAGE_PROMPT_VERSION,
    usage,
  };
}

/** F-23: merges coverage from repeat runs into a follow rate per instruction. */
export function followRates(reports: CoverageReport[]): Array<{ instructionId: number; line: number; followed: number; applicable: number; rate: number | null }> {
  const map = new Map<number, { line: number; followed: number; applicable: number }>();
  for (const r of reports) {
    for (const v of r.verdicts) {
      const e = map.get(v.instructionId) ?? { line: v.line, followed: 0, applicable: 0 };
      if (v.verdict === "followed") e.followed++;
      if (v.verdict === "followed" || v.verdict === "skipped") e.applicable++;
      map.set(v.instructionId, e);
    }
  }
  return [...map.entries()].map(([instructionId, e]) => ({ instructionId, ...e, rate: e.applicable ? e.followed / e.applicable : null }));
}
