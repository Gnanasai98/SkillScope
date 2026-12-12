import * as vscode from "vscode";
import * as path from "node:path";
import { sectionAtLine, slug } from "@skillscope/core";
import { SkillDocuments } from "./documents";

/**
 * F-15: moves a section into references/<slug>.md and leaves a link behind.
 * Done as one WorkspaceEdit, so a single Undo restores the original.
 */
export async function splitSection(docs: SkillDocuments, uri?: vscode.Uri, line?: number): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  const document = uri ? await vscode.workspace.openTextDocument(uri) : editor?.document;
  if (!document || document.uri.scheme !== "file") {
    void vscode.window.showWarningMessage("Open a saved SKILL.md to move a section.");
    return;
  }
  const doc = docs.get(document);
  const at = line ?? editor?.selection.active.line ?? 0;
  const section = sectionAtLine(doc, at);
  if (!section) {
    void vscode.window.showWarningMessage("Put the cursor inside a section (under a heading) to move it.");
    return;
  }
  const name = await vscode.window.showInputBox({
    title: "Move section to reference file",
    prompt: "File name under references/",
    value: `${slug(section.title)}.md`,
    validateInput: (v) => (/^[\w.-]+\.md$/.test(v) ? undefined : "Use a simple file name ending in .md"),
  });
  if (!name) return;
  const target = vscode.Uri.file(path.join(path.dirname(document.uri.fsPath), "references", name));
  try {
    await vscode.workspace.fs.stat(target);
    void vscode.window.showErrorMessage(`references/${name} already exists.`);
    return;
  } catch {
    /* does not exist: good */
  }
  const bodyStart = section.line + 1;
  const lastLine = section.endLine;
  const body = document.getText(new vscode.Range(bodyStart, 0, lastLine, document.lineAt(lastLine).text.length)).replace(/^\n+/, "");
  const content = `# ${section.title}\n\n${body.trimEnd()}\n`;
  const edit = new vscode.WorkspaceEdit();
  edit.createFile(target, { ignoreIfExists: false, contents: Buffer.from(content, "utf8") });
  const replaceRange = new vscode.Range(bodyStart, 0, lastLine, document.lineAt(lastLine).text.length);
  edit.replace(document.uri, replaceRange, `\nRead [references/${name}](references/${name}) for ${section.title.toLowerCase()}.`);
  if (await vscode.workspace.applyEdit(edit)) {
    void vscode.window.showInformationMessage(`Moved "${section.title}" to references/${name}. Undo (Ctrl+Z) restores it.`);
  }
}

/** F-06: scaffolds a skill folder with SKILL.md and skill.test.yaml. */
export async function newSkill(folder?: vscode.Uri): Promise<void> {
  const base = folder ?? vscode.workspace.workspaceFolders?.[0]?.uri;
  if (!base) {
    void vscode.window.showWarningMessage("Open a folder first.");
    return;
  }
  const name = await vscode.window.showInputBox({
    title: "New skill",
    prompt: "Skill name (lowercase letters, numbers and hyphens)",
    validateInput: (v) => (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v) && v.length <= 64 ? undefined : "Use lowercase letters, numbers and single hyphens, up to 64 characters"),
  });
  if (!name) return;
  const dir = vscode.Uri.joinPath(base, name);
  const skill = `---
name: ${name}
description: Describe what this skill does. Use when the user asks to ...
---

# ${name
    .split("-")
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(" ")}

## Workflow

1. First step.
2. Second step.
3. Save the result as \`output.md\`.

## Rules

- Always ...
- Never ...
`;
  const tests = `skill: ./SKILL.md
tests:
  - name: happy path
    prompt: "Describe a typical request here"
    expect:
      - file_created: "output.md"
      - judge: "Follows the workflow steps in order"
`;
  const edit = new vscode.WorkspaceEdit();
  edit.createFile(vscode.Uri.joinPath(dir, "SKILL.md"), { contents: Buffer.from(skill, "utf8") });
  edit.createFile(vscode.Uri.joinPath(dir, "skill.test.yaml"), { contents: Buffer.from(tests, "utf8") });
  if (await vscode.workspace.applyEdit(edit)) {
    await vscode.window.showTextDocument(vscode.Uri.joinPath(dir, "SKILL.md"));
  }
}
