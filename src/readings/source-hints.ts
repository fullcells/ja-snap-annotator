import type { AnnotatedToken, PhoneticPart } from '../types';
import { japaneseJmdictGloss } from '../glosses/jmdict';

/** A local reading or alias, indexed in the exact string sent to annotate (UTF-16). */
export type JapaneseReadingHint = { start: number; text: string; reading: string; gloss?: string };

function hira(text: string) {
	return text.replace(/[ァ-ヶ]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 96));
}

/** Apply spans only at phonetic boundaries. Never split an indivisible reading, lose okurigana, or rewrite the input. */
export function applySourceReadings(
	input: AnnotatedToken[], text: string, hints: readonly JapaneseReadingHint[],
	glossOf: (s: string) => string | null,
): AnnotatedToken[] {
	if (!hints.length) return input;
	const tokens = input.slice();
	let previousEnd = 0;
	for (const hint of [...hints].sort((a, b) => a.start - b.start)) {
		const { start, text: word } = hint, end = start + word.length;
		if (!word || !Number.isInteger(start) || start < previousEnd || text.slice(start, end) !== word || !/^[ぁ-ゖァ-ヺー・]+$/u.test(hint.reading)) continue;
		const reading = hira(hint.reading);
		let offset = 0, first = 0;
		while (first < tokens.length && offset + tokens[first].text.length <= start) offset += tokens[first++].text.length;
		const origin = offset;
		let last = first;
		const parts: PhoneticPart[] = [];
		while (last < tokens.length && offset < end) {
			const token = tokens[last++];
			parts.push(...(token.phoneticToken ?? [[token.text] as PhoneticPart]));
			offset += token.text.length;
		}
		const boundaries = [origin];
		for (const part of parts) boundaries.push(boundaries[boundaries.length - 1] + part[0].length);
		const a = boundaries.indexOf(start), b = boundaries.indexOf(end);
		if (a < 0 || b <= a) continue;
		const current = parts.slice(a, b).map(p => p[1] ?? p[0]).join('');
		// In a sequence like 冒険譚(たん) the annotation can apply just to the last kanji.
		if (current !== reading && !parts.slice(a + 1, b).some((_, j) =>
			parts.slice(a + j + 1, b).map(p => p[1] ?? p[0]).join('') === reading)) {
			parts.splice(a, b - a, [word, reading]);
		}
		const joined = text.slice(origin, offset);
		const prior = tokens.slice(first, last);
		const fallback = prior.map(t => t.gloss).filter(Boolean).join(' ') || null;
		const material = joined === word + '製' ? glossOf(word) : null;
		const local = joined === word ? hint.gloss : undefined;
		const gloss = (material ? 'made of ' + material : null) ?? glossOf(joined) ?? (word === joined ? japaneseJmdictGloss(joined, reading) : null);
		tokens.splice(first, last - first, {
			text: joined, isWord: 1, phoneticToken: parts,
			gloss: local ?? (prior.length === 1 ? prior[0].gloss ?? gloss : gloss ?? fallback),
		});
		previousEnd = end;
	}
	return tokens;
}
