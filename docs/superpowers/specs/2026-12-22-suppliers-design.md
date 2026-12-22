# Suppliers page

**Why:** see when a supplier last delivered and what they sent, know what we still owe, and track the tax we withhold (BIR Form 2307). The user confirmed that EBS withholds tax when it pays suppliers.

## Approaches

1. **Suppliers as their own records, linked to restocks by id (chosen).** Same flow as Customers. Renames and typos do not split the history.
2. Group restocks by the typed supplier name. No new records, but "ABC Trading" and "ABC Trdg" stay separate, and there is nowhere to keep the TIN, terms or tax rate.
3. Mark suppliers inside Customers. Less code, but it mixes money owed to us with money we owe.

## What it does

- **List:** name, contact, last restock, balance, overdue, and 2307 to give.
- **Supplier page:** profile, deliveries (with items), payments, and 2307 per quarter.
- **Restock form:** choose a supplier, set the due date (filled from the payment terms), and tick "Paid now" to record the payment right after posting.
- **Payment:** amount to settle, tax withheld, and the money the supplier receives. A delivery is settled by the money plus the tax.
- **Tax withheld:** amount without VAT x the supplier's rate (default 1%, VAT-registered). The payer can change it on each payment.
- **2307:** payments are grouped by the quarter of the payment date. The deadline shown is the 20th day after the quarter.
- **Old restocks:** "Not tracked", not a debt. They can be marked as unpaid. "Add from old restocks" creates suppliers from the typed names and links their history.
- **Reversed restock:** leaves the balance. If money was already paid, the app warns that a refund or credit is due.

## Permissions

- `restock`: see suppliers and deliveries, add and edit suppliers.
- `supplierPay` (new, Admin by default): payments, 2307, and the bank details, tax rate and VAT setting. Bank details are limited so that only people who pay can change where the money goes.
- `archive`: archive suppliers.

## Reads

- List: 1 per supplier + 1 per unpaid delivery + 1 per payment waiting for a 2307.
- Supplier page: 1 per delivery + 1 per payment, once per open.
- Restock form: 1 per supplier.
- Balances come from the unpaid deliveries, not from a stored counter, so they cannot drift.

## Not included

Purchase orders, printing the 2307, receipt uploads, cancelling a payment, merging two suppliers.
