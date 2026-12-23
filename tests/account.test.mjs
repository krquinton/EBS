// Run from the repo root: node tests/account.test.mjs
// Adding an account or a customer from the sale form: it must show in the list at once, even when the server is slow, offline or says no.
import assert from 'assert/strict';
import { readFileSync } from 'fs';
const code = readFileSync(new URL('../ebs/js/sales.js', import.meta.url), 'utf8');

function app(answers, saved, accounts) {
  const box = {}, alerts = [], sent = [], log = [], $ = s => box[s] ??= { value: '', innerHTML: '', hidden: true, focus() {} };
  const env = { $, document: { addEventListener() {} }, addEventListener() {}, me: { uid: 'u', name: 'U' }, TS: 'TS', can: () => true, esc: String, peso: c => 'P' + c / 100, toC: v => Math.round(parseFloat(v) * 100),
    nid: () => ({ id: 'new', set: () => saved }), fs: { batch: () => ({ set: (r, d) => sent.push(d) }) }, send: () => saved, uiPrompt: async () => answers.shift(), uiAlert: m => { alerts.push(m) },
    aud: (bt, action) => log.push(action), toast() {}, dayList: async () => [{ id: 'c', name: 'Zkon' }], C: () => ({ get: () => accounts }) };
  const api = new Function(...Object.keys(env), code + `;selectedCustomer={id:'c',name:'Zkon'};accountCache=[{id:'old',code:'RPC',description:'Rasdasd',total:0}];return{quickAddAccount,quickAddCustomer,chooseCustomer,searchCustomer,searchAccount,id:()=>selectedAccountId,cust:()=>selectedCustomer}`)(...Object.values(env));
  return { api, alerts, sent, log, $, input: $('#s_acc'), list: v => { api.searchAccount(v); return $('#acct-suggest').innerHTML } };
}
const tick = () => new Promise(r => setTimeout(r));

// the server has not answered yet
let x = app(['RNEW', 'Roof', '0'], new Promise(() => {})); x.api.quickAddAccount(); await tick();
assert.equal(x.input.value, 'RNEW — Roof'); assert.equal(x.sent.length, 1);
let html = x.list(x.input.value); // clicking the field again keeps the choice and lists every account
assert.match(html, /RNEW/); assert.match(html, /RPC/); assert.equal(x.api.id(), 'new');
html = x.list('rn'); assert.match(html, /RNEW/); assert.doesNotMatch(html, /RPC/); assert.equal(x.api.id(), '');

// the server says no: the account leaves the list and the field
x = app(['RNEW', 'Roof', '0'], Promise.resolve(false)); await x.api.quickAddAccount();
assert.equal(x.input.value, ''); assert.equal(x.api.id(), ''); assert.doesNotMatch(x.list(''), /RNEW/);

// blank says why nothing was saved, cancel stays quiet
x = app(['RNEW', ' '], Promise.resolve(true)); await x.api.quickAddAccount(); assert.match(x.alerts[0], /required/); assert.equal(x.sent.length, 0);
x = app(['RNEW', null], Promise.resolve(true)); await x.api.quickAddAccount(); assert.equal(x.alerts.length + x.sent.length, 0);
x = app(['rpc'], Promise.resolve(true)); await x.api.quickAddAccount(); assert.match(x.alerts[0], /already has/); assert.equal(x.sent.length, 0);

// the customer's accounts arrive after one was added: both stay, and so does the choice
let arrive; x = app(['RNEW', 'Roof', '0'], Promise.resolve(true), new Promise(r => { arrive = r }));
await x.api.searchCustomer(''); const loading = x.api.chooseCustomer('c'); await tick(); await x.api.quickAddAccount();
arrive({ docs: [{ id: 'old', data: () => ({ code: 'RPC', description: 'Rasdasd' }) }] }); await loading;
assert.equal(x.api.id(), 'new'); html = x.list(''); assert.match(html, /RNEW/); assert.match(html, /RPC/);

// a new customer: chosen and ready for an account before the server answers, and listed
x = app(['Kasanga', '', ''], new Promise(() => {})); await x.api.searchCustomer(''); x.api.quickAddCustomer(); await tick();
assert.equal(x.api.cust().id, 'new'); assert.equal(x.$('#s_cust').value, 'Kasanga'); assert.equal(x.input.disabled, false); assert.deepEqual(x.log, ['CUSTOMER_ADD']);
await x.api.searchCustomer('kas'); assert.match(x.$('#cust-suggest').innerHTML, /Kasanga/);
// refused by the server, a blank name, and a name that is already there
x = app(['Kasanga', '', ''], Promise.resolve(false)); await x.api.searchCustomer(''); await x.api.quickAddCustomer(); await tick();
assert.equal(x.api.cust(), null); assert.match(x.$('#cust-suggest').innerHTML, /No matching/);
x = app([' '], Promise.resolve(true)); await x.api.quickAddCustomer(); assert.match(x.alerts[0], /required/); assert.equal(x.sent.length, 0);
x = app(['zkon'], Promise.resolve(true), Promise.resolve({ docs: [] })); await x.api.quickAddCustomer(); assert.equal(x.api.cust().id, 'c'); assert.equal(x.sent.length, 0);
console.log('sale form account and customer checks passed');
