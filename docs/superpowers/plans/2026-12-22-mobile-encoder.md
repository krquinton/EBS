# Mobile Encoder Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An installable phone page where encoders enter sales and restocks, look up stock and Puhunan, change prices, borrow and return items, and see price updates.

**Architecture:** A new page in `ebs/m/` loads `ebs/js/core.js` plus two files split out of the desktop code: `post.js` (builds the database writes) and `outbox.js` (sends them safely). Phone-only rules sit in a pure file, `m/logic.js`, that Node can test. A service worker caches the app files.

**Tech Stack:** Plain HTML, CSS and scripts with no build step. Firebase compat SDK 10.12.2. Node `assert` tests. Firebase emulators.

**Spec:** `docs/superpowers/specs/2026-12-22-mobile-encoder-design.md`. Screens and exact Taglish copy: `mockups/mobile-encoder.html`.

## Global Constraints

- No new dependencies and no build step.
- The desktop must write exactly the same records as before.
- Money is stored in centavos (integers). Dates use `today()` from `core.js` (Manila).
- Restock needs the `restock` permission; changing a price needs `price`. No Firestore rule changes.
- Puhunan is `basePrice(p)`, never `p.cost`. Sale lines still store `cost: p.cost` for profit.
- Saving a sale never waits for the network. Saving a borrow does not wait either. Saving a restock, a price or a return needs a fresh server read, limit 8 seconds.
- Copy, colours and layout follow the mockup, without its "Mockup options". Touch targets are at least 44px and inputs at least 16px.
- Escape every stored value with `esc()` before it joins HTML.
- Never test writes against the live project `ebsuzara`. Use the emulator (Task 3).

## Review Focus

1. A price typed as `1,250` must be ₱1,250.00, not ₱1.00. (Task 2)
2. A DR dated yesterday but encoded now must appear under "Na-encode ngayon". (Task 4)
3. Opening with no signal must not sign the user out. (Task 4)
4. Connected to Wi-Fi with no real internet: the sale form must still close at once. (Task 5)
5. A customer added on the desktop today must be findable before the daily refresh. (Task 5)

## Files

| File | Responsibility |
|---|---|
| `ebs/js/outbox.js` (new) | `aud`, `reportConflict`, `checkOutbox`, `queue`, `send` |
| `ebs/js/post.js` (new) | `buildSale`, `buildRestock`, `buildPrice`, `buildBorrow`, `buildSettle`, and `IN_OUT`, `settled`, `leftOf` |
| `ebs/js/main.js`, `sales.js`, `restock.js`, `products.js`, `borrow.js`, `ebs/index.html` | use the two files above |
| `ebs/js/core.js` | emulator switch only |
| `ebs/m/index.html`, `style.css`, `app.js` | phone page |
| `ebs/m/logic.js` | pure rules: totals, checks, search, balances, updates |
| `ebs/m/sw.js`, `manifest.webmanifest`, `icon-192.png`, `icon-512.png` | install and offline |
| `firestore.indexes.json` (new), `firebase.json` | indexes |
| `tests/post.test.mjs`, `tests/mobile.test.mjs`, `tests/seed.mjs` (new), `tests/pricing.test.mjs`, `tests/borrow.test.mjs` | tests |

The spec named one shared file. It is two because the existing tests inject their own `send` and `aud`, which would clash with one combined file.

## Before Task 1

- [ ] The working tree already holds finished but uncommitted work (Analytics, Borrow, pricing). With the owner's OK, commit it first as its own commit, without `ebs.zip`, so this work can be reviewed and undone on its own.
- [ ] Run `node tests/pricing.test.mjs`, and the same for `payment`, `adjust`, `borrow` and `analytics`. All must print that their checks passed.

---

### Task 1: Share the desktop posting code

**Files:**
- Create: `ebs/js/outbox.js`, `ebs/js/post.js`, `tests/post.test.mjs`
- Modify: `ebs/js/main.js:58-74` (leave `fmt` there), `ebs/js/sales.js:71-88`, `ebs/js/restock.js:8-32`, `ebs/js/products.js:124-129`, `ebs/js/borrow.js`, `ebs/index.html`, `tests/pricing.test.mjs:13`, `tests/borrow.test.mjs`

