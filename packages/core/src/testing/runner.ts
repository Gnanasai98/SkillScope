import { promises as fs, readFileSync } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { SkillDocument } from "../parser.js";
import type { ChatMessage, ModelProvider, ToolCall, ToolSpec, Usage } from "../providers/types.js";
import { addUsage, ProviderError } from "../providers/types.js";
import type { TestCase, TestSuite } from "./testfile.js";
import { AssertionResult, evaluateAssertion } from "./assertions.js";
import { computeCoverage, CoverageReport, followRates } from "../coverage/coverage.js";
import { costUsd } from "../providers/pricing.js";
import { JUDGE_PROMPT_VERSION } from "./judge.js";

export const RUNNER_SYSTEM_PREAMBLE = `You are an AI assistant with the skill below loaded. Follow the skill's instructions when they apply to the user's request.
You have a sandboxed workspace. Use the tools to read input files and to create any files the task asks for; files you write are the deliverables.

<skill>
`;

export const WORKSPACE_TOOLS: ToolSpec[] = [
  {
    name: "list_files",
    description: "List every file in the workspace, including the input files the user attached.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "read_file",
    description: "Read a text file from the workspace.",
    inputSchema: { type: "object", properties: { path: { type: "string", description: "Path relative to the workspace" } }, required: ["path"], additionalProperties: false },
  },
  {
    name: "write_file",
    description: "Create or overwrite a file in the workspace. Use this for every file the task asks you to produce.",
    inputSchema: {
      type: "object",
      properties: { path: { type: "string", description: "Path relative to the workspace" }, content: { type: "string", description: "Full file content" } },
      required: ["path", "content"],
      additionalProperties: false,
    },
  },
];

export interface TranscriptEntry {
  index: number;
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  toolCalls?: ToolCall[];
  toolName?: string;
  isError?: boolean;
}

export interface TestRunResult {
  id: string;
  testName: string;
  /** Repeat number, from 1. */
  attempt: number;
  skillPath?: string;
  model: string;
  judgeModel?: string;
  status: "passed" | "failed" | "error" | "cancelled";
  error?: string;
  output: string;
  transcript: TranscriptEntry[];
  filesCreated: string[];
  toolsCalled: string[];
  assertions: AssertionResult[];
  coverage?: CoverageReport;
  usage: Usage;
  judgeUsage: Usage;
  costUsd?: number;
  startedAt: string;
  durationMs: number;
  judgePromptVersion: string;
}

export interface ModelRef {
  provider: ModelProvider;
  model: string;
}

export interface RunTestOptions {
  skill: SkillDocument;
  test: TestCase;
  /** Directory of the test file; relative input files resolve from here. */
  baseDir: string;
  model: ModelRef;
  judge?: ModelRef;
  coverage?: boolean;
  attempt?: number;
  signal?: AbortSignal;
  maxTurns?: number;
  /** Called as the transcript grows, for live UIs. */
  onProgress?: (message: string) => void;
}

