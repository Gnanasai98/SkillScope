# SkillScope: SKILL.md testing and debugging extension

Dec 11, 2026 · @util

## Overview

SkillScope (working name) is a VS Code extension that lets developers lint, structure, test and debug SKILL.md agent skills the way they treat code. It ships first as a linter, then adds a test runner that shows which instructions a model followed or skipped.

**The problem.** Public SKILL.md files often run 1,200 to 2,000 lines in one file. When Claude or ChatGPT skips a step, nobody can tell which instruction was missed, why, or whether a change fixed it. There is no linter, no test suite and no trace.

**The idea.** Treat a skill as a program executed by an LLM. Give it the same tools a developer has for code: structure (modules), static checks (lint), tests (assertions on outputs) and a debugger (an instruction-by-instruction trace).

**Target users.**

- Developers and agent builders writing their own skills for Claude Code, Claude, Cursor or other agents

- Teams that share an internal skill library and need it to stay reliable

- Authors publishing skills on GitHub who want to prove they work across models

**Why an extension, not a full IDE.** Developers already work in VS Code and Cursor, so there is nothing new to install. The same core engine can later back an IntelliJ plugin and a CLI for CI.

## Features

The product has 9 modules and 40 features: 18 are P0 (the MVP), 15 are P1 (v1.0) and 7 are P2 (later). The Jira backlog in Excel uses the same IDs.

| ID   | Module      | Feature                   | What it does                                                                         | Priority |
|------|-------------|---------------------------|--------------------------------------------------------------------------------------|----------|
| F-01 | Editor      | SKILL.md language mode    | Recognises SKILL.md files and turns on all features below                            | P0       |
| F-02 | Editor      | Frontmatter validation    | Checks name and description exist, are within length limits and use valid characters | P0       |
| F-03 | Editor      | Outline view              | Tree of every section, step and rule in the sidebar, click to jump                   | P0       |
| F-04 | Editor      | Token and line counter    | Status bar shows lines and estimated tokens for the file and each section            | P0       |
| F-05 | Editor      | Reference links           | Ctrl+click opens referenced files (scripts, reference .md); broken paths flagged     | P1       |
| F-06 | Editor      | Snippets and templates    | New-skill scaffold and snippets for steps, rules and examples                        | P1       |
| F-07 | Linter      | Rule engine               | Pluggable rules with severity levels, shown as squiggles and in the Problems panel   | P0       |
| F-08 | Linter      | Size rules                | Flags files over a line or token limit and sections that are too long                | P0       |
| F-09 | Linter      | Duplicate instructions    | Finds repeated or near-identical instructions                                        | P0       |
| F-10 | Linter      | Vague wording             | Flags weak words such as "maybe", "try to", "if possible" in rules                   | P0       |
| F-11 | Linter      | Weak description check    | Warns when the description will not tell the agent when to load the skill            | P0       |
| F-12 | Linter      | Contradiction finder      | Uses an LLM to find instructions that conflict with each other                       | P1       |
| F-13 | Linter      | Quick fixes               | One-click fixes for common issues (rewrite vague rule, remove duplicate)             | P1       |
| F-14 | Linter      | Config file               | .skillscoperc to turn rules on or off and set limits per project                     | P1       |
| F-15 | Modularize  | Split into references     | Moves a large section into a separate reference file and links it                    | P1       |
| F-16 | Modularize  | Structure score           | 0 to 100 score for length, modularity and clarity                                    | P1       |
| F-17 | Modularize  | Dependency graph          | Visual map of the skill, its reference files and scripts                             | P2       |
| F-18 | Test runner | Test file format          | skill.test.yaml: a prompt, input files and expected results per test                 | P0       |
| F-19 | Test runner | Run tests                 | Runs each test against the chosen model with the skill loaded                        | P0       |
| F-20 | Test runner | Deterministic assertions  | Contains, not-contains, regex, JSON schema and file-created checks                   | P0       |
| F-21 | Test runner | LLM-judged assertions     | A judge model grades the output against a plain-English expectation                  | P0       |
| F-22 | Test runner | Test Explorer integration | Tests appear in VS Code's Testing panel with pass or fail                            | P0       |
| F-23 | Test runner | Repeat runs               | Runs each test N times and reports a pass rate to catch flaky behaviour              | P1       |
| F-24 | Test runner | Cost estimate             | Shows token use and cost before and after a run                                      | P1       |
| F-25 | Debugger    | Instruction coverage      | Marks each instruction as followed, skipped or unclear for a run                     | P0       |
| F-26 | Debugger    | Gutter highlights         | Green, red and grey marks beside each instruction in the editor                      | P0       |
| F-27 | Debugger    | Transcript viewer         | Shows the full model conversation and tool calls for a run                           | P1       |
| F-28 | Debugger    | Run diff                  | Compares two runs (before and after an edit) to show what changed                    | P1       |
| F-29 | Debugger    | Model comparison          | Runs one test on several models side by side                                         | P2       |
| F-30 | Debugger    | Fix suggestions           | Suggests a rewrite for instructions that keep getting skipped                        | P2       |
| F-31 | Models      | Bring your own key        | API keys for Anthropic, OpenAI and others stored in VS Code SecretStorage            | P0       |
| F-32 | Models      | Model picker              | Choose the test model and the judge model                                            | P0       |
| F-33 | Models      | Local models              | Run tests on Ollama or other local models                                            | P2       |
| F-34 | CLI and CI  | CLI                       | skillscope lint and skillscope test from the terminal                                | P1       |
| F-35 | CLI and CI  | GitHub Action             | Lints and tests skills on every pull request, JUnit output                           | P1       |
| F-36 | Accounts    | Free and Pro plans        | Linter free; test runner, debugger and CI in Pro                                     | P1       |
| F-37 | Accounts    | License keys and payments | Checkout, license key activation inside the extension                                | P1       |
| F-38 | Accounts    | Usage telemetry (opt-in)  | Anonymous counts of rules hit and tests run, off by default                          | P2       |
| F-39 | Team        | Shared test history       | Web dashboard of runs and pass rates across a team                                   | P2       |
| F-40 | Team        | Regression alerts         | Notifies when a skill's pass rate drops after a change                               | P2       |

