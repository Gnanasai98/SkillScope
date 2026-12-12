import * as vscode from "vscode";
import { ProviderId, ProviderRegistry, resolveModel } from "@skillscope/core";

const SECRET_KEY = (p: ProviderId) => `skillscope.apiKey.${p}`;
const PROVIDERS: Array<{ id: ProviderId; label: string }> = [
  { id: "anthropic", label: "Anthropic" },
  { id: "openai", label: "OpenAI" },
];

/**
 * F-31: API keys live only in VS Code SecretStorage. They are never written to
 * settings, logs or the output channel.
 */
export class Models implements vscode.Disposable {
  private registry: ProviderRegistry;
  private readonly disposables: vscode.Disposable[] = [];

  constructor(private readonly secrets: vscode.SecretStorage) {
    this.registry = this.create();
    this.disposables.push(
      secrets.onDidChange(() => this.registry.clear()),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration("skillscope.ollama")) this.registry = this.create();
      }),
    );
  }

  private create(): ProviderRegistry {
    return new ProviderRegistry({
      getKey: async (p) => (await this.secrets.get(SECRET_KEY(p))) || undefined,
      ollamaBaseUrl: vscode.workspace.getConfiguration("skillscope").get<string>("ollama.baseUrl"),
    });
  }

  forModel(spec: string) {
    return this.registry.forModel(spec);
  }

  testModel(override?: string): string {
    return override ?? vscode.workspace.getConfiguration("skillscope").get<string>("model.test", "claude-sonnet-5-5");
  }

  judgeModel(override?: string): string {
    return override ?? vscode.workspace.getConfiguration("skillscope").get<string>("model.judge", "claude-haiku-5-5");
  }

  async setKey(): Promise<void> {
    const pick = await vscode.window.showQuickPick(
      PROVIDERS.map((p) => ({ label: p.label, id: p.id })),
      { title: "Set API key", placeHolder: "Which provider?" },
    );
    if (!pick) return;
    const key = await vscode.window.showInputBox({
      title: `${pick.label} API key`,
      prompt: "Stored in VS Code SecretStorage on this machine only.",
      password: true,
      ignoreFocusOut: true,
      validateInput: (v) => (v.trim().length < 10 ? "That does not look like an API key" : undefined),
    });
    if (!key) return;
    await this.secrets.store(SECRET_KEY(pick.id), key.trim());
    this.registry.clear();
    void vscode.window.showInformationMessage(`${pick.label} API key saved to SecretStorage.`);
  }

  async clearKey(): Promise<void> {
    const pick = await vscode.window.showQuickPick(
      PROVIDERS.map((p) => ({ label: p.label, id: p.id })),
      { title: "Clear API key" },
    );
    if (!pick) return;
    await this.secrets.delete(SECRET_KEY(pick.id));
    this.registry.clear();
    void vscode.window.showInformationMessage(`${pick.label} API key removed.`);
  }

  /** F-32: choose the test and judge models. */
  async pick(): Promise<void> {
    const cfg = vscode.workspace.getConfiguration("skillscope");
    const which = await vscode.window.showQuickPick(
      [
        { label: "Test model", description: cfg.get<string>("model.test"), key: "model.test" },
        { label: "Judge model", description: cfg.get<string>("model.judge"), key: "model.judge" },
      ],
      { title: "SkillScope models" },
    );
    if (!which) return;
    const choices = ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "gpt-5", "gpt-5-mini", "ollama:llama3.2"];
    const items: vscode.QuickPickItem[] = [...choices.map((c) => ({ label: c })), { label: "Other…", description: "Type any model name" }];
    const chosen = await vscode.window.showQuickPick(items, { title: `Choose the ${which.label.toLowerCase()}` });
    if (!chosen) return;
    let model = chosen.label;
    if (model === "Other…") {
      const typed = await vscode.window.showInputBox({
        title: "Model name",
        prompt: "For example claude-sonnet-5-5, openai:gpt-5 or ollama:qwen3",
        validateInput: (v) => {
          try {
            resolveModel(v);
            return undefined;
          } catch (e) {
            return (e as Error).message;
          }
        },
      });
      if (!typed) return;
      model = typed;
    }
    await cfg.update(which.key, model, vscode.ConfigurationTarget.Workspace);
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
