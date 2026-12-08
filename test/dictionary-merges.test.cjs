// Dictionary-guided merging (src/treatments/dictionary-merges.ts): adjacent tokens are joined when the joined text is a
// words2 row or a JMdict noun, within part-of-speech limits; numbers belong to the numbers treatment.
const assert = require('node:assert/strict');
const test = require('node:test');
const {annotate} = require('../dist');
const texts = async text => (await annotate(text)).map(t => t.text);
const token = async (text, word) => (await annotate(text)).find(t => t.text === word);

test('compounds Kuromoji splits are one word, with a whole-word gloss and reading', async () => {
	assert.deepEqual(await texts('路面電車の運賃'), ['路面電車', 'の', '運賃']);
	assert.equal((await token('パン屋の前', 'パン屋'))?.gloss, 'bakery');
	assert.equal((await token('時刻表を見て', '時刻表'))?.gloss, 'timetable');
	assert.equal((await token('運転免許証', '運転免許証'))?.gloss, "driver's license");
	assert.deepEqual((await token('タクシー乗り場', 'タクシー乗り場'))?.phoneticToken?.map(p => p[1] ?? p[0]).join(''), 'たくしーのりば');
});

test('the bundled Tokyo Tower entry is one word with an aligned reading, alone and in a sentence', async () => {
	const expected = [['東', 'とう'], ['京', 'きょう'], ['タ', 'た'], ['ワ', 'わ'], ['ー', 'ー']];
	for (const [input, words] of [
		['東京タワー', ['東京タワー']],
		['東京タワーに行きます。', ['東京タワー', 'に', '行き', 'ます', '。']],
	]) {
		const tokens = await annotate(input);
		assert.deepEqual(tokens.map(t => t.text), words);
		assert.equal(tokens[0].gloss, 'Tokyo Tower');
		assert.deepEqual(tokens[0].phoneticToken, expected);
	}
});

test('kana words Kuromoji breaks are joined back', async () => {
	assert.equal((await token('バスのりば', 'のりば'))?.gloss, 'place for boarding vehicles'); // not のり seaweed + ば
	assert.ok((await texts('みらい鉄道')).includes('みらい'));
	assert.ok((await texts('きっぷうりば')).includes('うりば'));
});

test('verb and auxiliary chains words2 knows are joined without a list entry', async () => {
	assert.ok((await texts('本があります')).includes('あります'));
	assert.ok((await texts('学生でした')).includes('でした'));
	assert.ok((await texts('駅はどこですか')).includes('ですか')); // か tagged 副助詞／並立助詞／終助詞
});

test('a words2 row joins its inflected forms, glossed by the row', async () => {
	const glossed = async text => (await annotate(text)).map(t => t.text + '=' + (t.gloss ?? ''));
	assert.ok((await glossed('すごく気になってて、')).includes('気になってて=curious'));
	assert.deepEqual((await glossed('気になります')), ['気になり=curious', 'ます=(polite)']);
	assert.deepEqual((await glossed('気にならない')), ['気になら=curious', 'ない=not']);
	assert.ok((await glossed('毎朝歯を磨いて')).includes('歯を磨いて=brush teeth'));
	// only where the text before the verb is the row's: 天気 + に + なる is not 気になる
	assert.deepEqual(await texts('天気になる'), ['天気', 'に', 'なる']);
});

test('EN→JA rows are translations, not units: they never join tokens', async () => {
	const row = (id, word_lang, word, gloss, gloss_lang) => ({id, word_lang, word, gloss, gloss_lang, is_core: true, is_human_verified: true, created_at: '2026-12-08T00:00:00Z'});
	const latestSBWords = [row(1, 'ja', 'どこ', 'where', 'en'), row(2, 'ja', 'ですか', 'is ?', 'en'), row(3, 'en', 'where is it', 'どこですか', 'ja')];
	assert.deepEqual((await annotate('駅はどこですか', { latestSBWords })).map(t => t.text), ['駅', 'は', 'どこ', 'ですか']);
});

test('never across clause particles, numbers or counters; には is one token (its words2 row)', async () => {
	assert.deepEqual(await texts('駅には'), ['駅', 'には']);
	assert.ok((await texts('勉強すると')).includes('と')); // と joins clauses: not すると "then"
	assert.ok((await texts('高いですが、')).includes('が')); // not ですが "but"
	assert.ok((await texts('一つ目の信号')).includes('目')); // not 一つ目 "one-eyed": the numbers treatment owns it
	assert.ok((await texts('18歳未満')).includes('歳')); // the counter stays with its number
});

test('words2 phrases and names are units without a list entry; re-splits still follow', async () => {
	assert.ok((await texts('背が高い人')).includes('背が高い')); // a particle inside a words2 row
	assert.ok((await texts('毎朝歯を磨く')).includes('歯を磨く'));
	assert.ok((await texts('どうやって行きますか')).includes('どうやって')); // adverb phrases
	assert.ok((await texts('ハリー・ポッター')).includes('ハリー・ポッター')); // ・ inside a words2 name
	assert.deepEqual((await texts('何でできていますか')).slice(0, 2), ['何', 'でできて']); // row 何でできて, re-split
});

test('a particle at either end of a words2 row is not trusted (私は, 前に), and いる + か is not いるか (dolphin)', async () => {
	assert.deepEqual(await texts('私は学生です'), ['私', 'は', '学生', 'です']);
	assert.ok((await texts('駅の前に')).includes('前'));
	assert.ok((await texts('そこにいるか')).includes('か'));
	assert.deepEqual(await texts('ふね'), ['ふね']); // ふ + ね: a one-kana "verb" before ね is a broken word
});
