// Run from the repo root: node tests/suppliers.test.mjs
import assert from 'assert';
import { readFileSync } from 'fs';
const read = f => readFileSync(new URL('../ebs/js/' + f, import.meta.url), 'utf8');
const src = read('customer-trail.js') + read('suppliers.js');
const T = '2026-12-22', base = { today: () => T, toC: v => Math.round(parseFloat(v || 0) * 100), pe: c => (c / 100).toFixed(2), peso: String, esc: String };
const F = new Function(...Object.keys(base), src + ';return{taxOf,taxBase,quarterOf,certDue,isUnpaid,isOverdue}')(...Object.values(base));

assert.equal(F.taxOf(11200000, {}), 100000); // P112,000 with VAT, default 1%
assert.equal(F.taxOf(10000000, { vat: false, ewt: 2 }), 200000);
assert.equal(F.taxOf(11200000, { ewt: 0 }), 0);
assert.deepEqual(['2026-01-31', '2026-03-31', '2026-04-01', '2026-12-31'].map(d => [F.quarterOf(d), F.certDue(F.quarterOf(d))]),
  [['2026-Q1', '2026-04-20'], ['2026-Q1', '2026-04-20'], ['2026-Q2', '2026-07-20'], ['2026-Q4', '2027-01-20']]);
const owed = { open: true, total: 100, paid: 0, due: '2026-12-21' };
assert.ok(F.isOverdue(owed)); assert.ok(!F.isOverdue({ ...owed, due: T })); assert.ok(!F.isOverdue({ ...owed, due: '' }));
assert.ok(!F.isUnpaid({ total: 100 })); assert.ok(!F.isUnpaid({ ...owed, reversed: true })); assert.ok(!F.isUnpaid({ ...owed, paid: 100 }));

// Saves a payment through the real saveSupPay with a fake Firestore batch. server = what another device has already saved.
async function pay(restock, amt, wht, { server, method = 'Cash' } = {}) {
  const r = { id: 'r', open: true, total: 11200000, paid: 0, ...restock }, writes = [], alerts = [];
  const bt = { set: (x, d) => writes.push([x.path, d]), update: (x, d) => writes.push([x.path, d]) }, field = { sp_r: 'r', sp_amt: String(amt), sp_wht: String(wht), sp_method: method, sp_ref: '', sp_date: T, sp_check: '2027-01-05' };
  const env = { ...base, $: x => ({ value: field[x.slice(1)] }), fs: { batch: () => bt, doc: path => ({ path, get: async () => ({ exists: !!server, data: () => server }) }) }, nid: path => ({ path, id: 'n' }), inc: n => n, me: {}, TS: 0, aud() {}, send: async () => true, closeM() {}, uiAlert: m => { alerts.push(m) }, r, t: { pays: [] } };
  await new Function(...Object.keys(env), src + ';SPAY={list:[r],s:{id:"v",name:"V"},trail:t};return saveSupPay()')(...Object.values(env));
  return { r, alerts, n: writes.length, pays: env.t.pays, payment: writes.find(w => w[0] === 'supplierPayments')?.[1], restock: writes.find(w => w[0] === 'restocks/r')?.[1] };
}
let p = await pay({}, 112000, 1000);
assert.deepEqual([p.payment.amount, p.payment.wht, p.payment.base, p.payment.cert], [11100000, 100000, 10000000, '']);
assert.deepEqual(p.restock, { paid: 11200000, open: false }); assert.equal(p.r.open, false); assert.equal(p.pays.length, 1);
p = await pay({}, 50000, 0); assert.equal(p.restock.open, true); assert.ok(!('cert' in p.payment)); assert.ok(!('checkDate' in p.payment));
p = await pay({}, 50000, 0, { method: 'Check' }); assert.equal(p.payment.checkDate, '2027-01-05');
p = await pay({}, 112000, 0, { server: { paid: 5000000 } }); assert.equal(p.n, 0); assert.equal(p.alerts.length, 1);
for (const [a, w] of [[0, 0], [112001, 0], [100, 101], [100, -1]]) assert.equal((await pay({}, a, w)).n, 0);
assert.equal((await pay({ reversed: true }, 100, 0)).n, 0);

// a payment whose check was cancelled no longer counts for the 2307
{
  const pays = [{ id: 'a', supplierId: 'v', restock: 'r', date: '2026-12-01', amount: 99, wht: 100, base: 10000, cert: '', method: 'Check', cancelled: true }, { id: 'b', supplierId: 'v', restock: 'r', date: '2026-12-02', amount: 99, wht: 300, base: 30000, cert: '', method: 'Cash' }], updated = [];
  const snap = l => ({ docs: l.map(x => ({ id: x.id, data: () => x })) });
  const env = { ...base, can: () => true, cur: 'x', soft() {}, dayLabel: d => d, uiConfirm: async m => (env.asked = m, true), uiAlert() {}, aud() {}, send: async () => true, P: {}, lastPageHtml: '', render() {}, D: [{ id: 'v', name: 'V' }], C: c => ({ where: () => ({ get: async () => snap(c === 'supplierPayments' ? pays : []) }) }), fs: { batch: () => ({ update: r => updated.push(r.path) }), doc: path => ({ path }) }, pays };
  const S = new Function(...Object.keys(env), src + ';return{loadOwed,owe:()=>OWE,setSup:x=>SUP=x,supplierView,giveCert,supBack}')(...Object.values(env));
  await S.loadOwed(); assert.deepEqual(S.owe().cert.map(p => p.id), ['b']);
  S.setSup({ id: 'v', rows: [], pays, loading: false }); const h = S.supplierView({ id: 'v', name: 'V' }); assert.match(h, /30000/); assert.ok(!h.includes('40000')); assert.match(h, /Cancelled/);
  await S.giveCert('2026-Q4'); assert.deepEqual(updated, ['supplierPayments/b']); assert.match(env.asked, /300/);
  pays[1].cert = ''; S.supBack(); assert.deepEqual(S.owe().cert.map(p => p.id), ['b']);
}
console.log('all supplier checks passed');
