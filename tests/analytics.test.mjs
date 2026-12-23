// Run from the repo root: node tests/analytics.test.mjs
import assert from 'assert';
import { readFileSync } from 'fs';
const src = f => readFileSync(new URL('../ebs/js/' + f, import.meta.url), 'utf8');
const trail = src('customer-trail.js'), helpers = trail.slice(trail.indexOf('const saleBalance='), trail.indexOf('const niceDate=')), core = src('core.js'), prices = core.slice(core.indexOf('const basePrice='), core.indexOf('const PRICE_CHIP_DAYS'));

// A fake Firestore that filters like the real one and counts the records read.
let reads = 0, fail = false; const db = { sales: {}, payments: {}, returns: {}, auditLogs: {}, restocks: {}, checks: {} };
const val = v => v?.toMillis ? v.toMillis() : v instanceof Date ? v.getTime() : v;
const C = n => ({ where: (f, op, x) => ({ get: async () => {
  if (fail && n === 'returns') throw Error('offline');
  const hit = Object.entries(db[n]).filter(([id, d]) => { const v = f === '__id' ? id : val(d[f]); return op === 'in' ? x.includes(v) : op === '==' ? v === x : v >= val(x) }); reads += hit.length;
  return hit.map(([id, d]) => ({ id, data: () => ({ ...d }) })) } }) });
const env = { C, firebase: { firestore: { FieldPath: { documentId: () => '__id' } } }, localStorage: {} };
const { anlSync, anlCalc, anlTotals, anlEmpty, anlTop, anlMinOf, anlLow, anlFloor, anlPct, anlMarkup } = new Function(...Object.keys(env), src('units.js') + helpers + prices + src('analytics-data.js') + ';return {anlSync,anlCalc,anlTotals,anlEmpty,anlTop,anlMinOf,anlLow,anlFloor,anlPct,anlMarkup}')(...Object.values(env));

const at = s => { const ms = Date.parse(s + '+08:00'); return { toMillis: () => ms } }, now = Date.parse('2026-12-22T14:40:00+08:00');
const line = (pid, qty, price, cost) => ({ pid, name: pid, qty, price, cost });
const sale = (date, mode, lines, x = {}) => ({ date, mode, lines, customer: 'Walk-in', total: lines.reduce((n, l) => n + l.qty * l.price, 0), paid: 0, open: mode === 'Charge', by: 'ana', byName: 'Ana', at: at(date + 'T10:00:00'), ...x });
Object.assign(db.sales, {
  first: sale('2026-10-30', 'Cash', [line('nail', 1, 100, 60)]),
  tue: sale('2026-12-15', 'Cash', [line('nail', 10, 100, 60)]), tue2: sale('2026-12-08', 'Cash', [line('nail', 20, 100, 60)]),
  now1: sale('2026-12-22', 'Cash', [line('nail', 5, 100, 60)], { at: at('2026-12-22T08:12:00') }), now2: sale('2026-12-22', 'Check', [line('sheet', 2, 380, 415)], { at: at('2026-12-22T11:00:00') }),
  old: sale('2026-09-01', 'Charge', [line('nail', 50, 100, 60)], { customer: 'JM', customerId: 'jm', paid: 1000 }), fresh: sale('2026-12-20', 'Charge', [line('nail', 3, 100, 60)], { customer: 'JM', customerId: 'jm' }),
  late: sale('2026-12-19', 'Cash', [line('nail', 1, 100, 60)], { at: at('2026-12-21T08:05:00') }),
  gone: sale('2026-12-18', 'Cash', [line('nail', 7, 100, 60)], { rev: { by: 'carla' } }), lost: sale('2026-12-21', 'Lost', [line('nail', 2, 0, 60)]),
});
db.payments.p = { sale: 'old', customer: 'JM', amount: 1000, method: 'Cash', date: '2026-12-22', by: 'ana', byName: 'Ana', at: at('2026-12-22T12:00:00') };
db.returns.r = { sale: 'tue', amount: 200, cogs: 120, date: '2026-12-22', lines: [line('nail', 2, 100, 60)], by: 'ana', byName: 'Ana', at: at('2026-12-22T12:30:00') };
db.auditLogs.v = { action: 'SALE_VOID', entity: 'sales', eid: 'gone', before: { total: 700 }, reason: 'wrong entry', by: 'carla', byName: 'Carla', at: at('2026-12-19T17:30:00') };
db.auditLogs.c = { action: 'STOCK_COUNT', entity: 'products', eid: 'bit', before: { stock: 22 }, after: { stock: 8 }, reason: 'recount', by: 'carla', byName: 'Carla', at: at('2026-12-21T17:42:00') };
db.auditLogs.up = { ...db.auditLogs.c, eid: 'nail', before: { stock: 1 }, after: { stock: 4 } };
const P = { nail: { name: 'nail', stock: 4, cost: 60 }, sheet: { name: 'sheet', stock: 500, cost: 415 }, bit: { name: 'bit', stock: 8, cost: 350 }, slow: { name: 'slow', stock: 3, cost: 1000 }, off: { name: 'off', stock: 9, cost: 1, active: false } };

