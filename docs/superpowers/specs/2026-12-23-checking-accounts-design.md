# Checking accounts and checks: design

Status: approved by the owner on 2026-12-23. Built on branch `checking-accounts`, not published. Mockup: `mockups/checking-accounts.html`.

## Why
The company pays mostly from two checking accounts, RCBC and Metrobank. The owner wants to track check numbers and the checks issued, with an optional running balance and the occasional interest and tax.

Today, a supplier payment can say "Check" with a number, but nothing says which bank, whether the check cleared, or how much is left. Expenses paid by check have no check number at all.

## Approaches
1. **A Checking Accounts page connected to Suppliers and Expenses (recommended).** The check is typed once, and the delivery or expense is recorded with it. More to build, because cancelling a check must also undo that payment.
2. **A separate check register.** Smallest, but every check is typed twice and the two records can disagree.
3. **Only add bank and check number to the current forms.** No deposits, interest or balance, so it does not answer the request.

## What it does
**Accounts.** One card each for RCBC and Metrobank: balance today, checks not yet cleared, what the bank should show, post-dated checks, and what is left after them. Negative amounts are red.

**Bank filter.** Both banks, RCBC, or Metrobank. It applies to the cards, the skipped-number notice, the interest totals and the list. With both banks, the list shows a Bank column. The running balance shows only when one bank is chosen, because the two balances cannot be added up line by line.

**Running balance (optional).** It appears once a starting balance is set, as of the end of a month, to match the bank statement. Without it, checks are still tracked.

**Issue check.** Account, check number (next number filled in), date on the check, and what it is for:
- *Supplier delivery:* tick one or more unpaid deliveries. The tax withheld (2307) is computed as in Suppliers, and the amount on the check is the total less that tax. "Amount to settle" can be lowered for a partial payment, applied to the oldest delivery first (added in the plan, not in the mockup).
- *Expense:* also recorded in Expenses, with nothing taken from cash on hand.
- *Other:* recorded here only, for a check already recorded elsewhere in EBS.

In Suppliers, choosing "Check" in Pay opens this same form with the supplier filled in, so there is one way to record a check.

**Check numbers.** The same number cannot be used twice in one account. A skipped number shows a notice: record it, or mark it as void. A jump of more than 50 counts as a new checkbook.

**Status.** Not cleared, Post-dated, Cleared, or Void. "Cleared" is pressed when the check appears on the bank statement, and can be undone.

**Cancel a check.** Either "Void the check" (the number stays on the list) or "Typed wrong" (the number can be used again). Both need a reason, return the amount to the balance, and undo the delivery payment or expense. If the 2307 was already given, the dialog says so first.

**Customer checks.** In Record payment (Receivables and the customer page), choosing "Check" asks for the check number, the customer's bank, the date on the check, and "Deposit to": RCBC, Metrobank, or Not yet decided.
- One check can pay several transactions of the same customer, oldest first. This applies to every payment method.
- The payment is recorded right away, as now. The check appears in the chosen account as "Not cleared", or under "Customer checks to deposit" until an account is chosen.
- It is added to the balance only when marked as cleared, dated the day it entered the account. The balance never counts money that may still bounce.
- "Bounced" needs a reason, cancels the payment, and the customer owes the amount again. It works only before the check is cleared; undo "Cleared" first.

**Other entries.** Deposit, withdrawal, bank charge (also recorded in Expenses), and interest. Interest has the amount earned and the tax deducted, filled in at 20% and editable. Only the difference is added to the balance. The page shows both totals for the year.

## My calls (the owner can change them)
- "Tax earned and tax" is read as interest earned and the tax the bank deducts from it.
- A check lowers the balance on the date written on it, not on the date it clears. A post-dated check does not lower today's balance.
- A customer's check is added to the balance when it clears, not when it is received.
- Anyone who can record payments can choose the account, but sees no balance without the new permission. Only people with the permission can deposit, clear or bounce a check.
- An expense paid by check is dated the day it is recorded, like every other expense.
- Interest is not added to profit in Reports.
- One new permission, "Checking accounts and checks", on by default for Admin. Existing users get it when a Superadmin ticks it. The supplier and expense choices also need the permissions those already have.
- Everything on this page needs internet to save, like Expenses. Recording a customer payment still works offline, as now.

## Data
| Record | Holds |
|---|---|
| `bankEntries/{id}` | bank, date, kind, amount (its effect on the balance), check number, payee, note, open (not cleared), void, interest and tax, links to the supplier payments or the expense, who |
| `meta/banks` | per account: name, starting balance and month, total change per month, interest and tax per year, last check number, skipped numbers |

- A check's id is `{bank}_{number without leading zeros}`. The rules allow creating it only when it does not exist, so two computers cannot use the same number.
- The entry, the totals, and the linked payment or expense are saved in one transaction. All are saved, or none.
- The balance before a month is the starting balance plus the monthly changes since then, so old entries are never read again.
- One check for several deliveries makes one `supplierPayments` record per delivery, so the supplier page and the 2307 work as they do now.
- A cancelled supplier payment gets `cancelled: true`. Supplier balances, payment lists and 2307 totals must skip it.
- A customer check is one entry of kind `customer` linked to its `payments` records. Creating it does not touch the totals, so encoders need no access to `meta/banks`. The rules let the `sales` permission create only this kind, not cleared.
- A bounced check sets `cancelled: true` on its payments and returns the amount to each sale. The rules need a new case for this, since today a payment can only be cancelled together with its deleted sale. Payment lists on the customer page and in Receivables must show it as cancelled; they do not check for that today.
- Deleting a sale paid by a customer check: refused once the check is cleared, or when the same check also paid other sales. Otherwise the check is cancelled with it.
- "Typed wrong" removes the entry. The audit log keeps what it was.
- "Delete data" in Settings gets a choice for these entries.

## Firestore reads
| When | Reads |
|---|---|
| Opening the page | 1, plus 1 per entry in the shown month, plus 1 per check not cleared (issued or received), for both banks |
| Changing the bank filter | 0 |
| Changing the month | 1 per entry in that month |
| Issue check, supplier | the supplier list (saved copy, once a day) and 1 per unpaid delivery of that supplier |
| Recording a customer payment | the same as now, 1 per ticked transaction |
| Saving | 2 to 4, plus 1 per ticked delivery |

About 60 reads for a month with 50 entries.

## Checks when built
- Balance across months, with post-dated and void checks, and before and after the starting month.
- Void and "Typed wrong" return the delivery, the expense, the totals and the check number.
- A customer check: no change in balance until cleared, partial payment over two transactions, and a bounce that restores each balance.
- Rules in the emulator: a repeated number is refused, an encoder can create a customer check but not clear it, and a user without the permission can neither read nor write.
- Reports count an expense paid by check once.

## Not included
Printing checks, importing bank statements, other banks, transfers between the two accounts as one step. A supplier payment by bank transfer still needs a withdrawal typed here.

## Known limits
- After the day is closed, a check for an expense or a bank charge cannot be recorded until the next day, because Expenses is locked. Supplier and other checks can.
- A sale made with mode "Check" (paid by check on the spot) does not go to the account by itself. Type it as a deposit, or record it as Charge and then use Record payment. If such a check bounces, there is no debt to return it to, so it needs its own design.
- Customer checks received before release are not copied in. Type them as deposits.
- Do not also type a deposit for a customer check that is already on the list, or it counts twice.
- Checks already recorded in Suppliers are not copied in. Record the ones not yet cleared as "Other".

## Release
Localhost first. Publish `ebs/firestore.rules` before the app.
