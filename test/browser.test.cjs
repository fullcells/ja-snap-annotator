const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const { gunzipSync } = require('node:zlib');
const { createHash } = require('node:crypto');
const { createBrowserAnnotator } = require('ja-snap-annotator/browser');

test('browser entry is data-free and externally initialized results match the full package', async () => {
  assert.ok(!Object.keys(require.cache).some(file => /snapshot\.json|prefixtrie.*\.js|jmdict-browser-data\.js/.test(file)));
  execFileSync(process.execPath, ['scripts/build-browser.mjs', '--assets']);
  const base = 'releases/browser/';
  const m = JSON.parse(readFileSync(base + 'v1.json'));
  assert.equal(m.version, require('../package.json').version);
  assert.equal(m.language, 'ja');
  function bytes(file) {
    const data = readFileSync(base + file.path);
    assert.equal(data.length, file.bytes);
    assert.equal(createHash('sha256').update(data).digest('hex'), file.sha256);
    return data;
  }
  assert.match(bytes(m.notices).toString(), /IPADIC|ipadic/);
  const assets = {
    language: m.language, schema: m.schema,
    readBytes: name => bytes(m.assets[name]),
    readJSON: async name => JSON.parse(gunzipSync(bytes(m.assets[name]))),
  };
  await assert.rejects(createBrowserAnnotator({ ...assets, schema: 99 }), /Expected/);
  await assert.rejects(createBrowserAnnotator({ ...assets, readJSON: async () => null }), /Invalid/);
  const { compactReadings, buildCompact } = await import('../scripts/build-compact.mjs');
  assert.throws(() => compactReadings(Buffer.from('[["猫",[["犬","いぬ"]]]]')), /reconstruct/);
  const compact = buildCompact(base);
  assert.equal(compact.schema, 2);
  assert.equal(compact.snapshot, m.snapshot);
  assert.deepEqual(JSON.parse(readFileSync(base + 'v1.json')), m);
  for (const name of ['words', 'kana', 'tokenizer']) assert.deepEqual(compact.assets[name], m.assets[name]);
  assert.ok(compact.assets.readings.bytes < m.assets.readings.bytes);
  const rows = JSON.parse(gunzipSync(bytes(compact.assets.readings)));
  for (const row of rows) row.unshift(row[0].map(part => part[0]).join(''));
  assert.ok(Buffer.from(JSON.stringify(rows)).equals(gunzipSync(bytes(m.assets.readings))));
  const worker = await createBrowserAnnotator(assets);
  const normal = require('../dist');
  for (const text of ['猫のひげは高い。', '明日は4時に会いましょう。', '今日は雨が降ります。\n駅で Aさんに会った！😊', '𠮷野家の前で路面電車に乗る。']) {
    const tokens = await worker.annotate(text);
    assert.deepEqual(tokens, await normal.annotate(text));
    assert.equal(tokens.map(t => t.text).join(''), text);
  }
});
