import * as vscode from "vscode";
import type { RunDiff, TestRunResult } from "@skillscope/core";

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const STYLE = `
body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); padding: 0 16px 32px; }
h1 { font-size: 1.3em; } h2 { font-size: 1.1em; margin-top: 1.6em; }
.meta { color: var(--vscode-descriptionForeground); }
.entry { border-left: 3px solid var(--vscode-panel-border); padding: 4px 12px; margin: 8px 0; }
.entry.user { border-color: var(--vscode-charts-blue); }
.entry.assistant { border-color: var(--vscode-charts-purple); }
.entry.tool { border-color: var(--vscode-charts-orange); }
.entry.flash { background: var(--vscode-editor-findMatchHighlightBackground); }
.role { font-weight: 600; font-size: .85em; text-transform: uppercase; }
pre { white-space: pre-wrap; word-break: break-word; background: var(--vscode-textCodeBlock-background); padding: 8px; border-radius: 4px; }
table { border-collapse: collapse; width: 100%; }
td, th { text-align: left; padding: 4px 8px; border-bottom: 1px solid var(--vscode-panel-border); vertical-align: top; }
.v { font-weight: 600; white-space: nowrap; }
.followed { color: var(--vscode-testing-iconPassed); } .skipped { color: var(--vscode-testing-iconFailed); }
.not_applicable, .unclear { color: var(--vscode-descriptionForeground); }
.pass { color: var(--vscode-testing-iconPassed); } .fail { color: var(--vscode-testing-iconFailed); }
a { cursor: pointer; }
`;

const SCRIPT = `
const vscode = acquireVsCodeApi();
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-entry],[data-line]');
  if (!t) return;
  if (t.dataset.entry !== undefined) {
    const el = document.getElementById('entry-' + t.dataset.entry);
    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1500); }
  }
  if (t.dataset.line !== undefined) vscode.postMessage({ type: 'reveal', line: Number(t.dataset.line) });
});
window.addEventListener('message', (e) => { if (e.data.type === 'focus') document.querySelector('[data-entry="' + e.data.entry + '"]')?.click(); });
`;

function page(title: string, body: string, nonce: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';">
<title>${esc(title)}</title><style>${STYLE}</style></head><body>${body}<script nonce="${nonce}">${SCRIPT}</script></body></html>`;
}

/** F-27: shows the full conversation and tool calls of a run; click a verdict to jump to its transcript entry. */
export function showTranscript(run: TestRunResult, focusEntry?: number | null): void {
  const panel = vscode.window.createWebviewPanel("skillscope.transcript", `Run: ${run.testName} #${run.attempt}`, vscode.ViewColumn.Beside, { enableScripts: true });
  const nonce = Math.random().toString(36).slice(2);
  const cov = run.coverage;
  const verdictRows = (cov?.verdicts ?? [])
    .map(
      (v) =>
        `<tr><td><a data-line="${v.line}">L${v.line + 1}</a></td><td class="v ${v.verdict}">${v.verdict.replace("_", " ")}</td><td>${esc(v.text)}</td><td>${esc(v.reason)}${
          v.evidence !== undefined ? ` <a data-entry="${v.evidence}">[entry ${v.evidence}]</a>` : ""
        }${v.source === "deterministic" ? " <em>(deterministic)</em>" : ""}</td></tr>`,
    )
    .join("");
  const assertions = run.assertions
    .map((a) => `<tr><td class="${a.pass ? "pass" : "fail"}">${a.pass ? "PASS" : "FAIL"}</td><td>${esc(a.label)}</td><td>${esc(a.message)}</td></tr>`)
    .join("");
  const entries = run.transcript
    .map((e) => {
      const calls = (e.toolCalls ?? []).map((c) => `<pre>→ ${esc(c.name)}(${esc(JSON.stringify(c.input, null, 2))})</pre>`).join("");
      return `<div class="entry ${e.role}" id="entry-${e.index}"><div class="role">[${e.index}] ${e.role}${e.toolName ? ` · ${esc(e.toolName)}` : ""}${e.isError ? " · error" : ""}</div>${
        e.content ? `<pre>${esc(e.content)}</pre>` : ""
      }${calls}</div>`;
    })
    .join("");
  const cost = run.costUsd !== undefined ? ` · $${run.costUsd.toFixed(4)}` : "";
  const body = `<h1>${esc(run.testName)} <span class="meta">run ${run.attempt}</span></h1>
<p class="meta">${esc(run.status.toUpperCase())} · ${esc(run.model)}${run.judgeModel ? ` judged by ${esc(run.judgeModel)}` : ""} · ${(run.durationMs / 1000).toFixed(1)} s · ${run.usage.inputTokens + run.judgeUsage.inputTokens} in / ${run.usage.outputTokens + run.judgeUsage.outputTokens} out tokens${cost}</p>
${run.error ? `<p class="fail">${esc(run.error)}</p>` : ""}
<p>Files created: ${run.filesCreated.length ? run.filesCreated.map(esc).join(", ") : "none"}</p>
<h2>Assertions</h2><table>${assertions || "<tr><td>None</td></tr>"}</table>
${cov ? `<h2>Instruction coverage: ${cov.percent ?? "n/a"}%</h2><p class="meta">${cov.counts.followed} followed, ${cov.counts.skipped} skipped, ${cov.counts.not_applicable} not applicable, ${cov.counts.unclear} unclear. Verdicts are a strong signal, not proof; each shows its reason.</p><table><tr><th>Line</th><th>Verdict</th><th>Instruction</th><th>Reason</th></tr>${verdictRows}</table>` : ""}
<h2>Transcript</h2>${entries}`;
  panel.webview.html = page(`Run ${run.testName}`, body, nonce);
  panel.webview.onDidReceiveMessage(async (m: { type: string; line: number }) => {
    if (m.type === "reveal" && run.skillPath) await vscode.commands.executeCommand("skillscope.revealLine", vscode.Uri.file(run.skillPath), m.line);
  });
  if (focusEntry !== undefined && focusEntry !== null) setTimeout(() => void panel.webview.postMessage({ type: "focus", entry: focusEntry }), 300);
}

