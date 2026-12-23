# Special order tag: design

Status: approved by the owner on 2026-12-22 (tag only).

## Why
Some items are ordered once for one customer. They still need a product record so stock, cost, profit and history stay right. But once sold, they sit in the Restock list forever.

## What it does
- Add product has a "Special order" checkbox. Edit can turn it on or off.
- A "Special order" tag shows in Products and in item search.
- Tagged items never appear in the Restock list, the "Items to restock" count or the Analytics running-out warning. They stay in the slow-stock list, so unclaimed orders are seen.
- At 0 stock: "Waiting for stock" before it arrives, "Special order, done" after it sold.
- Done items are hidden in Products unless searched or the "Special orders" filter is on.

## Approaches
- **A. Tag on the item (picked).** `products/{id}.special`. Smallest change, no added reads.
- **B. One generic "Special order" item.** Fast to encode, but mixes the costs and history of different items.
- **C. Separate page** with customer, deposit and status. More work and more reads.

## My calls
- An item counts as received when it has a supplier price (`base`), which Record Stock sets. Opening stock on a special order also sets it.
- An item with borrowed or lent pieces is never "done".

## Not included
Customer, deposit, CSV import, mobile encoder.

## Known limits
- Rules must be published before the tag can be changed in Edit.
- An older item tagged after it sold out, with no Record Stock since `base` was added, shows "Waiting for stock".
- If its only restock is reversed, it can show as done. Search or the filter still finds it.
