import { describe, expect, it } from "vitest";
import { judgeExpectation, extractJson, MockProvider, JUDGE_PROMPT_VERSION } from "../src/index.js";

describe("judgeExpectation", () => {
  it("returns pass with a reason", async () => {
    const r = await judgeExpectation(new MockProvider(['{"verdict":"pass","reason":"Logo is at the top."}']), "m", "t", "Uses the logo");
    expect(r).toMatchObject({ pass: true, reason: "Logo is at the top." });
  });
  it("returns fail with a reason, reading fenced JSON", async () => {
    const r = await judgeExpectation(new MockProvider(['Here:\n```json\n{"verdict":"FAIL","reason":"No logo."}\n```']), "m", "t", "Uses the logo");
    expect(r).toMatchObject({ pass: false, reason: "No logo." });
    expect(r.malformed).toBeUndefined();
  });
  it("fails safely on malformed replies", async () => {
    const r1 = await judgeExpectation(new MockProvider(["I think it passes"]), "m", "t", "x");
    expect(r1).toMatchObject({ pass: false, malformed: true });
    const r2 = await judgeExpectation(new MockProvider(['{"verdict":"maybe"}']), "m", "t", "x");
    expect(r2).toMatchObject({ pass: false, malformed: true });
  });
  it("has a versioned prompt", () => expect(JUDGE_PROMPT_VERSION).toMatch(/^judge-v\d+$/));
  it("extracts JSON from noisy text", () => expect(extractJson('blah [{"a":1}] blah')).toEqual([{ a: 1 }]));
});
