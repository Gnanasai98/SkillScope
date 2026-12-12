import type { Instruction, Section, SkillDocument } from "@skillscope/core";

export interface Node {
  label: string;
  kind: "section" | "step" | "rule";
  line: number;
  endLine: number;
  detail?: string;
  children: Node[];
}

/** Builds the heading tree with numbered steps and rules under their section. */
export function buildOutline(doc: SkillDocument): Node[] {
  const roots: Node[] = [];
  const stack: Array<{ level: number; node: Node }> = [];
  const sectionNodes: Array<{ section: Section; node: Node }> = [];
  for (const s of doc.sections) {
    const node: Node = { label: s.title || "(untitled)", kind: "section", line: s.line, endLine: s.endLine, detail: `${s.tokens} tokens`, children: [] };
    while (stack.length && stack[stack.length - 1]!.level >= s.level) stack.pop();
    (stack.length ? stack[stack.length - 1]!.node.children : roots).push(node);
    stack.push({ level: s.level, node });
    sectionNodes.push({ section: s, node });
  }
  const owner = (ins: Instruction): Node[] => {
    let found: Node[] = roots;
    for (const { section, node } of sectionNodes) if (section.line <= ins.line && ins.line <= section.ownEndLine) found = node.children;
    return found;
  };
  for (const ins of doc.instructions) {
    if (ins.kind === "paragraph") continue;
    const text = ins.text.length > 70 ? `${ins.text.slice(0, 69)}…` : ins.text;
    owner(ins).push({ label: ins.kind === "step" ? `${ins.ordinal ?? ""}. ${text}` : text, kind: ins.kind, line: ins.line, endLine: ins.endLine, children: [] });
  }
  const sort = (nodes: Node[]) => {
    nodes.sort((a, b) => a.line - b.line);
    nodes.forEach((n) => sort(n.children));
  };
  sort(roots);
  return roots;
}

