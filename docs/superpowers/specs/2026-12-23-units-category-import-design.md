# Units, categories and product import: design

Status: approved by the owner on 2026-12-23. Plan: `docs/superpowers/plans/2026-12-23-units-category-import.md`.

## Why
The store buys nails by the box and sells them by the kilo. EBS keeps one unit per item and whole numbers only, so it cannot record this. Desktop sale and restock forms use `parseInt`, so 2.5 is saved as 2 with no warning. The owner also wants items grouped, and about 1,360 real items imported with stock and base price.

## Decided by the owner
- Items have a Category.
- Units follow the list in `docs/product-import.xlsx`, not the old unit column.
- Buy in one unit, sell in another (box to kg).

## Approaches
- **A. Stock in the smallest unit sold, plus an optional pack (picked).** `unit: kg, pack: box, size: 25`. One stock number, one average cost. Matches `mockups/units.html`.
- B. Two products, one per box and one per kilo. No new fields, but every opened box needs a manual transfer, and stock and cost split in two.
- C. Stock in boxes with decimals. 1 kg becomes 0.04 box, and items like 1/150 of a roll never come out even.

## Data: `products/{id}`
| Field | Example | Rule |
|---|---|---|
| `category` | `Nails, Staples & Tie Wire` | Text, may be blank |
| `unit` | `kg` | Existing. Stock, cost, price and restock level are all per this unit |
| `pack` | `box` | Absent when there is no conversion. Must differ from `unit` |
| `size` | `25` | Units in one pack, above 0. Present only with `pack` |

- No new collection and no new reads. The category list comes from the products already loaded.
- Old products need no migration. Missing fields mean no category and no pack.
- Changing `size` never changes stock, because stock is not kept in packs.
- `unit` cannot be changed once the item has stock or something owed or lent. It would silently turn 75 kg into 75 pc.

## Quantity and money
- `kg`, `m` and `ft` accept up to 3 decimals. Every other unit stays whole.
- Stock is rounded to 3 decimals when read and compared, because repeated decimal increments drift (0.1 + 0.2). Reconcile uses the same rounding.
- Sale, restock, borrow, return and movement lines always store `qty`, `price` and `cost` per `unit`. When the user chose the pack, the line also keeps `pk: {u:'box', q:2, size:25}` for the receipt and history.
- `price` and `cost` on lines, and `products.cost` and `base`, may hold a fraction of a centavo. Example: a ₱132 box of 1,000 rivets is 13.2 centavos each. Without this, a pack price divided by its size loses money.
- Every line amount is rounded once, to a whole centavo: `Math.round(qty * price)`. Totals add the rounded lines. One shared helper replaces the separate `qty*price` sums.
- The last return of a line takes what is left of its amount, so partial returns never add up to more than the sale.

## Screens
- **Products:** Category column and filter; stock shows `75 kg` with `3 box` below it. Add and Edit get Category, Buy unit and Quantity per buy unit.
- **Sale:** a unit button (box or kg) on items with a pack. The price follows it.
- **Restock:** items with a pack must choose box or kg first. The line shows what is added to stock. It warns when the cost per unit is over 3 times, or under a third of, the last cost.
- **Borrow, return, count, adjust:** entered in `unit`, with decimals where allowed.
- **Phone page (`ebs/m`):** the same rules in sale, restock and borrow. It must ship together with the desktop.

## Import (CSV)
Columns: Name, Category, SKU, Unit, Opening Stock, Cost, Price, Restock Level, Convert?, Buy Unit, Qty per Buy Unit, Status. Other columns are ignored. Opening Stock and Cost are already per `Unit`; the importer does not convert.

A row is skipped with a reason when:
- Status is present and is not `OK`. Today such a row would be imported with 0 stock.
- Name is blank, or the name or SKU already exists in the app or earlier in the file.
- Convert? is Yes but Buy Unit or its quantity is missing, or Buy Unit equals Unit.
- Stock has decimals and the unit must be whole, or any number is negative or unreadable.

When Convert? is No, Buy Unit is ignored. The preview shows counts per category, the number of conversions, and total stock value, so the owner can compare with the workbook before confirming. Blank cost or price is allowed and counted in a warning.

Cost keeps its fraction of a centavo. Each product writes the same records as today: product, opening movement, and price history. Batches stay at 100 products.

**Cost of the import:** about 4,600 writes, once (free limit 20,000 a day). Every open device then loads about 1,360 products once (free limit 50,000 reads a day), so import after closing with other devices shut.

## Security rules
In `products`, add `category`, `pack` and `size` to the allowed update fields and to the group that needs the `products` permission. On create and update, `size` must be a number above 0 and `pack` text, and neither may exist without the other. Movements already accept decimals.

## Order of release
1. Back up. Start from the published version (`c6bfd87`); the local branch is one commit behind it.
2. Localhost with the emulator, using the real file.
3. After the owner's OK: rules first, then the app.
4. Refresh every PC and phone. An old copy would still cut 2.5 to 2.
5. Import, then compare item count and stock value.

## Tests
- Sell 0.5 kg, restock 2 boxes, return part, void: stock and ledger return to the same number.
- Pack price that does not divide evenly: the total matches to the centavo.
- Restock by box gives the right average cost per kg.
- Import: one test per skip reason, and the real file gives the expected count and value.
- Existing sales with whole numbers produce the same records as before (`post.expected.json` unchanged).
- Rules: `size` of 0, `size` without `pack`, and a user without the `products` permission are refused.

## My calls (the owner can change them)
- Selling price is base price plus 50%, the pattern in the owner's Dec 22 template. It is one cell in the workbook.
- Restock level is 0, which means no reminder.
- 12 rows are left out: 4 that are not products, 5 that cannot be identified and have no stock, and 3 duplicates.
- Pack price is always size x price. A separate box discount can be typed on the sale line.

## Not included
More than two units per item, barcode, a category management page, and updating existing products by import.

## Not checked
Whether the live store already has items with the same names. The importer would skip those, so their stock would not change.
