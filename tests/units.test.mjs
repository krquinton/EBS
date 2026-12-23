// Run from the repo root: node tests/units.test.mjs
import assert from 'assert/strict';
import { readFileSync } from 'fs';
const src = readFileSync(new URL('../ebs/js/units.js', import.meta.url), 'utf8');
const peso = c => '₱' + (c / 100).toFixed(2), pe = c => (c / 100).toFixed(2);
const U = new Function('peso', 'pe', src + ';return{r3,decOk,qtyOf,lineAmt,backAmt,toR,pr,rate,cr,packLine,shown,packErr,packText,costOdd}')(peso, pe);

// decimals only for kg, m and ft; nothing is cut
for (const [v, unit, want] of [['2.5', 'kg', 2.5], ['.5', 'KG', .5], [2.125, 'm', 2.125], ['5.0', 'pc', 5], ['0', 'pc', 0]]) assert.equal(U.qtyOf(v, unit), want);
for (const [v, unit] of [['2.5', 'pc'], ['2.5', ''], ['1.2345', 'kg'], ['2,5', 'kg'], ['', 'kg'], ['-1', 'kg'], ['1e3', 'pc'], ['x', 'kg'], [undefined, 'pc']]) assert.ok(Number.isNaN(U.qtyOf(v, unit)), v + unit);
assert.equal(U.r3(.1 + .2), .3); assert.equal(U.r3(undefined), 0);

// whole numbers give the same amounts as before, and half a centavo is not lost to decimals
for (let q = 0; q < 50; q++) for (const p of [0, 1, 99, 12345]) assert.equal(U.lineAmt(q, p), q * p);
assert.equal(U.lineAmt(1.15, 50), 58);

// a pack price that does not divide evenly still totals to the centavo
for (const size of [3, 7, 25, 400, 1000]) for (const price of [100, 13200, 9999, 130001]) for (const q of ['1', '2', '13']) {
  const l = U.packLine('pc', { u: 'box', size }, q, price); assert.equal(l.qty, q * size); assert.equal(U.lineAmt(l.qty, l.each), q * price, [size, price, q].join());
  assert.equal(U.toR(U.pr(U.shown({ qty: l.qty, pk: l.pk }, l.each).each)), price); // and comes back as typed when the sale is edited
}
assert.deepEqual(U.packLine('kg', null, '2.5', 5200), { qty: 2.5, each: 5200 });
assert.deepEqual(U.packLine('kg', { u: 'box', size: 25 }, '0.5', 130000), { qty: 12.5, each: 5200, pk: { u: 'box', q: .5, size: 25 } });
for (const [unit, size, q] of [['pc', 25, '0.5'], ['kg', 25, ''], ['kg', 25, '0'], ['kg', 25, 'x']]) assert.ok(Number.isNaN(U.packLine(unit, { u: 'box', size }, q, 1).qty), unit + q);

// returns: 0.3 kg given back in three parts refunds exactly the line, and whole returns stay quantity x price
let back = 0, paid = 0; for (let i = 0; i < 3; i++) { paid += U.backAmt(3335, back, .1); back = U.r3(back + .1) }
assert.equal(back, .3); assert.equal(paid, U.lineAmt(.3, 3335)); assert.equal(U.backAmt(250, 2, 3), 750);

assert.equal(U.toR('0.132'), 13.2); assert.equal(U.pr(13.2), '0.132'); assert.equal(U.pr(5200), '52.00'); assert.equal(U.toR(''), 0); assert.equal(U.toR('0.445325'), 44.5325); assert.equal(U.pr(44.5325), '0.445325');
assert.equal(U.rate(13.2), '₱0.132'); assert.equal(U.rate(5200), '₱52.00'); assert.equal(U.cr(13.23456), 13.2346); assert.equal(U.cr(5200.4), 5200);
assert.equal(U.packErr('kg', '', ''), ''); assert.equal(U.packErr('kg', 'box', '25'), ''); for (const a of [['kg', 'box', ''], ['kg', '', '25'], ['kg', 'KG', '25'], ['kg', 'box', '0'], ['pc', 'box', '2.5']]) assert.ok(U.packErr(...a), a.join());
const nail = { unit: 'kg', pack: 'box', size: 25 }; assert.equal(U.packText(nail, 77), '3 box + 2 kg'); assert.equal(U.packText(nail, 75), '3 box'); assert.equal(U.packText(nail, 24), ''); assert.equal(U.packText({ unit: 'pc' }, 99), ''); assert.equal(U.packText(nail, -30), '');
assert.ok(U.costOdd(130000, 5200)); assert.ok(U.costOdd(1000, 5200)); assert.ok(!U.costOdd(6000, 5200)); assert.ok(!U.costOdd(6000, 0));
console.log('units ok');
