import { describe, expect, it } from "vitest";
import { lint, parseConfig } from "../../src/index.js";
import { lintFixture } from "../helpers.js";
import { readFileSync } from "node:fs";
import { fixturePath } from "../helpers.js";

describe("file-size", () => {
  it("passes a good skill", () => expect(lintFixture("file-size", "good")).toEqual([]));
  it("warns over 500 lines and suggests reference files", () => {
    const issues = lintFixture("file-size", "bad");
    expect(issues.some((i) => /lines \(limit 500\)/.test(i.message) && /references\//.test(i.message))).toBe(true);
  });
  it("honours a configured limit", () => {
    const config = parseConfig("rules:\n  file-size: [warning, { maxLines: 2000, maxTokens: 100000 }]\n");
    expect(lint(readFileSync(fixturePath("file-size", "bad"), "utf8"), { only: ["file-size"], config })).toEqual([]);
  });
});
