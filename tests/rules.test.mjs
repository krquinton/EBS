// Run from the repo root: firebase emulators:exec --only firestore --project demo-ebs "node tests/rules.test.mjs"
import { readFileSync } from 'fs';
const P = 'demo-ebs', N = `projects/${P}/databases/(default)/documents`, B = `http://127.0.0.1:8787/v1/${N}`;
const core = readFileSync(new URL('../ebs/js/core.js', import.meta.url), 'utf8');
const { PERMS, defaultPerms } = new Function(core.slice(core.indexOf('const PERMS='), core.indexOf('const can=')) + 'return {PERMS,defaultPerms}')();
const keys = PERMS.map(p => p[0]);

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const token = u => u === 'root' ? 'owner' : `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: u, user_id: u, iss: `https://securetoken.google.com/${P}`, aud: P, iat: 1, exp: 9999999999 })}.`;
const head = u => ({ 'Content-Type': 'application/json', Authorization: 'Bearer ' + token(u) });
const enc = v => typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : typeof v === 'object' ? { mapValue: { fields: fields(v) } } : { stringValue: v };
const fields = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const commit = async (u, writes) => (await fetch(`${B}:commit`, { method: 'POST', headers: head(u), body: JSON.stringify({ writes }) })).status;
const set = (path, data) => ({ update: { name: `${N}/${path}`, fields: fields(data) } });
const upd = (path, data) => ({ ...set(path, data), updateMask: { fieldPaths: Object.keys(data) }, currentDocument: { exists: true } });
const list = async (u, path) => (await fetch(`${B}/${path}`, { headers: head(u) })).status;

let bad = 0, n = 0;
const check = (name, got, allowed) => { n++; if (got !== (allowed ? 200 : 403)) { bad++; console.log('FAIL', name, '- expected', allowed ? 'allow' : 'deny', 'got', got) } };

await commit('root', [
  set('meta/app', { bootstrapped: true }), set('meta/pricing', { minUp: 10, by: 'x' }), set('users/boss', { name: 'b', role: 'superadmin', active: true }), set('users/boss2', { name: 'b2', role: 'superadmin', active: true }),
  set('products/p', { name: 'a', sku: 's', unit: 'pc', restock: 1, stock: 5, cost: 1, price: 2, active: true }), set('products/owed', { name: 'o', stock: 5, cost: 1, owe: 100000 }), set('borrows/b', { dir: 'in', lines: [1], open: true, by: 'x' }),
  set('customers/c', { name: 'c', active: true, by: 'x' }), set('customers/c/accounts/a', { code: '1', description: 'd', total: 0, active: true, by: 'x' }),
  set('sales/s', { total: 5, lines: [1], paid: 0, open: true, by: 'x', byName: 'x', notes: '' }), set('restocks/r', { total: 5, by: 'x' }), set('restocks/linked', { total: 5, by: 'x', supplierId: 'v' }), set('suppliers/v', { name: 'v', active: true, by: 'x' }), set('supplierPayments/y', { amount: 1, wht: 1, cert: '', by: 'x' }),
  set('syncConflicts/k', { status: 'OPEN', by: 'x' })]);

// operation -> permissions of which any one is enough
let seq = 0; const id = c => `${c}/n${seq++}`, mv = type => u => commit(u, [set(id('movements'), { type, qty: 1, by: u })]);
const up = (path, data) => u => commit(u, [upd(path, Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v === '*' ? ++seq : v === '~' ? 'v' + ++seq : v])))]);
const readers = ['sales', 'saleAdmin', 'reports', 'customers', 'archive', 'analytics'];
const ops = {
  'create sale': [u => commit(u, [set(id('sales'), { total: 1, lines: [1], by: u })]), 'sales'],
  'record payment': [u => commit(u, [set(id('payments'), { amount: 1, by: u })]), 'sales'],
  'update paid': [up('sales/s', { paid: '*' }), 'sales', 'saleAdmin'],
  'edit sale': [up('sales/s', { notes: '~' }), 'saleAdmin'], 'void sale': [up('sales/s', { rev: '~' }), 'saleAdmin'],
  'read sales': [u => list(u, 'sales'), ...readers], 'read payments': [u => list(u, 'payments'), ...readers], 'read customers': [u => list(u, 'customers'), ...readers],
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
  'stock + owe': [up('products/p', { stock: '*', owe: '*' }), 'sales', 'saleAdmin'], 'lent only': [up('products/p', { lent: '*' }), 'sales', 'saleAdmin'],
  'pay for borrowed item': [u => commit(u, [upd('products/owed', { cost: ++seq, owe: 100000 - seq })]), 'sales'],
  'cost history, borrow paid': [u => commit(u, [set(id('priceHistory'), { type: 'COST', src: 'Borrow paid', by: u })]), 'sales', 'price', 'cost', 'restock', 'products', 'reverse'],
  'cost history, other source': [u => commit(u, [set(id('priceHistory'), { type: 'COST', src: 'Manual', by: u })]), 'price', 'cost', 'restock', 'products', 'reverse'],
  'read checks': [u => list(u, 'checks'), 'analytics'], 'check stock problem': [u => commit(u, [set('checks/stock_low_a', { on: true, by: u })]), 'analytics'], 'check money problem': [u => commit(u, [set('checks/money_debt_a', { on: true, by: u })]), 'analytics'],
  'check staff problem': [u => commit(u, [set('checks/staff_cancel_a', { on: true, by: u })])], 'check under another name': [u => commit(u, [set('checks/stock_low_b', { on: true, by: 'x' })])],
  'list users': [u => list(u, 'users')], 'edit another user': [up('users/none', { active: true })], 'create user': [u => commit(u, [set(id('users'), { role: 'encoder' })])],
};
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
check('encoder cannot change cost while owe goes up', await commit('encoder', [upd('products/owed', { cost: ++seq, owe: 200000 })]), false);
check('encoder cannot change cost and stock while paying', await commit('encoder', [upd('products/owed', { cost: ++seq, stock: 99, owe: 1 })]), false);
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
// biggest batches the app sends: a 100-product import and a 60-line sale
check('100-product import', await commit('inventory', Array.from({ length: 100 }, (_, i) => [set(`products/i${i}`, { name: 'n', price: 1, cost: 1, stock: 1 }), set(`priceHistory/a${i}`, { by: 'inventory' }), set(`priceHistory/b${i}`, { by: 'inventory' }), set(`movements/i${i}`, { type: 'OPENING', qty: 1, by: 'inventory' })]).flat()), true);
check('60-line sale', await commit('admin', [set('sales/big', { total: 1, lines: [1], by: 'admin' }), ...Array.from({ length: 60 }, (_, i) => [set(`movements/s${i}`, { type: 'SALE', qty: -1, by: 'admin' }), upd(`products/i${i}`, { stock: 0 })]).flat()]), true);
console.log(bad ? `${bad} of ${n} checks FAILED` : `all ${n} checks passed`);
process.exit(bad ? 1 : 0);
