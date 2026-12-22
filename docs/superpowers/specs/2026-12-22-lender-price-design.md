# Price of borrowed items (Puhunan sa hiniraman)

Status: approved by the owner on 2026-12-22. Built and tested in the emulator the same day; not yet live. Mockup: `mockups/borrow-cost.html`.

**Why:** when we borrow an item we should know what the lender will charge if we pay instead of returning it, and see that price while we sell the item.

## What it does
- **Borrow form (phone and desktop, "We borrowed" only):** optional price each per item. Blank is saved as "not known yet"; anything typed must be above ₱0.
- **Open borrows:** each item shows its price and total, or "Wala pang puhunan". The price can be added or corrected later; the audit log keeps who changed it. On top: total to pay if nothing is returned, and how many items have no price.
- **Sale form (phone and desktop):** an item with units not yet returned shows the lender's price. Selling below it shows a warning; saving is still allowed.
- **Paying (desktop):** the price each is filled in from the lender's price, else from our own cost as before.

## Decisions
- Our own cost (Puhunan) and profit do not change when borrowing. Chosen by the owner over averaging it in at once. Known limit: a borrowed item sold before it is paid still uses our old cost for profit.
- `borrows.prices` is a map `{productId: centavos}`; a missing entry means not known. Old borrows need no change.
- `products.oweAt` is the latest lender's price, so a sale needs no extra reads and works offline. It only counts while `owe` is above 0. With two lenders, the last one entered shows in the sale; when a borrow is fully settled it moves to the newest one still open.
- Rejected: reading open borrows in the sale form (more reads, and the phone may be offline).

## Live change
`firestore.rules`: `prices` on borrows and `oweAt` on products, both with `sales` or `saleAdmin`, like the quantities beside them. Deploy the rules before the site.
