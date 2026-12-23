# Estimated payout and Finalize payroll in the hours app: design

Status: approved by the owner on 2026-12-23. Not published yet. Mockup: `mockups/payroll-hours-payout.html`. Builds on `2026-12-23-payroll-design.md`.

## Why
The owner wants to see the estimated payout while hours are typed, and to mark a week as final from the phone.

## Approaches
- **Who sees pay.** A: only accounts with the payroll permission. B: everyone who enters hours, with a new view-only permission. Picked A, so the hours person still never sees pay.
- **What Finalize does.** A: locks the hours and hands the week to an Admin, who pays on the desktop. B: pays from the phone, which would need additional pay, cash advances, Ipon and the source of the cash there too. Picked A.

## What it does
- With the payroll permission, each employee shows a payout and the bottom shows the total. Both change while hours are typed. "Detalye" lists basic pay, contributions and cash advance. It is take-home pay, with the same math as Payroll (`payLine`), before additional pay.
- The estimate counts days that are saved, typed, or on screen. A paid week shows what was actually paid.
- **Finalize payroll** needs internet and all six days saved with hours for every employee. It checks that nothing changed since the summary was opened.
- A final week is locked in the phone app and on the desktop. Anyone who can enter hours, or an Admin with payroll, can open it again until it is paid.
- An Admin can still pay a week that was not finalized. Undoing a payroll also opens the hours again.
- Finalizing and opening again go to the audit log.

## Data and reads
- One new field, `final`, on `timesheets/{saturday}`. The Firestore rules enforce the lock, so publish the rules before the app.
- Extra reads when the app opens, only with the payroll permission: 1 per employee and 1 per open cash advance. A paid week adds 1. Finalizing or opening again adds 1.

## Not included
Additional pay, choosing the cash advance, and paying from the phone.