**Interfaces (produces):**
- `buildSale({date,customer,customerId,account,accountId,mode,dr,po,si,notes,negReason,lines:[{pid,name,qty,price,cost}]})` → `{bt,id,total,meta}`
- `buildRestock({date,supplier,ref,notes,other,delivery,lines:[{pid,name,qty,cost,np}]})` → `{bt,id,total,meta}`; `np` is `null` when unchanged; stock and old cost come from `P`
- `buildPrice(pid,price,reason)` → `bt`
- `buildBorrow({dir,partner,partnerId,date,due,notes,lines:[{pid,name,qty,cost}]})` → `{bt,id,meta}`
- `buildSettle({b,l,kind,q,price,date,mode})` → `bt`; the whole existing write logic of `saveSettle`, so the desktop's money payments move too
- `queue(bt,meta)` → Promise: records `meta` in `localStorage.ob`, commits, removes it when confirmed; on rejection removes it, calls `reportConflict`, and rethrows
- `send(bt,ok,meta)` → unchanged behaviour, now built on `queue`

- [ ] **Step 1: Write `tests/post.test.mjs`** with a fake batch, in the style of `pricing.test.mjs`. Before moving any code, run the current `postSale` and `postRest` on the inputs below and save their writes as the expected values. Assert:

```js
// sale: 2 lines, Charge, one line over stock
assert.deepEqual(writes, expectedSaleWrites);
assert.equal(sale.open, true); assert.equal(sale.total, 53000); assert.equal(sale.negReason, 'Recount');
// Lost sale
assert.equal(movement.type, 'LOSS'); assert.equal(sale.open, false);
// restock: 2 lines, delivery 10001 centavos, one new selling price
assert.deepEqual(writes, expectedRestockWrites);
assert.equal(lines[0].alloc + lines[1].alloc, 10001);
// queue
assert.equal(JSON.parse(localStorage.ob).length, 1);   // while pending
assert.equal(JSON.parse(localStorage.ob).length, 0);   // after confirm, and after rejection
assert.equal(conflicts, 1);                            // after rejection only
```

- [ ] **Step 2: Run** `node tests/post.test.mjs`. Expected: FAIL, `post.js` not found.
- [ ] **Step 3: Create both files by moving the existing code.** Validation, dialogs and form reading stay in the desktop functions. Build after the confirm dialog, so stock is current. Load `outbox.js` then `post.js` right after `core.js` in `ebs/index.html`. In `pricing.test.mjs` and `borrow.test.mjs`, evaluate `post.js` before the file under test. The assertions in `borrow.test.mjs` must not change; they prove Borrow still writes the same records.
- [ ] **Step 4: Run all Node tests.** Expected: all pass.
- [ ] **Step 5: Commit** `Share sale, restock, price and borrow posting code`.

### Task 2: Phone rules

**Files:** Create `ebs/m/logic.js`, `tests/mobile.test.mjs`

**Interfaces (produces):**
- `money(v)` → centavos; removes commas and spaces; `NaN` when not a number, `0` when blank
- `newDraft(kind,date,keep={})` → `{k,date,mode,who,whoId,acc,accId,dr,po,si,notes,due,other,del,lines:[]}`; `kind` is `s`, `r`, `bi` (we borrowed) or `bo` (we lent); keeps only `keep.date` and `keep.mode`; mode defaults to `Cash`. A line is `{pid,qty,price,np,ref}`, where `ref` is the selling price when it was added
- `draftTotal(d)` → centavos, with charges for a restock
- `checkDraft(d,stock)` → `{who?,lines?,notes?,charges?,due?}`, where `stock` is a function of item ID, with the mockup's messages
- `search(q,ids,P)` → ids whose name or SKU contains every typed word
- `balances(rows,stock)` → rows, newest first, each with `bal`, walking back from the current stock
- `mergeUpdates(old,fresh)` → newest first, unique by `id`, at most 20
- `checkReturn({dir,left,stock},q)` → an error message, or `''`
- `unread(ups,readAt,uid)` → count newer than `readAt` and not made by `uid`

- [ ] **Step 1: Write the tests.**

