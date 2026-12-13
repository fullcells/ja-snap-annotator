-- Shared Japanese defaults only. Preserve reviewed rows and any intervening edits.
WITH corrections(id, word, old_gloss, new_gloss) AS (VALUES
 (7030,'いら','don''t like','need'),
 (7176,'ことが','can','thing'),
 (7177,'ことも','can','thing too'),
 (7260,'ず','figure','without'),
 (7417,'なかった','There wasn''t','not (past)'),
 (7420,'なきゃ','I have to','have to'),
 (8736,'分から','From minutes','understand'),
 (10348,'知ら','don''t know','know'),
 (48983,'ぜ','Why','!'),
 (49337,'ぬ','Nu','not'),
 (49476,'もん','Mon','thing'),
 (50733,'あ','A','ah'),
 (52106,'詳しく','Learn More','in detail')
), fixed AS (
 UPDATE public.words2 w SET gloss = c.new_gloss
 FROM corrections c WHERE w.id = c.id AND w.word = c.word AND w.gloss = c.old_gloss
 AND w.word_lang = 'ja' AND w.gloss_lang = 'en' AND NOT w.is_human_verified
 AND NOT EXISTS (SELECT 1 FROM public.words2 x WHERE x.word_lang='ja' AND x.gloss_lang='en' AND x.word=c.word AND x.gloss=c.new_gloss)
 RETURNING w.id, w.word, w.gloss
), additions(word, gloss) AS (VALUES
 ('王都','royal capital'), ('毒ガエル','poison frog'), ('しのびあし','stealthy steps'),
 ('野ウサギ','wild rabbit'), ('ブロードソード','broadsword'), ('ぼうけんしゃ','adventurer'),
 ('そういえば','come to think of it'), ('じゃあな','see you'), ('すまない','sorry'), ('すまなかった','sorry'),
 ('手なずける','tame'), ('手なずけて','tame'), ('喰らう','eat'), ('っぽい','-ish'),
 ('に関して','regarding'), ('黙々と','silently'), ('以内','within'), ('らしき','seeming'),
 ('づらい','hard to'), ('ちまう','end up'), ('お許し','forgiveness'), ('くださる','give (hon.)'),
 ('いじめる','bully'), ('こじれる','get complicated'), ('こびりつく','stick to'),
 ('あふれる','overflow'), ('こなす','handle'), ('よこす','send over'), ('そらす','divert'),
 ('かまう','mind'), ('なくなる','disappear'), ('捜す','search for'), ('張る','stretch'),
 ('尽くす','exhaust'), ('撃つ','shoot'), ('摘む','pick'), ('やらかす','mess up'),
 ('魔竜','demonic dragon'), ('魔術士','mage'),
 ('出ろ','get out'), ('たきゃ','if you want'), ('すごそう','looks amazing'), ('歩','step'),
 ('よけて','dodge'), ('ったく','geez'), ('もったいねえ','wasteful'), ('してやる','do for'),
 ('退く','step back'), ('そらせる','divert'), ('ここだ','here')
), added AS (
 INSERT INTO public.words2 (word_lang,word,gloss,gloss_lang,is_core,is_human_verified)
 SELECT 'ja',a.word,a.gloss,'en',false,false FROM additions a
 WHERE NOT EXISTS (SELECT 1 FROM public.words2 w WHERE w.word_lang='ja' AND w.gloss_lang='en' AND w.word=a.word AND btrim(w.gloss)<>'')
 ON CONFLICT (word_lang,word,gloss,gloss_lang) DO NOTHING
 RETURNING id,word,gloss
)
SELECT 'corrected' AS change, * FROM fixed UNION ALL SELECT 'added', * FROM added ORDER BY id;
