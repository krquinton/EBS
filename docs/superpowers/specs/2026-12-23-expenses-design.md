# Expenses, approvals and cash on hand: design

Status: approved by the owner and built on 2026-12-23. Goes with `2026-12-23-payroll-design.md` and uses the same mockups: `mockups/payroll.html` (Daily Sales, Expenses, Reports, bell) and `mockups/payroll-hours.html` (Request).

## Why
The owner wants money that leaves the store to be approved, recorded, and taken off the day's cash.

## Decided by the owner
- An Expenses page. Cash advances and other expenses can be requested from the hours app, and an Admin approves them.
- A bell on the desktop shows requests that are waiting.
- An Admin can also add a cash advance directly in the Cash advances tab, or an expense in Expenses, with no approval.
- An approved request is recorded in Expenses and taken off cash on hand right away, dated that day.
- Money comes from daily sales cash. If that is not enough, the amount is split and the rest is marked "Other cash". Cash on hand never goes below zero because of an expense.
- Payroll and Ipon releases are recorded in Expenses too, but only the cash paid out.
- Some cash is taken home each night and some stays in the drawer, so cash on hand carries over.
- An Admin closes the day by typing the cash taken home and the counted cash left. The app shows if it is short or over. Tomorrow starts from the counted amount.
- Reports keeps Gross profit and adds "Expenses" and "Profit after expenses".

## Approaches
1. **Separate requests and expenses (recommended).** A request becomes an expense only when approved. Waiting requests never touch the cash or the reports.
2. **One list with a status.** Fewer collections, but every total must remember to skip waiting and rejected rows, and an encoder would write into the same records as real expenses.
3. **A stored running cash balance.** One number to read, but offline sales, edits and reversals would make it drift. Computing it from the last closing corrects itself.

## Cash on hand
Counted cash at the last closing + cash sales + cash payments of credit - cash refunds - expenses from daily sales, for every day since that closing.

- A day nobody closed simply adds to the next one.
- Checks, charge sales and "Other cash" do not count.
- After closing, no expense can be added that day unless an Admin reopens it. Only today's closing can be reopened.
- Before the first closing, the drawer starts at zero. The first count sets the real amount.
- It replaces the drawer figure in Analytics, so both pages show the same number.

## Screens
- **Bell (desktop):** number waiting, and a list with Review and Reject. Shown only to people who can approve. It updates while EBS is open.
- **Review:** who asked, the reason, and for a cash advance the unpaid balance and saved pay. The Admin can approve a lower amount, never a higher one. Rejecting needs a reason, which the requester sees.
- **Expenses:** totals, waiting requests, and the list for today, this week or this month, with totals by category.
- **Daily Sales:** how cash on hand was computed, and Close the day.
- **Hours app, Request:** choose Cash advance or Gastos, then amount and details. The list shows each request's status. A waiting request can be taken back. This replaces recording a cash advance directly on the phone.

## My calls (the owner can change them)
- Categories: Gas, Food, Delivery, Supplies, Electricity and water, Repair, Other. Cash advance, Payroll and Ipon release are filled in by the app.
- Nothing is deleted. Cancelling adds an opposite entry dated today, because that is when the cash comes back.
- Cash advance, payroll and Ipon entries are cancelled where they were made, not in Expenses.
- Expenses are always dated today.
- The phone shows only the person's own requests, not other people's balances.
- Everyone who can approve can also approve their own request. The audit log shows it.
- Cash on hand is visible only to people who can approve.

## No double counting
A P1,000 cash advance is an expense when given. On payday the P1,000 is deducted, so payroll records only the take-home cash. Total recorded: the full pay, once. The employee's SSS, PhilHealth and Pag-IBIG deductions are not an expense until the business pays them out; record that payment under Other.

## Database
| Collection | Holds | Who |
|---|---|---|
| `cashRequests/{id}` | type, employee or category, amount, note, status, approved amount, reason, who | requester reads and creates own; `expenses` reads and answers |
| `expenses/{id}` | date, category, note, amount, from daily sales, link to its source, who | `expenses` or `payroll` create; also read by `reports` |
| `cashDays/{date}` | expected, counted, taken home, who | `expenses` |

- Two more permissions: `request` (default Encoder and Admin) and `expenses` (default Admin). Existing users get them only when a Superadmin ticks them. Someone with `request` alone sees no hours in the phone app.
- Approving is one transaction: it checks the request is still waiting, then writes the answer, the expense and the cash advance together. Two Admins cannot approve it twice.
- Rules: a requester can only create a waiting request or take back their own. `amount` is above zero, and `from daily sales` is between zero and the amount.
- A request can be sent offline and appears in the bell once it syncs. Approving needs internet.
- Approvals, rejections, cancellations, closings and reopenings go to the audit log.

## Firestore reads
| When | Reads |
|---|---|
| Desktop open, bell | 1 per waiting request, then 1 per new or changed one |
| Cash on hand | last closing (1), and since then: 1 per expense, credit payment and return. Today's sales are already loaded on Daily Sales |
| Opening Expenses | the rows in the chosen period, starting with this week, at most 500, plus cash on hand |
| Reports | 1 per expense in the chosen dates |
| Hours app, Request | the person's latest 20 requests |

Closing every day keeps this low. If several days are not closed, their sales must be read too.

## Checks when built
- Cash on hand across closed and unclosed days, split payments, cancellations, and payroll undo.
- Rules in the emulator: an encoder cannot approve, create an expense, or read other people's requests.
- Two approvals at once record one expense.
- Reports: cash advance plus payroll equals the pay once.

## Not in version 1
Receipt photos, petty cash, GCash or bank as a source, budgets, repeating bills, approving from a phone, and notices while EBS is closed.

## Known limits
- Sales are often typed later from paper DRs. Cash on hand is right only when the day's cash sales are encoded before closing. A cash sale dated on a day already closed is not added to today's cash.
- Paying a supplier or a partner store with drawer cash is not taken off cash on hand yet. The owner has not said if this happens.
- Two Admins spending at the same moment could together use slightly more than the cash on hand.
- A cash sale from an already closed day that is reversed later does not change today's cash.
- Before the first closing, cash on hand counts today only.
- Everyone with the Reports permission sees the expenses total, payroll included. Encoders have Reports by default.
