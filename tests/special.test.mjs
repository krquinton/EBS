// Run from the repo root: node tests/special.test.mjs
import assert from 'assert';
import { readFileSync } from 'fs';
const read = f => readFileSync(new URL('../ebs/js/' + f, import.meta.url), 'utf8'), core = read('core.js'), main = read('main.js');
const helpers = core.slice(core.indexOf('const stk='), core.indexOf('function refreshProductIndex'));

const P = {
  waiting: { special: true, stock: 0 }, here: { special: true, stock: 2, base: 5, restock: 3 }, done: { special: true, stock: 0, base: 5 }, free: { special: true, stock: 0, base: 0 },
  early: { special: true, stock: -1 }, lent: { special: true, stock: 0, base: 5, lent: 1 }, owed: { special: true, stock: 0, base: 5, owe: 1 }, plain: { stock: 0, base: 5 }, low: { stock: 1, restock: 2 } };
for (const [id, p] of Object.entries(P)) Object.assign(p, { name: id, active: true });
const box = { q: { value: '' }, pf: { value: '' }, tb: {} };
const { status, updateProductList } = new Function('P', '$', 'can', 'esc', 'peso', 'today', 'ids', 'PRODUCT_PAGE_SIZE',
  `let productPage=0;${read('units.js')}${helpers}${main.match(/const status=.*/)[0]}\n${main.match(/const iconBtn=.*/)[0]}\n${main.match(/function productRow.*/)[0]}\n${main.match(/function updateProductList.*/)[0]}\nreturn{status,updateProductList}`)(P, s => box[s.slice(1)], () => false, String, String, () => '2026-12-22', () => Object.keys(P), 100);
const text = id => status(id)[1];
assert.deepEqual(Object.keys(P).map(text), ['Waiting for stock', 'In stock', 'Special order, done', 'Special order, done', 'Negative', 'Out of stock', 'Out of stock', 'Out of stock', 'Low stock']);

const shown = (q, pf) => { box.q.value = q; box.pf.value = pf; updateProductList(); return [...box.tb.innerHTML.matchAll(/<tr><td>(\w+)/g)].map(m => m[1]) };
assert.deepEqual(shown('', ''), ['waiting', 'here', 'early', 'lent', 'owed', 'plain', 'low']);
assert.deepEqual(shown('done', ''), ['done']);
assert.deepEqual(shown('', 'special'), ['waiting', 'here', 'done', 'free', 'early', 'lent', 'owed']);

Object.assign(P.here, { base: 58500, price: 90000 }); Object.assign(P.free, { price: 100 });
shown('here', ''); assert.match(box.tb.innerHTML, /Markup 53\.8%/); shown('free', ''); assert.doesNotMatch(box.tb.innerHTML, /Markup/);

// Restock list: only items with a restock level, at or below it.
const L = { zero: { stock: 0, restock: 0 }, unset: { stock: 0 }, negative: { stock: -1, restock: 0 }, out: { stock: 0, restock: 1 }, at: { stock: 2, restock: 2 }, above: { stock: 3, restock: 2 }, owes: { stock: 3, restock: 2, owe: 1 }, special: { stock: 0, restock: 2, special: true }, gone: { stock: 0, restock: 2, active: false } };
for (const id in L) L[id].name = id;
const dashHtml = new Function('P', 'ids', 'esc', 'today', 'wk', 'D', 'can', 'canSeeSales', 'peso', `${read('units.js')}${helpers}${main.match(/const status=.*/)[0]}\n${read('dashboard.js')}\nreturn dash()`)(L, () => Object.keys(L), String, () => '2026-12-22', () => [], [], () => false, () => false, String);
assert.deepEqual([...dashHtml.matchAll(/<tr><td>(\w+)/g)].map(m => m[1]), ['out', 'at', 'owes']); assert.match(dashHtml, /Items to restock<\/span><b>3</);

