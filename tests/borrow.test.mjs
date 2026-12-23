// Run from the repo root: node tests/borrow.test.mjs
import assert from 'assert';
import { readFileSync } from 'fs';
const units = readFileSync(new URL('../ebs/js/units.js', import.meta.url), 'utf8'), src = units + readFileSync(new URL('../ebs/js/post.js', import.meta.url), 'utf8') + ';' + readFileSync(new URL('../ebs/js/borrow.js', import.meta.url), 'utf8'), core = readFileSync(new URL('../ebs/js/core.js', import.meta.url), 'utf8');

// Runs a real save function with a fake Firestore batch and applies nothing: the checks look at what would be written.
async function run(call, { field = {}, D = [], R = [], stock = 10, cost = 100, more = {} } = {}) {
  const P = { p: { name: 'Hammer', stock, cost, price: 150, ...more }, z: { name: 'Zinc', stock: 0, cost: 5 } }, writes = [], alerts = [], bt = { set: (r, d) => writes.push([r.path, d]), update: (r, d) => writes.push([r.path, d]) };
  const env = { P, D, R, cur: '', $: s => ({ value: String(field[s.slice(1)] ?? '') }), stk: i => P[i].stock, C: () => ({}), fs: { batch: () => bt, doc: path => ({ path }) }, nid: path => ({ path }), transactionRef: path => ({ path, id: 'new' }), toC: v => Math.round(parseFloat(v || 0) * 100), peso: String, today: () => '2026-12-22', inc: n => n, me: { uid: 'u', name: 'U' }, TS: 0, aud: (bt, ...x) => writes.push(['aud', x]), send: async () => true, closeM() {}, uiAlert: m => { alerts.push(m) } };
  await new Function(...Object.keys(env), src + `;PARTNERS=[{id:'c',name:'Store'}];return ${call}`)(...Object.values(env));
  return { alerts, n: writes.length, get: p => writes.find(w => w[0] === p)?.[1] };
}
const rows = q => [{ pid: 'p', qty: q }], form = { bw_who: 'c', bw_date: '2026-12-22' };
let r = await run(`saveBorrow('in')`, { field: form, R: rows('4') });
assert.deepEqual(r.get('products/p'), { upAt: 0, stock: 4, owe: 4 }); assert.equal(r.get('movements').type, 'BORROW_IN'); assert.equal(r.get('borrows').open, true);
r = await run(`saveBorrow('out')`, { field: form, R: rows('4') }); assert.deepEqual(r.get('products/p'), { upAt: 0, stock: -4, lent: 4 }); assert.equal(r.get('movements').qty, -4);
for (const [dir, f, list] of [['out', form, rows('11')], ['in', form, rows('0')], ['in', form, rows('1.5')], ['in', form, []], ['in', {}, rows('1')], ['in', form, [...rows('1'), ...rows('2')]], ['in', form, [...rows('1'), { pid: '', search: 'nail' }]], ['in', { ...form, bw_due: '2026-12-01' }, rows('1')]]) { r = await run(`saveBorrow('${dir}')`, { field: f, R: list }); assert.equal(r.n, 0); assert.equal(r.alerts.length, 1) }

