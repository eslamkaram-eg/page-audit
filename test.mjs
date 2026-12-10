#!/usr/bin/env node
/** Tests for audit.mjs. Run: node test.mjs */
import { readFileSync } from 'node:fs';
import { audit } from './audit.mjs';

const good = readFileSync(new URL('./fixtures/good.html', import.meta.url), 'utf8');
const bad = readFileSync(new URL('./fixtures/bad.html', import.meta.url), 'utf8');

let failures = 0;
function check(name, fn) {
  try { fn(); console.log('ok   ' + name); }
  catch (e) { failures++; console.log('FAIL ' + name + ': ' + e.message); }
}
const failedIds = (r) => r.results.filter((x) => !x.ok).map((x) => x.id);

check('a clean page passes every rule', () => {
  const r = audit(good, Buffer.byteLength(good));
  if (r.critical || r.warn) throw new Error('failed: ' + failedIds(r).join(', '));
  if (r.passed !== r.total) throw new Error(r.passed + '/' + r.total);
});

check('a label that wraps the input counts as a label', () => {
  const r = audit(good, Buffer.byteLength(good));
  const label = r.results.find((x) => x.id === 'label');
  if (!label.ok) throw new Error('wrapping label was not recognised');
});

check('a page with real problems fails the right rules', () => {
  const r = audit(bad, Buffer.byteLength(bad));
  const ids = failedIds(r);
  for (const want of ['title', 'lang', 'viewport', 'h1', 'img-alt', 'label', 'button-name', 'link-text', 'desc', 'og']) {
    if (!ids.includes(want)) throw new Error('rule ' + want + ' did not fire; fired: ' + ids.join(', '));
  }
});

check('heading jumps are reported', () => {
  const r = audit(bad, Buffer.byteLength(bad));
  const jump = r.results.find((x) => x.id === 'heading-order');
  if (jump.ok) throw new Error('h1 to h4 jump was not reported');
});

check('a large page is a warning, not a failure', () => {
  const big = good.replace('</body>', '<!-- ' + 'x'.repeat(320000) + ' --></body>');
  const r = audit(big, Buffer.byteLength(big));
  const size = r.results.find((x) => x.id === 'size');
  if (size.ok) throw new Error('size rule did not fire');
  if (size.level !== 'warn') throw new Error('size should be a warning');
  if (r.critical) throw new Error('size alone should not create a critical failure');
});

console.log('failures: ' + failures);
process.exit(failures ? 1 : 0);
