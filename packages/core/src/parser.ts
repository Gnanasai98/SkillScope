import { unified, type Processor } from "unified";
import remarkParse from "remark-parse";
import remarkFrontmatter from "remark-frontmatter";
import { gfmTable } from "micromark-extension-gfm-table";
import { gfmTableFromMarkdown } from "mdast-util-gfm-table";
import { toString as mdToString } from "mdast-util-to-string";
import { LineCounter, parseDocument, isMap, isScalar, isPair } from "yaml";
import type { Root, RootContent, ListItem, Node, Parent, Link } from "mdast";
import { Range, range } from "./types.js";
import { estimateTokens } from "./tokens.js";

export interface FrontmatterInfo {
  /** Raw YAML between the --- fences. */
  raw: string;
  /** Parsed mapping, or null when the YAML is invalid or not a mapping. */
  data: Record<string, unknown> | null;
  /** Lines of the opening and closing fences (inclusive). */
  startLine: number;
  endLine: number;
  /** Range of each top-level key's value, for precise diagnostics. */
  valueRanges: Record<string, Range>;
  keyRanges: Record<string, Range>;
  error?: { message: string; line: number };
}

export interface Section {
  title: string;
  level: number;
  /** Line of the heading. */
  line: number;
  /** Last line of the section body (inclusive), before the next heading of the same or higher level. */
  endLine: number;
  /** Last line before the next heading of any level. */
  ownEndLine: number;
  tokens: number;
}

export type InstructionKind = "step" | "rule" | "paragraph";

export interface Instruction {
  /** 1-based number, stable for a given file version. */
  id: number;
  kind: InstructionKind;
  text: string;
  line: number;
  endLine: number;
  /** Title of the innermost section, or "" before the first heading. */
  section: string;
  /** For steps, the list number as written. */
  ordinal?: number;
}

export interface LinkRef {
  target: string;
  text: string;
  range: Range;
  kind: "link" | "code";
}

export interface SkillDocument {
  path?: string;
  text: string;
  lines: string[];
  frontmatter?: FrontmatterInfo;
  /** First line after the frontmatter. */
  bodyStartLine: number;
  sections: Section[];
  instructions: Instruction[];
  /** Line spans of fenced and indented code blocks (inclusive). */
  codeBlocks: Array<{ line: number; endLine: number }>;
  links: LinkRef[];
  tokens: number;
}

/**
 * GFM tables only. Full remark-gfm also scans every character for autolink
 * literals, which costs about 20% of parse time and adds nothing for linting.
 */
function remarkTables(this: Processor) {
  const data = this.data();
  (data.micromarkExtensions ??= []).push(gfmTable());
  (data.fromMarkdownExtensions ??= []).push(gfmTableFromMarkdown());
}

const processor = unified().use(remarkParse).use(remarkFrontmatter, ["yaml"]).use(remarkTables);

function startLine(node: Node): number {
  return (node.position?.start.line ?? 1) - 1;
}
function endLine(node: Node): number {
  return (node.position?.end.line ?? 1) - 1;
}

function parseFrontmatter(text: string, lines: string[]): FrontmatterInfo | undefined {
  if (!/^---\s*$/.test(lines[0] ?? "")) return undefined;
  let close = -1;
  for (let i = 1; i < lines.length; i++) {
    if (/^(---|\.\.\.)\s*$/.test(lines[i] ?? "")) {
      close = i;
      break;
    }
  }
  if (close < 0) {
    return {
      raw: "",
      data: null,
      startLine: 0,
      endLine: 0,
      valueRanges: {},
      keyRanges: {},
      error: { message: "Frontmatter is not closed with ---", line: 0 },
    };
  }
  const raw = lines.slice(1, close).join("\n");
  const lineCounter = new LineCounter();
  const doc = parseDocument(raw, { lineCounter, prettyErrors: false });
  const info: FrontmatterInfo = { raw, data: null, startLine: 0, endLine: close, valueRanges: {}, keyRanges: {} };
  const toRange = (r: [number, number, number] | undefined): Range | undefined => {
    if (!r) return undefined;
    const s = lineCounter.linePos(r[0]);
    const e = lineCounter.linePos(r[1]);
    return range(s.line, s.col - 1, e.line, e.col - 1);
  };
  if (doc.errors.length > 0) {
    const err = doc.errors[0]!;
    const pos = lineCounter.linePos(err.pos[0]);
    info.error = { message: err.message.split("\n")[0] ?? "Invalid YAML", line: pos.line };
    return info;
  }
  const contents = doc.contents;
  if (contents && !isMap(contents)) {
    info.error = { message: "Frontmatter must be a YAML mapping (key: value)", line: 1 };
    return info;
  }
  info.data = (doc.toJS() as Record<string, unknown> | null) ?? {};
  if (isMap(contents)) {
    for (const item of contents.items) {
      if (!isPair(item) || !isScalar(item.key)) continue;
      const key = String(item.key.value);
      const kr = toRange(item.key.range ?? undefined);
      if (kr) info.keyRanges[key] = kr;
      const value = item.value as { range?: [number, number, number] } | null;
      const vr = toRange(value?.range ?? undefined) ?? kr;
      if (vr) info.valueRanges[key] = vr;
    }
  }
  return info;
}

