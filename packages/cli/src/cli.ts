import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import * as path from "node:path";
import {
  fileExistsNear,
  lint,
  LintIssue,
  lintToJUnit,
  loadConfigFor,
  matchGlob,
  ModelProvider,
  parseSkill,
  parseTestFile,
  ProviderRegistry,
  runSuite,
  structureScore,
  TestSummary,
  testsToJUnit,
} from "@skillscope/core";

export type Format = "text" | "json" | "junit" | "github";

export interface Io {
  /** Reads all of stdin; used by --stdin-filename. */
  readStdin?: () => string;
  out: (s: string) => void;
  err: (s: string) => void;
  cwd: string;
  env: Record<string, string | undefined>;
}

const HELP = `skillscope - lint and test SKILL.md agent skills

Usage:
  skillscope lint [paths...]   Lint SKILL.md files (default: every SKILL.md under the current folder)
  skillscope test [paths...]   Run skill.test.yaml files (default: every test file under the current folder)
  skillscope tokens <SKILL.md> Show the token estimate, and the exact Anthropic count when ANTHROPIC_API_KEY is set

Options:
  --format text|json|junit|github   Output format (default text). github prints workflow annotations.
  --stdin-filename <path>           lint: read the file content from stdin and report it as <path> (for editors)
  --max-warnings <n>                lint: fail when there are more than n warnings (default: no limit)
  --model <name>                    test: model under test (default: the test file's model, else claude-sonnet-5-5)
  --judge <name>                    test: judge model (default: the test file's judge, else claude-haiku-5-5)
  --min-pass-rate <0-1>             test: pass rate a repeated test needs (default 1)
  --only <name>                     test: run only tests with this name (repeatable)
  --no-coverage                     test: skip instruction coverage
  -h, --help                        Show this help

API keys come from ANTHROPIC_API_KEY and OPENAI_API_KEY. ollama: models use OLLAMA_BASE_URL (default http://localhost:11434/v1).
Exit codes: 0 success, 1 lint errors or failing tests, 2 usage or setup error.`;

interface Args {
  command?: string;
  paths: string[];
  format: Format;
  maxWarnings?: number;
  model?: string;
  judge?: string;
  minPassRate: number;
  only: string[];
  coverage: boolean;
  help: boolean;
  stdinFilename?: string;
}

export function parseArgs(argv: string[]): Args {
  const a: Args = { paths: [], format: "text", minPassRate: 1, only: [], coverage: true, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new UsageError(`${arg} needs a value`);
      return v;
    };
    if (arg === "-h" || arg === "--help") a.help = true;
    else if (arg === "--format") {
      const f = next();
      if (!["text", "json", "junit", "github"].includes(f)) throw new UsageError(`Unknown format ${f}`);
      a.format = f as Format;
    } else if (arg === "--max-warnings") a.maxWarnings = Number(next());
    else if (arg === "--model") a.model = next();
    else if (arg === "--judge") a.judge = next();
    else if (arg === "--min-pass-rate") a.minPassRate = Number(next());
    else if (arg === "--only") a.only.push(next());
    else if (arg === "--no-coverage") a.coverage = false;
    else if (arg === "--stdin-filename") a.stdinFilename = next();
    else if (arg.startsWith("-")) throw new UsageError(`Unknown option ${arg}`);
    else if (!a.command) a.command = arg;
    else a.paths.push(arg);
  }
  return a;
}

export class UsageError extends Error {}

const SKIP_DIRS = new Set(["node_modules", ".git", "dist", "out", ".skillscope", ".vscode-test"]);

/** Expands folders into matching files. */
export function findFiles(paths: string[], cwd: string, match: (name: string) => boolean, ignore: string[] = []): string[] {
  const out: string[] = [];
  const walk = (p: string) => {
    const rel = path.relative(cwd, p).replace(/\\/g, "/");
    if (rel && ignore.some((g) => matchGlob(g, rel))) return;
    const st = statSync(p);
    if (st.isDirectory()) {
      for (const e of readdirSync(p)) if (!SKIP_DIRS.has(e)) walk(path.join(p, e));
    } else if (match(path.basename(p))) out.push(p);
  };
  for (const p of paths.length ? paths : ["."]) {
    const abs = path.resolve(cwd, p);
    if (!existsSync(abs)) throw new UsageError(`No such file or folder: ${p}`);
    if (statSync(abs).isFile()) out.push(abs);
    else walk(abs);
  }
  return [...new Set(out)].sort();
}

const SEV_TEXT: Record<string, string> = { error: "error", warning: "warning", info: "info", hint: "hint" };

