'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { memoryStorage, root } = require('./load.js');

// Runs store.js, llm.js (and optionally advisor.js) in one sandbox with a stubbed fetch.
function sandbox(fetchImpl, extra = {}) {
  const calls = [];
  const ctx = vm.createContext({
    localStorage: memoryStorage(), Object, TextDecoder, JSON, Error, Promise,
    fetch: (url, init) => { calls.push({ url, init }); return fetchImpl(url, init); },
    ...extra,
  });
  for (const f of ['js/store.js', 'js/llm.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
  }
  return { ctx, calls, LLM: vm.runInContext('LLM', ctx), Store: vm.runInContext('Store', ctx) };
}

const jsonRes = (body, ok = true, status = 200) => ({ ok, status, json: async () => body });
function streamRes(chunks, status = 200) {
  const enc = new TextEncoder();
  let i = 0;
  return {
    ok: status < 400, status,
    body: { getReader: () => ({ read: async () => (i < chunks.length ? { value: enc.encode(chunks[i++]), done: false } : { value: undefined, done: true }) }) },
  };
}

test('status: online lists models and selects the first when none is saved', async () => {
  const { LLM, calls, Store } = sandbox(async () => jsonRes({ models: [{ name: 'llama3.2' }, { name: 'qwen2.5:7b' }] }));
  const s = await LLM.status();
  assert.equal(calls[0].url, 'http://localhost:11434/api/tags');
  assert.equal(s.online, true);
  assert.equal(JSON.stringify(s.models), '["llama3.2","qwen2.5:7b"]');
  assert.equal(s.model, 'llama3.2');
  assert.equal(Store.get('llm.model'), 'llama3.2');
});

test('status: keeps a saved model that is installed', async () => {
  const { LLM } = sandbox(async () => jsonRes({ models: [{ name: 'a' }, { name: 'b' }] }));
  LLM.setModel('b');
  assert.equal((await LLM.status()).model, 'b');
});

test('status: offline when fetch rejects or the host answers with an error', async () => {
  const down = sandbox(async () => { throw new Error('refused'); });
  const a = await down.LLM.status();
  assert.equal(a.online, false);
  assert.equal(a.error, 'refused');
  const bad = sandbox(async () => jsonRes({}, false, 500));
  const b = await bad.LLM.status();
  assert.equal(b.online, false);
  assert.equal(b.error, 'tags 500');
});

test('setHost trims trailing slashes and is used for requests', async () => {
  const { LLM, calls } = sandbox(async () => jsonRes({ models: [] }));
  LLM.setHost('http://example.test:1234//');
  await LLM.status();
  assert.equal(calls[0].url, 'http://example.test:1234/api/tags');
});

test('chat: POSTs to /api/chat and streams tokens across split chunks', async () => {
  const lines = [
    '{"message":{"content":"Hel"}}\n{"message":{"con',
    'tent":"lo"}}\n',
    '{"done":true}\n',
  ];
  const { LLM, calls } = sandbox(async () => streamRes(lines));
  LLM.setModel('llama3.2');
  const toks = [];
  const msgs = [{ role: 'user', content: 'hi' }];
  const full = await LLM.chat(msgs, (t) => toks.push(t), { num_ctx: 8192 });
  assert.equal(full, 'Hello');
  assert.equal(JSON.stringify(toks), '["Hel","lo"]');
  assert.equal(calls[0].url, 'http://localhost:11434/api/chat');
  assert.equal(calls[0].init.method, 'POST');
  const body = JSON.parse(calls[0].init.body);
  assert.equal(body.model, 'llama3.2');
  assert.equal(body.stream, true);
  assert.equal(body.messages[0].content, 'hi');
  assert.equal(body.options.num_ctx, 8192);
  assert.equal(body.options.temperature, 0.6);
  assert.equal('num_predict' in body.options, false);
});

test('chat: unreachable host throws an offline error', async () => {
  const { LLM } = sandbox(async () => { throw new TypeError('failed'); });
  await assert.rejects(LLM.chat([], null), (e) => e.offline === true && e.message === 'Local LLM unreachable');
});

test('chat: 404 explains how to pull the model, other errors report the status', async () => {
  const nf = sandbox(async () => ({ ok: false, status: 404 }));
  await assert.rejects(nf.LLM.chat([], null, { model: 'foo' }), /ollama pull foo/);
  const err = sandbox(async () => ({ ok: false, status: 500 }));
  await assert.rejects(err.LLM.chat([], null, { model: 'foo' }), /LLM error 500/);
});

test('advisor view shows the medication and food-safety warning, online or offline', () => {
  for (const online of [true, false]) {
    let registered;
    const EMBER = { llmStatus: { online, models: [], model: '' }, esc: (s) => String(s) };
    const { ctx } = sandbox(async () => jsonRes({}), { EMBER, window: { EMBER_MODULES: [], EMBER } });
    vm.runInContext(fs.readFileSync(path.join(root, 'js/advisor.js'), 'utf8'), ctx, { filename: 'js/advisor.js' });
    registered = vm.runInContext('window.EMBER_MODULES[0]', ctx);
    const el = () => ({ innerHTML: '', style: {}, classList: { add() {}, remove() {} }, addEventListener() {}, querySelector() { return el(); }, querySelectorAll() { return []; } });
    const view = el();
    registered.render(view);
    assert.match(view.innerHTML, /medication/i);
    assert.match(view.innerHTML, /eat/i);
    assert.match(view.innerHTML, /can sound sure and still be wrong/);
  }
});
