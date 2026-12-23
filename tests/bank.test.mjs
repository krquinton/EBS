// Run from the repo root: node tests/bank.test.mjs
import assert from 'assert/strict';
import { readFileSync } from 'fs';
const read = f => readFileSync(new URL('../ebs/js/' + f, import.meta.url), 'utf8');
const { checkId, bankSums, bankBefore, bankRun, nextCheck, useNumber, freeNumber, splitTax, total } = new Function(read('pay.js') + read('bank-data.js') + ';return{checkId,bankSums,bankBefore,bankRun,nextCheck,useNumber,freeNumber,splitTax,total}')();

// balances
const acct = { start: 1000, from: '2026-11', last: '0001237', miss: {}, net: { '2026-10': 999, '2026-11': 999, '2026-12': -300, '2027-01': -200 } };
const chk = (date, amt) => ({ kind: 'check', date, amt, open: true });
const s = bankSums(acct, [chk('2026-12-19', -100), chk('2026-12-30', -50), chk('2027-01-15', -200), { kind: 'customer', date: '2026-12-22', amt: 70, open: true }], '2026-12-23');
assert.deepEqual([s.after, s.now, s.bank], [500, 750, 850]); // the two later checks are not deducted yet
assert.deepEqual([s.due.length, s.later.length, s.wait.length], [1, 2, 1]);
assert.deepEqual([bankSums({ start: null, net: {} }, [], '2026-12-23').now, bankBefore(acct, '2027-01'), bankBefore(acct, '2026-12'), bankBefore(acct, '2026-11')], [null, 700, 1000, null]);
assert.equal(bankSums({ start: 0, from: '2026-11', net: {} }, [], '2026-12-23').now, 0); // zero is a balance
assert.equal(bankSums(undefined, [], '2026-12-23').now, null); // nothing saved yet

// check numbers
assert.equal(checkId('rcbc', '0001236'), checkId('rcbc', '1236')); assert.equal(checkId('rcbc', '0001236'), 'rcbc_1236');
assert.equal(nextCheck(acct), '0001238'); assert.equal(nextCheck({}), ''); assert.equal(nextCheck(undefined), '');
assert.deepEqual(useNumber(acct, '0001240'), { last: '0001240', miss: { 1238: true, 1239: true } });
assert.deepEqual(useNumber({ last: '0001240', miss: { 1238: true, 1239: true } }, '0001238'), { last: '0001240', miss: { 1239: true } });
assert.deepEqual(useNumber(acct, '0001288').miss, {}); // 51 ahead: a new checkbook
assert.equal(Object.keys(useNumber(acct, '0001287').miss).length, 49);
assert.deepEqual(useNumber(acct, '0000500'), { last: '0000500', miss: {} }); // more than 50 below: a new checkbook too
assert.deepEqual(useNumber({}, '0001'), { last: '0001', miss: {} });
assert.deepEqual(freeNumber({ last: '0001237', miss: {} }, '0001237'), { last: '0001236', miss: {} });
assert.deepEqual(freeNumber({ last: '0001240', miss: {} }, '0001238'), { last: '0001240', miss: { 1238: true } });

assert.deepEqual(freeNumber(useNumber(acct, '0001240'), '0001240'), { last: '0001237', miss: {} }); // a wrong number that skipped two

// running balance and tax
const run = bankRun([{ date: '2026-12-02', amt: -5 }, { date: '2026-12-01', amt: 10 }, { date: '2026-12-03', amt: -9, void: true }, { date: '2026-12-04', amt: 7, kind: 'customer', open: true }], 100);
assert.deepEqual(run.map(r => r.bal), [110, 105, null, null]);
assert.deepEqual(splitTax([['a', 4480000], ['b', 2240000]], 60000), [40000, 20000]);
assert.equal(total(splitTax([['a', 1], ['b', 1], ['c', 1]], 2), x => x), 2);

