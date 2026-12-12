import * as vscode from "vscode";
import type { InstructionVerdict, TestRunResult, Verdict } from "@skillscope/core";

const COLORS: Record<Verdict, string> = { followed: "#3fb950", skipped: "#f85149", not_applicable: "#8b949e", unclear: "#d29922" };
const LABEL: Record<Verdict, string> = { followed: "Followed", skipped: "Skipped", not_applicable: "Not applicable", unclear: "Unclear" };

function icon(color: string): vscode.Uri {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect x="5" y="1" width="5" height="14" rx="2" fill="${color}"/></svg>`;
  return vscode.Uri.parse(`data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`);
}

/** F-26: green, red and grey gutter marks per instruction, with the verdict reason on hover. */
export class CoverageDecorations implements vscode.HoverProvider, vscode.Disposable {
  private readonly types: Record<Verdict, vscode.TextEditorDecorationType>;
  /** skill file path -> verdicts and the run they came from */
  private readonly byFile = new Map<string, { run: TestRunResult; verdicts: InstructionVerdict[] }>();
  private readonly disposables: vscode.Disposable[] = [];

  constructor() {
    const make = (v: Verdict) =>
      vscode.window.createTextEditorDecorationType({
        gutterIconPath: icon(COLORS[v]),
        gutterIconSize: "contain",
        overviewRulerColor: COLORS[v],
        overviewRulerLane: vscode.OverviewRulerLane.Left,
        isWholeLine: true,
      });
    this.types = { followed: make("followed"), skipped: make("skipped"), not_applicable: make("not_applicable"), unclear: make("unclear") };
    this.disposables.push(vscode.window.onDidChangeVisibleTextEditors(() => this.paintAll()));
  }

  show(run: TestRunResult): void {
    if (!run.skillPath || !run.coverage) return;
    this.byFile.set(run.skillPath, { run, verdicts: run.coverage.verdicts });
    this.paintAll();
  }

  clear(): void {
    this.byFile.clear();
    this.paintAll();
  }

  private paintAll(): void {
    for (const editor of vscode.window.visibleTextEditors) {
      const entry = this.byFile.get(editor.document.uri.fsPath);
      for (const v of Object.keys(this.types) as Verdict[]) {
        const ranges = (entry?.verdicts ?? [])
          .filter((x) => x.verdict === v && x.line < editor.document.lineCount)
          .map((x) => new vscode.Range(x.line, 0, Math.min(x.endLine, editor.document.lineCount - 1), 0));
        editor.setDecorations(this.types[v], ranges);
      }
    }
  }

  provideHover(document: vscode.TextDocument, position: vscode.Position): vscode.Hover | undefined {
    const entry = this.byFile.get(document.uri.fsPath);
    const v = entry?.verdicts.find((x) => position.line >= x.line && position.line <= x.endLine);
    if (!entry || !v) return undefined;
    const md = new vscode.MarkdownString(undefined, true);
    md.isTrusted = { enabledCommands: ["skillscope.showTranscript"] };
    md.appendMarkdown(`**${LABEL[v.verdict]}** (instruction ${v.instructionId}, ${v.source === "deterministic" ? "deterministic check" : "judge"})\n\n`);
    md.appendText(v.reason);
    const args = encodeURIComponent(JSON.stringify([entry.run.id, v.evidence ?? null]));
    md.appendMarkdown(`\n\n_From run_ \`${entry.run.testName}\` #${entry.run.attempt}, ${new Date(entry.run.startedAt).toLocaleString()} · [Open transcript](command:skillscope.showTranscript?${args})`);
    return new vscode.Hover(md);
  }

  dispose(): void {
    for (const t of Object.values(this.types)) t.dispose();
    for (const d of this.disposables) d.dispose();
  }
}
