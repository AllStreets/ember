'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { root } = require('./load.js');

// CONV lives in data/ref.js; tools.js needs it plus a window to register on.
const ctx = vm.createContext({ window: {} });
vm.runInContext(fs.readFileSync(path.join(root, 'data/ref.js'), 'utf8'), ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'js/tools.js'), 'utf8'), ctx);
const { toolsEvaluate: ev, toolsConvert: conv } =
  vm.runInContext('({toolsEvaluate,toolsConvert})', ctx);

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps, `${a} !~ ${b}`);

test('tools registers as a module', () => {
  const mods = vm.runInContext('window.EMBER_MODULES.map(m => m.id)', ctx);
  assert.deepEqual([...mods], ['tools']);
});

test('calculator: arithmetic and precedence', () => {
  assert.equal(ev('1+2*3', true), 7);
  assert.equal(ev('(1+2)*3', true), 9);
  assert.equal(ev('10/4', true), 2.5);
  assert.equal(ev('7%4', true), 3);
  assert.equal(ev(' 2 + 3 ', true), 5);
  assert.equal(ev('6×7', true), 42);
  assert.equal(ev('9÷3', true), 3);
  assert.equal(ev('5−2', true), 3);
});

test('calculator: unary signs, powers, decimals and exponents', () => {
  assert.equal(ev('-3+5', true), 2);
  assert.equal(ev('2^10', true), 1024);
  assert.equal(ev('1.5*2', true), 3);
  assert.equal(ev('.5+.5', true), 1);
  assert.equal(ev('1e3', true), 1000);
});

test('calculator: functions and constants', () => {
  assert.equal(ev('sqrt(16)', true), 4);
  assert.equal(ev('abs(-4)', true), 4);
  assert.equal(ev('log(1000)', true), 3);
  near(ev('ln(e)', true), 1);
  near(ev('pi', true), Math.PI);
  near(ev('2*π', true), 2 * Math.PI);
});

test('calculator: degree and radian modes', () => {
  near(ev('sin(90)', true), 1);
  near(ev('cos(180)', true), -1);
  near(ev('sin(pi/2)', false), 1);
  near(ev('asin(1)', true), 90);
  near(ev('atan(1)', false), Math.PI / 4);
});

test('calculator: bad input throws', () => {
  assert.throws(() => ev('', true));
  assert.throws(() => ev('2+', true));
  assert.throws(() => ev('2$3', true));
  assert.throws(() => ev('foo(1)', true), /unknown/);
  assert.throws(() => ev('2pi', true)); // no implicit multiplication
  assert.throws(() => ev('(1+2))', true));
});

test('calculator: whitespace is ignored, so "1 2" reads as 12', () => {
  assert.equal(ev('1 2', true), 12);
});

test('calculator: division by zero is Infinity, not an error', () => {
  assert.equal(ev('1/0', true), Infinity);
});

test('converter: length, mass, volume, speed, pressure', () => {
  near(conv('length', 1, 'km', 'm'), 1000);
  near(conv('length', 1, 'mi', 'km'), 1.609344);
  near(conv('length', 12, 'in', 'ft'), 1);
  near(conv('mass', 1, 'kg', 'lb'), 2.20462, 1e-4);
  near(conv('volume', 1, 'gal', 'L'), 3.78541);
  near(conv('speed', 36, 'km/h', 'm/s'), 10, 1e-3);
  near(conv('pressure', 1, 'atm', 'kPa'), 101.325);
});

test('converter: same unit is identity and round trips', () => {
  near(conv('energy', 5, 'kJ', 'kJ'), 5);
  near(conv('energy', conv('energy', 3, 'kcal', 'kJ'), 'kJ', 'kcal'), 3);
});

test('converter: temperature', () => {
  near(conv('temperature', 0, '°C', '°F'), 32);
  near(conv('temperature', 100, '°C', '°F'), 212);
  near(conv('temperature', 98.6, '°F', '°C'), 37);
  near(conv('temperature', 0, '°C', 'K'), 273.15);
  near(conv('temperature', 0, 'K', '°C'), -273.15);
});
