# Fewer Firestore reads

**Why:** the app reads whole lists again and again. Approved by the owner on 2026-12-23.

## Approaches for products
- **A. Read only changed products (picked).** The device already holds the list, so search, low stock and offline keep working.
- B. Load on search. Rejected: low stock, stock value and duplicate checks need the full list.
- C. One record for the whole list. Rejected: every sale would write to it, and writes would collide.

## Release 1
- **Customers and suppliers in the forms:** one server load a day per device, then the saved copy. "Refresh list" reads again. If the saved copy has fewer records than the last load, it is read again. Posting a restock reads its one supplier, so the last restock date and tax settings are current.
- **Stock History:** latest 50, then 50 more per "Show older". The balance counts back from the current stock.
- **Sales Records, Stock Ledger, Price History, Restocks, Audit Log:** latest 50. "Show older" goes to 200, then 200 more each time. It is one live query, so older rows never show an old status. Search covers loaded rows. Sales export still covers at least the latest 200.
- **Products:** every write also sets `products.upAt` (server time). Nothing reads it yet.

Deploy order: rules and indexes first, then the app. The old rules reject writes that carry `upAt`, which would block sales.

## Release 2, a few days later, when every device has release 1
- Start from the saved product list and listen only to `upAt` after the newest one held, less one minute.
- Read the full list again every 7 days, or when the saved list is shorter than expected.
- A device still on the old app does not set `upAt`, so others would miss its stock changes. That is why this waits.

## Not changed
Dashboard, Analytics, Cash on Hand and Payroll already read limited data.
