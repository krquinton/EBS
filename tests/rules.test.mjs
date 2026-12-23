// Run from the repo root: firebase emulators:exec --only firestore --project demo-ebs "node tests/rules.test.mjs"
import { readFileSync } from 'fs';
const P = 'demo-ebs', N = `projects/${P}/databases/(default)/documents`, B = `http://127.0.0.1:${process.env.FS_PORT || 8787}/v1/${N}`;
const core = readFileSync(new URL('../ebs/js/core.js', import.meta.url), 'utf8');
const { PERMS, defaultPerms } = new Function(core.slice(core.indexOf('const PERMS='), core.indexOf('const can=')) + 'return {PERMS,defaultPerms}')();
const keys = PERMS.map(p => p[0]);

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = u => u === 'root' ? 'owner' : `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: u, user_id: u, iss: `https://securetoken.google.com/${P}`, aud: P, iat: 1, exp: 9999999999 })}.`;
const head = u => ({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + token(u) });
const enc = v => typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? (Number.isInteger(v) ? { integerValue: v } : { doubleValue: v }) : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : typeof v === 'object' ? { mapValue: { fields: fields(v) } } : { stringValue: v };
const fields = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const commit = async (u, writes) => (await fetch(`${B}:commit`, { method: 'POST', headers: head(u), body: JSON.stringify({ writes }) })).status;
const set = (path, data) => ({ update: { name: `${N}/${path}`, fields: fields(data) } });
const del = path => ({ delete: `${N}/${path}` });
const upd = (path, data) => ({ ...set(path, data), updateMask: { fieldPaths: Object.keys(data) }, currentDocument: { exists: true } });
const list = async (u, path) => (await fetch(`${B}/${path}`, { headers: head(u) })).status;

let bad = 0, n = 0;
const check = (name, got, allowed) => { n++; if (got !== (allowed ? 200 : 403)) { bad++; console.log('FAIL', name, '- expected', allowed ? 'allow' : 'deny', 'got', got) } };

await commit('root', [
  set('meta/app', { bootstrapped: true }), set('meta/pricing', { minUp: 10, by: 'x' }), set('meta/bills', { list: {}, by: 'x' }), set('meta/banks', { list: {}, by: 'x' }), set('users/boss', { name: 'b', role: 'superadmin', active: true }), set('users/boss2', { name: 'b2', role: 'superadmin', active: true }),
  set('products/p', { name: 'a', sku: 's', unit: 'pc', restock: 1, stock: 5, cost: 1, price: 2, active: true }), set('products/owed', { name: 'o', stock: 5, cost: 1, owe: 100000 }), set('borrows/b', { dir: 'in', lines: [1], open: true, by: 'x' }),
  set('customers/c', { name: 'c', active: true, by: 'x' }), set('customers/c/accounts/a', { code: '1', description: 'd', total: 0, active: true, by: 'x' }),
  set('sales/s', { total: 5, lines: [1], paid: 0, open: true, by: 'x', byName: 'x', notes: '' }), set('restocks/r', { total: 5, by: 'x' }), set('restocks/linked', { total: 5, by: 'x', supplierId: 'v' }), set('suppliers/v', { name: 'v', active: true, by: 'x' }), set('supplierPayments/y', { amount: 1, wht: 1, cert: '', by: 'x' }),
  set('syncConflicts/k', { status: 'OPEN', by: 'x' })]);

