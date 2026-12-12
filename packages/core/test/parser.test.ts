import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parseSkill, sectionAtLine, isInCode } from "../src/index.js";
import { fixturePath } from "./helpers.js";

describe("parseSkill", () => {
  const doc = parseSkill(readFileSync(fixturePath("vague-wording", "good"), "utf8"));
  it("reads frontmatter with value ranges", () => {
    expect(doc.frontmatter?.data?.name).toBe("pdf-tools");
    expect(doc.frontmatter?.endLine).toBe(3);
    expect(doc.bodyStartLine).toBe(4);
  });
  it("builds sections with line ranges", () => {
    expect(doc.sections.map((s) => [s.title, s.level, s.line])).toEqual([
      ["PDF tools", 1, 5],
      ["Workflow", 2, 7],
      ["Rules", 2, 13],
    ]);
    expect(sectionAtLine(doc, 9)?.title).toBe("Workflow");
  });
  it("numbers steps, rules and paragraphs, skipping code", () => {
    expect(doc.instructions.map((i) => [i.id, i.kind, i.line])).toEqual([
      [1, "step", 9],
      [2, "step", 10],
      [3, "step", 11],
      [4, "rule", 15],
      [5, "rule", 16],
      [6, "paragraph", 18],
    ]);
    expect(doc.instructions[0]!.ordinal).toBe(1);
    expect(doc.instructions[0]!.section).toBe("Workflow");
    expect(isInCode(doc, 21)).toBe(true);
  });
  it("collects links and path-like inline code", () => {
    expect(doc.links.map((l) => [l.kind, l.target])).toEqual([
      ["code", "scripts/extract.py"],
      ["link", "references/forms.md"],
    ]);
  });
  it("handles nested lists as separate instructions", () => {
    const d = parseSkill("1. Do A\n   - detail one\n   - detail two\n2. Do B\n");
    expect(d.instructions.map((i) => [i.kind, i.text])).toEqual([
      ["step", "Do A"],
      ["rule", "detail one"],
      ["rule", "detail two"],
      ["step", "Do B"],
    ]);
  });
  it("handles CRLF and files without frontmatter", () => {
    const d = parseSkill("# T\r\n\r\n- one rule here\r\n");
    expect(d.frontmatter).toBeUndefined();
    expect(d.instructions[0]!.line).toBe(2);
  });
});
