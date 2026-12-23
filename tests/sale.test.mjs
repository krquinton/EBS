// Run from the repo root: node tests/sale.test.mjs
// Editing and deleting a sale: stock, money, closed days and the cancelled payments and returns.
import assert from 'assert/strict';
import { readFileSync } from 'fs';
const read = f => readFileSync(new URL('../ebs/js/' + f, import.meta.url), 'utf8');
const T = { toMillis: () => Date.parse('2026-12-23T02:00:00Z'), toDate: () => new Date('2026-12-23T02:00:00Z') };
const line = (pid, qty, price) => ({ pid, name: pid, qty, price, cost: 50 });
const base = { id: 's', date: '2026-12-23', mode: 'Cash', customer: 'Zkon', account: '', dr: '1', total: 500, paid: 0, lines: [line('a', 2, 100), line('b', 3, 100)], at: T, byName: 'Ana' };

function app({ sale = {}, field = {}, days = [], db = {}, online = true, server, checks = {}, later = checks } = {}) {
  const S = { ...base, ...sale }, P = { a: { name: 'a', stock: 10, price: 100, cost: 60 }, b: { name: 'b', stock: 1, price: 100, cost: 50 }, c: { name: 'c', stock: 5, price: 70, cost: 40 } };
  const writes = [], alerts = [], box = {}, el = k => box[k] ??= { value: field[k] ?? '', innerHTML: '', style: {}, classList: { add() {}, remove() {} }, focus() {}, querySelector: () => ({ focus() {} }) };
  const put = { set: (r, d) => writes.push([r, d]), update: (r, d) => writes.push([r, d]), get: async () => ({ data: () => server ?? S }) }, docs = l => ({ docs: l.map(d => ({ id: d.id ?? d.date, data: () => d })) });
  const query = c => { const q = { where: () => q, orderBy: () => q, limit: () => q, get: async () => docs(c === 'cashDays' ? days.map(date => ({ date })) : db[c] || []) }; return q };
  const env = { P, D: [S], R: [], cur: 'daily', $: s => el(s.slice(1)), document: { body: { style: {} }, addEventListener() {}, querySelectorAll: () => [] }, addEventListener() {}, navigator: { onLine: online }, me: null,
    C: query, fs: { doc: p => p.startsWith('bankEntries/') ? { get: async () => ({ data: () => checks[p.slice(12)] }), id: p } : p, batch: () => put, runTransaction: f => f({ ...put, get: async r => r.id ? { exists: !!later[r.id.slice(12)], ref: r.id, data: () => later[r.id.slice(12)] } : put.get(r) }) }, nid: c => c, inc: n => ({ inc: n }), TS: 'TS', stamp: () => ({ by: 'u' }), today: () => '2026-12-23', stk: i => P[i].stock, basePrice: p => p.cost, owedAt: () => null, specialTag: () => '', MODES: ['Cash', 'Charge', 'Check', 'Lost'],
    toC: v => Math.round(parseFloat(v) * 100), pe: c => (c / 100).toFixed(2), peso: c => 'P' + c / 100, esc: String, can: () => true, shortDay: d => d, niceDate: d => d, soft() {}, toast() {}, send: async () => true,
    aud: (_, action, e, id, before, after, why) => writes.push([action, { before, after, why }]), uiAlert: m => { alerts.push(m) }, uiConfirm: async () => true };
  env.me = { uid: 'u', name: 'U' };
  const api = new Function(...Object.keys(env), read('units.js') + read('sales.js') + ';drawRows=()=>{};return{receiptHtml,editSale,saveSaleEdit,dropRow,deleteSale,confirmDelete,lastFirst,editCashDays,rows:()=>R,fields:()=>$("#md").innerHTML}')(...Object.values(env));
  return { api, writes, alerts, box, el, get: p => writes.filter(w => w[0] === p).map(w => w[1]) };
}
const form = { es_date: '2026-12-23', es_customer: 'Zkon', es_mode: 'Cash', es_dr: '1', es_why: 'typo' };
async function edit(change, opt = {}) { const x = app({ ...opt, field: { ...form, ...opt.field } }); x.api.editSale('s'); change?.(x.api.rows(), x); await x.api.saveSaleEdit(); return x }
const refused = (x, text) => { assert.equal(x.writes.length, 0, 'wrote: ' + JSON.stringify(x.writes)); assert.equal(x.alerts.length, 1); assert.match(x.alerts[0], text) };