**How instruction coverage works (F-25).** The extension splits the skill into numbered instructions. After a run, a judge model checks the transcript against each one and returns followed, skipped or not applicable, with a one-line reason. Deterministic checks (file created, command run, tool called) override the judge where they apply. This is a strong signal, not proof, so the UI shows the reason for every verdict.

## Architecture and tech stack

One TypeScript core engine does all the work; the VS Code extension and the CLI are thin shells over it. VS Code extensions must be written in TypeScript or JavaScript, so Spring Boot is used only for the optional licensing and team backend.

### Components

1.  **core** (TypeScript library, no VS Code imports): SKILL.md parser, instruction splitter, lint rule engine, test runner, judge, coverage calculator, model provider adapters.

2.  **vscode** (extension): language mode, diagnostics, quick fixes, outline, status bar, Testing panel controller, gutter decorations, webview panels for transcript and run diff.

3.  **cli**: skillscope lint and skillscope test, JSON and JUnit output, used by the GitHub Action.

4.  **backend** (Spring Boot, from v1.0): license key issue and check, payment webhooks, and later team run history. Postgres for storage.

5.  **Model providers**: Anthropic and OpenAI APIs with the user's own keys; Ollama later.

Data flow for a test run: the extension reads SKILL.md and skill.test.yaml → core loads the skill into the model's system prompt and sends the test prompt → core collects the transcript → assertions and the judge produce pass or fail plus per-instruction verdicts → the extension paints the gutter and the Testing panel.

### Tech stack

| Layer            | Choice                                                             |
|------------------|--------------------------------------------------------------------|
| Language         | TypeScript 5, strict mode                                          |
| Monorepo         | pnpm workspaces                                                    |
| Markdown parsing | unified + remark (mdast with line positions)                       |
| YAML             | yaml package                                                       |
| Model SDKs       | @anthropic-ai/sdk, openai                                          |
| Bundling         | esbuild                                                            |
| Unit tests       | Vitest                                                             |
| Extension tests  | @vscode/test-electron                                              |
| Publishing       | vsce (VS Code Marketplace), ovsx (Open VSX, for Cursor and others) |
| Backend          | Spring Boot 3, Java 21, Spring Data JPA, Postgres                  |
| Payments         | Razorpay (India), Lemon Squeezy or Paddle (global)                 |
| CI               | GitHub Actions                                                     |

### Repository layout

skillscope/  
packages/  
core/ parser, rules, runner, judge, providers  
vscode/ extension entry, providers, webviews  
cli/ command-line entry  
backend/ Spring Boot licensing service (v1.0)  
action/ GitHub Action wrapper around the CLI  
examples/ sample skills with tests  
docs/  
CLAUDE.md build conventions for Claude Code

### Test file format (skill.test.yaml)

skill: ./SKILL.md  
model: claude-sonnet-5-5  
judge: claude-haiku-5-5  
repeat: 3  
tests:  
- name: creates invoice pdf  
prompt: "Make an invoice for Acme, 3 hours at \$50"  
files: \[./fixtures/logo.png\]  
expect:  
- file_created: "\*.pdf"  
- contains: "\$150"  
- judge: "Uses the company logo at the top"

### Conventions for Claude Code

- Build one Jira story at a time, in sprint order; a story is done only when its acceptance criteria pass.

- core has no VS Code imports, so the CLI and future IntelliJ plugin can reuse it.

- Every lint rule has its own file and unit tests with a good and a bad SKILL.md fixture.

- Model calls go through one provider interface so tests can use a mock provider.

- API keys only in VS Code SecretStorage, never in settings or logs.

## Roadmap

