import { describe, expect, it } from "vitest";
import { lint } from "../../src/index.js";
import { lintFixture } from "../helpers.js";

describe("frontmatter-required", () => {
  it("passes a good skill", () => expect(lintFixture("frontmatter-required", "good")).toEqual([]));
  it("errors on missing description at the frontmatter line", () => {
    const issues = lintFixture("frontmatter-required", "bad");
    expect(issues).toHaveLength(1);
    expect(issues[0]!.severity).toBe("error");
    expect(issues[0]!.message).toContain('"description"');
  });
  it("errors when there is no frontmatter and offers a fix", () => {
    const issues = lint("# Title\n\nText", { only: ["frontmatter-required"] });
    expect(issues[0]!.message).toMatch(/Missing frontmatter/);
    expect(issues[0]!.fixes?.[0]!.title).toBe("Add frontmatter");
  });
  it("reports invalid YAML at its line", () => {
    const issues = lint("---\nname: a\ndescription: [unclosed\n---\n", { only: ["frontmatter-required"] });
    expect(issues[0]!.message).toMatch(/Invalid frontmatter/);
  });
});
