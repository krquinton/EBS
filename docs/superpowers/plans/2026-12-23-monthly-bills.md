# Monthly Bills Implementation Plan

**Goal:** Monthly bills with a Pay button on the Expenses page.
**Architecture:** New `ebs/js/bills.js` holds the card, forms and month math. Paying reuses `spendTx`, `fundBox` and `putExpense`.
**Tech Stack:** Plain JS, Firestore compat SDK.
**Spec:** `docs/superpowers/specs/2026-12-23-monthly-bills-design.md`

## Review Focus
- Due on the 31st in a short month: last day of that month, then the 31st again.
- December rolls to January of the next year.
- Two devices pay the same month: the second is refused.
- An older payment is cancelled after a newer one: the bill does not move.
- A bill removed on one device while edited on another: no broken row.

- [x] Task 1: `meta/bills` rule, cases in `tests/rules.test.mjs`
- [x] Task 2: `dueDate(b)`, `nextMonth(m)`, `billBack(b,x)`, `saveBill`, `payNow`, cancel; `tests/bills.test.mjs`
- [x] Task 3: card in `expensesPage`, script tag, "Internet" in `CATS`, new `VERSION` in `ebs/hours/sw.js`, Settings text
- [x] Task 4: all tests, then the browser against a separate emulator
