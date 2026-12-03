'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadData } = require('./load.js');

const { KB, KB_CATS } = loadData('data/kb.js', ['KB', 'KB_CATS']);

// Mirrors match() in js/survival.js (it is private to the view's closure).
function search(q, cat = 'All') {
  return KB.filter((e) => {
    if (cat !== 'All' && e.cat !== cat) return false;
    if (!q) return true;
    const hay = (e.title + ' ' + e.cat + ' ' + (e.tags || []).join(' ') + ' ' + e.html).toLowerCase();
    return q.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
  });
}

test('kb: README promises exactly 38 guides', () => {
  assert.equal(KB.length, 38);
});

test('kb: every guide has id, category, title, tags and html', () => {
  const ids = new Set();
  for (const e of KB) {
    assert.equal(typeof e.id, 'string');
    assert.ok(e.id && !ids.has(e.id), 'duplicate or missing id: ' + e.id);
    ids.add(e.id);
    assert.ok(KB_CATS.includes(e.cat), `${e.id}: unknown category ${e.cat}`);
    assert.ok(typeof e.title === 'string' && e.title.trim(), `${e.id}: title`);
    assert.ok(Array.isArray(e.tags) && e.tags.length > 0, `${e.id}: tags`);
    assert.ok(typeof e.html === 'string' && e.html.trim().length > 50, `${e.id}: html`);
  }
});

test('kb search: empty query returns all guides; category filter narrows', () => {
  assert.equal(search('').length, KB.length);
  const first = KB_CATS[0];
  assert.deepEqual(search('', first).map((e) => e.id), KB.filter((e) => e.cat === first).map((e) => e.id));
});

test('kb search: expected hits', () => {
  assert.ok(search('rule').some((e) => e.id === 'rule3'));
  assert.ok(search('TRIAGE').some((e) => e.id === 'rule3'), 'case-insensitive, matches tags');
  for (const term of ['bleeding', 'water', 'hypothermia', 'fire']) {
    assert.ok(search(term).length > 0, 'no hits for ' + term);
  }
});

test('kb search: all words must match; nonsense returns nothing', () => {
  assert.ok(search('survival triage').length <= search('triage').length);
  assert.equal(search('zzqxjv-no-such-guide').length, 0);
});
