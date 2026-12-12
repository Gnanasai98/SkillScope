# SkillScope

Lint, structure, test and debug `SKILL.md` agent skills the way you treat code. SkillScope ships as a VS Code extension (also works in Cursor and other VS Code forks), a CLI for CI, a GitHub Action and an IntelliJ plugin, all on one TypeScript core.

- **Linter:** nine rules for frontmatter, size, duplicates, vague wording, weak descriptions and broken references, with quick fixes and a 0 to 100 structure score.
- **Test runner:** `skill.test.yaml` tests run against Claude, OpenAI or local Ollama models with your own key; `contains`, `regex`, `json_schema`, `file_created`, `tool_called` and LLM-judged assertions; repeat runs with pass rates.
- **Coverage debugger:** after a run, each instruction is marked followed, skipped or not applicable in the editor gutter, with the judge's reason.

Requirements and the Jira backlog are in [requirements/](requirements). See [CLAUDE.md](CLAUDE.md) for build conventions.

## Layout

| Path | What |
|---|---|
| [packages/core](packages/core) | Parser, lint rules, test runner, judge, coverage, model providers. No VS Code imports. |
| [packages/vscode](packages/vscode) | VS Code extension ([README](packages/vscode/README.md)) |
| [packages/cli](packages/cli) | `skillscope lint`, `skillscope test`, `skillscope tokens` |
| [action](action) | GitHub Action wrapping the CLI |
| [intellij](intellij) | IntelliJ plugin ([README](intellij/README.md)): lint with quick fixes, run tests, gutter coverage |
| [examples](examples) | Three sample skills with tests |

## Develop

```bash
pnpm install
pnpm build
pnpm test                    # unit tests in every package
pnpm lint && pnpm typecheck
xvfb-run -a pnpm --filter skillscope-vscode test:extension   # extension tests in VS Code (drop xvfb-run on a desktop)
pnpm package:vscode          # builds packages/vscode/skillscope-vscode-0.1.0.vsix
```

Try the CLI:

```bash
node packages/cli/dist/skillscope.cjs lint examples
ANTHROPIC_API_KEY=... node packages/cli/dist/skillscope.cjs test examples/meeting-notes
```
