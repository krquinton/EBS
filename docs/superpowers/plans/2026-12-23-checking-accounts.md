# Checking Accounts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Track the RCBC and Metrobank checking accounts: issued checks, customer checks, deposits, interest and tax, and an optional running balance.

**Architecture:** Entries live in `bankEntries`. One record, `meta/banks`, keeps monthly totals, so old entries are never read again. `ebs/js/bank-data.js` holds the math and the writes, `ebs/js/bank.js` the page and forms. Supplier checks and customer payments save their own records and the bank entry together.

**Tech Stack:** Plain JS (global functions, no build step), Firestore compat SDK 10.12.2, Node assert tests, Firebase emulators.

**Spec:** `docs/superpowers/specs/2026-12-23-checking-accounts-design.md`. Look and copy: `mockups/checking-accounts.html`.

## Global Constraints

- Work in a new worktree from `firebase-ebsuzara`. Never edit or commit in `D:/Documents/GitHub/EBS` itself: other sessions have unfinished work there (hours payout) and in `.claude/worktrees/old-balance`.
- Money is in centavos. `amt` is the signed effect on the balance.
- Bank keys and names: `rcbc` = RCBC, `mbtc` = Metrobank, `''` = not yet deposited (customer checks only).
- Kinds: `check`, `customer`, `deposit`, `withdraw`, `interest`, `charge`.
- A customer check changes the balance only when cleared, dated the day it entered the account.
- Bank writes are transactions and need internet. Recording a customer payment stays a batch through `send()` and works offline.
- Every reason field is required. Escape all typed text with `esc()`.
- UI text is English, copied from the mockup.
- Nothing is published. Localhost first, then ask the owner.

## Records

```js
// bankEntries/{id}. id = `${bank}_${Number(no)}` for kind 'check', random for the rest
{bank, date, kind, amt, no, who, note, open, void, by, byName, at,
 from, got,             // customer: the customer's bank, date on the check
 gross, tax,            // interest
 pays: [{id, doc, amount}], // supplierPayments or payments ids, the restock or sale id, the total taken off its balance
 exp}                   // id of the expense
// meta/banks.list[bank]. from = month "YYYY-MM"; start null = no balance
{start, from, last, miss: {'1235': true}, net: {'2026-12': 0}, int: {'2026': 0}, tax: {'2026': 0}}
```

`open` is true while a check has not cleared. `supplierPayments` and `payments` made by check get `check: <entry id>`.

## Review Focus

- A post-dated check in a later month: deducted from "Left after post-dated checks", not from today's balance.
- Check number typed with and without leading zeros (`1236`, `0001236`): the same check, refused.
- A new checkbook that starts lower or much higher: no false "missing" numbers, and the next number follows the latest checkbook.
- A customer check recorded offline, then marked cleared and undone: the balance returns to exactly what it was, in the right months.
- A check voided after its delivery was reversed or its sale voided: the reversed record does not become unpaid again.

---

### Task 1: Balance and check number math

**Files:** Create `ebs/js/bank-data.js`, `tests/bank.test.mjs`. Modify `ebs/index.html` (script tag after `js/bills.js`).

**Interfaces:**
- Consumes: `total`, `payCuts` from `pay.js`.
- Produces:
  - `BANKS = {rcbc:'RCBC', mbtc:'Metrobank'}`, `checkId(bank, no) -> string`
  - `bankSums(acct, open, day) -> {due, later, wait, now, bank, after}`. `open` = that bank's open entries. `due`, `later`, `wait` are lists; the last three are centavos, or null without a starting balance.
  - `bankBefore(acct, month) -> number|null`: balance before the 1st of `month`; null when `month <= from`.
  - `bankRun(rows, opening) -> rows` sorted by date, then `at`, each with `bal` (null for void or uncleared customer entries).
  - `nextCheck(acct) -> string`: keeps the padding of `last`; `''` when there is no `last`.
  - `useNumber(acct, no) -> {last, miss}` and `freeNumber(acct, no) -> {last, miss}`: the new `last` and the complete new `miss` map.
  - `splitTax(cuts, wht) -> number[]`

- [ ] **Step 1: Write the failing tests.** Load `pay.js` + `bank-data.js` with `new Function`, as `tests/pay.test.mjs` does.

