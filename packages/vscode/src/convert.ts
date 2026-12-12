import * as vscode from "vscode";
import type { Range as CoreRange, Severity, TextEdit as CoreEdit } from "@skillscope/core";

export function toRange(r: CoreRange): vscode.Range {
  return new vscode.Range(r.start.line, r.start.column, r.end.line, r.end.column);
}

export function toSeverity(s: Severity): vscode.DiagnosticSeverity {
  switch (s) {
    case "error":
      return vscode.DiagnosticSeverity.Error;
    case "warning":
      return vscode.DiagnosticSeverity.Warning;
    case "info":
      return vscode.DiagnosticSeverity.Information;
    default:
      return vscode.DiagnosticSeverity.Hint;
  }
}

export function toEdit(e: CoreEdit): vscode.TextEdit {
  return new vscode.TextEdit(toRange(e.range), e.newText);
}

export function isSkillDocument(doc: vscode.TextDocument): boolean {
  return doc.languageId === "skill-md" || /(^|[\\/])SKILL\.md$/i.test(doc.fileName);
}
