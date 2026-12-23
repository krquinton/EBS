// Run from the repo root: node tests/adjust.test.mjs
import assert from 'assert';
import { readFileSync } from 'fs';
const src = readFileSync(new URL('../ebs/js/units.js', import.meta.url), 'utf8') + readFileSync(new URL('../ebs/js/products.js', import.meta.url), 'utf8');

// Saves a count through the real saveAdjust with a fake Firestore batch. sellDuring changes stock while the confirm dialog is open.
async function adjust({ stock, seen = stock, count, role = 'admin', sellDuring = 0 }) {
  const P = { p: { name: 'A', stock, cost: 5 } }, writes = [], alerts = [];
  const bt = { set: (r, d) => writes.push([r.path, d]), update: (r, d) => writes.push([r, d]) };
  const el = { '#adj_n': { value: String(count) }, '#adj_note': { value: '' }, 'input[name=adj_why]:checked': { value: 'Recount' }, '#sh_form': {}, '#adj_save': {} };
  const env = { P, $: s => el[s], me: { uid: 'u', name: 'U', role }, can: () => true, stk: i => P[i].stock, today: () => '2026-12-22', nid: c => ({ path: c, id: 'r' }), fs: { batch: () => bt, doc: p => p }, inc: n => n, TS: 0,
    aud() {}, send: async () => true, uiAlert: m => alerts.push(m), uiConfirm: async () => { P.p.stock += sellDuring; return true } };
  const rows = await new Function(...Object.keys(env), 'seen', src + `;drawAdjust=drawHist=toggleAdjust=()=>{};HIST={id:'p',seen,rows:[{qty:seen}]};return saveAdjust({preventDefault(){}}).then(()=>HIST.rows)`)(...Object.values(env), seen);
  return { rows, alerts, get: c => writes.find(w => w[0] === c)?.[1], n: writes.length };
}
let r = await adjust({ stock: 45, count: 42 });
assert.equal(r.get('products/p').stock, -3); assert.equal(r.get('movements').qty, -3); assert.equal(r.get('stockCounts').lines[0].sys, 45); assert.equal(r.rows[0].bal, 42);
r = await adjust({ stock: -2, count: 10 }); assert.equal(r.get('products/p').stock, 12);
r = await adjust({ stock: 45, count: 45 }); assert.equal(r.get('products/p'), undefined); assert.equal(r.get('movements').qty, 0);
r = await adjust({ stock: 44, seen: 45, count: 45 }); assert.equal(r.n, 0); assert.match(r.alerts[0], /from 45 to 44/);
r = await adjust({ stock: 45, count: 45, sellDuring: -1 }); assert.equal(r.n, 0); assert.equal(r.alerts.length, 1);
for (const role of ['inventory', 'encoder']) assert.equal((await adjust({ stock: 45, count: 1, role })).n, 0);
console.log('stock adjustment checks passed');
