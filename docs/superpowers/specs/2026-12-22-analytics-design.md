# Analytics page: design

Status: approved and built on 2026-12-22. Not committed or published yet.

## Why
The owner is rarely in the store but wants to see what happens there and catch problems early.

## Decided by the owner
- A new page named **Analytics**. The Dashboard stays as it is.
- Admin and Superadmin can open it. Encoder and Inventory cannot.
- Simple words. English by default, with a Tagalog toggle.
- Daily Firestore reads stay low.

## Version 1
Five tabs, as in the mockup: Today, Sales and earnings, Who owes us, Stock, Staff activity.

"Needs your attention" rules (starting limits, easy to change):

| Problem | Rule | Source |
|---|---|---|
| Cancelled or deleted sales | any in the last 7 days, grouped by person | `auditLogs` SALE_VOID, SALE_DELETE |
| Old debt, still buying | unpaid over 30 days and a new credit sale in the last 7 | `sales` |
| Running out | stock lasts under 7 days at the 30-day selling speed | `products`, sale lines |
| Count changed by hand | any decrease in the last 7 days | `auditLogs` STOCK_COUNT |
| Sold below cost | line price under line cost | sale lines |
| Typed in late | sale date is before the day it was saved | `sales.date`, `sales.at` |

Marking as checked: Admin and Superadmin can check money and stock problems. Only a Superadmin can check staff problems, because Admins are the ones who can cancel sales and change counts. Each check stores who and when.

## Approaches for loading the data
1. **Read every sale in the period on each open.** Simplest, but 30 days at 25 sales a day is about 750 reads every time.
2. **Daily summary documents.** About 30 reads per open, but every sale, edit, cancel and return must also update a summary, and cashiers need write access to it.
3. **Download once, then only what is new (recommended).** The first open on a device reads the last 60 days and all unpaid credit. After that it reads only records saved since the last open (`at >= last sync`) from `sales`, `payments`, `returns` and `auditLogs`. Sales named in a payment, return, edit, cancel or delete are read again by ID. No change to how sales are saved.

Costs of option 3: a new device or cleared browser pays the first download again, and store data is kept in that browser. Clear it on sign-out.

## Changes
- New `ebs/js/analytics.js`; menu link, page entry and styles.
- New permission `analytics`, on by default for Admin. Existing Admins need it ticked once in Users, since their permissions are already saved.
- Rules: `analytics` can read sales, payments, returns and audit logs; new `checks` collection with the rule above. Extend `tests/rules.test.mjs`.
- One small test for the calculations: earnings, days unpaid, days of stock left, each problem rule, and syncing an edited or cancelled sale.

## Not in version 1
Cash count at closing (new daily work for staff), phone notifications, store expenses, and renaming words on other pages.

## Known limits
- Earnings are before rent, pay and electricity; the app does not record them.
- "Cash that should be in the drawer" leaves out change money and anything paid from the drawer.
- "Running out" and "Not selling" need some weeks of sales before they mean much. The page says so until then.