// operation -> permissions of which any one is enough
const six = { 0: true, 1: true, 2: true, 3: true, 4: true, 5: true };
let seq = 0; const id = c => `${c}/n${seq++}`, mv = type => u => commit(u, [set(id('movements'), { type, qty: 1, by: u })]);
const up = (path, data) => u => commit(u, [upd(path, Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v === '*' ? ++seq : v === '~' ? 'v' + ++seq : v])))]);
const readers = ['sales', 'saleAdmin', 'reports', 'customers', 'archive', 'analytics'];
const ops = {
  'create sale': [u => commit(u, [set(id('sales'), { total: 1, lines: [1], by: u })]), 'sales'],
  'record payment': [u => commit(u, [set(id('payments'), { amount: 1, by: u })]), 'sales'],
  'update paid': [up('sales/s', { paid: '*' }), 'sales', 'saleAdmin', 'bank'],
  'edit sale': [up('sales/s', { notes: '~' }), 'saleAdmin'], 'void sale': [up('sales/s', { rev: '~' }), 'saleAdmin'],
  'read sales': [u => list(u, 'sales'), ...readers, 'expenses', 'payroll'], 'read payments': [u => list(u, 'payments'), ...readers, 'expenses', 'payroll'], 'read customers': [u => list(u, 'customers'), ...readers],
  'add customer': [u => commit(u, [set(id('customers'), { name: 'n', by: u })]), 'customers'], 'edit customer': [up('customers/c', { name: '~' }), 'customers'],
  'edit customer TIN': [up('customers/c', { tin: '~' }), 'customers'],
  'mark partner store': [up('customers/c', { partner: true, name: '~' }), 'customers'],
  'archive customer': [up('customers/c', { deletedBy: '~' }), 'archive'],
  'add account': [u => commit(u, [set(id('customers/c/accounts'), { code: '1', description: 'd', total: 0, by: u })]), 'customers'],
  'edit account': [up('customers/c/accounts/a', { code: '~' }), 'customers'], 'archive account': [up('customers/c/accounts/a', { deleteReason: '~' }), 'archive'],
  'create restock': [u => commit(u, [set(id('restocks'), { total: 1, by: u })]), 'restock'], 'reverse restock': [up('restocks/r', { reversalReason: '~' }), 'reverse'],
  'read restocks': [u => list(u, 'restocks'), 'restock', 'reverse', 'analytics', 'supplierPay'],
  'create restock already paid': [u => commit(u, [set(id('restocks'), { total: 1, paid: 1, by: u })])], 'link old restock': [async u => { const p = id('restocks'); await commit('root', [set(p, { total: 1, by: 'x' })]); return commit(u, [upd(p, { supplierId: 'v' })]) }, 'restock'],
  'relink restock': [up('restocks/linked', { supplierId: '~' })], 'settle restock': [up('restocks/r', { paid: '*', open: true }), 'supplierPay'], 'change restock total': [up('restocks/r', { total: '*' })],
  'read suppliers': [u => list(u, 'suppliers'), 'restock', 'supplierPay'], 'add supplier': [u => commit(u, [set(id('suppliers'), { name: 'n', by: u })]), 'restock'], 'edit supplier': [up('suppliers/v', { name: '~' }), 'restock'],
  'supplier last restock': [up('suppliers/v', { lastDate: '~' }), 'restock', 'reverse'], 'archive supplier': [up('suppliers/v', { deletedBy: '~' }), 'archive'],
  'read supplier payments': [u => list(u, 'supplierPayments'), 'supplierPay'], 'pay supplier': [u => commit(u, [set(id('supplierPayments'), { amount: 1, wht: 0, by: u })]), 'supplierPay'],
  'pay supplier nothing': [u => commit(u, [set(id('supplierPayments'), { amount: 0, wht: 0, by: u })])], 'mark 2307 given': [up('supplierPayments/y', { cert: '~' }), 'supplierPay'], 'rewrite supplier payment': [up('supplierPayments/y', { amount: '*' })],
  'add product': [u => commit(u, [set(id('products'), { name: 'n', price: 1, cost: 1, stock: 0 })]), 'products'],
  'edit product': [up('products/p', { name: '~' }), 'products'], 'delete product': [up('products/p', { deleteReason: '~' }), 'reverse'],
  'read store minimum': [u => list(u, 'meta/pricing'), 'analytics'], 'set store minimum': [u => commit(u, [set('meta/pricing', { minUp: 12, by: u })]), 'price'],
  'store minimum too high': [u => commit(u, [set('meta/pricing', { minUp: 1001, by: u })])], 'store minimum below zero': [u => commit(u, [set('meta/pricing', { minUp: -1, by: u })])], 'store minimum as text': [u => commit(u, [set('meta/pricing', { minUp: '12', by: u })])],
  'store minimum under another name': [u => commit(u, [set('meta/pricing', { minUp: 12, by: 'x' })])], 'set item minimum': [up('products/p', { minUp: '*' }), 'price'],
  'category': [up('products/p', { category: '~' }), 'products'], 'pack': [u => commit(u, [upd('products/p', { pack: 'box' + ++seq, size: 12.5 })]), 'products'],
  'special order tag': [up('products/p', { special: '~' }), 'products'],
  'change price': [up('products/p', { price: '*' }), 'price', 'reverse'], 'change cost': [up('products/p', { cost: '*' }), 'cost', 'restock', 'reverse'],
  'restock base price': [up('products/p', { stock: '*', cost: '*', base: '*' }), 'restock', 'reverse'], 'price updated chip': [up('products/p', { price: '*', priceWas: '*', priceAt: '~' }), 'price', 'reverse'],
  'change stock': [up('products/p', { stock: '*' }), 'sales', 'restock', 'count', 'saleAdmin', 'reverse'],
  'stock + price together': [up('products/p', { stock: '*', price: '*' }), 'reverse'], 'unknown product field': [up('products/p', { hack: '~' })],
  'movement SALE': [mv('SALE'), 'sales'], 'movement RESTOCK': [mv('RESTOCK'), 'restock'], 'movement OPENING': [mv('OPENING'), 'products'], 'movement ADJUSTMENT': [mv('ADJUSTMENT'), 'count'],
  'movement REVERSAL': [mv('REVERSAL'), 'saleAdmin'], 'movement RESTOCK_REVERSAL': [mv('RESTOCK_REVERSAL'), 'reverse'], 'movement unknown': [mv('HACK')],
  'stock count': [u => commit(u, [set(id('stockCounts'), { by: u })]), 'count'], 'read audit': [u => list(u, 'auditLogs'), 'audit', 'analytics'], 'resolve conflict': [up('syncConflicts/k', { resolution: '~' }), 'audit'],
  'record borrow': [u => commit(u, [set(id('borrows'), { dir: 'in', lines: [1], by: u })]), 'sales'], 'borrow with bad direction': [u => commit(u, [set(id('borrows'), { dir: 'x', lines: [1], by: u })])],
  'read borrows': [u => list(u, 'borrows'), ...readers], 'settle borrow': [up('borrows/b', { paid: '~' }), 'sales', 'saleAdmin'], 'rewrite borrow lines': [up('borrows/b', { lines: '~' })],
  'movement BORROW_IN': [mv('BORROW_IN'), 'sales'], 'movement BORROW_IN_RETURN': [mv('BORROW_IN_RETURN'), 'sales'], 'movement LEND_OUT': [mv('LEND_OUT'), 'sales'], 'movement LEND_RETURN': [mv('LEND_RETURN'), 'sales'],
  'stock + owe': [up('products/p', { stock: '*', owe: '*' }), 'sales', 'saleAdmin'], 'stock + owe + lender price': [up('products/p', { stock: '*', owe: '*', oweAt: '*' }), 'sales', 'saleAdmin'], 'set lender price': [up('borrows/b', { prices: '~' }), 'sales', 'saleAdmin'], 'lender price on product': [up('products/p', { oweAt: '*' }), 'sales', 'saleAdmin'], 'lent only': [up('products/p', { lent: '*' }), 'sales', 'saleAdmin'],
  'pay for borrowed item': [u => commit(u, [upd('products/owed', { cost: ++seq, owe: 100000 - seq })]), 'sales'],
  'pay for the last borrowed item': [u => commit(u, [upd('products/owed', { cost: ++seq, oweAt: seq, owe: 100000 - seq })]), 'sales'],
  'cost history, borrow paid': [u => commit(u, [set(id('priceHistory'), { type: 'COST', src: 'Borrow paid', by: u })]), 'sales', 'price', 'cost', 'restock', 'products', 'reverse'],
  'cost history, other source': [u => commit(u, [set(id('priceHistory'), { type: 'COST', src: 'Manual', by: u })]), 'price', 'cost', 'restock', 'products', 'reverse'],
  'read checks': [u => list(u, 'checks'), 'analytics'], 'check stock problem': [u => commit(u, [set('checks/stock_low_a', { on: true, by: u })]), 'analytics'], 'check money problem': [u => commit(u, [set('checks/money_debt_a', { on: true, by: u })]), 'analytics'],
  'check staff problem': [u => commit(u, [set('checks/staff_cancel_a', { on: true, by: u })])], 'check under another name': [u => commit(u, [set('checks/stock_low_b', { on: true, by: 'x' })])],
  // employees, payroll, requests and expenses
  'read employees': [u => list(u, 'employees'), 'hours', 'request', 'payroll', 'expenses'], 'read pay': [u => list(u, 'employeePay'), 'payroll'], 'read payrolls': [u => list(u, 'payrolls'), 'payroll'], 'read saved pay': [u => list(u, 'savings'), 'payroll'],
  'read hours': [u => list(u, 'timesheets'), 'hours', 'payroll'], 'read cash advances': [u => list(u, 'cashAdvances'), 'payroll', 'expenses'], 'read all requests': [u => list(u, 'cashRequests'), 'expenses'],
  'read expenses': [u => list(u, 'expenses'), 'expenses', 'payroll', 'reports'], 'read closed days': [u => list(u, 'cashDays'), 'expenses', 'payroll', 'saleAdmin'],
  'add employee': [u => commit(u, [set(id('employees'), { name: 'n', type: 'Regular', by: u })]), 'payroll'], 'edit employee': [up('employees/e', { name: '~' }), 'payroll'], 'change pay rate': [up('employeePay/e', { rate: '*' }), 'payroll'],
  'saved pay below zero': [up('employeePay/e', { ipon: -1 })],
  'save hours, new week': [u => { const w = id('timesheets'); return commit(u, [set(w, { week: w.slice(11), open: true, by: u })]) }, 'hours', 'payroll'],
  'save hours, open week': [u => commit(u, [upd('timesheets/open', { saved: 's' + ++seq, by: u })]), 'hours', 'payroll'], 'save hours, paid week': [u => commit(u, [upd('timesheets/paid', { saved: 's' + ++seq, by: u })])],
  'finalize a week': [async u => { const w = id('timesheets'); await commit('root', [set(w, { week: w.slice(11), open: true, saved: six })]); return commit(u, [upd(w, { final: true, by: u })]) }, 'hours', 'payroll'],
  'finalize with a day missing': [u => commit(u, [upd('timesheets/five', { final: true, by: u })])], 'finalize a paid week': [u => commit(u, [upd('timesheets/paid', { final: true, by: u })])], 'finalize and change hours': [u => commit(u, [upd('timesheets/six', { final: true, hrs: 'x', by: u })])],
  'save hours, final week': [u => commit(u, [upd('timesheets/final', { hrs: 's' + ++seq, by: u })])], 'create a final week': [u => { const w = id('timesheets'); return commit(u, [set(w, { week: w.slice(11), open: true, final: true, by: u })]) }],
  'open a final week again': [async u => { const w = id('timesheets'); await commit('root', [set(w, { week: w.slice(11), open: true, final: true, saved: six })]); return commit(u, [upd(w, { final: false, by: u })]) }, 'hours', 'payroll'],
  'pay a final week': [async u => { const w = id('timesheets'); await commit('root', [set(w, { week: w.slice(11), open: true, final: true, saved: six })]); return commit(u, [set(id('payrolls'), { week: w.slice(11), undone: false, by: u }), upd(w, { open: false })]) }, 'payroll'],
  'pay a week': [async u => { const w = id('timesheets'); await commit('root', [set(w, { week: w.slice(11), open: true })]); return commit(u, [set(id('payrolls'), { week: w.slice(11), undone: false, by: u }), upd(w, { open: false })]) }, 'payroll'],
  'pay a week twice': [u => commit(u, [set(id('payrolls'), { week: 'paid', undone: false, by: u }), upd('timesheets/paid', { open: false })])], 'pay without closing the week': [u => commit(u, [set(id('payrolls'), { week: 'open', undone: false, by: u })])],
  'rewrite a payroll': [up('payrolls/r', { lines: '~' })],
  'record cash advance': [u => commit(u, [set(id('cashAdvances'), { emp: 'e', amount: 5, left: 5, open: true, by: u })]), 'payroll', 'expenses'], 'collect cash advance': [up('cashAdvances/a', { left: '*' }), 'payroll'], 'raise cash advance': [up('cashAdvances/a', { left: 1e9 })],
  'send request': [u => commit(u, [set(id('cashRequests'), { type: 'CA', amount: 5, status: 'pending', by: u })]), 'request'], 'send approved request': [u => commit(u, [set(id('cashRequests'), { type: 'CA', amount: 5, status: 'approved', ok: 5, by: u })])],
  'approve request': [u => answer(u, { status: 'approved', ok: 4 }, 4), 'expenses'], 'approve more than asked': [u => answer(u, { status: 'approved', ok: 6 }, 6)], 'approve without an expense': [u => answer(u, { status: 'approved', ok: 4 })],
  'reject request': [u => answer(u, { status: 'rejected', why: 'x' }), 'expenses'], "take back someone else's request": [u => answer(u, { status: 'cancelled' })],
  'add expense': [u => commit(u, [exp(id('expenses'), { by: u })]), 'expenses', 'payroll'], 'expense dated yesterday': [u => commit(u, [exp(id('expenses'), { by: u, date: '2020-01-01' })])],
  'expense, too much from sales': [u => commit(u, [exp(id('expenses'), { by: u, fromSales: 6 })])], 'negative expense': [u => commit(u, [exp(id('expenses'), { by: u, amount: -5, fromSales: -5 })])],
  'cancel expense': [async u => { const p = id('expenses'); await commit('root', [exp(p, { by: 'x' })]); return commit(u, [upd(p, { undone: true }), exp(p + '_x', { by: u, amount: -5, fromSales: -2, rev: p.slice(9) })]) }, 'expenses', 'payroll'],
  'cancel for a different amount': [async u => { const p = id('expenses'); await commit('root', [exp(p, { by: 'x' })]); return commit(u, [upd(p, { undone: true }), exp(p + '_x', { by: u, amount: -5, fromSales: -4, rev: p.slice(9) })]) }],
  'read monthly bills': [u => list(u, 'meta/bills'), 'expenses'], 'change monthly bills': [u => commit(u, [set('meta/bills', { list: { a: { name: 'n', next: '2026-12' } }, by: u })]), 'expenses'], 'monthly bills under another name': [u => commit(u, [set('meta/bills', { list: {}, by: 'x' })])], 'monthly bills as text': [u => commit(u, [set('meta/bills', { list: 'x', by: u })])],
  // checking accounts
  'read bank entries': [u => list(u, 'bankEntries'), 'bank'], 'read bank totals': [u => list(u, 'meta/banks'), 'bank'], 'change bank totals': [u => commit(u, [set('meta/banks', { list: { rcbc: { last: '1' } }, by: u })]), 'bank'],
  'bank totals as text': [u => commit(u, [set('meta/banks', { list: 'x', by: u })])],
  'issue check': [u => { const no = ++seq; return commit(u, [set('bankEntries/rcbc_' + no, { bank: 'rcbc', kind: 'check', no: '000' + no, amt: -5, open: true, void: false, by: u })]) }, 'bank'],
  'check under the wrong id': [u => commit(u, [set('bankEntries/rcbc_99999', { bank: 'rcbc', kind: 'check', no: '0001', amt: -5, by: u })])], 'check under the other bank': [u => commit(u, [set('bankEntries/mbtc_99999', { bank: 'rcbc', kind: 'check', no: '99999', amt: -5, by: u })])],
  'issue a used number': [u => commit(u, [set('bankEntries/rcbc_1', { bank: 'rcbc', kind: 'check', no: '01', amt: -5, open: true, void: false, by: u })])],
  'record deposit': [u => commit(u, [set(id('bankEntries'), { bank: 'mbtc', kind: 'deposit', amt: 5, by: u })]), 'bank'], 'deposit to an unknown bank': [u => commit(u, [set(id('bankEntries'), { bank: 'x', kind: 'deposit', amt: 5, by: u })])],
  'record customer check': [u => commit(u, [cust(id('bankEntries'), { by: u })]), 'sales'], 'customer check already cleared': [u => commit(u, [cust(id('bankEntries'), { by: u, open: false })])], 'negative customer check': [u => commit(u, [cust(id('bankEntries'), { by: u, amt: -5 })])],
  'clear a check': [up('bankEntries/rcbc_1', { date: '~' }), 'bank'], 'change the amount of a check': [up('bankEntries/rcbc_1', { amt: '*' })], 'change the number of a check': [up('bankEntries/rcbc_1', { no: '~' })],
  'delete a check': [async u => { const p = id('bankEntries'); await commit('root', [set(p, { kind: 'check', by: 'x' })]); return commit(u, [del(p)]) }, 'bank'],
  'delete a customer check': [async u => { const p = id('bankEntries'); await commit('root', [cust(p)]); return commit(u, [del(p)]) }],
  'open the sale of a bounced check': [u => list(u, 'sales/s'), ...readers, 'expenses', 'payroll', 'bank'], 'open the payment of a bounced check': [u => list(u, 'payments/bychk'), ...readers, 'expenses', 'payroll', 'bank'],
  'customer check with a false date': [u => commit(u, [cust(id('bankEntries'), { by: u, got: '"><img src=x>' })])], 'customer check with a false id': [u => commit(u, [cust(`bankEntries/x'${++seq}`, { by: u })])],
  'read a customer check': [u => list(u, 'bankEntries/cust'), 'bank', 'saleAdmin'], 'look for a customer check that was wiped': [u => missing(u, 'bankEntries/none'), 'bank', 'saleAdmin'], 'read one issued check': [u => list(u, 'bankEntries/rcbc_1'), 'bank'],
  'void an open customer check': [async u => { const p = id('bankEntries'); await commit('root', [cust(p)]); return commit(u, [upd(p, { open: false, void: true, why: 'x' })]) }, 'bank', 'saleAdmin'],
  'void a cleared customer check': [async u => { const p = id('bankEntries'); await commit('root', [cust(p, { open: false })]); return commit(u, [upd(p, { void: true })]) }, 'bank'],
  'clear a customer check': [async u => { const p = id('bankEntries'); await commit('root', [cust(p)]); return commit(u, [upd(p, { open: false })]) }, 'bank'],
  'cancel a payment without its check': [u => commit(u, [now(upd('payments/bychk', { cancelled: true }))])], 'cancel a supplier payment without its check': [up('supplierPayments/bychk', { cancelled: true })], 'cancel a supplier payment made in cash': [up('supplierPayments/y', { cancelled: true })],
  'check bounced': [async u => { const p = id('bankEntries'), q = id('payments'); await commit('root', [cust(p), set(q, { amount: 5, sale: 's', check: p.slice(12), by: 'x' })]); return commit(u, [upd(p, { open: false, void: true }), now(upd(q, { cancelled: true })), upd('sales/s', { paid: ++seq, open: true })]) }, 'bank'],
  'rewrite expense': [up('expenses/x', { amount: '*' })],
  'close and reopen today': [async u => { const c = await commit(u, [shut(u)]); if (c !== 200) return c; return commit(u, [del('cashDays/' + day)]) }, 'expenses'],
  'close another day': [u => commit(u, [set('cashDays/2020-01-01', { date: '2020-01-01', count: 1, taken: 1, by: u })])],
  'list users': [u => list(u, 'users')], 'edit another user': [up('users/none', { active: true })], 'create user': [u => commit(u, [set(id('users'), { role: 'encoder' })])],
};
const day = new Date(Date.now() + 288e5).toISOString().slice(0, 10), exp = (path, more) => set(path, { date: day, cat: 'Gas', amount: 5, fromSales: 2, undone: false, ...more });
const cust = (path, more) => set(path, { bank: '', kind: 'customer', date: '2026-12-01', got: '2026-12-01', no: '5', amt: 5, open: true, void: false, by: 'x', ...more }), now = w => ({ ...w, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] });
const missing = async (u, path) => (await list(u, path)) === 404 ? 200 : 403; // allowed to look, nothing there
const shut = u => set('cashDays/' + day, { date: day, count: 1, taken: 1, by: u });
const answer = async (u, data, amount) => { const p = id('cashRequests'); await commit('root', [set(p, { type: 'EXP', amount: 5, status: 'pending', by: 'x' })]); return commit(u, [upd(p, data), ...(amount ? [exp('expenses/' + p.slice(13), { by: u, amount })] : [])]) };
await commit('root', [set('employees/e', { name: 'e', type: 'Regular', active: true, by: 'x' }), set('employeePay/e', { rate: 5, ipon: 0 }), set('timesheets/open', { week: 'open', open: true }), set('timesheets/paid', { week: 'paid', open: false, saved: six }), set('timesheets/six', { week: 'six', open: true, saved: six }), set('timesheets/five', { week: 'five', open: true, saved: { 0: true, 1: true, 2: true, 3: true, 4: true } }), set('timesheets/final', { week: 'final', open: true, final: true, saved: six }), set('payrolls/r', { week: 'paid', undone: false, by: 'x' }),
  set('cashAdvances/a', { amount: 1e8, left: 1, open: true, by: 'x' }), exp('expenses/x', { by: 'x' }),
  set('bankEntries/rcbc_1', { bank: 'rcbc', kind: 'check', no: '01', amt: -5, open: true, void: false, by: 'x' }), cust('bankEntries/cust'), set('payments/bychk', { amount: 5, sale: 's', check: 'cust', by: 'x' }), set('supplierPayments/bychk', { amount: 5, wht: 0, check: 'rcbc_1', by: 'x' })]);
