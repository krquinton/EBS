// Run from the repo root: node tests/mobile.test.mjs
import assert from 'assert/strict';
import { readFileSync } from 'fs';
import { createHash } from 'crypto';
const src = readFileSync(new URL('../ebs/js/units.js', import.meta.url), 'utf8') + readFileSync(new URL('../ebs/m/logic.js', import.meta.url), 'utf8');
const { money, newDraft, draftTotal, checkDraft, search, balances, mergeUpdates, unread, checkReturn, addDays } = new Function(src + ';return{money,newDraft,draftTotal,checkDraft,search,balances,mergeUpdates,unread,checkReturn,addDays}')();

assert.equal(money('1,250'), 125000); assert.equal(money(' 1 250.50 '), 125050); assert.equal(money(''), 0); assert.equal(money(undefined), 0);
for (const bad of ['abc', '1.2.3', '-', '5x']) assert.ok(Number.isNaN(money(bad)), bad);

const d = newDraft('s', '2026-12-22', { date: '2026-12-20', mode: 'Check', who: 'X' });
assert.equal(d.date, '2026-12-20'); assert.equal(d.mode, 'Check'); assert.equal(d.who, ''); assert.deepEqual(d.lines, []);
assert.equal(newDraft('s', '2026-12-22').date, '2026-12-22'); assert.equal(newDraft('s', '2026-12-22').mode, 'Cash');
assert.equal(draftTotal({ k: 'r', lines: [{ qty: '2', price: '250' }], del: '1,000', other: '' }), 150000);
assert.equal(draftTotal({ k: 's', lines: [{ qty: '', price: '250' }, { qty: '3', price: 'x' }] }), 0);

const sale = { k: 's', date: '2026-12-22', mode: 'Cash', who: 'A', notes: '', lines: [{ pid: 'p', qty: '1', price: '5' }] }, plenty = () => 99;
assert.deepEqual(checkDraft(sale, plenty), {});
assert.ok(checkDraft({ ...sale, who: ' ' }, plenty).who); assert.ok(checkDraft({ ...sale, lines: [] }, plenty).lines);
for (const line of [{ qty: '0', price: '5' }, { qty: '1.5', price: '5' }, { qty: '', price: '5' }, { qty: '1', price: 'abc' }, { qty: '1', price: '-5' }]) assert.ok(checkDraft({ ...sale, lines: [{ pid: 'p', ...line }] }, plenty).lines, JSON.stringify(line));
for (const k of ['s', 'r']) { assert.ok(checkDraft({ ...sale, k, lines: [{ pid: 'p', qty: '1', price: ' ' }] }, plenty).lines, 'a blank price is not zero'); assert.deepEqual(checkDraft({ ...sale, k, lines: [{ pid: 'p', qty: '1', price: '0' }] }, plenty), {}) }
assert.ok(checkDraft({ ...sale, mode: 'Lost', notes: ' ' }, plenty).notes);
for (const [lp, ok] of [['', 1], [undefined, 1], ['1,250', 1], ['0', 0], ['x', 0]]) assert.equal(!checkDraft({ ...sale, k: 'bi', lines: [{ pid: 'p', qty: '1', lp }] }, plenty).lines, !!ok, 'lender price ' + lp); assert.deepEqual(checkDraft({ ...sale, mode: 'Lost', notes: 'nabasag' }, plenty), {});
assert.deepEqual(checkDraft(sale, () => 0), {}); // over stock is allowed for a sale, with a reason asked later
const stockIn = { ...sale, k: 'r', del: '', other: '' };
assert.ok(checkDraft({ ...stockIn, del: 'x' }, plenty).charges); assert.ok(checkDraft({ ...stockIn, lines: [{ pid: 'p', qty: '1', price: '5', np: 'x' }] }, plenty).lines);
const lend = { k: 'bo', date: '2026-12-22', due: '', who: 'Store', lines: [{ pid: 'p', qty: '4' }] };
assert.ok(checkDraft(lend, () => 3).lines); assert.deepEqual(checkDraft(lend, () => 4), {}); assert.deepEqual(checkDraft({ ...lend, k: 'bi' }, () => 3), {});
assert.ok(checkDraft({ ...lend, due: '2026-12-01' }, plenty).due);

