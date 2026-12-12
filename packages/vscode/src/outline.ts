import * as vscode from "vscode";
import { buildOutline, Node } from "./outlineModel";
import { SkillDocuments } from "./documents";
import { isSkillDocument } from "./convert";

/** F-03: feeds VS Code's Outline view and breadcrumbs. */
export class SkillSymbols implements vscode.DocumentSymbolProvider {
  constructor(private readonly docs: SkillDocuments) {}
  provideDocumentSymbols(document: vscode.TextDocument): vscode.DocumentSymbol[] {
    const toSymbol = (n: Node): vscode.DocumentSymbol => {
      const end = document.lineAt(Math.min(n.endLine, document.lineCount - 1)).range.end;
      const full = new vscode.Range(n.line, 0, end.line, end.character);
      const kind = n.kind === "section" ? vscode.SymbolKind.Namespace : n.kind === "step" ? vscode.SymbolKind.Event : vscode.SymbolKind.Field;
      const sym = new vscode.DocumentSymbol(n.label, n.detail ?? "", kind, full, document.lineAt(n.line).range);
      sym.children = n.children.map(toSymbol);
      return sym;
    };
    return buildOutline(this.docs.get(document)).map(toSymbol);
  }
}

/** F-03: a dedicated Skill Outline tree in the Explorer sidebar; click to jump. */
export class SkillOutlineTree implements vscode.TreeDataProvider<Node>, vscode.Disposable {
  private readonly emitter = new vscode.EventEmitter<Node | undefined>();
  readonly onDidChangeTreeData = this.emitter.event;
  private roots: Node[] = [];
  private uri?: vscode.Uri;
  private timer?: NodeJS.Timeout;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(private readonly docs: SkillDocuments) {
    this.disposables.push(
      vscode.window.onDidChangeActiveTextEditor(() => this.refresh()),
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (e.document.uri.toString() === this.uri?.toString()) {
          clearTimeout(this.timer);
          this.timer = setTimeout(() => this.refresh(), 300);
        }
      }),
    );
    this.refresh();
  }

  refresh(): void {
    const editor = vscode.window.activeTextEditor;
    if (editor && isSkillDocument(editor.document)) {
      this.uri = editor.document.uri;
      this.roots = buildOutline(this.docs.get(editor.document));
      void vscode.commands.executeCommand("setContext", "skillscope.skillOpen", true);
    } else if (!editor) {
      // Keep the last tree while focus is in a panel.
    } else {
      this.roots = [];
      this.uri = undefined;
      void vscode.commands.executeCommand("setContext", "skillscope.skillOpen", false);
    }
    this.emitter.fire(undefined);
  }

  getChildren(node?: Node): Node[] {
    return node ? node.children : this.roots;
  }

  getTreeItem(node: Node): vscode.TreeItem {
    const item = new vscode.TreeItem(node.label, node.children.length ? vscode.TreeItemCollapsibleState.Expanded : vscode.TreeItemCollapsibleState.None);
    item.description = node.detail;
    item.iconPath = new vscode.ThemeIcon(node.kind === "section" ? "symbol-namespace" : node.kind === "step" ? "list-ordered" : "circle-small-filled");
    item.tooltip = `Line ${node.line + 1}`;
    if (this.uri) item.command = { command: "skillscope.revealLine", title: "Go to line", arguments: [this.uri, node.line] };
    return item;
  }

  dispose(): void {
    clearTimeout(this.timer);
    this.emitter.dispose();
    for (const d of this.disposables) d.dispose();
  }
}
