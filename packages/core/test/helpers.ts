import { readFileSync } from "node:fs";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { lint, parseSkill, fileExistsNear } from "../src/index.js";

const here = path.dirname(fileURLToPath(import.meta.url));

export function fixturePath(rule: string, name: "good" | "bad"): string {
  return path.join(here, "fixtures", rule, `${name}.md`);
}

export function lintFixture(rule: string, name: "good" | "bad") {
  const p = fixturePath(rule, name);
  const doc = parseSkill(readFileSync(p, "utf8"), p);
  return lint(doc, { only: [rule], fileExists: fileExistsNear(p) });
}
