const test = require('node:test');
const assert = require('node:assert/strict');
const { annotate, japaneseDocumentContext } = require('../dist');

async function words(text, options) {
	const tokens = await annotate(text, options);
	assert.equal(tokens.map(t => t.text).join(''), text);
	for (const t of tokens.filter(t => t.isWord)) assert.equal(t.phoneticToken.map(p => p[0]).join(''), t.text);
	return tokens.filter(t => t.isWord);
}

async function gloss(text, form, options) {
	const token = (await words(text, options)).find(t => t.text === form);
	assert.ok(token, 'expected ' + form + ' in ' + text);
	return token.gloss;
}

test('split stems leave negative polarity and voice to the ending', async () => {
	for (const [text, expected] of [
		['分からない', ['understand', 'not']], ['知らなかった', ['know', 'not (past)']],
		['知られる', ['know', '(passive)']], ['いらない', ['need', 'not']],
		['知らぬ', ['know', 'not']], ['行かねえ', ['go', 'not']],
	]) assert.deepEqual((await words(text)).map(t => t.gloss), expected);
	assert.equal(await gloss('行かずに', 'ず'), 'without');
	assert.equal(await gloss('手なずけて', '手なずけて'), 'tame');
	assert.equal(await gloss('時間がなかった', 'なかった'), "there wasn't");
	assert.equal(await gloss('気づかなんだわい', 'なんだ'), 'not (past)');
});

test('interjections, endings and auxiliaries depend on their neighbours', async () => {
	assert.equal(await gloss('ねえ', 'ねえ'), 'hey');
	assert.equal(await gloss('いいねえ', 'ねえ'), 'right?');
	assert.equal(await gloss('聞かされてねえが', 'ねえ'), 'not');
	assert.equal(await gloss('食べてしまった', 'しまった'), 'ended up');
	assert.equal(await gloss('しまった！', 'しまった'), 'Oops');
	assert.equal(await gloss('ノール様', '様'), '-sama');
	assert.equal(await gloss('頼める', '頼める'), 'can ask');
});

test('distinguish particle roles and keep learner notation for case particles', async () => {
	for (const [text, form, expected] of [
		['私の本', 'の', "'s"], ['来たのは誰', 'の', '(nom.)'], ['どうしたの？', 'の', '?'],
		['言うが', 'が', 'but'], ['彼が来るから', 'が', ';'], ['彼が来るから', 'から', 'because'],
		['駅から', 'から', 'from'], ['静かに歩く', 'に', '(adv.)'], ['ひとりになる', 'に', 'into'],
	]) assert.equal(await gloss(text, form), expected, text);
});

test('a dictionary match cannot suppress independent grammatical endings', async () => {
	assert.deepEqual((await words('試すことができる')).map(t => t.text), ['試す','こと','が','できる']);
	assert.deepEqual((await words('何なんだ')).map(t => t.text), ['何','な','ん','だ']);
	assert.equal(await gloss('彼女に会ったことがある', 'こと'), 'experience');
	assert.equal(await gloss('なさそう', 'なさそう'), 'seems not');
	assert.equal(await gloss('よさそう', 'よさそう'), 'looks good');
	assert.equal(await gloss('そういえば', 'そういえば'), 'come to think of it');
	assert.equal(await gloss('何やらかした', 'やらかし'), 'mess up');
	assert.equal(await gloss('もうこの家', 'この'), 'this');
});

test('document evidence handles short cues but local evidence wins', async () => {
	const context = japaneseDocumentContext(['回復魔法が使える', '攻撃を弾く']);
	assert.equal(await gloss('ローヒール', 'ローヒール', {context}), 'low heal');
	assert.equal(await gloss('ローヒールで回復した', 'ローヒール'), 'low heal');
	assert.equal(await gloss('ローヒールの靴', 'ローヒール', {context}), 'low heels');
	assert.equal(await gloss('ローヒール', 'ローヒール'), 'low heels');
	assert.equal(await gloss('攻撃を弾く', '弾く'), 'deflect');
	assert.equal(await gloss('弾ける', '弾ける', {context}), 'can deflect');
	assert.equal(await gloss('水を弾く', '弾く', {context}), 'repel');
	assert.equal(await gloss('ピアノを弾く', '弾く', {context}), 'play');
	assert.deepEqual((await words('爆弾か？', {context}))[0].phoneticToken, [['爆','ばく'],['弾','だん']]);
	assert.equal((await words('弾く', {context}))[0].phoneticToken[0][1], 'はじ');
	assert.equal((await words('弾く', {context, readings:[{start:0,text:'弾',reading:'ひ'}]}))[0].gloss, 'play');
});

test('aligned readings and glosses are scoped to a single occurrence', async () => {
	const readings = [{start:2, text:'剣', reading:'ソード', gloss:'sword alias'}];
	const result = await words('剣と剣', {readings});
	assert.notEqual(result[0].gloss, 'sword alias');
	assert.deepEqual(result[2].phoneticToken, [['剣','そーど']]);
	assert.equal(result[2].gloss, 'sword alias');
	assert.deepEqual(await words('猫と犬', {readings}), await words('猫と犬'));
	const terms = new Map([['魔鉄', 'mana metal']]);
	const compound = await words('魔鉄製', {terms, readings:[{start:0,text:'魔鉄',reading:'マナメタル'}]});
	assert.equal(compound[0].gloss, 'made of mana metal');
	assert.deepEqual(compound[0].phoneticToken, [['魔鉄','まなめたる'],['製','せい']]);
	assert.equal(await gloss('レイン', 'レイン', {terms:new Map([['レイン','Rein']])}), 'Rein');
	assert.notEqual(await gloss('レイン', 'レイン'), 'Rein');
});

test('recognize obligations without changing bare conditions or lexical なる', async () => {
	for (const suffix of ['ねばならん','ねばならぬ','なければならない','ないといけない','なくてはならない','なきゃいけない','なくちゃいけない']) {
		assert.equal(await gloss('行か' + suffix, suffix), 'must');
	}
	assert.equal(await gloss('せねばならん', 'ねばならん'), 'must');
	assert.equal(await gloss('行かなければ • ならない', 'ならない'), "won't do");
	assert.equal(await gloss('しなければ！', 'なければ'), 'must');
	assert.equal(await gloss('時間がなければ帰る', 'なければ'), 'if not');
	assert.equal(await gloss('貴族にはならない', 'なら'), 'become');
	assert.equal(await gloss('ここ王都では', '王都'), 'royal capital');
	assert.deepEqual((await words('試すこともできる')).map(t => t.text), ['試す','こと','も','できる']);
});

test('resolve the governing word across caption breaks without losing lists', async () => {
	for (const [text, value] of [
		['君と話す', 'with'], ['父と母', 'and'], ['君と同じ', 'as'], ['盾となる', 'into'],
		['先生と • 呼ばれる', '❞'], ['好きだと • 言う', '❞'], ['死ぬと困る', 'if / when'],
	]) assert.equal(await gloss(text, 'と'), value, text);
});