/* ---------- saving ---------- */
let db, said = '', ids = 0; const DEL = { del: 1 }, day = '2026-12-23', cp = structuredClone;
const put = (o, k, v) => { if (v?.del) delete o[k]; else if (v?.inc !== undefined) o[k] = (o[k] || 0) + v.inc; else o[k] = v };
const merge = (a, b) => { for (const [k, v] of Object.entries(b)) v && typeof v === 'object' && !Array.isArray(v) && !v.del && v.inc === undefined && Object.keys(v).length ? merge(a[k] ??= {}, v) : put(a, k, v); return a };
const ref = path => ({ path, id: path.split('/').pop() });
const runTransaction = async f => { // reads first, and nothing is saved when it fails
  const w = [], t = { get: async r => { assert.ok(!w.length, 'read after a write'); const d = cp(db[r.path]); return { exists: !!d, id: r.id, ref: r, data: () => d } }, set: (r, d, o) => w.push(() => { db[r.path] = merge(o?.merge ? db[r.path] || {} : {}, d) }), update: (r, d) => w.push(() => { assert.ok(db[r.path], 'update of a missing record'); for (const [k, v] of Object.entries(d)) put(db[r.path], k, v) }), delete: r => w.push(() => { delete db[r.path] }) };
  await f(t); w.forEach(x => x());
};
const env = { fs: { doc: ref, runTransaction }, firebase: { firestore: { FieldValue: { delete: () => DEL } } }, $: () => ({}), nid: c => ref(c + '/n' + ++ids), inc: n => ({ inc: n }), TS: 'TS', today: () => day, stamp: () => ({ by: 'u', at: 'TS' }), aud() {}, toast() {}, closeM() {}, uiAlert: m => said = m, navigator: { onLine: true }, addEventListener() {}, toC: v => Math.round(parseFloat(v || 0) * 100), peso: c => 'P' + c, dayLabel: d => d, esc: s => String(s ?? '') };
const B = new Function(...Object.keys(env), read('pay.js') + read('expenses.js') + read('customer-trail.js') + read('suppliers.js') + read('bank-data.js') + ';return{saveCheck,saveBankEntry,voidNumber,setCleared,depositCheck,cancelEntry,saveStart}')(...Object.values(env));
const bank = (b = 'rcbc') => db['meta/banks']?.list[b], net = (m = '2026-12', b) => bank(b)?.net?.[m] || 0, keys = c => Object.keys(db).filter(k => k.startsWith(c + '/'));
const ok = async p => { assert.equal(await p, true, said); said = '' }, no = async (p, why) => { const was = cp(db); assert.ok(!await p); assert.match(said, why); assert.deepEqual(db, was); said = '' }; // the message may be set before these run
const fresh = more => { db = { 'restocks/d1': { open: true, total: 4480000, paid: 0, ref: '10482', date: '2026-12-05' }, 'restocks/d2': { open: true, total: 2240000, paid: 0, ref: '10517', date: '2026-12-14' }, ...more } };
const sup = { id: 'v', name: 'V' }, supCheck = (more = {}) => ({ bank: 'rcbc', no: '0001238', date: day, kind: 'sup', supplier: sup, cuts: [['d1', 4480000], ['d2', 2240000]], wht: 60000, ...more });

