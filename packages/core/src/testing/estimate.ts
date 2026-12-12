import type { SkillDocument } from "../parser.js";
import { estimateTokens } from "../tokens.js";
import { costUsd } from "../providers/pricing.js";
import type { TestSuite } from "./testfile.js";

export interface CostEstimate {
  runs: number;
  inputTokens: number;
  outputTokens: number;
  /** undefined when a model has no known price. */
  usd?: number;
}

/**
 * F-24: rough cost before a run. Assumes three model turns per test (the skill
 * is resent each turn), 1,500 output tokens per run, one judge call per judge
 * assertion and one coverage call per run.
 */
export function estimateSuiteCost(skill: SkillDocument, suite: TestSuite, model: string, judgeModel?: string, coverage = true, only?: string[]): CostEstimate {
  let input = 0;
  let output = 0;
  let judgeIn = 0;
  let judgeOut = 0;
  let runs = 0;
  for (const t of suite.tests) {
    if (only && !only.includes(t.name)) continue;
    const n = t.repeat ?? suite.repeat;
    runs += n;
    const perTurn = skill.tokens + estimateTokens(t.prompt) + 600;
    input += n * perTurn * 3;
    output += n * 1500;
    if (judgeModel) {
      const judges = t.expect.filter((a) => a.type === "judge").length;
      judgeIn += n * judges * 3000;
      judgeOut += n * judges * 150;
      if (coverage) {
        judgeIn += n * (skill.tokens + 3000);
        judgeOut += n * skill.instructions.length * 40;
      }
    }
  }
  const main = costUsd(model, input, output);
  const judge = judgeModel ? costUsd(judgeModel, judgeIn, judgeOut) : 0;
  return { runs, inputTokens: input + judgeIn, outputTokens: output + judgeOut, usd: main === undefined || judge === undefined ? undefined : main + judge };
}
