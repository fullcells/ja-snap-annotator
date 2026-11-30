const assert = require('node:assert/strict');
const test = require('node:test');

test('loading the server package defers the large dictionary until lookup', () => {
  const ja = require('../dist');
  const loaded = () => Object.keys(require.cache).filter(p => p.includes('/indexed-data/'));
  assert.equal(loaded().length, 0);
  assert.ok(!Object.keys(require.cache).some(p => p.endsWith('/jmdict-furigana.json')));
  assert.equal(ja.japaneseJmdictGloss('角', 'かど'), 'corner');
  assert.equal(ja.japaneseJmdictGloss('角', 'かく'), 'angle');
  assert.equal(loaded().length, 1);
});

test('browser and server dictionaries preserve alternatives and aligned fragments', () => {
  const indexed = require('../dist/readings/jmdict-index');
  const browser = require('../dist/readings/jmdict-index-browser');
  for (const text of ['角', '仔馬', '咥', '路面電車', '𠮷', '', 'constructor']) {
    assert.deepEqual(indexed.spellings(text), browser.spellings(text));
    assert.deepEqual(indexed.fragments(text), browser.fragments(text));
  }
});
