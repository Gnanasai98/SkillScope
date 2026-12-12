import { describe, expect, it, afterEach } from "vitest";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { MockProvider, ChatRequest } from "@skillscope/core";
import { main, registryFromEnv, setTestRegistry, parseArgs } from "../src/cli.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const examples = path.resolve(here, "../../../examples");

function io() {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, io: { out: (s: string) => out.push(s), err: (s: string) => err.push(s), cwd: examples, env: {} } };
}

afterEach(() => setTestRegistry(undefined));

describe("skillscope lint", () => {
  it("lints the examples; only warnings, so exit 0", async () => {
    const t = io();
    const code = await main(["lint"], t.io);
    expect(t.err).toEqual([]);
    expect(code).toBe(0);
    expect(t.out.join("\n")).toMatch(/commit-message-writer\/SKILL\.md/);
    expect(t.out.join("\n")).toMatch(/Vague wording "Try to"/);
  });
  it("fails with --max-warnings 0", async () => {
    expect(await main(["lint", "--max-warnings", "0"], io().io)).toBe(1);
  });
  it("prints JSON, JUnit and GitHub annotations", async () => {
    const j = io();
    await main(["lint", "--format", "json", "commit-message-writer"], j.io);
    expect(JSON.parse(j.out.join("\n")).warnings).toBeGreaterThan(0);
    const x = io();
    await main(["lint", "--format", "junit"], x.io);
    expect(x.out.join("")).toContain("<testsuites>");
    const g = io();
    await main(["lint", "--format", "github", "commit-message-writer"], g.io);
    expect(g.out[0]).toMatch(/^::warning file=commit-message-writer\/SKILL\.md,line=\d+/);
  });
  it("exits 2 on bad usage", async () => {
    expect(await main(["lint", "--format", "xml"], io().io)).toBe(2);
    expect(await main(["lint", "nope"], io().io)).toBe(2);
    expect(parseArgs(["test", "--only", "a", "--only", "b"]).only).toEqual(["a", "b"]);
  });
});

describe("skillscope test", () => {
  it("runs tests with a mock model and shows skipped instructions", async () => {
    const model = new MockProvider((req: ChatRequest, i: number) => {
      if (req.system?.includes("audit whether")) return '[{"id":1,"verdict":"followed","reason":"Read it"},{"id":7,"verdict":"skipped","reason":"No Risks section"}]';
      if (req.system?.includes("grade the output")) return '{"verdict":"pass","reason":"Marco owns release notes"}';
      if (i === 0) return { toolCalls: [{ id: "a", name: "read_file", input: { path: "standup.txt" } }] };
      if (i === 1) return { toolCalls: [{ id: "b", name: "write_file", input: { path: "summary.md", content: "# Summary" } }] };
      return '```json\n[{"owner":"Marco","task":"Release notes","due":"Friday"},{"owner":"Lee","task":"Check listing","due":null}]\n```';
    });
    setTestRegistry(registryFromEnv({}, model));
    const t = io();
    const code = await main(["test", "meeting-notes", "--model", "mock", "--judge", "mock"], t.io);
    const text = t.out.join("\n");
    expect(t.err).toEqual([]);
    expect(text).toMatch(/✓ summary and action items/);
    expect(text).toMatch(/skipped L\d+: Add a Risks section/);
    expect(code).toBe(0);
  });
  it("reports a missing API key clearly", async () => {
    const t = io();
    const code = await main(["test", "meeting-notes"], t.io);
    expect(code).toBe(2);
    expect(t.err.join("\n")).toMatch(/No Anthropic API key set/);
  });
  it("writes JUnit", async () => {
    setTestRegistry(registryFromEnv({}, new MockProvider(["no tools used"])));
    const t = io();
    const code = await main(["test", "commit-message-writer", "--model", "mock", "--judge", "mock", "--format", "junit", "--no-coverage"], t.io);
    expect(code).toBe(1);
    expect(t.out.join("")).toMatch(/<testsuite name="commit-message-writer\/skill.test.yaml" tests="2" failures="2"/);
  });
});

describe("skillscope lint --stdin-filename", () => {
  it("lints unsaved editor content", async () => {
    const t = io();
    const code = await main(["lint", "--format", "json", "--stdin-filename", "x/SKILL.md"], { ...t.io, readStdin: () => "---\nname: Bad Name\ndescription: x\n---\n- Maybe do it.\n" });
    const json = JSON.parse(t.out.join("\n"));
    expect(code).toBe(1);
    expect(json.files[0].file).toBe("x/SKILL.md");
    expect(json.files[0].issues.map((i: { ruleId: string }) => i.ruleId)).toContain("vague-wording");
  });
});
