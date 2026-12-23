# Monthly bills: design

Status: approved by the owner on 2026-12-23. Part of the Expenses page.

## Why
Electricity, PLDT Internet and Calapan Water are paid every month. A list with due dates stops a bill from being forgotten or recorded twice.

## What it does
- A "Monthly bills" card in Expenses: name, next due date, amount and a Pay button. Unpaid past the date shows "Overdue".
- A bill has a name, category, next due date (repeats every month on that day) and an amount. A blank amount means it changes every month.
- Pay records a normal expense dated today, split into daily sales cash and other cash, and moves the bill to the next month.
- An unpaid bill stays on its month until it is paid. Paying the same month twice is refused, also from two devices.
- Cancelling the payment brings the month back as unpaid. If a later month is already paid, the bill stays as it is and the dialog says so.
- Editing or removing a bill never changes past expenses.
- New category: Internet.

## Approaches
1. **A list with a Pay button (picked).** Cash and reports change only when money really goes out.
2. Record automatically on the due date. Wrong cash on hand when the bill is not paid yet, and the electricity amount is unknown.
3. Repeat the last expense. Smallest, but nothing reminds.

## Data
One record, `meta/bills`: `list.{id} = {name, cat, day, next: "YYYY-MM", amount (0 = varies), last}`. The expense gets `src: "bill"`, `bill` and `month`. Only `expenses` reads and writes it.

Reads: 1 when Expenses is first opened, 1 per change while EBS is open, 1 per payment.

"Delete data" keeps the list of bills.

## Not included
Phone notifications, weekly or yearly bills, and paying two months in one step.

## Release
Publish `ebs/firestore.rules` first. Before that, the card shows an error and the rest of Expenses works.
