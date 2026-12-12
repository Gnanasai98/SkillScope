import { describe, expect, it } from "vitest";
import { lint, parseSkill } from "../src/index.js";

describe("lint performance", () => {
  it("parses and lints a 2,000-line skill in under 300 ms", () => {
    const parts = ["---", "name: big-skill", "description: A large skill. Use when testing performance.", "---", "", "| Input | Output |", "|---|---|", "| a | b |", ""];
    // Shaped like a real long skill: headings, prose, numbered steps, bullets, a table and code, about 30 to 50 characters a line.
    for (let s = 0; s < 84; s++) {
      parts.push(`## Section ${s}`, "", `Use this part for task type ${s}.`, "");
      for (let i = 1; i <= 8; i++) parts.push(`${i}. Check item ${i * 7 + s} and log step ${i}.`);
      parts.push("");
      for (let i = 0; i < 6; i++) parts.push(`- Maybe keep rule ${s}-${i} in mind.`);
      parts.push("", "```bash", `run --task ${s}`, "```", "");
    }
    const text = parts.join("\n");
    expect(text.split("\n").length).toBeGreaterThanOrEqual(2000);
    // An editor lints in a warm, long-running process. Warm up the JIT, then take
    // the best of three runs so a busy CI machine's scheduling noise is not measured.
    lint(parseSkill(text));
    const times: number[] = [];
    for (let i = 0; i < 3; i++) {
      const t0 = performance.now();
      lint(parseSkill(text));
      times.push(performance.now() - t0);
    }
    const best = Math.min(...times);
    console.log(`2,000-line lint: best ${best.toFixed(0)} ms of ${times.map((t) => t.toFixed(0)).join(", ")}`);
    expect(best).toBeLessThan(300);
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
