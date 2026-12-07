const assert = require('node:assert/strict');
const test = require('node:test');
const { getSnapshotPlaceNames, placeNamesFromRows } = require('../dist');

test('names places by ISO code from the bundled words2 snapshot', async () => {
	const names = await getSnapshotPlaceNames();
	assert.deepEqual(names.get('NZ'), { local: 'ニュージーランド', english: 'New Zealand' });
	assert.deepEqual(names.get('FR'), { local: 'フランス', english: 'France' });
	assert.ok(names.size >= 198, `expected at least 198 places, got ${names.size}`);
});

test('prefers a human-verified place name, then the earliest row', () => {
	const row = (id, gloss_lang, gloss, is_human_verified = false) => ({
		id, word_lang: 'iso3166', word: 'NZ', gloss_lang, gloss, is_core: true, created_at: '', is_human_verified,
	});
	const names = placeNamesFromRows([row(1, 'ja', 'ニュージランド'), row(2, 'ja', 'ニュージーランド', true), row(3, 'en', 'New Zealand')]);
	assert.deepEqual(names.get('NZ'), { local: 'ニュージーランド', english: 'New Zealand' });
	assert.equal(placeNamesFromRows([row(1, 'ja', 'ニュージーランド')]).size, 0, 'a place needs an English name too');
});
