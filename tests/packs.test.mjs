// Run from the repo root: node tests/packs.test.mjs
// Buying by the box and selling by the kilo, through the real desktop screens' save functions, and the CSV import.
import assert from 'assert/strict';
import { readFileSync } from 'fs';
const read = f => readFileSync(new URL('../ebs/js/' + f, import.meta.url), 'utf8');
const SRC = ['units.js', 'post.js', 'products.js', 'sales.js', 'restock.js', 'ops.js', 'admin.js'].map(read).join('\n;');

function app(P, { field = {}, checked = {}, D = [] } = {}) {
  const writes = [], alerts = [], asks = [], box = {}, el = k => box[k] ??= { value: field[k] ?? '', checked: checked[k] ?? k !== 'r_paid', innerHTML: '', textContent: '', dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {} }, focus() {}, querySelector: () => ({ focus() {} }) };
  // writes to products change P, so later steps see the new stock like the real app does
  const put = (path, d) => { writes.push([path, d]); if (path.startsWith('products/') && path !== 'products/auto') for (const [k, v] of Object.entries(d)) P[path.slice(9)][k] = v?.inc !== undefined ? (P[path.slice(9)][k] || 0) + v.inc : v; if (path === 'sales/s') for (const [k, v] of Object.entries(d)) { const [a, b] = k.split('.'); if (b) (D[0][a] ??= {})[b] = (D[0][a][b] || 0) + v.inc; else D[0][k] = v?.inc !== undefined ? (D[0][k] || 0) + v.inc : v } };
  const bt = { set: (r, d) => put(r.path, d), update: (r, d) => put(r.path, d), commit: async () => {} };
  const env = { P, D, R: [], cur: '', $: s => el(s.slice(1)), document: { body: { style: {} }, addEventListener() {}, querySelectorAll: () => [] }, addEventListener() {}, navigator: { onLine: true }, supplierCache: [{ id: 'v', name: 'Sup', lastDate: '2026-12-01' }],
    C: () => ({}), fs: { batch: () => bt, doc: path => ({ path, get: async () => ({ exists: false }) }) }, nid: c => ({ path: c + '/auto', id: 'auto' }), transactionRef: c => ({ path: c + '/tx', id: 'tx' }), inc: n => ({ inc: n }), TS: 'TS', me: { uid: 'u', name: 'U', role: 'superadmin' },
    toC: v => Math.round(parseFloat(v || 0) * 100), pe: c => (c / 100).toFixed(2), peso: c => '₱' + (c / 100).toFixed(2), esc: String, today: () => '2026-12-23', ids: () => Object.keys(P), basePrice: p => p?.base ?? p?.cost ?? 0, stk: i => Math.round((P[i]?.stock || 0) * 1000) / 1000, owned: i => P[i].stock, specialTag: () => '', stamp: null, MODES: ['Cash', 'Check', 'Charge', 'Lost'], latest: () => '', olderBtn: () => '', shortDay: d => d, niceDate: d => d,
    can: () => true, aud: (_, ...x) => writes.push(['aud', ...x]), send: async () => true, soft() {}, toast() {}, customerIdByName: async () => 'c', uiAlert: m => { alerts.push(m) }, uiConfirm: async m => { asks.push(m); return true }, uiPrompt: async () => 'why' };
  delete env.stamp;
  const api = new Function(...Object.keys(env), SRC + ';drawRows=()=>{};closeM=()=>{};return{postSale,postRest,postRet,voidSale,editSale,saveSaleEdit,receiptHtml,setR,setU,unitNote,prepImport,csvParse,doImport,kind:k=>K=k,rows:r=>R=r,row:i=>R[i],imp:()=>IMP}')(...Object.values(env));
  return { api, writes, alerts, asks, el, get: p => writes.filter(w => w[0] === p).map(w => w[1]) };
}
const nail = more => ({ name: 'Nail', unit: 'kg', pack: 'box', size: 25, stock: 75, cost: 5200, price: 7800, active: true, ...more }), rivet = { name: 'Rivet', unit: 'pc', pack: 'box', size: 1000, stock: 0, cost: 13.2, price: 20, active: true }, hammer = { name: 'Hammer', unit: 'pc', stock: 9, cost: 10000, price: 15000, active: true };
const saleForm = { s_date: '2026-12-23', s_cust: 'Santos', s_mode: 'Cash' }, row = (pid, qty, price, u = 'unit') => ({ pid, qty, price, u, np: '' });

