---
name: meeting-notes
description: Turns a meeting transcript into a summary and a JSON list of action items. Use when the user shares meeting notes or a transcript and asks for a summary or action items.
---

# Meeting notes

## Workflow

1. Read the transcript file with `read_file`.
2. Write `summary.md` with these sections: Decisions, Action items, Risks, Open questions.
3. Reply with the action items as JSON: a list of objects with owner, task and due.
4. Use null for a due date that nobody stated.

## Rules

- Quote decisions word for word when the transcript states them clearly.
- Put every person's name exactly as written in the transcript.
- Add a Risks section even when nobody raised a risk; write "None raised" in it.
- Keep the summary under 250 words.
