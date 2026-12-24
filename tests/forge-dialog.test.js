'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./load.js');

// ── A very small DOM ────────────────────────────────────────────────────────
// Only what Forge's screen and dialog touch. Like a browser, Tab moves to the
// next control on the whole page unless a keydown handler prevents it, so a
// missing focus trap lets focus reach the page behind the dialog.
const VOID = new Set(['input', 'br', 'img', 'hr', 'meta', 'link']);

class El {
  constructor(doc, tag, attrs = {}) {
    Object.assign(this, { doc, tag, attrs, children: [], parent: null, text: '', value: attrs.value || '' });
    this.listeners = {};
  }
  get dataset() {
    return Object.fromEntries(Object.entries(this.attrs)
      .filter(([k]) => k.startsWith('data-')).map(([k, v]) => [k.slice(5), v]));
  }
  get textContent() { return this.text + this.children.map((c) => c.textContent).join(''); }
  set textContent(t) { this.children = []; this.text = t; }
  set innerHTML(html) {
    this.children = []; this.text = '';
    const stack = [this];
    const re = /<(\/?)([a-zA-Z][\w-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)/g;
    for (const [, close, tag, rest, text] of html.matchAll(re)) {
      const top = stack[stack.length - 1];
      if (text !== undefined) { top.text += text; continue; }
      if (close) {
        const i = stack.map((e) => e.tag).lastIndexOf(tag);
        if (i > 0) stack.length = i;
        continue;
      }
      const attrs = {};
      for (const [, k, v] of rest.matchAll(/([^\s=/"']+)(?:="([^"]*)")?/g)) attrs[k] = v === undefined ? '' : v;
      const el = new El(this.doc, tag, attrs);
      top.appendChild(el);
      if (!VOID.has(tag) && !rest.trim().endsWith('/')) stack.push(el);
    }
  }
  appendChild(el) { el.parent = this; this.children.push(el); return el; }
  remove() {
    if (this.contains(this.doc.activeElement)) this.doc.activeElement = this.doc.body;
    this.parent.children.splice(this.parent.children.indexOf(this), 1);
    this.parent = null;
  }
  contains(el) { for (; el; el = el.parent) if (el === this) return true; return false; }
  all() { return this.children.flatMap((c) => [c, ...c.all()]); }
  matches(selector) {
    return selector.split(',').some((part) => {
      const s = part.trim();
      let m;
      if ((m = s.match(/^#([\w-]+)$/))) return this.attrs.id === m[1];
      if ((m = s.match(/^\.([\w-]+)$/))) return (this.attrs.class || '').split(/\s+/).includes(m[1]);
      if ((m = s.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/))) {
        return m[1] in this.attrs && (m[2] === undefined || this.attrs[m[1]] === m[2]);
      }
      if (/^[a-z][a-z0-9]*$/.test(s)) return this.tag === s;
      throw new Error('selector not supported by the test DOM: ' + s);
    });
  }
  querySelectorAll(s) { return this.all().filter((e) => e.matches(s)); }
  querySelector(s) { return this.querySelectorAll(s)[0] || null; }
  focus() { this.doc.activeElement = this; }
  addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
}

function fakeDocument() {
  const doc = { keydown: new Set() };
  doc.body = new El(doc, 'body');
  doc.head = new El(doc, 'head');
  doc.activeElement = doc.body;
  doc.createElement = (tag) => new El(doc, tag);
  doc.contains = (el) => doc.body.contains(el) || doc.head.contains(el);
  doc.querySelector = (s) => doc.body.querySelector(s);
  doc.getElementById = (id) => doc.head.querySelector('#' + id) || doc.body.querySelector('#' + id);
  doc.addEventListener = (type, fn) => { if (type === 'keydown') doc.keydown.add(fn); };
  doc.removeEventListener = (type, fn) => { if (type === 'keydown') doc.keydown.delete(fn); };

  doc.press = (key, { shiftKey = false } = {}) => {
    const e = { key, shiftKey, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {} };
    for (const fn of [...doc.keydown]) fn(e);
    if (key === 'Tab' && !e.defaultPrevented) {
      const f = doc.body.querySelectorAll('button, input, textarea, summary');
      const i = f.indexOf(doc.activeElement);
      f[(i + (shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
    return e;
  };
  return doc;
}

const tick = () => new Promise((r) => setImmediate(r));

// Renders Forge with a remembered, already-granted folder, so the file browser
// (and its "+ New file" button) is on screen, then opens the New file dialog.
async function openNewFileDialog() {
  const document = fakeDocument();
  const reply = (result) => {
    const req = { result };
    setImmediate(() => req.onsuccess());
    return req;
  };
  const folder = {
    queryPermission: async () => 'granted',
    async *entries() { yield ['index.html', { kind: 'file' }]; },
  };
  const db = { transaction: () => ({ objectStore: () => ({ get: () => reply(folder) }) }) };
  const window = {
    showDirectoryPicker() {},
    EMBER: { esc: (s) => String(s), llmStatus: {} },
  };
  load('js/forge.js', [], {
    window,
    document,
    EMBER: window.EMBER,
    Store: { get: (k, d) => d, set() {} },
    indexedDB: { open: () => reply(db) },
  });
  const view = document.body.appendChild(document.createElement('div'));
  window.EMBER_MODULES.find((m) => m.id === 'forge').render(view);
  for (let i = 0; i < 10 && !view.querySelector('#fg-new'); i++) await tick();

  const opener = view.querySelector('#fg-new');
  assert.ok(opener, 'the "+ New file" button is on screen');
  opener.focus();
  opener.onclick();

  const dialog = document.body.querySelector('.fgd');
  assert.ok(dialog, 'the dialog opened');
  const field = dialog.querySelector('input');
  const cancel = dialog.querySelector('[data-r="cancel"]');
  const confirm = dialog.querySelector('[data-r="ok"]');
  return { document, view, opener, dialog, field, cancel, confirm };
}

test('dialog: has a dialog role, is modal, and is named and described', async () => {
  const { dialog } = await openNewFileDialog();
  assert.equal(dialog.attrs.role, 'dialog');
  assert.equal(dialog.attrs['aria-modal'], 'true');
  const byId = (attr) => dialog.querySelector('#' + dialog.attrs[attr]);
  assert.equal(byId('aria-labelledby').textContent.trim(), 'New file');
  assert.equal(byId('aria-describedby').textContent.trim(), 'A path inside the EMBER folder.');
});

test('dialog: focus starts in the field and Tab wraps inside the dialog', async () => {
  const { document, field, cancel, confirm } = await openNewFileDialog();
  assert.equal(document.activeElement, field);
  for (const next of [cancel, confirm, field]) {
    document.press('Tab');
    assert.equal(document.activeElement, next);
  }
});

test('dialog: Shift+Tab wraps inside the dialog', async () => {
  const { document, field, cancel, confirm } = await openNewFileDialog();
  for (const next of [confirm, cancel, field]) {
    document.press('Tab', { shiftKey: true });
    assert.equal(document.activeElement, next);
  }
});

test('dialog: Tab brings focus back if it has left the dialog', async () => {
  const { document, opener, field } = await openNewFileDialog();
  for (const shiftKey of [false, true]) {
    opener.focus();
    document.press('Tab', { shiftKey });
    assert.equal(document.activeElement, field);
  }
});

test('dialog: Escape cancels, closes it and returns focus to the opener', async () => {
  const { document, view, opener, field } = await openNewFileDialog();
  const listeners = document.keydown.size;
  field.value = 'js/typed-then-abandoned.js';   // confirming this would try to create it

  const e = document.press('Escape');
  await tick();

  assert.equal(e.defaultPrevented, true);
  assert.equal(document.body.querySelector('.fgd-scrim'), null);
  assert.equal(document.activeElement, opener);
  assert.equal(document.keydown.size, listeners - 1, 'the dialog removed its key handler');
  // a confirmed name would fail on this fake folder and open an error dialog
  assert.equal(view.querySelector('.fg-file').dataset.p, 'index.html');
});
