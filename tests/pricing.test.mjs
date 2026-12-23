// Run from the repo root: node tests/pricing.test.mjs
import assert from 'assert';
import { readFileSync } from 'fs';
const read = f => readFileSync(new URL('../ebs/js/' + f, import.meta.url), 'utf8'), core = read('core.js');
const { basePrice, priceUpdated, fmtTin, tinOk } = new Function(`const today=()=>'2026-12-22';${core.slice(core.indexOf('const basePrice='), core.indexOf('function refreshProductIndex'))}return{basePrice,priceUpdated,fmtTin,tinOk}`)();

// Posts a restock through the real postRest with a fake Firestore batch.
async function restock(product, row) {
  const P = { p: product }, writes = [], bt = { set: (r, d) => writes.push([r.path, d]), update: (r, d) => writes.push([r, d]) };
  const field = { r_date: '2026-12-22', r_sup: 'v', r_ref: '', r_notes: '', r_other: '0', r_del: '0' };
  const env = { P, R: [{ pid: 'p', ...row }], $: s => ({ value: field[s.slice(1)] ?? '' }), today: () => '2026-12-22', toC: v => Math.round(parseFloat(v || 0) * 100), peso: String,
    supplierCache: [{ id: 'v', name: 'S' }], uiAlert: m => { throw Error(m) }, uiConfirm: async () => true, transactionRef: c => ({ path: c, id: 'r' }), nid: c => ({ path: c }), fs: { batch: () => bt, doc: p => p }, inc: n => n, stk: i => P[i].stock, me: { uid: 'u', name: 'U' }, TS: 0, basePrice, send: async () => true, closeM() {} };
  await new Function(...Object.keys(env), read('units.js') + read('post.js') + ';' + read('sales.js').match(/const packOf=[\s\S]*?const rowErr=.*/)[0] + ';' + read('restock.js') + ';return postRest()')(...Object.values(env));
  return { up: writes.find(w => w[0] === 'products/p')[1], history: writes.filter(w => w[0] === 'priceHistory').map(w => w[1].type) };
}
const old = { name: 'A', stock: 10, cost: 10000, price: 15000 };
const { up, history } = await restock(old, { qty: '10', price: '120', np: '180' });
assert.equal(up.base, 12000); assert.equal(up.cost, 11000); assert.equal(up.price, 18000); assert.equal(up.priceWas, 15000); assert.equal(up.priceAt, '2026-12-22');
assert.deepEqual(history, ['COST', 'BASE', 'SELLING']);
// 20 pieces cost 2,200 in total; selling 10 at 150 and 10 at 180 must earn 1,100
assert.equal(10 * 15000 + 10 * 18000 - 20 * up.cost, 110000);
const same = await restock(old, { qty: '10', price: '100', np: '150' });
assert.equal('priceAt' in same.up, false); assert.deepEqual(same.history, ['COST']);

assert.equal(basePrice({ cost: 5 }), 5); assert.equal(basePrice({ cost: 5, base: 0 }), 0);
assert.equal(priceUpdated({ priceAt: '2026-12-09' }), true); assert.equal(priceUpdated({ priceAt: '2026-12-08' }), false); assert.equal(priceUpdated({ priceAt: null }), false);
assert.equal(fmtTin('12345678900000'), '123-456-789-00000'); assert.equal(fmtTin('123 456 789'), '123-456-789'); assert.equal(fmtTin(''), '');
for (const [v, ok] of [['', 1], ['123-456-789', 1], ['123456789000', 1], ['12345678900000', 1], ['12345678', 0], ['1234567890', 0], ['123456789000001', 0], ['12345678A', 0]]) assert.equal(tinOk(v), !!ok, v);
console.log('pricing and TIN checks passed');
