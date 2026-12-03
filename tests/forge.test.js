'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./load.js');

// Forge's checks, loaded without a browser. smokeTest evals candidate module
// code and calls render() on a detached node, so give it a window and a
// document that can make an element.
function freshForge() {
  const window = { EMBER_MODULES: [] };
  const document = { createElement: () => ({}) };
  const { ForgeChecks } = load('js/forge.js', ['ForgeChecks'], { window, document });
  return { F: ForgeChecks, window };
}

const SHELL = `<div id="app"><nav id="nav"></nav><main id="view"></main></div>
<script src="js/store.js"></script>
<script src="js/home.js"></script>
<script src="js/app.js"></script>`;

const GOOD_MODULE = `(window.EMBER_MODULES = window.EMBER_MODULES || []).push({ id: 'x', render(view) { view.innerHTML = 'hi'; } });`;
const CRASHING_MODULE = `(window.EMBER_MODULES = window.EMBER_MODULES || []).push({ id: 'x', render(view) { view.querySelector('#nope').click(); } });`;

// ── Syntax ──────────────────────────────────────────────────────────────────
test('syntax: valid js, json and webmanifest pass', () => {
  const { F } = freshForge();
  assert.equal(F.checkSyntax('js/a.js', 'const a = 1;').ok, true);
  assert.equal(F.checkSyntax('data/a.json', '{"a":1}').ok, true);
  assert.equal(F.checkSyntax('manifest.webmanifest', '{"name":"x"}').ok, true);
});

test('syntax: broken js, json and webmanifest fail with a message', () => {
  const { F } = freshForge();
  for (const [p, t] of [['js/a.js', 'const = ;'], ['data/a.json', '{oops'], ['manifest.webmanifest', '{"a":}']]) {
    const r = F.checkSyntax(p, t);
    assert.equal(r.ok, false, p);
    assert.ok(r.msg.length > 0, p);
  }
});

test('syntax: other file types are not parsed', () => {
  const { F } = freshForge();
  assert.equal(F.checkSyntax('css/app.css', '{{ not css').ok, true);
});

// ── App shell ───────────────────────────────────────────────────────────────
test('app shell: an intact index.html passes', () => {
  const { F } = freshForge();
  assert.equal(F.checkHtml(SHELL, SHELL).ok, true);
});

test('app shell: adding a script is allowed', () => {
  const { F } = freshForge();
  assert.equal(F.checkHtml(SHELL + '\n<script src="js/new.js"></script>', SHELL).ok, true);
});

test('app shell: missing app, view or nav element fails', () => {
  const { F } = freshForge();
  for (const id of ['id="app"', 'id="view"', 'id="nav"']) {
    const r = F.checkHtml(SHELL.replace(id, 'id="gone"'), SHELL);
    assert.equal(r.ok, false, id);
    assert.ok(r.msg.includes(id), id);
  }
});

test('app shell: dropping js/app.js fails', () => {
  const { F } = freshForge();
  const r = F.checkHtml(SHELL.replace('js/app.js', 'js/other.js'), '');
  assert.equal(r.ok, false);
  assert.match(r.msg, /js\/app\.js/);
});

test('app shell: dropping a script the old index.html loaded fails and names it', () => {
  const { F } = freshForge();
  const r = F.checkHtml(SHELL.replace('<script src="js/home.js"></script>', ''), SHELL);
  assert.equal(r.ok, false);
  assert.match(r.msg, /js\/home\.js/);
});

// ── Test render ─────────────────────────────────────────────────────────────
test('test render: a module that renders cleanly passes, and the registry is restored', () => {
  const { F, window } = freshForge();
  const before = window.EMBER_MODULES;
  const r = F.smokeTest('js/x.js', GOOD_MODULE);
  assert.equal(r.ok, true);
  assert.notEqual(r.skipped, true);
  assert.equal(window.EMBER_MODULES, before);
  assert.equal(window.EMBER_MODULES.length, 1); // only Forge itself; the candidate was not kept
});

