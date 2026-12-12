import * as vscode from "vscode";
import * as path from "node:path";
import { estimateSuiteCost, parseSkill, parseTestFile, runTest, summarizeRuns, TestRunResult, TestSuite } from "@skillscope/core";
import { Models } from "./models";
import { RunStore } from "./runStore";
import { CoverageDecorations } from "./gutter";
import { showTranscript } from "./transcript";

const TEST_GLOB = "**/{skill.test.yaml,*.skill.test.yaml}";

interface ItemData {
  kind: "file" | "test";
  file: vscode.Uri;
  testName?: string;
}

/** F-22: skill tests in VS Code's Testing panel, with run and debug buttons per test and per file. */
export class SkillTestController implements vscode.Disposable {
  readonly controller = vscode.tests.createTestController("skillscope", "Skill tests");
  private readonly data = new WeakMap<vscode.TestItem, ItemData>();
  private readonly diagnostics = vscode.languages.createDiagnosticCollection("skillscope-tests");
  private readonly disposables: vscode.Disposable[] = [];

  constructor(
    private readonly models: Models,
    private readonly runs: RunStore,
    private readonly gutter: CoverageDecorations,
  ) {
    this.controller.resolveHandler = async (item) => {
      if (!item) await this.discoverAll();
      else await this.loadFile(this.data.get(item)!.file);
    };
    this.controller.refreshHandler = () => this.discoverAll();
    this.controller.createRunProfile("Run", vscode.TestRunProfileKind.Run, (req, token) => this.run(req, token, false), true);
    // "Debug" runs the same test, then opens the transcript and coverage for each run.
    this.controller.createRunProfile("Debug (open transcript)", vscode.TestRunProfileKind.Debug, (req, token) => this.run(req, token, true), true);

    const watcher = vscode.workspace.createFileSystemWatcher(TEST_GLOB);
    watcher.onDidCreate((u) => this.loadFile(u));
    watcher.onDidChange((u) => this.loadFile(u));
    watcher.onDidDelete((u) => {
      this.controller.items.delete(u.toString());
      this.diagnostics.delete(u);
    });
    this.disposables.push(
      watcher,
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (/(^|[\\/])(skill|[\w.-]+\.skill)\.test\.yaml$/.test(e.document.fileName)) void this.loadFile(e.document.uri, e.document.getText());
      }),
    );
    void this.discoverAll();
  }

  private async discoverAll(): Promise<void> {
    const files = await vscode.workspace.findFiles(TEST_GLOB, "**/node_modules/**");
    await Promise.all(files.map((f) => this.loadFile(f)));
  }

  private async loadFile(uri: vscode.Uri, text?: string): Promise<TestSuite | undefined> {
    const content = text ?? Buffer.from(await vscode.workspace.fs.readFile(uri)).toString("utf8");
    const { suite, errors } = parseTestFile(content);
    // Parser errors show in the Problems panel at their line.
    this.diagnostics.set(
      uri,
      errors.map((e) => {
        const d = new vscode.Diagnostic(new vscode.Range(e.line, 0, e.line, 1000), e.message, vscode.DiagnosticSeverity.Error);
        d.source = "SkillScope";
        return d;
      }),
    );
    const skillLabel = suite ? path.basename(path.dirname(path.resolve(path.dirname(uri.fsPath), suite.skill))) : path.basename(path.dirname(uri.fsPath));
    let fileItem = this.controller.items.get(uri.toString());
    if (!fileItem) {
      fileItem = this.controller.createTestItem(uri.toString(), skillLabel, uri);
      this.controller.items.add(fileItem);
      this.data.set(fileItem, { kind: "file", file: uri });
    }
    fileItem.label = skillLabel;
    fileItem.description = path.basename(uri.fsPath);
    fileItem.error = errors.length ? `${errors.length} problem(s) in the test file: ${errors[0]!.message}` : undefined;
    const children: vscode.TestItem[] = [];
    for (const t of suite?.tests ?? []) {
      const item = this.controller.createTestItem(`${uri.toString()}#${t.name}`, t.name, uri);
      item.range = new vscode.Range(t.line, 0, t.line, 0);
      const repeat = t.repeat ?? suite!.repeat;
      item.description = repeat > 1 ? `×${repeat}` : undefined;
      this.data.set(item, { kind: "test", file: uri, testName: t.name });
      children.push(item);
    }
    fileItem.children.replace(children);
    return suite;
  }

  private async run(request: vscode.TestRunRequest, token: vscode.CancellationToken, openTranscripts: boolean): Promise<void> {
    // Group the requested tests by file.
    const byFile = new Map<string, { file: vscode.Uri; items: vscode.TestItem[] }>();
    const add = (item: vscode.TestItem) => {
      const d = this.data.get(item);
      if (!d) return;
      if (d.kind === "file") item.children.forEach(add);
      else {
        const g = byFile.get(d.file.toString()) ?? { file: d.file, items: [] };
        if (!request.exclude?.includes(item)) g.items.push(item);
        byFile.set(d.file.toString(), g);
      }
    };
    if (request.include) request.include.forEach(add);
    else this.controller.items.forEach(add);

    const run = this.controller.createTestRun(request);
    const ac = new AbortController();
    token.onCancellationRequested(() => ac.abort());
    let totalCost = 0;
    let costKnown = true;
    try {
      for (const { file, items } of byFile.values()) {
        const suite = await this.loadFile(file);
        if (!suite) {
          for (const i of items) run.errored(i, new vscode.TestMessage("The test file has errors; see the Problems panel."));
          continue;
        }
        const baseDir = path.dirname(file.fsPath);
        const skillPath = path.resolve(baseDir, suite.skill);
        let skillText: string;
        try {
          const open = vscode.workspace.textDocuments.find((d) => d.uri.fsPath === skillPath);
          skillText = open ? open.getText() : Buffer.from(await vscode.workspace.fs.readFile(vscode.Uri.file(skillPath))).toString("utf8");
        } catch {
          for (const i of items) run.errored(i, new vscode.TestMessage(`Skill file not found: ${suite.skill}`));
          continue;
        }
        const skill = parseSkill(skillText, skillPath);
        const names = items.map((i) => this.data.get(i)!.testName!);
        const coverage = suite.coverage && vscode.workspace.getConfiguration("skillscope").get<boolean>("tests.coverage", true);
        const judgeName = this.models.judgeModel(suite.judge);

        // F-24: estimate before running and ask above the configured limit.
        const est = estimateSuiteCost(skill, suite, this.models.testModel(suite.model), judgeName, coverage, names);
        const limit = vscode.workspace.getConfiguration("skillscope").get<number>("tests.confirmCostAbove", 0.5);
        const estText = `${est.runs} run(s), about ${(est.inputTokens + est.outputTokens).toLocaleString("en-US")} tokens${est.usd !== undefined ? `, about $${est.usd.toFixed(2)}` : ""}`;
        run.appendOutput(`Estimate for ${path.basename(file.fsPath)}: ${estText}\r\n`);
        if (limit >= 0 && (est.usd === undefined ? limit === 0 : est.usd > limit)) {
          const ok = await vscode.window.showWarningMessage(`Run ${est.runs} skill test run(s)? Estimated cost: ${est.usd !== undefined ? `$${est.usd.toFixed(2)}` : "unknown for this model"}.`, { modal: true }, "Run");
          if (ok !== "Run") {
            for (const i of items) run.skipped(i);
            continue;
          }
        }

        for (const item of items) {
          if (token.isCancellationRequested) {
            run.skipped(item);
            continue;
          }
          const test = suite.tests.find((t) => t.name === this.data.get(item)!.testName);
          if (!test) {
            run.errored(item, new vscode.TestMessage("Test no longer exists in the file."));
            continue;
          }
          run.started(item);
          const results: TestRunResult[] = [];
          try {
            const modelSpec = this.models.testModel(test.model ?? suite.model);
            const model = await this.models.forModel(modelSpec);
            const judge = await this.models.forModel(judgeName).catch(() => undefined);
            const repeat = test.repeat ?? suite.repeat;
            for (let attempt = 1; attempt <= repeat && !token.isCancellationRequested; attempt++) {
              const r = await runTest({
                skill,
                test,
                baseDir,
                model,
                judge,
                coverage,
                attempt,
                signal: ac.signal,
                onProgress: (m) => run.appendOutput(`[${test.name}${repeat > 1 ? ` #${attempt}` : ""}] ${m}\r\n`, undefined, item),
              });
              results.push(r);
              await this.runs.add(r);
              this.gutter.show(r);
              if (r.costUsd === undefined) costKnown = false;
              else totalCost += r.costUsd;
              run.appendOutput(describe(r), undefined, item);
              if (openTranscripts) showTranscript(r);
            }
          } catch (err) {
            run.errored(item, new vscode.TestMessage((err as Error).message));
            continue;
          }
          report(run, item, summarizeRuns(test.name, results), file);
        }
      }
      run.appendOutput(`\r\nTotal cost: ${costKnown ? `$${totalCost.toFixed(4)}` : "unknown (a model has no price on file)"}\r\n`);
    } finally {
      run.end();
    }
  }

  dispose(): void {
    this.controller.dispose();
    this.diagnostics.dispose();
    for (const d of this.disposables) d.dispose();
  }
}

