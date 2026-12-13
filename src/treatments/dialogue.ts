import type { AnnotatedToken } from '../types';
import { morphemeSpans, type JapaneseMorpheme } from '../shared/morphemes';

/** Repairs only where the source boundaries and the surrounding morphology agree. */
export function joinDialogueForms(tokens: AnnotatedToken[], morphemes: JapaneseMorpheme[]): AnnotatedToken[] {
	const byStart = new Map(morphemeSpans(morphemes).map(m => [m.start, m]));
	const out: AnnotatedToken[] = [];
	let at = 0;
	for (let i = 0; i < tokens.length; i++) {
		const token = tokens[i], next = tokens[i + 1], s = token.text;
		const m = byStart.get(at), prev = out[out.length - 1]?.text ?? '';
		at += s.length;
		const two = s + (next?.text ?? '');
		if (s === '何やら' && next?.text === 'かし' && /^た/.test(tokens[i + 2]?.text ?? '')) {
			out.push({ text: '何', isWord: 1, phoneticToken: [['何','なに']], gloss: 'what' },
				{ text: 'やらかし', isWord: 1, phoneticToken: [['やらかし']], gloss: 'mess up' });
			at += next.text.length;
			i++;
		} else if (s === 'もうこ' && next?.text === 'の' && byStart.get(at + 1)?.pos === '名詞') {
			out.push({ text: 'もう', isWord: 1, phoneticToken: [['もう']], gloss: 'already' },
				{ text: 'この', isWord: 1, phoneticToken: [['この']], gloss: 'this' });
			at++;
			i++;
		} else if (s === 'な' && next?.text === 'ん' && tokens[i + 2]?.text === 'だ'
			&& /未然/.test(byStart.get(at - 1 - prev.length)?.conjugated_form ?? '')) {
			out.push({ text: 'なんだ', isWord: 1, phoneticToken: [['なんだ']], gloss: 'not (past)' });
			at += 2;
			i += 2;
		} else if (['な','よ'].includes(s) && next?.text === 'さ' && tokens[i + 2]?.text === 'そう'
			&& byStart.get(at)?.pos_detail_1 === '接尾') {
			out.push({ text: two + 'そう', isWord: 1, phoneticToken: [[two + 'そう']], gloss: s === 'な' ? 'seems not' : 'looks good' });
			at += 3;
			i += 2;
		} else if (s === 'ね' && (next?.text === 'え' || next?.text === 'えと') &&
			(/[てで]$/.test(prev) || m?.basic_form === 'ぬ')) {
			out.push({ text: 'ねえ', isWord: 1, phoneticToken: [['ねえ']], gloss: 'not' });
			if (next.text === 'えと') out.push({ text: 'と', isWord: 1, phoneticToken: [['と']], gloss: 'if' });
			at += next.text.length;
			i++;
		} else {
			out.push(token);
		}
	}
	return out;
}

// Recognize the double negative as one expression only when a negative
// auxiliary and both ends of the construction align with token boundaries.
// Preserve caption separators and the independent conditional reading.
export function joinObligations(tokens: AnnotatedToken[], morphemes: JapaneseMorpheme[]): AnnotatedToken[] {
	const text = tokens.map(t => t.text).join('');
	const pattern = /(?:なければ|ねば|ないと|なくては|なきゃ|なくちゃ)(?: • )?(?:なら|いけ)(?:なかった|ない|ぬ|ん)/g;
	if (!pattern.test(text)) return tokens;
	pattern.lastIndex = 0;
	const ms = morphemeSpans(morphemes);
	const out = tokens.slice();
	for (const match of text.matchAll(pattern)) {
		const aux = ms.find(m => m.start === match.index);
		if (aux?.pos !== '助動詞' || !['ない', 'ぬ'].includes(aux.basic_form)) continue;
		const end = match.index! + match[0].length;
		const split = match[0].lastIndexOf(' • ');
		const start = match.index! + (split < 0 ? 0 : split + 3);
		let offset = 0, i = 0;
		while (i < out.length && offset < start) offset += out[i++].text.length;
		if (offset !== start) continue;
		let j = i;
		while (j < out.length && offset < end && out[j].isWord) offset += out[j++].text.length;
		if (offset !== end) continue;
		const past = match[0].endsWith('なかった');
		const gloss = split < 0 ? (past ? 'had to' : 'must') : (past ? "wouldn't do" : "won't do");
		const phoneticToken = out.slice(i,j).flatMap(t => t.phoneticToken ?? [[t.text] as [string]]);
		out.splice(i, j-i, { text: text.slice(start,end), isWord: 1, phoneticToken, gloss });
	}
	return out;
}
