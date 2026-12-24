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

// Renders the Reference view against a stub page, types a message, presses
// "Play tone" and returns what the trainer scheduled on a stubbed AudioContext.
function playTone(message, startTime) {
  const gainEvents = [];
  const audio = { gainEvents, contexts: 0, started: 0, stoppedAt: null, closed: false, timer: null };
  const param = () => ({ value: 0, setValueAtTime() {} });

  class AudioContext {
    constructor() { audio.contexts++; this.currentTime = startTime; this.destination = {}; }
    createOscillator() {
      audio.osc = { frequency: param(), connect() {}, start() { audio.started++; }, stop(t) { audio.stoppedAt = t; } };
      return audio.osc;
    }
    createGain() {
      const gain = param();
      gain.setValueAtTime = (value, time) => gainEvents.push({ value, time });
      return { gain, connect() {} };
    }
    close() { audio.closed = true; }
  }

  const element = () => {
    const found = {};
    return {
      innerHTML: '', value: '', textContent: '', classList: { add() {}, toggle() {} },
      querySelector(sel) { return (found[sel] ||= element()); },
      querySelectorAll: () => [],
    };
  };

  const window = { AudioContext };
  load('js/reference.js', [], {
    window,
    MORSE: ref.MORSE,
    EMBER: { esc: String },
    document: { getElementById: () => ({}) }, // the view's stylesheet is already there
    setTimeout: (fn, ms) => { audio.timer = { fn, ms }; },
  });
  const view = element();
  window.EMBER_MODULES[0].render(view);
  const body = view.querySelector('#rf-body');
  body.querySelector('#m-in').value = message;
  body.querySelector('#m-play').onclick();
  return audio;
}

test('morse trainer: schedules one tone per dot and dash, with Morse timing', () => {
  const start = 10, lead = 0.05, unit = 0.07;
  const audio = playTone('SOS', start);

  assert.equal(audio.contexts, 1);
  assert.equal(audio.started, 1);
  assert.equal(audio.osc.frequency.value, 620);

  // Each tone is a gain-on event followed by a gain-off event.
  const events = audio.gainEvents;
  assert.equal(events.length, 18, 'nine tones');
  assert.deepEqual(events.map((e) => e.value), Array(9).fill([0.28, 0]).flat());

  // [start, length] in dot units: dots last 1, dashes 3, with 1 between the
  // elements of a letter and 3 between letters.
  const toUnits = (seconds) => Math.round((seconds / unit) * 1e6) / 1e6;
  const tones = [];
  for (let i = 0; i < events.length; i += 2) {
    tones.push([toUnits(events[i].time - start - lead), toUnits(events[i + 1].time - events[i].time)]);
  }
  assert.deepEqual(tones, [
    [0, 1], [2, 1], [4, 1],
    [8, 3], [12, 3], [16, 3],
    [22, 1], [24, 1], [26, 1],
  ]);

  // The oscillator stops after the last tone, then the context is closed.
  const end = start + lead + 28 * unit;
  assert.ok(Math.abs(audio.stoppedAt - (end + 0.05)) < 1e-9, 'stop time ' + audio.stoppedAt);
  assert.ok(Math.abs(audio.timer.ms - (end - start + 0.2) * 1000) < 1e-6, 'close delay ' + audio.timer.ms);
  assert.equal(audio.closed, false);
  audio.timer.fn();
  assert.equal(audio.closed, true);
});
