# Mobile encoder: design

Status: approved by the owner on 2026-12-22, with approach 1. Borrow Items was added and approved the same day. Built and tested in the emulator on 2026-12-22; not yet published or tried on a real A07. Mockup: `mockups/mobile-encoder.html`. Changed while building: a restock picks a supplier record and has a due date, as on the desktop since the Suppliers page.

## Why
Encoders need to enter sales and restocks from a phone, not only from the PC. Most entries are typed from paper DRs after the sale; some are typed in front of the customer. It must feel fast on a Samsung Galaxy A07.

## Decided by the owner
- A new page for encoders, installed as a PWA. Same sign-in, roles and permissions as the desktop.
- Encode sales and restocks. Items are found by name.
- Only encoders who are given the permission can restock.
- Taglish. Stock movements say "Sales (Benta)" and "Adjustment ng Stock".
- Look up an item: stock left, movements, price and Puhunan. The price can be changed.
- Borrow items and return them.
- A bell shows price changes only, and only while the app is open. The reason stays optional.
- If a price changes while a sale is unfinished, the form warns and the encoder chooses.

## Proposed, then confirmed by the owner
- Changing a price needs the existing `price` permission, given per user, as with restock.
- Puhunan is the latest supplier price (`base`), the desktop's "Base Price". It is not the average cost used in profit reports.
- Saving a restock or a new price needs internet. A sale does not.
- Movements show the latest 20 and leave out customer names, to keep reads low.
- Editing the price in a sale changes that sale only.

## Borrow Items: proposed, then confirmed by the owner
- Both directions, as on the desktop: we borrowed, and we lent. Uses the `sales` permission, which encoders already have.
- Only stores marked "Partner store" on the desktop can be chosen.
- Lending more than the stock is blocked. A return can be partial, up to what is still open, and never more than the stock when we give items back.
- Borrowing or lending can be saved offline, like a sale. A return needs internet, so two people cannot record the same return twice from old lists.
- Settling with money, and lends made before the Borrow page existed, stay on the desktop.

## Approaches
1. **A separate light page that shares the desktop's posting code (recommended).** Fast to open, and stock and cost are calculated in one place. The desktop Sales and Restock code must be split a little and tested again.
2. **Make the desktop app fit a phone.** No new page, but the phone also loads the dashboard, analytics and admin code.
3. **A separate app with its own copy of the calculations.** The desktop is untouched, but the two copies can drift apart and give different stock or cost.

## Screens
- **Home:** sale, restock (hidden without permission), item lookup, unfinished drafts, today's entries by this user with their sync status, bell.
- **Sale:** date, DR, customer, account, items, payment; PO, SI and notes are folded. Lost needs a reason. Going over the stock needs a reason. "I-save, tapos sunod na" keeps the date and payment mode.
- **Restock:** date, invoice, supplier, items with Puhunan, delivery, other charges, notes. New selling price appears only with the `price` permission.
- **Item:** stock, price, Puhunan, movements, change price. A price below Puhunan needs a second tap.
- **Borrow Items:** open items in two tabs with the store, date, quantity left and overdue date; a button to borrow or lend; a return sheet with the quantity. The return is dated today.
- **Updates:** old price, new price, reason if there is one, who and when. Tapping one opens the item.
- **Sign in:** email and password only. Not in the mockup.

## How it works
- New folder `ebs/m/` with the page, its script and style, a manifest, icons and a service worker. It loads `js/core.js` from the desktop. The app files are cached, so it opens without internet. A new version starts on the next open, never in the middle of a form.
- The part of `postSale`, `postRest`, `editPrice`, `saveBorrow` and `saveSettle` that builds the writes moves to a shared `js/post.js`; `aud`, `reportConflict`, `checkOutbox` and `send` move to `js/outbox.js`. Forms and dialogs stay where they are.
- **Saving a sale never waits for the network.** It is stored on the phone and marked "Hindi pa na-sync" until the server confirms. If the server rejects it, the user is told and it goes to Sync Conflicts, as now.
- **Restock** first reads its items from the server with a time limit, so the average cost uses the current stock. If that fails, it stays a draft.
- Drafts are saved per user as they type. The Android Back button goes back one screen. Save is disabled after the first tap.
- Signing out with unsynced records shows a warning first.
- New customers follow the desktop: an unknown name is accepted, and adding a customer record needs the `customers` permission.

## Firestore reads
| When | Reads |
|---|---|
| Opening the app | user profile, and changed products only; the full product list again if the phone was offline for over 30 minutes |
| Customer list | up to 500, once a day per phone (the desktop does it on each sale form that searches customers) |
| Today's entries | one per own record today |
| Opening an item | up to 20 |
| Borrow Items | one per open borrow record; partner stores once a day |
| Saving a return | two |
| Bell | up to 20 the first time, then one per new price change |
| Saving a restock or a price | one per item |

## Database changes
- Six new indexes: `movements` by item and time, `priceHistory` by type and time, and `sales`, `restocks`, `borrows` and `borrowReturns` by user and time. The last four let today's list include older DRs encoded today. Check the live project for existing indexes before deploying.
- No rule changes expected. Existing rules already cover `sales`, `restock` and `price`.
- The bell reads selling-price entries in `priceHistory`. What was read is remembered per phone. A user's own changes are not counted.

## Checks
- Existing pricing, payment and rules tests still pass after the split, and the desktop posts the same records as before.
- New tests: a sale and a restock from the phone write the same records as the desktop; a stale stock figure does not change the average cost.
- On a real A07: install, open without internet, save a sale offline and sync it, Back button, keyboard over the form, and opening speed.

## Not in version 1
Editing, voiding, sales returns, paying for borrowed items, printing, barcode scanning, adjusting stock, and notifications while the app is closed.

## Known limits
- Customers can see Puhunan if they look at the screen.
- Two phones that sell the last item while offline can push stock below zero, as on the desktop.
- A price change made from a restock has no reason, so the bell says it came from a restock.
