// Run from the repo root: node tests/payment.test.mjs
import assert from 'assert';
import { readFileSync } from 'fs';
const src = readFileSync(new URL('../ebs/js/customer-trail.js', import.meta.url), 'utf8');

// Saves a payment through the real savePay with a fake Firestore batch. server = what another device has already saved.
async function pay(sale, amount, { trail = true, server } = {}) {
  const s = { id: 's', mode: 'Charge', customer: 'C', total: 10000, paid: 0, ...sale }, writes = [], alerts = []; let reads = 0;
  const bt = { set: (r, d) => writes.push([r.path, d]), update: (r, d) => writes.push([r.path, d]) }, field = { py_sale: 's', py_amt: String(amount), py_method: 'Cash', py_ref: '', py_date: '2026-12-22' };
  const env = { $: x => ({ value: field[x.slice(1)] }), fs: { batch: () => bt, doc: path => ({ path, get: async () => { reads++; return { exists: !!server, data: () => server } } }) }, nid: path => ({ path }), toC: v => Math.round(parseFloat(v || 0) * 100), peso: String, today: () => '2026-12-22', inc: n => n, me: {}, TS: 0, send: async () => true, closeM() {}, uiAlert: m => { alerts.push(m) }, s, t: trail ? { payments: [] } : null };
  await new Function(...Object.keys(env), src + ';PAY={list:[s],trail:t};return savePay()')(...Object.values(env));
  return { s, alerts, reads, n: writes.length, sale: writes.find(w => w[0] === 'sales/s')?.[1], payments: env.t?.payments.length };
}
let r = await pay({}, 40); assert.deepEqual(r.sale, { paid: 4000, open: true }); assert.equal(r.s.paid, 4000); assert.equal(r.payments, 1); assert.equal(r.reads, 1);
r = await pay({ paid: 4000 }, 60); assert.deepEqual(r.sale, { paid: 6000, open: false });
r = await pay({ adj: 3000 }, 70); assert.equal(r.sale.open, false);
r = await pay({}, 40, { trail: false }); assert.equal(r.reads, 0); assert.equal(r.n, 2);
for (const [sale, amount, opt] of [[{}, 0], [{}, -5], [{}, 'x'], [{}, 100.01], [{ rev: {} }, 10], [{ mode: 'Cash' }, 10], [{}, 100, { server: { paid: 5000 } }]]) { r = await pay(sale, amount, opt); assert.equal(r.n, 0); assert.equal(r.alerts.length, 1) }
console.log('payment checks passed');
