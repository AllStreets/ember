'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./load.js');

const { NavMath } = load('js/navigate.js', ['NavMath'], { window: {} });
const { haversine, bearing, walkHours } = NavMath;

const near = (actual, expected, tol, label) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${label || ''} expected ${expected} ± ${tol}, got ${actual}`);

test('haversine: identical points are 0 m apart', () => {
  assert.equal(haversine({ lat: 51.5, lng: -0.12 }, { lat: 51.5, lng: -0.12 }), 0);
});

test('haversine: one degree of latitude is about 111.19 km', () => {
  near(haversine({ lat: 0, lng: 0 }, { lat: 1, lng: 0 }), 111195, 10);
});

test('haversine: one degree of longitude at the equator is about 111.19 km', () => {
  near(haversine({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }), 111195, 10);
});

test('haversine: London to Paris is about 343.6 km', () => {
  const london = { lat: 51.5074, lng: -0.1278 }, paris = { lat: 48.8566, lng: 2.3522 };
  near(haversine(london, paris), 343600, 1500);
});

test('haversine: antipodal points are half the circumference and symmetric', () => {
  const a = { lat: 0, lng: 0 }, b = { lat: 0, lng: 180 };
  near(haversine(a, b), Math.PI * 6371000, 1);
  assert.equal(haversine(a, b), haversine(b, a));
});

test('bearing: the four cardinal directions', () => {
  const o = { lat: 0, lng: 0 };
  near(bearing(o, { lat: 1, lng: 0 }), 0, 1e-9, 'north');
  near(bearing(o, { lat: 0, lng: 1 }), 90, 1e-9, 'east');
  near(bearing(o, { lat: -1, lng: 0 }), 180, 1e-9, 'south');
  near(bearing(o, { lat: 0, lng: -1 }), 270, 1e-9, 'west');
});

test('bearing: London to Paris is about 148 degrees (SSE)', () => {
  near(bearing({ lat: 51.5074, lng: -0.1278 }, { lat: 48.8566, lng: 2.3522 }), 148.1, 0.5);
});

test('bearing: always within [0, 360)', () => {
  const b = bearing({ lat: 10, lng: 10 }, { lat: 10.5, lng: 9 });
  assert.ok(b >= 0 && b < 360);
});

test('naismith: 5 km at 5 km/h on flat ground takes 1 hour', () => {
  assert.equal(walkHours(5000, 5, 1, 0), 1);
});

test('naismith: 600 m of ascent adds exactly 1 hour', () => {
  assert.equal(walkHours(5000, 5, 1, 600), 2);
  assert.equal(walkHours(0, 5, 1, 300), 0.5);
});

test('naismith: terrain factor scales only the flat part', () => {
  // 9 km at 4.5 km/h = 2 h, x1.5 = 3 h, plus 1200 m ascent = 2 h.
  assert.equal(walkHours(9000, 4.5, 1.5, 1200), 5);
});