```js
const acct = { start: 1000, from: '2026-11', last: '0001237', miss: {}, net: { '2026-10': 999, '2026-11': 999, '2026-12': -300, '2027-01': -200 } };
const chk = (date, amt) => ({ kind: 'check', date, amt, open: true });
const s = bankSums(acct, [chk('2026-12-19', -100), chk('2026-12-30', -50), chk('2027-01-15', -200), { kind: 'customer', date: '2026-12-22', amt: 70, open: true }], '2026-12-23');
assert.deepEqual([s.after, s.now, s.bank], [500, 750, 850]);            // the two later checks are not deducted yet
assert.deepEqual([s.due.length, s.later.length, s.wait.length], [1, 2, 1]);
assert.deepEqual([bankSums({ start: null, net: {} }, [], '2026-12-23').now, bankBefore(acct, '2027-01'), bankBefore(acct, '2026-12'), bankBefore(acct, '2026-11')], [null, 700, 1000, null]);
assert.equal(bankSums({ start: 0, from: '2026-11', net: {} }, [], '2026-12-23').now, 0); // zero is a balance

assert.equal(checkId('rcbc', '0001236'), checkId('rcbc', '1236'));
assert.equal(nextCheck(acct), '0001238'); assert.equal(nextCheck({}), '');
assert.deepEqual(useNumber(acct, '0001240'), { last: '0001240', miss: { 1238: true, 1239: true } });
assert.deepEqual(useNumber({ last: '0001240', miss: { 1238: true, 1239: true } }, '0001238'), { last: '0001240', miss: { 1239: true } });
assert.deepEqual(useNumber(acct, '0001288').miss, {}); // 51 ahead: a new checkbook
assert.equal(Object.keys(useNumber(acct, '0001287').miss).length, 49);
assert.deepEqual(useNumber(acct, '0000500'), { last: '0000500', miss: {} }); // more than 50 below: a new checkbook too
assert.deepEqual(freeNumber({ last: '0001237', miss: {} }, '0001237'), { last: '0001236', miss: {} });
assert.deepEqual(freeNumber({ last: '0001240', miss: {} }, '0001238'), { last: '0001240', miss: { 1238: true } });

const run = bankRun([{ date: '2026-12-02', amt: -5 }, { date: '2026-12-01', amt: 10 }, { date: '2026-12-03', amt: -9, void: true }, { date: '2026-12-04', amt: 7, kind: 'customer', open: true }], 100);
assert.deepEqual(run.map(r => r.bal), [110, 105, null, null]);
assert.deepEqual(splitTax([['a', 4480000], ['b', 2240000]], 60000), [40000, 20000]);
assert.equal(total(splitTax([['a', 1], ['b', 1], ['c', 1]], 2), x => x), 2);
```

- [ ] **Step 2: Run** `node tests/bank.test.mjs`. Expected: fails, `bank-data.js` not found.
- [ ] **Step 3: Implement.** `after` = `start` + every `net` month later than `from`. `now` = `after` minus the `later` amounts. `bank` = `now` minus the `due` amounts. The jump limit is 50 in both directions. `splitTax` shares by amount, rounds down, and gives leftover centavos one each from the first, never more than the cut.
- [ ] **Step 4: Run** `node tests/bank.test.mjs`. Expected: `bank checks passed`.
- [ ] **Step 5: Commit** `Add checking account math`.

### Task 2: Permission, rules and Delete data

**Files:** Modify `ebs/js/core.js` (`PERMS`, `PAGE_PERMS`), `ebs/firestore.rules`, `ebs/js/settings.js`, `tests/rules.test.mjs`, `tests/settings.test.mjs`.

**Interfaces:** Produces permission `['bank','Checking accounts and checks','admin']`, page key `bank: ['bank']`, rules used by Tasks 3 to 6.

- [ ] **Step 1: Add failing cases to `ops` in `tests/rules.test.mjs`** (name, permissions of which any one is enough; an empty list means nobody but as noted):

