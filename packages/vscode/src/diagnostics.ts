import * as vscode from "vscode";
import * as path from "node:path";
import { fileExistsNear, lint, LintIssue, loadConfigFor } from "@skillscope/core";
import { SkillDocuments } from "./documents";
import { isSkillDocument, toRange, toSeverity } from "./convert";

/** F-07: runs the rule engine and shows results as squiggles and in the Problems panel. */
export class LintController implements vscode.Disposable {
  readonly collection = vscode.languages.createDiagnosticCollection("skillscope");
  private readonly configDiagnostics = vscode.languages.createDiagnosticCollection("skillscope-config");
  /** Latest issues per document, for quick fixes and the structure score. */
  readonly issues = new Map<string, LintIssue[]>();
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly disposables: vscode.Disposable[] = [];
  private readonly emitter = new vscode.EventEmitter<vscode.TextDocument>();
  readonly onDidLint = this.emitter.event;

  constructor(private readonly docs: SkillDocuments) {
    this.disposables.push(
      vscode.workspace.onDidOpenTextDocument((d) => this.lintNow(d)),
      vscode.workspace.onDidSaveTextDocument((d) => {
        if (/\.skillscoperc(\.(json|ya?ml))?$/.test(d.fileName)) this.lintAll();
        else this.lintNow(d);
      }),
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (vscode.workspace.getConfiguration("skillscope").get<boolean>("lint.onType", true)) this.lintSoon(e.document);
      }),
      vscode.workspace.onDidCloseTextDocument((d) => {
        this.collection.delete(d.uri);
        this.issues.delete(d.uri.toString());
        this.docs.forget(d);
      }),
    );
    this.lintAll();
  }

  lintAll(): void {
    for (const d of vscode.workspace.textDocuments) this.lintNow(d);
  }

  private lintSoon(document: vscode.TextDocument): void {
    if (!isSkillDocument(document)) return;
    const key = document.uri.toString();
    clearTimeout(this.timers.get(key));
    this.timers.set(
      key,
      setTimeout(() => this.lintNow(document), 250),
    );
  }

  lintNow(document: vscode.TextDocument): void {
    if (!isSkillDocument(document) || document.isClosed) return;
    const doc = this.docs.get(document);
    const isFile = document.uri.scheme === "file";
    const folder = vscode.workspace.getWorkspaceFolder(document.uri)?.uri.fsPath;
    const loaded = isFile ? loadConfigFor(document.uri.fsPath, folder) : undefined;
    if (loaded?.file) {
      const uri = vscode.Uri.file(loaded.file);
      if (loaded.error) {
        const line = Math.max(0, loaded.error.line);
        this.configDiagnostics.set(uri, [new vscode.Diagnostic(new vscode.Range(line, 0, line, 1000), `Invalid SkillScope config: ${loaded.error.message}`, vscode.DiagnosticSeverity.Error)]);
      } else this.configDiagnostics.delete(uri);
    }
    const issues = lint(doc, { config: loaded?.config, fileExists: isFile ? fileExistsNear(document.uri.fsPath) : undefined });
    this.issues.set(document.uri.toString(), issues);
    this.collection.set(document.uri, issues.map((i) => toDiagnostic(document.uri, i)));
    this.emitter.fire(document);
  }

  dispose(): void {
    for (const t of this.timers.values()) clearTimeout(t);
    this.collection.dispose();
    this.configDiagnostics.dispose();
    this.emitter.dispose();
    for (const d of this.disposables) d.dispose();
  }
}

export function toDiagnostic(uri: vscode.Uri, issue: LintIssue): vscode.Diagnostic {
  const d = new vscode.Diagnostic(toRange(issue.range), issue.message, toSeverity(issue.severity));
  d.source = "SkillScope";
  d.code = issue.ruleId;
  if (issue.related?.length) {
    d.relatedInformation = issue.related.map((r) => new vscode.DiagnosticRelatedInformation(new vscode.Location(uri, toRange(r.range)), r.message));
  }
  return d;
}

export function relativeToFolder(uri: vscode.Uri): string {
  const folder = vscode.workspace.getWorkspaceFolder(uri);
  return folder ? path.relative(folder.uri.fsPath, uri.fsPath) : uri.fsPath;
}
