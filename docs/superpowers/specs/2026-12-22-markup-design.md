# Markup and low-price warnings: design

Status: approved by the owner on 2026-12-22, built on 2026-12-23. Not committed or published yet.

## Why
The owner wants to know the average markup (patong) on our items, and to be warned when an item sells for too little. Today Analytics only warns when a price is below cost.

## Decided by the owner
- One minimum markup for the whole store, with a different minimum for some items.
- Minimums are saved in the database, so every Admin sees the same warnings.

## What it does
**Sales and earnings tab**, for the last 7 or 30 days:
- The store's average markup, and the store minimum with a Change button.
- A table of sold items: cost, average selling price, markup in pesos and percent, minimum, and a Low tag. Items furthest below their minimum come first. An item's own minimum is marked.
- Items sold with no recorded cost are listed separately and left out of the average.

**Needs your attention:** one warning listing active items whose current price is below the minimum over the latest supplier price, with the lowest price that meets the minimum. It appears even before anyone buys. The warning names the first three; the full list is a card in Sales and earnings, because items nobody bought are not in the table above.

## Rules
- Markup = (sold - cost) / cost. Averages are totals divided by totals, so items that sell more count more.
- Actual selling prices are used, so discounts are included.
- Returns are not subtracted, the same as "Items that earned the most".
- Exactly at the minimum is fine. Only below it is low.
- People with "Change selling price" can change minimums. Each change goes to the audit log.
- It only warns. It never blocks a sale or changes a price.

## Approaches
- **A. Database (picked).** `products/{id}.minUp` for an item's own minimum, `meta/pricing.minUp` for the store. Everyone sees the same warnings. Costs 1 more read per Analytics open and a rules update.
- **B. Store minimum fixed in the code.** No extra read, but changing it needs a programmer.
- **C. Saved in the browser.** No extra read or rules, but each computer would warn differently.

## My calls (the owner can change them)
- The store minimum starts at 10% until someone changes it. The owner has not named a number.
- Percentages are whole or decimal numbers from 0 to 1000. A blank item minimum means "use the store minimum".
- The warning is a money problem, so an Admin can mark it as checked.
- A checked warning comes back when the list, a price or a supplier price changes.
- Items with no selling price recorded (₱0) are not flagged as low.
- The table shows the 50 items furthest below their minimum.
- The existing "sold for less than we paid" warning stays.

## Known limits
- Results depend on recorded costs being right. Real data has not been checked, so the number of items flagged at 10% is unknown.
- New rules must be published before anyone can save a minimum.
