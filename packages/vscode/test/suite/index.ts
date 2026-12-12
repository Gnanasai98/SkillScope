import * as assert from "node:assert/strict";
import * as path from "node:path";
import * as vscode from "vscode";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor<T>(fn: () => T | undefined | Promise<T | undefined>, what: string, ms = 10000): Promise<T> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${what}`);
}

const tests: Array<[string, () => Promise<void>]> = [];
const test = (name: string, fn: () => Promise<void>) => tests.push([name, fn]);

const workspace = () => vscode.workspace.workspaceFolders![0]!.uri.fsPath;
const skillUri = () => vscode.Uri.file(path.join(workspace(), "demo-skill", "SKILL.md"));

test("opening a SKILL.md activates the extension in the skill-md language", async () => {
  const doc = await vscode.workspace.openTextDocument(skillUri());
  await vscode.window.showTextDocument(doc);
  assert.equal(doc.languageId, "skill-md");
  const ext = vscode.extensions.all.find((e) => e.packageJSON.name === "skillscope-vscode")!;
  await waitFor(() => ext.isActive, "activation");
});

test("lint issues appear in the Problems panel with rule codes", async () => {
  const diags = await waitFor(() => {
    const d = vscode.languages.getDiagnostics(skillUri()).filter((x) => x.source === "SkillScope");
    return d.length ? d : undefined;
  }, "diagnostics");
  const codes = new Set(diags.map((d) => String(d.code)));
  assert.ok(codes.has("vague-wording"), `got ${[...codes].join(", ")}`);
  assert.ok(codes.has("duplicate-instructions"));
  assert.ok(codes.has("broken-reference"));
  const dup = diags.find((d) => d.code === "duplicate-instructions" && d.severity === vscode.DiagnosticSeverity.Warning)!;
  assert.equal(dup.relatedInformation?.length, 1);
});

test("quick fixes are offered from the lightbulb", async () => {
  const diag = vscode.languages.getDiagnostics(skillUri()).find((d) => d.code === "vague-wording")!;
  const actions = await vscode.commands.executeCommand<vscode.CodeAction[]>("vscode.executeCodeActionProvider", skillUri(), diag.range, vscode.CodeActionKind.QuickFix.value);
  assert.ok(actions.some((a) => /^(Remove|Replace) "/.test(a.title)), actions.map((a) => a.title).join(", "));
});

test("outline lists headings with steps underneath", async () => {
  const symbols = await vscode.commands.executeCommand<vscode.DocumentSymbol[]>("vscode.executeDocumentSymbolProvider", skillUri());
  assert.equal(symbols[0]!.name, "Demo skill");
  const workflow = symbols[0]!.children.find((s) => s.name === "Workflow")!;
  assert.ok(workflow.children.some((c) => c.name.startsWith("1. ")));
});

test("referenced files are Ctrl+clickable", async () => {
  const links = await vscode.commands.executeCommand<vscode.DocumentLink[]>("vscode.executeLinkProvider", skillUri());
  assert.ok(links.some((l) => l.target?.fsPath.endsWith(path.join("references", "guide.md"))));
});

test("tests appear in the Testing panel under their skill", async () => {
  const ext = vscode.extensions.all.find((e) => e.packageJSON.name === "skillscope-vscode")!;
  const api = ext.exports as { tests: { controller: vscode.TestController } };
  const file = await waitFor(() => {
    let found: vscode.TestItem | undefined;
    api.tests.controller.items.forEach((i) => {
      if (i.children.size) found = i;
    });
    return found;
  }, "test discovery");
  assert.equal(file.label, "demo-skill");
  const names: string[] = [];
  file.children.forEach((c) => names.push(c.label));
  assert.deepEqual(names.sort(), ["says hello", "writes summary"]);
});

export async function run(): Promise<void> {
  const failures: string[] = [];
  for (const [name, fn] of tests) {
    try {
      await fn();
      console.log(`  ✓ ${name}`);
    } catch (err) {
      console.log(`  ✗ ${name}\n    ${(err as Error).message}`);
      failures.push(name);
    }
  }
  console.log(`\n${tests.length - failures.length} passing, ${failures.length} failing`);
  if (failures.length) throw new Error(`${failures.length} extension test(s) failed`);
}
