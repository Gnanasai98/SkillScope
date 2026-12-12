import type { Rule, RuleReport } from "../lint/engine.js";

/** True for links that point at a local file rather than a URL or an anchor. */
export function isLocalTarget(target: string): boolean {
  if (!target || target.startsWith("#")) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return false; // http:, mailto:, file: etc.
  if (target.startsWith("/") || target.startsWith("~")) return false;
  if (target.includes("{") || target.includes("<") || target.includes("*")) return false; // placeholders and globs
  return true;
}

export function stripAnchor(target: string): string {
  return decodeURI(target.split("#")[0]!.split("?")[0]!);
}

/** F-05: flags relative links to files that do not exist. */
export const brokenReference: Rule<{ checkInlineCode: boolean }> = {
  id: "broken-reference",
  description: "Relative links and referenced script or reference paths must exist.",
  defaultSeverity: "error",
  defaultOptions: { checkInlineCode: true },
  feature: "F-05",
  run({ doc, options, fileExists }) {
    if (!fileExists) return [];
    const out: RuleReport[] = [];
    for (const link of doc.links) {
      if (link.kind === "code" && !options.checkInlineCode) continue;
      if (!isLocalTarget(link.target)) continue;
      let path: string;
      try {
        path = stripAnchor(link.target);
      } catch {
        path = link.target;
      }
      if (!path) continue;
      if (!fileExists(path)) {
        out.push({
          message: `Referenced file "${path}" does not exist relative to this skill.`,
          range: link.range,
          // Mentions in inline code are a weaker signal than real links.
          severity: link.kind === "code" ? "warning" : undefined,
        });
      }
    }
    return out;
  },
};
