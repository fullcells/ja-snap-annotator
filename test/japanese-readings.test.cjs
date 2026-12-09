const assert = require('node:assert/strict');
const test = require('node:test');
const {annotate, spellTokens, resolveJapaneseReadings} = require('../dist');
const reading = tokens => tokens.flatMap(t=>t.phoneticToken??[[t.text]]).map(p=>p[1]??p[0]).join('');
const words = {'太巻き':'ふとまき','握り寿司':'にぎりずし','巻き寿司':'まきずし','手巻き寿司':'てまきずし','いなり寿司':'いなりずし','ちらし寿司':'ちらしずし','押し寿司':'おしずし','かっぱ巻き':'かっぱまき'};
test('dictionary resolves complete sushi words without food-specific overrides', async()=>{
 for (const [text,expected] of Object.entries(words)) {
  const tokens=await annotate(text,{latestSBWords:[]});
  assert.equal(reading(tokens),expected,text);
  assert.equal(tokens.map(t=>t.text).join(''),text);
  for(const token of tokens) assert.equal(token.phoneticToken.map(p=>p[0]).join(''),token.text);
 }
});
test('cached whole-word annotations retain glosses and character alignment',()=>{
 const source=[{text:'太巻き',isWord:1,gloss:'thick sushi rolls',phoneticToken:[['太','ふとし'],['巻','ま'],['き','き']]}];
 const before=structuredClone(source);
 const result=resolveJapaneseReadings(source);
 assert.deepEqual(result[0].phoneticToken,[['太','ふと'],['巻','ま'],['き','き']]);
 assert.equal(result[0].gloss,source[0].gloss);
 assert.deepEqual(source,before);
});
test('ambiguous dictionary entries preserve the supplied reading',()=>{
 const source=[{text:'生物',isWord:1,phoneticToken:[['生物','なまもの']]}];
 assert.equal(reading(resolveJapaneseReadings(source)),'なまもの');
 const unknown=[{...source[0],phoneticToken:[['生物','unknown']]}];
 assert.deepEqual(resolveJapaneseReadings(unknown),unknown);
});
test('dictionary cannot split an indivisible reading across source token boundaries',()=>{
 const source=[{text:'大',isWord:1,phoneticToken:[['大','だい']]},{text:'人',isWord:1,phoneticToken:[['人','じん']]}];
 const result=resolveJapaneseReadings(source);
 assert.deepEqual(result.map(t=>t.text),['大','人']);
 assert.ok(result.every(t=>t.phoneticToken.map(p=>p[0]).join('')===t.text));
});
test('active handwritten color and counter readings remain authoritative',async()=>{
 assert.equal(reading(await annotate('緑色')),'みどりいろ');
 assert.equal(reading(await annotate('青色')),'あおいろ');
 assert.equal(reading(await annotate('1本')),'いっぽん');
 assert.equal(reading(await annotate('3匹')),'さんびき');
 const source=[{text:'太巻き',isWord:1,phoneticToken:[['太','manual'],['巻き','まき']]}];
 assert.deepEqual(resolveJapaneseReadings(source,new Set(['太'])),source);
});
test('punctuation and spaces prevent compound corrections crossing boundaries',()=>{
 const source=[{text:'太',isWord:1,phoneticToken:[['太','ふとし']]},{text:' ',isWord:0},{text:'巻き',isWord:1,phoneticToken:[['巻','ま'],['き','き']]}];
 assert.equal(reading(resolveJapaneseReadings(source)),'ふとし まき');
});

test('standalone spelling uses the same dictionary and built-in protections', async()=>{
 const source=[{text:'太巻き',isWord:1,gloss:'thick roll'}];
 const result=await spellTokens(source);
 assert.equal(reading(result),'ふとまき');
 assert.equal(result[0].gloss,'thick roll');
 const protectedParts=[{text:'緑色',isWord:1,phoneticToken:[['緑','みどり'],['色','いろ']]}];
 assert.deepEqual(resolveJapaneseReadings(protectedParts),protectedParts);
});
test('reviewed groups such as 日本 are read per character',async()=>{
 const parts=async text=>(await annotate(text,{latestSBWords:[]})).flatMap(t=>t.phoneticToken??[]);
 assert.deepEqual(await parts('日本語'),[['日','に'],['本','ほん'],['語','ご']]);
 // Japan on its own is the everyday にほん, not Kuromoji's formal にっぽん.
 assert.deepEqual(await parts('日本'),[['日','に'],['本','ほん']]);
 // Cached annotations move to the everyday reading too.
 assert.deepEqual(resolveJapaneseReadings([{text:'日本',isWord:1,phoneticToken:[['日本','にっぽん']]}])[0].phoneticToken,[['日','に'],['本','ほん']]);
 assert.deepEqual(resolveJapaneseReadings([{text:'日本画',isWord:1,phoneticToken:[['日本','にほん'],['画','が']]}])[0].phoneticToken,[['日','に'],['本','ほん'],['画','が']]);
 assert.deepEqual(await parts('日本人'),[['日','に'],['本','ほん'],['人','じん']]);
 // True jukujikun stay whole.
 assert.deepEqual(await parts('今日'),[['今日','きょう']]);
});

test('refines dictionary-attested readings within compounds, respecting irregulars and protection', async () => {
  for (const [text, expected] of [
    ['運賃表', [['運','うん'],['賃','ちん'],['表','ひょう']]],
    ['手荷物受取所', [['手','て'],['荷','に'],['物','もつ'],['受','うけ'],['取','とり'],['所','じょ']]],
    ['雷門', [['雷','かみなり'],['門','もん']]],
    ['時計', [['時計','とけい']]], ['大人', [['大人','おとな']]],
  ]) assert.deepEqual((await annotate(text))[0].phoneticToken, expected, text);

  // A cached group can be inside a word with no dictionary entry of its own.
  const cached = [{text:'架空公園', isWord:1, phoneticToken:[['架空','かくう'],['公園','こうえん']]}];
  assert.deepEqual(resolveJapaneseReadings(cached)[0].phoneticToken,
    [['架','か'],['空','くう'],['公','こう'],['園','えん']]);
  assert.deepEqual(resolveJapaneseReadings(cached, new Set(['公園'])), cached);
});

test('the offline snapshot keeps travel terms whole in sentences', async () => {
  for (const [word, gloss] of Object.entries({
    'サーキュラー・キー':'Circular Quay', '行き先':'destination', 'やって来る':'come along',
    '一日乗車券':'one-day transit pass', '片道乗車券':'one-way ticket', '免責補償':'damage waiver',
    '予約確認書':'booking confirmation', '出発ロビー':'departure lobby', '到着ゲート':'arrival gate',
    '発車時刻':'departure time', '免許証番号':'licence number',
  })) {
    const text = word === 'やって来る' ? 'バスがやって来る。' : '「' + word + '」です。';
    const tokens = await annotate(text);
    const term = tokens.find(t => t.text === word);
    assert.equal(term?.gloss, gloss, text);
    assert.equal(term.phoneticToken.map(p => p[0]).join(''), word);
  }
  assert.equal(reading(await annotate('一日乗車券')), 'いちにちじょうしゃけん');
  assert.ok(!(await annotate('十一日乗車券')).some(t => t.text === '一日乗車券'));
});