```js
assert.equal(money('1,250'), 125000); assert.equal(money(''), 0); assert.ok(Number.isNaN(money('abc')));
assert.deepEqual(pick(newDraft('s','2026-12-22',{date:'2026-12-20',mode:'Check',who:'X'})), {date:'2026-12-20',mode:'Check',who:''});
assert.equal(draftTotal({k:'r',lines:[{qty:'2',price:'250'}],del:'1,000',other:''}), 150000);
assert.ok(checkDraft({...sale,lines:[{qty:'0',price:'5'}]}).lines); assert.ok(checkDraft({...sale,lines:[{qty:'1',price:'abc'}]}).lines);
assert.ok(checkDraft({...sale,mode:'Lost',notes:' '}).notes); assert.deepEqual(checkDraft(sale), {});
assert.deepEqual(search('10mm bar',ids,P), ['bar10']);
assert.deepEqual(balances([{qty:-2},{qty:30},{qty:-5}],86).map(r=>r.bal), [86,88,58]);
assert.ok(checkDraft({...lend,lines:[{pid:'p',qty:'4'}]},()=>3).lines); assert.deepEqual(checkDraft({...lend,k:'bi',lines:[{pid:'p',qty:'4'}]},()=>3), {});
assert.ok(checkDraft({...lend,date:'2026-12-22',due:'2026-12-01'},()=>9).due);
for (const q of [0,1.5,4]) assert.ok(checkReturn({dir:'in',left:3,stock:9},q));
assert.ok(checkReturn({dir:'in',left:3,stock:2},3)); assert.equal(checkReturn({dir:'out',left:3,stock:0},3), '');
assert.equal(unread([{at:5,by:'a'},{at:5,by:'me'},{at:1,by:'a'}],2,'me'), 1);
```

- [ ] **Step 2: Run** `node tests/mobile.test.mjs`. Expected: FAIL, `logic.js` not found.
- [ ] **Step 3: Implement**, then run again. Expected: PASS.
- [ ] **Step 4: Commit** `Add mobile encoder rules`.

### Task 3: Indexes and a safe test database

**Files:** Create `firestore.indexes.json`, `tests/seed.mjs`. Modify `firebase.json`, `ebs/js/core.js:1-4`

- [ ] **Step 1: Add six indexes:** `movements` (`pid` asc, `at` desc), `priceHistory` (`type` asc, `at` desc), `sales` (`by` asc, `at` desc), `restocks`, `borrows` and `borrowReturns` (each `by` asc, `at` desc). Point `firebase.json` to the file.
- [ ] **Step 2: Add the emulator switch in `core.js`,** before `enablePersistence`: only when the host is `127.0.0.1` and `sessionStorage.emu` is `1` (set by opening the page with `?emu`). It uses project `demo-ebs`, auth port 9099 and Firestore port 8787. Every other host must be unaffected.
- [ ] **Step 3: Write `tests/seed.mjs`,** using the REST helpers' style in `rules.test.mjs`: 300 products, 5 customers with accounts, two of them partner stores, open borrows in both directions, and three users: encoder, encoder with `restock` and `price`, and a disabled encoder. Refuse to run unless the target is `127.0.0.1`.
- [ ] **Step 4: Verify.** Run `firebase emulators:start --project demo-ebs`, then `node tests/seed.mjs`, then open the desktop with `?emu` and sign in. Expected: 300 seeded products and no requests to `firestore.googleapis.com`.
- [ ] **Step 5: Commit** `Add indexes and emulator setup`.

### Task 4: Sign in and home

**Files:** Create `ebs/m/index.html`, `ebs/m/style.css`, `ebs/m/app.js`

**Interfaces (produces):** `show(view,arg)` pushes a history entry and draws; `back()`; `drafts` `{s,r,bi,bo}` saved in `localStorage['m.draft.'+uid]`; `saveDrafts()`

- [ ] **Step 1: Sign in** with email and password. Load `users/{uid}`. Missing or inactive: show a message and sign out. A network error: use the cached profile, or show "Walang internet. Subukan ulit." with a retry button. Never sign out on a network error.
- [ ] **Step 2: Home,** as in the mockup, with the product listener and today's entries: `by == me.uid` and `at >=` midnight in Manila, newest first, limit 100, with `includeMetadataChanges` for the sync status. Query `restocks` only with the `restock` permission, and `sales`, `borrows` and `borrowReturns` only with `sales`. Show the Sale and Borrow tiles only with `sales`. Restart the queries when the app returns on a new day.
- [ ] **Step 3: Sign out** from the user's name. When `ob` holds this user's records, warn with `uiConfirm` first.
- [ ] **Step 4: Call `checkOutbox()`** on start and when the phone comes online.
- [ ] **Step 5: Verify in the emulator at 360 and 384px:** plain encoder has no restock button; disabled encoder is refused; reload with the network off keeps the user signed in; a sale dated yesterday but saved now is listed; Android Back goes to the previous screen.
- [ ] **Step 6: Commit** `Add mobile sign-in and home`.

