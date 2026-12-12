import * as vscode from "vscode";
import { createHash } from "node:crypto";
import { Contradiction, diffRuns, findContradictions, structureScore, TestRunResult } from "@skillscope/core";
import { SkillDocuments } from "./documents";
import { LintController } from "./diagnostics";
import { SkillCodeActions } from "./codeActions";
import { SkillOutlineTree, SkillSymbols } from "./outline";
import { SkillStatusBar } from "./statusBar";
import { SkillLinks } from "./links";
import { newSkill, splitSection } from "./refactor";
import { Models } from "./models";
import { RunStore } from "./runStore";
import { CoverageDecorations } from "./gutter";
import { SkillTestController } from "./testing";
import { showRunDiff, showTranscript } from "./transcript";
import { isSkillDocument } from "./convert";

const SELECTOR: vscode.DocumentSelector = [{ language: "skill-md" }, { pattern: "**/SKILL.md" }];

export function activate(context: vscode.ExtensionContext) {
  const docs = new SkillDocuments();
  const lint = new LintController(docs);
  const models = new Models(context.secrets);
  const runs = new RunStore();
  const gutter = new CoverageDecorations();
  const tests = new SkillTestController(models, runs, gutter);
  const outline = new SkillOutlineTree(docs);
  const status = new SkillStatusBar(docs, lint);
  const aiDiagnostics = vscode.languages.createDiagnosticCollection("skillscope-ai");
  const contradictionCache = new Map<string, Contradiction[]>();

  context.subscriptions.push(
    lint,
    models,
    gutter,
    tests,
    outline,
    status,
    aiDiagnostics,
    vscode.window.registerTreeDataProvider("skillscope.outline", outline),
    vscode.languages.registerCodeActionsProvider(SELECTOR, new SkillCodeActions(lint, docs), { providedCodeActionKinds: SkillCodeActions.kinds }),
    vscode.languages.registerDocumentSymbolProvider(SELECTOR, new SkillSymbols(docs), { label: "SkillScope" }),
    vscode.languages.registerDocumentLinkProvider(SELECTOR, new SkillLinks(docs)),
    vscode.languages.registerHoverProvider(SELECTOR, gutter),

    vscode.commands.registerCommand("skillscope.setApiKey", () => models.setKey()),
    vscode.commands.registerCommand("skillscope.clearApiKey", () => models.clearKey()),
    vscode.commands.registerCommand("skillscope.pickModel", () => models.pick()),
    vscode.commands.registerCommand("skillscope.newSkill", (folder?: vscode.Uri) => newSkill(folder)),
    vscode.commands.registerCommand("skillscope.splitSection", (uri?: vscode.Uri, line?: number) => splitSection(docs, uri, line)),
    vscode.commands.registerCommand("skillscope.clearHighlights", () => gutter.clear()),
    vscode.commands.registerCommand("skillscope.revealLine", async (uri: vscode.Uri, line: number) => {
      const editor = await vscode.window.showTextDocument(uri, { viewColumn: vscode.ViewColumn.One, preserveFocus: false });
      const pos = new vscode.Position(line, 0);
      editor.selection = new vscode.Selection(pos, pos);
      editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    }),

    vscode.commands.registerCommand("skillscope.showScore", async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor || !isSkillDocument(editor.document)) return;
      const s = structureScore(docs.get(editor.document), lint.issues.get(editor.document.uri.toString()) ?? []);
      await vscode.window.showQuickPick(
        s.parts.map((p) => ({ label: `${p.name}: ${p.score}/${p.max}`, detail: p.notes.join(" · ") })),
        { title: `Structure score ${s.score}/100`, placeHolder: "Breakdown (length, duplicates, clarity, modularity, frontmatter)" },
      );
    }),

    vscode.commands.registerCommand("skillscope.showTranscript", async (runId?: string, entry?: number | null) => {
      const all = await runs.all();
      let run: TestRunResult | undefined = runId ? all.find((r) => r.id === runId) : undefined;
      if (!run) {
        const pick = await vscode.window.showQuickPick(
          all.map((r) => ({ label: `${r.testName} #${r.attempt}`, description: `${r.status} · ${new Date(r.startedAt).toLocaleString()}`, run: r })),
          { title: "Open run transcript" },
        );
        run = pick?.run;
      }
      if (run) showTranscript(run, entry);
    }),

    vscode.commands.registerCommand("skillscope.diffRuns", async () => {
      const all = await runs.all();
      if (all.length < 2) {
        void vscode.window.showInformationMessage("Run a test at least twice to compare runs.");
        return;
      }
      const items = all.map((r) => ({ label: `${r.testName} #${r.attempt}`, description: `${r.status} · coverage ${r.coverage?.percent ?? "n/a"}% · ${new Date(r.startedAt).toLocaleString()}`, run: r }));
      const before = await vscode.window.showQuickPick(items, { title: "Compare runs: pick the BEFORE run" });
      if (!before) return;
      const after = await vscode.window.showQuickPick(
        items.filter((i) => i.run.id !== before.run.id),
        { title: "Compare runs: pick the AFTER run" },
      );
      if (!after) return;
      showRunDiff(diffRuns(before.run, after.run), before.run, after.run);
      // Side-by-side output diff.
      const left = await vscode.workspace.openTextDocument({ content: before.run.output, language: "markdown" });
      const right = await vscode.workspace.openTextDocument({ content: after.run.output, language: "markdown" });
      await vscode.commands.executeCommand("vscode.diff", left.uri, right.uri, `Output: ${before.label} ↔ ${after.label}`);
    }),

    vscode.commands.registerCommand("skillscope.findContradictions", async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor || !isSkillDocument(editor.document)) return;
      const document = editor.document;
      const doc = docs.get(document);
      const hash = createHash("sha256").update(doc.text).digest("hex");
      let pairs = contradictionCache.get(hash);
      if (!pairs) {
        try {
          const judge = await models.forModel(models.judgeModel());
          pairs = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: "SkillScope: looking for conflicting instructions…", cancellable: true }, async (_p, token) => {
            const ac = new AbortController();
            token.onCancellationRequested(() => ac.abort());
            return (await findContradictions(doc, judge, ac.signal)).pairs;
          });
          contradictionCache.clear(); // cached until the file changes
          contradictionCache.set(hash, pairs);
        } catch (err) {
          void vscode.window.showErrorMessage((err as Error).message);
          return;
        }
      }
      const diags = pairs.flatMap((p) =>
        [p.a, p.b].map((x, i) => {
          const other = i === 0 ? p.b : p.a;
          const d = new vscode.Diagnostic(document.lineAt(x.line).range, `Conflicts with line ${other.line + 1}: ${p.reason}`, vscode.DiagnosticSeverity.Warning);
          d.source = "SkillScope AI";
          d.code = "contradiction";
          d.relatedInformation = [new vscode.DiagnosticRelatedInformation(new vscode.Location(document.uri, document.lineAt(other.line).range), other.text)];
          return d;
        }),
      );
      aiDiagnostics.set(document.uri, diags);
      if (!pairs.length) {
        void vscode.window.showInformationMessage("No conflicting instructions found.");
        return;
      }
      const pick = await vscode.window.showQuickPick(
        pairs.map((p) => ({ label: `L${p.a.line + 1} ↔ L${p.b.line + 1}`, detail: p.reason, line: p.a.line })),
        { title: `${pairs.length} conflicting pair(s)` },
      );
      if (pick) await vscode.commands.executeCommand("skillscope.revealLine", document.uri, pick.line);
    }),

    vscode.commands.registerCommand("skillscope.exactTokens", async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor || !isSkillDocument(editor.document)) return;
      try {
        const spec = models.testModel().startsWith("claude-") ? models.testModel() : "claude-sonnet-5-5";
        const { provider, model } = await models.forModel(spec);
        if (!provider.countTokens) throw new Error("This provider has no token counting endpoint.");
        const exact = await provider.countTokens(editor.document.getText(), model);
        const est = docs.get(editor.document).tokens;
        void vscode.window.showInformationMessage(`Exact: ${exact.toLocaleString("en-US")} tokens for ${model} (estimate ${est.toLocaleString("en-US")}, ${(((est - exact) / exact) * 100).toFixed(1)}% off).`);
      } catch (err) {
        void vscode.window.showErrorMessage((err as Error).message);
      }
    }),

    vscode.workspace.onDidChangeTextDocument((e) => {
      if (aiDiagnostics.has(e.document.uri) && e.contentChanges.length) aiDiagnostics.delete(e.document.uri);
    }),
  );

  return { lint, tests, runs };
}

export function deactivate() {}
