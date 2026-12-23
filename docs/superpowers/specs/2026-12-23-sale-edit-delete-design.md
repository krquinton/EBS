# Edit and delete sales: design

Status: approved by the owner and built on 2026-12-23.

## Why
Mistakes in a sale are found the same day, in Daily Sales, but Edit and Delete were only in Sales Records. The edit form hid the base price and totals. A sale with a payment or return could not be cancelled at all.

## Decided by the owner
- Only Admin and Superadmin (`saleAdmin`) edit and delete.
- Deleting a sale also cancels its payments and returns.
- Cash of a closed day cannot change. Today must be reopened first; past closed days stay as they are.
- Edit and delete need a reason.

## What it does
- Daily Sales and Sales Records show the last recorded sale first. Daily Sales shows the time.
- The edit form uses the same rows as Record Sales: base price, selling price, line total, stock and grand total, plus Remove.
- A quantity cannot go below what was returned, a total cannot go below what was paid, and the payment mode is fixed once there is a payment or return.
- Delete first lists what goes back to stock, the payments and returns it cancels, and the change in cash on hand.
- The sale stays in the database with `deleted: true`. Its payments and returns get `cancelled: true`, and every total skips them.

## Approaches
- **A. Mark payments and returns as cancelled (picked).** Small, and history stays.
- **B. Remove the records.** Leaves no trace of money that was received.
- **C. Add opposite entries.** Shows a refund on today's figures that never happened.

## My calls
- Items returned before the delete do not go back to stock again, also when they were damaged.
- Reverse follows the closed-day rule too, or it would be a way around it.
- Changes that touch cash, and every delete, need an internet connection.
- Returns are found by date and filtered, so live needs no new index.

## Not included
The phone page, and sales made by the Borrow page (those still use Reverse).

## Known limit
The rules check the closing of the exact date. A day nobody closed, followed by a later closing, is guarded by the page only.
