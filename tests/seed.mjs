// Fills the test database. 1) firebase emulators:start --project demo-ebs  2) node tests/seed.mjs  3) open http://127.0.0.1:<port>/m/?emu
// Users: encoder@test.local, stock@test.local (restock + price), off@test.local (disabled), boss@test.local, admin@test.local (payroll + expenses), hours@test.local (hours app). Password for all: test-only-123
// FS_PORT and AUTH_PORT are for a second emulator, when another one is already in use.
const HOST = '127.0.0.1', P = 'demo-ebs', N = `projects/${P}/databases/(default)/documents`, B = `http://${HOST}:${process.env.FS_PORT || 8787}/v1/${N}`, A = `http://${HOST}:${process.env.AUTH_PORT || 9099}`;
const owner = { 'Content-Type': 'application/json', Authorization: 'Bearer owner' };
const enc = v => v === null ? { nullValue: null } : v instanceof Date ? { timestampValue: v.toISOString() } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(enc) } } : typeof v === 'object' ? { mapValue: { fields: fields(v) } } : { stringValue: v };
const fields = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, enc(v)]));
const need = async r => { if (!r.ok) throw Error(r.status + ' ' + await r.text()); return r };
const day = n => new Date(Date.now() + n * 864e5), date = n => day(n).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });

await need(await fetch(`${B.replace('/v1/', '/emulator/v1/')}`, { method: 'DELETE', headers: owner }));
await need(await fetch(`${A}/emulator/v1/projects/${P}/accounts`, { method: 'DELETE', headers: owner }));

const docs = {}, base = { sales: true, customers: true, reports: true };
const users = { encoder: { name: 'Ana', role: 'encoder', perms: base }, stock: { name: 'Ben', role: 'encoder', perms: { ...base, restock: true, price: true } }, off: { name: 'Off', role: 'encoder', perms: base, active: false }, boss: { name: 'Boss', role: 'superadmin' }, admin: { name: 'Admin', role: 'admin', perms: { ...base, payroll: true, hours: true, request: true, expenses: true, bank: true, supplierPay: true } }, hours: { name: 'Marites', role: 'encoder', perms: { hours: true, request: true } } };
for (const [id, u] of Object.entries(users)) {
  await need(await fetch(`${A}/identitytoolkit.googleapis.com/v1/projects/${P}/accounts`, { method: 'POST', headers: owner, body: JSON.stringify({ localId: id, email: `${id}@test.local`, password: 'test-only-123' }) }));
  docs['users/' + id] = { active: true, email: `${id}@test.local`, ...u };
}
docs['meta/app'] = { bootstrapped: true };
const kinds = ['Common nail', 'Deformed bar', 'Plywood marine', 'PVC pipe', 'GI wire', 'Cement', 'Paint latex', 'Angle bar', 'Door hinge', 'Electrical tape'];
for (let i = 0; i < 300; i++) {
  const cost = 5000 + i * 100;
  docs['products/p' + i] = { name: `${kinds[i % 10]} ${1 + Math.floor(i / 10)}"`, sku: 'SKU' + String(i).padStart(3, '0'), unit: 'pc', stock: i % 7 ? 20 + i : 0, restock: 10, cost: cost - 200, base: cost, price: cost + 2500, active: true, owe: i === 1 ? 5 : 0, lent: i === 2 ? 4 : 0 };
}
['Santos Construction', 'Reyes Hardware', 'Cruz Builders', 'Partner Uno', 'Partner <b>Dos</b>'].forEach((name, i) => {
  docs['customers/c' + i] = { name, active: true, partner: i > 2, by: 'boss', at: day(-30) };
  docs[`customers/c${i}/accounts/a${i}`] = { code: 'ACC-' + i, description: 'Main', total: 0, active: true, by: 'boss' };
});
docs['suppliers/v1'] = { name: 'Calapan Steel', terms: 30, lastDate: date(-20), active: true, by: 'boss' };
docs['suppliers/v2'] = { name: 'Metro Builders', active: true, by: 'boss' };
const by = { by: 'boss', byName: 'Boss' }, line = (i, qty) => ({ pid: 'p' + i, name: docs['products/p' + i].name, qty, cost: docs['products/p' + i].cost });
docs['borrows/in'] = { dir: 'in', partner: 'Partner Uno', partnerId: 'c3', date: date(-9), due: date(-2), notes: '', lines: [line(1, 5)], ret: {}, paid: {}, open: true, at: day(-9), ...by };
docs['borrows/out'] = { dir: 'out', partner: 'Partner <b>Dos</b>', partnerId: 'c4', date: date(-3), due: date(5), notes: '', lines: [line(2, 6)], ret: { p2: 2 }, paid: {}, open: true, at: day(-3), ...by };
for (let i = 0; i < 25; i++) docs['movements/m' + i] = { pid: 'p1', qty: i % 3 ? -1 : 4, type: i % 3 ? 'SALE' : 'RESTOCK', ref: 'x', date: date(-i), cost: 5000, at: day(-i), ...by };
docs['priceHistory/h1'] = { pid: 'p1', type: 'SELLING', old: 7000, new: 7600, src: 'Manual', reason: 'Tumaas na ang puhunan', at: day(-1), ...by };
docs['priceHistory/h2'] = { pid: 'p2', type: 'SELLING', old: 8000, new: 7700, src: 'Restock', ref: 'x', at: day(-2), ...by };
docs['priceHistory/h3'] = { pid: 'p2', type: 'COST', old: 1, new: 2, src: 'Restock', ref: 'x', at: day(-1), ...by };

