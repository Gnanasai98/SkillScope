import { describe, expect, it } from "vitest";
import { lint, parseSkill } from "../src/index.js";

describe("lint performance", () => {
  it("parses and lints a 2,000-line skill in under 300 ms", () => {
    const parts = ["---", "name: big-skill", "description: A large skill. Use when testing performance.", "---", ""];
    // Shaped like a real long skill: headings, prose, numbered steps, bullets and code, about 30 to 50 characters a line.
    for (let s = 0; s < 85; s++) {
      parts.push(`## Section ${s}`, "", `Use this part for task type ${s}.`, "");
      for (let i = 1; i <= 8; i++) parts.push(`${i}. Check item ${i * 7 + s} and log step ${i}.`);
      parts.push("");
      for (let i = 0; i < 6; i++) parts.push(`- Maybe keep rule ${s}-${i} in mind.`);
      parts.push("", "```bash", `run --task ${s}`, "```", "");
    }
    const text = parts.join("\n");
    expect(text.split("\n").length).toBeGreaterThanOrEqual(2000);
    lint(parseSkill(text)); // warm up the JIT, as a long-running editor would be
    const t0 = performance.now();
    lint(parseSkill(text));
    expect(performance.now() - t0).toBeLessThan(300);
  });

  it("handles 2,000 near-identical instructions without quadratic blow-up", () => {
    const lines = ["# Big", ""];
    for (let i = 0; i < 2000; i++) lines.push(`- In section ${i % 40}, rule ${i}: always check item ${i * 7} before you continue with step ${i}.`);
    const doc = parseSkill(lines.join("\n"));
    const t0 = performance.now();
    lint(doc, { only: ["duplicate-instructions"] });
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});
