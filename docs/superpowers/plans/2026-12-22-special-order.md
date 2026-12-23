# Special Order Tag Implementation Plan

**Goal:** Mark one-time items so they stop asking for restock.
**Architecture:** One boolean, `products/{id}.special`. `specialDone(p)` in core.js decides when an item is finished; the lists use it.
**Tech Stack:** Plain JS, Firestore, Node assert tests.
**Spec:** docs/superpowers/specs/2026-12-22-special-order-design.md

## Global Constraints
- No new query or listener.
- Ordinary edits must still save while the old rules are live: write `special` only when it changes.
- Do not commit or publish without the owner's OK.

## Review Focus
- Sold before it arrived (negative stock): shows Negative, stays visible.
- 0 stock with borrowed or lent pieces: not done.
- Cancelling any Edit question changes nothing.
- Regular items keep their status and place in the lists.

### Task 1: Tag, lists and rules
**Files:** ebs/js/{core,main,products,sales,dashboard,analytics-data}.js, ebs/firestore.rules, tests/{special,analytics,rules}.test.mjs
**Produces:** `specialDone(p) -> boolean`, `specialTag(p) -> html`

- [x] Write tests/special.test.mjs (status, visibility, add, edit), extend analytics and rules tests; see them fail
- [x] Implement; `node tests/special.test.mjs` and the other tests pass
- [x] Check Products in a browser
