// The Dashboard's GAI section (user, 2026-12-28): the engine list's file and the page's view of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readEngines, removeEngine, setEngine } from '../lib/gai.ts';

const file = () => join(mkdtempSync(join(tmpdir(), 'gai-')), 'engines.json');

test('an engine is added, changed field by field, renamed and removed', () => {
  const f = file();
  assert.deepEqual(readEngines(f), []);
  setEngine('Engine A', { status: 'Testing', schedule: '2027-01-05 → 01-16', report: 'https://example.com/a' }, f);
  setEngine('Engine B', {}, f);
  assert.deepEqual(readEngines(f).map(e => e.name), ['Engine A', 'Engine B']);
  // only the field given changes, and the name is matched whatever its case
  setEngine('engine a', { status: 'Done' }, f);
  assert.deepEqual(readEngines(f)[0], { name: 'Engine A', status: 'Done', schedule: '2027-01-05 → 01-16', report: 'https://example.com/a' });
  setEngine('Engine A', { report: '' }, f);
  assert.equal(readEngines(f)[0].report, '');
  setEngine('Engine B', { rename: 'Engine C' }, f);
  assert.deepEqual(readEngines(f).map(e => e.name), ['Engine A', 'Engine C']);
  assert.throws(() => setEngine('Engine C', { rename: 'engine a' }, f), /already listed/);
  assert.equal(removeEngine('Engine A', f), true);
  assert.equal(removeEngine('Engine A', f), false);
  assert.deepEqual(readEngines(f).map(e => e.name), ['Engine C']);
});

test('a report link is an http(s) address or nothing', () => {
  const f = file();
  assert.throws(() => setEngine('E', { report: 'javascript:alert(1)' }, f), /https/);
  assert.throws(() => setEngine('E', { report: 'report.html' }, f), /full address/);
  // one written into the file by hand is not shown
  writeFileSync(f, JSON.stringify({ engines: [{ name: 'E', report: 'javascript:alert(1)' }, { status: 'no name' }, null] }));
  assert.deepEqual(readEngines(f), [{ name: 'E', status: '', schedule: '', report: '' }]);
});

test('the Dashboard lists GAI on the products\' layer, with no platform and no tabs', () => {
  const tpl = readFileSync(join(import.meta.dirname, '..', 'boards-page.tpl'), 'utf8');
  assert.match(tpl, /\[GAI, 'GAI'\]\];/, 'GAI is in the product menu');
  assert.match(tpl, /\$\('plats'\)\.closest\('\.crumb'\)\.hidden = gai; document\.querySelector\('\.nav2'\)\.hidden = gai;/);
  for (const head of ['Engine name', 'Status', 'Schedule', 'Report link']) assert.ok(tpl.includes(`tx('${head}'`), `column ${head}`);
});
