// Run from the repo root: node tests/hours.test.mjs
import assert from 'assert/strict';
import { readFileSync } from 'fs';
import { createHash } from 'crypto';
const rd = f => readFileSync(new URL('../ebs/hours/' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n'), sw = rd('sw.js'), files = new Function(sw.match(/const FILES=[^;]*;/)[0] + 'return FILES')();
for (const [, f] of rd('index.html').matchAll(/(?:src|href)="([^"]+\.(?:js|css|webmanifest|png))"/g)) assert.ok(files.includes(f), f + ' is not in FILES, so it will not open offline');
assert.equal(JSON.parse(rd('manifest.webmanifest')).name, 'EBS - Staff Hours'); assert.ok(!sw.includes('ebs-m-'), 'must not delete the encoder app files');
assert.ok(!/employeePay|payrolls|savings/.test(rd('app.js')), 'pay must never reach this phone');
// Phones keep the old app until VERSION changes, so it must match the files.
const hash = createHash('sha256');
for (const f of files.filter(f => !/^https:|\.png$|^\.\/$/.test(f))) hash.update(rd(f));
assert.equal(sw.match(/const VERSION='(.*?)'/)[1], hash.digest('hex').slice(0, 12), 'Set VERSION in ebs/hours/sw.js to the expected value');
console.log('hours: all checks passed');
