import { LineCounter, parseDocument, isMap, isSeq, YAMLMap, Node as YamlNode } from "yaml";

export type Assertion =
  | { type: "contains"; value: string; line: number }
  | { type: "not_contains"; value: string; line: number }
  | { type: "regex"; value: string; flags: string; line: number }
  | { type: "json_schema"; value: Record<string, unknown> | string; line: number }
  | { type: "file_created"; value: string; line: number }
  | { type: "tool_called"; value: string; line: number }
  | { type: "judge"; value: string; line: number };

export const ASSERTION_TYPES = ["contains", "not_contains", "regex", "json_schema", "file_created", "tool_called", "judge"] as const;

export interface TestCase {
  name: string;
  prompt: string;
  files: string[];
  repeat?: number;
  model?: string;
  expect: Assertion[];
  /** Zero-based line of the test entry. */
  line: number;
}

export interface TestSuite {
  /** Path to the skill, relative to the test file. */
  skill: string;
  model?: string;
  judge?: string;
  repeat: number;
  /** Turn off instruction coverage for this suite. */
  coverage: boolean;
  tests: TestCase[];
}

export interface TestFileError {
  message: string;
  /** Zero-based line. */
  line: number;
}

export interface ParsedTestFile {
  suite?: TestSuite;
  errors: TestFileError[];
}

const TOP_KEYS = new Set(["skill", "model", "judge", "repeat", "coverage", "tests", "$schema"]);
const TEST_KEYS = new Set(["name", "prompt", "files", "repeat", "model", "expect"]);

/** F-18: parses skill.test.yaml and reports every problem with its line. */
export function parseTestFile(text: string): ParsedTestFile {
  const lc = new LineCounter();
  const doc = parseDocument(text, { lineCounter: lc, prettyErrors: false });
  const errors: TestFileError[] = [];
  const lineOf = (node: unknown): number => {
    const r = (node as { range?: [number, number, number] } | null | undefined)?.range;
    return r ? lc.linePos(r[0]).line - 1 : 0;
  };
  if (doc.errors.length) {
    for (const e of doc.errors) errors.push({ message: e.message.split("\n")[0] ?? "Invalid YAML", line: lc.linePos(e.pos[0]).line - 1 });
    return { errors };
  }
  const root = doc.contents;
  if (!isMap(root)) return { errors: [{ message: "Test file must be a mapping with skill and tests.", line: 0 }] };

  const get = (map: YAMLMap, key: string): YamlNode | undefined => map.get(key, true) as YamlNode | undefined;
  const js = (n: YamlNode | undefined): unknown => (n ? (n as { toJSON(): unknown }).toJSON() : undefined);
  const keyLine = (map: YAMLMap, key: string): number => {
    const pair = map.items.find((p) => (p.key as { value?: unknown })?.value === key);
    return lineOf(pair?.key ?? map);
  };

  for (const pair of root.items) {
    const k = String((pair.key as { value?: unknown })?.value);
    if (!TOP_KEYS.has(k)) errors.push({ message: `Unknown key "${k}". Allowed: skill, model, judge, repeat, coverage, tests.`, line: lineOf(pair.key) });
  }

  const skill = js(get(root, "skill"));
  if (skill === undefined) errors.push({ message: 'Missing "skill" (path to SKILL.md, for example ./SKILL.md).', line: 0 });
  else if (typeof skill !== "string") errors.push({ message: '"skill" must be a path string.', line: keyLine(root, "skill") });

  const optString = (map: YAMLMap, key: string): string | undefined => {
    const v = js(get(map, key));
    if (v === undefined) return undefined;
    if (typeof v !== "string" || !v.trim()) {
      errors.push({ message: `"${key}" must be a non-empty string.`, line: keyLine(map, key) });
      return undefined;
    }
    return v;
  };
  const optRepeat = (map: YAMLMap): number | undefined => {
    const v = js(get(map, "repeat"));
    if (v === undefined) return undefined;
    if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 50) {
      errors.push({ message: '"repeat" must be a whole number from 1 to 50.', line: keyLine(map, "repeat") });
      return undefined;
    }
    return v;
  };

  const suite: TestSuite = {
    skill: typeof skill === "string" ? skill : "./SKILL.md",
    model: optString(root, "model"),
    judge: optString(root, "judge"),
    repeat: optRepeat(root) ?? 1,
    coverage: js(get(root, "coverage")) !== false,
    tests: [],
  };

  const testsNode = get(root, "tests");
  if (!testsNode) errors.push({ message: 'Missing "tests" list.', line: 0 });
  else if (!isSeq(testsNode)) errors.push({ message: '"tests" must be a list.', line: lineOf(testsNode) });
  else {
    const names = new Set<string>();
    testsNode.items.forEach((item, idx) => {
      const line = lineOf(item);
      if (!isMap(item)) {
        errors.push({ message: `Test ${idx + 1} must be a mapping with name, prompt and expect.`, line });
        return;
      }
      for (const pair of item.items) {
        const k = String((pair.key as { value?: unknown })?.value);
        if (!TEST_KEYS.has(k)) errors.push({ message: `Unknown test key "${k}". Allowed: name, prompt, files, repeat, model, expect.`, line: lineOf(pair.key) });
      }
      const name = js(get(item, "name"));
      const prompt = js(get(item, "prompt"));
      if (typeof name !== "string" || !name.trim()) errors.push({ message: `Test ${idx + 1} needs a "name".`, line });
      else if (names.has(name)) errors.push({ message: `Duplicate test name "${name}".`, line: keyLine(item, "name") });
      else names.add(name);
      if (typeof prompt !== "string" || !prompt.trim()) errors.push({ message: `Test "${String(name ?? idx + 1)}" needs a "prompt".`, line });
      let files: string[] = [];
      const filesNode = get(item, "files");
      if (filesNode) {
        const f = js(filesNode);
        if (!Array.isArray(f) || f.some((x) => typeof x !== "string")) errors.push({ message: '"files" must be a list of paths.', line: lineOf(filesNode) });
        else files = f as string[];
      }
      const expect: Assertion[] = [];
      const expectNode = get(item, "expect");
      if (!expectNode) errors.push({ message: `Test "${String(name ?? idx + 1)}" needs an "expect" list.`, line });
      else if (!isSeq(expectNode)) errors.push({ message: '"expect" must be a list of assertions.', line: lineOf(expectNode) });
      else {
        for (const a of expectNode.items) {
          const al = lineOf(a);
          const parsed = parseAssertion(js(a as YamlNode), al);
          if (typeof parsed === "string") errors.push({ message: parsed, line: al });
          else expect.push(parsed);
        }
      }
      suite.tests.push({
        name: typeof name === "string" ? name : `test ${idx + 1}`,
        prompt: typeof prompt === "string" ? prompt : "",
        files,
        repeat: optRepeat(item),
        model: optString(item, "model"),
        expect,
        line,
      });
    });
  }
  return { suite, errors };
}

