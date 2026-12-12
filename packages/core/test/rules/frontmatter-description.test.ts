import { describe, expect, it } from "vitest";
import { lintFixture } from "../helpers.js";

describe("frontmatter-description", () => {
  it("passes a good skill", () => expect(lintFixture("frontmatter-description", "good")).toEqual([]));
  it("warns when the description is too long", () => {
    const issues = lintFixture("frontmatter-description", "bad");
    expect(issues).toHaveLength(1);
    expect(issues[0]!.severity).toBe("warning");
    expect(issues[0]!.range.start.line).toBe(2);
  });
});