export async function main(argv: string[], io: Io): Promise<number> {
  let args: Args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    io.err(`${(e as Error).message}\n\n${HELP}`);
    return 2;
  }
  if (args.help || !args.command) {
    io.out(HELP);
    return args.command || args.help ? 0 : 2;
  }
  try {
    switch (args.command) {
      case "lint":
        return lintCommand(args, io);
      case "test":
        return await testCommand(args, io);
      case "tokens":
        return await tokensCommand(args, io);
      default:
        throw new UsageError(`Unknown command ${args.command}`);
    }
  } catch (e) {
    if (e instanceof UsageError) {
      io.err(`${e.message}\n\nRun skillscope --help for usage.`);
      return 2;
    }
    io.err(`skillscope: ${(e as Error).message}`);
    return 2;
  }
}

function lintCommand(args: Args, io: Io): number {
  const stdinPath = args.stdinFilename ? path.resolve(io.cwd, args.stdinFilename) : undefined;
  const files = stdinPath ? [stdinPath] : findFiles(args.paths, io.cwd, (n) => /^skill\.md$/i.test(n));
  if (!files.length) {
    io.err("No SKILL.md files found.");
    return 2;
  }
  const results: Array<{ file: string; issues: LintIssue[]; score: number }> = [];
  for (const f of files) {
    const loaded = loadConfigFor(f, io.cwd);
    if (loaded.error) {
      io.err(`${path.relative(io.cwd, loaded.file!)}:${loaded.error.line + 1}: invalid config: ${loaded.error.message}`);
      return 2;
    }
    const rel = path.relative(io.cwd, f) || f;
    if (loaded.config.ignore.some((g) => matchGlob(g, rel.replace(/\\/g, "/")))) continue;
    const text = f === stdinPath ? (io.readStdin?.() ?? "") : readFileSync(f, "utf8");
    const doc = parseSkill(text, f);
    const issues = lint(doc, { config: loaded.config, fileExists: fileExistsNear(f) });
    results.push({ file: rel, issues, score: structureScore(doc, issues).score });
  }
  const errors = results.reduce((n, r) => n + r.issues.filter((i) => i.severity === "error").length, 0);
  const warnings = results.reduce((n, r) => n + r.issues.filter((i) => i.severity === "warning").length, 0);

  switch (args.format) {
    case "json":
      io.out(JSON.stringify({ files: results, errors, warnings }, null, 2));
      break;
    case "junit":
      io.out(lintToJUnit(results));
      break;
    case "github":
      for (const r of results) {
        for (const i of r.issues) {
          const level = i.severity === "error" ? "error" : i.severity === "warning" ? "warning" : "notice";
          const msg = `${i.message} (${i.ruleId})`.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
          io.out(`::${level} file=${r.file},line=${i.range.start.line + 1},col=${i.range.start.column + 1},endLine=${i.range.end.line + 1},title=SkillScope ${i.ruleId}::${msg}`);
        }
      }
      io.out(`SkillScope: ${errors} error(s), ${warnings} warning(s) in ${results.length} file(s)`);
      break;
    default:
      for (const r of results) {
        io.out(`${r.file}  (structure score ${r.score}/100)`);
        for (const i of r.issues) {
          io.out(`  ${i.range.start.line + 1}:${i.range.start.column + 1}  ${SEV_TEXT[i.severity]!.padEnd(7)}  ${i.message.split("\n")[0]}  ${i.ruleId}`);
        }
        if (!r.issues.length) io.out("  no problems");
      }
      io.out(`\n${errors} error(s), ${warnings} warning(s) in ${results.length} file(s)`);
  }
  if (errors > 0) return 1;
  if (args.maxWarnings !== undefined && warnings > args.maxWarnings) return 1;
  return 0;
}

export function registryFromEnv(env: Record<string, string | undefined>, mock?: ModelProvider): ProviderRegistry {
  return new ProviderRegistry({
    getKey: async (p) => (p === "anthropic" ? env.ANTHROPIC_API_KEY : p === "openai" ? env.OPENAI_API_KEY : undefined),
    ollamaBaseUrl: env.OLLAMA_BASE_URL,
    mock,
  });
}

/** Exposed for tests: run with an injected provider registry. */
export let testRegistryOverride: ProviderRegistry | undefined;
export function setTestRegistry(r: ProviderRegistry | undefined): void {
  testRegistryOverride = r;
}