const P = { bar10: { name: 'Deformed bar 10mm', sku: 'DB10' }, bar12: { name: 'Deformed bar 12mm', sku: 'DB12' } }, ids = ['bar10', 'bar12'];
assert.deepEqual(search('10MM bar', ids, P), ['bar10']); assert.deepEqual(search('db12', ids, P), ['bar12']); assert.deepEqual(search(' ', ids, P), ids);

assert.deepEqual(balances([{ qty: -2 }, { qty: 30 }, { qty: -5 }], 86).map(r => r.bal), [86, 88, 58]);
const ups = mergeUpdates([{ id: 'a', at: 1 }, { id: 'b', at: 3 }], [{ id: 'b', at: 3, reason: 'new' }, { id: 'c', at: 5 }]);
assert.deepEqual(ups.map(u => u.id), ['c', 'b', 'a']); assert.equal(ups[1].reason, 'new');
assert.equal(mergeUpdates([], Array.from({ length: 30 }, (_, i) => ({ id: 'x' + i, at: i }))).length, 20);
assert.equal(unread([{ at: 5, by: 'a' }, { at: 5, by: 'me' }, { at: 1, by: 'a' }], 2, 'me'), 1);
for (const q of [0, 1.5, 4, NaN]) assert.ok(checkReturn({ dir: 'in', left: 3, stock: 9 }, q));
assert.ok(checkReturn({ dir: 'in', left: 3, stock: 2 }, 3)); assert.equal(checkReturn({ dir: 'out', left: 3, stock: 0 }, 3), ''); assert.ok(checkReturn({ dir: 'out', left: 0, stock: 5 }, 1));
assert.equal(addDays('2026-12-22', 30), '2027-01-21'); assert.equal(addDays('2026-12-22', 0), ''); assert.equal(addDays('', 30), ''); // terms 0 = no due date, as on the desktop
// Phones keep the old app until VERSION changes, so it must match the files.
const sw = readFileSync(new URL('../ebs/m/sw.js', import.meta.url), 'utf8'), files = new Function(sw.match(/const FILES=[^;]*;/)[0] + 'return FILES')();
const hash = createHash('sha256');
for (const f of files.filter(f => !/^https:|\.png$|^\.\/$/.test(f))) hash.update(readFileSync(new URL('../ebs/m/' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n'));
const page = readFileSync(new URL('../ebs/m/index.html', import.meta.url), 'utf8');
for (const [, f] of page.matchAll(/(?:src|href)="([^"]+\.(?:js|css|webmanifest|png))"/g)) assert.ok(files.includes(f), f + ' is not in FILES, so it will not open offline');
assert.equal(sw.match(/const VERSION='(.*?)'/)[1], hash.digest('hex').slice(0, 12), 'Set VERSION in ebs/m/sw.js to the expected value');
console.log('mobile checks passed');
{ // kilos, boxes and choosing between them
  const { asLine, lineTotal, count } = new Function(src + ';return{asLine,lineTotal,count}')(), pk = { u: 'box', size: 25 }, nail = { pid: 'p', name: 'Nail', unit: 'kg', pk };
  assert.equal(count({ ...nail, u: 'unit', qty: '2.5' }), 2.5); assert.equal(count({ unit: 'pc', qty: '2.5' }), 0); assert.equal(lineTotal({ ...nail, u: 'pack', qty: '2', price: '1,300' }), 260000);
  assert.deepEqual(asLine({ ...nail, u: 'pack', qty: '2', price: '1,300' }), { qty: 50, each: 5200, pk: { u: 'box', q: 2, size: 25 } }); assert.equal(asLine({ qty: 1, price: '0.132' }).each, 13.2);
  const r = l => checkDraft({ ...stockIn, lines: [{ ...nail, qty: '1', price: '1300', ...l }] }, plenty).lines; assert.match(r({ u: '' }), /box o kg/); assert.equal(r({ u: 'pack' }), undefined);
  assert.ok(checkDraft({ ...lend, lines: [{ ...nail, pk: null, u: 'unit', qty: '4.5' }] }, () => 4).lines); assert.equal(checkReturn({ dir: 'out', left: 2.5, stock: 0, unit: 'kg' }, 2.5), ''); assert.ok(checkReturn({ dir: 'out', left: 2.5, stock: 0, unit: 'pc' }, 1.5)); assert.ok(checkReturn({ dir: 'out', left: .5, stock: 0, unit: 'kg' }, 1));
  assert.equal(balances([{ qty: -.1 }, { qty: -.2 }], .7)[1].bal, .8);
}
