// Run from the repo root: node tests/pay.test.mjs
import assert from 'assert/strict';
import { readFileSync } from 'fs';
const src = readFileSync(new URL('../ebs/js/pay.js', import.meta.url), 'utf8');
const audits = [], env = { fs: { doc: p => p }, me: { uid: 'u', name: 'U' }, TS: 'TS', aud: (...a) => audits.push(a) };
const { weekOf, weekName, addDay, okHours, payBasic, payHourly, payLine, badLine, payCuts, cashNow, buildHours, setFinal } = new Function(...Object.keys(env), src + ';return{weekOf,weekName,addDay,okHours,payBasic,payHourly,payLine,badLine,payCuts,cashNow,buildHours,setFinal}')(...Object.values(env));

// weeks
assert.equal(weekOf('2026-12-14'), '2026-12-19'); assert.equal(weekOf('2026-12-19'), '2026-12-19'); assert.equal(weekOf('2026-12-20'), '2026-12-19'); assert.equal(weekOf('2026-12-21'), '2026-12-26');
assert.equal(weekOf('2027-01-01'), '2027-01-02'); assert.equal(weekName('2026-12-19'), 'Dec 14 to Dec 19, 2026'); assert.equal(addDay('2026-12-31', 1), '2027-01-01');
for (const h of [0, .5, 7.5, 16]) assert.ok(okHours(h)); for (const h of [-1, 16.5, .3, NaN, null, '8']) assert.ok(!okHours(h), String(h));

// pay: rounded once from the daily rate
assert.equal(payBasic(65000, 48), 390000); assert.equal(payBasic(58333, 4.5), 32812); assert.equal(payHourly(58333), 7292);
const e = { id: 'e', name: 'A', type: 'Regular', rate: 60000, dSss: 17000, dPh: 9000, dPi: 5000 }, full = { hrs: { e: { 0: 8, 1: 8, 2: 8, 3: 8, 4: 8, 5: 8 } } };
let l = payLine(e, full, []); assert.equal(l.gross, 360000); assert.equal(l.net, 329000); assert.equal(l.ca, 0); assert.ok(!badLine(l));
l = payLine(e, full, [{ left: 50000 }], [{ note: 'Bonus', amount: 10000 }]); assert.equal(l.ca, 50000); assert.equal(l.net, 370000 - 31000 - 50000);
l = payLine(e, full, [{ left: 900000 }]); assert.equal(l.ca, 329000); assert.equal(l.net, 0); // never more than the pay
l = payLine(e, full, [{ left: 50000 }], [], 50001); assert.ok(badLine(l)); assert.ok(badLine(payLine(e, full, [{ left: 900000 }], [], 400000))); assert.ok(badLine(payLine(e, full, [{ left: 1 }], [], NaN)));
l = payLine(e, {}, [{ left: 50000 }]); assert.equal(l.gross, 0); assert.equal(l.gov, 0); assert.equal(l.ca, 0); assert.equal(l.net, 0);
assert.ok(badLine(payLine(e, { hrs: { e: { 0: 1 } } }, []))); // contributions are more than one hour of pay
assert.ok(payLine({ ...e, saves: true }, full, []).saved); assert.ok(!payLine({ ...e, saves: true }, full, [], [], null, false).saved);
assert.deepEqual(payCuts([{ id: 'b', date: '2026-12-02', left: 300 }, { id: 'a', date: '2026-12-01', left: 500 }], 600), [['a', 500], ['b', 100]]); assert.deepEqual(payCuts([{ id: 'a', date: 'x', left: 5 }], 0), []);

// cash on hand
const day = '2026-12-19', s = (date, t, more = {}) => ({ date, mode: 'Cash', total: t, ...more }), x = (date, fromSales) => ({ date, fromSales });
const c = { day, last: { date: '2026-12-17', count: 3000 }, sales: [s('2026-12-17', 9), s('2026-12-18', 500), s(day, 1000), s(day, 7, { mode: 'Check' }), s(day, 7, { rev: {} }), s('2026-12-20', 7)], payments: [{ date: day, method: 'Cash', amount: 200 }, { date: day, method: 'GCash', amount: 9 }, { date: day, method: 'Cash', amount: 9, cancelled: true }], returns: [{ date: day, mode: 'Cash', amount: 50 }, { date: day, mode: 'Charge', amount: 9 }, { date: day, mode: 'Cash', amount: 9, cancelled: true }], expenses: [x('2026-12-17', 9), x('2026-12-18', 100), x(day, 300), x(day, -300)] };
assert.deepEqual(cashNow(c), { open: 3000, sales: 1500, paid: 200, ref: 50, out: 100, now: 4550 });
assert.equal(cashNow({ ...c, last: undefined }).now, 1000 + 200 - 50); // before the first closing only today counts

// saving hours
const team = [e, { id: 'r', name: 'B', type: 'Reliever' }], save = (sheet, vals, days) => { let w; buildHours({ set: (...a) => w = a }, day, sheet, team, vals, days, 'id1'); return w };
let w = save(null, { e: { 0: 8 }, r: { 0: 0 } }, [0]); assert.equal(w[0], 'timesheets/' + day); assert.deepEqual(w[1].hrs, { e: { 0: 8 }, r: { 0: 0 } }); assert.deepEqual(w[1].saved, { 0: true }); assert.deepEqual(w[2], { merge: true }); assert.equal(audits.length, 0);
const sheet = { hrs: { e: { 0: 8 }, r: { 0: 0 } }, saved: { 0: true } };
w = save(sheet, { e: { 0: 7 }, r: { 0: 0 } }, [0]); assert.deepEqual(w[1].hrs, { e: { 0: 7 } }); assert.deepEqual(audits.pop().slice(1, 6), ['HOURS_EDIT', 'timesheets', day, { 'A, Mon': 8 }, { 'A, Mon': 7 }]);
w = save(sheet, { e: { 0: 8 }, r: { 0: 0 } }, [0]); assert.ok(!('hrs' in w[1])); assert.equal(audits.length, 0); // nothing changed: an empty hrs would erase the week
// finalizing and opening again
for (const on of [true, false]) { let u; setFinal({ update: (...a) => u = a }, day, on); assert.equal(u[0], 'timesheets/' + day); assert.equal(u[1].final, on); assert.equal(u[1].by, 'u'); assert.equal(audits.pop()[1], on ? 'HOURS_FINAL' : 'HOURS_REOPEN') }
console.log('pay: all checks passed');