{ // half a kilo and one box in one sale: stock, line, total and receipt
  const P = { n: nail(), h: { ...hammer } }, t = app(P, { field: saleForm });
  t.api.rows([row('n', '2', '1900', 'pack'), row('h', '1', '150')]); await t.api.postSale(); assert.deepEqual(t.alerts, []);
  const s = t.get('sales/tx')[0]; assert.deepEqual(s.lines[0], { pid: 'n', name: 'Nail', qty: 50, price: 7600, cost: 5200, pk: { u: 'box', q: 2, size: 25 } }); assert.ok(!('pk' in s.lines[1])); assert.equal(s.total, 395000); assert.equal(P.n.stock, 25);
  P.n.size = 20; const html = t.api.receiptHtml({ ...s, id: 'x' }); // the box got smaller later: the old receipt still says 2 box at 1,900
  assert.match(html, /<td class="c">2<td class="c">box<td>Nail<td class="n">1900\.00<td class="n">3800\.00/); assert.match(html, /<td class="c">1<td class="c">pc<td>Hammer/);
  t.api.rows([row('n', '0.5', '78')]); await t.api.postSale(); assert.equal(P.n.stock, 24.5); assert.equal(t.get('sales/tx')[1].total, 3900);
}
{ // 2.5 of a whole-unit item is refused, not cut to 2; a blank price is refused too
  for (const [r, text] of [[row('h', '2.5', '150'), /whole number of pc/], [row('h', '', '150'), /Hammer/], [row('h', '1', ''), /Check items/]]) { const t = app({ h: { ...hammer } }, { field: saleForm }); t.api.rows([r]); await t.api.postSale(); assert.equal(t.writes.length, 0); assert.match(t.alerts[0], text) }
}
{ // sell 0.3 kg, take it back in three parts: refunds add up to the sale and stock is where it began
  const P = { n: nail({ stock: 10 }) }, D = [{ id: 's', date: '2026-12-23', mode: 'Cash', customer: 'A', total: 1001, paid: 0, lines: [{ pid: 'n', name: 'Nail', qty: .3, price: 3335, cost: 5200 }] }], t = app(P, { field: { rq0: '0.1', rt_reason: 'x' }, D });
  P.n.stock = 9.7; for (let i = 0; i < 3; i++) await t.api.postRet('s');
  assert.deepEqual(t.alerts, []); assert.equal(t.get('returns/auto').reduce((n, r) => n + r.amount, 0), 1001); assert.equal(Math.round(P.n.stock * 1000) / 1000, 10);
  await t.api.postRet('s'); assert.match(t.alerts[0], /more than can be returned/);
}
{ // a voided box sale gives back every kilo
  const P = { n: nail() }, t = app(P, { field: saleForm }); t.api.rows([row('n', '1', '1950', 'pack')]); await t.api.postSale(); assert.equal(P.n.stock, 50);
  const v = app(P, { D: [{ ...t.get('sales/tx')[0], id: 's', mode: 'Charge' }] }); await v.api.voidSale('s'); assert.equal(P.n.stock, 75);
}
{ // Edit sale: opening and saving a box line changes nothing, even when the price does not divide evenly or the size changed since
  const line = { pid: 'n', name: 'Nail', qty: 14, price: 10000 / 7, cost: 1000, pk: { u: 'box', q: 2, size: 7 } }, D = [{ id: 's', date: '2026-12-23', mode: 'Charge', customer: 'A', total: 20000, paid: 0, lines: [line] }], form = { es_date: '2026-12-23', es_customer: 'A', es_mode: 'Charge', es_why: 'x' };
  let t = app({ n: nail() }, { field: form, D }); t.api.editSale('s'); assert.equal(t.api.row(0).qty, 2); assert.equal(t.api.row(0).price, '100.00'); await t.api.saveSaleEdit(); assert.match(t.alerts[0], /Nothing was changed/);
  const P = { n: nail() }; t = app(P, { field: form, D: structuredClone(D) }); t.api.editSale('s'); t.api.row(0).qty = '3'; await t.api.saveSaleEdit(); assert.equal(P.n.stock, 68); assert.equal(t.get('sales/s')[0].total, 30000);
}
{ // restock: 3 boxes at 1,300 on top of 25 kg at 40 pesos is an average of 49 a kilo, and the paid total is exact
  const P = { n: nail({ stock: 25, cost: 4000 }), r: { ...rivet } }, t = app(P, { field: { r_sup: 'v', r_date: '2026-12-23', r_other: '0', r_del: '0' } });
  t.api.rows([row('n', '3', '1300', 'pack'), row('r', '1', '132', 'pack')]); await t.api.postRest(); assert.deepEqual(t.alerts, []);
  assert.equal(P.n.stock, 100); assert.equal(P.n.cost, 4900); assert.equal(P.n.base, 5200); assert.equal(P.r.stock, 1000); assert.equal(P.r.cost, 13.2); assert.equal(t.get('restocks/tx')[0].total, 403200);
}
{ // restock must choose box or kg, and a box price typed as a kilo price is pointed out
  const P = { n: nail() }, t = app(P, { field: { r_sup: 'v', r_other: '0', r_del: '0' } }); t.api.kind('r'); t.api.rows([{ pid: '', qty: '', price: '', np: '' }]);
  t.api.setR(0, 'pid', 'n'); assert.equal(t.api.row(0).price, ''); await t.api.postRest(); assert.equal(t.writes.length, 0); assert.match(t.alerts[0], /Choose box or kg for Nail/);
  t.api.setR(0, 'price', '1300'); t.api.setU(0, 'unit'); assert.equal(t.api.row(0).price, '1300'); assert.match(t.api.unitNote(t.api.row(0)), /Last cost was ₱52\.00 per kg/); await t.api.postRest(); assert.match(t.asks[0], /last cost was ₱52\.00/);
  P.n = nail(); t.api.row(0).u = ''; t.api.setU(0, 'pack'); assert.doesNotMatch(t.api.unitNote(t.api.row(0)), /Last cost/);
  t.api.kind('s'); t.api.setR(0, 'pid', 'n'); assert.equal(t.api.row(0).price, '78.00'); t.api.setU(0, 'pack'); assert.equal(t.api.row(0).price, '1950.00'); t.api.setU(0, 'unit'); assert.equal(t.api.row(0).price, '78.00');
}
{ // import: one line for each reason a row is skipped, and what a good row saves
  const head = 'Name,Category,SKU,Unit,Opening Stock,Cost,Price,Restock Level,Convert?,Buy Unit,Qty per Buy Unit,Status,Old name', t = app({ x: { ...hammer, sku: 'H1' } });
  const csv = [['CWN 3,"Nails, Wire",N3,kg,75.5,52,78,0,Yes,box,25,OK,old', ''], ['Rivet,Rivets,R1,pc,1000,0.132,0.2,0,Yes,box,1000,OK,', ''], ['Bolt,,,pc,5,1,2,0,No,box,,OK,', ''],
    [',,,pc,1,1,1,0,No,,,OK,', /Name is required/], ['A,,,pc,1,1,1,0,No,,,PUNAN,', /Not finished/], ['hammer,,,pc,1,1,1,0,No,,,OK,', /Duplicate name/], ['B,,h1,pc,1,1,1,0,No,,,OK,', /Duplicate SKU/], ['Bolt,,,pc,1,1,1,0,No,,,OK,', /Duplicate name/],
    ['C,,,kg,1,1,1,0,Yes,,25,OK,', /Buy Unit is missing/], ['D,,,kg,1,1,1,0,Yes,box,,OK,', /how many/], ['E,,,kg,1,1,1,0,Yes,kg,25,OK,', /different/], ['F,,,pc,1.5,1,1,0,No,,,OK,', /whole number/], ['G,,,kg,-1,1,1,0,No,,,OK,', /3 decimals/], ['H,,,pc,1,x,1,0,No,,,OK,', /Invalid cost/]];
  t.api.prepImport(t.api.csvParse([head, ...csv.map(c => c[0])].join('\n')), 'f.csv');
  t.api.imp().forEach((r, i) => csv[i][1] ? assert.match(r.err, csv[i][1], csv[i][0]) : assert.equal(r.err, '', csv[i][0]));
  await t.api.doImport(); const [n, r, b] = t.get('products/auto');
  assert.deepEqual([n.category, n.unit, n.pack, n.size, n.stock, n.cost], ['Nails, Wire', 'kg', 'box', 25, 75.5, 5200]); assert.equal(r.cost, 13.2); assert.ok(!('pack' in b) && !('size' in b) && !('category' in b)); assert.equal(t.get('products/auto').length, 3); assert.equal(t.get('movements/auto')[1].qty, 1000);
}
console.log('packs ok');