const A = await anlSync(anlEmpty('boss'), now); let r = anlCalc(A, P, now);
assert.equal(Object.keys(A.sales).length, 10); assert.equal(A.sales.old.open, true); // open credit older than 60 days is included
// today: 500 cash + 760 check - 200 returned; cost 300 + 830 - 120
assert.deepEqual([r.today.sold, r.today.cost, r.today.earned, r.today.n], [1060, 1010, 50, 2]);
assert.equal(r.today.usual, 1500); assert.deepEqual(r.today.hours, [[8, 1], [9, 0], [10, 0], [11, 1], [12, 0], [13, 0], [14, 0]]);
assert.equal(anlTotals(A, '2026-12-18', '2026-12-18').sold, 0); // cancelled sale is not counted
assert.deepEqual([r.owes.length, r.owes[0].owed, r.owes[0].oldest, r.owes[0].lastPay], [1, 4300, 112, '2026-12-22']); assert.deepEqual(r.aged, [300, 0, 0, 4000]);
// nail: 10+20+5+3+1 sold - 2 returned = 37 in 30 days, 4 left
assert.deepEqual(r.soon.map(p => [p.id, p.days, p.order]), [['nail', 3, Math.ceil(37 / 30 * 14 - 4)]]); assert.equal(r.lost, 120);
assert.equal(anlCalc(A, { ...P, nail: { ...P.nail, special: true } }, now).soon.length, 0); // a special order is not reordered
assert.deepEqual(r.slow.map(p => p.name), ['slow', 'bit']);
const { old, ...newer } = A.sales, young = anlCalc({ ...A, sales: newer }, P, now); assert.equal(young.span, 54); assert.equal(young.slow.length, 0); // too early to say an item is not selling
const rule = (x, k) => x.issues.filter(i => i.rule === k), kinds = x => x.issues.map(i => i.rule).sort().join();
assert.equal(kinds(r), 'cancel,count,debt,late,low,under');
assert.equal(rule(r, 'cancel')[0].amount, 700); assert.equal(rule(r, 'count')[0].amount, 14 * 350); assert.equal(rule(r, 'count')[0].items.length, 1); assert.equal(rule(r, 'under')[0].amount, 70); assert.equal(rule(r, 'late')[0].items.length, 1);
assert.ok(rule(r, 'cancel')[0].id.startsWith('staff_')); assert.ok(rule(r, 'count')[0].id.startsWith('staff_'));
assert.deepEqual(r.staff.find(s => s.name === 'Carla'), { id: 'carla', name: 'Carla', n: 0, sold: 0, cancelled: 1, edited: 0, counts: 2, late: 0 });
assert.equal(anlTop(A, '2026-12-22', '2026-12-22').length, 1); // sheets lost money, so they are not a top earner

// second open: a paid-off debt, a cancelled sale and a check from another device arrive without reading everything again
Object.assign(db.sales.old, { paid: 5000, open: false }); db.payments.p2 = { ...db.payments.p, amount: 4000, at: at('2026-12-22T15:00:00') };
db.sales.now1.rev = { by: 'carla' }; db.auditLogs.v2 = { ...db.auditLogs.v, eid: 'now1', at: at('2026-12-22T15:01:00') };
db.checks[rule(r, 'low')[0].id] = { on: true, byName: 'Carla', at: at('2026-12-22T15:02:00') };
reads = 0; const later = now + 3600e3; await anlSync(A, later); r = anlCalc(A, P, later);
assert.ok(reads <= 7, 'read ' + reads); assert.equal(r.owedAll, 300); assert.equal(r.today.Cash, 0); assert.equal(rule(r, 'debt').length, 0);
assert.equal(rule(r, 'low')[0].check.byName, 'Carla'); assert.equal(rule(r, 'cancel')[0].items.length, 2); assert.equal(A.sales.old, undefined); // paid and older than 60 days
// a failed sync changes nothing
db.sales.x = sale('2026-12-22', 'Cash', [line('nail', 1, 100, 60)], { at: at('2026-12-22T15:30:00') }); const before = JSON.stringify(A); fail = true;
await assert.rejects(anlSync(A, later)); assert.equal(JSON.stringify(A), before); fail = false; await anlSync(A, later); assert.ok(A.sales.x);
// deleting a sale takes its earlier payments and returns with it, though those keep their old time
db.returns.rx = { ...db.returns.r, sale: 'x', amount: 100, cogs: 60, at: at('2026-12-22T15:31:00') }; db.payments.px = { ...db.payments.p, sale: 'x', at: at('2026-12-22T15:31:00') }; await anlSync(A, later); assert.ok(A.returns.rx && A.payments.px);
const still = anlTotals(A, '2026-12-22', '2026-12-22').sold; db.sales.x.deleted = db.returns.rx.cancelled = db.payments.px.cancelled = true; db.auditLogs.dx = { ...db.auditLogs.v, action: 'SALE_DELETE', eid: 'x', at: at('2026-12-22T16:00:00') };
db.returns.rx.at = db.payments.px.at = at('2026-12-22T09:00:00'); await anlSync(A, later); assert.ok(!A.returns.rx && !A.payments.px); assert.equal(anlTotals(A, '2026-12-22', '2026-12-22').sold, still); // the sale and its return were both 100
// a check that bounced: its payment gets a new time, so it leaves the saved copy and its sale is read again
Object.assign(db.sales.fresh, { paid: 300, open: false }); db.payments.bc = { ...db.payments.p, sale: 'fresh', amount: 300, at: at('2026-12-22T16:10:00') }; await anlSync(A, later); assert.ok(A.payments.bc); assert.equal(A.sales.fresh.open, false);
Object.assign(db.sales.fresh, { paid: 0, open: true }); Object.assign(db.payments.bc, { cancelled: true, at: at('2026-12-22T16:20:00') }); await anlSync(A, later); assert.ok(!A.payments.bc); assert.equal(A.sales.fresh.open, true);
// markup
const M = { sales: {
  a: sale('2026-12-20', 'Cash', [line('nail', 1, 150, 100), line('cement', 10, 104, 100)]), b: sale('2026-12-21', 'Charge', [line('nail', 3, 110, 100), line('pipe', 1, 105, 100)]),
  c: sale('2026-12-21', 'Cash', [line('pipe', 1, 500, 0), line('glue', 1, 90, 0)]), d: sale('2026-12-21', 'Lost', [line('nail', 9, 0, 100)]), e: sale('2026-12-21', 'Cash', [line('nail', 9, 1, 100)], { rev: { by: 'x' } }), f: sale('2026-11-01', 'Cash', [line('nail', 9, 1, 100)]) } };
