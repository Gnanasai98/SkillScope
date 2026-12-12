import { registerRule, getRules } from "../lint/engine.js";
import { frontmatterRequired } from "./frontmatter-required.js";
import { frontmatterName } from "./frontmatter-name.js";
import { frontmatterDescription } from "./frontmatter-description.js";
import { fileSize } from "./file-size.js";
import { sectionSize } from "./section-size.js";
import { duplicateInstructions } from "./duplicate-instructions.js";
import { vagueWording } from "./vague-wording.js";
import { weakDescription } from "./weak-description.js";
import { brokenReference } from "./broken-reference.js";

export const BUILTIN_RULES = [
  frontmatterRequired,
  frontmatterName,
  frontmatterDescription,
  fileSize,
  sectionSize,
  duplicateInstructions,
  vagueWording,
  weakDescription,
  brokenReference,
];

let registered = false;
export function registerBuiltinRules(): void {
  if (registered) return;
  const existing = new Set(getRules().map((r) => r.id));
  for (const r of BUILTIN_RULES) if (!existing.has(r.id)) registerRule(r as never);
  registered = true;
}

export {
  frontmatterRequired,
  frontmatterName,
  frontmatterDescription,
  fileSize,
  sectionSize,
  duplicateInstructions,
  vagueWording,
  weakDescription,
  brokenReference,
};
