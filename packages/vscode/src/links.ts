import * as vscode from "vscode";
import * as path from "node:path";
import { isLocalTarget, stripAnchor } from "@skillscope/core";
import { SkillDocuments } from "./documents";
import { toRange } from "./convert";

/** F-05: Ctrl+click opens referenced files. Broken paths are flagged by the broken-reference rule. */
export class SkillLinks implements vscode.DocumentLinkProvider {
  constructor(private readonly docs: SkillDocuments) {}
  provideDocumentLinks(document: vscode.TextDocument): vscode.DocumentLink[] {
    if (document.uri.scheme !== "file") return [];
    const dir = path.dirname(document.uri.fsPath);
    const out: vscode.DocumentLink[] = [];
    for (const l of this.docs.get(document).links) {
      if (!isLocalTarget(l.target)) continue;
      let rel: string;
      try {
        rel = stripAnchor(l.target);
      } catch {
        continue;
      }
      const link = new vscode.DocumentLink(toRange(l.range), vscode.Uri.file(path.resolve(dir, rel)));
      link.tooltip = `Open ${rel}`;
      out.push(link);
    }
    return out;
  }
}
