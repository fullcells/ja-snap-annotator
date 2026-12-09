import { spellings } from './jmdict-index';
import type { AnnotatedToken, PhoneticPart, PhoneticToken } from '../types';

/**
 * Multi-kanji readings JMdictFurigana keeps whole that do divide character by character, so each
 * kanji carries its own part (日 に, 本 ほん) instead of one reading spanning the pair. Reviewed by
 * hand: list a group here only when every split is how the word is conventionally taught, never for
 * true jukujikun such as 今日 きょう or 大人 おとな, which stay whole.
 */
export const reviewedJapaneseGroupSplits: Record<string, Record<string, PhoneticToken>> = {
  '東京': {
    'とうきょう': [['東', 'とう'], ['京', 'きょう']],
  },
  '日本': {
    'にほん': [['日', 'に'], ['本', 'ほん']],
    'にっぽん': [['日', 'にっ'], ['本', 'ぽん']],
  },
  // Name readings are spelling-specific (高田 can also be Takata).
  '高田': { 'たかだ': [['高', 'たか'], ['田', 'だ']] },
  '新町': { 'しんまち': [['新', 'しん'], ['町', 'まち']] },
  '星野': { 'ほしの': [['星', 'ほし'], ['野', 'の']] },
  '雷門': { 'かみなりもん': [['雷', 'かみなり'], ['門', 'もん']] },
  '桜川': { 'さくらがわ': [['桜', 'さくら'], ['川', 'がわ']] },
  '青葉台': { 'あおばだい': [['青', 'あお'], ['葉', 'ば'], ['台', 'だい']] },
  '浅草': { 'あさくさ': [['浅', 'あさ'], ['草', 'くさ']] },
  '花子': { 'はなこ': [['花', 'はな'], ['子', 'こ']] },
  '中村': { 'なかむら': [['中', 'なか'], ['村', 'むら']] },
  '佐藤': { 'さとう': [['佐', 'さ'], ['藤', 'とう']] },
  '小林': { 'こばやし': [['小', 'こ'], ['林', 'ばやし']] },
  '鈴木': { 'すずき': [['鈴', 'すず'], ['木', 'き']] },
  '伊藤': { 'いとう': [['伊', 'い'], ['藤', 'とう']] },
  '田中': { 'たなか': [['田', 'た'], ['中', 'なか']] },
  '渡辺': { 'わたなべ': [['渡', 'わた'], ['辺', 'なべ']] },
  '市役所前': { 'しやくしょまえ': [['市', 'し'], ['役', 'やく'], ['所', 'しょ'], ['前', 'まえ']] },
  '公園前': { 'こうえんまえ': [['公', 'こう'], ['園', 'えん'], ['前', 'まえ']] },
  '時半': { 'じはん': [['時', 'じ'], ['半', 'はん']] },
  '日間': { 'かかん': [['日', 'か'], ['間', 'かん']] },
};

/** Refine a span only if the dictionary attests that exact spelling and pronunciation.
 * This also works inside longer compounds. An indivisible reading such as 今日 stays whole.
 */
export function alignedJapanesePart(part: PhoneticPart): PhoneticToken {
  const [chars, reading] = part;
  if (!reading || chars.length < 2 || !/\p{Script=Han}/u.test(chars)) return [part];
  const reviewed = reviewedJapaneseGroupSplits[chars]?.[reading];
  if (reviewed) return reviewed.map(p => [...p] as PhoneticPart);

  const matches = spellings(chars).map(([parts]) => parts).filter(parts =>
    parts.map(([text, kana]) => kana ?? text).join('') === reading);
  const first = matches[0];
  if (!first || first.length < 2 || !matches.every(parts =>
    parts.length === first.length && parts.every(([text, kana], i) =>
      text === first[i]![0] && kana === first[i]![1]))) return [part];
  return first.flatMap(([text, kana]) => alignedJapanesePart([text, kana ?? text]));
}

export function splitReviewedJapaneseGroups(tokens: AnnotatedToken[], isProtected: (text: string) => boolean = () => false): AnnotatedToken[] {
  return tokens.map(token => {
    const parts = token.phoneticToken;
    if (!parts || isProtected(token.text) || parts.some(([text]) => isProtected(text))) return token;
    const refined = parts.flatMap(alignedJapanesePart);
    return refined.length === parts.length ? token : { ...token, phoneticToken: refined };
  });
}
