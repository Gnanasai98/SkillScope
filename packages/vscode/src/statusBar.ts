import * as vscode from "vscode";
import { sectionAtLine, structureScore } from "@skillscope/core";
import { SkillDocuments } from "./documents";
import { LintController } from "./diagnostics";
import { isSkillDocument } from "./convert";

/** F-04 token and line counter, F-16 structure score and F-32 active model. */
export class SkillStatusBar implements vscode.Disposable {
  private readonly size = vscode.window.createStatusBarItem("skillscope.size", vscode.StatusBarAlignment.Right, 100);
  private readonly score = vscode.window.createStatusBarItem("skillscope.score", vscode.StatusBarAlignment.Right, 99);
  private readonly model = vscode.window.createStatusBarItem("skillscope.model", vscode.StatusBarAlignment.Right, 98);
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly docs: SkillDocuments,
    private readonly lint: LintController,
  ) {
    this.size.name = "SkillScope size";
    this.score.name = "SkillScope structure score";
    this.score.command = "skillscope.showScore";
    this.model.name = "SkillScope model";
    this.model.command = "skillscope.pickModel";
    this.disposables.push(
      vscode.window.onDidChangeActiveTextEditor(() => this.update()),
      vscode.window.onDidChangeTextEditorSelection(() => this.update()),
      lint.onDidLint(() => this.update()),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration("skillscope.model")) this.update();
      }),
    );
    this.update();
  }

  update(): void {
    const editor = vscode.window.activeTextEditor;
    if (!editor || !isSkillDocument(editor.document)) {
      this.size.hide();
      this.score.hide();
      this.model.hide();
      return;
    }
    const doc = this.docs.get(editor.document);
    const fmt = (n: number) => n.toLocaleString("en-US");
    this.size.text = `$(file-text) ${fmt(doc.lines.length)} lines · ~${fmt(doc.tokens)} tokens`;
    const section = sectionAtLine(doc, editor.selection.active.line);
    const md = new vscode.MarkdownString(undefined, true);
    md.appendMarkdown(`**SKILL.md size**\n\n- File: ${fmt(doc.lines.length)} lines, about ${fmt(doc.tokens)} tokens\n`);
    if (section) {
      md.appendMarkdown(`- Current section **${escapeMd(section.title)}**: ${fmt(section.endLine - section.line + 1)} lines, about ${fmt(section.tokens)} tokens (own text)\n`);
    }
    md.appendMarkdown(`- ${doc.instructions.length} instructions in ${doc.sections.length} sections\n\n_Estimated. Run "SkillScope: Count Tokens Exactly" for the Anthropic count._`);
    this.size.tooltip = md;
    this.size.show();

    const issues = this.lint.issues.get(editor.document.uri.toString()) ?? [];
    const s = structureScore(doc, issues);
    this.score.text = `$(pulse) ${s.score}/100`;
    this.score.tooltip = `Structure score: ${s.parts.map((p) => `${p.name} ${p.score}/${p.max}`).join(", ")}. Click for details.`;
    this.score.backgroundColor = s.score < 50 ? new vscode.ThemeColor("statusBarItem.warningBackground") : undefined;
    this.score.show();

    const cfg = vscode.workspace.getConfiguration("skillscope");
    this.model.text = `$(hubot) ${cfg.get<string>("model.test")}`;
    this.model.tooltip = `Test model: ${cfg.get<string>("model.test")}\nJudge model: ${cfg.get<string>("model.judge")}\nClick to change.`;
    this.model.show();
  }

  dispose(): void {
    this.size.dispose();
    this.score.dispose();
    this.model.dispose();
    for (const d of this.disposables) d.dispose();
  }
}

function escapeMd(s: string): string {
  return s.replace(/[\\`*_{}[\]()#+\-.!|]/g, "\\$&");
}
