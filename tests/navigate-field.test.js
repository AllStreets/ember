'use strict';
// The "Convert & find north" tab and the "lat, lng" inputs, driven through the
// module's own render() so the assertions are on what the screen shows.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./load.js');

// Just enough DOM for render(): elements are made on demand, one per selector,
// and replaced whenever their container's innerHTML is rewritten.
function element() {
  let html = '', children = new Map();
  return {
    value: '', dataset: {}, classList: { toggle() {} },
    addEventListener(type, fn) { this['on' + type] = fn; },
    get innerHTML() { return html; },
    set innerHTML(v) { html = v; children = new Map(); },
    querySelector(sel) {
      if (!children.has(sel)) children.set(sel, element());
      return children.get(sel);
    },
    // Id lists ("#a-wp,#b-wp") resolve to elements; class and attribute selectors match nothing.
    querySelectorAll(sel) { return sel.startsWith('#') ? sel.split(',').map((s) => this.querySelector(s)) : []; },
  };
}

function open(tab) {
  const went = [];
  const window = {};
  load('js/navigate.js', [], {
    window,
    Store: { get: (key, fallback) => fallback },
    EMBER: {
      esc: String,
      num: (v, fallback) => (isFinite(parseFloat(v)) ? parseFloat(v) : fallback),
      go: (id) => went.push(id),
    },
  });
  const view = element();
  const tabs = ['dist', 'wp', 'map', 'field'].map((t) => Object.assign(element(), { dataset: { t } }));
  view.querySelectorAll = () => tabs;
  window.EMBER_MODULES[0].render(view);
  tabs.find((b) => b.dataset.t === tab).onclick();
  return { body: view.querySelector('#nv-body'), went };
}

// Types into the converter and returns the output as plain text, one line per row.
function convert(typed) {
  const { body } = open('field');
  const input = body.querySelector('#cv-dec');
  input.value = typed;
  input.oninput();
  return body.querySelector('#cv-out').innerHTML
    .replace(/<br>/g, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, '');
}

const shows = (typed, lat, lng, decimal) =>
  assert.equal(convert(typed), `DMS lat ${lat}\nDMS lng ${lng}\ndecimal ${decimal}`, `input "${typed}"`);

const PROMPT = 'Enter "lat, lng" in decimal degrees.';

test('decimal to DMS: north and west (New York)', () => {
  shows('40.7128, -74.0060', `40° 42' 46.1" N`, `74° 0' 21.6" W`, '40.71280, -74.00600');
});

test('decimal to DMS: south and east (Sydney)', () => {
  shows('-33.8688, 151.2093', `33° 52' 7.7" S`, `151° 12' 33.5" E`, '-33.86880, 151.20930');
});

test('decimal to DMS: south and west (Buenos Aires)', () => {
  shows('-34.6037, -58.3816', `34° 36' 13.3" S`, `58° 22' 53.8" W`, '-34.60370, -58.38160');
});

test('decimal to DMS: zero, halves and quarters', () => {
  shows('0, 0', `0° 0' 0.0" N`, `0° 0' 0.0" E`, '0.00000, 0.00000');
  shows('51.5, -0.25', `51° 30' 0.0" N`, `0° 15' 0.0" W`, '51.50000, -0.25000');
  shows('-90, 180', `90° 0' 0.0" S`, `180° 0' 0.0" E`, '-90.00000, 180.00000');
});

test('decimal to DMS: rounding carries into minutes and degrees, never 60.0"', () => {
  shows('10.999999999, -20.016666666', `11° 0' 0.0" N`, `20° 1' 0.0" W`, '11.00000, -20.01667');
});

test('decimal readout is rounded to 5 places', () => {
  assert.match(convert('40.123456789, -74.987654321'), /decimal 40\.12346, -74\.98765$/);
});

test('"lat, lng" may be separated by a comma, spaces or both', () => {
  const want = convert('40.7128, -74.0060');
  for (const typed of ['40.7128,-74.0060', '40.7128 -74.0060', '40.7128 , -74.0060']) {
    assert.equal(convert(typed), want, `input "${typed}"`);
  }
});

test('spaces around a pasted pair do not shift latitude and longitude', () => {
  assert.equal(convert('  40.7128, -74.0060  '), convert('40.7128, -74.0060'));
});

test('an empty or half-typed pair asks for input instead of assuming 0', () => {
  for (const typed of ['', '   ', '40.7128', '40.7128,', '40.7128, ', ' 40.7128', 'north, west']) {
    assert.equal(convert(typed), PROMPT, `input "${typed}"`);
  }
});

test('distance tab reads pasted "lat, lng" the same way as the converter', () => {
  const { body } = open('dist');
  const a = body.querySelector('#a-c'), b = body.querySelector('#b-c');
  const out = body.querySelector('#dist-out');
  a.value = ' 0, 0 ';
  b.value = '1, 0';
  b.oninput();
  assert.match(out.innerHTML, /<div class="stat">111\.19<\/div>/);
  assert.match(out.innerHTML, /<div class="stat">0°<\/div>/);
  b.value = '1,';
  b.oninput();
  assert.match(out.innerHTML, /Enter both points/);
});

test('find north: day, northern-night and southern-night methods are all shown', () => {
  const html = open('field').body.innerHTML;
  assert.match(html, /Find North without a compass/);
  assert.match(html, /Day \(shadow stick\):.*shadow tip \(W\).*\(E\).*first mark on your left to face North/);
  assert.match(html, /Night \(N\. Hemisphere\):.*Big Dipper.*<b>Polaris<\/b>.*is North/);
  assert.match(html, /Night \(S\. Hemisphere\):.*Southern Cross.*4\.5×.*= South/);
});

test('find north: "Full navigation guide" opens the survival module', () => {
  const { body, went } = open('field');
  body.querySelector('#cv-more').onclick();
  assert.deepEqual(went, ['survival']);
});
