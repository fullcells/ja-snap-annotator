// Context senses (src/glosses/treatments.ts): common words whose words2 row gives a sense that is wrong where learners
// meet them. Each rule fires only in its context; elsewhere the row's gloss stays (the rows themselves are fixed in words2).
const assert = require('node:assert/strict');
const test = require('node:test');
const {annotate, applyJapaneseContextVerbGlosses} = require('../dist');
const token = async (text, word) => (await annotate(text)).find(t => t.text === word);
const gloss = async (text, word) => (await token(text, word))?.gloss;

test('keeps critical readings and senses in unambiguous beginner constructions', async () => {
	for (const [text, word, reading, expectedGloss] of [
		['誰がいますか？', '誰', 'だれ', 'Who'],
		['今日は月曜日です。', '今日', 'きょう', 'today'],
		['写真を撮りました。', '撮り', 'とり', 'take'],
		['雨が降ります。', '降り', 'ふり', 'rain'],
		['雪がたくさん降っています。', '降って', 'ふって', 'snow'],
		['お風呂場で何をしていますか？', '場', 'ば', 'place'],
		['公園に入りました。', '入り', 'はいり', 'enter'],
		['猫を外に出した。', '外', 'そと', 'outside'],
	]) {
		const value = await token(text, word);
		assert.equal(value.phoneticToken.map(p => p[1] ?? p[0]).join(''), reading, text);
		assert.equal(value.gloss, expectedGloss, text);
	}
	assert.notEqual(await gloss('電車から降ります。', '降り'), 'rain');
	assert.equal(await gloss('パンにバターを塗っています。', '塗って'), 'spread');
	assert.equal(await gloss('壁を青く塗っています。', '塗って'), 'paint');
});

test('restores only the reviewed verb senses after generic dictionary glossing', async () => {
	for (const [text, word, generic, expected] of [
		['雨が降ります。', '降り', 'descend', 'rain'],
		['雪がたくさん降っています。', '降って', 'fall', 'snow'],
		['電車から降ります。', '降り', 'get off', 'get off'],
		['写真を撮りました。', '撮り', 'photo', 'take'],
		['パンにバターを塗っています。', '塗って', 'paint', 'spread'],
		['壁を青く塗っています。', '塗って', 'paint', 'paint'],
		['駅に行きます。', 'に', 'at', 'at'],
	]) {
		const original = await annotate(text);
		const annotated = original.map(t => t.text === word ? { ...t, gloss: generic } : t);
		const result = await applyJapaneseContextVerbGlosses(annotated);
		assert.deepEqual(result, annotated.map(t => t.text === word ? { ...t, gloss: expected } : t), text);
	}
});

test('みたい after a verb in the て or で form expresses a desire to try it', async () => {
	for (const text of ['新幹線とヘリコプター、どちらに乗ってみたいですか。', '食べてみたい', '読んでみたいです。']) {
		assert.equal(await gloss(text, 'みたい'), 'want to try', text);
	}
	for (const text of ['みたい', '子供みたいだ', '初めてみたい。', '雨が降ったみたい。']) {
		assert.equal(await gloss(text, 'みたい'), 'like', text);
	}
});

test('や links examples in a list', async () => {
	assert.equal(await gloss('お寺やお城', 'や'), 'and');
});

test('〇をつけて: mark, not attach', async () => {
	assert.equal(await gloss('正しいほうに〇をつけてください。', 'つけて'), 'mark');
	assert.equal(await gloss('×をつけてください', 'つけて'), 'mark');
	assert.notEqual(await gloss('帽子をつけてください', 'つけて'), 'mark');
});

test('ほう: (the) one in a choice or comparison, direction after の', async () => {
	assert.equal(await gloss('正しいほうに〇をつけてください。', 'ほう'), '(the) one');
	assert.equal(await gloss('急行のほうが速いです', 'ほう'), '(the) one');
	assert.equal(await gloss('出口のほうです', 'ほう'), 'direction');
});

test('曲がる in directions: turn', async () => {
	assert.equal(await gloss('右に曲がってください', '曲がって'), 'turn');
	assert.equal(await gloss('角を左に曲がります', '曲がり'), 'turn');
	assert.notEqual(await gloss('曲がった釘', '曲がった'), 'turn');
});