const MP = { nail: { name: 'Nail' }, cement: { name: 'Cement', minUp: 3 }, pipe: { name: 'Pipe' }, glue: { name: 'Glue' } };
const m = anlMarkup(M, MP, '2026-12-16', '2026-12-22'), row = id => m.rows.find(x => x.id === id);
assert.deepEqual(m.rows.map(x => [x.id, x.low, x.own]), [['pipe', true, false], ['cement', false, true], ['nail', false, false]]);
assert.deepEqual([row('nail').cost, row('nail').price, row('nail').pct], [100, 120, 20]); // 150 + 3 x 110 over 4, not the average of 50% and 10%
assert.equal(m.pct, (480 + 1040 + 105 - 1500) / 1500 * 100); assert.deepEqual(m.noCost, ['Glue', 'Pipe']);
assert.equal(anlMarkup({ sales: {} }, MP, '2026-12-16', '2026-12-22').pct, null);
assert.deepEqual([anlMinOf({}, {}), anlMinOf({ minUp: 0 }, {}), anlMinOf({ minUp: 5 }, { minUp: 0 }), anlMinOf({ minUp: 5 }, undefined)], [10, 0, 0, 5]);
assert.deepEqual([anlLow(110, 100, 10), anlLow(109, 100, 10), anlFloor(333, 10), anlLow(anlFloor(333, 10), 333, 10), anlFloor(100, 10)], [false, true, 367, false, 110]);
assert.deepEqual([anlPct(' 10% '), anlPct('7.5'), anlPct('0'), anlPct(' '), anlPct('abc'), anlPct('-5'), anlPct('1001'), anlPct('%')], [10, 7.5, 0, null, NaN, NaN, NaN, NaN]);
// current prices: latest supplier price counts, not the average cost; no price, no cost and inactive items are skipped
const TP = { up: { name: 'up', price: 11500, cost: 10000, base: 11000 }, fine: { name: 'fine', price: 11000, cost: 10000 }, own: { name: 'own', price: 10400, cost: 10000, minUp: 3 }, free: { name: 'free', price: 0, cost: 100 }, nocost: { name: 'nocost', price: 100, cost: 0 }, gone: { name: 'gone', price: 1, cost: 100, active: false }, once: { name: 'once', price: 1, cost: 100, base: 100, stock: 0, special: true } }; // once: a finished special order
const E = anlEmpty('boss'), t1 = anlCalc(E, TP, now);
assert.deepEqual(t1.thin, [{ id: 'up', name: 'up', price: 11500, base: 11000, min: 10, floor: 12100 }]);
assert.ok(rule(t1, 'thin')[0].id.startsWith('money_'));
assert.notEqual(rule(anlCalc(E, { ...TP, up: { ...TP.up, base: 11200 } }, now), 'thin')[0].id, rule(t1, 'thin')[0].id); // a new supplier price brings a checked warning back
assert.notEqual(rule(anlCalc(E, { ...TP, up: { ...TP.up, price: 11400 } }, now), 'thin')[0].id, rule(t1, 'thin')[0].id); // so does a new price
assert.deepEqual(anlCalc(E, { ...TP, worse: { name: 'worse', price: 10100, cost: 10000 } }, now).thin.map(p => p.id), ['worse', 'up']);
assert.equal(rule(anlCalc({ ...E, minUp: 0 }, TP, now), 'thin').length, 0);
console.log('analytics checks passed');
