# SkillScope for VS Code

Lint, structure, test and debug `SKILL.md` agent skills the way you treat code, and see which instructions a model followed or skipped.

## Linter (free, no API key)

Opening any `SKILL.md` switches it to the **SKILL.md** language (Markdown highlighting, YAML frontmatter) and turns on:

| Rule | What it catches |
|---|---|
| `frontmatter-required` | Missing frontmatter, name or description; invalid YAML |
| `frontmatter-name` | Name with characters other than lowercase letters, numbers and hyphens; over 64 characters; reserved words |
| `frontmatter-description` | Description over 1,024 characters or with XML tags |
| `weak-description` | Description under 40 characters or without a "Use when..." clause |
| `file-size` | Files over 500 lines or about 6,000 tokens |
| `section-size` | Sections over 150 lines (suggests a reference file) |
| `duplicate-instructions` | Exact duplicates (warning) and near duplicates, 85% similar or more (info) |
| `vague-wording` | "maybe", "try to", "if possible", "as needed" and more, outside code |
| `broken-reference` | Relative links and `scripts/...` paths that do not exist |

Quick fixes in the lightbulb remove duplicates, rewrite vague wording, fix names and move long sections into `references/`.

Also: an **Outline** and a **Skill Outline** tree of sections, steps and rules; Ctrl+click on referenced files; a status bar with lines, estimated tokens (hover for the current section) and a 0 to 100 **structure score**; snippets (`skill`, `steps`, `rule`, `example`, `ref`); and **SkillScope: New Skill**.

Configure rules per project with `.skillscoperc` (JSON or YAML):

```yaml
rules:
  vague-wording: { extraWords: ["kinda"] }
  file-size: [warning, { maxLines: 800 }]
  duplicate-instructions: off
ignore: ["vendor/**"]
```

## Test runner and coverage debugger (bring your own key)

1. Run **SkillScope: Set API Key** (Anthropic or OpenAI). Keys are stored in VS Code SecretStorage only.
2. Put a `skill.test.yaml` next to your skill:

```yaml
skill: ./SKILL.md
model: claude-sonnet-5-5
judge: claude-haiku-5-5
repeat: 3
tests:
  - name: creates invoice
    prompt: "Make an invoice for Acme, 3 hours at $50"
    files: [./fixtures/logo.png]
    expect:
      - file_created: "*.md"
      - contains: "$150"
      - judge: "Uses the company logo at the top"
```

3. Open the **Testing** panel and press Run. Each test runs with the skill as the system prompt and a sandboxed workspace (`list_files`, `read_file`, `write_file`).

Assertions: `contains`, `not_contains`, `regex`, `json_schema`, `file_created`, `tool_called` and `judge`.

After a run, every instruction gets a **green** (followed), **red** (skipped) or **grey** (not applicable) mark in the gutter. Hover for the judge's reason. Deterministic evidence (a file created, a tool called) overrides the judge. The **Debug** run profile also opens the transcript viewer, and **SkillScope: Compare Two Runs** shows which verdicts changed after an edit.

Before a run SkillScope estimates the cost and asks when it is above `skillscope.tests.confirmCostAbove` (default $0.50). Runs are saved with their transcripts under `.skillscope/runs/`.

Models: any `claude-*` or `gpt-*` name, or a prefixed one such as `ollama:llama3.2` for local models.