[['e1', 'Arnel Bautista', 'Regular', 65000, 18500, 9500, 5000], ['e2', 'Joy <b>Mercado</b>', 'Regular', 60000, 17000, 9000, 5000], ['e3', "Rico D'Salazar", 'Regular', 58333, 0, 0, 0], ['e4', 'Ben Aquino', 'Reliever', 52000, 0, 0, 0]].forEach(([id, name, type, rate, dSss, dPh, dPi]) => {
  docs['employees/' + id] = { name, type, active: true, saving: false, ...by, at: day(-30) }; docs['employeePay/' + id] = { rate, dSss, dPh, dPi, contact: '', email: '', address: '', start: '', sss: '', ph: '', pi: '', tin: '', ipon: 0, saves: false };
});
[['a1', 'e1', 'Arnel Bautista', 100000, -9], ['a2', 'e1', 'Arnel Bautista', 50000, -5], ['a3', 'e3', "Rico D'Salazar", 900000, -3]].forEach(([id, emp, name, amount, n]) => { docs['cashAdvances/' + id] = { emp, name, date: date(n), amount, left: amount, open: true, undone: false, note: '', askedBy: '', ...by, at: day(n) } });
docs['cashDays/' + date(-1)] = { date: date(-1), expected: 1000000, count: 1000000, taken: 500000, ...by, at: day(-1) };
docs['sales/cash1'] = { date: date(0), dr: '1', customer: 'Walk in', mode: 'Cash', total: 800000, paid: 800000, open: false, lines: [line(3, 2)], ...by, at: day(0) };

// checking accounts: RCBC has a balance and a skipped number, Metrobank has none yet
const m = date(0).slice(0, 7), prev = new Date(Date.parse(m + '-01') - 864e5).toISOString().slice(0, 7), later = date(20), net = { [m]: -1000000 }; net[later.slice(0, 7)] = (net[later.slice(0, 7)] || 0) - 300000;
docs['meta/banks'] = { list: { rcbc: { start: 25000000, from: prev, last: '0001236', miss: { 1235: true }, net } }, by: 'boss' };
const entry = { bank: 'rcbc', kind: 'check', open: true, void: false, pays: [], exp: '', who: 'Landlord', note: 'Rent', ...by, at: day(-1) };
docs['bankEntries/rcbc_1234'] = { ...entry, no: '0001234', date: m + '-01', amt: -1000000 }; docs['bankEntries/rcbc_1236'] = { ...entry, no: '0001236', date: later, amt: -300000 };
docs['bankEntries/cust1'] = { ...entry, bank: '', kind: 'customer', no: '778', from: 'BDO', who: 'Reyes Hardware', note: 'DR 90', date: date(-1), got: date(-1), amt: 50000, pays: [{ id: 'pc1', doc: 'ch3', amount: 50000 }] };
docs['payments/pc1'] = { sale: 'ch3', customer: 'Reyes Hardware', amount: 50000, method: 'Check', ref: '778', check: 'cust1', date: date(-1), ...by, at: day(-1) };
[['ch1', 'c0', 'Santos Construction', '10233', 3850000, 0, -20], ['ch2', 'c0', 'Santos Construction', '10261', 1475000, 0, -11], ['ch3', 'c1', 'Reyes Hardware', '90', 80000, 50000, -5]].forEach(([id, customerId, customer, dr, total, paid, n]) => { docs['sales/' + id] = { date: date(n), dr, customer, customerId, account: '', mode: 'Charge', total, paid, open: true, lines: [line(4, 1)], ...by, at: day(n) } });
[['d1', '10482', 4480000, -18], ['d2', '10517', 2240000, -9]].forEach(([id, ref, total, n]) => { docs['restocks/' + id] = { date: date(n), ref, supplier: 'Calapan Steel', supplierId: 'v1', total, paid: 0, open: true, lines: [line(5, 1)], ...by, at: day(n) } });

const writes = Object.entries(docs).map(([path, d]) => ({ update: { name: `${N}/${path}`, fields: fields(d) } }));
for (let i = 0; i < writes.length; i += 400) await need(await fetch(`${B}:commit`, { method: 'POST', headers: owner, body: JSON.stringify({ writes: writes.slice(i, i + 400) }) }));
console.log(`seeded ${writes.length} records`);
process.exit(); // an open connection would keep Node waiting
