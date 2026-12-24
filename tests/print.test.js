'use strict';
// Renders the Survival and Field Guide views against a stubbed DOM, clicks
// their "Print / PDF" buttons and checks that window.print() is called.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./load.js');

function stubElement() {
  return {
    innerHTML: '',
    textContent: '',
    value: '',
    onclick: null,
    classList: { add() {}, remove() {}, toggle() {} },
    querySelector: () => null,
    querySelectorAll: () => [],
    appendChild() {},
    click() { if (this.onclick) this.onclick(); },
  };
}

// The view container. An #id lookup succeeds only if the rendered markup has
// that id, so a button missing from the markup is not invented by the stub.
function stubView() {
  const view = stubElement();
  const found = new Map();
  view.querySelector = (selector) => {
    if (selector.startsWith('#') && !view.innerHTML.includes(`id="${selector.slice(1)}"`)) return null;
    if (!found.has(selector)) found.set(selector, stubElement());
    return found.get(selector);
  };
  return view;
}

function renderModule(id, dataFile, dataNames) {
  let prints = 0;
  const window = { print: () => { prints++; } };
  const document = {
    getElementById: () => null,
    createElement: stubElement,
    head: stubElement(),
  };
  const EMBER = { esc: (s) => String(s ?? '') };
  load(`js/${id}.js`, [], { window, document, EMBER, ...load(dataFile, dataNames) });

  const module = window.EMBER_MODULES.find((m) => m.id === id);
  const view = stubView();
  module.render(view);
  return { view, prints: () => prints };
}

const cases = [
  { name: 'Survival', id: 'survival', button: 'kb-print', data: 'data/kb.js', names: ['KB', 'KB_CATS'] },
  { name: 'Field Guide', id: 'fieldguide', button: 'fgd-print', data: 'data/guide.js', names: ['GS', 'PLANTS', 'MUSHROOMS', 'MEDS'] },
];

for (const c of cases) {
  test(`print: the ${c.name} "Print / PDF" button calls window.print`, () => {
    const { view, prints } = renderModule(c.id, c.data, c.names);
    assert.match(view.innerHTML, new RegExp(`<button[^>]*id="${c.button}"[^>]*>Print / PDF</button>`));
    const button = view.querySelector('#' + c.button);
    assert.equal(prints(), 0, 'rendering alone must not print');
    button.click();
    assert.equal(prints(), 1);
  });
}