### Task 5: Encode a sale

**Files:** Modify `ebs/m/app.js`, `ebs/m/style.css`

**Interfaces:** Consumes `buildSale`, `queue`, `newDraft`, `checkDraft`, `draftTotal`, `search`. Produces `finder(kind)`, `itemLines(draft)` and `reviewSheet(draft)`, reused by Task 6.

- [ ] **Step 1: Build the form, search and review sheet** from the mockup. Show at most 50 results and update only the list while typing.
- [ ] **Step 2: Customers.** Load up to 500 from the server once a day, otherwise from the cache. When nothing matches, offer "I-update ang listahan" (server read), "Gamitin ang pangalan", and, with the `customers` permission, "Idagdag sa customers" with the same fields as `quickAddCustomer`. A typed name that equals exactly one customer uses that customer's ID. Load accounts when a customer is chosen.
- [ ] **Step 3: Price changed while open.** Compare `ref` with `P[pid].price` and show the mockup's two choices.
- [ ] **Step 4: Save.** Disable the buttons on the first tap, `buildSale`, call `queue` without waiting, clear the draft, then open the next form or home. On rejection, show the reason with `uiAlert`.
- [ ] **Step 5: Verify in the emulator:** the saved sale matches the same sale entered on the desktop, except ID and time; double tap saves once; with the emulator stopped but Wi-Fi on, the form closes at once and the entry says "Hindi pa na-sync", then "Na-sync na" after restart; reload in the middle keeps the draft; a customer added on the desktop is found after "I-update ang listahan"; going over stock and Lost both need a reason.
- [ ] **Step 6: Commit** `Add mobile sales`.

### Task 6: Restock, item lookup and price change

**Files:** Modify `ebs/m/app.js`, `ebs/m/style.css`

**Interfaces:** Consumes `buildRestock`, `buildPrice`, `balances`, Task 5's parts. Produces `freshProducts(pids)` → Promise: one server query per 30 IDs, updates `P`, rejects after 8 seconds.

- [ ] **Step 1: Restock.** `await freshProducts`, then `buildRestock` and `queue`. On failure, keep the draft and show the mockup's message. Show "Bagong presyo ng benta" only with `price`.
- [ ] **Step 2: Item page.** Query `movements` by `pid`, `at` descending, limit 20. Low stock follows the desktop: `ours(id) <= P[id].restock`. Labels:

| Type | Label | Type | Label |
|---|---|---|---|
| SALE | Sales (Benta) | BORROW_RETURN | Ibinalik ang hiniram |
| REVERSAL | Sales na binawi | BORROW_IN | Hiniram natin |
| SALE_EDIT_ADJUSTMENT | Sales na binago | BORROW_IN_RETURN | Ibinalik natin |
| SALE_DELETE_ADJUSTMENT | Sales na binura | LEND_OUT | Ipinahiram |
| SALE_RETURN | Ibinalik ng customer | LEND_RETURN | Ibinalik sa atin |
| LOSS | Nawala o nasira | RESTOCK | Restock |
| BORROW_OUT | Hiniram sa atin | RESTOCK_REVERSAL | Restock na binawi |
| ADJUSTMENT | Adjustment ng Stock | OPENING | Panimulang stock |

- [ ] **Step 3: Price change.** `freshProducts([pid])`, `buildPrice`, `queue`. A price below Puhunan needs a second tap. The reason is optional.
- [ ] **Step 4: Verify in the emulator:** change stock on the desktop while the phone is offline, reconnect, restock on the phone, and confirm the average cost uses the new stock; offline restock and price change are refused and keep what was typed; a plain encoder sees no price button; opening an item reads at most 20 movements.
- [ ] **Step 5: Commit** `Add mobile restock, item lookup and price change`.

### Task 7: Borrow and return

**Files:** Modify `ebs/m/app.js`, `ebs/m/style.css`

**Interfaces:** Consumes `buildBorrow`, `buildSettle`, `leftOf`, `checkReturn`, `freshProducts`, and Task 5's `finder`, `itemLines`, `reviewSheet`.

