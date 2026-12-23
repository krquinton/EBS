# Units, categories and product import: plan

> Executed inline in worktree `units` (branch `units`, from `c6bfd87`). The owner approved the design and said to build it.

**Goal:** buy by box, sell by kilo; categories; import the owner's list. Localhost only until a separate OK.
**Spec:** `docs/superpowers/specs/2026-12-23-units-category-import-design.md`

## Constraints
- Lines always store `qty`, `price`, `cost` per unit; `pk:{u,q,size}` only when a pack was chosen.
- Only kg, m, ft take decimals (3). Amounts are rounded once per line.
- `tests/post.expected.json` does not change. No new reads. Tests write only to the emulator.

## Tasks
1. **`ebs/js/units.js`** (pure, loaded after `core.js` on desktop and phone), test `tests/units.test.mjs`:
   `r3(n)`, `decOk(unit)`, `qtyOf(v,unit)` (NaN when not allowed), `lineAmt(q,each)`, `backAmt(each,before,q)` (last return takes the rest), `cr(c)` (stored average cost: whole centavos from ₱10 up, 4 decimals below), `toR(v)`/`pr(c)` (typed money with fractions, and back), `rate(c)` (shown price each), `packLine(unit,pack,q,each)`, `shown(l)`, `packErr(unit,pack,size)`, `packText(p,n)`, `costOdd(now,last)`.
2. **Rules, products, import.** Rules: `category,pack,size` need `products`; pack and size only together, size > 0. Products: column, filter, fields, unit locked while there is stock. Import: skip reasons and totals from the spec.
3. **Desktop postings.** `post.js`, `sales.js`, `restock.js`, `borrow.js`, `ops.js`, void/reconcile/re-enter in `admin.js`, receipts, reports, analytics, histories.
4. **Phone** (`m/logic.js`, `m/app.js`): same rules. New `VERSION` in both service workers.
5. **Check:** all tests, rules in an emulator on its own ports, the real file on localhost.

## Review focus (each has a test)
- 2.5 typed for a whole-unit item is refused, never cut to 2.
- A box price that does not divide evenly still totals to the centavo, also after Edit sale.
- 0.1 kg returned three times out of 0.3 leaves exactly 0 to return, and the refunds add up to the line.
- Restock without choosing box or kg is refused.
- `size` changed later does not change old sales, receipts or edits.
