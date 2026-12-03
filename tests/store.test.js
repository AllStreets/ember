'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, memoryStorage } = require('./load.js');

function freshStore() {
  const localStorage = memoryStorage();
  return { Store: load('js/store.js', ['Store'], { localStorage, Object }).Store, localStorage };
}

test('get returns the default when a key is missing', () => {
  const { Store } = freshStore();
  assert.equal(Store.get('nope', 42), 42);
});

test('set then get round-trips JSON under the ember. prefix', () => {
  const { Store, localStorage } = freshStore();
  assert.equal(Store.set('log', { a: [1, 2] }), true);
  // Parsed inside the vm realm, so compare as JSON text rather than by prototype.
  assert.equal(JSON.stringify(Store.get('log')), '{"a":[1,2]}');
  assert.equal(localStorage.getItem('ember.log'), '{"a":[1,2]}');
});

test('get falls back to the default on corrupt JSON', () => {
  const { Store, localStorage } = freshStore();
  localStorage.setItem('ember.bad', '{oops');
  assert.equal(Store.get('bad', 'd'), 'd');
});

test('del removes a key; keys lists only ember keys without the prefix', () => {
  const { Store, localStorage } = freshStore();
  Store.set('a', 1);
  Store.set('b', 2);
  localStorage.setItem('other', 'x');
  assert.deepEqual([...Store.keys()].sort(), ['a', 'b']);
  Store.del('a');
  assert.deepEqual([...Store.keys()], ['b']);
});

test('usage counts only ember keys', () => {
  const { Store, localStorage } = freshStore();
  Store.set('a', 1);
  localStorage.setItem('other', 'xxxxxxxx');
  assert.equal(Store.usage(), 'ember.a'.length + '1'.length);
});

test('set returns false when storage throws', () => {
  const Store = load('js/store.js', ['Store'], {
    localStorage: { setItem() { throw new Error('quota'); } },
  }).Store;
  assert.equal(Store.set('a', 1), false);
});

test('fmtBytes picks B, KB and MB', () => {
  const { Store } = freshStore();
  assert.equal(Store.fmtBytes(512), '512 B');
  assert.equal(Store.fmtBytes(2048), '2.0 KB');
  assert.equal(Store.fmtBytes(1048576 * 3), '3.00 MB');
});