test('角 on its own is かど, a corner; compounds keep their reading', async () => {
	const t = await token('カフェは角にあります', '角');
	assert.equal(t.gloss, 'corner');
	assert.deepEqual(t.phoneticToken, [['角', 'かど']]);
	assert.equal((await token('角', '角')).phoneticToken[0][1], 'かど');
	assert.equal((await token('三角', '三角')).phoneticToken.map(p => p[1]).join(''), 'さんかく');
});

test('普通: local (train) in a transit context, the row elsewhere; 普通免許 is one word', async () => {
	assert.equal(await gloss('普通だけ止まる駅', '普通'), 'local (train)');
	assert.equal(await gloss('8時7分の普通', '普通'), 'local (train)');
	assert.equal(await gloss('普通免許', '普通免許'), "ordinary driver's license"); // one word now (dictionary-guided merging)
	assert.ok(!['local (train)', 'standard (licence)'].includes(await gloss('普通は高い', '普通')));
});

test('行き after a place: bound for; 行きます stays the verb', async () => {
	assert.equal(await gloss('行き', '行き'), 'bound for');
	assert.equal(await gloss('行きはバスです。', '行き'), 'outbound trip');
	assert.equal(await gloss('新町行きの電車', '行き'), 'bound for');
	assert.equal(await gloss('どこ行きですか', '行き'), 'bound for');
	for (const text of ['空港に行きます', 'どうやって行きますか', '行きたいです', '病院に行き、治療を受けました。'])
		assert.equal(await gloss(text, '行き'), 'going', text);
});

test('発 keeps its counting sense and the departure gloss after a time', async () => {
	assert.equal(await gloss('発', '発'), 'departure');
	for (const text of ['08:13発', '１０：００ 発', '9時50分発', '何時発'])
		assert.equal(await gloss(text, '発'), 'departure', text);
	assert.equal(await gloss('一発', '発'), 'shot');
	assert.equal(await gloss('三発', '発'), 'shots');
});

test('transit and direction senses, only in their context', async () => {
	assert.equal(await gloss('このホームの電車は急行です', 'ホーム'), 'platform');
	assert.notEqual(await gloss('ホームに戻る', 'ホーム'), 'platform'); // no transit context: the row stays
	assert.equal(await gloss('大橋で降りて、電車に乗ります', '降りて'), 'get off');
	assert.equal(await gloss('駅の発車案内を見ます', '案内'), 'information');
	assert.equal(await gloss('駅の窓口できっぷを買います', '窓口'), 'ticket counter');
	assert.equal(await gloss('バスは各駅の前から出ます', '前'), 'front');
	assert.equal(await gloss('5分前に着きます', '前'), 'before');
	assert.equal(await gloss('高田に先に着くのは', '先'), 'first');
	assert.equal(await gloss('平日より電車が少ないです', 'より'), 'than');
	assert.equal(await gloss('9時より営業します', 'より'), 'from');
	assert.notEqual(await gloss('通常、より高品質です', 'より'), 'than'); // より before an adjective: more
	assert.equal(await gloss('新町〜海岸間で運休します', '間'), 'between');
	assert.equal(await gloss('新町と高田のあいだに、駅はいくつありますか？', 'あいだ'), 'between');
	assert.equal(await gloss('平日の昼間、普通は15分ごとに来ます。', '普通'), 'local (train)');
	assert.notEqual(await gloss('普通は友達が来ます', '普通'), 'local (train)'); // no time: usually, not a train
	assert.equal(await gloss('平日の7時台の電車', '台'), '(hour) range');
	assert.equal(await gloss('レンタカーの予約確認書', '予約確認書'), 'booking confirmation');
	assert.equal((await annotate('レンタカーの予約確認書', {latestSBWords: []})).find(t => t.text === '書')?.gloss, 'document');
	assert.equal(await gloss('花子さんが運転するとき、何が必要ですか。', 'とき'), 'when');
	assert.equal(await gloss('この駅は急行が通過します', '通過'), 'passes (without stopping)');
	assert.equal(await gloss('電車の線路', '線路'), 'track');
	assert.equal(await gloss('レ＝通過（この駅には止まりません）', 'レ'), 'passes (timetable mark)');
	assert.notEqual(await gloss('ド・レ・ミ', 'レ'), 'passes (timetable mark)');
});