function describe(r: TestRunResult): string {
  const lines = [
    `── ${r.testName} #${r.attempt}: ${r.status.toUpperCase()} in ${(r.durationMs / 1000).toFixed(1)} s`,
    ...r.assertions.map((a) => `   ${a.pass ? "✓" : "✗"} ${a.label}  (${a.message})`),
  ];
  if (r.error) lines.push(`   error: ${r.error}`);
  if (r.coverage) lines.push(`   coverage ${r.coverage.percent ?? "n/a"}%: ${r.coverage.counts.followed} followed, ${r.coverage.counts.skipped} skipped, ${r.coverage.counts.not_applicable} n/a`);
  lines.push(`   tokens ${r.usage.inputTokens + r.judgeUsage.inputTokens} in / ${r.usage.outputTokens + r.judgeUsage.outputTokens} out${r.costUsd !== undefined ? `, $${r.costUsd.toFixed(4)}` : ""}`);
  return lines.join("\r\n") + "\r\n";
}

function report(run: vscode.TestRun, item: vscode.TestItem, s: ReturnType<typeof summarizeRuns>, file: vscode.Uri): void {
  const duration = s.runs.reduce((a, r) => a + r.durationMs, 0);
  if (s.status === "passed") {
    run.passed(item, duration);
    return;
  }
  if (s.status === "error" || s.status === "cancelled") {
    const msg = s.runs.find((r) => r.error)?.error ?? s.status;
    if (s.status === "cancelled") run.skipped(item);
    else run.errored(item, new vscode.TestMessage(msg), duration);
    return;
  }
  const messages: vscode.TestMessage[] = [];
  if (s.runs.length > 1) messages.push(new vscode.TestMessage(`Pass rate ${Math.round(s.passRate * 100)}% (${s.runs.filter((r) => r.status === "passed").length} of ${s.runs.length} runs)`));
  for (const r of s.runs) {
    for (const a of r.assertions.filter((x) => !x.pass)) {
      const m =
        a.expected !== undefined && a.actual !== undefined
          ? vscode.TestMessage.diff(`${s.runs.length > 1 ? `Run ${r.attempt}: ` : ""}${a.label}: ${a.message}`, a.expected, a.actual)
          : new vscode.TestMessage(`${s.runs.length > 1 ? `Run ${r.attempt}: ` : ""}${a.label}: ${a.message}`);
      m.location = new vscode.Location(file, new vscode.Position(a.line, 0));
      messages.push(m);
    }
    if (r.error) messages.push(new vscode.TestMessage(`Run ${r.attempt}: ${r.error}`));
  }
  run.failed(item, messages, duration);
}
