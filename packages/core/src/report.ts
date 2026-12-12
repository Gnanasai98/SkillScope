import type { LintIssue } from "./lint/engine.js";
import type { TestSummary } from "./testing/runner.js";

function xml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** JUnit XML for lint results: one testcase per file, failures per error/warning. */
export function lintToJUnit(results: Array<{ file: string; issues: LintIssue[] }>): string {
  const cases = results.map(({ file, issues }) => {
    const bad = issues.filter((i) => i.severity === "error" || i.severity === "warning");
    const failures = bad
      .map((i) => `      <failure type="${i.ruleId}" message="${xml(i.message.split("\n")[0]!)}">${xml(`${file}:${i.range.start.line + 1}:${i.range.start.column + 1} ${i.severity} ${i.message}`)}</failure>`)
      .join("\n");
    return `    <testcase classname="skillscope.lint" name="${xml(file)}">${failures ? `\n${failures}\n    ` : ""}</testcase>`;
  });
  const failures = results.filter((r) => r.issues.some((i) => i.severity === "error" || i.severity === "warning")).length;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites>\n  <testsuite name="skillscope lint" tests="${results.length}" failures="${failures}">\n${cases.join("\n")}\n  </testsuite>\n</testsuites>\n`;
}

/** JUnit XML for test results. */
export function testsToJUnit(suites: Array<{ file: string; summaries: TestSummary[] }>): string {
  const blocks = suites.map(({ file, summaries }) => {
    const cases = summaries.map((s) => {
      const time = (s.runs.reduce((a, r) => a + r.durationMs, 0) / 1000).toFixed(2);
      let body = "";
      if (s.status === "error") body = `<error message="${xml(s.runs.find((r) => r.error)?.error ?? "error")}"/>`;
      else if (s.status !== "passed") {
        const fails = s.runs.flatMap((r) => r.assertions.filter((a) => !a.pass).map((a) => `run ${r.attempt}: ${a.label} - ${a.message}`));
        body = `<failure message="pass rate ${Math.round(s.passRate * 100)}%">${xml(fails.join("\n"))}</failure>`;
      }
      return `    <testcase classname="${xml(file)}" name="${xml(s.testName)}" time="${time}">${body}</testcase>`;
    });
    const failures = summaries.filter((s) => s.status === "failed").length;
    const errors = summaries.filter((s) => s.status === "error").length;
    return `  <testsuite name="${xml(file)}" tests="${summaries.length}" failures="${failures}" errors="${errors}">\n${cases.join("\n")}\n  </testsuite>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites>\n${blocks.join("\n")}\n</testsuites>\n`;
}
