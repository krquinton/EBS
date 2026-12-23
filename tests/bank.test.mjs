// Run from the repo root: node tests/bank.test.mjs
import assert from 'assert/strict';
import { readFileSync } from 'fs';
const read = f => readFileSync(new URL('../ebs/js/' + f, import.meta.url), 'utf8');
const { checkId, bankSums, bankBefore, bankRun, nextCheck, useNumber, freeNumber, splitTax, total } = new Function(read('pay.js') + read('bank-data.js') + ';return{checkId,bankSums,bankBefore,bankRun,nextCheck,useNumber,freeNumber,splitTax,total}')();

// balances
const acct = { start: 1000, from: '2026-11', last: '0001237', miss: {}, net: { '2026-10': 999, '2026-11': 999, '2026-12': -300, '2027-01': -200 } };
const chk = (date, amt) => ({ kind: 'check', date, amt, open: true });
const s = bankSums(acct, [chk('2026-12-19', -100), chk('2026-12-30', -50), chk('2027-01-15', -200), { kind: 'customer', date: '2026-12-22', amt: 70, open: true }], '2026-12-23');
assert.deepEqual([s.after, s.now, s.bank], [500, 750, 850]); // the two later checks are not deducted yet
assert.deepEqual([s.due.length, s.later.length, s.wait.length], [1, 2, 1]);
assert.deepEqual([bankSums({ start: null, net: {} }, [], '2026-12-23').now, bankBefore(acct, '2027-01'), bankBefore(acct, '2026-12'), bankBefore(acct, '2026-11')], [null, 700, 1000, null]);
assert.equal(bankSums({ start: 0, from: '2026-11', net: {} }, [], '2026-12-23').now, 0); // zero is a balance
assert.equal(bankSums(undefined, [], '2026-12-23').now, null); // nothing saved yet

// check numbers
assert.equal(checkId('rcbc', '0001236'), checkId('rcbc', '1236')); assert.equal(checkId('rcbc', '0001236'), 'rcbc_1236');
assert.equal(nextCheck(acct), '0001238'); assert.equal(nextCheck({}), ''); assert.equal(nextCheck(undefined), '');
assert.deepEqual(useNumber(acct, '0001240'), { last: '0001240', miss: { 1238: true, 1239: true } });
assert.deepEqual(useNumber({ last: '0001240', miss: { 1238: true, 1239: true } }, '0001238'), { last: '0001240', miss: { 1239: true } });
assert.deepEqual(useNumber(acct, '0001288').miss, {}); // 51 ahead: a new checkbook
assert.equal(Object.keys(useNumber(acct, '0001287').miss).length, 49);
assert.deepEqual(useNumber(acct, '0000500'), { last: '0000500', miss: {} }); // more than 50 below: a new checkbook too
assert.deepEqual(useNumber({}, '0001'), { last: '0001', miss: {} });
assert.deepEqual(freeNumber({ last: '0001237', miss: {} }, '0001237'), { last: '0001236', miss: {} });
assert.deepEqual(freeNumber({ last: '0001240', miss: {} }, '0001238'), { last: '0001240', miss: { 1238: true } });

assert.deepEqual(freeNumber(useNumber(acct, '0001240'), '0001240'), { last: '0001237', miss: {} }); // a wrong number that skipped two

// running balance and tax
const run = bankRun([{ date: '2026-12-02', amt: -5 }, { date: '2026-12-01', amt: 10 }, { date: '2026-12-03', amt: -9, void: true }, { date: '2026-12-04', amt: 7, kind: 'customer', open: true }], 100);
assert.deepEqual(run.map(r => r.bal), [110, 105, null, null]);
assert.deepEqual(splitTax([['a', 4480000], ['b', 2240000]], 60000), [40000, 20000]);
assert.equal(total(splitTax([['a', 1], ['b', 1], ['c', 1]], 2), x => x), 2);
console.log('bank checks passed');
