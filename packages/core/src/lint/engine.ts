import type { SkillDocument } from "../parser.js";
import { parseSkill } from "../parser.js";
import type { Range, Severity, TextEdit } from "../types.js";
import { DEFAULT_CONFIG, ResolvedConfig, ruleSetting } from "./config.js";

export interface QuickFix {
  title: string;
  edits: TextEdit[];
  /** Marks the fix the editor should offer first. */
  preferred?: boolean;
}

export interface RelatedInfo {
  message: string;
  range: Range;
}

export interface LintIssue {
  ruleId: string;
  severity: Severity;
  message: string;
  range: Range;
  related?: RelatedInfo[];
  fixes?: QuickFix[];
}

/** What a rule reports before severity is applied. */
export type RuleReport = Omit<LintIssue, "ruleId" | "severity"> & { severity?: Severity };

export interface RuleContext<O = Record<string, unknown>> {
  doc: SkillDocument;
  options: O;
  /** Resolves a path relative to the skill file and checks it exists. Absent when there is no file system. */
  fileExists?: (relativePath: string) => boolean;
}

export interface Rule<O = Record<string, unknown>> {
  id: string;
  description: string;
  defaultSeverity: Severity;
  defaultOptions: O;
  /** Feature ID from the requirements document, for traceability. */
  feature?: string;
  run(ctx: RuleContext<O>): RuleReport[];
}

/** A rule with any options type, for the registry. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyRule = Rule<any>;

const registry = new Map<string, AnyRule>();

export function registerRule<O>(rule: Rule<O>): void {
  if (registry.has(rule.id)) throw new Error(`Rule ${rule.id} is already registered`);
  registry.set(rule.id, rule);
}

export function getRules(): AnyRule[] {
  return [...registry.values()];
}

export function getRule(id: string): AnyRule | undefined {
  return registry.get(id);
}

export interface LintOptions {
  config?: ResolvedConfig;
  fileExists?: (relativePath: string) => boolean;
  /** Restrict to these rule ids (for tests). */
  only?: string[];
}

const SEVERITY_ORDER: Record<Severity, number> = { error: 0, warning: 1, info: 2, hint: 3 };

export function lint(input: SkillDocument | string, opts: LintOptions = {}): LintIssue[] {
  const doc = typeof input === "string" ? parseSkill(input) : input;
  const config = opts.config ?? DEFAULT_CONFIG;
  const issues: LintIssue[] = [];
  for (const rule of registry.values()) {
    if (opts.only && !opts.only.includes(rule.id)) continue;
    const setting = ruleSetting(config, rule);
    if (setting.severity === "off") continue;
    let reports: RuleReport[];
    try {
      reports = rule.run({ doc, options: setting.options, fileExists: opts.fileExists });
    } catch (err) {
      reports = [
        {
          message: `Rule ${rule.id} crashed: ${(err as Error).message}`,
          range: { start: { line: 0, column: 0 }, end: { line: 0, column: 0 } },
          severity: "error",
        },
      ];
    }
    for (const r of reports) {
      const severity = r.severity && !setting.explicit ? r.severity : setting.severity;
      issues.push({ ...r, ruleId: rule.id, severity });
    }
  }
  issues.sort(
    (a, b) =>
      a.range.start.line - b.range.start.line ||
      a.range.start.column - b.range.start.column ||
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity],
  );
  return issues;
}
