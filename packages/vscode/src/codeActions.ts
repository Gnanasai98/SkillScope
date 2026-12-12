import * as vscode from "vscode";
import { LintController } from "./diagnostics";
import { toEdit, toRange } from "./convert";
import { SkillDocuments } from "./documents";
import { sectionAtLine } from "@skillscope/core";

/** F-13: lightbulb quick fixes from lint issues, plus the move-section refactor. */
export class SkillCodeActions implements vscode.CodeActionProvider {
  static readonly kinds = [vscode.CodeActionKind.QuickFix, vscode.CodeActionKind.RefactorMove];

  constructor(
    private readonly lint: LintController,
    private readonly docs: SkillDocuments,
  ) {}

  provideCodeActions(document: vscode.TextDocument, range: vscode.Range | vscode.Selection, context: vscode.CodeActionContext): vscode.CodeAction[] {
    const actions: vscode.CodeAction[] = [];
    const issues = this.lint.issues.get(document.uri.toString()) ?? [];
    for (const diag of context.diagnostics) {
      if (diag.source !== "SkillScope") continue;
      const issue = issues.find((i) => i.ruleId === diag.code && toRange(i.range).isEqual(diag.range) && i.message === diag.message);
      for (const fix of issue?.fixes ?? []) {
        const action = new vscode.CodeAction(fix.title, vscode.CodeActionKind.QuickFix);
        action.diagnostics = [diag];
        action.isPreferred = fix.preferred;
        action.edit = new vscode.WorkspaceEdit();
        action.edit.set(document.uri, fix.edits.map(toEdit));
        actions.push(action);
      }
      if (diag.code === "section-size" || diag.code === "file-size") {
        const action = new vscode.CodeAction("Move this section to a reference file", vscode.CodeActionKind.QuickFix);
        action.diagnostics = [diag];
        action.command = { command: "skillscope.splitSection", title: "Move section", arguments: [document.uri, diag.range.start.line] };
        actions.push(action);
      }
    }
    // Refactor available anywhere inside a section.
    const section = sectionAtLine(this.docs.get(document), range.start.line);
    if (section) {
      const action = new vscode.CodeAction(`Move section "${section.title}" to a reference file`, vscode.CodeActionKind.RefactorMove);
      action.command = { command: "skillscope.splitSection", title: "Move section", arguments: [document.uri, section.line] };
      actions.push(action);
    }
    return actions;
  }
}