function parseAssertion(v: unknown, line: number): Assertion | string {
  if (!v || typeof v !== "object" || Array.isArray(v)) return `Each assertion is one "type: value" pair, for example "- contains: \\"$150\\"". Types: ${ASSERTION_TYPES.join(", ")}.`;
  const entries = Object.entries(v as Record<string, unknown>);
  if (entries.length !== 1) return `An assertion must have exactly one key; found ${entries.map(([k]) => k).join(", ") || "none"}.`;
  const [type, value] = entries[0]!;
  switch (type) {
    case "contains":
    case "not_contains":
    case "file_created":
    case "tool_called":
    case "judge":
      if (typeof value !== "string" && typeof value !== "number") return `"${type}" needs a text value.`;
      return { type, value: String(value), line } as Assertion;
    case "regex": {
      if (typeof value !== "string") return '"regex" needs a pattern string, for example "/total: \\$\\d+/i".';
      const m = /^\/(.*)\/([dgimsuvy]*)$/s.exec(value);
      const source = m ? m[1]! : value;
      const flags = m ? m[2]!.replace("g", "") : "";
      try {
        new RegExp(source, flags);
      } catch (e) {
        return `Invalid regex: ${(e as Error).message}`;
      }
      return { type, value: source, flags, line };
    }
    case "json_schema":
      if (typeof value === "string" || (value && typeof value === "object" && !Array.isArray(value))) return { type, value: value as Record<string, unknown> | string, line };
      return '"json_schema" needs an inline schema object or a path to a .json schema file.';
    default:
      return `Unknown assertion "${type}". Types: ${ASSERTION_TYPES.join(", ")}.`;
  }
}
