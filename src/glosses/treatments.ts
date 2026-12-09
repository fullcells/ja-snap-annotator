import japaneseGlossOverrides from './overrides';
import type { AnnotatedToken } from '../types';

// Apply all deterministic/offline Japanese gloss knowledge. Glosses neither words2
// nor JMdict knows stay null, so an online wrapper can still fill them later. Calling
// this again after online glossing is safe and also cleans generated glosses.
export function applyJapaneseGlossTreatments(annotatedTokens: AnnotatedToken[]): AnnotatedToken[] {
	const tokens = annotatedTokens.map(token => ({
		...token,
		gloss: japaneseGlossOverrides[token.text.toLowerCase()] ?? token.gloss ?? null,
	}));
	const text = tokens.map(token => token.text).join('');

	// TRANSLATION FIX: Gloss ends with "…-TE" => Remove the "-TE".
	tokens.filter(token => token.gloss?.endsWith("-TE") && token.gloss.length > 3).forEach(token => {
		token.gloss = token.gloss.replace(/-TE$/, "");
	});
	// TRANSLATION FIX: Remove "it " from e.g. "it was hot".
	tokens.filter(token => token.gloss?.toLowerCase()?.startsWith("it ") && token.gloss.split(" ").length > 2).forEach(token => {
		token.gloss = token.gloss.replace(/^it /i, "");
	});
	// FROM ML TRANSLATION: LITERARY-GLOSS-ALIGNMENT: "was hot" => "hot was".
	tokens.filter(
		token => token.gloss?.toLowerCase()?.startsWith("was ") && token.gloss.split(" ").length > 1 && !token.gloss.endsWith("?"),
	).forEach(token => {
		token.gloss = (token.gloss.toLowerCase().replace(/^was\s+/i, "") + " was").trim();
	});
	// FROM ML TRANSLATION: LITERARY-GLOSS-ALIGNMENT: move "let's" to the back.
	tokens.filter(
		token => token.gloss?.toLowerCase().startsWith("let's ") && token.gloss.split(" ").length > 1 && !token.gloss.endsWith("?"),
	).forEach(token => {
		token.gloss = (token.gloss.replace(/^let's\s+/i, "") + " let's").trim();
	});

	// して - do / wear (accessory)
	if (tokens.some(token => token.text === "して")) {
		if (["首輪","ジーンズ","腕時計","メガネ","ネックレス","イヤリング","指輪","手袋","マフラー"].some(clothing => text.includes(clothing))) {
			tokens.filter(token => token.text === "して").forEach(token => (token.gloss = "wear (accessory)"));
		}
	}

	if (tokens.some(token => token.text === "猫")) {
		if (tokens.some(token => token.text === "ひげ")) {
			tokens.filter(token => token.text === "ひげ").forEach(token => (token.gloss = "whiskers"));
		} else {
			tokens.filter(token => token.text === "ひげ").forEach(token => (token.gloss = "beard"));
		}
	}

	// 高い - high / expensive
	if (tokens.some(token => token.text === "高い")) {
		const gloss = ["店","安い","安"].some(shopWord => text.includes(shopWord)) ? "expensive" : "high";
		tokens.filter(token => token.text === "高い").forEach(token => (token.gloss = gloss));
	}

	// また - again / also
	if (tokens.some(token => token.text === "また")) {
		tokens.forEach((token, index) => {
			if (token.text !== "また") return;
			token.gloss = !tokens[index - 1]?.isWord ? "also" : "again";
		});
	}

	// Verb て-form + standalone み: 試しにする meaning, e.g. 言って + み.
	tokens.forEach((token, index) => {
		if (token.text === "み" && tokens[index - 1]?.text.endsWith("て")) {
			token.gloss = "try";
		}
	});

	// と + 言/…
	if (tokens.some(token => token.text === "と")) {
		tokens.forEach((token, index) => {
			if (token.text !== "と") return;
			const previousToken = tokens[index - 1];
			const nextToken = tokens[index + 1];
			if (["、",",","。"].includes(nextToken?.text)) {
				if (["ます","ました","ません","る","た","て","で","ない","ている","ています","ていた","ていました","たい"].some(likelyVerbTail => previousToken?.text?.endsWith(likelyVerbTail))) { // Future: Replace this with knowing if the actual previous token was a Verb or not from Kuromoji.
					token.gloss = "when";
				}
			}
			if (["」"].some(quoteChar => previousToken?.text?.includes(quoteChar))) token.gloss = "❞";
			if (["言","思","話","聞"].some(specialVerb => nextToken?.text?.includes(specialVerb))) token.gloss = "❞"; // ~ 話 // ~+ ["遊","結婚"] <- played-with/married-to <- comitative rather than quotative // LLM Recommendation; check left is a verb first (may need to skip a token, in case there are particles before the verb)
		});
	}

	// […ん,で]
	if (tokens.some(token => token.text === "で")) {
		tokens.forEach((token, index) => {
			if (token.text !== "で") return;
			// i.e. this is the 'te' form, rather than "in": a verb stem 飲ん / 読ん / 住ん split from its で (cached annotations;
			// fresh ones join them). Not after a noun that ends in ん (赤ちゃんで, みかんで, 田中さんで).
			if (/^\p{Script=Han}+ん$/u.test(tokens[index - 1]?.text ?? "")) token.gloss = "⤔";
		});
	}

	// [には] <- so rare, i'm opting to remove it actually, and instead do the opposite; treat [に,は] when it means 'に' "regarding it" instead
	// if (tokens.some(token => token.text === "には")) {
	// 	tokens.forEach((token, index) => {
	// 		if (token.text !== "には") return;
	// 		const previousToken = tokens[index - 1];
	// 		if (["上","下","図書館","家","中","公園","ここ","左","側","右"].some(quoteChar => previousToken?.text?.includes(quoteChar))) token.gloss = "at :"; // prob better to do the inverse actually - since there's SO MANY Cases for this
	// 	});
	// }

	// CONTEXT SENSES: common words whose words2 row gives a sense that is wrong where learners meet them (directions,
	// transit, instructions). Each rule only fires in its context; elsewhere the row's gloss stays.
	const PARTICLES = new Set(["は","が","を","に","へ","で","と","の","も","から","まで","より","や","か"]);
	const nextText = (index: number) => tokens[index + 1]?.text;
	const prevText = (index: number) => tokens[index - 1]?.text;

	// 〇をつけて / ×をつけて: mark (with a circle), not attach.
	const MARKS = new Set(["〇","○","◯","×","✕","✓","丸","印","しるし","チェック"]);
	tokens.forEach((token, index) => {
		if (/^つけ/.test(token.text) && prevText(index) === "を" && MARKS.has(prevText(index - 1) ?? "")) token.gloss = "mark";
	});

	// ほう: (the) one in a choice or comparison (正しいほうに, 急行のほうが), direction after の (出口のほうです).
	tokens.forEach((token, index) => {
		if (token.text !== "ほう") return;
		const previous = prevText(index) ?? "";
		if (nextText(index) === "が" || /[いるた]$/.test(previous)) token.gloss = "(the) one";
		else if (previous === "の") token.gloss = "direction";
	});

	// 曲がる and its forms: turn, in directions (右に曲がって, 角を曲がります, 道を曲がり).
	if (["右","左","角","信号","交差点","道","まっすぐ","ところ"].some(word => text.includes(word))) {
		tokens.filter(token => /^曲が/.test(token.text)).forEach(token => (token.gloss = "turn"));
	}

	// 角 on its own: かど, a corner (カフェは角にあります). かく (angle, horn) is the reading inside compounds, which are
	// tokens of their own (三角, 角度).
	tokens.forEach((token, index) => {
		if (token.text !== "角") return;
		const next = nextText(index);
		if (tokens.length === 1 || (next && PARTICLES.has(next)) || next === "です") {
			token.gloss = "corner";
			token.phoneticToken = [["角", "かど"]];
		}
	});

	// 普通: a local train in a transit context (普通だけ止まる駅, 8時7分の普通), or as the subject of a train's coming,
	// stopping or running at a time (普通は15分ごとに来ます). On its own (a timetable cell) there is no context: the row's
	// gloss stays. (普通免許 is one word, from JMdict.)
	const TRANSIT = ["急行","快速","特急","各駅","電車","列車","駅","番線","止まる","止まり","乗って","乗り","行き","発車","時刻","線"];
	tokens.forEach((token, index) => {
		if (token.text !== "普通") return;
		// in a transit text, or after a departure time: 8時7分の普通 (the 8:07 local)
		const runs = /普通[はがも]/.test(text) && /(?:来|止ま|走|出ま|着|発車)/.test(text) && /(?:[0-9０-９]+[時分]|ごと)/.test(text);
		if (TRANSIT.some(word => text.includes(word)) || /[0-9０-９]+[時分]の普通/.test(text) || runs) token.gloss = "local (train)";
	});

	// 行き after a place, not followed by a verb ending: bound for (新町行き, 空港行きの電車, どこ行きですか).
	// 行きます / 行きたい stay the verb.
	const VERB_ENDINGS = /^(ます|ますか|ません|ませんか|ました|ましょう|ましょうか|たい|たかった|なさい)/;
	tokens.forEach((token, index) => {
		if (token.text !== "行き") return;
		const next = nextText(index) ?? "";
		if (VERB_ENDINGS.test(next) || (["に","へ"].includes(prevText(index) ?? "") && /^[、,]$/.test(next))) {
			token.gloss = "going";
			return;
		}
		const previous = tokens[index - 1];
		if (!previous?.isWord || PARTICLES.has(previous.text)) {
			if (PARTICLES.has(next)) token.gloss = "outbound trip";
			return;
		}
		if (["どうやって","何で","まっすぐ","歩いて"].includes(previous.text)) return;
		token.gloss = "bound for";
	});

	// Transit and directions: senses learners meet on stations, timetables and maps.
	const isTransit = TRANSIT.some(word => text.includes(word)) || ["乗り場","のりば","改札","きっぷ","切符","運賃"].some(word => text.includes(word));
	const TIME = /^(?:[0-9０-９]+|時|分|日|月|年|時間|日間|週間|秒|ごろ)$/;
	const afterTime = (index: number) => TIME.test(prevText(index) ?? "");
	const followsClockTime = (index: number) => /[0-9０-９]{1,2}(?:[:：][0-9０-９]{2}|時(?:[0-9０-９]{1,2}分)?)\s*$/u
		.test(tokens.slice(0, index).map(part => part.text).join(""));
	tokens.forEach((token, index) => {
		const previous = prevText(index) ?? "", next = nextText(index) ?? "";
		switch (token.text) {
			case "ホーム": if (isTransit) token.gloss = "platform"; break;                 // このホームの電車 (not "home")
			case "降り": case "降りて": case "降ります": case "降りる": if (isTransit) token.gloss = "get off"; break;
			case "案内": if (isTransit) token.gloss = "information"; break;                  // 発車案内, 駅の案内
			case "窓口": if (isTransit) token.gloss = "ticket counter"; break;               // 駅の窓口
			case "前": if (previous === "の") token.gloss = "front"; else if (afterTime(index)) token.gloss = "before"; break; // 駅の前, 5分前
			case "先": if (next === "に") token.gloss = "first"; else if (previous === "の" || previous === "その") token.gloss = "ahead"; break; // 先に着く
			case "発": if (followsClockTime(index) || ["時","分","何時"].includes(previous)) token.gloss = "departure"; break;
			case "着": {
				// Times printed with or without spaces are followed by the timetable suffix ちゃく.
				if (followsClockTime(index)) {
					token.gloss = "arrival";
					token.phoneticToken = [["着", "ちゃく"]];
				} else if (token.phoneticToken?.[0]?.[1] === "き") {
					token.gloss = "wear"; // 服を着ます
				}
				break;
			}
			case "より":                                    // 9時より (from); 平日より少ない (than); より高い keeps "more"
				if (afterTime(index)) token.gloss = "from";
				else if (tokens[index - 1]?.isWord && !PARTICLES.has(previous)) token.gloss = "than";
				break;
			case "あいだ": if (previous === "の") token.gloss = "between"; break;          // 新町と高田のあいだに
			case "間": if (previous === "の" || tokens.slice(Math.max(0, index - 3), index).some(t => /^[〜～]$/.test(t.text))) token.gloss = "between"; break; // 新町〜海岸間
			case "台": if (previous === "時") token.gloss = "(hour) range"; break;             // 7時台の電車: trains in the 7 o'clock hour
			case "書": if (tokens[index - 1]?.isWord && !PARTICLES.has(previous)) token.gloss = "document"; break; // 予約確認 + 書
			case "通過": if (isTransit || tokens.length === 1) token.gloss = "passes (without stopping)"; break; // timetable mark
			case "線路": if (isTransit || tokens.length === 1) token.gloss = "track"; break;
			// レ in a timetable text: the mark for a train that passes without stopping (レ＝通過). On its own the row
			// stays "re" (the note, ド・レ・ミ): a bare label gives no context.
			case "レ": if (isTransit || text.includes("通過")) token.gloss = "passes (timetable mark)"; break;
			// とき after a clause (運転するとき, 着いたとき, 子どものとき): when. The row keeps "time" (とき on its own).
			case "とき": if (previous === "の" || /(?:る|た|だ|い|ない|な)$/.test(previous)) token.gloss = "when"; break;
		}
	});

	// NUMBERS/COUNTERS
	const japaneseNumberPattern = /^[0-9０-９〇零一二三四五六七八九十百千万億兆壱弐参拾]+$/;
	const normalizeFullWidthDigits = (value: string): string =>
		value.replace(/[０-９]/g, character => String.fromCharCode(character.charCodeAt(0) - 0xFEE0));
	const isOneNumber = (value: string): boolean => {
		const normalized = normalizeFullWidthDigits(value);
		// Arabic numerals: 1, 01, １, ０１, etc.
		if (/^[0-9]+$/.test(normalized)) return Number(normalized) === 1;
		// Kanji numerals: only exact "one" should be singular.
		return /^(一|壱)$/.test(value);
	};
	const applyNumberCounterGloss = (counterText: string, singularGloss: string, pluralGloss: string): void => {
		tokens.forEach((token, index) => {
			if (token.text !== counterText || index === 0) return;
			if (counterText === "発" && followsClockTime(index)) return;
			const previousToken = tokens[index - 1];
			if (previousToken.text === "何") {
				if (counterText !== "時") { // skip "何時"
					// "何時間", "何歳", "何本" => "how many hours", etc.
					previousToken.gloss = "how many";
					token.gloss = pluralGloss;
				}
			} else if (japaneseNumberPattern.test(previousToken.text)) {
				token.gloss = isOneNumber(previousToken.text) ? singularGloss : pluralGloss;
			}
		});
	};
	const counterGlosses: Array<[string, string, string]> = [
		["時間", "hour", "hours"],
		["歳", "year old", "years old"],
		["本", "(long)", "(long)"],
		["発", "shot", "shots"],

		// Below are LLM-generated and haven't popped up yet - so only carefully enabling them.
		["人", "(person)", "(people)"],
		["個", "(item)", "(items)"],
		["杯", "(cup)", "(cups)"],
		["枚", "(flat)", "(flat)"],
		["つ", "(thing)", "(things)"],
		["匹", "(animal)", "(animals)"],
		["羽", "(bird)", "(birds)"],
		["冊", "(book)", "(books)"],
		["時", "o'clock", "o'clock"],
		["台", "(vehicle)", "(vehicles)"],
		["組", "(set)", "(sets)"],

		// ["頭", "large animal", "large animals"],
		// ["台", "machine", "machines"],
		// ["回", "time", "times"],
		// ["度", "time/degree", "times/degrees"],
		// ["階", "floor", "floors"],
		// ["軒", "building", "buildings"],
		// ["件", "case", "cases"],
		// ["泊", "night", "nights"],
		// ["着", "piece of clothing", "pieces of clothing"],
		// ["足", "pair", "pairs"],
		// ["円", "yen", "yen"],
		// ["秒", "second", "seconds"],
		// ["分", "minute", "minutes"],
		// ["日", "day", "days"],
		// ["週間", "week", "weeks"],
		// ["ヶ月", "month", "months"],
		// ["か月", "month", "months"],
		// ["カ月", "month", "months"],
		// ["年", "year", "years"],
	];
	counterGlosses.forEach(([counter, singular, plural]) => {
		applyNumberCounterGloss(counter, singular, plural);
	});

	return tokens;
}
