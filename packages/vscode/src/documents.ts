import * as vscode from "vscode";
import { parseSkill, SkillDocument } from "@skillscope/core";

/** Parses each open SKILL.md once per version and shares the result between features. */
export class SkillDocuments {
  private readonly cache = new Map<string, { version: number; doc: SkillDocument }>();

  get(document: vscode.TextDocument): SkillDocument {
    const key = document.uri.toString();
    const hit = this.cache.get(key);
    if (hit && hit.version === document.version) return hit.doc;
    const doc = parseSkill(document.getText(), document.uri.scheme === "file" ? document.uri.fsPath : undefined);
    this.cache.set(key, { version: document.version, doc });
    return doc;
  }

  forget(document: vscode.TextDocument): void {
    this.cache.delete(document.uri.toString());
  }
}