// one check for two deliveries
fresh(); await ok(B.saveCheck(supCheck())); let e = db['bankEntries/rcbc_1238'];
assert.deepEqual([e.amt, e.who, e.note, e.open, e.void, e.pays.length], [-6660000, 'V', 'Invoice 10482, 10517, tax withheld P60000', true, false, 2]);
let ps = keys('supplierPayments').map(k => db[k]); assert.deepEqual(ps.map(p => [p.restock, p.amount, p.wht, p.method, p.ref, p.checkDate, p.check, p.cert]), [['d1', 4440000, 40000, 'Check', '0001238', day, 'rcbc_1238', ''], ['d2', 2220000, 20000, 'Check', '0001238', day, 'rcbc_1238', '']]);
assert.deepEqual([db['restocks/d1'].open, db['restocks/d1'].paid, db['restocks/d2'].open], [false, 4480000, false]); assert.deepEqual([net(), bank().last], [-6660000, '0001238']);
await no(B.saveCheck(supCheck({ no: '1238', kind: 'other', who: 'x', amount: 5 })), /already recorded/); // same number without zeros
await no(B.saveCheck(supCheck({ no: '1239' })), /another device/); // already paid
// void it, then the deliveries are owed again
await no(B.cancelEntry('rcbc_1238', 'void', ''), /reason/);
await ok(B.cancelEntry('rcbc_1238', 'void', 'spoiled')); assert.deepEqual([net(), db['bankEntries/rcbc_1238'].void, db['bankEntries/rcbc_1238'].open, bank().last], [0, true, false, '0001238']);
assert.ok(keys('supplierPayments').every(k => db[k].cancelled)); assert.deepEqual([db['restocks/d1'].paid, db['restocks/d1'].open, db['restocks/d2'].paid], [0, true, 0]);
await no(B.cancelEntry('rcbc_1238', 'void', 'x'), /already void/); await no(B.saveCheck(supCheck()), /already recorded/);
await ok(B.cancelEntry('rcbc_1238', 'delete', 'x')); assert.equal(net(), 0); await ok(B.saveCheck(supCheck())); assert.equal(net(), -6660000); assert.equal(db['restocks/d1'].paid, 4480000);
// a delivery reversed in the meantime does not become unpaid again
Object.assign(db['restocks/d1'], { reversed: true, open: false }); await ok(B.cancelEntry('rcbc_1238', 'delete', 'x')); assert.deepEqual([db['restocks/d1'].open, db['restocks/d2'].open, 'bankEntries/rcbc_1238' in db, bank().last], [false, true, false, '0001237']);
// partial, and what is refused
fresh(); await ok(B.saveCheck(supCheck({ cuts: [['d1', 4480000], ['d2', 1000000]], wht: 0 }))); assert.deepEqual([db['restocks/d2'].paid, db['restocks/d2'].open], [1000000, true]); assert.ok(!('cert' in db[keys('supplierPayments')[0]]));
fresh(); for (const [more, why] of [[{ wht: 6720000 }, /[Tt]ax/], [{ wht: NaN }, /[Tt]ax/], [{ cuts: [] }, /delivery/], [{ cuts: [['d1', 4480001]], wht: 0 }, /another device/], [{ no: '0' }, /check number/], [{ no: '12a' }, /check number/], [{ date: '' }, /date/], [{ kind: 'other', who: 'x', amount: 0 }, /amount/], [{ kind: 'other', who: ' ', amount: 5 }, /paid to/]]) await no(B.saveCheck(supCheck(more)), why);

// expense: dated today, never from the drawer
const gas = more => ({ bank: 'mbtc', no: '55', date: '2027-01-10', kind: 'exp', who: 'Shell', cat: 'Gas', note: 'Truck', amount: 90000, ...more });
fresh(); await ok(B.saveCheck(gas())); e = db['bankEntries/mbtc_55']; let x = db['expenses/' + e.exp]; assert.deepEqual([x.date, x.amount, x.fromSales, x.src, x.cat, x.note], [day, 90000, 0, 'check', 'Gas', 'Shell, Truck, Metrobank check 55']); assert.deepEqual([net('2027-01', 'mbtc'), keys('expenses').length], [-90000, 1]);
await no(B.setCleared('mbtc_55', true), /dated/); // post-dated
await ok(B.cancelEntry('mbtc_55', 'void', 'x')); assert.equal(net('2027-01', 'mbtc'), 0); assert.equal(db[`expenses/${e.exp}_x`].amount, -90000); assert.ok(db[`expenses/${e.exp}_x`].fromSales === 0 || Object.is(db[`expenses/${e.exp}_x`].fromSales, -0));
fresh({ ['cashDays/' + day]: {} }); await no(B.saveCheck(gas()), /closed/); await ok(B.saveCheck(supCheck()));
fresh(); await ok(B.saveCheck(gas({ kind: 'other' }))); assert.deepEqual([keys('expenses').length, keys('supplierPayments').length, net('2027-01', 'mbtc')], [0, 0, -90000]);

