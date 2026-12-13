// Numbers and counters: readings and glosses for a number (Arabic digits, or 何) followed by a counter, plus dates,
// times, weekday abbreviations and comma-grouped numbers. Deterministic and offline.
//
// One rule set instead of per-number exceptions: a counter's reading follows the number's LAST digit (and multiples of
// ten, a hundred, a thousand), with the standard sound changes (いっぷん, さんぼん, ろっかい, はっさい, じゅっぷん, なんぷん).
// Dates and days have their own native readings (ついたち, ふつか … とおか, はつか). Glosses give a counter its counting
// sense (円 yen, 月 month, 番線 platform, 目 -th) instead of the noun's (circle, moon, wire, eye).
//
// applyJapaneseNumberTokens  joins/splits tokens (21,300 and 十 + 一 → one number; 何 + 回 → 何回; 分の → 分 + の after a
//                             number), before readings
// applyJapaneseNumberReadings  sets readings; run after dictionary reading resolution so the counting reading wins
// applyJapaneseCounterGlosses  sets counting glosses; run after the snapshot and gloss treatments so it wins there too
import { alignedJapanesePart } from '../readings/group-splits';
import { morphemeSpans, type JapaneseMorpheme } from '../shared/morphemes';
import type { AnnotatedToken, PhoneticToken } from '../types';

const DIGIT = ['', 'いち', 'に', 'さん', 'よん', 'ご', 'ろく', 'なな', 'はち', 'きゅう'];
const HUNDRED: Record<number, string> = { 1: 'ひゃく', 3: 'さんびゃく', 6: 'ろっぴゃく', 8: 'はっぴゃく' };
const THOUSAND: Record<number, string> = { 1: 'せん', 3: 'さんぜん', 8: 'はっせん' };
const LARGE = ['', 'まん', 'おく', 'ちょう'];

const KANJI_DIGITS: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const KANJI_UNITS: Record<string, number> = { 十: 10, 百: 100, 千: 1000 };
/** A number written in kanji numerals (十一, 二十四, 三百五十, 一万): its value, else null. 〇 is left to the marks treatment. */
function parseKanjiNumber(text: string): number | null {
	if (!/^[一二三四五六七八九十百千万]+$/.test(text) || text.startsWith('万')) return null; // 万 alone (万年) is not いちまん
	let total = 0, section = 0, digit = 0, previousUnit = Infinity;
	for (const c of text) {
		if (KANJI_DIGITS[c]) { if (digit) return null; digit = KANJI_DIGITS[c]; }       // 二二: not a number
		else if (KANJI_UNITS[c]) {
			const unit = KANJI_UNITS[c];
			if (unit >= previousUnit) return null;
			section += (digit || 1) * unit;
			previousUnit = unit;
			digit = 0;
		} else { // 万 starts a new section.
			if (total || !(section + digit)) return null;
			total = (section + digit) * 10000;
			section = digit = 0;
			previousUnit = Infinity;
		}
	}
	return total + section + digit;
}
export const isKanjiNumberText = (text: string | undefined) => !!text && parseKanjiNumber(text) !== null;

