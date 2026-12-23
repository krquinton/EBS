// Run from the repo root: node tests/settings.test.mjs
import assert from 'assert/strict';
import { readdirSync, readFileSync } from 'fs';
const root = new URL('../ebs/', import.meta.url), read = f => readFileSync(new URL(f, root), 'utf8');

// a fake database: path -> data
let db, commits, failAt;
const ref = path => ({ path, id: path.split('/').pop(), parent: { id: path.split('/').at(-2) } });
const query = (test, from = 0, n = 0) => ({ where: (f, op, v) => query((p, d) => test(p, d) && v.includes(d[f]), from, n), limit: x => query(test, from, x), startAfter: d => query(test, d.i + 1, n),
  async get(o) { assert.equal(o.source, 'server'); const all = Object.keys(db).sort().filter(p => test(p, db[p])).slice(from, from + n); return { size: all.length, docs: all.map((p, i) => { const d = db[p]; return { i: from + i, id: ref(p).id, ref: ref(p), data: () => d } }) } } });
const C = c => query(p => p.split('/').length === 2 && p.startsWith(c + '/'));
const inc = n => ({ inc: n });
const batch = () => { const w = []; return { set: (r, d) => w.push([r.path, d]), delete: r => w.push([r.path]), update: (r, d) => w.push([r.path, { ...db[r.path], ...Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v?.inc ? db[r.path][k] + v.inc : v])) }]),
  async commit() { assert.ok(w.length <= 500, 'batch too big'); if (++commits === failAt) throw Error('lost'); for (const [p, d] of w) d ? db[p] = d : delete db[p] } } };
let auto = 0; const nid = c => ref(c + '/auto' + ++auto), me = { uid: 'boss', name: 'Boss', role: 'superadmin' };
const env = { fs: { batch, doc: p => { const r = ref(p); return { ...r, get: async () => ({ exists: p in db, id: r.id, ref: r, data: () => db[p] }) } }, collectionGroup: g => query(p => p.split('/').at(-2) === g && p.split('/').length === 4) }, C, nid, inc, TS: 'TS', ANL_KEY: 'anl', localStorage: { removeItem() {} }, today: () => '2026-12-23', peso: c => 'P' + c, stamp: () => ({ by: 'boss' }), saleBalance: s => s.total - s.paid,
  aud: (bt, action, entity, eid, before) => bt.set(nid('auditLogs'), { action, entity, eid, before, by: me.uid }) };
const S = new Function(...Object.keys(env), 'customerCache', 'supplierCache', read('js/settings.js') + ';return{WIPES,wipeLoad,wipeRun,wipeWord,wipeWarnings}')(...Object.values(env));

const fill = () => {
  commits = 0; failAt = 0; db = { 'meta/app': { x: 1 }, 'meta/pricing': { minUp: 10 }, 'users/boss': { role: 'superadmin' }, 'requests/r': { name: 'n' }, 'customers/c/accounts/a': { code: 1 }, 'auditLogs/kept': { action: 'DATA_DELETE' }, 'auditLogs/old': { action: 'X' } };
  for (const c of S.WIPES.all.cols) if (!['accounts', 'auditLogs', 'movements'].includes(c)) db[c + '/1'] = { by: 'x' };
  Object.assign(db, { 'products/1': { stock: 7, owe: 2, lent: 0, cost: 5 }, 'products/2': { stock: -3 }, 'products/3': { stock: 0 }, 'suppliers/1': { lastDate: '2026-12-01' }, 'sales/1': { open: true, total: 9, paid: 4 }, 'movements/s': { type: 'SALE' }, 'movements/r': { type: 'RESTOCK' }, 'movements/b': { type: 'BORROW_IN' }, 'movements/o': { type: 'OPENING' } });
};
const has = p => p in db, wipe = async k => { fill(); const t = await S.wipeLoad(k); await S.wipeRun(t); return t };

let t = await wipe('sales');
assert.ok(!has('sales/1') && !has('payments/1') && !has('returns/1') && !has('movements/s')); assert.ok(has('movements/r') && has('movements/o') && has('restocks/1') && has('customers/1'));
assert.equal(db['products/1'].stock, 7); assert.ok(S.wipeWarnings(t)[0].includes('P5'));
assert.ok(Object.values(db).some(d => d.action === 'DATA_DELETE' && d.eid === 'sales' && d.before.sales === 1 && d.before.movements === 1));

