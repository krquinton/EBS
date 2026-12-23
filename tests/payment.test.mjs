// Run from the repo root: node tests/payment.test.mjs
import assert from 'assert/strict';
import { readFileSync } from 'fs';
const read = f => readFileSync(new URL('../ebs/js/' + f, import.meta.url), 'utf8');
const src = read('pay.js') + read('customer-trail.js') + 'const cutsOf=(list,amount)=>payCuts(list.map(r=>({id:r.id,date:r.date||"",left:saleBalance(r)})),amount);';
assert.ok(read('bank.js').includes("const cutsOf=(list,amount)=>payCuts(list.map(r=>({id:r.id,date:r.date||'',left:saleBalance(r)})),amount);"));

// Saves a payment through the real savePay with a fake Firestore batch. server = what another device has already saved. sales = one sale or several, all ticked.
async function pay(sales, amount, { trail = true, server, off = [], ...form } = {}) {
  const list = [sales].flat().map((x, i) => ({ id: i ? 's' + i : 's', mode: 'Charge', customer: 'C', dr: '10' + i, date: '2026-12-0' + (i + 1), total: 10000, paid: 0, ...x })), writes = [], alerts = []; let reads = 0, n = 0;
  const w = (r, d) => writes.push([r.path, d]), field = { py_amt: String(amount), py_method: 'Cash', py_ref: '', py_date: '2026-12-22', py_no: '', py_from: '', py_cdate: '', py_bank: 'rcbc', ...form };
  const env = { $: x => ({ value: field[x.slice(1)] }), ticked: (_, l) => l.filter(s => !off.includes(s.id)), fs: { batch: () => ({ set: w, update: w }), doc: path => ({ path, get: async () => { reads++; return { exists: !!server, data: () => server } } }) }, nid: path => ({ path, id: 'n' + ++n }), toC: v => Math.round(parseFloat(v || 0) * 100), peso: String, today: () => '2026-12-22', inc: n => n, me: {}, TS: 0, send: async () => true, closeM() {}, uiAlert: m => { alerts.push(m) }, list, t: trail ? { payments: [] } : null };
  await new Function(...Object.keys(env), src + ';PAY={list,trail:t};return savePay()')(...Object.values(env));
  const of = p => writes.filter(x => x[0] === p).map(x => x[1]);
  return { s: list[0], list, alerts, reads, n: writes.length, sale: of('sales/s')[0], sales: list.map(s => of('sales/' + s.id)[0]), pays: of('payments'), entry: of('bankEntries')[0], payments: env.t?.payments.length };
}
let r = await pay({}, 40); assert.deepEqual(r.sale, { paid: 4000, open: true }); assert.equal(r.s.paid, 4000); assert.equal(r.payments, 1); assert.equal(r.reads, 1); assert.equal(r.entry, undefined);
r = await pay({ paid: 4000 }, 60); assert.deepEqual(r.sale, { paid: 6000, open: false });
r = await pay({ adj: 3000 }, 70); assert.equal(r.sale.open, false);
r = await pay({}, 40, { trail: false }); assert.equal(r.reads, 0); assert.equal(r.n, 2);
for (const [sale, amount, opt] of [[{}, 0], [{}, -5], [{}, 'x'], [{}, 100.01], [{ rev: {} }, 10], [{ mode: 'Cash' }, 10], [{}, 100, { server: { paid: 5000 } }], [{}, 10, { off: ['s'] }]]) { r = await pay(sale, amount, opt); assert.equal(r.n, 0); assert.equal(r.alerts.length, 1) }

// several sales at once, the oldest first
const two = [{ total: 14750, date: '2026-12-11', dr: '10261' }, { total: 38500, date: '2026-12-02', dr: '10233' }], chk = { py_method: 'Check', py_no: '553021', py_from: 'BDO', py_cdate: '2027-01-15' };
r = await pay(two, 500); assert.deepEqual(r.sales, [{ paid: 11500, open: true }, { paid: 38500, open: false }]); assert.deepEqual(r.pays.map(p => [p.sale, p.amount]), [['s1', 38500], ['s', 11500]]); assert.equal(r.payments, 2);
r = await pay(two, 385); assert.equal(r.pays.length, 1); assert.equal(r.sales[0], undefined);

// a check: one entry for the checking accounts, not cleared yet
r = await pay(two, 500, chk); assert.equal(r.n, 5); const e = r.entry;
assert.deepEqual([e.bank, e.kind, e.amt, e.no, e.from, e.who, e.note, e.open, e.void, e.date, e.got], ['rcbc', 'customer', 50000, '553021', 'BDO', 'C', 'DR 10233, 10261', true, false, '2027-01-15', '2027-01-15']);
assert.deepEqual(e.pays.map(p => [p.doc, p.amount]), [['s1', 38500], ['s', 11500]]); assert.equal(new Set(e.pays.map(p => p.id)).size, 2);
assert.ok(r.pays.every(p => p.check && p.ref === '553021' && p.date === '2026-12-22' && p.method === 'Check'));
assert.equal((await pay({}, 40, { ...chk, py_bank: '' })).entry.bank, '');
for (const x of [{ py_no: '' }, { py_cdate: '' }]) { r = await pay({}, 40, { ...chk, ...x }); assert.equal(r.n, 0); assert.equal(r.alerts.length, 1) }
// the customer page also reads payments of a sale whose only check bounced
{
  const asked = [], docs = l => ({ docs: l.map(d => ({ id: d.id, data: () => d })), forEach(f) { this.docs.forEach(f) } });
  const env = { D: [{ id: 'c' }], TRAIL: null, $: () => null, C: c => ({ get: async () => docs([]), where: (f, op, ids) => ({ get: async () => { asked.push(...ids); return docs([{ id: 'p', cancelled: true }]) } }) }), sales: docs([{ id: 'a', mode: 'Charge', paid: 0 }, { id: 'b', mode: 'Cash', paid: 0 }]) };
  delete env.TRAIL; const t = await new Function(...Object.keys(env), src + ';trailSales=async()=>sales;trailTo=()=>{};return customerDetails("c").then(()=>TRAIL)')(...Object.values(env));
  assert.equal(t.error, ''); assert.deepEqual(asked, ['a']); assert.equal(t.payments.length, 1);
}
console.log('payment checks passed');
