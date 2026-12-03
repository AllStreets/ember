'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./load.js');

const { rationDays } = load('js/log.js', ['rationDays'], { window: {} });

test('water days = litres / (people * L per day)', () => {
  assert.equal(rationDays(2, 20, 1e9, 3, 2000).wDays, 20 / 6);
  assert.equal(rationDays(4, 24, 1e9, 3, 2000).wDays, 2);
});

test('food days = calories / (people * kcal per day)', () => {
  assert.equal(rationDays(2, 1e9, 12000, 3, 2000).cDays, 3);
  assert.equal(rationDays(3, 1e9, 12000, 3, 2000).cDays, 2);
});

test('min is the smaller of the two and names the limit', () => {
  const w = rationDays(2, 6, 12000, 3, 2000);
  assert.equal(w.wDays, 1);
  assert.equal(w.cDays, 3);
  assert.equal(w.min, 1);
  assert.equal(w.lim, 'water');
  const f = rationDays(2, 60, 4000, 3, 2000);
  assert.equal(f.min, 1);
  assert.equal(f.lim, 'food');
});

test('a tie reports water as the limit', () => {
  const r = rationDays(1, 3, 2000, 3, 2000);
  assert.equal(r.min, 1);
  assert.equal(r.lim, 'water');
});

test('zero supply gives zero days', () => {
  const r = rationDays(2, 0, 12000, 3, 2000);
  assert.equal(r.wDays, 0);
  assert.equal(r.min, 0);
  assert.equal(r.lim, 'water');
  assert.equal(rationDays(2, 20, 0, 3, 2000).min, 0);
});

test('zero need gives infinite days, and min ignores it', () => {
  const r = rationDays(2, 20, 12000, 0, 2000);
  assert.equal(r.wDays, Infinity);
  assert.equal(r.min, 3);
  assert.equal(r.lim, 'food');
  const both = rationDays(2, 20, 12000, 0, 0);
  assert.equal(both.min, Infinity);
});
