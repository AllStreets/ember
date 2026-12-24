'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./load.js');

const { PowerMath } = load('js/power.js', ['PowerMath'], { window: {} });
const { budget } = PowerMath;

// The screen's defaults: 30 W for 5 h, 300 Wh battery, 100 W panel, 4 sun hours, 0.8.
const base = { load: 30, hours: 5, batt: 300, panel: 100, sun: 4, eff: 0.8 };

test('power: a 100 W panel sustains 30 W for 5 h with a 170 Wh surplus', () => {
  const b = budget(base);
  assert.equal(b.useWh, 150);
  assert.equal(b.genWh, 320);
  assert.equal(b.net, 170);
  assert.equal(b.sustainable, true);
  assert.equal(b.daysLeft, null);
  assert.equal(b.battHrs, 10);
});

test('power: 60 W for 8 h is a 160 Wh deficit that empties 300 Wh in 1.875 days', () => {
  const b = budget({ ...base, load: 60, hours: 8 });
  assert.equal(b.useWh, 480);
  assert.equal(b.net, -160);
  assert.equal(b.sustainable, false);
  assert.equal(b.daysLeft, 1.875);
  assert.equal(b.battHrs, 5);
});

test('power: breaking even is sustainable, one watt-hour short is not', () => {
  const even = budget({ ...base, load: 64 });
  assert.equal(even.net, 0);
  assert.equal(even.sustainable, true);
  assert.equal(even.daysLeft, null);

  const short = budget({ ...base, load: 321, hours: 1 });
  assert.equal(short.net, -1);
  assert.equal(short.sustainable, false);
  assert.equal(short.daysLeft, 300);
});

test('power: battery size changes how long it lasts, not the verdict', () => {
  const small = budget({ ...base, panel: 0, batt: 150 });
  const large = budget({ ...base, panel: 0, batt: 1500 });
  assert.equal(small.sustainable, false);
  assert.equal(large.sustainable, false);
  assert.equal(small.daysLeft, 1);
  assert.equal(large.daysLeft, 10);
});

test('power: efficiency is held between 0.3 and 1', () => {
  const high = budget({ ...base, eff: 5 });
  assert.equal(high.eff, 1);
  assert.equal(high.genWh, 400);

  const low = budget({ ...base, eff: 0 });
  assert.equal(low.eff, 0.3);
  assert.equal(low.genWh, 120);
  assert.equal(low.sustainable, false);
});
