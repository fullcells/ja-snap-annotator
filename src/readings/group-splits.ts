import type { AnnotatedToken, PhoneticToken } from '../types';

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
};

/** Splits reviewed whole-group readings into per-character parts, leaving everything else as it is. */
export function splitReviewedJapaneseGroups(tokens: AnnotatedToken[], isProtected: (text: string) => boolean = () => false): AnnotatedToken[] {
  return tokens.map(token => {
    const parts = token.phoneticToken;
    if (!parts?.some(([chars, reading]) => reading !== undefined && reviewedJapaneseGroupSplits[chars]?.[reading])) return token;
    if (isProtected(token.text) || parts.some(([chars]) => isProtected(chars))) return token;
    const split = parts.flatMap(part => {
      const [chars, reading] = part;
      const replacement = reading === undefined ? undefined : reviewedJapaneseGroupSplits[chars]?.[reading];
      return replacement ? replacement.map(p => [...p] as typeof p) : [part];
    });
    return { ...token, phoneticToken: split };
  });
}
