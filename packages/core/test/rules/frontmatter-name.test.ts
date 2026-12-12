import { describe, expect, it } from "vitest";
import { lintFixture } from "../helpers.js";

describe("frontmatter-name", () => {
  it("passes a good skill", () => expect(lintFixture("frontmatter-name", "good")).toEqual([]));
  it("flags invalid characters and reserved words on the name line", () => {
    const issues = lintFixture("frontmatter-name", "bad");
    const messages = issues.map((i) => i.message).join("\n");
    expect(messages).toMatch(/lowercase letters/);
    expect(messages).toMatch(/reserved word "claude"/);
    expect(issues.every((i) => i.range.start.line === 1 && i.severity === "error")).toBe(true);
    expect(issues.find((i) => i.fixes)?.fixes?.[0]!.edits[0]!.newText).toBe("pdf-tools-for-claude");
  });
});