/** F-19: runs one test once: skill in the system prompt, test prompt as the user message, tools in a sandbox. */
export async function runTest(opts: RunTestOptions): Promise<TestRunResult> {
  const started = Date.now();
  const attempt = opts.attempt ?? 1;
  const result: TestRunResult = {
    id: `${new Date(started).toISOString().replace(/[:.]/g, "-")}-${slugify(opts.test.name)}-${attempt}`,
    testName: opts.test.name,
    attempt,
    skillPath: opts.skill.path,
    model: opts.model.model,
    judgeModel: opts.judge?.model,
    status: "error",
    output: "",
    transcript: [],
    filesCreated: [],
    toolsCalled: [],
    assertions: [],
    usage: { inputTokens: 0, outputTokens: 0 },
    judgeUsage: { inputTokens: 0, outputTokens: 0 },
    startedAt: new Date(started).toISOString(),
    durationMs: 0,
    judgePromptVersion: JUDGE_PROMPT_VERSION,
  };
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "skillscope-"));
  const inputs = new Set<string>();
  try {
    for (const f of opts.test.files) {
      const src = path.resolve(opts.baseDir, f);
      const name = path.basename(f);
      await fs.copyFile(src, path.join(workDir, name)).catch(() => {
        throw new Error(`Input file not found: ${f}`);
      });
      inputs.add(name);
    }

    const system = `${RUNNER_SYSTEM_PREAMBLE}${opts.skill.text}\n</skill>`;
    const userContent = inputs.size ? `${opts.test.prompt}\n\nAttached files in the workspace: ${[...inputs].join(", ")}` : opts.test.prompt;
    const messages: ChatMessage[] = [{ role: "user", content: userContent }];
    const t = result.transcript;
    t.push({ index: 0, role: "system", content: `[Skill loaded: ${opts.skill.path ?? "SKILL.md"}, ${opts.skill.lines.length} lines]` });
    t.push({ index: 1, role: "user", content: userContent });
    const outputs: string[] = [];
    const maxTurns = opts.maxTurns ?? 20;

    for (let turn = 0; turn < maxTurns; turn++) {
      if (opts.signal?.aborted) throw new ProviderError("Run cancelled.", "runner");
      opts.onProgress?.(`Turn ${turn + 1}: waiting for ${opts.model.model}`);
      const res = await opts.model.provider.chat({ model: opts.model.model, system, messages, tools: WORKSPACE_TOOLS, signal: opts.signal });
      result.usage = addUsage(result.usage, res.usage);
      messages.push({ role: "assistant", content: res.text, toolCalls: res.toolCalls, providerData: res.providerData });
      t.push({ index: t.length, role: "assistant", content: res.text, toolCalls: res.toolCalls.length ? res.toolCalls : undefined });
      if (res.text) outputs.push(res.text);
      if (res.stopReason === "refusal") {
        outputs.push("[The model declined this request]");
        break;
      }
      if (res.toolCalls.length === 0) break;
      for (const call of res.toolCalls) {
        result.toolsCalled.push(call.name);
        const { content, isError } = await executeTool(call, workDir);
        messages.push({ role: "tool", toolCallId: call.id, name: call.name, content, isError });
        t.push({ index: t.length, role: "tool", toolName: call.name, content, isError });
      }
    }

    result.output = outputs.join("\n\n");
    result.filesCreated = (await listFiles(workDir)).filter((f) => !inputs.has(f));
    const transcriptText = transcriptToText(t);

    opts.onProgress?.("Checking assertions");
    for (const a of opts.test.expect) {
      const r = await evaluateAssertion(a, {
        output: result.output,
        transcriptText,
        filesCreated: result.filesCreated,
        toolsCalled: result.toolsCalled,
        judge: opts.judge,
        signal: opts.signal,
        loadSchema: (p) => JSON.parse(readFileSync(path.resolve(opts.baseDir, p), "utf8")) as Record<string, unknown>,
      });
      if (r.usage) result.judgeUsage = addUsage(result.judgeUsage, r.usage);
      result.assertions.push(r);
    }

    if (opts.coverage !== false && opts.judge && opts.skill.instructions.length) {
      opts.onProgress?.("Scoring instruction coverage");
      try {
        result.coverage = await computeCoverage(opts.skill, transcriptText, { filesCreated: result.filesCreated, toolsCalled: result.toolsCalled }, opts.judge, opts.signal);
        result.judgeUsage = addUsage(result.judgeUsage, result.coverage.usage);
      } catch (err) {
        if (opts.signal?.aborted) throw err;
        opts.onProgress?.(`Coverage failed: ${(err as Error).message}`);
      }
    }
    result.status = result.assertions.every((a) => a.pass) ? "passed" : "failed";
  } catch (err) {
    result.status = opts.signal?.aborted ? "cancelled" : "error";
    result.error = (err as Error).message;
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
    result.durationMs = Date.now() - started;
    const main = costUsd(result.model, result.usage.inputTokens, result.usage.outputTokens);
    const judge = result.judgeModel ? costUsd(result.judgeModel, result.judgeUsage.inputTokens, result.judgeUsage.outputTokens) : 0;
    result.costUsd = main === undefined || judge === undefined ? undefined : main + judge;
  }
  return result;
}

