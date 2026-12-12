---
name: invoice-generator
description: Creates client invoices as Markdown files from hours and rates. Use when the user asks for an invoice, a bill or a payment request for work done.
---

# Invoice generator

## Workflow

1. Read the logo file with `read_file` if one is attached, and put its file name at the top of the invoice as an image link.
2. Work out each line total as hours times rate, then the grand total.
3. Save the invoice as `invoice-<client>.md`, with the client name in lowercase and hyphens.
4. Reply with the grand total and the file name.

## Rules

- Show money with a currency symbol and two decimals, for example $150.00.
- Number every invoice INV-0001 unless the user gives a number.
- Add a "Payment due" line 30 days from today.
- Never invent hours, rates or clients the user did not give.

## Layout

Read [references/layout.md](references/layout.md) for the table layout.
