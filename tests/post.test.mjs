// Run from the repo root: node tests/post.test.mjs
// post.expected.json holds what the desktop wrote before the posting code was shared. Regenerate it only for a wanted change.
import assert from 'assert/strict';
import { readFileSync } from 'fs';
const read = f => readFileSync(new URL('../ebs/js/' + f, import.meta.url), 'utf8');
const expected = JSON.parse(readFileSync(new URL('post.expected.json', import.meta.url)));
const POST = read('units.js') + read('post.js'), ROWS = read('sales.js').match(/const packOf=[\s\S]*?const rowErr=.*/)[0]; // the restock form shares the rows of the sale form

function setup({ field = {}, R = [], D = [], prompts = [] } = {}) {
  const P = { a: { name: 'Nail', stock: 10, cost: 6000, base: 6500, price: 8500 }, b: { name: 'Bar', stock: 2, cost: 15000, price: 18000 } };
  const writes = [], metas = [], bt = { set: (r, d) => writes.push(['set', r.path, d]), update: (r, d) => writes.push(['update', r.path, d]), delete: r => writes.push(['delete', r.path]) };
  const env = { P, R, D, supplierCache: [{ id: 'v', name: 'Sup', lastDate: '2026-12-01' }], openSupPay() {}, cur: '', $: s => ({ value: String(field[s.slice(1)] ?? ''), innerHTML: '', classList: { add() {}, remove() {} } }), C: () => ({}), document: { body: { style: {} }, addEventListener() {}, querySelectorAll: () => [] }, addEventListener() {},
    fs: { batch: () => bt, doc: path => ({ path }) }, nid: c => ({ path: c + '/auto', id: 'auto' }), transactionRef: c => ({ path: c + '/tx', id: 'tx' }),
    toC: v => Math.round(parseFloat(v || 0) * 100), pe: c => (c / 100).toFixed(2), peso: c => '₱' + c / 100, today: () => '2026-12-22', inc: n => ({ inc: n }), TS: 'TS', me: { uid: 'u', name: 'U', role: 'encoder' }, stk: i => P[i].stock, basePrice: p => p.base ?? p.cost ?? 0,
    can: () => true, aud: (_, ...x) => writes.push(['aud', ...x]), send: async (_, ok, meta) => { metas.push(meta ?? null); return true }, closeM() {}, soft() {}, uiAlert: m => { throw Error(m) }, uiConfirm: async () => true, uiPrompt: async () => prompts.shift() };
  return { env, writes, metas, run: async (files, code) => { await new Function(...Object.keys(env), files + ';' + code)(...Object.values(env)); return JSON.parse(JSON.stringify({ writes, metas })) } };
}
const lines = [{ pid: 'a', qty: '2', price: '85' }, { pid: 'b', qty: '2', price: '180' }, { pid: '', qty: '', price: '' }];
const sale = { s_date: '2026-12-20', s_cust: 'Santos', s_acc: 'SR-01', s_mode: 'Charge', s_dr: '10', s_po: 'P1', s_si: 'S1', s_notes: 'n' };
const borrowed = dir => [{ id: 'bw', dir, partner: 'Store', partnerId: 'c', lines: [{ pid: 'a', name: 'Nail', qty: 5, cost: 6000 }, { pid: 'b', name: 'Bar', qty: 1, cost: 15000 }], ret: { a: 1 }, paid: {} }];
const settle = (dir, kind) => [{ field: { st_qty: 3, st_price: 90, st_date: '2026-12-21', st_mode: 'Cash' }, D: borrowed(dir) }, 'borrow.js', `SETTLE={id:'bw',pid:'a',kind:'${kind}'};return saveSettle()`];
const borrow = dir => [{ field: { bw_who: 'c', bw_date: '2026-12-22', bw_due: '2026-12-30', bw_notes: 'n' }, R: [{ pid: 'a', qty: '4' }] }, 'borrow.js', `PARTNERS=[{id:'c',name:'Store'}];return saveBorrow('${dir}')`];
const cases = {
  chargeOverStock: [{ field: sale, R: [lines[0], { ...lines[1], qty: '5' }, lines[2]], prompts: ['Recount'] }, 'sales.js', `selectedCustomer={id:'c1'};selectedAccountId='a1';return postSale()`],
  lost: [{ field: { ...sale, s_mode: 'Lost' }, R: [lines[0]] }, 'sales.js', `selectedCustomer={id:'c1'};return postSale()`],
  restock: [{ field: { r_date: '2026-12-22', r_sup: 'v', r_due: '2027-01-21', r_ref: 'I1', r_notes: 'n', r_other: '0.01', r_del: '100' }, R: [{ pid: 'a', qty: '10', price: '70', np: '90' }, { pid: 'b', qty: '3', price: '150', np: '' }] }, 'restock.js', 'return postRest()'],
  price: [{}, 'products.js', `return send(buildPrice('a',9000,'Supplier').bt)`],
  borrowIn: borrow('in'), borrowOut: borrow('out'), returnIn: settle('in', 'item'), returnOut: settle('out', 'item'), payIn: settle('in', 'pay'), payOut: settle('out', 'pay')
};
for (const [name, [opt, file, code]] of Object.entries(cases)) assert.deepEqual(await setup(opt).run(POST + ';' + (file === 'restock.js' ? ROWS : '') + read(file), code), expected[name], name);

