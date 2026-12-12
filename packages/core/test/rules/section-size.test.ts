import { describe, expect, it } from "vitest";
import { lintFixture } from "../helpers.js";

describe("section-size", () => {
  it("passes a good skill", () => expect(lintFixture("section-size", "good")).toEqual([]));
  it("flags only the long section, not its parent", () => {
    const issues = lintFixture("section-size", "bad");
    expect(issues).toHaveLength(1);
    expect(issues[0]!.message).toContain('"Long section"');
    expect(issues[0]!.message).toContain("references/long-section.md");
  });
});