| Case | Allowed |
|---|---|
| read `bankEntries`; read or write `meta/banks` with a `list` map | `bank` |
| create a `check` with id `rcbc_1236`, `no: '0001236'`; create a `deposit` | `bank` |
| create a `check` whose id does not match its bank and number, or a number that exists | nobody |
| create a `customer` entry with `open: true, void: false`, amount above 0 | `sales` |
| create a `customer` entry already cleared, or with a negative amount | nobody |
| change `open`, `void`, `date`, `bank`, `note` | `bank` |
| change `amt`, `no`, `kind` or `by` | nobody |
| delete a `check` or `deposit` entry | `bank` |
| delete a `customer` entry | superadmin only |
| get a `customer` entry; void it while it is open | `bank`, `saleAdmin` |
| void a cleared `customer` entry | `bank` |
| set `cancelled: true` on a supplier payment, in the same commit that voids or deletes its check | `supplierPay` |
| the same without touching the check, or on a payment with no `check` | nobody |
| set `cancelled: true` and `at` (= request time) on a payment, in the same commit that voids its check | `bank` |
| the same without voiding the check | nobody |
| change `paid`, `open` on a sale | `bank` added to the current list |

- [ ] **Step 2: Run** `firebase emulators:exec --only firestore --project demo-ebs "node tests/rules.test.mjs"`. Expected: FAIL lines for the new cases only. If port 8787 is in use, another session owns it: use a copy of `firebase.json` with other ports, do not stop it.
- [ ] **Step 3: Write the rules.** Id check: `id == bank + '_' + string(int(no))`. Link check: `!existsAfter(entry) || getAfter(entry).data.void == true`, where `entry` is `bankEntries/$(resource.data.check)`.
- [ ] **Step 4: Settings.** New choice `banks: {name:'Checking accounts', info:'Checks, deposits, interest and balances of both accounts.', cols:['bankEntries'], note:'Supplier payments, customer payments and expenses made by check stay as they are.'}`. When `bankEntries` is deleted, also here and in "All data", `meta/banks` gets `{list:{}}` through `fixes`. Add `bankEntries` to the delete list in the rules and to `COL_NAMES` as "checking account entries". Test: after `wipe('banks')`, `bankEntries/1` is gone and `meta/banks.list` is `{}`; after `wipe('all')`, the same.
- [ ] **Step 5: Run** the rules test and `node tests/settings.test.mjs`. Expected: both pass.
- [ ] **Step 6: Commit** `Add the checking accounts permission and rules`.

### Task 3: Saving, clearing and cancelling

**Files:** Modify `ebs/js/bank-data.js`, `ebs/js/expenses.js` (`spendTx`). Test `tests/bank.test.mjs`, using the fake transaction from `tests/bills.test.mjs` with `delete` and `inc` added.

**Interfaces:**
- Consumes: Task 1; `putExpense`, `putReverse`, `spendTx`, `aud`, `stamp`, `inc`, `saleBalance`, `isUnpaid`, `taxBase`.
- Produces (all return `Promise<boolean>`):
  - `spendTx(done, news, fn, drawer = true)`: `drawer = false` skips the closed-day check. Existing callers do not change.
  - `saveCheck({bank, no, date, kind:'sup'|'exp'|'other', who, note, amount, cat, supplier, cuts, wht})`. `cuts` = `[[restockId, gross], ...]`. For `sup` the check amount is the sum of `cuts` minus `wht`.
  - `saveBankEntry({bank, kind, date, amount, tax, note})`
  - `voidNumber(bank, no)`: a void check with amount 0
  - `setCleared(id, on, date)`, `depositCheck(id, bank)`
  - `cancelEntry(id, how:'void'|'delete', why)`: also "Bounced" for customer checks (`how` = `'void'`)
  - `saveStart(bank, start|null, from)`