const doc = (dir, more) => [{ id: 'b', dir, partner: 'Store', partnerId: 'c', lines: [{ pid: 'p', name: 'Hammer', qty: 10, cost: 90 }], ret: {}, paid: {}, ...more }];
const settle = (dir, kind, q, price, opt = {}) => run(`(SETTLE={id:'b',pid:'p',kind:'${kind}'},saveSettle())`, { D: [...doc(dir, opt.doc), ...(opt.others || [])], stock: opt.stock ?? 10, more: opt.more, field: { st_qty: q, st_price: price, st_date: '2026-12-22', st_mode: 'Cash' } });
r = await settle('in', 'item', 6); assert.deepEqual(r.get('products/p'), { upAt: 0, owe: -6, stock: -6 }); assert.deepEqual(r.get('borrows/b'), { 'ret.p': 6, open: true }); assert.equal(r.get('sales'), undefined);
r = await settle('in', 'item', 4, 0, { doc: { ret: { p: 6 } } }); assert.equal(r.get('borrows/b').open, false);
r = await settle('in', 'pay', 5, 1.2); assert.deepEqual(r.get('products/p'), { upAt: 0, owe: -5, cost: 110 }); assert.equal(r.get('movements'), undefined); assert.equal(r.get('borrowReturns').amount, 600); assert.equal(r.get('priceHistory').new, 110);
r = await settle('in', 'pay', 5, 1.2, { stock: 0 }); assert.deepEqual(r.get('products/p'), { upAt: 0, owe: -5 }); // all sold already: cost is left alone
r = await settle('out', 'item', 10); assert.deepEqual(r.get('products/p'), { upAt: 0, lent: -10, stock: 10 }); assert.equal(r.get('borrows/b').open, false);
r = await settle('out', 'pay', 4, 1.5); assert.deepEqual(r.get('products/p'), { upAt: 0, lent: -4 }); assert.equal(r.get('movements'), undefined);
const s = r.get('sales'); assert.equal(s.total, 600); assert.equal(s.lines[0].cost, 90); assert.equal(s.borrow, 'b'); assert.equal(s.customerId, 'c'); assert.equal(s.open, false);
for (const a of [['in', 'item', 11], ['in', 'item', 0], ['in', 'item', 1.5], ['in', 'pay', 1, 0], ['in', 'item', 3, 0, { stock: 2 }], ['out', 'item', 1, 0, { doc: { paid: { p: 10 } } }]]) { r = await settle(...a); assert.equal(r.n, 0); assert.equal(r.alerts.length, 1) }
// the lender's price: optional, kept on the borrow and, for sales, on the product
const priced = (lp, more) => run(`saveBorrow('in')`, { field: form, R: [{ pid: 'p', qty: '4', lp }], more });
r = await priced('70.5'); assert.deepEqual(r.get('borrows').prices, { p: 7050 }); assert.equal(r.get('products/p').oweAt, 7050); assert.ok(!('price' in r.get('borrows').lines[0])); assert.equal('cost' in r.get('products/p'), false);
r = await priced(''); assert.equal(r.get('borrows').prices, undefined); assert.deepEqual(r.get('products/p'), { upAt: 0, stock: 4, owe: 4 });
r = await priced('', { owe: 0, oweAt: 5000 }); assert.equal(r.get('products/p').oweAt, 0); // the price of an old, settled borrow is not this one's
r = await priced('', { owe: 2, oweAt: 5000 }); assert.ok(!('oweAt' in r.get('products/p')));
for (const bad of ['0', '-5']) { r = await priced(bad); assert.equal(r.n, 0); assert.equal(r.alerts.length, 1) }
r = await run(`saveBorrow('out')`, { field: form, R: [{ pid: 'p', qty: '4', lp: '70' }] }); assert.equal(r.get('borrows').prices, undefined); assert.ok(!('oweAt' in r.get('products/p')));
const setPrice = (v, d) => run(`(LP={id:'b',pid:'p'},saveLenderPrice())`, { D: doc('in', d), field: { lp_price: v } });
r = await setPrice('55', { prices: { p: 5000 } }); assert.deepEqual(r.get('borrows/b'), { 'prices.p': 5500 }); assert.deepEqual(r.get('products/p'), { upAt: 0, oweAt: 5500 }); assert.deepEqual(r.get('aud').slice(0, 5), ['LENDER_PRICE', 'borrows', 'b', { item: 'Hammer', price: 5000 }, { item: 'Hammer', price: 5500 }]);
r = await setPrice('0'); assert.equal(r.n, 0); r = await setPrice('55', { ret: { p: 10 } }); assert.equal(r.n, 0);
const other = (id, date, price) => ({ ...doc('in')[0], id, date, prices: price ? { p: price } : {} });
r = await settle('in', 'item', 10, 0, { more: { owe: 30, oweAt: 9000 }, others: [other('x', '2026-12-01', 4000), other('y', '2026-12-05', 4500), other('z', '2026-12-09')] }); assert.equal(r.get('products/p').oweAt, 4500);
r = await settle('in', 'pay', 10, 1, { more: { owe: 10, oweAt: 9000 } }); assert.equal(r.get('products/p').oweAt, 0);
r = await settle('in', 'item', 4, 0, { more: { owe: 10, oweAt: 9000 } }); assert.ok(!('oweAt' in r.get('products/p')));
// reversing a payment reopens the lend and leaves stock alone
const w = {}; new Function('fs', 'inc', 'TS', src + `;reopenLent({update:(r,d)=>w[r]=d},{borrow:'b',lines:[{pid:'p',qty:4}]})`.replace('w[r]', 'fs.w[r]'))({ doc: p => p, w }, n => n, 0);
assert.deepEqual(w, { 'borrows/b': { 'paid.p': -4, open: true }, 'products/p': { upAt: 0, lent: 4 } });
// low stock looks at what is ours; stock value also counts what we lent
const [ours, owned] = new Function('P', units + core.match(/const stk=[\s\S]*?const owned=.*/)[0] + '\nreturn [ours,owned]')({ p: { stock: 12, owe: 10, lent: 3 } }); assert.equal(ours('p'), 2); assert.equal(owned('p'), 5);
console.log('borrow checks passed');
