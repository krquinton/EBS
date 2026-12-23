// Run from the repo root: node tests/bills.test.mjs
import assert from 'assert/strict';
import { readFileSync } from 'fs';
const read = f => readFileSync(new URL('../ebs/js/' + f, import.meta.url), 'utf8');
let db, said; const merge = (a, b) => { for (const [k, v] of Object.entries(b)) v && typeof v === 'object' && !Array.isArray(v) ? merge(a[k] ??= {}, v) : a[k] = v; return a };
const form = {}, ref = path => ({ path, id: path.split('/').pop() });
const t = { get: async r => ({ exists: r.path in db, id: r.id, ref: r, data: () => db[r.path] }), set: (r, d, o) => { db[r.path] = o?.merge ? merge(db[r.path] || {}, structuredClone(d)) : d }, update: (r, d) => Object.assign(db[r.path], d) };
const env = { fs: { doc: ref, runTransaction: f => f(t), batch: () => t }, $: s => form[s], today: () => '2026-12-23', stamp: () => ({ by: 'u' }), aud() {}, toast() {}, closeM() {}, uiAlert: m => said = m, send: async () => true, navigator: { onLine: true }, addEventListener() {}, toC: v => Math.round(parseFloat(v || 0) * 100), peso: c => 'P' + c, niceDate: d => d, esc: s => String(s ?? '') };
const B = new Function(...Object.keys(env), read('pay.js') + read('expenses.js') + read('bills.js') + ';cashNowOr=()=>({now:1e9});return{nextMonth,dueDate,monthName,billsCard,payNow,saveBill,cancelExpNow,load:x=>BILLS=x}')(...Object.values(env));
const ev = { preventDefault() {} }, bill = () => db['meta/bills'].list.a;

// months
assert.equal(B.nextMonth('2026-12'), '2027-01'); assert.equal(B.nextMonth('2027-01'), '2027-02'); assert.equal(B.monthName('2026-12'), 'December 2026');
assert.deepEqual(['2026-12', '2027-02', '2028-02', '2027-04'].map(next => B.dueDate({ next, day: 31 })), ['2026-12-31', '2027-02-28', '2028-02-29', '2027-04-30']); assert.equal(B.dueDate({ next: '2027-02', day: 5 }), '2027-02-05');

// paying
db = { 'meta/bills': { list: { a: { name: 'PLDT', cat: 'Internet', day: 31, next: '2026-12', amount: 169900 } } } };
const pay = async (month, exp, amount = '1699', cash = '1000') => { said = ''; form['#dA'] = { value: amount }; form['#fS'] = { value: cash }; await B.payNow(ev, 'a', month, exp) };
await pay('2026-12', 'x1'); assert.equal(said, ''); assert.deepEqual(db['expenses/x1'], { date: '2026-12-23', cat: 'Internet', note: 'PLDT, December 2026', amount: 169900, fromSales: 100000, src: 'bill', bill: 'a', month: '2026-12', undone: false, by: 'u' });
assert.equal(bill().next, '2027-01'); assert.equal(bill().last, 169900); assert.equal(bill().amount, 169900);
await pay('2026-12', 'x2'); assert.match(said, /another device/); assert.ok(!('expenses/x2' in db)); // a second device with the old form
await pay('2027-01', 'x3', '1700', '0'); assert.equal(bill().next, '2027-02'); assert.equal(db['expenses/x3'].fromSales, 0);

// cancelling
const cancel = async id => { said = ''; form['#xW'] = { value: 'mistake' }; await B.cancelExpNow(ev, id); assert.equal(said, ''); assert.equal(db[`expenses/${id}_x`].amount, -db['expenses/' + id].amount) };
await cancel('x1'); assert.equal(bill().next, '2027-02'); // January is already paid, so the bill does not move
await cancel('x3'); assert.equal(bill().next, '2027-01');
db['expenses/g'] = { cat: 'Gas', amount: 5, fromSales: 5, undone: false }; await cancel('g'); assert.equal(bill().next, '2027-01');

// editing the name keeps the month and the 31st
B.load(db['meta/bills'].list); Object.assign(form, { '#bN': { value: 'PLDT Internet' }, '#bC': { value: 'Internet' }, '#bA': { value: '' }, '#bD': { value: '2027-02-28', defaultValue: '2027-02-28' } });
await B.saveBill(ev, 'a', false); assert.deepEqual([bill().name, bill().day, bill().next, bill().amount], ['PLDT Internet', 31, '2027-01', 0]);
form['#bD'].value = '2027-03-05'; await B.saveBill(ev, 'a', false); assert.deepEqual([bill().day, bill().next], [5, '2027-03']);

// card
B.load({ a: { name: 'Late', cat: 'x', day: 22, next: '2026-12', amount: 0, last: 5 }, b: { name: 'Now', cat: 'x', day: 23, next: '2026-12', amount: 7 }, c: { name: 'Half' } });
const html = B.billsCard(); assert.match(html, /Late.*Overdue.*Varies.*P5.*Now.*Due today.*P7/s); assert.ok(!html.includes('Half'));
console.log('bills: all checks passed');
