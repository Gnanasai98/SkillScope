# SkillScope for IntelliJ

IntelliJ Platform plugin (IntelliJ IDEA, PyCharm, WebStorm and other 2024.3+ IDEs) that reuses the SkillScope core through the bundled CLI. Needs Node.js 20 or later on the machine.

- **Lint:** every `SKILL.md` is checked as you type with the same nine rules as VS Code. Problems show as warnings and errors with quick fixes (Alt+Enter).
- **Test:** right-click a `skill.test.yaml` and choose **Run Skill Tests**. Results go to the SkillScope tool window.
- **Coverage:** after a run, followed, skipped and not-applicable instructions get gutter icons in `SKILL.md`; hover for the reason. **SkillScope: Clear Coverage Highlights** removes them.
- **Settings:** Settings > Tools > SkillScope for the Node.js path, models and API keys. Keys are kept in the IDE password safe.

## Build

```bash
pnpm install && pnpm build          # from the repo root; builds the CLI the plugin bundles
cd intellij
./gradlew test buildPlugin          # plugin zip in build/distributions/
./gradlew runIde                    # try it in a sandbox IDE
```

Install the zip with Settings > Plugins > gear icon > Install Plugin from Disk.

Not yet in the IntelliJ plugin: structure score, outline view, transcript viewer, run diff and the contradiction finder (all in VS Code).
