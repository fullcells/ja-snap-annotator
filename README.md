# ja-snap-annotator

An offline-first TypeScript library that tokenizes Japanese, supplies hiragana readings, and adds English word glosses when known.

## Use

```ts
import { annotate } from "ja-snap-annotator";

const tokens = await annotate("猫のひげは高い。");
```

Each token contains `text`, `isWord`, and—when available—`phoneticToken` and `gloss`. Glosses come from Contextual Rules, then the words2 snapshot, then from JMdict's English (see below); a word neither knows keeps a `null`/absent gloss, which an outer application (like word translation via lingop) can fill.

For a sequence of captions, call `japaneseDocumentContext(texts)` once per document and pass the result as `annotate(text, { context })`. Local evidence such as shoes or a musical instrument takes precedence over the document default. A trusted `terms` map supplies local dictionary entries for names and jargon. It never changes the snapshot.

Pass `readings` for source furigana or aliases. Each item has a UTF-16 `start` offset in the exact input, the matching `text`, a kana `reading` and an optional occurrence-specific `gloss`. The annotator ignores mismatches, overlapping hints and boundaries inside an indivisible reading. It preserves the input and converts katakana readings to hiragana.

## Dictionary loading

Node loads the 4.84 MB IPADIC dictionary from the pinned Kuromojin dependency on the first annotation. A browser bundler that handles the dependency's `new URL(..., import.meta.url)` asset reference can emit the file automatically. For manual browser or extension packaging, copy `kuromojin/dict/kuromojin.dict` to a local asset URL and call `configure` before the first annotation.

```ts
import { configure } from "ja-snap-annotator";

configure({ dictionaryPath: "/assets/kuromojin-3.1.0.dict" });
```

Browser workers need `DecompressionStream("gzip")`. They cache the compressed dictionary in IndexedDB after decoding it successfully. The cache holds one file per origin, identified by its absolute URL and Kuromojin version. Change the URL when replacing a custom file. If storage is unavailable, the browser can still load the asset directly. A failed load can be retried by calling `annotate` again. Concurrent first calls share one initialization. The tokenizer does not cache users' text.

Existing `dictionaryPath` values pointing at a directory of twelve Kuromoji files still work if the app supplies those files. To get the smaller download and persistent dictionary cache, use the single `.dict` file instead. Include the [dictionary notice](licenses/kuromojin-dictionary-NOTICE.md) when distributing the asset.

Annotations run locally. Separately, browsers and extensions check once every 24 hours for a newer JapaneseSBWords snapshot, store it in IndexedDB, and keep using local data if the check fails. A consumer can request an immediate check with `refreshJapaneseSBWordsSnapshot({ force: true })`.

## Development

```sh
npm install
npm test
```

`npm run snapshot:update` regenerates the bundled snapshot when the Supabase URL and anon/service key environment variables are present. Normal builds retain the checked-in snapshot when they are not configured.

The adapter in `src/tokenization/kuromojin.ts` uses the pinned package's per-instance dictionary loader and analyzer so cached bytes can be decoded directly and initialization failures can be retried. When upgrading Kuromojin, check those internal entry points, update the dictionary cache version and notices, and retest browser loading. The adapter keeps the boundaries after `、` and `。` and measures positions in UTF-16 units so the context rules work after emoji and supplementary kanji.

## Place names

`getSnapshotPlaceNames()` returns country and place names keyed by ISO 3166-1 alpha-2 code, such as `NZ → { local: "ニュージーランド", english: "New Zealand" }`. They come from `words2` rows whose `word_lang` is `iso3166` (the code is the `word`), bundled with the snapshot, so apps name places offline without keeping their own lists. The matching `en → ja` rows (`New Zealand → ニュージーランド`) mark the preferred form where `words2` holds several ja words for one place. Fix a name in `words2`, then refresh the snapshot and release.

## Dictionary readings and alignment

The build indexes the checked-in JMdict data by spelling and aligned reading fragment. Node loads the relevant sections on demand. Browser bundlers use the compact dictionary through the package’s browser mapping. After refreshing JMdict, run `npm run build` to regenerate the Node index.

