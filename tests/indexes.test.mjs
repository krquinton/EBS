// Run from the repo root: node tests/indexes.test.mjs
// Automatic indexes are off for the big collections, so a new query fails in production until its field is in firestore.indexes.json.
import assert from 'assert';
import { existsSync, readdirSync, readFileSync } from 'fs';
const root = new URL('../', import.meta.url), { indexes, fieldOverrides } = JSON.parse(readFileSync(new URL('firestore.indexes.json', root), 'utf8'));
const off = new Set(fieldOverrides.filter(o => o.fieldPath === '*').map(o => o.collectionGroup));
const single = (c, f, dir) => !off.has(c) || fieldOverrides.some(o => o.collectionGroup === c && o.fieldPath === f && o.indexes.some(i => !dir || i.order === dir));

function check(c, clauses) {
  const parts = [...clauses.matchAll(/\.(where|orderBy)\('(\w+)','([^']+)'|\.(orderBy)\('(\w+)'\)/g)].map(m => ({ kind: m[1] || m[4], field: m[2] || m[5], arg: m[3] }));
  if (!parts.length) return 0; // whole collection, or by document ID
  const order = parts.find(p => p.kind === 'orderBy'), dir = order?.arg === 'desc' ? 'DESCENDING' : 'ASCENDING', fields = [...new Set(parts.map(p => p.field))], text = `${c}${clauses}`;
  if (fields.length === 1) assert(single(c, fields[0], order || parts.some(p => /[<>]/.test(p.arg)) ? dir : ''), 'Missing single-field index: ' + text);
  else if (parts.every(p => p.kind === 'where' && p.arg === '==')) for (const f of fields) assert(single(c, f, ''), 'Missing single-field index: ' + text); // Firestore merges single-field indexes when every condition is ==
  else assert(indexes.some(i => i.collectionGroup === c && i.fields.length === fields.length && i.fields.every((f, n) => f.fieldPath === fields[n]) && i.fields.at(-1).order === dir), 'Missing composite index: ' + text);
  return 1;
}

const dynamic = { // queries whose collection is a variable, listed by hand
  'analytics-data.js': ['sales', 'payments', 'returns', 'auditLogs', 'restocks', 'checks'], 'ops.js': ['sales', 'returns'], 'expenses.js': ['sales', 'expenses', 'returns'], 'app.js': ['sales', 'restocks', 'borrows', 'borrowReturns'] };
let n = 0;
for (const dir of ['ebs/js/', 'ebs/m/', 'ebs/hours/']) if (existsSync(new URL(dir, root))) for (const file of readdirSync(new URL(dir, root)).filter(f => f.endsWith('.js'))) {
  const src = readFileSync(new URL(dir + file, root), 'utf8');
  for (const [, name, variable, clauses] of src.matchAll(/\bC\((?:'(\w+)'|(\w+))\)((?:\.(?:where|orderBy)\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))+)/g)) {
    if (variable && !/\.(where|orderBy)\('/.test(clauses)) continue; // by document ID
    assert(name || dynamic[file], `Add the collections of C(${variable}) in ${file} to this test`);
    for (const c of name ? [name] : dynamic[file]) n += check(c, clauses);
  }
}
assert(n > 30, 'The test found too few queries: ' + n);
assert.throws(() => check('sales', ".where('dr','==',x)")); assert.throws(() => check('movements', ".orderBy('at')")); assert.throws(() => check('restocks', ".where('supplierId','==',x).where('dr','==',x)")); assert.throws(() => check('sales', ".where('mode','==',x).orderBy('at','desc')"));
console.log(`all ${n} queries have an index`);
