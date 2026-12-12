import { describe, expect, it } from "vitest";
import { lintFixture } from "../helpers.js";

describe("weak-description", () => {
  it("passes a good skill", () => expect(lintFixture("weak-description", "good")).toEqual([]));
  it("warns on short descriptions without a when-to-use clause and shows an example", () => {
    const issues = lintFixture("weak-description", "bad");
    expect(issues).toHaveLength(2);
    expect(issues.some((i) => /only 16 characters/.test(i.message))).toBe(true);
    expect(issues.some((i) => /when-to-use clause/.test(i.message))).toBe(true);
    expect(issues.every((i) => i.message.includes("Good example"))).toBe(true);
  });
});