async function executeTool(call: ToolCall, workDir: string): Promise<{ content: string; isError?: boolean }> {
  try {
    switch (call.name) {
      case "list_files": {
        const files = await listFiles(workDir);
        return { content: files.length ? files.join("\n") : "(workspace is empty)" };
      }
      case "read_file": {
        const p = safePath(workDir, String(call.input.path ?? ""));
        const content = await fs.readFile(p, "utf8");
        return { content: content.length > 100_000 ? `${content.slice(0, 100_000)}\n[truncated]` : content };
      }
      case "write_file": {
        const p = safePath(workDir, String(call.input.path ?? ""));
        if (typeof call.input.content !== "string") return { content: "write_file needs a string content", isError: true };
        await fs.mkdir(path.dirname(p), { recursive: true });
        await fs.writeFile(p, call.input.content, "utf8");
        return { content: `Wrote ${path.relative(workDir, p)} (${call.input.content.length} characters)` };
      }
      default:
        return { content: `Unknown tool ${call.name}`, isError: true };
    }
  } catch (err) {
    return { content: (err as Error).message, isError: true };
  }
}

/** Confines a model-supplied path to the workspace. */
export function safePath(root: string, rel: string): string {
  if (!rel) throw new Error("A path is required");
  const resolved = path.resolve(root, rel);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) throw new Error(`Path ${rel} is outside the workspace`);
  return resolved;
}

async function listFiles(dir: string, prefix = ""): Promise<string[]> {
  const out: string[] = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...(await listFiles(path.join(dir, e.name), rel)));
    else out.push(rel);
  }
  return out.sort();
}

export function transcriptToText(t: TranscriptEntry[]): string {
  return t
    .map((e) => {
      const head = `[${e.index}] ${e.role.toUpperCase()}${e.toolName ? ` (${e.toolName})` : ""}${e.isError ? " ERROR" : ""}`;
      const calls = e.toolCalls?.map((c) => `  -> call ${c.name}(${truncateJson(c.input)})`).join("\n");
      return [head, e.content, calls].filter(Boolean).join("\n");
    })
    .join("\n\n");
}

function truncateJson(v: unknown): string {
  const s = JSON.stringify(v);
  return s.length > 2000 ? `${s.slice(0, 2000)}…` : s;
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "test";
}

export interface TestSummary {
  testName: string;
  runs: TestRunResult[];
  passRate: number;
  status: "passed" | "failed" | "error" | "cancelled";
  followRates?: ReturnType<typeof followRates>;
}

export interface RunSuiteOptions extends Omit<RunTestOptions, "test" | "attempt"> {
  suite: TestSuite;
  /** Only run tests with these names. */
  only?: string[];
  onResult?: (r: TestRunResult) => void;
  /** Minimum pass rate (0 to 1) for a repeated test to count as passed. Default 1. */
  minPassRate?: number;
}

/** F-23: runs every test `repeat` times and reports a pass rate. */
export async function runSuite(opts: RunSuiteOptions): Promise<TestSummary[]> {
  const out: TestSummary[] = [];
  for (const test of opts.suite.tests) {
    if (opts.only && !opts.only.includes(test.name)) continue;
    const repeat = test.repeat ?? opts.suite.repeat ?? 1;
    const runs: TestRunResult[] = [];
    for (let i = 1; i <= repeat; i++) {
      if (opts.signal?.aborted) break;
      const r = await runTest({ ...opts, test, attempt: i, coverage: opts.coverage ?? opts.suite.coverage });
      runs.push(r);
      opts.onResult?.(r);
    }
    out.push(summarizeRuns(test.name, runs, opts.minPassRate ?? 1));
  }
  return out;
}

export function summarizeRuns(testName: string, runs: TestRunResult[], minPassRate = 1): TestSummary {
  const passed = runs.filter((r) => r.status === "passed").length;
  const passRate = runs.length ? passed / runs.length : 0;
  let status: TestSummary["status"] = passRate >= minPassRate && runs.length > 0 ? "passed" : "failed";
  if (runs.some((r) => r.status === "cancelled")) status = "cancelled";
  else if (runs.length && runs.every((r) => r.status === "error")) status = "error";
  const coverages = runs.map((r) => r.coverage).filter((c): c is CoverageReport => !!c);
  return { testName, runs, passRate, status, followRates: coverages.length ? followRates(coverages) : undefined };
}