await wipe('restocks'); assert.ok(!has('restocks/1') && !has('movements/r') && has('movements/s')); assert.equal(db['suppliers/1'].lastDate, ''); assert.equal(db['products/1'].stock, 7);
await wipe('borrows'); assert.ok(!has('borrows/1') && !has('movements/b')); assert.deepEqual([db['products/1'].owe, db['products/1'].stock], [0, 7]);
await wipe('clients'); assert.ok(!has('customers/1') && !has('customers/c/accounts/a') && has('sales/1'));
await wipe('stock'); assert.deepEqual([1, 2, 3].map(i => db['products/' + i].stock), [0, 0, 0]); assert.deepEqual(Object.values(db).filter(d => d.ref === 'reset').map(d => d.qty), [-7, 3]);
await wipe('logs'); assert.ok(!has('auditLogs/old') && has('auditLogs/kept') && has('sales/1'));

await wipe('all'); assert.deepEqual(Object.keys(db).filter(p => !p.startsWith('auditLogs/')).sort(), ['meta/app', 'meta/pricing', 'requests/r', 'users/boss']);
assert.ok(has('auditLogs/kept')); assert.equal(Object.keys(db).filter(p => p.startsWith('auditLogs/')).length, 2);

for (const k of ['banks', 'all']) { fill(); db['meta/banks'] = { list: { rcbc: { start: 5 } } }; await S.wipeRun(await S.wipeLoad(k)); assert.ok(!has('bankEntries/1')); assert.deepEqual(db['meta/banks'].list, {}) }

// the dialog gets past loading and the backup has every record, for each choice
const els = {}, $ = q => els[q] ??= { classList: { add() {}, toggle() {} }, focus() {} };
let saved; class FakeBlob { constructor(x) { saved = JSON.parse(x[0]) } }
const D = new Function(...Object.keys(env), '$', 'navigator', 'PEND', 'outbox', 'esc', 'document', 'URL', 'Blob', 'setTimeout', read('js/settings.js') + ';return{openWipe,wipeBackup}')(...Object.values(env), $, { onLine: true }, 0, () => [], String, { createElement: () => ({ click() {} }) }, { createObjectURL() {} }, FakeBlob, () => {});
for (const k of Object.keys(S.WIPES)) {
  fill(); db['meta/banks'] = { list: { rcbc: { start: 5 } } }; await D.openWipe(k);
  assert.ok($('#md').innerHTML.includes('id="wipeGo"'), k); assert.ok(!$('#md').innerHTML.includes('undefined'), k);
  D.wipeBackup(); assert.equal(Object.values(saved).flat().length, (await S.wipeLoad(k)).total, k);
  if (k === 'all' || k === 'banks') assert.deepEqual(saved.meta, [{ _path: 'meta/banks', list: { rcbc: { start: 5 } } }]);
}

// many pages and batches, stopped halfway, then continued
fill(); for (let i = 0; i < 2300; i++) db['priceHistory/n' + String(i).padStart(4, '0')] = {};
failAt = 4; t = await S.wipeLoad('prices'); assert.equal(t.total, 2301); await assert.rejects(S.wipeRun(t)); assert.equal((await S.wipeLoad('prices')).total, 1901);
failAt = 0; await S.wipeRun(await S.wipeLoad('prices')); assert.equal((await S.wipeLoad('prices')).total, 0);

// every collection the app uses is either deletable or kept on purpose, and the rules allow the same list
const used = new Set(['js/', 'm/', 'hours/'].flatMap(d => readdirSync(new URL(d, root)).filter(f => f.endsWith('.js')).flatMap(f => [...read(d + f).matchAll(/(?:\bC|nid|transactionRef)\('(\w+)'\)|fs\.doc\('(\w+)\//g)].map(m => m[1] || m[2]))));
for (const c of ['users', 'requests', 'meta']) used.delete(c);
assert.deepEqual([...used].filter(c => !S.WIPES.all.cols.includes(c)), []);
const allowed = read('firestore.rules').match(/col in \[([^\]]+)\]/)[1].match(/\w+/g);
assert.deepEqual([...allowed, 'customers', 'accounts'].sort(), [...S.WIPES.all.cols].sort());
assert.equal(S.wipeWord('sales'), 'DELETE SALES'); assert.equal(S.wipeWord('all'), 'DELETE ALL DATA');
console.log('settings checks passed');
