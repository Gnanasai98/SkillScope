import { describe, expect, it } from "vitest";
import { lintFixture } from "../helpers.js";

describe("broken-reference", () => {
  it("passes when referenced files exist", () => expect(lintFixture("broken-reference", "good")).toEqual([]));
  it("flags missing links as errors and missing code paths as warnings; ignores URLs and anchors", () => {
    const issues = lintFixture("broken-reference", "bad");
    expect(issues.map((i) => [i.severity, i.message.match(/"([^"]+)"/)![1]])).toEqual([
      ["error", "references/missing.md"],
      ["warning", "scripts/nope.py"],
    ]);
  });
});
