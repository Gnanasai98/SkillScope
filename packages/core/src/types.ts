/** Zero-based line and column. */
export interface Position {
  line: number;
  column: number;
}

export interface Range {
  start: Position;
  end: Position;
}

export type Severity = "error" | "warning" | "info" | "hint";

export function range(startLine: number, startCol: number, endLine: number, endCol: number): Range {
  return { start: { line: startLine, column: startCol }, end: { line: endLine, column: endCol } };
}

export function lineRange(doc: { lines: string[] }, line: number, endLine = line): Range {
  const last = doc.lines[endLine] ?? "";
  return range(line, 0, endLine, last.length);
}

export interface TextEdit {
  range: Range;
  newText: string;
}