async function testCommand(args: Args, io: Io): Promise<number> {
  const files = findFiles(args.paths, io.cwd, (n) => n === "skill.test.yaml" || n.endsWith(".skill.test.yaml"));
  if (!files.length) {
    io.err("No skill.test.yaml files found.");
    return 2;
  }
  const registry = testRegistryOverride ?? registryFromEnv(io.env);
  const all: Array<{ file: string; summaries: TestSummary[] }> = [];
  let setupError = false;
  for (const f of files) {
    const rel = path.relative(io.cwd, f) || f;
    const { suite, errors } = parseTestFile(readFileSync(f, "utf8"));
    if (!suite || errors.length) {
      for (const e of errors) io.err(`${rel}:${e.line + 1}: ${e.message}`);
      setupError = true;
      continue;
    }
    const baseDir = path.dirname(f);
    const skillPath = path.resolve(baseDir, suite.skill);
    if (!existsSync(skillPath)) {
      io.err(`${rel}: skill file not found: ${suite.skill}`);
      setupError = true;
      continue;
    }
    const skill = parseSkill(readFileSync(skillPath, "utf8"), skillPath);
    const model = await registry.forModel(args.model ?? suite.model ?? "claude-sonnet-5-5");
    const judgeSpec = args.judge ?? suite.judge ?? "claude-haiku-5-5";
    const judge = await registry.forModel(judgeSpec).catch((e: Error) => {
      if (args.format === "text") io.err(`Judge model unavailable (${e.message}); judge assertions will fail and coverage is skipped.`);
      return undefined;
    });
    if (args.format === "text") io.out(`${rel}`);
    const summaries = await runSuite({
      suite,
      skill,
      baseDir,
      model,
      judge,
      coverage: args.coverage && suite.coverage,
      only: args.only.length ? args.only : undefined,
      minPassRate: args.minPassRate,
      onResult: (r) => {
        if (args.format !== "text") return;
        io.out(`  ${r.status === "passed" ? "✓" : "✗"} ${r.testName}${r.attempt > 1 || (suite.repeat ?? 1) > 1 ? ` #${r.attempt}` : ""} (${(r.durationMs / 1000).toFixed(1)} s)`);
        for (const a of r.assertions.filter((x) => !x.pass)) io.out(`      ✗ ${a.label}: ${a.message}`);
        if (r.error) io.out(`      error: ${r.error}`);
        if (r.coverage) {
          io.out(`      coverage ${r.coverage.percent ?? "n/a"}% (${r.coverage.counts.followed} followed, ${r.coverage.counts.skipped} skipped)`);
          for (const v of r.coverage.verdicts.filter((x) => x.verdict === "skipped")) io.out(`        skipped L${v.line + 1}: ${v.text.slice(0, 80)} (${v.reason})`);
        }
      },
    });
    all.push({ file: rel, summaries });
  }
  const tests = all.flatMap((s) => s.summaries);
  const failed = tests.filter((t) => t.status !== "passed");
  const cost = tests.flatMap((t) => t.runs).reduce<number | undefined>((a, r) => (a === undefined || r.costUsd === undefined ? undefined : a + r.costUsd), 0);
  switch (args.format) {
    case "json":
      io.out(JSON.stringify({ suites: all, passed: tests.length - failed.length, failed: failed.length, costUsd: cost }, null, 2));
      break;
    case "junit":
      io.out(testsToJUnit(all));
      break;
    case "github":
      for (const s of all) for (const t of s.summaries) if (t.status !== "passed") io.out(`::error file=${s.file},title=SkillScope test failed::${t.testName}: pass rate ${Math.round(t.passRate * 100)}%`);
      io.out(`SkillScope: ${tests.length - failed.length} passed, ${failed.length} failed`);
      break;
    default:
      for (const t of tests.filter((x) => x.runs.length > 1)) io.out(`  ${t.testName}: pass rate ${Math.round(t.passRate * 100)}% over ${t.runs.length} runs`);
      io.out(`\n${tests.length - failed.length} passed, ${failed.length} failed${cost !== undefined ? `, cost $${cost.toFixed(4)}` : ""}`);
  }
  if (setupError) return 2;
  return failed.length ? 1 : 0;
}

async function tokensCommand(args: Args, io: Io): Promise<number> {
  const file = args.paths[0];
  if (!file) throw new UsageError("tokens needs a SKILL.md path");
  const doc = parseSkill(readFileSync(path.resolve(io.cwd, file), "utf8"));
  io.out(`${file}: ${doc.lines.length} lines, about ${doc.tokens} tokens (estimate)`);
  for (const s of doc.sections) io.out(`  ${"#".repeat(s.level)} ${s.title}: ${s.tokens}`);
  if (io.env.ANTHROPIC_API_KEY) {
    const { provider, model } = await registryFromEnv(io.env).forModel(args.model ?? "claude-sonnet-5-5");
    const exact = await provider.countTokens!(doc.text, model);
    io.out(`Exact (${model}): ${exact} tokens; estimate is ${(((doc.tokens - exact) / exact) * 100).toFixed(1)}% off`);
  }
  return 0;
}
