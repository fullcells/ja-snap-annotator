import type { KuromojiToken } from 'kuromojin';
import { Analyzer } from 'kuromojin/lib/analyzer/Analyzer';
import { createDefaultView } from 'kuromojin/lib/analyzer/DictionaryVersions';
import { loadDictionary } from 'kuromojin/lib/analyzer/loader/loadDictionary';
import { readKuromojinDictionary } from 'kuromojin/lib/analyzer/loader/kuromojinFormat';
import { browserPlatform, isNode } from 'kuromojin/lib/analyzer/loader/platform';
import { defaultDictionaryPath } from 'kuromojin/lib/defaultDictionaryPath';
import { loadBrowserDictionary } from './dictionary-cache';

// These typed entry points are internal to the pinned Kuromojin release. Its
// public singleton retains a rejected first load and cannot accept cached bytes.
// Own one analyzer so a retry starts cleanly and no previous drafts are cached.
const dictionaryVersion = 'kuromojin@3.1.0';

async function dictionaryFor(path: string) {
	// Node resolves the installed file. Existing callers can still point at
	// a directory of the twelve legacy Kuromoji assets on either platform.
	if (isNode() || !/\.dict(?:[?#]|$)/.test(path)) return loadDictionary(path);
	const url = new URL(path, location.href).href;
	return loadBrowserDictionary(url, dictionaryVersion, browserPlatform.read,
		bytes => readKuromojinDictionary(bytes, url, browserPlatform));
}

type Morpheme = Omit<KuromojiToken, 'word_id' | 'word_type' | 'word_position'> & {
	verbose: Pick<KuromojiToken, 'word_id' | 'word_type' | 'word_position'>;
};

/** Kuroshiro adapter, also used by the spelling and gloss treatments. */
export class KuromojinAnalyzer {
	private tokenizeForSentence!: (text: string) => KuromojiToken[];

	constructor(private readonly dictionaryPath?: string, private dictionaryBytes?: Uint8Array) {}

	async init(): Promise<void> {
		const path = this.dictionaryPath || (this.dictionaryBytes ? 'kuromojin.dict' : defaultDictionaryPath());
		if (!path) throw new Error('Configure dictionaryPath with the URL of kuromojin.dict before annotating.');
		const dictionary = this.dictionaryBytes
			? await readKuromojinDictionary(this.dictionaryBytes, path, browserPlatform)
			: await dictionaryFor(path);
		this.dictionaryBytes = undefined;
		const analyzer = new Analyzer(dictionary);
		const view = createDefaultView(dictionary);
		this.tokenizeForSentence = text => analyzer.analyze(text, [], view);
	}

	// Preserve the old boundaries after 、 and 。. Passing the whole document
	// to Kuromojin can change the following word (e.g. なぜなら → なぜ + なら).
	private *tokens(text: string) {
		for (const piece of text.match(/[^、。]*[、。]|[^、。]+/gu) ?? []) {
			yield* this.tokenizeForSentence(piece);
		}
	}

	isOneMorpheme(text: string): boolean {
		const tokens = this.tokens(text);
		if (tokens.next().done) return false;
		return tokens.next().done === true;
	}

	async parse(text = ''): Promise<Morpheme[]> {
		if (!text.trim()) return [];
		const result: Morpheme[] = [];
		let position = 1;
		for (const { word_id, word_type, word_position, ...token } of this.tokens(text)) {
			// Kuroshiro mutates these objects. Use fresh copies and count UTF-16
			// units across sentences, as all downstream string slices do.
			result.push({ ...token, verbose: { word_id, word_type, word_position: position } });
			position += token.surface_form.length;
		}
		return result;
	}
}
