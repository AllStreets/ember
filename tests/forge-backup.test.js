'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./load.js');

const IO = load('js/forge.js', ['window'], { window: {} }).window.EMBER_FORGE_IO;

// In-memory File System Access directory. `log` records every write in order;
// `failBackups` makes any write into _forge_backups/ reject.
function fakeDir({ failBackups = false } = {}, log = []) {
  function makeDir(name, path) {
    const kids = new Map();
    const d = {
      kind: 'directory', name, kids,
      async getDirectoryHandle(n, o = {}) {
        if (!kids.has(n)) {
          if (!o.create) throw new DOMException('not found: ' + n, 'NotFoundError');
          if (n === '_forge_backups' && failBackups) throw new DOMException('disk full', 'QuotaExceededError');
          kids.set(n, makeDir(n, path + n + '/'));
        }
        return kids.get(n);
      },
      async getFileHandle(n, o = {}) {
        if (!kids.has(n)) {
          if (!o.create) throw new DOMException('not found: ' + n, 'NotFoundError');
          kids.set(n, { kind: 'file', text: '' });
        }
        const f = kids.get(n);
        return {
          async getFile() { return { text: async () => f.text }; },
          async createWritable() {
            let buf = '';
            return { async write(t) { buf = t; }, async close() { f.text = buf; log.push(path + n); } };
          },
        };
      },
      async removeEntry(n) { kids.delete(n); },
    };
    return d;
  }
  const root = makeDir('', '');
  root.log = log;
  root.put = async (p, text) => {
    const parts = p.split('/'); let d = root;
    for (const s of parts.slice(0, -1)) d = await d.getDirectoryHandle(s, { create: true });
    d.kids.set(parts[parts.length - 1], { kind: 'file', text });
  };
  root.read = async (p) => {
    let d = root; const parts = p.split('/');
    for (const s of parts.slice(0, -1)) d = await d.getDirectoryHandle(s);
    return (await (await d.getFileHandle(parts[parts.length - 1])).getFile()).text();
  };
  return root;
}

const STAMP = '2026-01-01T00-00-00-000Z';

test('the backup is written before the file is overwritten', async () => {
  const dir = fakeDir();
  await dir.put('js/app.js', 'old');
  const r = await IO.saveEdit(dir, { stamp: STAMP, path: 'js/app.js', oldText: 'old', newText: 'new' });
  assert.equal(r.saved, true);
  assert.equal(r.backed, true);
  assert.deepEqual([...dir.log], ['_forge_backups/' + STAMP + '__js__app.js', 'js/app.js']);
  assert.equal(await dir.read('_forge_backups/' + STAMP + '__js__app.js'), 'old');
  assert.equal(await dir.read('js/app.js'), 'new');
});

test('Undo restores the original file from the backup', async () => {
  const dir = fakeDir();
  await dir.put('js/app.js', 'old');
  await IO.saveEdit(dir, { stamp: STAMP, path: 'js/app.js', oldText: 'old', newText: 'new' });
  assert.equal(await dir.read('js/app.js'), 'new');
  await IO.restore(dir, STAMP, 'js/app.js');
  assert.equal(await dir.read('js/app.js'), 'old');
});

test('a failed backup blocks the save unless the person confirms', async () => {
  const dir = fakeDir({ failBackups: true });
  await dir.put('a.js', 'old');
  let asked = null;
  const r = await IO.saveEdit(dir, { stamp: STAMP, path: 'a.js', oldText: 'old', newText: 'new',
    confirmUnbacked: async (e) => { asked = e.message; return false; } });
  assert.equal(r.saved, false);
  assert.equal(asked, 'disk full');
  assert.equal(await dir.read('a.js'), 'old');
  assert.equal(dir.log.length, 0);
  // with no confirmation callback at all, it also refuses
  const r2 = await IO.saveEdit(dir, { stamp: STAMP, path: 'a.js', oldText: 'old', newText: 'new' });
  assert.equal(r2.saved, false);
  assert.equal(await dir.read('a.js'), 'old');
});

test('a confirmed save without a backup writes the file, reports backed:false, and Undo has nothing to restore', async () => {
  const dir = fakeDir({ failBackups: true });
  await dir.put('a.js', 'old');
  const r = await IO.saveEdit(dir, { stamp: STAMP, path: 'a.js', oldText: 'old', newText: 'new',
    confirmUnbacked: async () => true });
  assert.deepEqual({ saved: r.saved, backed: r.backed }, { saved: true, backed: false });
  assert.equal(await dir.read('a.js'), 'new');
  await assert.rejects(() => IO.restore(dir, STAMP, 'a.js'));
  assert.equal(await dir.read('a.js'), 'new');
});