- [ ] **Step 1: Write the failing tests**, one per behavior, each asserting the resulting records:
  - Check for two deliveries (4,480,000 and 2,240,000, tax 60,000): entry `amt` -6,660,000; two `supplierPayments` with `method:'Check'`, `ref` = number, `checkDate`, `check`, `wht` 40,000 and 20,000, `cert:''`; both restocks `open:false`; `net['2026-12']` -6,660,000; `last` updated.
  - Partial amount over two deliveries: the second stays `open:true` with the right `paid`.
  - A delivery already paid on another device, a repeated number, tax equal to or above the amount, amount 0: refused, nothing written.
  - Expense check: one expense with `fromSales: 0`, `src:'check'`, full amount, dated today even when the check is post-dated. Refused when today is closed; a supplier check is not.
  - "Other": no payment and no expense.
  - Bank charge: entry -50,000 and an expense in category "Bank charges" with `src:'check'`. Interest 12,500 with tax 2,500: `amt` 10,000, `int` and `tax` for 2026 updated.
  - Void a supplier check: `net` back to 0, payments `cancelled:true`, restocks `paid` restored and `open:true`, number kept. A reversed restock keeps `open:false`. "Typed wrong": the entry is gone and its number can be saved again.
  - Void an expense check: opposite expense `<id>_x`, `fromSales` 0.
  - Customer check of 5,000,000: saving changes no totals. `setCleared(id, true, '2027-01-04')` adds to `net['2027-01']`; undo returns it to 0 and `date` to `got`. Bounce: payments `cancelled:true` with a new `at`, sales `paid` restored, `open:true`; a voided or deleted sale keeps `open:false`. Bounce while cleared: refused. Clear without a bank: refused.
  - Clearing or cancelling the same entry twice: the second is refused, totals change once.
- [ ] **Step 2: Run** `node tests/bank.test.mjs`. Expected: FAIL, `saveCheck` not defined.
- [ ] **Step 3: Implement.** In each transaction: read everything first, re-check the entry's current state, then write. Totals use `inc()` with `set(..., {merge:true})`; `miss` must be replaced, not merged, so removed numbers need `FieldValue.delete()`. Audit actions: `CHECK_ISSUE`, `CHECK_VOID`, `CHECK_DELETE`, `CHECK_CLEAR`, `CHECK_UNCLEAR`, `CHECK_DEPOSIT`, `CHECK_BOUNCE`, `BANK_ENTRY`, `BANK_ENTRY_DELETE`, `BANK_START`.
- [ ] **Step 4: Run** `node tests/bank.test.mjs`, `node tests/bills.test.mjs`, `node tests/pay.test.mjs`. Expected: all pass.
- [ ] **Step 5: Commit** `Save, clear and cancel checks`.

### Task 4: The Checking Accounts page

**Files:** Create `ebs/js/bank.js`. Modify `ebs/index.html` (nav item after Expenses, icon from the mockup; script tag), `ebs/js/main.js` (`LQ.bank`, `pages.bank`), `ebs/css/style.css` (mockup styles, under `.hrp`), `tests/bank.test.mjs`.

**Interfaces:**
- Consumes: Tasks 1 and 3; `hrModal`, `hrEnd`, `soft`, `CATS`.
- Produces: `bankPage()`, `openBanks()` (returns the month query), `checkForm({no, supplier, list})` where `list` = that supplier's unpaid deliveries, `BANK_VIEW` (`'all'|'rcbc'|'mbtc'`).

- [ ] **Step 1: Write failing tests on `bankPage()` output** with sample data: both banks show two cards, a Bank column and no Balance column; one bank with a starting balance shows a Balance column; "Not cleared" includes customer checks; a payee named `<b>x</b>` is escaped; without the `supplierPay` or `expenses` permission, the form leaves out that choice, and without `expenses` the entry form leaves out Bank charge.
- [ ] **Step 2: Run** `node tests/bank.test.mjs`. Expected: FAIL, `bankPage` not defined.
- [ ] **Step 3: Implement from the mockup.** Queries: `bankEntries` by `date` range for the shown month (the page query, D), `bankEntries` where `open == true`, and `meta/banks`. The last two stay on for the session, like `watchBills`. Bank and status filters work on loaded rows. While `meta/banks` or the open checks load, show "Loading…"; on error, a note with role `alert`. Never show a balance from a saved copy as if it were current: wait for a server answer, as `cashNowOr` does.
- [ ] **Step 4: Add "Amount to settle" to the supplier choice** (not in the mockup). Prefilled with the ticked total, and can be lowered, because the current supplier form allows partial payments. Applied oldest first with `payCuts`. The tax is `Σ taxOf(cut, supplier)` until typed over. When opened from this page, the suppliers come from `dayList('suppliers')` and deliveries are read only for the chosen supplier.
- [ ] **Step 5: Run** `node tests/bank.test.mjs`. Expected: pass.
- [ ] **Step 6: Commit** `Add the Checking Accounts page`.

