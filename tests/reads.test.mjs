// Run from the repo root: node tests/reads.test.mjs
import assert from 'assert/strict';
import { readdirSync, readFileSync } from 'fs';
const js = new URL('../ebs/js/', import.meta.url), read = f => readFileSync(new URL(f, js), 'utf8');

// every product write carries upAt; without it, other devices would miss the change once they read only changed products
for (const f of readdirSync(js)) for (const m of read(f).matchAll(/update\(fs\.doc\('products\/'\+[^)]*\),(.{0,14})/g)) assert.match(m[1], /^\{(upAt:TS|\.\.\.up,upAt)/, f + ': ' + m[0]);
assert.match(read('products.js'), /at:TS,upAt:TS\}/); assert.match(read('admin.js'), /at:TS,upAt:TS\}/);

// customers and suppliers: one server read a day, then the saved copy
const src = read('core.js'), dayFn = src.slice(src.indexOf('async function dayList'), src.indexOf('const uuid='));
const store = {}, calls = []; let day = '2026-12-23', saved = 0, online = true;
const snap = (n, fromCache) => ({ size: n, empty: !n, metadata: { fromCache }, docs: [...Array(n)].map((_, i) => ({ id: 'c' + i, data: () => ({ name: 'N' + (9 - i), active: i !== 1 }) })) });
const C = () => ({ limit: () => ({ get: async (o = {}) => { calls.push(o.source || 'default'); if (o.source === 'cache') return snap(saved, true); if (!online) { if (o.source) throw Error('offline'); return snap(saved, true) } saved = 3; return snap(3, false) } }) });
const dayList = new Function('C', 'localStorage', 'today', dayFn + 'return dayList')(C, store, () => day);
const ask = async (...a) => { calls.length = 0; const l = await dayList('customers', ...a); return [l.map(x => x.name).join(), calls.join()] };
assert.deepEqual(await ask(), ['N7,N9', 'default']); // archived left out, sorted by name
assert.deepEqual(await ask(), ['N7,N9', 'cache']);
assert.deepEqual(await ask(true), ['N7,N9', 'server']);
saved = 1; assert.equal((await ask())[1], 'cache,default'); // the saved copy lost records
day = '2026-12-24'; online = false; await ask(); assert.equal(store['day.customers'], '2026-12-23:3'); // offline does not count as today's load
online = true; assert.equal((await ask())[1], 'default'); assert.equal(store['day.customers'], '2026-12-24:3');

// stock history: 50 at a time, with the balance counted back from the current stock
const all = [...Array(120)].map((_, i) => ({ pid: 'p', type: 'SALE', qty: i % 5 ? -1 : 3, n: i })), stock = 40, asked = [];
const query = from => ({ where() { return this }, orderBy() { return this }, limit(n) { this.n = n; return this }, startAfter: d => ({ ...query(d.i + 1), n: 50 }), async get() { asked.push(this.n); return { docs: all.slice(from, from + this.n).map((m, i) => ({ i: from + i, data: () => ({ ...m }) })) } } });
const h = { id: 'p', rows: [], last: null, more: false };
const load = new Function('C', 'stk', read('units.js') + read('products.js') + ';loadRefs=async()=>{};return loadMoves')(() => query(0), () => stock);
await load(h); assert.equal(h.rows.length, 50); assert.equal(h.more, true); assert.equal(h.rows[0].bal, 40);
await load(h); await load(h); assert.equal(h.rows.length, 120); assert.equal(h.more, false); assert.deepEqual(asked, [50, 50, 50]);
h.rows.forEach((m, i) => { assert.equal(m.n, i); if (i) assert.equal(m.bal, h.rows[i - 1].bal - h.rows[i - 1].qty) });
console.log('read saving checks passed');
