import { describe, expect, it } from "vitest";
import { lint, lintToJUnit, summarizeRuns, testsToJUnit, TestRunResult } from "../src/index.js";

describe("JUnit output", () => {
  it("writes lint failures", () => {
    const xml = lintToJUnit([{ file: "a&b/SKILL.md", issues: lint("# no frontmatter\n") }]);
    expect(xml).toContain('<testsuite name="skillscope lint" tests="1" failures="1">');
    expect(xml).toContain("a&amp;b/SKILL.md");
  });
  it("writes test results", () => {
    const run = { testName: "t", attempt: 1, status: "failed", durationMs: 1500, assertions: [{ label: "contains: x", pass: false, message: "missing" }] } as unknown as TestRunResult;
    const xml = testsToJUnit([{ file: "skill.test.yaml", summaries: [summarizeRuns("t", [run])] }]);
    expect(xml).toContain('failures="1"');
    expect(xml).toContain("run 1: contains: x - missing");
    expect(xml).toContain('time="1.50"');
  });
});
