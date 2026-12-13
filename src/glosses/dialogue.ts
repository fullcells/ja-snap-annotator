import type { AnnotatedToken } from '../types';
import { morphemeSpans, type JapaneseMorpheme } from '../shared/morphemes';

// Sense distinctions for forms that are also independent words. Consult the
// analyzer's span and conjugation, not a suffix match against the entire cue.
const finalParticles = new Map([
	['ぜ', '!'], ['のう', 'right?'], ['わ', '(emphasis)'], ['わい', '(emphasis)'],
	['かい', '?'], ['なあ', '(feeling)'], ['の', '?'],
]);
const quoteVerbs = new Set(['言う','いう','思う','考える','感じる','気づく','伝える','呼ぶ','申す','誓う','聞く','おっしゃる','書く','話す','知る','信じる','答える','願う']);
const needsNegative = /^(?:ない|なかっ|なけれ|なく|なきゃ|ぬ|ず|ね[えぇば]|ん)/;
const isVerbStem = (m?: JapaneseMorpheme) => m?.pos === '動詞' && m.conjugated_form?.startsWith('未然');

export function applyJapaneseDialogueGlosses(
	tokens: AnnotatedToken[], morphemes: JapaneseMorpheme[], lookup: (word: string) => string | null,
): AnnotatedToken[] {
	const text = tokens.map(t => t.text).join('');
	const ms = morphemeSpans(morphemes);
	const byStart = new Map(ms.map((m, i) => [m.start, i]));
	let at = 0;
	return tokens.map((token, index) => {
		const s = token.text, start = at;
		at += s.length;
		if (!token.isWord) return token;
		const i = byStart.get(start);
		if (i == null) return token;
		const m = ms[i], prev = ms[i - 1], next = ms[i + 1];
		const pos = m.pos, detail = m.pos_detail_1, base = m.basic_form;
		const left = text.slice(Math.max(0, start - 16), start);
		const right = text.slice(at, at + 16);
		const gloss = (value: string) => ({ ...token, gloss: value });
		const negative = needsNegative.test(right);
		const before = tokens[index - 1]?.text;
		const after = tokens[index + 1]?.text;

		if (s === 'なかった') return gloss(pos === '助動詞' ? 'not (past)' :
			/(では|じゃ|たくも)$/.test(left) ? 'was not' : "there wasn't");
		if (base === 'しまう' && detail === '非自立' && /[てで]$/.test(left)) return gloss(s === 'しまった' ? 'ended up' : 'end up');
		if (s === 'じゃ' && (pos !== '接続詞' || negative)) {
			if (negative) return gloss('be');
			if (pos === '助動詞' || /^(?:[のわぞてとがいな]|[！？…]|$)/.test(right)) return gloss('is');
			return gloss('as for');
		}
		if (s === 'ねえ' || s === 'ねぇ') {
			// Some colloquial negatives are tagged as interjections. Keep いいねえ and initial ねえ.
			if (base === 'ない' || (m.surface_form === 'ね' && /[てで]$/.test(left)) || isVerbStem(prev) || /(?:じゃ|しか|キリが|やれ)(?: • )?$/.test(left)
				|| (/[てで]$/.test(left) && /^(?:よ|が|だろ|んだ)/.test(right))) {
				return gloss('not');
			}
		}
		if (pos === '助動詞' && base === 'ぬ') {
			if (s === 'ね' && after === 'ば') return gloss('not');
			if (s === 'ず') return gloss('without');
			if (s === 'ぬ') return gloss('not');
		}
		if (s === 'なかっ' && base === 'ない' && after === 'たら') return gloss('not');
		if (s === 'ん' && (isVerbStem(prev) || (pos === '助動詞' && prev?.pos === '動詞' && prev.conjugated_form !== '基本形'))) return gloss('not');
		if (s === 'れん' && base === 'れる' && detail === '接尾') return gloss('not (passive)');
		if (s === 'た' && base === 'た') return gloss('-ed');
		if (s === 'てる' && base === 'てる') return gloss('-ing');
		if (s === '出ろ') return { ...gloss('get out'), phoneticToken: [['出', 'で'], ['ろ']] };
		if (s === '外' && /^に(?:出|逃|退避|導)/.test(right)) return { ...token, phoneticToken: [['外', 'そと']] };
		if ((s === 'いる' || s === 'いた') && detail === '非自立' && /[てで]$/.test(left)) return gloss(s === 'いた' ? 'was -ing' : '-ing');
		if (s === 'れる' && detail === '接尾' && prev?.pos === '動詞' && prev.conjugated_type?.startsWith('五段')) return gloss('(passive)');
		if (s === 'な' && base === 'だ' && after === 'ん') return gloss('-');
		if (s === 'ん' && detail === '非自立' && before === 'な' && prev?.basic_form === 'だ') return gloss('(expl.)');

		if (s === 'よう' && pos === '名詞') {
			if (detail === '接尾') return gloss('way');
			if (/^[だで]/.test(right)) return gloss('seems');
			return gloss(/^な/.test(right) ? 'like' : 'so that');
		}
		if (s === 'もん' && detail === '非自立') return gloss('thing');
		if (s === '様' && (detail === '接尾' || /[「“]$/.test(left))) return { ...gloss('-sama'), phoneticToken: [['様', 'さま']] };
		if (s === '気' && /^(が|も|は)し/.test(right)) return gloss('feeling');
		if (s === '気' && /^(は|が|に|か)/.test(right) && prev?.pos === '動詞') return gloss('intention');
		if (s === '方' && before && /^が(?: • )?(いい|よい|よさそう)/.test(right)) return gloss('better');
		if (s === '前' && /(?:秒|分|時間|日|週間|月|年)(?:も)?$/.test(left) && /^に(?:なる|なっ)/.test(right)) return gloss('ago');
		if (s === 'なければ' && pos === '助動詞' && isVerbStem(prev) && /^[！!]/.test(right)) return gloss('must');
		if (s === '起き' && /何が$/.test(left)) return gloss('happen');

		if (pos === '助詞' && m.end === at) {
			if (detail === '終助詞' && finalParticles.has(s)) return gloss(s === 'の' && !/^[?？]/.test(right) ? '(expl.)' : finalParticles.get(s)!);
			if (detail === '接続助詞') {
				if (s === 'が') return gloss('but');
				if (s === 'から') return gloss('because');
				if (s === 'のに') return gloss('although');
				if (s === 'と' && token.gloss === 'and' && prev && ['動詞','助動詞','形容詞'].includes(prev.pos)) return gloss('if / when');
			}
			if (s === 'に' && detail === '副詞化') return gloss('(adv.)');
			if (s === 'に' && next?.pos === '動詞' && ['なる','なれる'].includes(next.basic_form) && prev && prev.surface_form !== '一緒' && prev.pos_detail_1 !== '副詞可能') return gloss('into');
			if (s === 'と') {
				// Do not let a subtitle line break turn a quotation into a list.
				const gap = right.match(/^[\s•]*/)?.[0].length ?? 0;
				const governor = gap ? ms[byStart.get(at + gap) ?? -1] : next;
				const verb = governor?.basic_form;
				if (prev?.pos === '名詞') {
					if (['話す','話し合う','戦う','会う','遊ぶ','組む','付き合う'].includes(verb)) return gloss('with');
					if (verb === '同じ' || verb === '同様') return gloss('as');
					if (verb === '違う' || verb === '異なる') return gloss('from');
					if (verb === 'なる') return gloss('into');
				}
				if (verb === '呼ぶ' || (quoteVerbs.has(verb) && (m.pos_detail_2 === '引用' || /[だたるういん」”]$/.test(left)))) return gloss('❞');
			}
			if (s === 'という' && (/^(?:こと|の|わけ|もの|話|夢|記録|ウワサ)/.test(right) || prev?.pos === '動詞')) return gloss('that');
		}
		if (s === 'の' && detail === '非自立') return gloss(/^[だでじ]/.test(right) ? '(expl.)' : '(nom.)');
		if (s === 'こと' && after === 'が' && /[ただ]$/.test(left) && /^が(?:ある|ない|あっ|あり|なかっ)/.test(right)) return gloss('experience');

		// When a split stem precedes its own ending, prefer the verb sense. Keep
		// affirmative surface forms and units that already contain the ending.
		if (pos === '動詞' && m.end === at) {
			if (s === 'やら' && base === 'やる' && negative) return gloss('do');
			if (s === 'いら' && base === 'いる' && negative) return gloss('need');
			if (s === 'あれ' && base === 'ある') return gloss('be');
			if (s === 'し' && base === 'する') return gloss('do');
			if (s === 'せ' && base === 'する' && negative) return gloss('do');
			if (s === '取り込み' && base === '取り込む') return gloss('take in');
			if (isVerbStem(m) && (negative || next?.pos_detail_1 === '接尾') && token.gloss === lookup(s)) {
				const lemma = lookup(base);
				if (lemma && (/\p{Script=Han}/u.test(s) || ['いく','なる','おく','ある','くる','いう'].includes(base))) return gloss(lemma);
			}
		}
		if (s === 'っぽかった' && base === 'っぽい') return gloss('seemed like');
		if (s === 'ですが' && pos === '接続詞') return gloss('but');
		if (s === 'あれ' && pos === '助動詞' && base === 'ある') return gloss('be');
		if (s === 'っ' && (left || right) && (!right || /[ー]$/.test(left) || /^(ちゃ|つった)/.test(right) || /^[\s！？!?…ー]/.test(right))) return { text: s, isWord: 0, gloss: null };
		if (s === 'のんで' && /(?:提案|要求|条件)を$/.test(left)) return gloss('accept');
		if (s === 'うたわ' && /^れ/.test(right) && /(?:伝説|英雄|名人)/.test(left)) return gloss('hail');
		if (s === 'おかけ' && /迷惑/.test(left) && /^し/.test(right)) return gloss('cause');
		if (s === 'なさ' && /どう$/.test(left) && /^れ/.test(right)) return gloss('do');
		if (s === '退い' && /現役を$/.test(left)) return gloss('retire');
		if (s === 'かなった' && /夢|願い|望み/.test(left)) return gloss('came true');
		if (s === 'うち') {
			if (/^に帰/.test(right)) return gloss('home');
			if (/^に/.test(right) && prev?.pos === '動詞') return gloss('while');
			if (/^の(?:新人|会社|店|訓練|組織)/.test(right)) return gloss('our');
			if (/^がかまなきゃ/.test(right)) return gloss('we');
		}
		if (s === 'かま' && base === 'かむ' && /(?:うち|私|俺)が$/.test(left) && negative) return gloss('get involved');
		if (s === 'かわせる' && /速度|攻撃/.test(left + right)) return gloss('can dodge');
		if (s === 'ように' && /^な[りるれらっ]/.test(right)) return gloss('so that');
		if (s === 'が' && before === 'ねえ' && /[てで]ねえ$/.test(left)) return gloss('but');
		if (s === 'あ' && (pos === '感動詞' || pos === 'フィラー')) return gloss('ah');
		return token;
	});
}
