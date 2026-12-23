# Employees, payroll and hours app: design

Status: approved by the owner and built on 2026-12-23. Mockups: `mockups/payroll.html` (desktop) and `mockups/payroll-hours.html` (phone). They share sample data, so hours saved in one appear in the other. Expenses, approvals and cash on hand are in `2026-12-23-expenses-design.md`.

## Why
The owner needs employee records and a weekly payroll in EBS, and a simple phone app where hours and cash advances are recorded before the Saturday payout.

## Decided by the owner
- An Employees page in the Admin group: name, contact, email, SSS, PhilHealth, Pag-IBIG, type (Regular or Reliever), daily rate, and a computed hourly rate.
- Work days are Monday to Saturday. The payout every Saturday covers that Monday to the same Saturday.
- A separate PWA. One trusted person enters everyone's total hours, by day or for the whole week, and requests cash advances, which an Admin approves. An Admin can also enter and edit hours.
- Every hour is paid at the same hourly rate, including hours over 8.
- SSS, PhilHealth and Pag-IBIG are a set weekly amount per employee.
- The cash advance to deduct is chosen at each payroll. What is left carries over.
- Holiday pay and bonuses are typed as additional pay, with a reason. It opens in its own window.
- Past weeks can be opened, in Payroll and in the hours app.
- Superadmin and Admin can open Employees and Payroll. The hours person never sees pay rates. Accounts with the payroll permission see an estimated payout in the hours app, see `2026-12-23-hours-payout-design.md`.
- An employee can save their pay instead of taking it weekly (Ipon). Unchecking "Pay in cash" in payroll does this, and the choice is remembered for the next payroll.
- Contributions and the chosen cash advance are still deducted in a saved week. Only the take-home pay is saved.
- Saved pay can be released in any amount, on any day, by an Admin.
- If someone with saved pay asks for a cash advance, the hours app warns but still allows it.

## Approaches
1. **Payroll in EBS, plus a small hours app in `ebs/hours/` (recommended).** Same sign-in and database, and it loads the shared `js/core.js`. It installs as its own app, and only names, hours and cash advances reach that phone. Costs one more small app to maintain.
2. **Add hours to the encoder phone app (`ebs/m/`).** One app to install, but it mixes payroll with sales and is not the separate PWA that was asked for.
3. **A separate app with its own database.** Strongest separation, but a second sign-in, and hours must be copied into payroll.

## Screens
**Desktop, Employees page, four tabs**
- **Employees:** list, add, edit, archive. Archiving is blocked while there is a cash advance balance, saved pay or unpaid hours.
- **Payroll:** previous and next buttons and a date box open any past week. A paid week shows its payslips with the hours each day. A week that was not paid can still be entered and paid, and a notice lists every week with hours that is not paid yet. "Enter or edit hours" opens the whole week for all employees. Below it, one row per employee with hours each day, basic pay, additional pay, contributions, cash advance and take-home pay. "Pay and close week" stays off until all six days are saved and no pay is below zero. Unchecked people are marked "To Ipon" and left out of "Cash to prepare". Then payslips can be printed, with a signature line. Past payrolls are listed below.
- **Cash advances:** who owes what, and "Add cash advance" for an Admin. One recorded by mistake can be cancelled if nothing was collected yet.
- **Saved pay (Ipon):** each person's balance, Release pay with a slip to sign, and the history. A release recorded by mistake can be cancelled.

**Hours app, in Taglish**
- **Oras:** by day or by week. Regulars start at 8 and relievers at 0, so only exceptions are typed. Nothing counts until it is saved. "Walang pasok lahat" sets a day to 0.
- **Request:** cash advances and expenses, see the expenses design.

## Pay rules
- Hourly rate = daily rate / 8, rounded for display only.
- Basic pay = daily rate x hours / 8, rounded once, so rounding the hourly rate never changes pay.
- Take-home pay = basic + additional - contributions - cash advance.
- The suggested cash advance is the full balance, or whatever the pay can cover. The oldest advance is collected first.
- No contributions are taken in a week with no pay, and that employee is left out of the payroll.
- The rate used is the one on the day payroll is paid. Each payroll keeps its own copy, so later rate changes do not alter old payslips.