// Runs the real save functions with a fake Firestore batch.
async function run(call, { field = {}, answers = [], P = {} } = {}) {
  const writes = [], alerts = [], bt = { set: (r, d) => writes.push([r.path, d]), update: (r, d) => writes.push([r.path, d]) };
  const env = { P, me: { uid: 'u', name: 'U' }, TS: 0, $: s => ({ value: field[s.slice(1)] ?? '', checked: field[s.slice(1)] === true }), ids: () => Object.keys(P), toC: v => Math.round(parseFloat(v || 0) * 100), today: () => '2026-12-22', nid: path => ({ path, id: 'n' }), fs: { batch: () => bt, doc: path => ({ path }) }, aud: (b, a, e, id, before, after) => writes.push(['audit', { before, after }]), send: async () => true, closeM() {}, uiConfirm: async () => true, uiAlert: m => { alerts.push(m) }, uiPrompt: async () => answers.shift() };
  await new Function(...Object.keys(env), read('units.js') + read('products.js') + ';return ' + call)(...Object.values(env));
  return { alerts, n: writes.length, get: p => writes.find(w => w[0] === p)?.[1] };
}
let r = await run('addProd()', { field: { pn: 'Valve', pc: '10', po: '0', px: true } }); assert.equal(r.get('products').special, true); assert.ok(!('base' in r.get('products')));
r = await run('addProd()', { field: { pn: 'Valve', pc: '10', po: '2', px: true } }); assert.equal(r.get('products').base, 1000);
r = await run('addProd()', { field: { pn: 'Valve', pc: '10', po: '2' } }); assert.ok(!('special' in r.get('products')) && !('base' in r.get('products')));

// The edit form: `was` is what the form opened with, `now` is what the user typed.
async function edit(p, now, was = {}) {
  const start = { en: 'Valve', es: '', eu: 'pc', er: '0', ep: '900.00', ec: '500.00', ew: '', ...was }, P = { p: { name: 'Valve', price: 90000, cost: 50000, ...p }, q: { name: 'Other', sku: 'X1' } }, writes = [], alerts = [];
  const box = Object.fromEntries(Object.keys(start).map(k => ['#' + k, { defaultValue: start[k], value: now[k] ?? start[k] }])); box['#ex'] = { defaultChecked: !!p.special, checked: now.ex ?? !!p.special };
  for (const k of now.hide || []) delete box['#' + k]; // fields this person may not change
  const bt = { set: (r, d) => writes.push([r, d]), update: (r, d) => writes.push([r, d]) };
  const env = { P, me: { uid: 'u', name: 'U' }, TS: 0, $: s => box[s], ids: () => Object.keys(P), toC: v => Math.round(parseFloat(v || 0) * 100), today: () => '2026-12-22', nid: c => c, fs: { batch: () => bt, doc: x => x }, aud: (b, action, e, id, before, after) => writes.push([action, { before, after }]), send: async () => true, closeM() {}, uiAlert: m => { alerts.push(m) } };
  await new Function(...Object.keys(env), read('units.js') + read('products.js') + ";return saveProduct('p')")(...Object.values(env));
  return { alerts, n: writes.length, kinds: writes.map(w => w[0]), get: k => writes.find(w => w[0] === k)?.[1] };
}
r = await edit({}, { ex: true, ew: 'why' }); assert.deepEqual(r.get('products/p'), { upAt: 0, special: true }); assert.deepEqual(r.get('PRODUCT_EDIT'), { before: { special: false }, after: { special: true } });
r = await edit({ special: true }, { ex: false, ew: 'why' }); assert.deepEqual(r.get('products/p'), { upAt: 0, special: false });
r = await edit({}, { ep: '950', ew: 'why' }); assert.deepEqual(r.get('products/p'), { upAt: 0, price: 95000, priceWas: 90000, priceAt: '2026-12-22' }); assert.deepEqual(r.kinds, ['priceHistory', 'PRICE_CHANGE', 'products/p']);
r = await edit({}, { ec: '510', ew: 'why' }); assert.deepEqual(r.get('products/p'), { upAt: 0, cost: 51000 }); assert.deepEqual(r.kinds, ['priceHistory', 'COST_ADJUST', 'products/p']);
r = await edit({ cost: 60000 }, { en: 'Valve 2', ew: 'why' }); assert.deepEqual(r.get('products/p'), { upAt: 0, name: 'Valve 2' }); // a restock moved the cost while the form was open
r = await edit({}, { ep: '950', ew: 'why', hide: ['en', 'es', 'eu', 'er', 'ex', 'ec'] }); assert.equal(r.get('products/p').price, 95000);
for (const bad of [{ ew: 'why' }, { ep: '950' }, { ep: '-1', ew: 'why' }, { ec: '-1', ew: 'why' }, { es: 'x1', ew: 'why' }, { en: ' ', ew: 'why' }]) { r = await edit({}, bad); assert.equal(r.n, 0); assert.equal(r.alerts.length, 1); }
console.log('special order checks passed');
