import { describe, expect, it } from "vitest";
import { evaluateAssertion, AssertionContext, MockProvider, Assertion } from "../src/index.js";

const ctx: AssertionContext = {
  output: 'Invoice total: $150\n```json\n{"total": 150, "client": "Acme"}\n```',
  transcriptText: "transcript",
  filesCreated: ["invoice-acme.pdf", "notes/readme.md"],
  toolsCalled: ["list_files", "write_file"],
};
const run = (a: Assertion, c: AssertionContext = ctx) => evaluateAssertion(a, c);

describe("deterministic assertions", () => {
  it("contains", async () => {
    expect((await run({ type: "contains", value: "$150", line: 0 })).pass).toBe(true);
    const f = await run({ type: "contains", value: "$200", line: 0 });
    expect(f).toMatchObject({ pass: false, expected: "$200" });
    expect(f.actual).toContain("$150");
  });
  it("not_contains", async () => {
    expect((await run({ type: "not_contains", value: "TODO", line: 0 })).pass).toBe(true);
    const f = await run({ type: "not_contains", value: "Acme", line: 0 });
    expect(f.pass).toBe(false);
    expect(f.actual).toContain("Acme");
  });
  it("regex", async () => {
    expect((await run({ type: "regex", value: "total:\\s*\\$150", flags: "i", line: 0 })).pass).toBe(true);
    expect((await run({ type: "regex", value: "^\\d+$", flags: "", line: 0 })).pass).toBe(false);
  });
  it("json_schema", async () => {
    const schema = { type: "object", required: ["total"], properties: { total: { type: "number" } } };
    expect((await run({ type: "json_schema", value: schema, line: 0 })).pass).toBe(true);
    const f = await run({ type: "json_schema", value: { type: "object", required: ["tax"] }, line: 0 });
    expect(f.pass).toBe(false);
    expect(f.message).toMatch(/tax/);
    expect((await run({ type: "json_schema", value: schema, line: 0 }, { ...ctx, output: "no json" })).message).toMatch(/no JSON/);
  });
  it("file_created with globs", async () => {
    expect((await run({ type: "file_created", value: "*.pdf", line: 0 })).pass).toBe(true);
    expect((await run({ type: "file_created", value: "notes/*.md", line: 0 })).pass).toBe(true);
    const f = await run({ type: "file_created", value: "*.docx", line: 0 });
    expect(f).toMatchObject({ pass: false, actual: "invoice-acme.pdf, notes/readme.md" });
  });
  it("tool_called", async () => {
    expect((await run({ type: "tool_called", value: "write_file", line: 0 })).pass).toBe(true);
    expect((await run({ type: "tool_called", value: "read_file", line: 0 })).pass).toBe(false);
  });
});

describe("judge assertion", () => {
  it("uses the judge model", async () => {
    const judge = { provider: new MockProvider(['{"verdict":"pass","reason":"ok"}']), model: "j" };
    expect(await run({ type: "judge", value: "Mentions Acme", line: 0 }, { ...ctx, judge })).toMatchObject({ pass: true, message: "ok" });
  });
  it("fails without a judge", async () => {
    expect((await run({ type: "judge", value: "x", line: 0 })).message).toMatch(/No judge/);
  });
});
