// Offline-cache check: every local file index.html loads must be listed in
// sw.js ASSETS and exist on disk. Plain node, no installs.
// Run: node tests/sw-cache.test.js   (also picked up by `node --test`)
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

const norm = p => p.replace(/^\.\//, '').split(/[?#]/)[0];

// Local assets referenced by <script src> and <link href>.
function htmlAssets(src) {
  const out = new Set();
  for (const m of src.matchAll(/<(script|link)\b[^>]*>/gi)) {
    const attr = m[1].toLowerCase() === 'script' ? 'src' : 'href';
    const a = m[0].match(new RegExp('\\s' + attr + '\\s*=\\s*["\']([^"\']+)["\']', 'i'));
    if (!a || /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(a[1])) continue; // remote or absent
    out.add(norm(a[1]));
  }
  return out;
}

function swAssets(src) {
  const block = src.match(/const\s+ASSETS\s*=\s*\[([\s\S]*?)\]/);
  assert.ok(block, 'sw.js has no ASSETS array');
  return new Set([...block[1].matchAll(/['"]([^'"]+)['"]/g)].map(m => norm(m[1])));
}

const loaded = htmlAssets(html);
const cached = swAssets(sw);

test('index.html references local assets', () => {
  assert.ok(loaded.size > 0, 'no assets found in index.html');
});

test('every index.html asset is in sw.js ASSETS', () => {
  const missing = [...loaded].filter(a => !cached.has(a));
  assert.deepStrictEqual(missing, [], 'not cached by sw.js: ' + missing.join(', '));
});

test('every sw.js ASSET exists on disk', () => {
  const gone = [...cached].filter(a => a !== '' && a !== '.' && !fs.existsSync(path.join(root, a)));
  assert.deepStrictEqual(gone, [], 'listed in ASSETS but missing: ' + gone.join(', '));
});

test('sw.js caches the shell and registers fetch handling', () => {
  assert.ok(cached.has('index.html'), 'index.html must be cached for offline fallback');
  assert.match(sw, /addEventListener\(\s*['"]fetch['"]/);
  assert.match(sw, /cache\.addAll|c\.addAll/);
});