const only = Object.fromEntries(keys.map(k => [k, Object.fromEntries(keys.map(x => [x, x === k]))]));
await commit('root', [
  ...keys.map(k => set('users/only_' + k, { role: 'encoder', active: true, perms: only[k] })),
  ...['encoder', 'inventory', 'admin'].map(r => set('users/' + r, { role: r, active: true, perms: defaultPerms(r) })),
  set('users/none', { role: 'encoder', active: true }), set('users/off', { role: 'admin', active: false, perms: defaultPerms('admin') })]);
for (const [name, [run, ...need]] of Object.entries(ops)) {
  for (const k of keys) check(`${name} with only "${k}"`, await run('only_' + k), need.includes(k));
  for (const r of ['encoder', 'inventory', 'admin']) check(`${name} as default ${r}`, await run(r), need.some(k => defaultPerms(r)[k]));
  for (const u of ['none', 'off', 'stranger']) check(`${name} as ${u}`, await run(u), false);
  if (need.length) check(`${name} as superadmin`, await run('boss'), true);
}
const timed = w => ({ ...w, updateTransforms: [{ fieldPath: 'upAt', setToServerValue: 'REQUEST_TIME' }] });
check('encoder can sell with the change time', await commit('encoder', [timed(upd('products/p', { stock: ++seq }))]), true);
check('encoder can pay for a borrowed item with the change time', await commit('encoder', [timed(upd('products/owed', { cost: ++seq, oweAt: seq, owe: 100000 - seq }))]), true);
check('admin can change price and stock of one item in one batch', await commit('admin', [timed(upd('products/p', { stock: ++seq })), timed(upd('products/p', { cost: ++seq }))]), true);
check('change time does not add permission', await commit('encoder', [timed(upd('products/p', { price: ++seq }))]), false);
check('change time must be the server time', await commit('encoder', [upd('products/p', { stock: ++seq, upAt: 5 })]), false);
for (const u of ['off', 'stranger']) check('change time as ' + u, await commit(u, [timed(upd('products/p', {}))]), false);
check('encoder cannot change cost while owe goes up', await commit('encoder', [upd('products/owed', { cost: ++seq, owe: 200000 })]), false);
check('encoder cannot change cost and stock while paying', await commit('encoder', [upd('products/owed', { cost: ++seq, stock: 99, owe: 1 })]), false);
for (const [how, gone] of [['void', p => upd(p, { void: true })], ['deleted', del]]) for (const u of ['admin', 'only_bank', 'only_supplierPay']) {
  const p = id('bankEntries'), q = id('supplierPayments'); await commit('root', [set(p, { kind: 'check', void: false, by: 'x' }), set(q, { amount: 5, wht: 0, check: p.slice(12), by: 'x' })]);
  check(`${u} cancels a supplier payment, check ${how}`, await commit(u, [gone(p), upd(q, { cancelled: true })]), u === 'admin');
}
check('inventory cannot change supplier bank details', await commit('inventory', [upd('suppliers/v', { bank: 'mine' })]), false);
check('inventory cannot add a supplier with bank details', await commit('inventory', [set('suppliers/bad', { name: 'n', bank: 'mine', by: 'inventory' })]), false);
check('admin can change supplier bank details', await commit('admin', [upd('suppliers/v', { bank: 'b' })]), true);
check('user cannot grant own permissions', await commit('encoder', [upd('users/encoder', { perms: defaultPerms('admin') })]), false);
check('admin cannot become superadmin', await commit('admin', [upd('users/admin', { role: 'superadmin' })]), false);
check('stranger cannot become superadmin', await commit('stranger', [set('users/stranger', { role: 'superadmin', active: true })]), false);
check('superadmin cannot change own role', await commit('boss', [upd('users/boss', { role: 'admin' })]), false);
check('superadmin can change permissions', await commit('boss', [upd('users/encoder', { perms: defaultPerms('inventory') })]), true);
check('superadmin can demote another superadmin', await commit('boss', [upd('users/boss2', { role: 'admin' })]), true);
check('superadmin can check staff problems', await commit('boss', [set('checks/staff_cancel_a', { on: true, by: 'boss' })]), true);
check('unknown role rejected', await commit('boss', [upd('users/encoder', { role: 'god' })]), false);
check('sale cannot be recorded under another name', await commit('boss', [set('sales/fake', { total: 1, lines: [1], by: 'encoder' })]), false);
// a requester's own requests
await commit('root', [set('cashRequests/mine', { type: 'EXP', amount: 5, status: 'pending', by: 'encoder' }), set('cashRequests/done', { type: 'EXP', amount: 5, status: 'approved', ok: 5, by: 'encoder' })]);
const own = async (u, by) => (await fetch(`${B}:runQuery`, { method: 'POST', headers: head(u), body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'cashRequests' }], where: { fieldFilter: { field: { fieldPath: 'by' }, op: 'EQUAL', value: { stringValue: by } } } } }) })).status;
check('encoder reads own requests', await own('encoder', 'encoder'), true); check("encoder reads another person's requests", await own('encoder', 'boss'), false);
check('encoder cannot approve own request', await commit('encoder', [upd('cashRequests/mine', { status: 'approved', ok: 5 })]), false);
check('encoder takes back own request', await commit('encoder', [upd('cashRequests/mine', { status: 'cancelled' })]), true);
check('encoder cannot take back an answered request', await commit('encoder', [upd('cashRequests/done', { status: 'cancelled' })]), false);
check('request cannot be approved twice', await commit('boss', [upd('cashRequests/done', { status: 'approved', ok: 4 }), exp('expenses/done', { by: 'boss' })]), false);
// a closed day takes no more expenses
await commit('root', [shut('x')]); check('no expense after closing', await commit('boss', [exp('expenses/late', { by: 'boss' })]), false); await commit('root', [del('cashDays/' + day)]);
// editing and deleting sales. y was closed, z was not
const y = '2026-12-01', z = '2026-12-02', cs = (path, more) => set(path, { mode: 'Cash', total: 5, date: y, lines: [1], paid: 0, by: 'x', byName: 'x', ...more }), gone = { deleted: true, open: false }, cancel = { cancelled: true };
const pay = (path, sale, more) => set(path, { sale, amount: 1, method: 'Cash', mode: 'Cash', date: z, by: 'x', ...more });
await commit('root', [set('cashDays/' + y, { date: y, count: 1, taken: 1, by: 'x' }), cs('sales/y1'), cs('sales/z1', { date: z }), cs('sales/z2', { date: z }), cs('sales/check', { mode: 'Check' }), cs('sales/cr', { mode: 'Charge' }), cs('sales/cr2', { mode: 'Charge' }), pay('payments/z', 'cr'), pay('returns/z', 'cr'), pay('payments/y', 'cr2', { date: y }), pay('returns/y', 'cr2', { date: y }), pay('payments/ych', 'cr2', { date: y, method: 'Check' })]);
for (const [name, data] of Object.entries({ total: { total: 6 }, mode: { mode: 'Check' }, date: { date: z }, delete: gone, reverse: { rev: { by: 'x' } } })) check('closed cash sale: ' + name, await commit('boss', [upd('sales/y1', data)]), false);
check('closed cash sale: DR', await commit('admin', [upd('sales/y1', { dr: '9' })]), true); check('closed check sale: total', await commit('admin', [upd('sales/check', { total: 6 })]), true); check('check sale into closed cash', await commit('admin', [upd('sales/check', { mode: 'Cash' })]), false);
check('open cash sale into a closed day', await commit('admin', [upd('sales/z1', { date: y })]), false); check('open cash sale: total', await commit('admin', [upd('sales/z1', { total: 6 })]), true); check('open cash sale: delete', await commit('admin', [upd('sales/z1', gone)]), true); check('open cash sale: reverse', await commit('admin', [upd('sales/z2', { rev: { by: 'x' } })]), true);
check('cancel a payment while the sale stays', await commit('boss', [upd('payments/z', cancel)]), false); check('change a payment amount', await commit('boss', [upd('sales/cr', gone), upd('payments/z', { cancelled: true, amount: 0 })]), false); check('encoder cannot cancel a payment', await commit('only_sales', [upd('payments/z', cancel)]), false);
check('cancel a payment counted in a closed day', await commit('boss', [upd('sales/cr2', gone), upd('payments/y', cancel)]), false); check('cancel a refund counted in a closed day', await commit('boss', [upd('sales/cr2', gone), upd('returns/y', cancel)]), false);
check('delete a sale with its payment and return', await commit('admin', [upd('sales/cr', gone), upd('payments/z', cancel), upd('returns/z', cancel)]), true); check('cancel a check payment of a closed day', await commit('admin', [upd('sales/cr2', gone), upd('payments/ych', cancel)]), true);
await commit('root', [del('cashDays/' + y)]);
// the biggest payroll: 40 employees, all with an advance and all saving
const team = [...Array(40).keys()]; await commit('root', [set('timesheets/big', { week: 'big', open: true }), ...team.flatMap(i => [set('employees/b' + i, { name: 'n', type: 'Regular', by: 'x' }), set('employeePay/b' + i, { rate: 5, ipon: 0 }), set('cashAdvances/b' + i, { amount: 5, left: 5, open: true, by: 'x' })])]);
check('payroll of 40', await commit('admin', [set('payrolls/big', { week: 'big', undone: false, by: 'admin' }), upd('timesheets/big', { open: false }), exp('expenses/big', { by: 'admin' }), set('auditLogs/big', { by: 'admin' }), ...team.flatMap(i => [upd('employees/b' + i, { saving: true }), upd('employeePay/b' + i, { ipon: 5, saves: true }), upd('cashAdvances/b' + i, { left: 0, open: false }), set('savings/b' + i, { amount: 5, by: 'admin' })])]), true);
check('undo a payroll once', await commit('admin', [upd('payrolls/big', { undone: true, undoneWhy: 'x' }), upd('timesheets/big', { open: true, final: false })]), true); check('undo a payroll twice', await commit('admin', [upd('payrolls/big', { undone: true, undoneWhy: 'y' })]), false);
// biggest batches the app sends: a 100-product import and a 60-line sale
for (const [name, d, ok] of [['size 0', { pack: 'box', size: 0 }], ['size as text', { pack: 'box', size: '25' }], ['blank pack', { pack: '', size: 25 }], ['size without pack', { size: 25 }], ['pack without size', { pack: 'box' }], ['pack and size', { pack: 'box', size: 25 }, true]]) {
  check('add product: ' + name, await commit('inventory', [set('products/k' + ++seq, { name: 'n', price: 1, cost: 13.2, stock: 2.5, ...d })]), ok);
  await commit('root', [set('products/plain', { name: 'n', price: 1, cost: 1, stock: 0 })]); check('edit product: ' + name, await commit('inventory', [upd('products/plain', d)]), ok);
}
await commit('root', [set('products/boxed', { name: 'n', price: 1, cost: 1, stock: 5, pack: 'box', size: 25 })]);
check('sell part of a kilo', await commit('encoder', [upd('products/boxed', { stock: 4.5 })]), true); check('remove only the size', await commit('inventory', [{ ...upd('products/boxed', {}), updateMask: { fieldPaths: ['size'] } }]), false); check('remove pack and size', await commit('inventory', [{ ...upd('products/boxed', {}), updateMask: { fieldPaths: ['pack', 'size'] } }]), true);
check('100-product import', await commit('inventory', Array.from({ length: 100 }, (_, i) => [set(`products/i${i}`, { name: 'n', price: 1, cost: 1, stock: 1 }), set(`priceHistory/a${i}`, { by: 'inventory' }), set(`priceHistory/b${i}`, { by: 'inventory' }), set(`movements/i${i}`, { type: 'OPENING', qty: 1, by: 'inventory' })]).flat()), true);
check('60-line sale', await commit('admin', [set('sales/big', { total: 1, lines: [1], by: 'admin' }), ...Array.from({ length: 60 }, (_, i) => [set(`movements/s${i}`, { type: 'SALE', qty: -1, by: 'admin' }), upd(`products/i${i}`, { stock: 0 })]).flat()]), true);
// Settings > Delete data: superadmin only
const wiped = ['sales', 'payments', 'returns', 'restocks', 'supplierPayments', 'borrows', 'borrowReturns', 'customers', 'customers/c/accounts', 'suppliers', 'products', 'priceHistory', 'stockCounts', 'movements', 'expenses', 'cashRequests', 'cashDays', 'employees', 'employeePay', 'timesheets', 'payrolls', 'cashAdvances', 'savings', 'auditLogs', 'syncConflicts', 'checks'];
await commit('root', wiped.map(c => set(c + '/wipe', { date: '2020-01-01', action: 'X', by: 'x' })));
for (const c of wiped) { for (const u of ['admin', 'encoder', 'off', 'stranger']) check(`${u} deletes from ${c}`, await commit(u, [del(c + '/wipe')]), false); check(`superadmin deletes from ${c}`, await commit('boss', [del(c + '/wipe')]), true) }
await commit('root', [set('auditLogs/kept', { action: 'DATA_DELETE', by: 'boss' })]); check('the record of a delete stays', await commit('boss', [del('auditLogs/kept')]), false);
for (const p of ['meta/app', 'meta/pricing', 'meta/bills', 'users/boss']) check('superadmin deletes ' + p, await commit('boss', [del(p)]), false);
const accounts = async u => (await fetch(`${B}:runQuery`, { method: 'POST', headers: head(u), body: JSON.stringify({ structuredQuery: { from: [{ collectionId: 'accounts', allDescendants: true }] } }) })).status;
check('superadmin reads all accounts', await accounts('boss'), true); check('admin reads all accounts', await accounts('admin'), false);
await commit('root', [...Array(400).keys()].map(i => set('movements/w' + i, { qty: 1, by: 'x' }))); check('400 deletes in one batch', await commit('boss', [...Array(400).keys()].map(i => del('movements/w' + i))), true);
console.log(bad ? `${bad} of ${n} checks FAILED` : `all ${n} checks passed`);
process.exit(bad ? 1 : 0);
