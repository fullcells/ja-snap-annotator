import { protectedJapaneseReadingText } from "../treatments/spelling-overrides";
import type { AnnotatedToken, PhoneticToken } from '../types';
import { spellings } from './jmdict-index';
import { reviewedJapaneseReadings } from './reviewed-readings';
import { repairMissingJapaneseReadings } from './repair-missing-readings';
import { splitReviewedJapaneseGroups } from './group-splits';
/** Groups read two ways, mapped to the everyday reading to prefer when the dictionary offers it. */
const everydayGroupReadings: Record<string, string> = { '日本': 'にほん' };
export { default as japaneseReadingSource } from './jmdict-furigana-source.json';

const hira = (s: string) => s.normalize('NFKC').replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
const reviewed = new Map(reviewedJapaneseReadings.filter(([text]) =>
  text !== '吐' && text !== '歓' && text !== '閾値'));
function readingsFor(text: string): PhoneticToken[] {
  const override = reviewed.get(text);
  if (override) return [override];
  const seen = new Set<string>();
  const options: PhoneticToken[] = [];
  for (const [parts] of spellings(text)) {
    const reading = parts.map(p => hira(p[1] ?? p[0])).join('');
    if (seen.has(reading)) continue;
    seen.add(reading);
    options.push(parts);
  }
  return options;
}

/** Choose a whole-word dictionary reading, retaining ambiguity and character spans.
 * Safe for cached annotations too: token text, boundaries and glosses stay unchanged.
 * Dictionary data never overrides explicitly protected readings.
 */
export function resolveJapaneseReadings(tokens: AnnotatedToken[], protectedText: ReadonlySet<string> = new Set()): AnnotatedToken[] {
  const isProtected = (text: string) => protectedJapaneseReadingText.has(text) || protectedText.has(text);
  const output = tokens.map(token => ({ ...token }));
  for (let start = 0; start < tokens.length; start++) {
    if (tokens[start]?.isWord !== 1) continue;
    let surface = '';
    let chosen: { end: number; parts: PhoneticToken[] } | undefined;
    // Restrict lookup to complete adjacent lexical tokens, not arbitrary substrings
    // inside sentences, inflections, punctuation or whitespace.
    for (let end = start; end < tokens.length && end < start + 16; end++) {
      const token = tokens[end]!;
      if (token.isWord !== 1 || /\s/u.test(token.text) || isProtected(token.text)) break;
      surface += token.text;
      if (surface.length > 64) break;
      if ([...surface].length < 2) continue; // Do not replace isolated names/characters with dictionary stems.
      const options = readingsFor(surface);
      if (!options.length) continue;
      const currentReading = tokens.slice(start, end + 1).flatMap(t => t.phoneticToken ?? [[t.text]]).map(p => hira(p[1] ?? p[0])).join('');
      const matching = options.find(parts => parts.map(p => hira(p[1] ?? p[0])).join('') === currentReading);
      // Where the dictionary lists both, the everyday reading of a group wins (日本人 にほんじん over にっぽんじん);
      // a word it lists only as にっぽん keeps that reading.
      const everyday = options.find(parts => parts.some(([chars, reading]) => reading !== undefined && everydayGroupReadings[chars] === hira(reading)));
      const selected = everyday ?? matching ?? (options.length === 1 ? options[0] : undefined);
      if (!selected) continue; // Never pick the first of several plausible readings.
      // Split self-reading kana so existing lexical boundaries remain possible;
      // indivisible multi-kanji readings stay together.
      const parts: PhoneticToken = selected.flatMap(p => !p[1] && /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(p[0]) ? [...p[0]].map(c => [c, hira(c)] as [string,string]) : [[p[0], hira(p[1] ?? p[0])]]);
      const groups: PhoneticToken[] = [];
      let cursor = 0;
      let valid = true;
      for (const target of tokens.slice(start, end + 1)) {
        let chars = ''; const group: PhoneticToken = [];
        while (cursor < parts.length && chars.length < target.text.length) {
          const part = parts[cursor++]!; chars += part[0]; group.push([...part] as typeof part);
        }
        if (chars !== target.text) { valid = false; break; }
        groups.push(group);
      }
      if (valid && cursor === parts.length) chosen = { end, parts: groups };
    }
    if (!chosen) continue;
    chosen.parts.forEach((parts, offset) => {
      const token = tokens[start + offset]!;
      // Preserve active per-character handwritten corrections as supplied by the pipeline.
      if (token.phoneticToken?.some(part => isProtected(part[0]))) return;
      output[start + offset] = { ...token, phoneticToken: parts };
    });
    start = chosen.end;
  }
  // Reviewed groups that divide per character (日本 に + ほん) are split last, after every source has had its say.
  return splitReviewedJapaneseGroups(repairMissingJapaneseReadings(output, isProtected), isProtected);
}
