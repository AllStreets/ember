#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
// Forge self-test — proves Forge's edit pipeline is replicable, not a one-off.
// It loads the shipped js/llm.js and js/forge.js and runs a suite of diverse
// tasks through them against the REAL local model (Ollama), N times each,
// validating every result. Operates on in-memory copies of the real EMBER
// files — nothing is written to disk.
//
//   node forge-selftest.mjs                # 3 reps per task, qwen2.5-coder:7b
//   node forge-selftest.mjs 5 llama3.1:8b  # custom reps + model
//
// npm test runs the same suite with a stubbed model (tests/forge-selftest.test.js).
// The test render has no real page behind it, so it can't catch a script that
// looks for an element which isn't there.
// ─────────────────────────────────────────────────────────────────────────────
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import loader from './tests/load.js';

const { load, loadData } = loader;
const ROOT = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

// ── the shipped Forge, loaded without a browser ─────────────────────────────
function loadForge(fetchImpl) {
  const Store = { get: (k, d) => d, set() {} };            // no saved settings: LLM uses localhost
  const { LLM } = load('js/llm.js', ['LLM'], { Store, fetch: fetchImpl, TextDecoder });
  // what the test render needs: the app helpers, the data screens read, and a stand-in element
  const element = () => ({ innerHTML: '', value: '', style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} },
    addEventListener() {}, appendChild() {}, focus() {}, querySelector: element, querySelectorAll: () => [] });
  const EMBER = { esc: (s) => String(s ?? ''), num: (v, d = 0) => (isFinite(parseFloat(v)) ? parseFloat(v) : d), go() {} };
  const window = { EMBER_MODULES: [], EMBER };
  return load('js/forge.js', ['ForgePipeline', 'ForgeChecks'],
    { window, EMBER, Store, LLM, document: { createElement: element }, ...loadData('data/kb.js', ['KB', 'KB_CATS']) });
}

// ── checks ──────────────────────────────────────────────────────────────────
const arrLen = (text, name) => new Function(text + '\nreturn ' + name + '.length;')();
const balancedBraces = (t) => (t.match(/{/g) || []).length === (t.match(/}/g) || []).length;
const grew = (name) => (out, base) => { const n0 = arrLen(base, name), n1 = arrLen(out, name); return { ok: n1 >= n0 + 1, msg: `${name} ${n0}→${n1}` }; };

export const TASKS = [
  { name: 'append KB (Repair)', file: 'data/kb.js',
    instruction: 'Add 2 KB entries with cat "Repair": one on patching a leaking water container, one on repairing torn clothing/gear.',
    check: grew('KB') },

  { name: 'append KNOTS (ref)', file: 'data/ref.js',
    instruction: 'Add 1 KNOTS entry for the "bowline on a bight", matching the existing knot object shape.',
    check: grew('KNOTS') },

  { name: 'append PLANTS (guide)', file: 'data/guide.js',
    instruction: 'Add 1 PLANTS entry for common clover, matching the existing plant object shape.',
    check: grew('PLANTS') },

  { name: 'edit-block survival.js', file: 'js/survival.js',
    instruction: 'In the kb-entry template, add a data-cat attribute to the outer .kb-entry div set to EMBER.esc(e.cat).',
    check: (out) => ({ ok: /data-cat/.test(out), msg: /data-cat/.test(out) ? 'data-cat added' : 'attr missing' }) },

  { name: 'edit-block sw.js (ASSETS)', file: 'sw.js',
    instruction: "Add 'js/selftest-dummy.js' to the ASSETS array.",
    check: (out) => { const has = out.includes('js/selftest-dummy.js'); const app = out.includes('js/app.js'); return { ok: has && app, msg: has ? (app ? 'added, app.js kept' : 'DROPPED app.js!') : 'not added' }; } },

  { name: 'edit-block css', file: 'css/app.css',
    instruction: 'Add a CSS rule: .forge-selftest { color: #22d3ee }',
    check: (out) => { const has = out.includes('.forge-selftest'); return { ok: has && balancedBraces(out), msg: has ? (balancedBraces(out) ? 'rule added, braces balanced' : 'unbalanced braces') : 'rule missing' }; } },

  { name: 'create module js/selftest.js', file: 'js/selftest.js', create: true,
    instruction: "Create a module registered into window.EMBER_MODULES with id 'selftest', label 'Self Test', a desc, an inline <svg> icon, and render(view) that sets view.innerHTML to a card containing a heading. Fully self-contained.",
    check: (out) => ({ ok: /EMBER_MODULES/.test(out) && /selftest/.test(out) && /render/.test(out), msg: 'module registers + renders' }) },

  // the agent's whole path: plan → build each step → validate each file
  { name: 'plan + build a new tool', plan: true,
    instruction: "Add a Self Test tool: create the module js/selftest.js, then add 'js/selftest.js' to the ASSETS array in sw.js." },
];

const FILES = ['css/app.css', 'data/guide.js', 'data/kb.js', 'data/ref.js', 'index.html', 'js/survival.js', 'sw.js'];

async function once({ ForgePipeline: P, ForgeChecks }, task, model) {
  if (task.plan) {
    const { steps } = await P.planSteps(task.instruction, { files: FILES, map: FILES.map((p) => '- ' + p).join('\n'), model });
    if (!steps.length) return { ok: false, msg: 'no plan' };
    const runs = steps.map((s) => ({ ...s, status: 'pending' }));
    const results = await P.runSteps(runs, { goal: task.instruction, model, read: async (p) => read(p) });
    const bad = runs.filter((s) => s.status !== 'done');
    if (bad.length) return { ok: false, msg: bad.map((s) => `${s.file}: ${s.err || (s.v && s.v.msg) || s.status}`).join('; ') };
    const ok = results.length > 0 && results.every((r) => ForgeChecks.canSave(r));
    return { ok, msg: ok ? 'ready to save: ' + results.map((r) => r.path).join(', ') : 'nothing to save' };
  }
  const base = task.create ? '' : read(task.file);
  const out = await P.buildOne(task.file, task.create ? 'create' : 'edit', base, task.instruction, '', model);
  const v = ForgeChecks.validate(task.file, out, base);       // the same gate the review screen uses
  if (!v.ok) return { ok: false, msg: `${v.stage}: ${v.msg}` };
  return task.check(out, base);
}

export async function runSelftest({ reps = 3, model = 'qwen2.5-coder:7b', fetch: fetchImpl = globalThis.fetch, log = console.log } = {}) {
  const forge = loadForge(fetchImpl);
  log(`\nForge self-test · model=${model} · ${reps} reps/task · ${TASKS.length} tasks\n`);
  let passed = 0, total = 0;
  const tasks = [];
  for (const task of TASKS) {
    let pass = 0; const notes = [];
    for (let r = 0; r < reps; r++) {
      total++;
      try { const res = await once(forge, task, model); if (res.ok) { pass++; passed++; notes.push('ok:' + res.msg); } else notes.push('FAIL:' + res.msg); }
      catch (e) { notes.push('ERR:' + (e.message || e)); }
    }
    const bar = pass === reps ? 'PASS' : pass === 0 ? 'FAIL' : 'FLAKY';
    log(`[${bar}] ${pass}/${reps}  ${task.name}`);
    notes.forEach((n) => log('        · ' + n));
    tasks.push({ name: task.name, pass, notes });
  }
  log(`\nTOTAL: ${passed}/${total} (${Math.round(100 * passed / total)}%) — ${passed === total ? 'fully replicable' : 'see failures above'}\n`);
  return { passed, total, tasks };
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  await runSelftest({ reps: parseInt(process.argv[2] || '3', 10), model: process.argv[3] });
}