test('着 uses its dictionary gloss alone and the sense and reading supplied by context', async () => {
	assert.equal(await gloss('着', '着'), 'wear / arrive');
	for (const timetable of ['08:13着', '10:05 着', '１０：００ 着', '9時50分着', '１０時３０分　着']) {
		const arrival = await token(timetable, '着');
		assert.equal(arrival.gloss, 'arrival', timetable);
		assert.deepEqual(arrival.phoneticToken, [['着', 'ちゃく']], timetable);
	}
	assert.equal(await gloss('服を着ます', '着'), 'wear');
	assert.equal(await gloss('駅に着きます', '着き'), 'arrive');
});

// Grammatical context (src/glosses/context-glosses.ts): fires only on explicit evidence; everything else keeps its gloss.
test('に by its verb: on (乗る), to (motion, telling); per between a period and a count', async () => {
	assert.equal(await gloss('電車に乗ります。', 'に'), 'on');
	assert.equal(await gloss('何に乗ってみたいですか。', 'に'), 'on');
	assert.equal(await gloss('家から歩いてどこに行けますか。', 'に'), 'to');
	assert.equal(await gloss('ここに来る途中に、何がありますか。', 'に'), 'to');
	assert.equal(await gloss('右に曲がってください', 'に'), 'to');
	assert.equal(await gloss('誰に聞きますか。', 'に'), 'to');
	assert.equal(await gloss('家族に連絡します', 'に'), 'to');
	const week = await annotate('週に一回'), month = await annotate('月に一回');
	assert.equal(week.find(t => t.text === 'に').gloss, 'per');
	assert.equal(month.find(t => t.text === 'に').gloss, 'per');
	assert.equal(month.find(t => t.text === '月').gloss, 'month');
});

test('に keeps its gloss without that evidence', async () => {
	const kept = (await annotate('家の近くに何がありますか。')).find(t => t.text === 'に').gloss;
	for (const text of [
		'一緒に行きましょう。',          // 一緒に: together, not "to"
		'ときに乗ります。',              // time に
		'旅行の前に、何を予約しますか。',  // time に
		'3時に駅に着きます',             // time に; 着く is not in the motion list
		'旅行に何を持っていきますか。',    // no verb right after に
		'どこに入れますか。',             // in
		'どこに泊まりたいですか。',        // at/in
	]) for (const t of (await annotate(text)).filter(t => t.text === 'に')) assert.equal(t.gloss, kept, text);
	assert.notEqual((await annotate('月')).find(t => t.text === '月').gloss, 'month'); // no context: the row stays
});

test('と with: a noun and a verb of doing together; otherwise kept', async () => {
	assert.equal(await gloss('誰と旅行したいですか。', 'と'), 'with');
	assert.equal(await gloss('駅で人と会うとき', 'と'), 'with');
	assert.equal(await gloss('友達と一緒に行きます', 'と'), 'with');
	const kept = await gloss('家族と', 'と');                                   // no verb: kept
	assert.equal(await gloss('パンと牛乳を買います', 'と'), kept);               // and
	assert.equal(await gloss('教室を出ると、トイレは右です', 'と'), 'when');      // the existing rule
	assert.equal(await gloss('何と言いますか', 'と'), '❞');                     // the existing rule
});

test('でも after a question word: -ever; otherwise kept', async () => {
	assert.equal(await gloss('どの席でもいいです。', 'でも'), '-ever');
	assert.equal(await gloss('何でもいいです', 'でも'), '-ever');
	assert.notEqual(await gloss('お茶でも飲みましょう', 'でも'), '-ever');
	assert.notEqual(await gloss('でも、雨です', 'でも'), '-ever');
});

test('聞く after に: ask; よく before knowing: well; 旅行中: during; この辺: area; 困ったとき: in trouble', async () => {
	assert.equal(await gloss('人に聞きます。', '聞き'), 'ask');
	assert.equal(await gloss('駅で困ったとき、誰に聞きますか。', '聞き'), 'ask');
	assert.equal(await gloss('音楽を聞きます', '聞き'), 'listen');
	assert.equal(await gloss('この辺はよく知りません。', 'よく'), 'well');
	assert.equal(await gloss('まだよくわかりません。', 'よく'), 'well');
	assert.equal(await gloss('よく電車に乗ります', 'よく'), 'often');
	assert.equal(await gloss('この辺はよく知りません。', '辺'), 'area');
	assert.equal(await gloss('旅行中、パスポートはどこですか', '中'), 'during');
	assert.equal(await gloss('電車の中で何をしますか。', '中'), 'inside');
	assert.equal(await gloss('駅で困ったとき、誰に聞きますか。', '困った'), 'in trouble');
});

