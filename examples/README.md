# Example skills

Three small skills with tests, for trying SkillScope:

| Skill | Shows |
|---|---|
| [invoice-generator](invoice-generator) | Input files, `file_created`, `tool_called`, a reference file, judge assertions |
| [commit-message-writer](commit-message-writer) | `regex`, `repeat: 3` pass rates, and a vague rule ("Try to keep...") the linter flags |
| [meeting-notes](meeting-notes) | Reading an input file, `json_schema` on JSON output, and coverage on a rule models often skip (the Risks section when nobody raised a risk) |

Open this folder in VS Code with SkillScope installed, set an API key (**SkillScope: Set API Key**), then run the tests from the Testing panel. Or from the terminal:

```bash
export ANTHROPIC_API_KEY=...        # your key
skillscope lint examples
skillscope test examples/meeting-notes
```