test('test render: a module whose render() throws fails with its message, and the registry is restored', () => {
  const { F, window } = freshForge();
  const before = window.EMBER_MODULES;
  const r = F.smokeTest('js/x.js', CRASHING_MODULE);
  assert.equal(r.ok, false);
  assert.ok(r.msg.length > 0);
  assert.equal(window.EMBER_MODULES, before);
});

test('test render: files that are not self-registering screens are skipped', () => {
  const { F } = freshForge();
  assert.equal(F.smokeTest('js/x.js', 'const a = 1;').skipped, true);
  assert.equal(F.smokeTest('js/app.js', GOOD_MODULE).skipped, true);
  assert.equal(F.smokeTest('js/store.js', GOOD_MODULE).skipped, true);
  assert.equal(F.smokeTest('js/llm.js', GOOD_MODULE).skipped, true);
});

// ── validate(): the whole gate, in order ────────────────────────────────────
test('validate: reports the stage that failed', () => {
  const { F } = freshForge();
  const syn = F.validate('js/x.js', 'const = ;');
  assert.equal(syn.ok, false); assert.equal(syn.stage, 'syntax');
  const html = F.validate('index.html', '<p>blank</p>', SHELL);
  assert.equal(html.ok, false); assert.equal(html.stage, 'html');
  const render = F.validate('js/x.js', CRASHING_MODULE);
  assert.equal(render.ok, false); assert.equal(render.stage, 'render');
  assert.equal(F.validate('js/x.js', GOOD_MODULE).ok, true);
  assert.equal(F.validate('index.html', SHELL, SHELL).ok, true);
});

test('validate: a syntax error stops the gate before the render is tried', () => {
  const { F } = freshForge();
  // contains EMBER_MODULES, so a render would be attempted if syntax did not stop it
  assert.equal(F.validate('js/x.js', GOOD_MODULE + ' const = ;').stage, 'syntax');
});

// ── Failing files cannot be ticked for save ─────────────────────────────────
function result(over) {
  return { path: 'js/x.js', action: 'edit', status: 'done', text: 'const a = 1;', base: '', include: true, stepFails: 0, v: { ok: true }, ...over };
}

test('a file that passed every check can be ticked, and starts ticked', () => {
  const { F } = freshForge();
  const r = result();
  assert.equal(F.canSave(r), true);
  const html = F.pickBox(r, 0);
  assert.match(html, /\bchecked\b/);
  assert.doesNotMatch(html, /\bdisabled\b/);
});

test('a file that failed a check gets a disabled, unticked box even if include was set', () => {
  const { F } = freshForge();
  for (const stage of ['syntax', 'html', 'render']) {
    const r = result({ v: { ok: false, stage, msg: 'bad' } });
    assert.equal(F.canSave(r), false, stage);
    const html = F.pickBox(r, 3);
    assert.match(html, /\bdisabled\b/, stage);
    assert.doesNotMatch(html, /\bchecked\b/, stage);
    assert.match(html, /aria-describedby="fg-st-3"/);
  }
});

test('a file with steps that did not apply cannot be ticked', () => {
  const { F } = freshForge();
  const r = result({ stepFails: 1 });
  assert.equal(F.canSave(r), false);
  assert.match(F.pickBox(r, 0), /\bdisabled\b/);
});

test('files that errored, are still working or have no text cannot be saved', () => {
  const { F } = freshForge();
  assert.equal(F.canSave(result({ status: 'error' })), false);
  assert.equal(F.canSave(result({ status: 'working' })), false);
  assert.equal(F.canSave(result({ text: '' })), false);
});

test('a real failing check feeds the gate: broken code from validate() is not saveable', () => {
  const { F } = freshForge();
  const text = 'const = ;';
  const r = result({ text, v: F.validate('js/x.js', text) });
  assert.equal(F.canSave(r), false);
  assert.match(F.pickBox(r, 0), /\bdisabled\b/);
});