Japanese word readings use Kuromojin/Kuroshiro first, then exact complete-word matches from the bundled [JMdictFurigana](https://github.com/Doublevil/JmdictFurigana) resource. It supplies dictionary readings together with their character spans. The resolver preserves lexical token boundaries and glosses; it skips ambiguous alternatives unless the current reading matches one, and never splits indivisible multi-kanji readings. A short reviewed list (`src/readings/group-splits.ts`) names the few groups JMdictFurigana keeps whole that are conventionally read per character, so each kanji carries its own part: 日本 is 日 に + 本 ほん (or 日 にっ + 本 ぽん), not one にほん over the pair. True jukujikun (今日 きょう, 大人 おとな) stay whole. Where the dictionary lists a word with both readings of 日本, the resolver takes the everyday にほん over Kuromojin's formal にっぽん (日本, 日本人, 日本銀行); a word it lists only as にっぽん keeps that reading. Existing color, symbol, counter and other handwritten treatments remain in place and authoritative.

`resolveJapaneseReadings(tokens, protectedText?)` can also repair cached annotations without re-tokenizing them. Use `protectedText` for any caller-owned manually verified word or character readings. Built-in protected readings also apply to cached annotations and `spellTokens`. Known isolated-character readings are retained; missing ones can now be recovered when the dictionary offers an unambiguous reading.

When a phonetic part still contains kanji, a second pass uses aligned dictionary word context and kana stems to recover missing readings across tokenizer boundaries (for example, `咥` + `えた`, `憑` + `りつかれた`, and `頑` + `なに`). It selects the longest matching context and leaves tied alternatives unresolved. It preserves token boundaries, glosses, existing kana readings and indivisible kanji groups. It does not assign a universal reading to each kanji. No additional runtime dependency, remote request, or dictionary download is required.

A small lexical supplement covers terms absent from the dictionary and interrupted dialogue. The 52-character regression set is in `scripts/data/missing-reading-coverage.json`. The idempotent data patch in `scripts/data/ensure-missing-reading-glosses.sql` supplies JA→EN character and word glosses in Supabase `words2`; the corresponding rows are also bundled for offline use. New rows remain `is_human_verified = false`.

Source text needs separate editorial review: `受け就ぐ` appears to mean `受け継ぐ` (read as うけつぐ); `相會` in the supplied dialogue likely corrupts `相手`, but this package retains literal 會=かい rather than inventing that correction. `空鬱` is unusual and is given only a literal くううつ reading. These readings do not certify those spellings as standard Japanese. The Japanese lines establish lexical context; their English translations help interpret intended meanings. Partial romaji helps locate failed spans but is not trusted as a pronunciation reference. Subtitle IDs help locate source corrections, but are unnecessary for dictionary lookup.

### Optional broader analyzers

For a larger future fallback, [Sudachi / SudachiDict](https://github.com/WorksApplications/SudachiDict) is commercially usable under Apache-2.0, subject to the included third-party notices. Run it as an optional developer-side or server-side audit and incorporate reviewed lexical additions into the shipped data. Bundling its analyzer and additional dictionaries into every browser consumer would add substantial assets and integration work. Current V1 dictionaries require compatible Sudachi/SudachiPy versions; pin the analyzer and dictionary together. It provides morphology/readings, not English glosses.

Neither dictionary can guarantee readings for arbitrary names, invented words, or corrupt source text. Note that this project's own `LICENSE.md` is currently CC BY-NC-SA 4.0; commercial permission for upstream dictionaries does not change this repository's source license.

The index is generated, not maintained as a word exception list. Run `npm run readings:update` monthly to import the latest published dictionary, then build, test and release. For a reproducible import: `node scripts/import-jmdict-furigana.mjs /path/to/JmdictFurigana.json <release-tag>`. Normal builds and annotations remain offline. Source release, SHA-256 and attribution are recorded in `src/readings/jmdict-furigana-source.json`.

Reading data is derived from JMdict (© Jim Breen / EDRDG) and Doublevil's JMdictFurigana, under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/); see `THIRD_PARTY_NOTICES.md` and `licenses/`. The generated data remains under that license, separately from this library's source license. Consumer apps should retain source acknowledgement in their documentation or Sources/About page.

## Word boundaries

Kuromojin splits more finely than a learner reads (あり + ます, 路面 + 電車, のり + ば, 背 + が + 高い). After tokenization, adjacent tokens are joined into one when the joined text is a known unit (`src/treatments/dictionary-merges.ts`), longest match first, within limits read from Kuromojin's analysis:

- **words2 rows** (JA→EN only) are the house lexicon of units: word forms (あります, ですか), compounds, phrases (背が高い, 歯を磨く, とは, の上, には), adverb phrases (どうやって) and names (ハリー・ポッター). So a row is also a promise: words2 should only hold units the annotator may show as one token (not 私は or 前に). EN→JA rows are translations (where is it → どこですか, I → 私は) and never join tokens; they still supply a gloss, read in reverse, for a token that is already whole. A row with a particle at either end joins only when Kuromojin also splits it on its own; では, でも, なるほど and もの are single words to Kuromojin, so a split で + は in text stays two tokens.
- **JMdict** contributes nouns only: compounds and broken kana words (路面電車, のりば).
- **Numbers** belong to the numbers treatment: kanji numerals are one number (十 + 一 → 十一), 何 + counter is one question word (何回, 何分), and other counters stay separate tokens with counting readings (3 + 羽, 一 + 冊 いっさつ).
- **Ranges** keep the original `〜`, `～` or `~` with the reading から on the mark itself in numeric, time and weekday ranges such as 1〜4, 9時〜17時 and 月〜金. Placeholders, elongated sounds and ambiguous place-name pairs keep the original punctuation.

A words2 row also joins its **inflected forms**: when the last piece is one inflected verb or adjective, the span's dictionary form (the text before it plus its basic form) is looked up, so 気 + に + なってて, 気 + に + なり and 背 + が + 高かった join by the rows 気になる and 背が高い and take their gloss (気になってて curious; 気になら + ない curious + not). So a phrase needs one row, in its dictionary form, not one per inflection (役に立ち, 役に立って). Only words2 rows join this way: JMdict lists transparent expressions too (絵を描く, 雨が降る), which learners read word by word.

This replaced the hand-written regroup list ("BRUTE MERGE"). To make something one token, add a words2 row for it; to split something that Kuromojin joins, use `tokenSplits` in `src/annotator/annotate.ts`.

## Grammatical context glosses

Particles and a few common words take their sense from the words around them, decided from Kuromojin's analysis of the whole text (parts of speech, dictionary forms) in `src/glosses/context-glosses.ts`. It runs after the other context rules, so it is the strongest gloss for the tokens it touches.

- **に by its verb:** on before 乗る (電車に乗ります); to before verbs of motion (行く, 来る, 帰る, 曲がる …) and of telling (聞く, 教える, 連絡する …); per between a period and a count (週に一回, and 月 there is month).
- **と with** between a noun and a verb of doing something together (誰と旅行したい, 人と会う, 友達と一緒に).
- **でも -ever** after a question word (どの席でも, 何でも).
- **ね by its place:** closing a clause it is right? (いいですね, 始めますね, いいねえ); opening a sentence it is hey (ね、聞いて, ねえ、ちょっと, あのね). Kuromojin tags both as sentence-final particles, so position decides.
- **Words:** 聞く after に is ask (人に聞きます); よく before a verb of knowing is well (よく知りません); 中 read ちゅう as a suffix is during (旅行中); この/その/あの辺 is area; 困った before とき/時/場合 is in trouble.

Underfit on purpose: a rule changes a gloss only on that explicit evidence, and everything else keeps the gloss it had. A fragment without its verb (家族と) and に after a time or adverbial word (前に, ときに, 一緒に, 3時に) are left alone. A sense that is wrong in every context belongs in the words2 row instead (方角 is glossed direction there, not angle; 乗り場 boarding area, not station).

**Context readings** (`src/readings/context-readings.ts`): 間 on its own (a noun, not a suffix) is read あいだ, "between" (カフェの間に, 間に); as a suffix it keeps its reading (新町〜海岸間 かん), and so do words that contain it (間に合う, 昼間). Kuromojin reads it ま, a sense learner text almost never means.

## English glosses from JMdict

A word the words2 snapshot has no row for (路面 road surface, 運賃 fare, 交番 police box, きっぷ ticket, エレベーター elevator) takes an English gloss from [JMdict](https://www.edrdg.org/wiki/index.php/JMdict-EDICT_Dictionary_Project), offline. It is always on, with no option. Order of precedence: words2 rows, then the dictionary form's words2 row (答えて → 答える), then JMdict, then the context rules and counter glosses, which still override all of them.

- **Words with kanji** use a gloss column added to the reading index (`src/readings/jmdict-furigana.json`), picked by spelling *and* resolved reading (角 かど corner, 角 かく angle). Without a matching reading, a spelling's gloss is used only when all its readings agree, so a wrong reading gives a wrong gloss or none.
- **Words in kana** use `src/glosses/jmdict-kana-glosses.json`, keyed as written. A kana form that may be several words gets all their glosses, joined by " / ", words usually written in kana first (かど, 過度 or 角: "excessive / corner"; あめ: "candy / rain").
- **Inflected words** use their dictionary form's gloss with the base-form fallback's rules (kanji dictionary forms only).
- **Content words only:** particles, auxiliaries, symbols, numbers, names and dependent nouns (こと, ため) are never glossed from JMdict. (Kana words Kuromojin splits, such as み + らい, are joined back first: see Word boundaries.) Names Kuromojin takes for common nouns (大橋 large bridge) get literal glosses.

Glosses are converted to the snapshot's short learner style at import time (one sense, one short gloss, no brackets, no "to" on verbs, no leading article); the rules are documented in `scripts/jmdict-gloss-style.mjs`. `npm run glosses:update` re-imports from the [jmdict-simplified](https://github.com/scriptin/jmdict-simplified) release recorded in `src/glosses/jmdict-glosses-source.json` (the only online step); `npm run glosses:update -- <release tag>` picks another release, and `node --max-old-space-size=6144 scripts/import-jmdict-glosses.mjs /path/to/jmdict-eng.json <release tag>` imports a local file. Run it after `npm run readings:update`, using a JMdict release close to the reading index's.

Gloss data is derived from JMdict (© Jim Breen / EDRDG) via jmdict-simplified, under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), like the reading data. Glosses copied into stored annotations, word banks or printed material carry that licence and need attribution there too.

## Releases

Releases are automatic. Every push to `main` runs the build and tests (`.github/workflows/release.yml`). When `package.json`'s version has no GitHub release yet, the workflow packs the tarball (`npm run release:pack`: compiled code, dictionary data and licenses, no install-time build scripts) and publishes it as release `v<version>`. Pushes that don't change the version only run the checks.

To release: raise the version (`npm version minor --no-git-tag-version`, or patch / major), commit, push. Consumers pin the release URL, for example:

```json
"ja-snap-annotator": "https://github.com/fullcells/ja-snap-annotator/releases/download/v0.3.0/ja-snap-annotator-0.3.0.tgz"
```

Pin a version rather than "latest": annotations are generated data, and a new annotator changes readings, glosses and boundaries, so each consumer moves to a new release deliberately (install, re-annotate, review the diff). `npm run release:pack` still builds the same tarball locally into `releases/`.

## Browser workers

Use the dedicated entry point to keep dictionaries out of the application bundle.
Initialize a single worker on demand, then reuse its annotator for each edit.

```ts
import { loadAnnotationAssets } from 'lingop/annotation-assets'
import { createBrowserAnnotator } from 'ja-snap-annotator/browser'

const assets = await loadAnnotationAssets({ language: 'ja', onProgress: p => postMessage(p) })
const annotator = await createBrowserAnnotator(assets)
const tokens = await annotator.annotate('今日は雨です。')
```

Lingop 0.8.103 adds this loader. It checks the compatible v1 manifest daily,
verifies compressed files and retains a complete pack in IndexedDB when
available. Wait for the factory to finish before accepting input. Link to
`assets.noticesUrl` for attribution. The normal background words2 refresh
continues independently of the dictionary cache.

After building, run `npm run browser:assets` to generate `releases/browser`.
The release workflow publishes the tagged snapshot to Cloudflare R2.
It updates [v1](https://assets.lingo.camp/ja-snap-annotator/v1.json) and
[v2](https://assets.lingo.camp/ja-snap-annotator/v2.json) only after
verifying each pack's objects and immutable manifest. Rerun the release
commit to retry an interrupted publication.

Run `npm run browser:compact -- --brotli` after `npm run browser:assets`
to build v2 locally. It reuses the tokenizer, notices, kana and words
files, stores the readings without redundant spelling strings, and adds
Brotli alternatives to the three gzip files. The builder verifies every
restored spelling. Lingop 0.8.121 can load v2 with up to two concurrent
downloads, native Brotli detection and per-file gzip recovery.

To add v2 to a release already on v1, run the Release workflow on main
with `compact_only` enabled. The package version must match the current
release. The job compares the live and versioned v1 manifests and checks
each file's path, length and SHA-256 before building and publishing only
v2. Never replace the contents of an existing immutable manifest.

The pinned Lingop publisher uses the GitHub runner's AWS CLI v2 and three
Actions secrets, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY`.
Use object read/write access limited to the `camplingo-assets` bucket.
Existing Google Cloud Storage copies remain available for rollback.