// other entries
fresh(); await ok(B.saveBankEntry({ id: 'c1', bank: 'rcbc', kind: 'charge', date: day, amount: 50000, note: 'Checkbook' })); assert.deepEqual([db['bankEntries/c1'].amt, db['expenses/c1'].cat, db['expenses/c1'].amount, db['expenses/c1'].fromSales, net()], [-50000, 'Bank charges', 50000, 0, -50000]);
await no(B.saveBankEntry({ id: 'c1', bank: 'rcbc', kind: 'charge', date: day, amount: 50000 }), /already saved/);
await ok(B.saveBankEntry({ id: 'i', bank: 'rcbc', kind: 'interest', date: day, amount: 12500, tax: 2500 })); assert.deepEqual([db['bankEntries/i'].amt, bank().int['2026'], bank().tax['2026'], net()], [10000, 12500, 2500, -40000]);
await ok(B.saveBankEntry({ id: 'd', bank: 'rcbc', kind: 'deposit', date: '2026-11-30', amount: 700 })); await ok(B.saveBankEntry({ id: 'w', bank: 'rcbc', kind: 'withdraw', date: day, amount: 300 })); assert.deepEqual([net('2026-11'), net()], [700, -40300]);
for (const [more, why] of [[{ amount: 0 }, /amount/], [{ kind: 'interest', tax: 6 }, /[Tt]ax/], [{ date: '2026-12-24' }, /future/]]) await no(B.saveBankEntry({ id: 'z', bank: 'rcbc', kind: 'deposit', date: day, amount: 5, ...more }), why);
await ok(B.cancelEntry('i', 'delete', 'x')); assert.deepEqual([bank().int['2026'], bank().tax['2026'], net(), 'bankEntries/i' in db], [0, 0, -50300, false]);
await ok(B.cancelEntry('c1', 'delete', 'x')); assert.equal(db['expenses/c1_x'].amount, -50000);

// skipped numbers
fresh(); await ok(B.saveCheck(gas({ kind: 'other', no: '0050' }))); await ok(B.saveCheck(gas({ kind: 'other', no: '0053' }))); assert.deepEqual(bank('mbtc').miss, { 51: true, 52: true });
await ok(B.voidNumber('mbtc', '0051')); assert.deepEqual(bank('mbtc').miss, { 52: true }); assert.deepEqual([db['bankEntries/mbtc_51'].void, db['bankEntries/mbtc_51'].amt], [true, 0]);
await ok(B.voidNumber('mbtc', '0052')); assert.deepEqual([bank('mbtc').miss, bank('mbtc').last], [{}, '0053']);

// clearing one of our checks changes no totals
await ok(B.saveCheck(gas({ kind: 'other', no: '0054', date: day }))); const n0 = net('2026-12', 'mbtc'); await ok(B.setCleared('mbtc_54', true)); assert.equal(db['bankEntries/mbtc_54'].open, false); await no(B.setCleared('mbtc_54', true), /another device/); await no(B.cancelEntry('mbtc_54', 'void', 'x'), /Undo/); await ok(B.setCleared('mbtc_54', false)); assert.equal(net('2026-12', 'mbtc'), n0);

