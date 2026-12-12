import { describe, expect, it } from "vitest";
import { similarity, normalizeInstruction } from "../../src/rules/duplicate-instructions.js";
import { lintFixture } from "../helpers.js";

describe("duplicate-instructions", () => {
  it("passes a good skill", () => expect(lintFixture("duplicate-instructions", "good")).toEqual([]));
  it("flags exact duplicates as warnings linked to the first copy, near duplicates as info", () => {
    const issues = lintFixture("duplicate-instructions", "bad");
    const exact = issues.find((i) => i.severity === "warning")!;
    expect(exact.message).toMatch(/same as line 8/);
    expect(exact.related?.[0]!.range.start.line).toBe(7);
    expect(exact.fixes?.[0]!.title).toBe("Remove duplicate instruction");
    const near = issues.find((i) => i.severity === "info")!;
    expect(near.message).toMatch(/Near-duplicate/);
  });
  it("scores identical text 1 and unrelated text near 0", () => {
    const a = normalizeInstruction("Always cite the page number.");
    expect(similarity(a, a)).toBe(1);
    expect(similarity(a, normalizeInstruction("Write tests for every function you add."))).toBeLessThan(0.2);
  });
});