// less of one item, one removed, one added: each moves its own stock, and the sale keeps the cost it was sold at
let x = await edit((R, x) => { R[0].qty = '1'; R.splice(1, 1); R.push({ pid: 'c', qty: '2', price: '0.70' }) });
assert.deepEqual([x.get('products/a'), x.get('products/b'), x.get('products/c')], [[{ upAt: 'TS', stock: { inc: 1 } }], [{ upAt: 'TS', stock: { inc: 3 } }], [{ upAt: 'TS', stock: { inc: -2 } }]]);
assert.equal(x.get('sales/s')[0].total, 240); assert.deepEqual(x.get('sales/s')[0].lines.map(l => l.cost), [50, 40]);
assert.equal(x.get('movements').length, 3); assert.ok(x.get('movements').every(m => m.type === 'SALE_EDIT_ADJUSTMENT' && m.reason === 'typo')); assert.equal(x.get('SALE_EDIT')[0].why, 'typo');
x = await edit(null, { field: { es_dr: '2' } }); assert.deepEqual(x.writes.map(w => w[0]), ['sales/s', 'SALE_EDIT']); // no item changed, no stock movement
refused(await edit(null), /Nothing was changed/); refused(await edit(R => R[0].qty = '1', { field: { es_why: '' } }), /reason/i);
refused(await edit(R => R[0].qty = '0'), /Check items/); refused(await edit(R => R[0].price = ''), /Check items/); refused(await edit(R => R[1].pid = 'a'), /only once/);
refused(await edit(R => R.push({ pid: '', search: 'nai', qty: '', price: '' })), /from the list/);

// money and pieces already settled
const owed = { mode: 'Charge', paid: 300, adj: 100, rtn: { a: 1 } }, credit = { field: { es_mode: 'Charge' }, sale: owed };
refused(await edit(R => R[0].qty = '0.5', credit), /Check items/); refused(await edit(R => R.splice(0, 1), credit), /1 already returned/); refused(await edit(R => R[1].qty = '1', credit), /already paid/);
x = await edit(R => R[1].qty = '2', credit); assert.equal(x.get('sales/s')[0].total, 400); assert.equal(x.get('sales/s')[0].open, false); // 400 - 100 returned - 300 paid
x = app({ sale: owed }); x.api.editSale('s'); assert.match(x.api.fields(), /id="es_mode" disabled/); x.api.dropRow(0); assert.equal(x.api.rows().length, 2); x.api.dropRow(1); assert.equal(x.api.rows().length, 1);
x = await edit(R => R[0].qty = '1', { sale: { paid: 500 } }); assert.equal(x.get('sales/s').length, 1); // an old cash sale marked paid has no payment to protect

// closed days
const days = (a, b) => app().api.editCashDays({ ...base, ...a }, { ...base, ...b });
assert.deepEqual(days({}, { dr: '9' }), []); assert.deepEqual(days({}, { total: 1 }), ['2026-12-23', '2026-12-23']); assert.deepEqual(days({}, { mode: 'Check' }), ['2026-12-23']); assert.deepEqual(days({ mode: 'Check' }, { mode: 'Charge', date: 'x' }), []); assert.deepEqual(days({}, { date: 'x' }), ['2026-12-23', 'x']);
const less = R => R[0].qty = '1', past = { sale: { date: '2026-12-21' }, field: { es_date: '2026-12-21' } };
refused(await edit(less, { days: ['2026-12-23'] }), /Reopen/); refused(await edit(less, { ...past, days: ['2026-12-22'] }), /already counted/);
assert.ok((await edit(less, { ...past, days: ['2026-12-20'] })).writes.length); assert.ok((await edit(null, { ...past, field: { ...past.field, es_dr: '7' }, days: ['2026-12-22'] })).writes.length); // only the DR
assert.ok((await edit(less, { sale: { mode: 'Check' }, field: { es_mode: 'Check' }, days: ['2026-12-23'] })).writes.length); refused(await edit(less, { online: false }), /internet/);