// customer checks: in the balance only while cleared
const custDb = more => fresh({ 'sales/s1': { mode: 'Charge', total: 3850000, paid: 3850000, open: false }, 'sales/s2': { mode: 'Charge', total: 1475000, paid: 1150000, open: true }, 'payments/p1': { amount: 3850000 }, 'payments/p2': { amount: 1150000 }, 'bankEntries/k': { kind: 'customer', bank: 'rcbc', date: '2026-12-20', got: '2026-12-20', amt: 5000000, no: '7', who: 'S', open: true, void: false, pays: [{ id: 'p1', doc: 's1', amount: 3850000 }, { id: 'p2', doc: 's2', amount: 1150000 }] }, ...more });
custDb(); await ok(B.setCleared('k', true, '2026-12-22')); assert.deepEqual([net(), db['bankEntries/k'].date], [5000000, '2026-12-22']); await no(B.setCleared('k', true, day), /another device/); await no(B.cancelEntry('k', 'void', 'x'), /Undo/);
await ok(B.setCleared('k', false)); assert.deepEqual([net(), db['bankEntries/k'].date, db['bankEntries/k'].open], [0, '2026-12-20', true]);
await no(B.setCleared('k', true, '2026-12-24'), /future/); await no(B.setCleared('k', true, '2026-12-19'), /before/);
db['bankEntries/k'].date = db['bankEntries/k'].got = '2026-11-28'; await ok(B.setCleared('k', true, '2026-12-01')); await ok(B.setCleared('k', false)); assert.deepEqual([net('2026-11'), net()], [0, 0]); // cleared in another month
await ok(B.cancelEntry('k', 'void', 'DAIF')); assert.deepEqual([db['payments/p1'].cancelled, db['payments/p1'].at, db['sales/s1'].paid, db['sales/s1'].open, db['sales/s2'].paid, db['bankEntries/k'].why, net()], [true, 'TS', 0, true, 0, 'DAIF', 0]); await no(B.cancelEntry('k', 'void', 'x'), /already void/);
custDb(); await no(B.cancelEntry('k', 'delete', 'x'), /customer/); Object.assign(db['sales/s1'], { rev: { reason: 'x' } }); Object.assign(db['sales/s2'], { deleted: true, open: false }); await ok(B.cancelEntry('k', 'void', 'x')); assert.deepEqual([db['sales/s1'].open, db['sales/s2'].open], [false, false]);
custDb(); db['bankEntries/k'].bank = ''; await no(B.setCleared('k', true, day), /account/); await ok(B.depositCheck('k', 'mbtc')); assert.equal(db['bankEntries/k'].bank, 'mbtc'); await ok(B.setCleared('k', true, day)); assert.equal(net('2026-12', 'mbtc'), 5000000); await no(B.depositCheck('k', 'rcbc'), /cleared/);

// starting balance
await ok(B.saveStart('mbtc', 0, '2026-11')); assert.deepEqual([bank('mbtc').start, bank('mbtc').from, net('2026-12', 'mbtc')], [0, '2026-11', 5000000]); await ok(B.saveStart('mbtc', null, '')); assert.equal(bank('mbtc').start, null); await no(B.saveStart('mbtc', NaN, '2026-11'), /balance/);

// a check already taken off the starting balance: voiding it gives the money back, removing a typing mistake does not
for (const [how, start] of [['void', 1300], ['delete', 1000]]) { fresh(); await ok(B.saveStart('rcbc', 1000, '2026-11')); await ok(B.saveCheck(gas({ bank: 'rcbc', kind: 'other', no: '9', date: '2026-11-20', amount: 300 }))); await ok(B.cancelEntry('rcbc_9', how, 'x')); assert.equal(bankSums(bank(), [], day).now, start) }
// a bounced check for a sale that was returned in full leaves nothing to collect
custDb(); Object.assign(db['sales/s1'], { adj: 3850000 }); await ok(B.cancelEntry('k', 'void', 'x')); assert.deepEqual([db['sales/s1'].paid, db['sales/s1'].open, db['sales/s2'].open], [0, false, true]);

