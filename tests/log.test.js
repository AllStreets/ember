'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./load.js');

const { RationMath } = load('js/log.js', ['RationMath'], { window: {} });

// The planner's on-screen defaults: 2 people, 20 L, 12000 kcal, 3 L and 2000 kcal each per day.
const base = { people: 2, water: 20, foodCal: 12000, wPer: 3, cPer: 2000 };
const daysLeft = (over) => RationMath.daysLeft({ ...base, ...over });

test('days left for the default supplies: food runs out first', () => {
  const r = daysLeft();
  assert.equal(r.waterDays, 20 / 6);
  assert.equal(r.foodDays, 3);
  assert.equal(r.days, 3);
  assert.equal(r.limit, 'food');
});

test('days left when water runs out first, with fractional consumption', () => {
  const r = daysLeft({ people: 4, water: 15, foodCal: 56000, wPer: 2.5 });
  assert.equal(r.waterDays, 1.5);
  assert.equal(r.foodDays, 7);
  assert.equal(r.days, 1.5);
  assert.equal(r.limit, 'water');
});

test('equal days report water as the limit', () => {
  const r = daysLeft({ water: 18 });
  assert.equal(r.waterDays, 3);
  assert.equal(r.foodDays, 3);
  assert.equal(r.limit, 'water');
});

test('empty water supply: 0 days, limited by water', () => {
  const r = daysLeft({ water: 0 });
  assert.equal(r.waterDays, 0);
  assert.equal(r.foodDays, 3);
  assert.equal(r.days, 0);
  assert.equal(r.limit, 'water');
});

test('empty food supply: 0 days, limited by food', () => {
  const r = daysLeft({ foodCal: 0 });
  assert.equal(r.foodDays, 0);
  assert.equal(r.days, 0);
  assert.equal(r.limit, 'food');
});

test('both supplies empty: 0 days', () => {
  const r = daysLeft({ water: 0, foodCal: 0 });
  assert.equal(r.waterDays, 0);
  assert.equal(r.foodDays, 0);
  assert.equal(r.days, 0);
});

test('zero water consumption: water never runs out, food sets the limit', () => {
  const r = daysLeft({ wPer: 0 });
  assert.equal(r.waterDays, Infinity);
  assert.equal(r.days, 3);
  assert.equal(r.limit, 'food');
});

test('zero food consumption: food never runs out, water sets the limit', () => {
  const r = daysLeft({ cPer: 0 });
  assert.equal(r.foodDays, Infinity);
  assert.equal(r.days, 20 / 6);
  assert.equal(r.limit, 'water');
});

test('zero consumption of both: days left is unlimited', () => {
  assert.equal(daysLeft({ wPer: 0, cPer: 0 }).days, Infinity);
  assert.equal(daysLeft({ people: 0 }).days, Infinity);
});

test('empty supplies with zero consumption are 0 days, not NaN', () => {
  const r = daysLeft({ water: 0, foodCal: 0, wPer: 0, cPer: 0 });
  assert.equal(r.waterDays, 0);
  assert.equal(r.foodDays, 0);
  assert.equal(r.days, 0);
});
