# Superadmin Settings: delete data

**Why:** a clean start after testing. Approved by the owner on 2026-12-23.

## Approaches
- **A. In the app, deleted straight from the browser (picked).** Works on the free plan, no server needed. Large data takes many small batches.
- B. A Cloud Function. Rejected: needs the paid plan.
- C. By hand in the Firebase console. Rejected: easy to miss linked records, no backup, no log.

## Behaviour
- A Settings page only a superadmin sees. One Delete button per kind of data, plus ALL DATA. Opening the page reads nothing.
- Delete loads the records from the server, shows the counts and open balances, then needs both a downloaded backup and a typed phrase (`DELETE SALES`). The backup is for looking up only, there is no restore.
- **Stock never moves** when sales, restocks or borrows are deleted. "Reset stock to 0" is its own button and adds ADJUSTMENT entries, so Stock History still adds up.
- Deleting borrows also clears `owe`, `lent` and `oweAt` on products. Deleting restocks clears `suppliers.lastDate`.
- Users, permissions, `meta/app` and the minimum markup are never deleted.
- A `DATA_DELETE` audit entry is written before the first delete. The rules never allow deleting it, not even with Logs or ALL DATA.
- Interrupted: run it again, it loads only what is left.

## Limits
- Free plan: 20,000 deletes and 50,000 reads a day.
- Not included: delete by date range, restore.
- Old records stay viewable after their product, client or supplier is deleted, but can no longer be edited or reversed.
- Another device keeps its saved client list until the next day or "Refresh list", and its Analytics copy until sign-out. Unsynced sales on it still arrive.

## Plan
1. Rules: superadmin deletes on the listed collections, superadmin read of the `accounts` collection group. Index: `movements.type`. Tests in `tests/rules.test.mjs`.
2. `ebs/js/settings.js`, menu link, page permission. Test: `tests/settings.test.mjs`.
3. Deploy order: rules and indexes first, then the app.
