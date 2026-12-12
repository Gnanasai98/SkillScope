import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { MockProvider, parseSkill, parseTestFile, runSuite, runTest, ChatRequest, safePath, diffRuns, resolveModel } from "../src/index.js";

const SKILL = `---
name: invoices
description: Makes invoices. Use when the user asks for an invoice.
---

# Invoices

1. Read the logo with \`read_file\` before you start.
2. Save the invoice as \`invoice.pdf\`.
3. State the total in the reply.
4. Ask for a VAT number when the client is in the EU.
`;

const TESTS = `skill: ./SKILL.md
tests:
  - name: basic
    prompt: Invoice Acme for 3 hours at $50
    files: [logo.png]
    expect:
      - file_created: "*.pdf"
      - contains: "$150"
      - judge: Reply states the total
`;

function setup() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "ss-test-"));
  writeFileSync(path.join(dir, "logo.png"), "PNG");
  return dir;
}

/** The model under test: writes the PDF, states the total, never reads the logo. */
function modelUnderTest() {
  return new MockProvider((_req: ChatRequest, i: number) =>
    i === 0
      ? { text: "Creating the invoice.", toolCalls: [{ id: "t1", name: "write_file", input: { path: "invoice.pdf", content: "%PDF" } }] }
      : { text: "Done. The total is $150." },
  );
}

/** The judge: passes judge assertions; coverage marks step 1 followed (wrongly) and step 4 n/a. */
function judge() {
  return new MockProvider((req: ChatRequest) => {
    if (req.system?.includes("audit whether")) {
      return JSON.stringify([
        { id: 1, verdict: "followed", reason: "Seems fine", evidence: 2 },
        { id: 2, verdict: "skipped", reason: "No file mentioned" },
        { id: 3, verdict: "followed", reason: "States $150", evidence: 4 },
        { id: 4, verdict: "not_applicable", reason: "Client is not in the EU" },
      ]);
    }
    return '{"verdict":"pass","reason":"Total is stated."}';
  });
}

describe("runTest", () => {
  it("runs the tool loop, checks assertions and scores coverage with deterministic overrides", async () => {
    const dir = setup();
    const skill = parseSkill(SKILL, path.join(dir, "SKILL.md"));
    const { suite } = parseTestFile(TESTS);
    const model = modelUnderTest();
    const r = await runTest({ skill, test: suite!.tests[0]!, baseDir: dir, model: { provider: model, model: "claude-sonnet-5-5" }, judge: { provider: judge(), model: "claude-haiku-5-5" } });
    expect(r.error).toBeUndefined();
    expect(r.status).toBe("passed");
    expect(r.filesCreated).toEqual(["invoice.pdf"]);
    expect(r.toolsCalled).toEqual(["write_file"]);
    // Skill goes in the system prompt, test prompt as the user message.
    expect(model.calls[0]!.system).toContain("Save the invoice as");
    expect(model.calls[0]!.messages[0]).toMatchObject({ role: "user" });
    expect((model.calls[0]!.messages[0] as { content: string }).content).toContain("Invoice Acme");
    // Transcript saved: system note, user, assistant (tool call), tool result, assistant.
    expect(r.transcript.map((e) => e.role)).toEqual(["system", "user", "assistant", "tool", "assistant"]);
    const v = Object.fromEntries(r.coverage!.verdicts.map((x) => [x.instructionId, [x.verdict, x.source]]));
    expect(v[1]).toEqual(["followed", "judge"]); // read_file was not called, but the judge said followed and no deterministic rule fires on missing tool
    expect(v[2]).toEqual(["followed", "deterministic"]); // file created overrides the judge's "skipped"
    expect(v[3]).toEqual(["followed", "judge"]);
    expect(v[4]).toEqual(["not_applicable", "judge"]);
    expect(r.coverage!.percent).toBe(100);
    expect(r.costUsd).toBeGreaterThan(0);
  });

  it("marks a skipped instruction when the judge says so", async () => {
    const dir = setup();
    const skill = parseSkill(SKILL);
    const { suite } = parseTestFile(TESTS);
    const j = new MockProvider((req: ChatRequest) =>
      req.system?.includes("audit whether") ? '[{"id":1,"verdict":"skipped","reason":"Never read the logo"}]' : '{"verdict":"pass","reason":"ok"}',
    );
    const r = await runTest({ skill, test: suite!.tests[0]!, baseDir: dir, model: { provider: modelUnderTest(), model: "x" }, judge: { provider: j, model: "y" } });
    const one = r.coverage!.verdicts.find((x) => x.instructionId === 1)!;
    expect(one).toMatchObject({ verdict: "skipped", reason: "Never read the logo" });
    expect(r.coverage!.verdicts.find((x) => x.instructionId === 3)!.verdict).toBe("unclear");
  });

  it("reports API errors clearly", async () => {
    const dir = setup();
    const failing = { id: "mock", chat: async () => { throw new Error("Anthropic rejected the API key."); } };
    const { suite } = parseTestFile(TESTS);
    const r = await runTest({ skill: parseSkill(SKILL), test: suite!.tests[0]!, baseDir: dir, model: { provider: failing, model: "x" } });
    expect(r).toMatchObject({ status: "error", error: "Anthropic rejected the API key." });
  });

  it("can be cancelled", async () => {
    const dir = setup();
    const ac = new AbortController();
    ac.abort();
    const { suite } = parseTestFile(TESTS);
    const r = await runTest({ skill: parseSkill(SKILL), test: suite!.tests[0]!, baseDir: dir, model: { provider: modelUnderTest(), model: "x" }, signal: ac.signal });
    expect(r.status).toBe("cancelled");
  });

  it("errors on a missing input file", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "ss-empty-"));
    const { suite } = parseTestFile(TESTS);
    const r = await runTest({ skill: parseSkill(SKILL), test: suite!.tests[0]!, baseDir: dir, model: { provider: modelUnderTest(), model: "x" } });
    expect(r.error).toMatch(/Input file not found: logo.png/);
  });
});

