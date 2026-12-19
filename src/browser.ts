import type { JapaneseAnnotateOptions } from './annotator/annotate';
import type { AnnotatedToken } from './types';

export interface JapaneseAssets {
	language: 'ja';
	schema: 1;
	readJSON(name: 'words' | 'readings' | 'kana'): Promise<unknown>;
	readBytes(name: 'tokenizer'): Uint8Array;
}

/** Create once inside a worker. Each factory call owns its dictionaries and snapshot state. */
export async function createBrowserAnnotator(assets: JapaneseAssets): Promise<{
	annotate(text: string, options?: JapaneseAnnotateOptions): Promise<AnnotatedToken[]>;
}> {
	if (assets.language !== 'ja' || assets.schema !== 1) throw new Error('Expected Japanese v1 assets.');
	const readings = await assets.readJSON('readings');
	const kana = await assets.readJSON('kana');
	const words = await assets.readJSON('words') as { schemaVersion: number; rows: unknown[] };
	if (!Array.isArray(readings) || !readings.length || !kana || typeof kana !== 'object' ||
		words?.schemaVersion !== 1 || !Array.isArray(words.rows)) throw new Error('Invalid Japanese data.');
	const engine: typeof import('./annotator/annotate') = require('./browser-engine')({ readings, kana, words });
	engine.configure({ dictionaryBytes: assets.readBytes('tokenizer') });
	await engine.annotate('日本語の本を読みます。');
	return { annotate: engine.annotate };
}