// the values the phone relies on, straight from the builders
const direct = (code, opt) => { const s = setup(opt); return { r: new Function(...Object.keys(s.env), POST + ';return ' + code)(...Object.values(s.env)), writes: s.writes } };
const input = more => JSON.stringify({ date: '2026-12-22', customer: 'X', customerId: '', account: '', accountId: '', mode: 'Charge', dr: '', po: '', si: '', notes: '', negReason: 'Recount', lines: [{ pid: 'a', name: 'Nail', qty: 2, price: 8500, cost: 6000 }, { pid: 'b', name: 'Bar', qty: 2, price: 18000, cost: 15000 }], ...more });
let x = direct(`buildSale(${input()})`); const doc = c => x.writes.find(w => w[1] === c)[2];
assert.equal(x.r.total, 53000); assert.equal(x.r.id, 'tx'); assert.equal(doc('sales/tx').open, true); assert.equal(doc('sales/tx').negReason, 'Recount'); assert.equal(x.r.meta.col, 'sales');
x = direct(`buildSale(${input({ mode: 'Lost' })})`); assert.equal(doc('sales/tx').open, false); assert.equal(doc('movements/auto').type, 'LOSS');
x = direct(`buildRestock({date:'2026-12-22',supplier:{id:'v',name:'S',lastDate:'2026-12-30'},due:'',ref:'',notes:'',other:1,delivery:10000,lines:[{pid:'a',name:'Nail',qty:10,cost:7000,np:null},{pid:'b',name:'Bar',qty:3,cost:15000,np:null}]})`);
const got = doc('restocks/tx'); assert.equal(got.lines[0].alloc + got.lines[1].alloc, 10001); assert.equal(got.total, 125001); assert.equal(got.open, true); assert.ok(!x.writes.some(w => w[1] === 'suppliers/v')); // an older delivery keeps the later last date

// the outbox keeps an entry until the server answers
async function outbox(commit) {
  const store = { ob: '[]' }, conflicts = []; let settle;
  const bt = { commit: () => new Promise((ok, no) => { settle = commit === 'ok' ? ok : () => no({ code: 'permission-denied' }) }) };
  const env = { localStorage: store, navigator: { onLine: true }, me: { uid: 'u', name: 'U' }, TS: 0, nid: c => ({ path: c }), fs: { doc: p => ({ set: async d => conflicts.push([p, d]) }) }, toast() {}, uiAlert() {} };
  const queue = new Function(...Object.keys(env), read('outbox.js') + ';return queue')(...Object.values(env));
  const p = queue(bt, { col: 'sales', id: 'x', label: 'L' }).then(() => 'saved', e => e.code), during = JSON.parse(store.ob).length; settle();
  return { during, result: await p, after: JSON.parse(store.ob).length, conflicts: conflicts.map(c => c[0]) };
}
assert.deepEqual(await outbox('ok'), { during: 1, result: 'saved', after: 0, conflicts: [] });
assert.deepEqual(await outbox('no'), { during: 1, result: 'permission-denied', after: 0, conflicts: ['syncConflicts/x'] });
console.log('posting checks passed');