describe("runSuite", () => {
  it("repeats tests and reports pass rate and follow rate", async () => {
    const dir = setup();
    const { suite } = parseTestFile(TESTS.replace("tests:", "repeat: 2\ntests:"));
    let n = 0;
    // Second run forgets the total.
    const model = new MockProvider((_req, i) => {
      if (i % 2 === 0) return { toolCalls: [{ id: `t${i}`, name: "write_file", input: { path: "invoice.pdf", content: "x" } }] };
      return { text: n++ === 0 ? "Total $150" : "Done" };
    });
    const out = await runSuite({ suite: suite!, skill: parseSkill(SKILL), baseDir: dir, model: { provider: model, model: "x" }, judge: { provider: judge(), model: "y" } });
    expect(out[0]!.runs).toHaveLength(2);
    expect(out[0]!.passRate).toBe(0.5);
    expect(out[0]!.status).toBe("failed");
    expect(out[0]!.followRates!.find((f) => f.instructionId === 2)!.rate).toBe(1);

    const d = diffRuns(out[0]!.runs[0]!, out[0]!.runs[1]!);
    expect(d.assertionChanges).toEqual([{ label: "contains: $150", before: true, after: false }]);
  });
});

describe("sandbox and model routing", () => {
  it("confines paths to the workspace", () => {
    expect(() => safePath("/tmp/w", "../etc/passwd")).toThrow(/outside/);
    expect(safePath("/tmp/w", "a/b.txt")).toBe(path.resolve("/tmp/w/a/b.txt"));
  });
  it("routes models to providers", () => {
    expect(resolveModel("claude-sonnet-5-5")).toEqual({ provider: "anthropic", model: "claude-sonnet-5-5" });
    expect(resolveModel("gpt-5")).toEqual({ provider: "openai", model: "gpt-5" });
    expect(resolveModel("ollama:llama3.2")).toEqual({ provider: "ollama", model: "llama3.2" });
    expect(() => resolveModel("mystery-model")).toThrow(/Prefix it/);
  });
});
