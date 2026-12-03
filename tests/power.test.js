'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./load.js');

const { powerBudget } = load('js/power.js', ['powerBudget'], { window: {} });
const base = { load: 30, hours: 5, batt: 300, panel: 100, sun: 4, eff: 0.8 };

test('default setup is sustainable: 320 Wh harvested vs 150 Wh used', () => {
  const r = powerBudget(base);
  assert.equal(r.useWh, 150);
  assert.equal(r.genWh, 320);
  assert.equal(r.net, 170);
  assert.equal(r.sustainable, true);
  assert.equal(r.daysLeft, Infinity);
});

test('exact break-even counts as sustainable', () => {
  const r = powerBudget({ ...base, panel: 50, sun: 3, eff: 1, load: 30, hours: 5 });
  assert.equal(r.net, 0);
  assert.equal(r.sustainable, true);
});

test('a small panel with a heavy draw is not sustainable', () => {
  const r = powerBudget({ load: 60, hours: 8, batt: 300, panel: 50, sun: 4, eff: 0.8 });
  assert.equal(r.useWh, 480);
  assert.equal(r.genWh, 160);
  assert.equal(r.net, -320);
  assert.equal(r.sustainable, false);
  assert.ok(Math.abs(r.daysLeft - 300 / 320) < 1e-9);
});

test('no sun means deficit equals daily use', () => {
  const r = powerBudget({ ...base, sun: 0 });
  assert.equal(r.genWh, 0);
  assert.equal(r.net, -150);
  assert.equal(r.sustainable, false);
  assert.equal(r.daysLeft, 2);
});

test('battery-only runtime is capacity divided by draw', () => {
  assert.equal(powerBudget(base).battHrs, 10);
  assert.equal(powerBudget({ ...base, load: 60 }).battHrs, 5);
});
