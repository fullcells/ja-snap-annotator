import type { AnnotatedToken } from '../types';
import type { JapaneseReadingHint } from '../readings/source-hints';

/** Cue-local sense evidence takes priority over these weaker document defaults. */
export type JapaneseDocumentContext = {
	healingMagic?: boolean;
	deflection?: boolean;
};

export function japaneseDocumentContext(texts: readonly string[]): JapaneseDocumentContext {
	return {
		healingMagic: texts.some(s => /回復魔法|治癒魔法|回復スキル|ローヒール.{0,12}(?:無毒化|治[せす])/.test(s)),
		deflection: texts.some(s => /パリイ|パリィ|(?:攻撃|打撃|矢|剣)を.{0,8}弾[かきくけこい]/.test(s)),
	};
}

export function applyDocumentGlosses(
	tokens: AnnotatedToken[], context: JapaneseDocumentContext = {}, hints: readonly JapaneseReadingHint[] = [],
): AnnotatedToken[] {
	const text = tokens.map(t => t.text).join('');
	let at = 0;
	return tokens.map((token): AnnotatedToken => {
		const s = token.text, start = at;
		at += s.length;
		if (!token.isWord) return token;
		const left = text.slice(Math.max(0, start - 20), start);
		const near = left + text.slice(at, at + 20);
		if (s === 'ローヒール') {
			if (/靴|履[くいき]|パンプス|ブーツ|サンダル|ハイヒール/.test(near)) return token;
			if (context.healingMagic || /回復|治癒|無毒化|魔法|治[せす]|唱え/.test(near)) return { ...token, gloss: 'low heal' };
		}
		// Check the verb token itself, never the last character of a noun like 爆弾.
		if (!/^弾[かきくけこい]/.test(s) || token.phoneticToken?.[0]?.[0] !== '弾') return token;
		const explicit = hints.find(h => h.start === start && h.text === '弾')?.reading;
		const music = /ピアノ|ギター|楽器|演奏|バイオリン|ヴァイオリン|琴|曲|ベース|三味線/.test(near);
		const repel = /(?:水|雨|油|汚れ)を\s*$/.test(left);
		const burst = /^弾け/.test(s) && /(?:泡|風船|実|笑顔|炭酸|火花)が\s*$/.test(left);
		const deflect = context.deflection || /(?:攻撃|打撃|矢|剣|石|ボール)を.{0,8}$/.test(left) || /^弾き返/.test(s);
		if (explicit === 'ひ' || (!explicit && music)) {
			return { ...token, phoneticToken: [['弾', 'ひ'], ...token.phoneticToken.slice(1)], gloss: /^弾け/.test(s) ? 'can play' : 'play' };
		}
		if (!repel && !burst && !deflect && explicit !== 'はじ') return token;
		const gloss = burst ? 'burst' : repel ? 'repel' : /^弾(?:け|き返せ)/.test(s) ? 'can deflect' : 'deflect';
		return { ...token, phoneticToken: [['弾', 'はじ'], ...token.phoneticToken.slice(1)], gloss };
	});
}
