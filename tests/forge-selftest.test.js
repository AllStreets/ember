'use strict';
// Runs forge-selftest.mjs with a stubbed Ollama, so the shipped pipeline
// (js/llm.js + js/forge.js) is exercised without a model or a network.
const test = require('node:test');
const assert = require('node:assert/strict');

const block = (search, replace) => `<<<<<<< SEARCH\n${search}\n=======\n${replace}\n>>>>>>> REPLACE`;
const fence = (code) => '```js\n' + code + '\n```';
const MODULE = `(window.EMBER_MODULES = window.EMBER_MODULES || []).push({ id: 'selftest', label: 'Self Test', desc: 'd', icon: '<svg></svg>', render(view) { view.innerHTML = '<div class="card"><h3>Self Test</h3></div>'; } });`;

// A scripted model: it answers by which kind of prompt Forge sent.
function scripted(system, user) {
  if (system.startsWith("You are FORGE's planner")) {
    return fence(JSON.stringify([
      { file: 'js/selftest.js', action: 'create', step: 'create the Self Test module' },
      { file: 'sw.js', action: 'edit', step: "list 'js/selftest.js' in ASSETS" },
    ]));
  }
  if (system.startsWith('You are FORGE, adding')) return "{ id: 'stub', cat: 'Repair', title: 'Stub', name: 'Stub', tags: [], html: 'x' },";
  if (system.startsWith('You are FORGE, editing js/survival.js')) {
    const line = user.split('\n').find((l) => l.includes('class="kb-entry'));
    return block(line, line.replace('class="kb-entry', 'data-cat="${EMBER.esc(e.cat)}" class="kb-entry'));
  }
  if (system.startsWith('You are FORGE, editing sw.js')) {
    const added = user.includes('selftest-dummy') ? 'js/selftest-dummy.js' : 'js/selftest.js';
    return block("'js/app.js',", `'js/app.js', '${added}',`);
  }
  if (system.startsWith('You are FORGE, editing css/app.css')) return block('', '.forge-selftest { color: #22d3ee }');
  if (system.startsWith('You are FORGE, the code engine')) return fence(MODULE);
  throw new Error('unexpected prompt: ' + system.slice(0, 80));
}

// Stands in for Ollama's streaming /api/chat. The reply arrives in small chunks,
// so the real stream parser in js/llm.js has to put it back together.
function stubFetch(reply, seen = []) {
  return async (url, init) => {
    const body = JSON.parse(init.body);
    seen.push({ url, body });
    const text = reply(body.messages[0].content, body.messages[1].content);
    const lines = (text.match(/[\s\S]{1,40}/g) || []).map((c) => JSON.stringify({ message: { content: c } })).join('\n') + '\n';
    const bytes = new TextEncoder().encode(lines);
    let at = 0;
    return { ok: true, body: { getReader: () => ({ async read() {
      if (at >= bytes.length) return { done: true };
      return { done: false, value: bytes.subarray(at, (at += 64)) };
    } }) } };
  };
}

async function run(reply, seen) {
  const { runSelftest, TASKS } = await import('../forge-selftest.mjs');
  return { TASKS, ...await runSelftest({ reps: 1, model: 'stub', fetch: stubFetch(reply, seen), log: () => {} }) };
}

test('self-test: every task passes through the shipped pipeline with a stubbed model', async () => {
  const seen = [];
  const r = await run(scripted, seen);
  assert.deepEqual(r.tasks.filter((t) => !t.pass).map((t) => [t.name, ...t.notes]), []);
  assert.equal(r.passed, r.TASKS.length);
  assert.ok(seen.every((q) => q.url === 'http://localhost:11434/api/chat' && q.body.model === 'stub'));
  // 3 appends + 3 edit blocks + 1 create, then one plan and its two steps
  assert.equal(seen.length, 10);
});

test('self-test: a model that returns unusable output fails every task', async () => {
  const r = await run(() => 'const = ;');
  assert.equal(r.passed, 0);
});
