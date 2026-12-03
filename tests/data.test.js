'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadData } = require('./load.js');

const { KB, KB_CATS } = loadData('data/kb.js', ['KB', 'KB_CATS']);
const ref = loadData('data/ref.js', ['MORSE', 'PHONETIC', 'KNOTS', 'FREQS', 'CONV', 'CONSTANTS']);
const guide = loadData('data/guide.js', ['PLANTS', 'MUSHROOMS', 'MEDS']);

test('kb: entries have unique ids, known categories, titles and html', () => {
  assert.ok(KB.length > 0);
  const ids = new Set();
  for (const e of KB) {
    assert.ok(e.id && !ids.has(e.id), 'duplicate or missing id: ' + e.id);
    ids.add(e.id);
    assert.ok(KB_CATS.includes(e.cat), `${e.id}: unknown category ${e.cat}`);
    assert.ok(e.title && e.html, `${e.id}: missing title or html`);
    assert.ok(Array.isArray(e.tags), `${e.id}: tags must be an array`);
  }
});

test('kb: lookup by id and by category', () => {
  const rule = KB.find((e) => e.id === 'rule3');
  assert.equal(rule.cat, 'Priorities');
  for (const c of KB_CATS) assert.ok(KB.some((e) => e.cat === c), 'empty category ' + c);
});

test('ref: morse covers A-Z and 0-9 with unique codes', () => {
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') assert.ok(ref.MORSE[ch], ch);
  assert.equal(ref.MORSE.S, '...');
  assert.equal(ref.MORSE.O, '---');
  const codes = Object.values(ref.MORSE);
  assert.equal(new Set(codes).size, codes.length);
});

test('ref: phonetic alphabet has 36 entries starting Alpha', () => {
  assert.equal(ref.PHONETIC.length, 36);
  assert.deepEqual(ref.PHONETIC[0], ['A', 'Alpha']);
});

test('ref: knots, frequencies and constants are well formed', () => {
  for (const k of ref.KNOTS) assert.ok(k.name && k.use, 'knot ' + k.name);
  assert.ok(ref.FREQS.length > 0);
  for (const c of ref.CONSTANTS) assert.equal(c.length, 2);
});

test('ref: every conversion category has a unit with factor 1', () => {
  for (const [name, c] of Object.entries(ref.CONV)) {
    if (c === 'special') continue;
    assert.ok(Object.values(c.units).includes(1), name + ' needs a base unit');
  }
  assert.equal(ref.CONV.pressure.units.kPa, 1000);
});

test('guide: plants, mushrooms and meds are non-empty lists', () => {
  for (const list of [guide.PLANTS, guide.MUSHROOMS, guide.MEDS]) {
    assert.ok(Array.isArray(list) && list.length > 0);
  }
});