/* ---------- page ---------- */
let allow = () => true; const els = {}, el = k => els[k] ??= { focus() {}, classList: { add() {} } };
const penv = { ...env, pe: c => (c / 100).toFixed(2), document: { querySelectorAll: () => [{ value: 'd2' }] }, esc: v => String(v ?? '').replace(/</g, '&lt;').replace(/>/g, '&gt;'), $: el, can: (...k) => k.some(x => allow(x)), cur: 'bank', dayLabel: d => d };
const G = new Function(...Object.keys(penv), read('pay.js') + read('expenses.js') + read('bills.js') + read('customer-trail.js') + read('suppliers.js') + read('bank-data.js') + read('bank.js') + ';return{bankPage,checkForm,entryForm,md:()=>$("#md").innerHTML,show:(bk,v,s)=>{BK=bk;BANK_VIEW=v;BANK_SHOW=s},kinds:()=>CK.kinds.map(k=>k[0])}')(...Object.values(penv));
const E1 = { id: 'rcbc_1', bank: 'rcbc', kind: 'check', no: '01', who: '<b>x</b>', note: '', date: '2026-12-10', amt: -100, open: true, void: false, pays: [], exp: '' }, E2 = { id: 'k', bank: 'mbtc', kind: 'customer', no: '9', who: 'Cust', note: 'DR 1', date: '2026-12-11', got: '2026-12-11', amt: 70, open: true, void: false, pays: [] }, E3 = { ...E1, id: 'dep', kind: 'deposit', no: '', open: false, amt: 500, note: 'Sales' };
const bk = { month: '2026-12', acct: { rcbc: { start: 1000, from: '2026-11', last: '01', net: { '2026-12': 400 } } }, open: [E1, E2], rows: [E1, E2, E3] };
G.show(bk, 'all', 'all'); let h = G.bankPage(); assert.equal(h.match(/card acct/g).length, 2); assert.match(h, /<th>Bank<th>/); assert.ok(!h.includes('>Balance<')); assert.ok(h.includes('&lt;b&gt;x&lt;/b&gt;') && !h.includes('<b>x</b>'));
G.show(bk, 'rcbc', 'all'); h = G.bankPage(); assert.equal(h.match(/card acct/g).length, 1); assert.match(h, />Balance</); assert.ok(!h.includes('Cust')); assert.match(h, /P1400/); assert.match(h, /P900/); // today, and after the check
G.show(bk, 'mbtc', 'all'); h = G.bankPage(); assert.match(h, /depositForm\('k'\)/); // a check in the wrong account can be moved
 assert.ok(!h.includes('>Balance<')); assert.match(h, /Set starting balance/);
G.show(bk, 'all', 'open'); h = G.bankPage(); assert.match(h, /Cust/); assert.ok(!h.includes('Sales'));
G.show({ ...bk, open: null }, 'all', 'all'); assert.match(G.bankPage(), /Loading/); G.show({ ...bk, error: 'x<' }, 'all', 'all'); assert.match(G.bankPage(), /role="alert".*x&lt;/s);
G.show(bk, 'all', 'all'); allow = k => k === 'bank'; await G.checkForm(); assert.deepEqual(G.kinds(), ['other']); G.entryForm(); assert.ok(!G.md().includes('Bank charge')); allow = k => k !== 'supplierPay'; await G.checkForm(); assert.deepEqual(G.kinds(), ['exp', 'other']); G.entryForm(); assert.ok(G.md().includes('Bank charge'));
// from Suppliers, the delivery and amount already chosen are kept
allow = () => true; await G.checkForm({ supplier: { id: 'v', name: 'V' }, list: [{ id: 'd1', open: true, total: 500, paid: 0, date: '2026-12-01' }, { id: 'd2', open: true, total: 900, paid: 0, date: '2026-12-02' }], picked: 'd2', amount: 400 });
assert.match(els['#kL'].innerHTML, /value="d2" checked/); assert.ok(!els['#kL'].innerHTML.includes('value="d1" checked')); assert.equal(Number(els['#kA'].value), 4);
console.log('bank checks passed');