The MVP ships to the VS Code Marketplace after three two-week sprints (by 24 January 2027) and v1.0 with paid plans after six (by 7 March 2027). Dates assume one developer building with Claude Code, starting Monday 14 December 2026.

| Sprint | Dates                      | Goal                             | Features                                     |
|--------|----------------------------|----------------------------------|----------------------------------------------|
| 1      | 14 to 27 Dec 2026          | Editor and linter core           | F-01 to F-04, F-07 to F-11                   |
| 2      | 28 Dec 2026 to 10 Jan 2027 | Models and test runner           | F-18 to F-22, F-31, F-32                     |
| 3      | 11 to 24 Jan 2027          | Coverage debugger, MVP launch    | F-25, F-26, Marketplace and Open VSX release |
| 4      | 25 Jan to 7 Feb 2027       | Smarter linting and modularising | F-05, F-06, F-12 to F-16                     |
| 5      | 8 to 21 Feb 2027           | Debugging depth and CI           | F-23, F-24, F-27, F-28, F-34, F-35           |
| 6      | 22 Feb to 7 Mar 2027       | Plans and payments, v1.0 launch  | F-36, F-37, Spring Boot backend              |
| Later  | After v1.0                 | Team and multi-model             | F-17, F-29, F-30, F-33, F-38 to F-40         |

### Building it with Claude Code

1.  Export this doc as Markdown and save it in the repo as docs/requirements.md.

2.  Save the Jira sheet as docs/backlog.xlsx, or export the Backlog tab to CSV so Claude Code reads it easily.

3.  Ask Claude Code to create CLAUDE.md from the Conventions section and scaffold the repository layout.

4.  Work one story at a time: "Implement SKL-xx from docs/backlog; meet its acceptance criteria; add tests."

5.  Update the Status column as stories finish, and review each pull request before merging.

## Competition, pricing and risks

Skill linting already exists as command-line tools, so SkillScope should win on the in-editor experience and instruction-level debugging, not on linting alone.

### Competition

| Tool                                                                                                                | What it does                                                                            | Gap SkillScope fills                                                     |
|---------------------------------------------------------------------------------------------------------------------|-----------------------------------------------------------------------------------------|--------------------------------------------------------------------------|
| [SkillSeal](https://pypi.org/project/skillseal/0.4.0/)                                                              | Python CLI: lints, scores 0 to 100, routing tests, cross-skill conflicts, GitHub Action | No editor UI; no instruction-level trace of a real run                   |
| [agent-skill-lint](https://pypi.org/project/agent-skill-lint/)                                                      | Static linter, no LLM calls, pre-commit hook, A to F grades                             | Static only; no behaviour testing                                        |
| [claude-skills-doctor](https://pypi.org/project/claude-skills-doctor/)                                              | Health check across all installed Claude Code skills, discovery budget warnings         | System-wide hygiene, not authoring or debugging one skill                |
| Claude Code plugin evals and /skill-doctor ([docs](https://code.claude.com/docs/it/plugins/measure.md))             | Anthropic's own eval suites and usage and cost report for skills                        | Claude-only, terminal-based; no editor coverage view or cross-model runs |
| SkillTest, NVIDIA SkillEvaluator, Google skills_lint ([listed here](https://pypi.org/project/skill-evidence-lint/)) | Test cases with assertions; quality gates; spec checks                                  | Not built into the editor                                                |

Positioning: "the debugger for agent skills", a VS Code extension that shows, line by line, which instructions a model followed, on any model. Its linter can reuse rule ideas these tools have proven.

### Pricing (proposed)

| Plan         | Price                 | Includes                                                   |
|--------------|-----------------------|------------------------------------------------------------|
| Free         | ₹0                    | Editor features, full linter, 20 test runs a month         |
| Pro          | ₹499 or \$9 a month   | Unlimited tests, debugger, run diff, CLI and GitHub Action |
| Team (later) | \$29 per user a month | Shared test history dashboard, regression alerts           |

Users bring their own API keys, so model costs sit with them and margins stay high. Use Razorpay for Indian buyers and a merchant of record such as Lemon Squeezy or Paddle for global sales so it handles foreign tax.

### Risks

| Risk                                              | Impact | Mitigation                                                                  |
|---------------------------------------------------|--------|-----------------------------------------------------------------------------|
| Anthropic or Cursor builds the same view natively | High   | Stay cross-model and editor-native; move fast on the debugger               |
| Judge model gives wrong verdicts                  | Medium | Show the reason per verdict; let deterministic checks override; repeat runs |
| Free CLI linters are good enough for many         | Medium | Keep the linter free; charge for testing and debugging                      |
| Test runs cost users money                        | Medium | Cost estimate before each run; cache results; cheap judge model by default  |
| Skill format changes                              | Low    | Keep the parser in one module with its own tests                            |

### Success metrics

- 500 installs in the first 60 days after Marketplace launch

- 30% of installers run at least one test in their first week

- 3% free to Pro conversion by month 6

- Fewer than 10% of judge verdicts disputed by users