## My calls (the owner can change them)
- Hours go in half-hour steps, from 0 to 16 a day.
- A paid week is locked. Only the payroll paid last can be undone, with a reason. Mistakes in older weeks are corrected with additional pay in the current week; if someone was overpaid, record it as a cash advance and collect it. Undoing reopens the hours and gives collected advances back to the balance. Pay saved that week is taken out of Ipon. If part of it was already released, that release must be cancelled first.
- The hours app says only that the person has saved pay, never how much.
- Saved pay earns no interest, and is never used automatically to pay a cash advance.
- Hours can be entered or changed in the hours app or with "Enter or edit hours" in Payroll, until the week is paid. After that, the payroll must be undone first.
- A day is saved for everyone at once; blanks are not accepted, and absent is 0.
- Future weeks cannot be opened.
- Additional pay can have several lines, each with a reason and an amount, and each is printed on the payslip.
- A week paid late uses today's daily rate and cash advance balances, and the payslip keeps both the week and the date paid.
- Each save writes only the hours that changed, so an Admin and the hours person do not overwrite each other's other entries. If both change the same person's day, the last save wins.
- Every change to a day that was already saved goes to the audit log: who, when, old hours and new hours.
- TIN, address and start date were added to the employee form.

## Database
Firestore cannot hide single fields, so pay is stored apart from names.

| Collection | Holds | Who can read |
|---|---|---|
| `employees/{id}` | name, type, active, has saved pay (yes or no) | `hours`, `payroll`, `request` or `expenses` |
| `employeePay/{id}` | rate, contributions, ID numbers, contact, email, address, saved pay balance, pay in cash or save | `payroll` |
| `timesheets/{saturday}` | everyone's hours for the week, saved days, locked | `hours` or `payroll` |
| `cashAdvances/{id}` | employee, amount, left, open, date, reason, who recorded it | `payroll` or `expenses` |
| `savings/{id}` | employee, amount in or out, date, week, note, who recorded it | `payroll` |
| `payrolls/{id}` (one per payment, so an undone one is kept) | copy of every pay line, and which advances were collected | `payroll` |

- Two new permissions, both on by default for Admin: `payroll` (Employees and payroll) and `hours` (Enter hours). Existing Admins do not get them automatically; a Superadmin ticks them under Users.
- Paying is one transaction that needs internet: it re-reads the hours and advances, writes the payroll, locks the week, lowers the advances and adds to saved pay. A release is also one transaction, so a balance cannot go below zero. A week cannot be paid twice.
- Rules: `hours` can write an unlocked timesheet, but cannot create, change or cancel a cash advance.
- An undone payroll is marked undone, not deleted. Payments, undos, rate changes and cancelled advances go to the audit log.
- Hours can be saved offline. If the week was paid before they sync, the hours are rejected and the phone says so.

## Firestore reads
| When | Reads |
|---|---|
| Opening Employees | 2 per employee, 1 per open cash advance, up to 12 past payrolls, this week's timesheet, unpaid timesheets (usually none) |
| Opening a past week | 1 or 2 |
| Opening the hours app | 1 user profile, 1 per employee, this week's timesheet, their latest 20 requests |
| Opening Saved pay | up to 50 history entries; balances are already loaded |
| Releasing saved pay | 1 |
| Paying a week | 1 timesheet, plus 1 per open cash advance and 1 per person who saves |

With 10 employees and 5 open advances, that is about 38 reads to open Employees and up to 32 to open the hours app, before the profile lookups that the security rules add. The whole week is one record, not one per person per day.

## Checks when built
- Pay math: half hours, odd daily rates, advances over the pay, several advances, no hours.
- Rules in the emulator: the hours person cannot read pay, change a balance, or edit a locked week; a week cannot be paid twice.
- Pay then undo restores every balance, saved pay included. It is refused when that week's saved pay was already released.
- On a real phone: install, save offline, sync.

## Not in version 1
Time in and out, leave, automatic holiday or overtime pay, government tables and remittance reports, 13th month pay, withholding tax, and employee sign-ins.

## Known limits
- Philippine law generally requires at least 25% more for work beyond 8 hours, and has holiday pay rules with some exemptions. The app will not add either. Confirm with an accountant or DOLE; additional pay can cover it by hand.
- Philippine law also generally requires wages at least twice a month, so holding pay longer may be a problem even when the employee asks. Get a signed request, and confirm with an accountant or DOLE. The payslip has a line to sign for each saved week.
- The app only records saved pay. The business must keep that cash available.
- Contributions are only the employee's share, as typed. The app does not check them against current tables.