- [ ] **Step 1: Open list.** Listen to `borrows` where `open == true` only while the screen is open. Two tabs with counts, newest first, one row per item with something left, overdue in red.
- [ ] **Step 2: Borrow and lend forms** from the mockup: date, "Isauli bago ang", partner store, items without prices, notes. Partner stores come from the customer list already cached in Task 5, filtered by `partner === true`; when empty, show the mockup's hint and "I-update ang listahan". Save with `buildBorrow` and `queue` without waiting.
- [ ] **Step 3: Return.** Read the borrow record and its product from the server within 8 seconds, run `checkReturn` again on the fresh figures, then `buildSettle` with `kind: 'item'` and today's date, and `queue`. On failure, keep the sheet open with the message.
- [ ] **Step 4: Item page:** show open quantities from `P[pid].owe` and `P[pid].lent`; this adds no reads.
- [ ] **Step 5: Verify in the emulator:** borrow, lend and partial return write the same records as the desktop; returning the rest removes the row; when the desktop returns an item first, a phone holding the old list is refused; an offline borrow syncs later; an offline return is refused; lending over stock is blocked.
- [ ] **Step 6: Commit** `Add mobile borrow and return`.

### Task 8: Price updates bell

**Files:** Modify `ebs/m/app.js`, `ebs/m/style.css`

**Interfaces:** Consumes `mergeUpdates`, `unread`. Stores the list in `localStorage['m.ups.'+uid]` and the last read time in `localStorage['m.read.'+uid]`.

- [ ] **Step 1: Listen** to `priceHistory` where `type == 'SELLING'` and `at >` the newest stored entry (7 days ago the first time), newest first, limit 20. Skip entries still pending.
- [ ] **Step 2: Badge, toast and list** as in the mockup. Without a reason, hide that line; if `src` is `Restock`, show "Galing sa restock".
- [ ] **Step 3: Verify in the emulator:** a desktop price change shows within a few seconds with its reason; the user's own change adds no badge; reading clears the badge and stays cleared after reload; reopening reads only new entries.
- [ ] **Step 4: Commit** `Add price updates bell`.

### Task 9: Install and offline

**Files:** Create `ebs/m/sw.js`, `ebs/m/manifest.webmanifest`, two icons. Modify `ebs/m/index.html`, `tests/mobile.test.mjs`

- [ ] **Step 1: Write the test.** Hash every local file in the service worker's `FILES` list and assert it equals `VERSION` in `sw.js`, printing the expected value. This stops a release that phones would never receive.
- [ ] **Step 2: Manifest:** name `EBS Encoder`, `display: standalone`, relative `start_url` and `scope`, theme `#5140b8`, both icons `any maskable`.
- [ ] **Step 3: Service worker:** cache-first for `FILES` (phone page, `core.js`, `outbox.js`, `post.js`, three Firebase scripts), cache-on-first-use for the Google fonts, and nothing else, so Firestore and sign-in traffic are never cached. Fetch with `cache: 'reload'`. No `skipWaiting`, so an update starts on the next open. Delete old caches on activate.
- [ ] **Step 4: Verify:** the test passes; the page opens with the network off; a changed file with a new `VERSION` appears on the next open and never reloads an open form.
- [ ] **Step 5: Commit** `Make the mobile encoder installable`.

### Task 10: Check everything, then publish

- [ ] **Step 1: Run all Node tests** and `firebase emulators:exec --only firestore --project demo-ebs "node tests/rules.test.mjs"`. Expected: all pass.
- [ ] **Step 2: Desktop check in the emulator:** post one sale and one restock, change one price, borrow one item, return part of it and pay for the rest. Expected: same records as before Task 1.
- [ ] **Step 3: Ask the owner before each live step.** Check the active GitHub account first (`krquinton` is needed). List the live indexes, then deploy only indexes: `firebase deploy --only firestore:indexes --project ebsuzara`. Answer no if it offers to delete an index. Wait until all six are ready, then publish `ebs/` to `gh-pages` as in earlier releases.
- [ ] **Step 4: On the A07,** at `https://krquinton.github.io/EBS/m/`: install, open in airplane mode, encode one agreed test sale offline and sync it, check that the keyboard does not cover the field or Save button, and time opening and search. Report the measured times. The owner decides how to reverse the test sale.
