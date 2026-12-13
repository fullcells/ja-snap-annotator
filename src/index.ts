export {
	annotate,
	applyJapaneseContextVerbGlosses,
	configure,
	spellTokens,
	tokenizeAndSpell,
	type JapaneseAnnotateOptions,
	type JaSnapAnnotatorConfiguration,
} from './annotator/annotate';
export {
	getSnapshotJapaneseSBWords,
	getSnapshotPlaceNames,
	placeNamesFromRows,
	type PlaceNames,
	refreshJapaneseSBWordsSnapshot,
	type JapaneseSBWords,
	type JapaneseSBWordsSnapshot,
	type JapaneseSBWordsSnapshotRefreshResult,
} from './snapshot/japanese-sb-words';
export { applyJapaneseGlossTreatments } from './glosses/treatments';
export { applyJapaneseJmdictGlosses, japaneseJmdictGloss, japaneseJmdictKanaGloss, japaneseGlossSource } from './glosses/jmdict';
export type { AnnotatedToken, PhoneticPart, PhoneticToken, SBWordRow2 } from './types';

export { resolveJapaneseReadings, japaneseReadingSource } from './readings/resolve-japanese-readings';
export { applyJapaneseMarks } from './treatments/marks';
export { applyJapaneseNumberTokens, applyJapaneseNumberReadings, applyJapaneseCounterGlosses, japaneseNumberReading, parseJapaneseNumber, JAPANESE_COUNTERS, JAPANESE_COUNTER_GLOSSES } from './treatments/numbers';

export type { JapaneseReadingHint } from './readings/source-hints';
export { japaneseDocumentContext, type JapaneseDocumentContext } from './glosses/document-context';
