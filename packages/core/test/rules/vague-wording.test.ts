import { describe, expect, it } from "vitest";
import { lint, parseConfig } from "../../src/index.js";
import { lintFixture } from "../helpers.js";

describe("vague-wording", () => {
  it("passes a good skill and ignores code blocks", () => expect(lintFixture("vague-wording", "good")).toEqual([]));
  it("flags weak words with exact ranges and quick fixes, ignoring inline code", () => {
    const issues = lintFixture("vague-wording", "bad");
    expect(issues.map((i) => i.message.match(/"([^"]+)"/)![1])).toEqual(["Try to", "Maybe", "if possible"]);
    const tryTo = issues[0]!;
    expect(tryTo.range).toEqual({ start: { line: 7, column: 2 }, end: { line: 7, column: 8 } });
    expect(tryTo.fixes?.[0]!.edits[0]).toEqual({ range: { start: { line: 7, column: 2 }, end: { line: 7, column: 9 } }, newText: "" });
  });
  it("uses a configured word list", () => {
    const config = parseConfig('rules:\n  vague-wording: { words: ["kinda"] }\n');
    const issues = lint("---\nname: a\ndescription: b\n---\n- Kinda do it.\n- Maybe do it.\n", { only: ["vague-wording"], config });
    expect(issues).toHaveLength(1);
    expect(issues[0]!.message).toContain("Kinda");
  });
});
