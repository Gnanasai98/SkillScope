# SkillScope build conventions

SkillScope lints, tests and debugs SKILL.md agent skills. Requirements live in `requirements/` (`requirements.md` is the doc, `backlog.csv` the Jira backlog; the .docx and .xlsx are the originals).

## Packages and boundaries

- `packages/core`: TypeScript library with **no VS Code imports** (ESLint enforces this). Parser, lint rules, test runner, judge, coverage, model providers. The CLI, the VS Code extension and the IntelliJ plugin all reuse it.
- `packages/vscode`: the extension. Thin layer over core: diagnostics, quick fixes, outline, status bar, Testing panel, gutter, webviews.
- `packages/cli`: `skillscope lint | test | tokens`, with text, JSON, JUnit and GitHub annotation output.
- `action/`: GitHub Action that wraps the CLI.
- `intellij/`: IntelliJ plugin (Kotlin) that shells out to the CLI's JSON output.
- `examples/`: sample skills with tests.

## Commands

```bash
pnpm install
pnpm build                 # all packages, in dependency order
pnpm test                  # every unit test (Vitest) in every package, then the 300 ms lint check alone
pnpm lint && pnpm typecheck
xvfb-run -a pnpm --filter skillscope-vscode test:extension   # extension tests in a real VS Code
pnpm package:vscode        # .vsix
```

## Rules

- Build one Jira story at a time, in sprint order. A story is done only when its acceptance criteria pass.
- Every lint rule has its own file in `packages/core/src/rules/`, its own test in `packages/core/test/rules/`, and a good and a bad fixture in `packages/core/test/fixtures/<rule-id>/`. Register it in `rules/index.ts` and add it to `schemas/skillscoperc.schema.json`.
- Every model call goes through the `ModelProvider` interface (`packages/core/src/providers/types.ts`). Tests use `MockProvider`; no test may call a real API.
- Judge and coverage prompts are versioned (`JUDGE_PROMPT_VERSION`, `COVERAGE_PROMPT_VERSION`). Bump the version when you change a prompt.
- Lines are zero-based everywhere in core; convert at the editor boundary.

## Secrets

- API keys live only in VS Code SecretStorage (`skillscope.apiKey.<provider>`). Never in settings, logs, output channels, test fixtures or run files.
- The CLI reads `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` from the environment and never prints them.
- Provider errors are wrapped in `ProviderError` with a message that is safe to show.