### Task 5: Suppliers

**Files:** Modify `ebs/js/suppliers.js`, `tests/suppliers.test.mjs`.

**Interfaces:** Consumes `checkForm({supplier, list})`.

- [ ] **Step 1: Write failing tests:** a cancelled payment is left out of the 2307 quarters, `loadOwed` certificates, `giveCert` and `supBack`; in the Payments table it shows a "Cancelled" tag.
- [ ] **Step 2: Run** `node tests/suppliers.test.mjs`. Expected: FAIL on the new assertions.
- [ ] **Step 3: Implement.** In `openSupPay`, choosing Check opens `checkForm` when `can('bank')`. Without that permission the current form stays as it is. After saving, reload the supplier page with `supplierDetails(id)`. Cancelling a check whose 2307 was given (`cert` not empty) says so in the dialog first.
- [ ] **Step 4: Run** `node tests/suppliers.test.mjs`. Expected: pass.
- [ ] **Step 5: Commit** `Pay suppliers by check from the checking accounts`.

### Task 6: Customer payments

**Files:** Modify `ebs/js/customer-trail.js` (`openPay`, `savePay`, `pay`, payments table), `ebs/js/accounts.js` (`hist`), `ebs/js/sales.js` (`deleteSale`, `confirmDelete`), `tests/payment.test.mjs`, `tests/sale.test.mjs`, `tests/analytics.test.mjs`.

**Interfaces:** Produces `openPay(list, trail, picked)`, `picked` = sale ids ticked at first. From Receivables, `list` is every loaded unpaid sale of the same customer.

`old-balance` rewrites lines in the same functions. If it is merged by now, start from the merged code: use `saleName(s)` for the labels, and its records can be ticked too. If not, use `DR ...` and tell the owner that whichever lands second needs a merge.

- [ ] **Step 1: Change `payment.test.mjs` to the tick form and add failing cases:** all current cases still hold for one sale; P500 over sales of P385 and P147.50 gives 38500 and 11500, and the second stays open; Check adds one `customer` entry with `open:true`, `got`, both `pays`, and `check` on each payment; "Not yet decided" gives `bank:''`; Cash adds no entry; a check without a number is refused; the payment date and the date on the check are kept apart.
- [ ] **Step 2: Add failing cases to `sale.test.mjs`:** deleting a sale paid by an open check of its own voids the entry; refused when the check is cleared, with "Undo Cleared in Checking Accounts first."; refused when the check also paid other sales, with "This check also paid other sales. Mark it as bounced in Checking Accounts first."
- [ ] **Step 3: Add to `analytics.test.mjs`:** a bounced payment (`cancelled`, new `at`) leaves the saved copy and its sale is read again.
- [ ] **Step 4: Run** the three tests. Expected: FAIL on the new cases.
- [ ] **Step 5: Implement.** Everything in one batch through `send()`. Show "Cancelled" in the customer's Payments table and in History.
- [ ] **Step 6: Run** the three tests. Expected: pass.
- [ ] **Step 7: Commit** `Put customer checks in the checking accounts`.

### Task 7: Whole-app check

**Files:** Modify `tests/seed.mjs` (accounts, checks, a customer check, `bank` for admin), the spec status line.

- [ ] **Step 1: Run every test:** `for f in tests/*.test.mjs; do echo $f; node $f || echo FAILED; done`, and the rules test in the emulator. Expected: no FAILED.
- [ ] **Step 2: Try it in the browser** on a separate emulator, served from the worktree on a free port: issue, clear, void and "Typed wrong" for a supplier check; an expense check, then Reports counts it once; a customer check from Receivables as encoder, then clear and bounce as admin; record a customer check offline and reconnect; both banks and each filter; 375px and 1280px wide; no console errors.
- [ ] **Step 3: Count the reads** when the page opens. Expected: 1 + entries of the month + open checks.
- [ ] **Step 4: Commit** `Seed data for checking accounts`, then show the owner the localhost link. Merging and publishing each need the owner's OK. Rules go live before the app.
