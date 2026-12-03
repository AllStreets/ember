'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./load.js');

const { NavMath } = load('js/navigate.js', ['NavMath'], { window: {} });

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
