const assert = require('node:assert/strict');
const test = require('node:test');
const { IDBFactory } = require('fake-indexeddb');
const { loadBrowserDictionary } = require('../dist/tokenization/dictionary-cache');

function storage(t, factory = new IDBFactory()) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: factory });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'indexedDB', previous);
    else delete globalThis.indexedDB;
  });
}

const url = 'https://example.test/kuromojin.dict';
const read = async () => new Uint8Array([42]);
const offline = async () => { throw new Error('offline'); };
const decode = async bytes => {
  if (bytes[0] !== 42) throw new Error('invalid dictionary');
  return bytes[0];
};

test('the compressed dictionary can be reused offline only for the matching URL and version', async t => {
  storage(t);
  assert.equal(await loadBrowserDictionary(url, 'v1', read, decode), 42);
  assert.equal(await loadBrowserDictionary(url, 'v1', offline, decode), 42);
  await assert.rejects(loadBrowserDictionary(url, 'v2', offline, decode), /offline/);
  await assert.rejects(loadBrowserDictionary(url + '?new', 'v1', offline, decode), /offline/);
  assert.equal(await loadBrowserDictionary(url, 'v2', read, decode), 42);
  assert.equal(await loadBrowserDictionary(url, 'v2', offline, decode), 42);
});

test('invalid downloads are never cached and a corrupt cached entry is replaced', async t => {
  storage(t);
  const bad = async () => new Uint8Array([0]);
  await assert.rejects(loadBrowserDictionary(url, 'v1', bad, decode), /invalid dictionary/);
  await assert.rejects(loadBrowserDictionary(url, 'v1', offline, async () => 0), /offline/);
  // Simulate a previously stored record no longer accepted by the decoder.
  await loadBrowserDictionary(url, 'v1', bad, async () => 0);
  assert.equal(await loadBrowserDictionary(url, 'v1', read, decode), 42);
  assert.equal(await loadBrowserDictionary(url, 'v1', offline, decode), 42);
});

test('disabled storage permits an ordinary dictionary download and decode', async t => {
  storage(t, { open() { throw new Error('storage disabled'); } });
  assert.equal(await loadBrowserDictionary(url, 'v1', read, decode), 42);
});