test('ね closing a clause is right?; opening a sentence it is hey', async () => {
	const glosses = async text => (await annotate(text)).filter(t => /^ね[えぇ]?$/.test(t.text)).map(t => t.gloss);
	assert.deepEqual(await glosses('いいですね、今始めますね :)'), ['right?', 'right?']);
	assert.deepEqual(await glosses('きれいだね。'), ['right?']);
	assert.deepEqual(await glosses('いいねえ'), ['right?']);
	assert.deepEqual(await glosses('ね、聞いて'), ['hey']);
	assert.deepEqual(await glosses('ねえ、ちょっと'), ['hey']);
	assert.deepEqual(await glosses('ねぇ、どこ行くの'), ['hey']);
	assert.deepEqual(await glosses('疲れた。ね、帰ろう'), ['hey']);
});

// Context readings (src/readings/context-readings.ts)
const readingOf = async (text, word) => (await token(text, word))?.phoneticToken.map(p => p[1] ?? p[0]).join('');
test('開く and 空く follow their subjects across inflections without changing unrelated readings', async () => {
	for (const [text, word, expected] of [
		['次の駅では、どちらのドアが開きますか？', '開き', 'あき'],
		['左側のドアが開きます', '開き', 'あき'],
		['自動ドアがまもなく開く。', '開く', 'あく'],
		['窓は開かない。', '開か', 'あか'],
		['扉がゆっくりと開いた。', '開い', 'あい'],
		['本を開きます。', '開き', 'ひらき'],
		['ドアを開く。', '開く', 'ひらく'],
		['会議を開く。', '開く', 'ひらく'],
		['席が空くまで待ちます。', '空く', 'あく'],
		['座席はまだ空かない。', '空か', 'あか'],
		['空いているところに書いてください。', '空いて', 'あいて'],
		['電車が空いています。', '空いて', 'すいて'],
		['道路が空いた。', '空い', 'すい'],
		['お腹が空いた。', '空い', 'すい'],
	]) assert.equal(await readingOf(text, word), expected, text);

	const text = 'ドアが開きます。本を開きます。';
	const tokens = await annotate(text);
	assert.equal(tokens.map(t => t.text).join(''), text);
	assert.deepEqual(tokens.filter(t => t.text === '開き').map(t => t.phoneticToken),
		[[['開','あ'],['き','き']], [['開','ひら'],['き','き']]]);
	const hinted = await annotate('ドアが開く', { readings: [{start: 3, text: '開', reading: 'ひら'}] });
	assert.equal(hinted.find(t => t.text === '開く').phoneticToken[0][1], 'ひら');
});

test('間 on its own is あいだ; as a suffix or inside a word it keeps its reading', async () => {
	assert.equal(await readingOf('ホテルはレストランとカフェの間にあります。', 'の間'), 'のあいだ');
	assert.equal(await readingOf('間', '間'), 'あいだ');
	assert.equal(await readingOf('間に', '間に'), 'あいだに');
	assert.equal(await readingOf('新町〜海岸間で運休します', '間'), 'かん');
	assert.equal(await readingOf('間に合いません', '間に合い'), 'まにあい');
	assert.equal(await readingOf('昼間', '昼間'), 'ひるま');
});

test('retains the shared defaults while applying ticket, parking and speech context', async () => {
	for (const [text, word, expected] of [
		['うりば', 'うりば', 'sales area'],
		['途中', '途中', 'partway'],
		['きっぷうりば', 'うりば', 'ticket counter'],
		['きっぷ売り場', '売り場', 'ticket counter'],
		['チケットうりば', 'うりば', 'ticket counter'],
		['チケット売り場', 'チケット売り場', 'ticket counter'],
		['切符売り場で買う', '切符売り場', 'ticket counter'],
		['チケットの売り場', '売り場', 'ticket counter'],
		['食品売り場', '売り場', 'sales area'],
		['とめる', 'とめる', 'to stop'],
		['駐車場に車をとめます', 'とめ', 'park a vehicle'],
		['駐車場に車を止めた', '止め', 'park a vehicle'],
		['信号で車を止める', '止める', 'stop'],
		['道順を聞けます', '聞け', 'ask'],
		['名前を聞きます', '聞き', 'ask'],
		['音楽を聞く', '聞く', 'listen'],
		['物音を聞く', '聞く', 'hear'],
		['「ありがとう」と言う', '言う', 'say'],
		['犬は留まるように言われました', '言わ', 'tell'],
	]) assert.equal(await gloss(text, word), expected, text);
});
