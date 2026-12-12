---
name: pdf-tools
description: Extracts text and tables from PDF files and fills forms. Use when the user works with PDF files or asks about forms.
---

# PDF tools

## Workflow

1. Read the PDF with `scripts/extract.py`.
2. Summarize every table in Markdown.
3. Save the result as `summary.md`.

## Rules

- Never change the original file.
- Report page numbers for every quote.

See [the forms guide](references/forms.md) for form filling.

```bash
# maybe run this, try to keep it fast
python scripts/extract.py input.pdf
```
