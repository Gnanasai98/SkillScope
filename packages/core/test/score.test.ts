import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { lint, parseSkill, structureScore } from "../src/index.js";
import { fixturePath } from "./helpers.js";

describe("structureScore", () => {
  it("scores a clean skill high and a messy one lower", () => {
    const good = parseSkill(readFileSync(fixturePath("vague-wording", "good"), "utf8"));
    const bad = parseSkill(readFileSync(fixturePath("duplicate-instructions", "bad"), "utf8") + "\n- Maybe try to do it if possible.\n");
    const g = structureScore(good, lint(good));
    const b = structureScore(bad, lint(bad));
    expect(g.score).toBeGreaterThanOrEqual(90);
    expect(b.score).toBeLessThan(g.score);
    expect(g.parts.reduce((a, p) => a + p.max, 0)).toBe(100);
  });
});
