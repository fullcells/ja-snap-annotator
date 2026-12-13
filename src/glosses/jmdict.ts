// JMdict fallback: an English gloss from JMdict for a word token that is still unglossed after words2, the base-form
// fallback and before the context rules (so words2 rows, context rules and counter glosses all still win). Offline:
// the glosses were imported once (scripts/import-jmdict-glosses.mjs) in house style (scripts/jmdict-gloss-style.mjs).
//
// - Words with kanji: the gloss column of the JMdict reading index (src/readings/jmdict-furigana.json), picked by the
//   token's spelling AND its resolved reading (角 かど corner, 角 かく angle). Without a reading match, a spelling's
//   gloss is used only when all its readings agree. A wrong reading therefore gives a wrong gloss, or none.
// - Words in kana: src/glosses/jmdict-kana-glosses.json. A kana form that may be several words has their glosses
//   joined by " / " (かど: "excessive / corner").
// - Inflected words (答えて, 渡らない): their dictionary form, through the base-form fallback's own rules (one inflected
//   word, negative / desire endings split off and glossed from words2). A kana verb stem may inherit an unambiguous
//   dictionary gloss from its lemma.
// - Content words only, by Kuromoji's analysis: particles, auxiliaries, symbols, fillers, numbers, names and
//   dependent nouns (こと, ため, ところ) are never glossed from JMdict; the house notation and words2 cover them.
import { spellings } from '../readings/jmdict-index';
import kanaGlosses from './jmdict-kana-glosses.json';
import type { AnnotatedToken } from '../types';
import { applyJapaneseBaseFormGlosses } from './base-form';
import { morphemeSpans, type JapaneseMorpheme } from '../shared/morphemes';
export { default as japaneseGlossSource } from './jmdict-glosses-source.json';


const eToU = new Map([...'えけげせてねべめれ'].map((e, i) => [e, 'うくぐすつぬぶむる'[i]]));
const HAN = /\p{Script=Han}/u;
const JAPANESE = /[぀-ヿ㐀-鿿々]/;
const SKIPPED_POS = new Set(['助詞', '助動詞', '記号', 'フィラー', 'その他']);
const SKIPPED_DETAIL = new Set(['非自立', '数']);
const hira = (s: string) => s.normalize('NFKC').replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));

function entriesFor(text: string) {
  return spellings(text).filter(entry => entry[1]);
}
/** The JMdict gloss of a word with kanji: for this reading, or the one gloss all its readings share; else null. */
export function japaneseJmdictGloss(text: string, reading?: string | null): string | null {
	const options = entriesFor(text);
	if (!options.length) return null;
	const matching = reading ? options.find(o => hira(o[0].map(p => p[1] ?? p[0]).join('')) === hira(reading)) : undefined;
	if (matching) return matching[1]!;
	return options.every(o => o[1] === options[0]![1]) ? options[0]![1]! : null;
}

/** Whether JMdict has an English gloss for this text as one word (a spelling with kanji, or a kana form). */
export function isJapaneseJmdictWord(text: string): boolean {
	return HAN.test(text) ? entriesFor(text).length > 0 : japaneseJmdictKanaGloss(text) !== null;
}

/** The JMdict gloss of a word written in kana (several words' glosses joined by " / "); else null. */
export function japaneseJmdictKanaGloss(text: string): string | null {
	return (kanaGlosses as Record<string, string>)[text] ?? null;
}

/**
 * Fill unglossed content-word tokens from JMdict. Tokens that already have a gloss are never changed.
 * @param tokens    annotated tokens (after words2 and the base-form fallback)
 * @param text      the annotated text (the tokens' texts joined)
 * @param morphemes Kuromoji's morphemes for the same text
 * @param words2    the words2 lookup (japaneseSBWordsGlossLookup), for endings split off inflected words
 */
export function applyJapaneseJmdictGlosses(
	tokens: AnnotatedToken[], text: string, morphemes: JapaneseMorpheme[],
	words2: (word: string) => string | null,
): AnnotatedToken[] {
	if (tokens.map(t => t.text).join('') !== text) return tokens; // tokens and text disagree: leave everything as is
	const ms = morphemeSpans(morphemes);
	let at = 0;
	const filled = tokens.map(token => {
		const start = at, end = at + token.text.length;
		at = end;
		if (!token.isWord || token.gloss || !JAPANESE.test(token.text) || /\d/.test(token.text)) return token;
		const overlapping = ms.filter(m => m.start < end && m.end > start);
		const first = overlapping[0];
		if (!first || SKIPPED_POS.has(first.pos) || SKIPPED_DETAIL.has(first.pos_detail_1 ?? '')) return token;
		// a name (大橋, 新町) is not glossed; a dictionary compound that contains one is (水上 + バス: water bus)
		if (overlapping.every(m => m.pos_detail_1 === '固有名詞')) return token;
		// A bare inflected stem is not a kana noun. Prefer an unambiguous
		// verb entry, and never dump a list of unrelated homophones onto it.
		if (first.pos === '動詞' && first.end === end && first.basic_form !== token.text && !HAN.test(token.text)) {
			const verb = japaneseJmdictKanaGloss(first.basic_form);
			if (verb && !verb.includes(' / ')) return { ...token, gloss: verb };
		}
		const reading = token.phoneticToken?.map(p => p[1] ?? p[0]).join('') ?? null;
		const gloss = HAN.test(token.text) ? japaneseJmdictGloss(token.text, reading) : japaneseJmdictKanaGloss(token.text);
		if (gloss?.includes(' / ') && first.pos === '動詞' && first.basic_form !== token.text) return token;
		return gloss ? { ...token, gloss } : token;
	});
	// Inflected words: the dictionary form's JMdict gloss (with kanji only), through the base-form fallback's rules.
	// Endings it splits off (ない, たい) are glossed from words2 only.
	const baseGloss = (word: string) => words2(word) ?? (HAN.test(word) ? japaneseJmdictGloss(word) : null);
	const resolved = applyJapaneseBaseFormGlosses(filled, text, morphemes, baseGloss);
	// A productive godan potential may itself be Kuromoji's lemma (頼める → 頼む).
	// Only fall back after both dictionaries miss the whole form. Require an
	// dictionary entry for the reconstructed form.
	let offset = 0;
	return resolved.map(token => {
		const start = offset;
		offset += token.text.length;
		if (!token.isWord || token.gloss || !HAN.test(token.text)) return token;
		const head = ms.find(m => m.start === start && m.end === offset);
		if (!head || head.pos !== '動詞' || head.conjugated_type !== '一段') return token;
		const form = head.basic_form, u = eToU.get(form.slice(-2, -1));
		if (!u || !form.endsWith('る') || !form.startsWith(token.text)) return token;
		const original = form.slice(0, -2) + u;
		const verb = baseGloss(original);
		if (!verb || !isJapaneseJmdictWord(original)) return token;
		const imperative = token.text === form.slice(0, -1) && /^([！!。…]|$)/.test(text.slice(offset));
		return { ...token, gloss: imperative ? verb : 'can ' + verb };
	});
}
