'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, loadData } = require('./load.js');

const ref = loadData('data/ref.js', ['MORSE', 'PHONETIC', 'KNOTS', 'FREQS']);
const { morseEncode, morseDecode } = load('js/reference.js', ['morseEncode', 'morseDecode'], {
  window: {},
  MORSE: ref.MORSE,
});

test('morse: encodes known messages', () => {
  assert.equal(morseEncode('SOS'), '... --- ...');
  assert.equal(morseEncode('sos help'), '... --- ... / .... . .-.. .--.');
  assert.equal(morseEncode(''), '');
});

test('morse: encode then decode round-trips', () => {
  for (const msg of ['SOS', 'HELP ME', 'K7QZ 599', 'CALL 911, NOW?']) {
    assert.equal(morseDecode(morseEncode(msg)), msg);
  }
  const every = Object.keys(ref.MORSE).filter((k) => k !== ' ').join('');
  assert.equal(morseDecode(morseEncode(every)), every);
});

test('reference tables are populated', () => {
  assert.ok(ref.PHONETIC.length > 0, 'NATO');
  assert.ok(ref.KNOTS.length > 0, 'knots');
  assert.ok(ref.FREQS.length > 0, 'frequencies');
  for (const g of ref.FREQS) assert.ok(g.band && g.rows.length > 0, 'band ' + g.band);
  for (const k of ref.KNOTS) assert.ok(k.steps.length > 0, 'knot steps ' + k.name);
});