// delete
async function remove(opt = {}) { const x = app(opt); await x.api.deleteSale('s'); x.text = x.el('md').innerHTML; if (!x.alerts.length) { x.el('dw').value = opt.why ?? 'double entry'; await x.api.confirmDelete() } return x }
x = await remove(); assert.deepEqual([x.get('products/a'), x.get('products/b')], [[{ upAt: 'TS', stock: { inc: 2 } }], [{ upAt: 'TS', stock: { inc: 3 } }]]); assert.equal(x.get('sales/s')[0].deleted, true); assert.match(x.text, /Goes down by<\/span><b>P5/);
const db = { payments: [{ id: 'p', sale: 's', method: 'Cash', amount: 300, date: '2026-12-23' }], returns: [{ id: 'r', sale: 's', mode: 'Charge', amount: 100, date: '2026-12-23' }, { id: 'other', sale: 'z', mode: 'Cash', amount: 9, date: '2026-12-23' }] };
x = await remove({ sale: owed, db }); assert.deepEqual([x.get('products/a'), x.get('products/b')], [[{ upAt: 'TS', stock: { inc: 1 } }], [{ upAt: 'TS', stock: { inc: 3 } }]]); // one piece came back earlier
assert.deepEqual([x.get('payments/p'), x.get('returns/r'), x.get('returns/other')], [[{ cancelled: true }], [{ cancelled: true }], []]); assert.match(x.text, /Goes down by<\/span><b>P3/);
refused(await remove({ sale: owed, db: { ...db, payments: [{ ...db.payments[0], date: '2026-12-20' }] }, days: ['2026-12-22'] }), /already counted/);
refused(await remove({ days: ['2026-12-23'] }), /Reopen/); refused(await remove({ online: false }), /internet/); refused(await remove({ why: ' ' }), /reason/i); refused(await remove({ sale: { borrow: 'b' } }), /Borrow page/);
refused(await remove({ server: { ...base, paid: 100 } }), /another device/); refused(await remove({ server: { ...base, deleted: true } }), /another device/);

// a sale paid by check
const byCheck = (e, more) => remove({ sale: { mode: 'Charge', paid: 300 }, db: { payments: [{ id: 'p', sale: 's', method: 'Check', check: 'k', amount: 300, date: '2026-12-23' }] }, checks: { k: { no: '55', open: true, void: false, pays: [{ id: 'p', doc: 's', amount: 300 }], ...e } }, ...more });
x = await byCheck(); assert.deepEqual([x.get('bankEntries/k'), x.get('payments/p')], [[{ open: false, void: true, why: 'double entry' }], [{ cancelled: true }]]); assert.equal(x.get('sales/s')[0].deleted, true);
refused(await byCheck({ open: false }), /55.*already cleared/); refused(await byCheck({ pays: [{ doc: 's' }, { doc: 'z' }] }), /also paid other sales/);
refused(await byCheck({}, { later: { k: { open: false, void: false } } }), /another device/); // cleared while the window was open
x = await byCheck({}, { checks: {} }); assert.deepEqual(x.get('payments/p'), [{ cancelled: true }]); // the checking accounts were wiped

const at = n => ({ at: n && { toMillis: () => n } }); assert.deepEqual([at(1), at(3), at(null), at(2)].sort(app().api.lastFirst).map(s => s.at?.toMillis() ?? 'new'), ['new', 3, 2, 1]);
// all desktop scripts share one scope, so a name declared twice stops the whole page
const page = readFileSync(new URL('../ebs/index.html', import.meta.url), 'utf8'); new Function([...page.matchAll(/<script src="js\/(.+?)"/g)].map(m => read(m[1])).join('\n;'));
console.log('sale edit and delete checks passed');

// the printed receipt: PO only when there is one, a line to write on when there is no DR, and the date as on the paper receipt
{
  const { api } = app(), html = api.receiptHtml({ ...base, dr: '', si: '77', account: 'RPC' });
  assert.match(html, /12-23-2026/); assert.match(html, /SI No\.:<\/span><i>77</); assert.match(html, /PROJECT:<\/span><i>RPC</); assert.match(html, /Nº ____/); assert.doesNotMatch(html, /PO No/);
  assert.match(api.receiptHtml({ ...base, dr: '2830', po: '9' }), /Nº 2830<[^]*PO No\.:<\/span><i>9</);
}
