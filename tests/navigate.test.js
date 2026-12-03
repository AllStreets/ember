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

// REF1 at the top-left (0.1, 0.2) = 51.0, -1.0; REF2 at (0.9, 0.8) = 50.4, -0.2.
const cal = [
  { nx: 0.1, ny: 0.2, lat: 51.0, lng: -1.0 },
  { nx: 0.9, ny: 0.8, lat: 50.4, lng: -0.2 },
];
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} !~ ${b}`);

test('reference pixels map back to their own coordinates', () => {
  const a = NavMath.toLatLng(cal, { nx: 0.1, ny: 0.2 });
  const b = NavMath.toLatLng(cal, { nx: 0.9, ny: 0.8 });
  close(a.lat, 51.0); close(a.lng, -1.0);
  close(b.lat, 50.4); close(b.lng, -0.2);
});

test('a tap between references interpolates, and one beyond extrapolates', () => {
  const mid = NavMath.toLatLng(cal, { nx: 0.5, ny: 0.5 });
  close(mid.lat, 50.7); close(mid.lng, -0.6);
  const out = NavMath.toLatLng(cal, { nx: 1.3, ny: 1.4 });
  close(out.lat, 49.8); close(out.lng, 0.2);
});

test('toLatLng returns null until two points are calibrated', () => {
  assert.equal(NavMath.toLatLng([], { nx: 0.5, ny: 0.5 }), null);
  assert.equal(NavMath.toLatLng([cal[0]], { nx: 0.5, ny: 0.5 }), null);
});

test('distance between two taps is the haversine of their coordinates', () => {
  // One degree of latitude is ~111.19 km. This calibration gives 1 degree per 1.0 of ny,
  // so taps at ny 0.2 and 0.5 are 0.3 degrees apart.
  const A = NavMath.toLatLng(cal, { nx: 0.5, ny: 0.2 });
  const B = NavMath.toLatLng(cal, { nx: 0.5, ny: 0.5 });
  close(A.lat, 51.0, 1e-9); close(B.lat, 50.7, 1e-9);
  const d = NavMath.haversine(A, B);
  assert.ok(Math.abs(d - 0.3 * 111194.93) < 50, `distance ${d}`);
  assert.equal(NavMath.haversine(A, A), 0);
});

test('distance along a parallel shrinks with cos(latitude)', () => {
  const A = NavMath.toLatLng(cal, { nx: 0.1, ny: 0.5 });
  const B = NavMath.toLatLng(cal, { nx: 0.9, ny: 0.5 });
  const d = NavMath.haversine(A, B);
  const expected = 0.8 * (Math.PI / 180) * NavMath.R * Math.cos(A.lat * Math.PI / 180);
  assert.ok(Math.abs(d - expected) / expected < 0.001, `distance ${d} vs ${expected}`);
});