const PATH_IN_CODE = /^(?:\.\/)?(?:scripts|references|reference|assets|templates|examples|docs)\/[\w./-]+$/;

export function parseSkill(text: string, path?: string): SkillDocument {
  const normalized = text.replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  const frontmatter = parseFrontmatter(normalized, lines);
  const bodyStartLine = frontmatter && !frontmatter.error?.message.includes("not closed") ? frontmatter.endLine + 1 : 0;
  const tree = processor.parse(normalized) as Root;

  const doc: SkillDocument = {
    path,
    text: normalized,
    lines,
    frontmatter,
    bodyStartLine,
    sections: [],
    instructions: [],
    codeBlocks: [],
    links: [],
    tokens: estimateTokens(normalized),
  };

  // Sections from headings.
  const headings: Array<{ title: string; level: number; line: number }> = [];
  for (const node of tree.children) {
    if (node.type === "heading") {
      headings.push({ title: mdToString(node).trim(), level: node.depth, line: startLine(node) });
    }
  }
  const lastLine = lines.length - 1;
  headings.forEach((h, i) => {
    let end = lastLine;
    for (let j = i + 1; j < headings.length; j++) {
      if (headings[j]!.level <= h.level) {
        end = headings[j]!.line - 1;
        break;
      }
    }
    const next = headings[i + 1];
    const ownEnd = next ? next.line - 1 : lastLine;
    const body = lines.slice(h.line, ownEnd + 1).join("\n");
    doc.sections.push({ title: h.title, level: h.level, line: h.line, endLine: trimEnd(lines, h.line, end), ownEndLine: trimEnd(lines, h.line, ownEnd), tokens: estimateTokens(body) });
  });

  const sectionAt = (line: number): string => {
    let title = "";
    for (const h of headings) {
      if (h.line <= line) title = h.title;
      else break;
    }
    return title;
  };

  // Walk the tree for instructions, code blocks and links.
  let nextId = 1;
  const push = (kind: InstructionKind, textValue: string, s: number, e: number, ordinal?: number) => {
    const clean = textValue.replace(/\s+/g, " ").trim();
    if (!clean) return;
    doc.instructions.push({ id: nextId++, kind, text: clean, line: s, endLine: e, section: sectionAt(s), ordinal });
  };

  const visitLinks = (node: Node) => {
    if (node.type === "link") {
      const l = node as Link;
      doc.links.push({ target: l.url, text: mdToString(l), range: posRange(node), kind: "link" });
    } else if (node.type === "inlineCode") {
      const value = (node as unknown as { value: string }).value.trim();
      if (PATH_IN_CODE.test(value)) doc.links.push({ target: value, text: value, range: posRange(node), kind: "code" });
    }
    if ("children" in node) for (const c of (node as Parent).children) visitLinks(c);
  };

  const visitBlock = (node: RootContent, inList: boolean) => {
    switch (node.type) {
      case "code":
        doc.codeBlocks.push({ line: startLine(node), endLine: endLine(node) });
        return;
      case "yaml":
      case "heading":
      case "html":
      case "thematicBreak":
      case "definition":
        if (node.type === "heading") visitLinks(node);
        return;
      case "paragraph":
        visitLinks(node);
        if (!inList) push("paragraph", mdToString(node), startLine(node), endLine(node));
        return;
      case "list": {
        let n = node.start ?? 1;
        for (const item of node.children) {
          visitListItem(item, node.ordered ? "step" : "rule", node.ordered ? n : undefined);
          n++;
        }
        return;
      }
      case "blockquote":
        for (const c of node.children) visitBlock(c, inList);
        return;
      case "table":
        visitLinks(node);
        return;
      default:
        if ("children" in node) for (const c of (node as Parent).children as RootContent[]) visitBlock(c, inList);
    }
  };

  const visitListItem = (item: ListItem, kind: InstructionKind, ordinal?: number) => {
    const own: string[] = [];
    let s = startLine(item);
    let e = s;
    const nested: RootContent[] = [];
    for (const c of item.children) {
      if (c.type === "list" || c.type === "code") {
        nested.push(c);
      } else {
        visitLinks(c);
        own.push(mdToString(c));
        e = Math.max(e, endLine(c));
      }
    }
    if (own.length === 0) s = startLine(item);
    push(kind, own.join(" "), s, e, ordinal);
    for (const c of nested) visitBlock(c, true);
  };

  for (const node of tree.children) visitBlock(node, false);
  return doc;
}

function trimEnd(lines: string[], start: number, end: number): number {
  let e = end;
  while (e > start && (lines[e] ?? "").trim() === "") e--;
  return e;
}

function posRange(node: Node): Range {
  const p = node.position;
  if (!p) return range(0, 0, 0, 0);
  return range(p.start.line - 1, p.start.column - 1, p.end.line - 1, p.end.column - 1);
}

/** True when the zero-based line sits inside a code block. */
export function isInCode(doc: SkillDocument, line: number): boolean {
  return doc.codeBlocks.some((b) => line >= b.line && line <= b.endLine);
}

/** The innermost section that contains the line. */
export function sectionAtLine(doc: SkillDocument, line: number): Section | undefined {
  let found: Section | undefined;
  for (const s of doc.sections) {
    if (s.line <= line && line <= s.endLine) {
      if (!found || s.level >= found.level) found = s;
    }
  }
  return found;
}