/** F-28: instructions whose verdict changed between two runs. */
export function showRunDiff(diff: RunDiff, a: TestRunResult, b: TestRunResult): void {
  const panel = vscode.window.createWebviewPanel("skillscope.diff", `Run diff: ${a.testName}`, vscode.ViewColumn.Beside, { enableScripts: true });
  const nonce = Math.random().toString(36).slice(2);
  const rows = diff.changed
    .map((c) => `<tr><td><a data-line="${c.line}">L${c.line + 1}</a></td><td class="v ${c.before}">${c.before}</td><td class="v ${c.after}">${c.after}</td><td>${esc(c.text)}</td></tr>`)
    .join("");
  const arows = diff.assertionChanges.map((x) => `<tr><td>${esc(x.label)}</td><td>${x.before === null ? "-" : x.before ? "pass" : "fail"}</td><td>${x.after === null ? "-" : x.after ? "pass" : "fail"}</td></tr>`).join("");
  const body = `<h1>Run diff</h1>
<p class="meta">Before: ${esc(a.testName)} #${a.attempt} (${new Date(a.startedAt).toLocaleString()}), ${a.status}, coverage ${diff.before.coverage ?? "n/a"}%<br>
After: ${esc(b.testName)} #${b.attempt} (${new Date(b.startedAt).toLocaleString()}), ${b.status}, coverage ${diff.after.coverage ?? "n/a"}%</p>
<h2>Instructions whose verdict changed (${diff.changed.length})</h2>
<table><tr><th>Line</th><th>Before</th><th>After</th><th>Instruction</th></tr>${rows || "<tr><td colspan=4>No changes</td></tr>"}</table>
<h2>Assertions that changed (${diff.assertionChanges.length})</h2>
<table><tr><th>Assertion</th><th>Before</th><th>After</th></tr>${arows || "<tr><td colspan=3>No changes</td></tr>"}</table>`;
  panel.webview.html = page("Run diff", body, nonce);
  panel.webview.onDidReceiveMessage(async (m: { type: string; line: number }) => {
    if (m.type === "reveal" && b.skillPath) await vscode.commands.executeCommand("skillscope.revealLine", vscode.Uri.file(b.skillPath), m.line);
  });
}
