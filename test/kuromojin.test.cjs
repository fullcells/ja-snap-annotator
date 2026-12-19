const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const { annotate, configure } = require('../dist');
const { KuromojinAnalyzer } = require('../dist/tokenization/kuromojin');
const { morphemeSpans } = require('../dist/shared/morphemes');

test('a failed initial load can be retried, and concurrent callers share the successful load', async () => {
  configure({ dictionaryPath: path.join(__dirname, 'missing.dict') });
  await assert.rejects(annotate('駅'), { code: 'ENOENT' });

  configure({ dictionaryPath: require.resolve('kuromojin/dict/kuromojin.dict') });
  const results = await Promise.all([annotate('猫'), annotate('駅'), annotate('猫')]);
  assert.equal(results[0][0].gloss, 'cat');
  assert.equal(results[1][0].gloss, 'train station');
  assert.deepEqual(results[2], results[0]);
  assert.throws(() => configure({}), /before its first annotation/);
});

test('punctuation retains the former sentence boundaries, including the following conjunction', async () => {
  for (const mark of ['。', '、']) {
    const tokens = await annotate('あります' + mark + 'なぜならJavaScriptは');
    assert.deepEqual(tokens.map(t => t.text), ['あります', mark, 'なぜなら', 'JavaScript', 'は']);
  }
});

test('emoji sequences and supplementary kanji preserve text, readings and contextual glosses', async () => {
  for (const input of [
    '🍎🍇🍎🥕🍒今日は雨が降ります。',
    '👩🏽‍💻テスト🇯🇵と𠮷野家🍎\n駅です。',
    'あ🍎🍇🍎🥕🍒いうえお',
    '𠮷野家、🍎駅まで路面電車で行きます。',
    '明日1️⃣、気になってて困った。',
  ]) {
    const tokens = await annotate(input);
    assert.equal(tokens.map(t => t.text).join(''), input);
    for (const t of tokens) {
      if (t.phoneticToken) assert.equal(t.phoneticToken.map(p => p[0]).join(''), t.text);
    }
    if (input.includes('雨')) assert.equal(tokens.find(t => t.text === '降り')?.gloss, 'rain');
    if (input.includes('路面電車')) assert.equal(tokens.find(t => t.text === '路面電車')?.gloss, 'tram');
    if (input.includes('気になってて')) assert.ok(tokens.some(t => t.text === '気になってて'));
  }

  const tokens = await annotate('日本語。🍎ドアが開きます。本を開きます。');
  assert.deepEqual(tokens.filter(t => t.text === '開き').map(t => t.phoneticToken[0][1]), ['あ', 'ひら']);
});

test('the adapter gives Kuroshiro fresh tokens and whole-document UTF-16 positions', async () => {
  const analyzer = new KuromojinAnalyzer();
  await analyzer.init();
  const text = '🇯🇵猫、👩🏽‍💻𠮷。\n🍎駅まで行きます。';
  const parsed = await analyzer.parse(text);
  let offset = 0;
  for (const m of morphemeSpans(parsed)) {
    assert.equal(m.verbose.word_position, offset + 1);
    assert.equal(text.slice(m.start, m.end), m.surface_form);
    offset = m.end;
  }
  assert.equal(offset, text.length);
  parsed[0].surface_form = 'changed';
  assert.equal((await analyzer.parse(text)).map(m => m.surface_form).join(''), text);
  assert.equal(analyzer.isOneMorpheme('では'), true);
  assert.equal(analyzer.isOneMorpheme('猫。犬'), false);
  assert.equal(analyzer.isOneMorpheme(''), false);
});
