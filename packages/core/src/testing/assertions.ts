import AjvModule from "ajv";
import type { ModelProvider, Usage } from "../providers/types.js";
import type { Assertion } from "./testfile.js";
import { extractJson, judgeExpectation, truncate } from "./judge.js";
import { matchGlob } from "./glob.js";

export interface AssertionResult {
  type: Assertion["type"];
  /** The assertion as written, for display. */
  label: string;
  pass: boolean;
  message: string;
  expected?: string;
  actual?: string;
  line: number;
  usage?: Usage;
}

export interface AssertionContext {
  output: string;
  /** Plain-text transcript, for the judge. */
  transcriptText: string;
  filesCreated: string[];
  toolsCalled: string[];
  /** Loads a JSON schema file referenced by path. */
  loadSchema?: (path: string) => Record<string, unknown>;
  judge?: { provider: ModelProvider; model: string };
  signal?: AbortSignal;
}

// ajv is CommonJS; under NodeNext its class sits on .default.
const Ajv = ((AjvModule as unknown as { default?: typeof AjvModule }).default ?? AjvModule) as unknown as typeof AjvModule.default;
const ajv = new Ajv({ allErrors: true, strict: false });

/** F-20 / F-21: evaluates one assertion. Never throws; failures carry expected vs actual. */
export async function evaluateAssertion(a: Assertion, ctx: AssertionContext): Promise<AssertionResult> {
  const label = `${a.type}: ${typeof a.value === "string" ? a.value : JSON.stringify(a.value)}`;
  const base = { type: a.type, label, line: a.line };
  try {
    switch (a.type) {
      case "contains": {
        const pass = ctx.output.includes(a.value);
        return { ...base, pass, message: pass ? `Output contains "${a.value}"` : `Output does not contain "${a.value}"`, expected: a.value, actual: truncate(ctx.output, 300) };
      }
      case "not_contains": {
        const idx = ctx.output.indexOf(a.value);
        const pass = idx < 0;
        return {
          ...base,
          pass,
          message: pass ? `Output does not contain "${a.value}"` : `Output contains "${a.value}"`,
          expected: `no "${a.value}"`,
          actual: pass ? undefined : `…${ctx.output.slice(Math.max(0, idx - 40), idx + a.value.length + 40)}…`,
        };
      }
      case "regex": {
        const re = new RegExp(a.value, a.flags);
        const m = re.exec(ctx.output);
        return { ...base, pass: !!m, message: m ? `Matched "${truncate(m[0], 80)}"` : `No match for /${a.value}/${a.flags}`, expected: `/${a.value}/${a.flags}`, actual: m ? m[0] : truncate(ctx.output, 300) };
      }
      case "json_schema": {
        const schema = typeof a.value === "string" ? ctx.loadSchema?.(a.value) : a.value;
        if (!schema) return { ...base, pass: false, message: `Could not load schema ${String(a.value)}` };
        const data = extractJson(ctx.output);
        if (data === undefined) return { ...base, pass: false, message: "Output has no JSON to validate", expected: "JSON matching the schema", actual: truncate(ctx.output, 300) };
        const validate = ajv.compile(schema);
        const ok = validate(data) as boolean;
        return {
          ...base,
          pass: ok,
          message: ok ? "Output JSON matches the schema" : `Output JSON does not match the schema: ${ajv.errorsText(validate.errors)}`,
          expected: "JSON matching the schema",
          actual: truncate(JSON.stringify(data), 300),
        };
      }
      case "file_created": {
        const hits = ctx.filesCreated.filter((f) => matchGlob(a.value, f));
        return {
          ...base,
          pass: hits.length > 0,
          message: hits.length ? `Created ${hits.join(", ")}` : `No file matching ${a.value} was created`,
          expected: a.value,
          actual: ctx.filesCreated.length ? ctx.filesCreated.join(", ") : "(no files created)",
        };
      }
      case "tool_called": {
        const pass = ctx.toolsCalled.includes(a.value);
        return { ...base, pass, message: pass ? `Tool ${a.value} was called` : `Tool ${a.value} was not called`, expected: a.value, actual: [...new Set(ctx.toolsCalled)].join(", ") || "(no tool calls)" };
      }
      case "judge": {
        if (!ctx.judge) return { ...base, pass: false, message: "No judge model configured" };
        const r = await judgeExpectation(ctx.judge.provider, ctx.judge.model, ctx.transcriptText, a.value, ctx.signal);
        return { ...base, pass: r.pass, message: r.reason, expected: a.value, actual: r.malformed ? "(malformed judge reply)" : r.pass ? "pass" : "fail", usage: r.usage };
      }
    }
  } catch (err) {
    return { ...base, pass: false, message: `Assertion error: ${(err as Error).message}` };
  }
}
