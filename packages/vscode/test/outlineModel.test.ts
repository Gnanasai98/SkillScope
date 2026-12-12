import { describe, expect, it } from "vitest";
import { parseSkill } from "@skillscope/core";
import { buildOutline } from "../src/outlineModel";

describe("buildOutline", () => {
  it("nests sections and puts steps and rules under their own section", () => {
    const doc = parseSkill("# Top\n\nIntro.\n\n## Steps\n\n1. One\n2. Two\n\n## Rules\n\n- Never guess.\n\n### Sub\n\n- Deep rule.\n");
    const tree = buildOutline(doc);
    expect(tree).toHaveLength(1);
    const [steps, rules] = tree[0]!.children;
    expect(steps!.children.map((c) => c.label)).toEqual(["1. One", "2. Two"]);
    expect(rules!.children.map((c) => c.label)).toEqual(["Never guess.", "Sub"]);
    expect(rules!.children[1]!.children[0]!.label).toBe("Deep rule.");
  });
});
