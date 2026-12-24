'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./load.js');

const { CONV } = load('data/ref.js', ['CONV']);
const { ToolMath } = load('js/tools.js', ['ToolMath'], { window: {}, CONV });
const { evaluate, convert } = ToolMath;

const near = (actual, expected, label) =>
  assert.ok(Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected)),
    `${label} expected ${expected}, got ${actual}`);

const DEG = true, RAD = false;

test('calc: arithmetic, precedence and brackets', () => {
  for (const [src, want] of [
    ['1+2*3', 7], ['(1+2)*3', 9], ['10-4-3', 3], ['100/5/2', 10], ['10%3', 1],
    ['2^10', 1024], ['-3+5', 2], ['2*-3', -6], ['.5+1.25', 1.75], ['1.5e3+1', 1501],
    [' 2 + 2 ', 4], ['5×2−1÷4', 9.75],
  ]) near(evaluate(src, DEG), want, src);
});

test('calc: constants and functions', () => {
  for (const [src, want] of [
    ['pi', Math.PI], ['π*2', 2 * Math.PI], ['e', Math.E], ['sqrt(16)', 4], ['cbrt(27)', 3],
    ['ln(e)', 1], ['log(1000)', 3], ['exp(1)', Math.E], ['abs(-4)', 4],
    ['round(2.5)', 3], ['floor(2.9)', 2], ['ceil(2.1)', 3], ['sqrt(9+16)*2', 10],
    ['sqrt(16', 4], // the = key accepts an unclosed bracket
  ]) near(evaluate(src, DEG), want, src);
});

test('calc: trigonometry in degrees', () => {
  for (const [src, want] of [
    ['sin(30)', 0.5], ['cos(60)', 0.5], ['tan(45)', 1], ['sin(90)+cos(0)', 2],
    ['asin(0.5)', 30], ['acos(0.5)', 60], ['atan(1)', 45],
  ]) near(evaluate(src, DEG), want, src);
});

test('calc: trigonometry in radians', () => {
  for (const [src, want] of [
    ['sin(pi/2)', 1], ['cos(pi)', -1], ['tan(pi/4)', 1],
    ['asin(1)', Math.PI / 2], ['acos(0)', Math.PI / 2], ['atan(1)', Math.PI / 4],
  ]) near(evaluate(src, RAD), want, src);
});

test('calc: invalid input throws', () => {
  for (const src of ['', '+', '2+', '*3', '()', '2)', '1..2', '2pi', 'sin()', '2$3', 'SIN(30)']) {
    assert.throws(() => evaluate(src, DEG), /syntax/, JSON.stringify(src));
  }
  assert.throws(() => evaluate('foo(1)', DEG), /unknown: foo/);
  assert.throws(() => evaluate('alert(1)', DEG), /unknown: alert/);
});

test('calc: out-of-domain maths returns a non-finite number', () => {
  assert.equal(evaluate('1/0', DEG), Infinity);
  assert.ok(Number.isNaN(evaluate('asin(2)', DEG)));
  assert.ok(Number.isNaN(evaluate('sqrt(-1)', DEG)));
});

// One or more known pairs for every category the converter lists.
const PAIRS = {
  length: [[1, 'mi', 'km', 1.609344], [12, 'in', 'ft', 1]],
  mass: [[1, 'lb', 'g', 453.592], [2000, 'kg', 'ton', 2]],
  volume: [[1, 'gal', 'L', 3.78541], [500, 'mL', 'L', 0.5]],
  area: [[1, 'hectare', 'm²', 10000], [1, 'km²', 'hectare', 100]],
  speed: [[10, 'mph', 'm/s', 4.4704], [1, 'knot', 'm/s', 0.514444]],
  temperature: [
    [100, '°C', '°F', 212], [32, '°F', '°C', 0], [0, '°C', 'K', 273.15],
    [273.15, 'K', '°F', 32], [-40, '°F', '°C', -40], [37, '°C', '°C', 37],
  ],
  energy: [[1, 'kcal', 'kJ', 4.184], [1, 'kWh', 'J', 3600000]],
  pressure: [[1, 'atm', 'kPa', 101.325], [1, 'bar', 'Pa', 100000]],
};

test('converter: every category has a known pair', () => {
  assert.deepEqual(Object.keys(PAIRS).sort(), Object.keys(CONV).sort());
});

for (const [cat, pairs] of Object.entries(PAIRS)) {
  test(`converter: ${cat}`, () => {
    for (const [v, from, to, want] of pairs) {
      near(convert(cat, v, from, to), want, `${v} ${from} to ${to}`);
    }
  });
}
