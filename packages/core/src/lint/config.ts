import { LineCounter, parseDocument } from "yaml";
import type { Severity } from "../types.js";
import type { AnyRule } from "./engine.js";

export type RuleLevel = Severity | "off";
export type RuleConfigValue = RuleLevel | [RuleLevel] | [RuleLevel, Record<string, unknown>] | Record<string, unknown>;

export interface ResolvedConfig {
  rules: Record<string, RuleConfigValue>;
  /** Paths (globs) the CLI should skip. */
  ignore: string[];
}

export const DEFAULT_CONFIG: ResolvedConfig = { rules: {}, ignore: [] };

export const CONFIG_FILE_NAMES = [".skillscoperc", ".skillscoperc.json", ".skillscoperc.yaml", ".skillscoperc.yml"];

export class ConfigError extends Error {
  constructor(
    message: string,
    /** Zero-based line in the config file. */
    public readonly line: number,
  ) {
    super(message);
  }
}

const LEVELS = new Set(["off", "error", "warning", "info", "hint"]);

/**
 * Parses a .skillscoperc file (JSON or YAML; JSON is valid YAML).
 * Throws ConfigError with the line of the first problem.
 */
export function parseConfig(text: string, knownRules?: string[]): ResolvedConfig {
  const lineCounter = new LineCounter();
  const doc = parseDocument(text, { lineCounter, prettyErrors: false });
  if (doc.errors.length > 0) {
    const err = doc.errors[0]!;
    throw new ConfigError(err.message.split("\n")[0] ?? "Invalid config", lineCounter.linePos(err.pos[0]).line - 1);
  }
  const lineOf = (path: (string | number)[]): number => {
    const node = doc.getIn(path, true) as { range?: [number, number, number] } | undefined;
    const r = node?.range;
    return r ? lineCounter.linePos(r[0]).line - 1 : 0;
  };
  const data = (doc.toJS() ?? {}) as Record<string, unknown>;
  if (typeof data !== "object" || Array.isArray(data)) throw new ConfigError("Config must be an object", 0);
  const config: ResolvedConfig = { rules: {}, ignore: [] };
  for (const key of Object.keys(data)) {
    if (key !== "rules" && key !== "ignore" && key !== "$schema") {
      throw new ConfigError(`Unknown config key "${key}". Expected "rules" or "ignore".`, lineOf([key]));
    }
  }
  if (data.ignore !== undefined) {
    if (!Array.isArray(data.ignore) || data.ignore.some((x) => typeof x !== "string")) {
      throw new ConfigError('"ignore" must be a list of glob strings', lineOf(["ignore"]));
    }
    config.ignore = data.ignore as string[];
  }
  const rules = data.rules;
  if (rules !== undefined) {
    if (typeof rules !== "object" || rules === null || Array.isArray(rules)) {
      throw new ConfigError('"rules" must be an object of rule id to setting', lineOf(["rules"]));
    }
    for (const [id, value] of Object.entries(rules as Record<string, unknown>)) {
      if (knownRules && !knownRules.includes(id)) {
        throw new ConfigError(`Unknown rule "${id}"`, lineOf(["rules", id]));
      }
      const v = value as RuleConfigValue;
      const level = typeof v === "string" ? v : Array.isArray(v) ? v[0] : undefined;
      if (level !== undefined && !LEVELS.has(String(level))) {
        throw new ConfigError(`Invalid level "${String(level)}" for rule "${id}". Use off, error, warning, info or hint.`, lineOf(["rules", id]));
      }
      if (typeof v !== "string" && !Array.isArray(v) && (typeof v !== "object" || v === null)) {
        throw new ConfigError(`Invalid setting for rule "${id}"`, lineOf(["rules", id]));
      }
      config.rules[id] = v;
    }
  }
  return config;
}

export interface EffectiveRuleSetting {
  severity: RuleLevel;
  options: Record<string, unknown>;
  /** True when the config named a level, which then overrides per-report levels. */
  explicit: boolean;
}

export function ruleSetting(config: ResolvedConfig, rule: AnyRule): EffectiveRuleSetting {
  const v = config.rules[rule.id];
  const base = { ...(rule.defaultOptions as Record<string, unknown>) };
  if (v === undefined) return { severity: rule.defaultSeverity, options: base, explicit: false };
  if (typeof v === "string") return { severity: v, options: base, explicit: true };
  if (Array.isArray(v)) return { severity: v[0], options: { ...base, ...(v[1] ?? {}) }, explicit: true };
  return { severity: rule.defaultSeverity, options: { ...base, ...v }, explicit: false };
}
