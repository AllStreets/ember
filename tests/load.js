'use strict';
// Loads EMBER's classic browser scripts (top-level const, no exports) into a
// sandbox and returns the named bindings. No DOM, no network.
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

// A localStorage stand-in. Store enumerates with Object.keys(localStorage),
// so stored keys are exposed as enumerable own properties via a Proxy.
function memoryStorage() {
  const m = new Map();
  const api = {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
  return new Proxy(api, {
    ownKeys: () => [...m.keys()],
    getOwnPropertyDescriptor: (t, k) =>
      m.has(k) ? { enumerable: true, configurable: true, value: m.get(k) } : undefined,
  });
}

// Runs a file and returns an object of the requested top-level names.
function load(file, names, globals = {}) {
  const ctx = vm.createContext({ ...globals });
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  // The source starts with 'use strict', so evaluate it as its own script and
  // read the bindings back with a second script sharing the same global scope.
  vm.runInContext(src, ctx, { filename: file });
  return vm.runInContext('({' + names.join(',') + '})', ctx);
}

// For plain data only: a JSON round-trip moves it into this realm so
// deepEqual compares prototypes correctly.
function loadData(file, names) {
  return JSON.parse(JSON.stringify(load(file, names)));
}

module.exports = { load, loadData, memoryStorage, root };
