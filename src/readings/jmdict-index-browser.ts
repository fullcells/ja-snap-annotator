// Browser bundles can carry the one compact dictionary and build lookups on
// demand. Node uses the generated index for short-lived server instances.
import type { PhoneticToken } from '../types';
import type { AlignedReading } from './jmdict-index';

type Entry = [surface: string, parts: PhoneticToken, gloss?: string];
type Definition = [parts: PhoneticToken, gloss?: string];
// Generated together with the Node index by scripts/build-japanese-index.mjs.
const rows: Entry[] = require('./jmdict-browser-data.js');
let bySpelling: Map<string, Definition[]> | undefined;

export function spellings(text: string): Definition[] {
  if (!bySpelling) {
    bySpelling = new Map();
    for (const [surface, parts, gloss] of rows) {
      const options = bySpelling.get(surface) ?? [];
      options.push(gloss ? [parts, gloss] : [parts]);
      bySpelling.set(surface, options);
    }
  }
  return bySpelling.get(text) ?? [];
}

export function fragments(chars: string): AlignedReading[] {
  const matches: AlignedReading[] = [];
  for (const [surface, parts] of rows) {
    if (!surface.includes(chars)) continue;
    let offset = 0;
    for (const [text, reading] of parts) {
      if (text === chars && reading && !/\p{Script=Han}/u.test(reading)) {
        matches.push([surface, offset, reading, Number(parts[parts.length - 1]?.[0].endsWith(surface.slice(-1)))]);
      }
      offset += text.length;
    }
  }
  return matches;
}
