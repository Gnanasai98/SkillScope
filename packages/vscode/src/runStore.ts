import * as vscode from "vscode";
import type { TestRunResult } from "@skillscope/core";

/** Keeps runs in memory and, when enabled, saves each one with its transcript under .skillscope/runs/. */
export class RunStore {
  private readonly recent: TestRunResult[] = [];
  private readonly emitter = new vscode.EventEmitter<TestRunResult>();
  readonly onDidAdd = this.emitter.event;

  async add(run: TestRunResult): Promise<void> {
    this.recent.unshift(run);
    if (this.recent.length > 50) this.recent.pop();
    this.emitter.fire(run);
    if (!vscode.workspace.getConfiguration("skillscope").get<boolean>("tests.saveRuns", true)) return;
    const dir = this.dir(run.skillPath);
    if (!dir) return;
    await vscode.workspace.fs.createDirectory(dir);
    await vscode.workspace.fs.writeFile(vscode.Uri.joinPath(dir, `${run.id}.json`), Buffer.from(JSON.stringify(run, null, 2), "utf8"));
  }

  last(skillPath?: string): TestRunResult | undefined {
    return this.recent.find((r) => !skillPath || r.skillPath === skillPath);
  }

  private dir(skillPath?: string): vscode.Uri | undefined {
    const folder = skillPath ? vscode.workspace.getWorkspaceFolder(vscode.Uri.file(skillPath)) : vscode.workspace.workspaceFolders?.[0];
    return folder ? vscode.Uri.joinPath(folder.uri, ".skillscope", "runs") : undefined;
  }

  /** In-memory runs plus saved ones, newest first. */
  async all(): Promise<TestRunResult[]> {
    const seen = new Set(this.recent.map((r) => r.id));
    const out = [...this.recent];
    for (const folder of vscode.workspace.workspaceFolders ?? []) {
      const dir = vscode.Uri.joinPath(folder.uri, ".skillscope", "runs");
      let entries: [string, vscode.FileType][] = [];
      try {
        entries = await vscode.workspace.fs.readDirectory(dir);
      } catch {
        continue;
      }
      for (const [name] of entries.filter(([n]) => n.endsWith(".json")).slice(-200)) {
        if (seen.has(name.replace(/\.json$/, ""))) continue;
        try {
          const run = JSON.parse(Buffer.from(await vscode.workspace.fs.readFile(vscode.Uri.joinPath(dir, name))).toString("utf8")) as TestRunResult;
          out.push(run);
          seen.add(run.id);
        } catch {
          /* skip unreadable files */
        }
      }
    }
    return out.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }
}
