import { describe, expect, it } from "vitest";
import { parseTestFile } from "../src/index.js";

const VALID = `skill: ./SKILL.md
model: claude-sonnet-5-5
judge: claude-haiku-5-5
repeat: 3
tests:
  - name: creates invoice pdf
    prompt: "Make an invoice for Acme, 3 hours at $50"
    files: [./fixtures/logo.png]
    expect:
      - file_created: "*.pdf"
      - contains: "$150"
      - regex: "/total:?\\\\s*\\\\$150/i"
      - not_contains: "TODO"
      - json_schema: { type: object }
      - tool_called: write_file
      - judge: "Uses the company logo at the top"
`;

describe("parseTestFile", () => {
  it("parses the documented example", () => {
    const { suite, errors } = parseTestFile(VALID);
    expect(errors).toEqual([]);
    expect(suite?.repeat).toBe(3);
    expect(suite?.tests[0]!.files).toEqual(["./fixtures/logo.png"]);
    expect(suite?.tests[0]!.expect.map((a) => a.type)).toEqual(["file_created", "contains", "regex", "not_contains", "json_schema", "tool_called", "judge"]);
    expect(suite?.tests[0]!.line).toBe(5);
    const re = suite!.tests[0]!.expect[2]!;
    expect(re.type === "regex" && re.flags).toBe("i");
  });
  it("reports errors with line numbers", () => {
    const { errors } = parseTestFile(`skill: ./SKILL.md
tests:
  - name: a
    prompt: hi
    expect:
      - contains: x
      - smells_like: y
  - name: a
    expect: []
  - prompt: no name
    expect:
      - regex: "/(/"
`);
    expect(errors.map((e) => [e.line, e.message.split(".")[0]])).toEqual([
      [6, 'Unknown assertion "smells_like"'],
      [7, 'Duplicate test name "a"'],
      [7, 'Test "a" needs a "prompt"'],
      [9, 'Test 3 needs a "name"'],
      [11, "Invalid regex: Invalid regular expression: /(/: Unterminated group"],
    ]);
  });
  it("reports YAML syntax errors", () => {
    expect(parseTestFile("tests: [\n").errors[0]!.line).toBeGreaterThanOrEqual(0);
  });
});
