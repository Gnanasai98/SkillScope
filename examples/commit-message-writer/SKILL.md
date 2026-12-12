---
name: commit-message-writer
description: Writes Conventional Commits messages from a description of a change or a diff. Use when the user asks for a commit message, or to describe staged changes.
---

# Commit message writer

## Steps

1. Pick the type: feat, fix, docs, refactor, test, chore or perf.
2. Add a scope in parentheses when the change sits in one module.
3. Write a subject line under 72 characters, in the imperative mood, with no full stop.
4. Leave one blank line, then write a body that says why the change was made.
5. Add `BREAKING CHANGE:` in a footer when the change breaks an interface.

## Rules

- Reply with the commit message inside one ```text code block and nothing else.
- Never mention the AI or the tools used.
- Try to keep the body to three lines or fewer.