/** ASCII or full-width digits as an integer (leading zeros and comma groups allowed), or kanji numerals; else null. */
export function parseJapaneseNumber(text: string | undefined): number | null {
	if (!text) return null;
	const kanji = parseKanjiNumber(text);
	if (kanji !== null) return kanji;
	const ascii = text.replace(/[０-９，]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
	if (!/^\d{1,16}$/.test(ascii) && !/^\d{1,3}(?:,\d{3})+$/.test(ascii)) return null; // 130, 04, 21,300
	return Number(ascii.replace(/,/g, ''));
}
const isNumberText = (text: string | undefined) => parseJapaneseNumber(text) !== null;
const hasLeadingZero = (text: string) => /^[0０][0-9０-９]/.test(text);

/** A number in kana, as it is read on its own: 21300 → にまんせんさんびゃく. */
export function japaneseNumberReading(n: number): string {
	if (n === 0) return 'ゼロ';
	const groups: number[] = [];
	for (let rest = n; rest > 0; rest = Math.floor(rest / 10000)) groups.push(rest % 10000);
	if (groups.length > LARGE.length) return String(n);
	return groups.map((group, index) => {
		if (!group) return '';
		const th = Math.floor(group / 1000), hu = Math.floor(group / 100) % 10, te = Math.floor(group / 10) % 10, on = group % 10;
		const four = (th ? THOUSAND[th] ?? DIGIT[th] + 'せん' : '') + (hu ? HUNDRED[hu] ?? DIGIT[hu] + 'ひゃく' : '')
			+ (te ? (te === 1 ? '' : DIGIT[te]) + 'じゅう' : '') + (on ? DIGIT[on] : '');
		// 1万 いちまん, 1億 いちおく, 1兆 いっちょう
		const unit = LARGE[index];
		const head = index === 3 && four.endsWith('いち') ? four.slice(0, -2) + 'いっ' : four;
		return head + unit;
	}).reverse().join('');
}

// The last mora of a number's reading before a counter that doubles its first consonant (いち → いっ, じゅう → じゅっ,
// さんびゃく → さんびゃっ). `endings` says which of these a counter doubles (k-sounds also double ろく).
type Ending = 'いち' | 'ろく' | 'はち' | 'じゅう' | 'ひゃく';
const DOUBLED: [Ending, string, string][] = [
	['いち', 'いち', 'いっ'], ['ろく', 'ろく', 'ろっ'], ['はち', 'はち', 'はっ'], ['じゅう', 'じゅう', 'じゅっ'],
	['ひゃく', 'ひゃく', 'ひゃっ'], ['ひゃく', 'びゃく', 'びゃっ'], ['ひゃく', 'ぴゃく', 'ぴゃっ'],
];
const ALL_ENDINGS: Ending[] = ['いち', 'ろく', 'はち', 'じゅう', 'ひゃく'];
const geminate = (reading: string, endings: Ending[]): string | null => {
	for (const [kind, end, doubled] of DOUBLED) if (endings.includes(kind) && reading.endsWith(end)) return reading.slice(0, -end.length) + doubled;
	return null;
};

type Reading = { number: string; counter: string };
type CounterRule = (n: number | 'nan', base: string) => Reading;

// h-row counters: ふん/ほん/ひき/はい… After 1, 6, 8, 10, 100: doubled + p (いっぷん, ろっぽん). After 3 and 何: b (さんぼん),
// except 分 (さんぷん). 分 also takes p after 4 (よんぷん). 1000: b for ほん/ひき/はい (せんぼん), p for 分 (せんぷん).
function hCounter(h: string, p: string, b: string, { fourP = false } = {}): CounterRule {
	return (n, base) => {
		if (n === 'nan') return { number: 'なん', counter: b };
		const last = n % 10;
		const doubled = geminate(base, ALL_ENDINGS);
		if (last === 0 && n % 1000 === 0) return { number: base, counter: b };
		if (doubled && (last === 1 || last === 6 || last === 8 || last === 0)) return { number: doubled, counter: p };
		if (last === 3) return { number: base, counter: b };
		if (last === 4 && fourP) return { number: base, counter: p };
		return { number: base, counter: h };
	};
}
// k/s/t-row counters: かい/こ/さい/さつ… After 1, 8, 10, 100 (and 6 for k-sounds): doubled (いっかい, はっさい, ろっこ).
// Some voice after 3 and 何 (さんがい, さんぞく).
function kCounter(k: string, { six = false, voiced = '' } = {}): CounterRule {
	return (n, base) => {
		if (n === 'nan') return { number: 'なん', counter: voiced || k };
		const last = n % 10;
		const doubled = geminate(base, six ? ALL_ENDINGS : ['いち', 'はち', 'じゅう', 'ひゃく']);
		if (doubled && [1, 6, 8, 0].includes(last)) return { number: doubled, counter: k };
		if (last === 3 && voiced) return { number: base, counter: voiced };
		return { number: base, counter: k };
	};
}
// Counters read after the plain number, with the number's own exceptions (4 → よ, 7 → しち, 9 → く).
function plainCounter(counter: string, exceptions: Record<number, string> = {}, nan = 'なん'): CounterRule {
	return (n, base) => n === 'nan' ? { number: nan, counter } : { number: exceptions[n] ?? exceptionByLastDigit(n, base, exceptions), counter };
}
// 14 → じゅうよ, 24 → にじゅうよ: an exception for a digit also applies when it is the last digit (not for 0).
function exceptionByLastDigit(n: number, base: string, exceptions: Record<number, string>): string {
	const last = n % 10;
	if (n > 10 && last && exceptions[last] && Math.floor(n / 10) % 10 !== 0) return japaneseNumberReading(n - last) + exceptions[last];
	return base;
}
// Days of the month and counts of days: native readings for 1–10, 14, 20, 24; otherwise ～にち (17 じゅうしち, 19 じゅうく).
const DAYS: Record<number, [string, string]> = {
	1: ['つい', 'たち'], 2: ['ふつ', 'か'], 3: ['みっ', 'か'], 4: ['よっ', 'か'], 5: ['いつ', 'か'], 6: ['むい', 'か'], 7: ['なの', 'か'],
	8: ['よう', 'か'], 9: ['ここの', 'か'], 10: ['とお', 'か'], 14: ['じゅうよっ', 'か'], 20: ['はつ', 'か'], 24: ['にじゅうよっ', 'か'],
};
const dayRule = (suffix = ''): CounterRule => (n, base) => {
	if (n === 'nan') return { number: 'なん', counter: 'にち' + suffix };
	const native = DAYS[n];
	// one day (a duration) is いちにち; the first of a month is ついたち (decided by the caller, see isDateContext)
	if (native && !(n === 1 && suffix)) return { number: native[0], counter: native[1] + suffix };
	return { number: exceptionByLastDigit(n, base, { 7: 'しち', 9: 'く' }), counter: 'にち' + suffix };
};

/** Counters and how a preceding number (or 何) is read with them. */
export const JAPANESE_COUNTERS: Record<string, CounterRule> = {
	'分': hCounter('ふん', 'ぷん', 'ぷん', { fourP: true }),
	'本': hCounter('ほん', 'ぽん', 'ぼん'),
	'匹': hCounter('ひき', 'ぴき', 'びき'),
	'杯': hCounter('はい', 'ぱい', 'ばい'),
	'泊': hCounter('はく', 'ぱく', 'ぱく'),
	'品': hCounter('ひん', 'ぴん', 'ぴん'),
	'回': kCounter('かい', { six: true }),
	'個': kCounter('こ', { six: true }),
	'階': kCounter('かい', { six: true, voiced: 'がい' }),
	'件': kCounter('けん', { six: true }),
	'軒': kCounter('けん', { six: true, voiced: 'げん' }),
	'曲': kCounter('きょく', { six: true }),
	'歳': kCounter('さい'),
	'才': kCounter('さい'),
	'冊': kCounter('さつ'),
	'羽': plainCounter('わ'),
	'度': plainCounter('ど'),
	// 1 ひとくみ, 2 ふたくみ, then さんくみ, よんくみ …
	'組': (n, base) => n === 1 ? { number: 'ひと', counter: 'くみ' } : n === 2 ? { number: 'ふた', counter: 'くみ' } : plainCounter('くみ', { 4: 'よん' })(n, base),
	'週': kCounter('しゅう'),
	'足': kCounter('そく', { voiced: 'ぞく' }),
	'着': kCounter('ちゃく'),
	'通': kCounter('つう'),
	'頭': kCounter('とう'),
	'点': kCounter('てん'),
	// 1 ひとり, 2 ふたり, 4 よにん, 7 しちにん (ななにん is also heard), 14 じゅうよにん
	'人': (n, base) => n === 1 ? { number: 'ひと', counter: 'り' } : n === 2 ? { number: 'ふた', counter: 'り' } : plainCounter('にん', { 4: 'よ', 7: 'しち' })(n, base),
	'つ': (n, base) => {
		const native: Record<number, string> = { 1: 'ひと', 2: 'ふた', 3: 'みっ', 4: 'よっ', 5: 'いつ', 6: 'むっ', 7: 'なな', 8: 'やっ', 9: 'ここの' };
		if (n === 'nan') return { number: 'いく', counter: 'つ' };
		return native[n] ? { number: native[n], counter: 'つ' } : { number: base, counter: 'つ' };
	},
	'月': plainCounter('がつ', { 4: 'し', 7: 'しち', 9: 'く' }),
	'日': dayRule(),
	'日間': dayRule('かん'),
	'時': plainCounter('じ', { 4: 'よ', 7: 'しち', 9: 'く' }),
	'時半': plainCounter('じはん', { 4: 'よ', 7: 'しち', 9: 'く' }),
	'時間': plainCounter('じかん', { 4: 'よ', 7: 'しち', 9: 'く' }),
	'年': plainCounter('ねん', { 4: 'よ' }),
	'円': plainCounter('えん', { 4: 'よ' }),
	'番': plainCounter('ばん'),
	'番線': plainCounter('ばんせん'),
	'番目': plainCounter('ばんめ'),
	'号': plainCounter('ごう'),
	'号車': plainCounter('ごうしゃ'),
	'番地': plainCounter('ばんち'),
	'丁目': (n, base) => n === 'nan' ? { number: 'なん', counter: 'ちょうめ' } : { number: geminate(base, ['いち', 'はち', 'じゅう']) ?? base, counter: 'ちょうめ' },
};

// Counting senses, where the noun on its own means something else: after a number (or 何) 円 is yen, not a circle;
// 月 a month, not the moon; 番線 a platform. Counters whose snapshot gloss already counts (人 (people), 回 times,
// 歳 years old, 分 minute) are left as they are.
export const JAPANESE_COUNTER_GLOSSES: Record<string, string> = {
	'円': 'yen', '月': 'month', '日': 'day', '日間': 'days', '時半': 'half past', '時': "o'clock", '時間': 'hours',
	'羽': '(birds)', '本': '(long)',
	'番線': 'platform', '番': 'number', '号': 'number', '号車': 'car (number)', '番目': '-th',
	'丁目': 'block',
};
// 何 (or 数, a few) + counter as one word, whether Kuromoji gives one token (何分 なにぶん "anyway", 何時 いつ) or two
// (何 + 回, joined by applyJapaneseNumberTokens): the counting reading and sense.
const QUESTION_COUNTERS: Record<string, { reading: [string, string][]; gloss: string }> = {
	'何分': { reading: [['何', 'なん'], ['分', 'ぷん']], gloss: 'how many minutes' },
	'何時': { reading: [['何', 'なん'], ['時', 'じ']], gloss: 'what time' },
	'何日': { reading: [['何', 'なん'], ['日', 'にち']], gloss: 'what day' },
	'何月': { reading: [['何', 'なん'], ['月', 'がつ']], gloss: 'what month' },
	'何人': { reading: [['何', 'なん'], ['人', 'にん']], gloss: 'how many people' },
	'何回': { reading: [['何', 'なん'], ['回', 'かい']], gloss: 'how many times' },
	'何羽': { reading: [['何', 'なん'], ['羽', 'わ']], gloss: 'how many (birds)' },
	'何つ': { reading: [['何', 'いく'], ['つ', 'つ']], gloss: 'how many' }, // a written variant of いくつ
	'数匹': { reading: [['数', 'すう'], ['匹', 'ひき']], gloss: 'a few (animals)' },
	'数羽': { reading: [['数', 'すう'], ['羽', 'わ']], gloss: 'a few (birds)' },
};

// Weekdays written as one character: in a range or list (月〜金, 土・日) or after a date (14日（金）).
const WEEKDAYS: Record<string, [string, string]> = {
	'月': ['げつ', 'Mon'], '火': ['か', 'Tue'], '水': ['すい', 'Wed'], '木': ['もく', 'Thu'], '金': ['きん', 'Fri'], '土': ['ど', 'Sat'], '日': ['にち', 'Sun'],
};
const RANGE = /^[〜～~・、,・\-－]$/, OPEN = /^[（(]$/, CLOSE = /^[）)]$/;
const WAVE_DASH = /^[〜～~]$/;
const WEEKDAY_NAME = /^[月火水木金土日](?:曜日?)?$/;

// Printed ranges can include padding, but never infer a reading across lines.
function adjacent(tokens: AnnotatedToken[], index: number, step: -1 | 1): number {
	let i = index + step;
	while (/^[ \t　]+$/.test(tokens[i]?.text ?? '')) i += step;
	return i;
}

function weekdayPair(tokens: AnnotatedToken[], left: number, right: number): boolean {
	return WEEKDAY_NAME.test(tokens[left]?.text ?? '') && WEEKDAY_NAME.test(tokens[right]?.text ?? '')
		&& !isNumberText(tokens[left - 1]?.text); // 月 in 4月 is a month
}

// A counter can be a separate token (4 + 月) or part of a dictionary word (四月).
const RANGE_UNITS = new Set([...Object.keys(JAPANESE_COUNTERS), 'ページ']);
function rangeValue(text: string | undefined): boolean {
	if (!text) return false;
	if (isNumberText(text)) return true;
	for (const unit of RANGE_UNITS) {
		if (text.endsWith(unit) && isNumberText(text.slice(0, -unit.length))) return true;
	}
	return false;
}

// Read only a bounded range. In particular, 〜です, すご〜い and route labels
// such as 新町〜海岸間 do not establish a spoken から.
function isSpokenRange(tokens: AnnotatedToken[], index: number): boolean {
	const left = adjacent(tokens, index, -1), right = adjacent(tokens, index, 1);
	const start = tokens[left]?.text, end = tokens[right]?.text;
	if (!start || !end) return false;
	if (weekdayPair(tokens, left, right)) return true;
	if (!rangeValue(start) && !(RANGE_UNITS.has(start) && isNumberText(tokens[left - 1]?.text))) return false;
	// 午前9時〜午後5時
	const next = end === '午前' || end === '午後' ? adjacent(tokens, right, 1) : right;
	return rangeValue(tokens[next]?.text);
}

export function withRangeReading(token: AnnotatedToken, index: number, tokens: AnnotatedToken[]): AnnotatedToken {
	if (!WAVE_DASH.test(token.text) || !isSpokenRange(tokens, index)) return token;
	return { ...token, isWord: 1, phoneticToken: [[token.text, 'から']], gloss: token.gloss ?? 'from' };
}

function isWeekday(tokens: AnnotatedToken[], i: number): boolean {
	const t = tokens[i];
	if (!WEEKDAYS[t.text]) return false;
	const at = (k: number) => tokens[i + k]?.text;
	const before = adjacent(tokens, i, -1), after = adjacent(tokens, i, 1);
	if (RANGE.test(tokens[before]?.text ?? '') && weekdayPair(tokens, adjacent(tokens, before, -1), i)) return true;
	if (RANGE.test(tokens[after]?.text ?? '') && weekdayPair(tokens, i, adjacent(tokens, after, 1))) return true;
	// (金) after a date: 14日（金）
	if (OPEN.test(at(-1) ?? '') && CLOSE.test(at(1) ?? '') && (at(-2) === '日' || isNumberText(at(-2)))) return true;
	return false;
}
// "1日" is the first of a month (ついたち) when a month comes before it or a weekday after it; otherwise one day (いちにち).
function isDateContext(tokens: AnnotatedToken[], i: number): boolean {
	for (let k = i - 1; k >= Math.max(0, i - 3); k--) if (tokens[k].text === '月' && isNumberText(tokens[k - 1]?.text)) return true;
	return OPEN.test(tokens[i + 1]?.text ?? '') && !!WEEKDAYS[tokens[i + 2]?.text ?? ''];
}

function phonetic(text: string, reading: string): PhoneticToken {
	if (!isKanjiNumberText(text) || text.length === 1) return alignedJapanesePart([text, reading]);
	const units: Record<string, string> = { 十: 'じゅう', 百: 'ひゃく', 千: 'せん', 万: 'まん' };
	const parts: PhoneticToken = [...text].map((char, i) => {
		const next = text[i + 1], previous = text[i - 1];
		let kana = DIGIT[KANJI_DIGITS[char]] ?? units[char];
		if ((char === '六' || char === '八') && next === '百') kana = char === '六' ? 'ろっ' : 'はっ';
		if (char === '八' && next === '千') kana = 'はっ';
		if (char === '百' && previous === '三') kana = 'びゃく';
		if (char === '百' && (previous === '六' || previous === '八')) kana = 'ぴゃく';
		if (char === '千' && previous === '三') kana = 'ぜん';
		return [char, kana];
	});
	// A counter can change the last digit (二十四時 にじゅうよじ).
	// Preserve that reading as a group when these standalone spans cannot explain it.
	return parts.map(p => p[1]).join('') === reading ? parts : [[text, reading]];
}

// Kuromoji may emit full-width digits one symbol at a time. Reassemble contiguous digits
// before checking counters or comma groups, preserving the exact source characters.
function joinWrittenDigits(tokens: AnnotatedToken[]): AnnotatedToken[] {
	if (!tokens.some(t => /[０-９]/u.test(t.text))) return tokens;
	const output: AnnotatedToken[] = [];
	for (let i = 0; i < tokens.length; i++) {
		const token = tokens[i];
		if (!/^[0-9０-９]+$/.test(token.text)) { output.push(token); continue; }
		let text = token.text;
		while (/^[0-9０-９]+$/.test(tokens[i + 1]?.text ?? '')) text += tokens[++i].text;
		if (!/[０-９]/.test(text) && text === token.text) { output.push(token); continue; }
		const digits = text.normalize('NFKC');
		const n = parseJapaneseNumber(digits);
		const reading = n !== null && Number.isSafeInteger(n) ? japaneseNumberReading(n) : digits;
		output.push({ text, isWord: 1, phoneticToken: [[text, reading]], gloss: digits });
	}
	return output;
}

/** Token boundaries for numbers: join comma-grouped numbers (21,300) and kanji numerals (十 + 一 → 十一) into one, and
    何 + counter into one question word (何 + 回 → 何回); after a number, split 分の into 分 + の and 日生 (a date of birth)
    into 日 + 生. */
export function applyJapaneseNumberTokens(input: AnnotatedToken[]): AnnotatedToken[] {
	const tokens = joinWrittenDigits(input);
	const out: AnnotatedToken[] = [];
	for (let i = 0; i < tokens.length; i++) {
		const t = tokens[i];
		// Platform questions keep the same counter boundary as 2番線.
		if (t.text === '何番線') {
			out.push(
				{ text: '何', isWord: 1, phoneticToken: phonetic('何', 'なん') },
				{ text: '番線', isWord: 1, phoneticToken: [['番', 'ばん'], ['線', 'せん']] },
			);
			continue;
		}
		// 21 , 300 (, 000 …) → 21,300
		if (/^[0-9０-９]{1,3}$/.test(t.text) && /^[,，]$/.test(tokens[i + 1]?.text ?? '') && /^[0-9０-９]{3}$/.test(tokens[i + 2]?.text ?? '')) {
			let text = t.text, j = i;
			while (/^[,，]$/.test(tokens[j + 1]?.text ?? '') && /^[0-9０-９]{3}$/.test(tokens[j + 2]?.text ?? '')) { text += tokens[j + 1].text + tokens[j + 2].text; j += 2; }
			const n = parseJapaneseNumber(text)!;
			const gloss = text.normalize('NFKC');
			const reading = Number.isSafeInteger(n) ? japaneseNumberReading(n) : gloss;
			out.push({ text, isWord: 1, phoneticToken: phonetic(text, reading), gloss });
			i = j;
			continue;
		}
		// 十 + 一 → 十一, 二 + 十 + 四 → 二十四: one number, read as one
		if (isKanjiNumberText(t.text) && tokens[i + 1] && isKanjiNumberText(t.text + tokens[i + 1].text)) {
			let text = t.text, j = i;
			while (tokens[j + 1] && isKanjiNumberText(text + tokens[j + 1].text)) text += tokens[++j].text;
			if (j > i) { out.push({ text, isWord: 1, phoneticToken: phonetic(text, japaneseNumberReading(parseJapaneseNumber(text)!)) }); i = j; continue; }
		}
		// 何 + 回 → 何回 (how many times), 数 + 匹 → 数匹 (a few animals)
		const question = QUESTION_COUNTERS[t.text + (tokens[i + 1]?.text ?? '')];
		if (question && tokens[i + 1]) {
			out.push({ text: t.text + tokens[i + 1].text, isWord: 1, phoneticToken: question.reading });
			i++;
			continue;
		}
		// 01日生 (born on the 1st): Kuromoji reads 日生 as one word (にっせい); a date is 日 + 生(まれ)
		if (t.text === '日生' && isNumberText(out.at(-1)?.text)) {
			out.push({ text: '日', isWord: 1, phoneticToken: phonetic('日', 'にち') }, { text: '生', isWord: 1, phoneticToken: phonetic('生', 'うまれ'), gloss: 'born' });
			continue;
		}
		if (t.text === '分の' && isNumberText(out.at(-1)?.text)) {
			out.push({ text: '分', isWord: 1, phoneticToken: phonetic('分', 'ふん') }, { text: 'の', isWord: 1, phoneticToken: phonetic('の', 'の') });
			continue;
		}
		out.push(t);
	}
	return mergeJapaneseFractions(out);
}

// In a fraction such as 4分の1, 分 is ぶん. A numeral after の is
// required so 4分の休憩 still starts with the duration よんぷん.
function mergeJapaneseFractions(tokens: AnnotatedToken[]): AnnotatedToken[] {
	const output: AnnotatedToken[] = [];
	for (let i = 0; i < tokens.length; i++) {
		const denominator = parseJapaneseNumber(tokens[i].text);
		const numerator = parseJapaneseNumber(tokens[i + 3]?.text);
		if (denominator === null || denominator === 0 || numerator === null
			|| tokens[i + 1]?.text !== '分' || tokens[i + 2]?.text !== 'の') {
			output.push(tokens[i]);
			continue;
		}
		const denominatorText = tokens[i].text;
		const numeratorText = tokens[i + 3].text;
		output.push({
			text: denominatorText + '分の' + numeratorText,
			isWord: 1,
			gloss: numerator + '/' + denominator,
			phoneticToken: [[denominatorText, japaneseNumberReading(denominator)], ['分', 'ぶん'], ['の', 'の'], [numeratorText, japaneseNumberReading(numerator)]],
		});
		i += 3;
	}
	return output;
}

/** Readings of numbers with counters, dates, times and weekday abbreviations. Returns new tokens; input is unchanged. */
export function applyJapaneseNumberReadings(input: AnnotatedToken[]): AnnotatedToken[] {
	const tokens = input.map(t => ({ ...t }));
	tokens.forEach((t, i) => {
		const question = QUESTION_COUNTERS[t.text];
		// 何分 ぐらい, 何時ですか: the counting reading (なにぶん "anyway" only before a comma)
		if (question && !(t.text === '何分' && /^[、,]$/.test(tokens[i + 1]?.text ?? ''))) { t.phoneticToken = question.reading; return; }
		if (isWeekday(tokens, i)) { t.phoneticToken = phonetic(t.text, WEEKDAYS[t.text][0]); return; }
		const rule = JAPANESE_COUNTERS[t.text];
		if (!rule) return;
		const prev = tokens[i - 1];
		if (prev?.text === '何') {
			const r = rule('nan', 'なん');
			prev.phoneticToken = phonetic('何', r.number);
			t.phoneticToken = t.text === '番線' ? [['番', 'ばん'], ['線', 'せん']] : phonetic(t.text, r.counter);
			return;
		}
		const n = parseJapaneseNumber(prev?.text);
		if (n === null || !Number.isSafeInteger(n) || !prev) return;
		// one day (1日間, or 1日 outside a date) is いちにち
		const base = n === 0 && (t.text === '時' || t.text === '時半') ? 'れい' : japaneseNumberReading(n);
		const r = t.text === '日' && n === 1 && !isDateContext(tokens, i) ? { number: 'いち', counter: 'にち' } : rule(n, base);
		prev.phoneticToken = phonetic(prev.text, r.number);
		t.phoneticToken = phonetic(t.text, r.counter);
		if (hasLeadingZero(prev.text) || /^[０-９]+$/.test(prev.text)) prev.isWord = 1; // Kuromoji may mark a full-width numeral as a symbol.
	});
	return tokens.map(withRangeReading);
}

/** Counting glosses: a counter after a number (or 何), 何 + counter words, and weekday abbreviations. */
export function applyJapaneseCounterGlosses(input: AnnotatedToken[]): AnnotatedToken[] {
	const tokens = input.map(t => ({ ...t }));
	tokens.forEach((t, i) => {
		const question = QUESTION_COUNTERS[t.text];
		if (question && !(t.text === '何分' && /^[、,]$/.test(tokens[i + 1]?.text ?? ''))) { t.gloss = question.gloss; return; }
		if (isWeekday(tokens, i)) { t.gloss = WEEKDAYS[t.text][1]; return; }
		if (t.text === '何' && tokens[i + 1]?.text === '番線') t.gloss = 'which';
		const prev = tokens[i - 1]?.text;
		const counting = isNumberText(prev) || prev === '何';
		if (counting && JAPANESE_COUNTER_GLOSSES[t.text]) t.gloss = JAPANESE_COUNTER_GLOSSES[t.text];
		if (counting && t.text === '足') {
			const beforeNumber = tokens.slice(Math.max(0, i - 3), i - 1).map(token => token.text).join('');
			const afterCounter = tokens.slice(i + 1, i + 3).map(token => token.text).join('');
			if (/(?:靴|靴下|スニーカー|サンダル)[がをは]?$/.test(beforeNumber)
				|| /^(?:の)?(?:靴|靴下|スニーカー|サンダル)/.test(afterCounter)) t.gloss = '(pairs)';
		}
		// numbers in digits gloss as themselves (1, 21, 2026), as 21,300 does, not as words (one, twenty one)
		if (t.isWord && /^[0-9０-９]+$/.test(t.text)) t.gloss = t.text.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
		// a kanji number words2 has no row for (五十三, 二百十): its value, as Arabic numbers are glossed (21,300)
		if (!t.gloss && t.isWord && isKanjiNumberText(t.text) && [...t.text].length > 1) t.gloss = String(parseJapaneseNumber(t.text));
		// 一つ目, 二つ目, 3つ目, いくつ目 (which number): the ordinal -th
		if (t.text === '目' && (/^(?:[一二三四五六七八九十]つ|いくつ|つ|番)$/.test(prev ?? ''))) t.gloss = '-th';
	});
	return tokens;
}

/** Join a passenger capacity only when Kuromoji identifies 乗り as a nominal suffix.
 * A verb stem in 五人乗りました (five people boarded) keeps its own token.
 */
export function mergeJapaneseSeatingCapacity(tokens: AnnotatedToken[], morphemes: JapaneseMorpheme[]): AnnotatedToken[] {
	const suffixes = new Set(morphemeSpans(morphemes).filter(m =>
		m.surface_form === '乗り' && m.pos === '名詞' && m.pos_detail_1 === '接尾').map(m => m.start));
	if (!suffixes.size) return tokens;
	const output: AnnotatedToken[] = [];
	let end = 0;
	for (const token of tokens) {
		const people = output.at(-1), number = output.at(-2);
		const n = parseJapaneseNumber(number?.text);
		if (token.text === '乗り' && suffixes.has(end) && people?.text === '人' && number && n !== null) {
			output.splice(-2, 2, { text: number.text + people.text + token.text, isWord: 1,
				phoneticToken: [number, people, token].flatMap(t => t.phoneticToken ?? [[t.text]]),
				gloss: n + '-seater' });
		} else output.push(token);
		end += token.text.length;
	}
	return output;
}
