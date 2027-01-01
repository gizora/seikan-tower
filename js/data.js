/* 星喚の塔 — ゲームデータ（英雄・敵・塔の階・特性・会話） */
(function (root) {
  'use strict';

  // 職業ごとの基本能力（★1・レベル1のとき）
  const CLASSES = {
    warrior:   { name: '戦士',   icon: '', hp: 260, atk: 22, def: 22, spd: 85,  row: 'front', crit: 0.05, body: 'armor' },
    swordsman: { name: '剣士',   icon: '', hp: 190, atk: 32, def: 12, spd: 100, row: 'front', crit: 0.08, body: 'tunic' },
    thief:     { name: '盗賊',   icon: '', hp: 165, atk: 27, def: 9,  spd: 130, row: 'front', crit: 0.2,  body: 'light' },
    archer:    { name: '弓手',   icon: '', hp: 150, atk: 30, def: 8,  spd: 105, row: 'back',  crit: 0.1,  body: 'light' },
    mage:      { name: '魔術師', icon: '', hp: 130, atk: 33, def: 6,  spd: 95,  row: 'back',  crit: 0.05, body: 'robe' },
    priest:    { name: '僧侶',   icon: '', hp: 155, atk: 24, def: 10, spd: 100, row: 'back',  crit: 0.05, body: 'robe', healer: true },
  };

  // 星（★）の段階: 能力の倍率・最大レベル・次の★に上げるのに必要な「星の欠片」
  // 第10版: だれでも★1から。★ごとのレベルの上限まで育てると、素材を払い「試練」を突破して昇級できる（★6 Lv99 まで）
  // cost: 次の★へ昇級する素材 / trial: 試練の階（その英雄ひとりで挑む）
  const STARS = {
    // 第54版: 昇級には昇級石（倉庫で星のかけら 10 個から作る）を使う
    1: { mult: 1.0,  maxLv: 10, cost: { ascend: 3, wood: 60 },                  trial: 3 },
    2: { mult: 1.12, maxLv: 25, cost: { ascend: 8, wood: 120, ore: 40 },        trial: 17 },
    3: { mult: 1.25, maxLv: 40, cost: { ascend: 20, ore: 150, mana: 20 },       trial: 33 },
    4: { mult: 1.4,  maxLv: 60, cost: { ascend: 45, silver: 60, mana: 60 },     trial: 52 },
    5: { mult: 1.6,  maxLv: 80, cost: { ascend: 90, mithril: 60, mana: 150 },   trial: 74 },
    6: { mult: 1.8,  maxLv: 99, cost: null },
  };
  const MAX_STAR = 6;

  // 性格: 英雄が自分で考えて動くときのくせと、最初の信頼度
  const PERSONALITIES = {
    loyal:     { name: '忠実',     trust: 55, desc: '作戦にきっちり従う。マスターを信じやすい。' },
    brave:     { name: '勇敢',     trust: 40, desc: '決して守りに入らない。「おまかせ」だと強い敵を狙う。' },
    careful:   { name: '慎重',     trust: 40, desc: 'HP が減ると早めに守りを固める。「おまかせ」だと弱った敵を狙う。' },
    whimsical: { name: '気まぐれ', trust: 30, desc: 'ときどき作戦を無視して、気になった敵を狙う。' },
    caring:    { name: '仲間思い', trust: 45, desc: '仲間がピンチなら、温存中でもスキルで助ける。仲間を失うと深く傷つく。' },
  };

  // 信頼度の段階
  // 信頼度 45 未満だと作戦に従わないことがある（低いほど多い）。talk は会話（TALK）のどの段を使うか
  const TRUST_TIERS = [
    { min: 0,  name: '警戒', talk: 0, desc: '作戦に従わないことが多い' },
    { min: 25, name: '迷い', talk: 0, desc: 'たまに作戦に従わない' },
    { min: 45, name: '普通', talk: 1, desc: '作戦に従う' },
    { min: 60, name: '信頼', talk: 2, desc: '作戦に従う。能力が少し上がる（+5%）' },
    { min: 90, name: '絆',   talk: 3, desc: '作戦に従う。能力が上がる（+10%）' },
  ];

  // 特性（レベル1〜3）
  const TRAITS = {
    might:   { name: '怪力',   vals: [0.08, 0.16, 0.24], desc: '攻撃 +{p}%' },
    guard:   { name: '鉄壁',   vals: [0.12, 0.24, 0.36], desc: '防御 +{p}%' },
    sturdy:  { name: '頑丈',   vals: [0.10, 0.20, 0.30], desc: 'HP +{p}%' },
    swift:   { name: '俊足',   vals: [0.06, 0.12, 0.18], desc: '速さ +{p}%' },
    keen:    { name: '会心',   vals: [0.08, 0.16, 0.24], desc: '会心の確率 +{p}%' },
    mend:    { name: '癒し手', vals: [0.15, 0.30, 0.45], desc: '回復量 +{p}%' },
    drain:   { name: '吸血',   vals: [0.08, 0.16, 0.24], desc: '与えたダメージの {p}% だけ HP を回復' },
    first:   { name: '先制',   vals: [300, 600, 900],    desc: '戦いの始まりに素早く動ける（+{v}）' },
    undying: { name: '不屈',   vals: [0.4, 0.7, 1.0],    desc: '1回の戦闘で1度だけ、倒れるはずの攻撃を HP 1 で耐える（{p}%）' },
    counter: { name: '反撃',   vals: [0.15, 0.30, 0.45], desc: '攻撃を受けたとき {p}% の確率で反撃する' },
    sense:   { name: '気配察知', vals: [0.5, 0.75, 1.0],  desc: 'とても強い敵の気配に気づき、マスターに撤退を勧めることがある（{p}%）' },   // 第52版
  };
  const MAX_TRAIT_LV = 3;

  /*
   * 英雄。look はドット絵の見た目（人の頭身で描く）:
   *   skin 肌 / hair 髪 / style 髪型(short long bob spiky messy swept ponytail twin bald) / eye 目
   *   top 服の形(tunic coat armor robe dress leather vest overalls) / c1 服の色 / c2 飾り・縁の色
   *   pants ズボン / boots 靴 / build 体格(slim normal broad) / h 背の低さ（0 が標準、大きいほど低い。-1 は高い）
   *   weapon 武器(sword greatsword axe staff orb wand bow daggers fork shield)
   *   gear 飾り(wizardHat hood mask helmet halo crown circlet headband strawHat elfEars mouseEars
   *        beard longBeard wings cape scarf satchel scar)
   *   hat 帽子・フードの色 / gem 宝石の色 / beard ひげの色 / cape マントの色 / scarf えりまきの色 / metal 金属の色
   * land は故郷（この世界の地方）、memories は★2〜★5 に昇級したときに思い出す記憶。
   */
  // ---------- 第9版: 召喚で出るのは、VRoid で作った手作りの英雄だけ（ROSTER） ----------
  // art: js/hero_art.js の絵（Blender で VRoid のキャラを書き出したもの）
  // voice: 吹き出しの台詞（口調）。場面ごとに、そのときどれか1つを言う
  const ROSTER = [
    { id: 'shiel', name: 'シエル', en: 'CIEL', title: '銀の影', cls: 'swordsman', rarity: 3, special: true, handmade: true, art: 'shiel',
      signature: 'kagenui', attrMod: { agi: 1, int: 1, vit: -1 },
      pers: 'careful', land: 'nox',
      profile: 'クールで無口。必要なことしか言わない。仲間をよく見ていて、危ないときは黙って前に出る。甘いものには少し弱い。',
      tone: '一人称は「私」。短く言い切る（「……行く」「問題ない」）。',
      skill: { name: '影縫い', type: 'single', mult: 2.7, cd: 4, sure: true, desc: '影から踏み込む、必ず当たる重い一撃' }, line: '……終わり。',
      look: { skin: '#f6e2d8', hair: '#d8d8de', style: 'bob', eye: '#5a5a6a', top: 'coat', c1: '#1e1e26', c2: '#8a8a96', pants: '#3a3a44', boots: '#2a2a32', weapon: 'sword', gear: [], build: 'slim', h: 0 },
      voice: {
        hello: ['……シエル。剣なら、使える。', '呼んだのは、あなた？ ……そう。'],
        idle: ['……静か。', '風が、変わった。', '……何か用？', '見てるだけ。気にしないで。'],
        morning: ['……おはよう。', '朝は、苦手。'],
        night: ['……もう寝る。', '見張りは、私がやる。……少しだけ。'],
        eat: ['……おいしい。', '甘いのは、ある？', '……おかわり。'],
        train: ['……もう一回。', '遅い。今の私は、遅い。'],
        work: ['これくらい、問題ない。', '……運ぶ。'],
        talk: ['……そう。', '悪くない。', 'あなたは、よくしゃべる。', '……覚えておく。'],
        rest: ['少し、休む。'],
        wave: ['……おかえり。', '無事なら、それでいい。'],
        quarrel: ['……下がって。', '言いたいことは、それだけ？'],
        start: ['……行く。ついてきて。', '前は私が見る。', '離れないで。'],
        clue: ['……これ。見て。', 'ここに、何かある。'],
        enemy: ['来る。', '……数が多い。気をつけて。'],
        hurt: ['……っ。まだ、平気。', '問題ない。……少しだけ、痛い。'],
        allyDown: ['……！ 待って……！', '……許さない。'],
        victory: ['……終わり。', '問題ない。帰ろう。'],
        defeat: ['……ごめん。', '次は、負けない。'],
        levelup: ['……少し、強くなった。'],
        weapon: ['……いい剣。大事にする。'],
        inspire: ['……見えた。', '今の、覚えた。'],
        promote: ['……少し、前に進めた。'],
      },
      memories: ['暗い場所のほうが、落ち着く。……理由は、わからない。',
        '影の都ノクスでは、灯りを守る者がいた。私は、その影を歩く役目だった。',
        'ある夜、灯りがひとつずつ消えていった。影の中から、何かが街を食べていた。',
        '最後の灯りを守れなかった。……だから今度は、この手を離さない。'] },
    // 第43版: アイリス（VRoid のキャラ・2 人目）
    { id: 'iris', name: 'アイリス', en: 'IRIS', title: '氷華の騎士', cls: 'warrior', rarity: 2, special: true, handmade: true, art: 'iris',
      signature: 'hyouka', attrMod: { vit: 1, str: 1, agi: -1 },
      pers: 'loyal', land: 'frosbel',
      profile: '礼儀正しく、まっすぐな騎士。マスターに忠誠を誓い、どんなときも仲間の前に立つ。故郷の雪と、あたたかいスープが好き。少し天然で、褒められると照れる。',
      tone: '一人称は「わたし」。丁寧語（「〜です」「〜ますね」）。主人公を「マスター」と呼ぶ。',
      skill: { name: '氷華の一閃', type: 'single', mult: 2.4, cd: 4, partyAtk: true, desc: '凍てつく盾で打ち払い、仲間を奮い立たせる一撃' }, line: '守り抜きました！',
      look: { skin: '#f4e0d6', hair: '#6a3a8a', style: 'long', eye: '#8a5ab8', top: 'armor', c1: '#1e1e26', c2: '#a8c8e8', pants: '#1e1e26', boots: '#1a1a22', weapon: 'shield', gear: [], build: 'slim', h: 0, metal: '#d4a640' },
      voice: {
        hello: ['フロスベルの騎士、アイリスです。この剣と盾、あなたに捧げます。', '呼んでくださったのは、マスターですね。……お仕えします。'],
        idle: ['見回りをしてきます。', '盾の手入れをしていました。', '……今日は、静かですね。', 'マスター、ご用があればいつでも。'],
        morning: ['おはようございます、マスター。', '朝の素振り、終わりました。'],
        night: ['見張りはわたしが。お休みください。', 'おやすみなさい。……良い夢を。'],
        eat: ['いただきます。……温かいです。', 'スープは、故郷を思い出します。', 'おかわり、してもいいですか？'],
        train: ['もう一度、お願いします！', '守りの型、まだ甘いですね。', '倒れても、立ち上がるのが騎士です。'],
        work: ['お任せください。', '力仕事なら得意です。'],
        talk: ['そうなんですね。', 'ふふ、楽しいお話です。', 'わたしでよければ、聞きますよ。', '騎士団のみんなも、よく笑っていました。'],
        rest: ['少しだけ、休ませてください。'],
        wave: ['おかえりなさい、マスター！', 'ご無事で、よかった。'],
        quarrel: ['……騎士として、見過ごせません。', '言葉を選んでください。'],
        start: ['前はわたしが守ります。', 'ご命令、確かに。参ります！', '皆さん、わたしの後ろへ。'],
        clue: ['マスター、これを。', '何か、手掛かりがあります。'],
        enemy: ['敵です！ 下がって！', '来ますよ、構えて！'],
        hurt: ['っ……まだ、立てます！', 'この程度で、盾は下ろしません。'],
        allyDown: ['そんな……！ 守れなかった……！', 'もう、誰も倒させません！'],
        victory: ['守り抜きました！', 'マスター、勝ちましたよ。'],
        defeat: ['……申し訳ありません。', '次こそは、必ず。'],
        levelup: ['少し、強くなれた気がします。', 'もっと、守れるように。'],
        weapon: ['良い盾です。大切にします。', 'この剣で、お守りします。'],
        inspire: ['今の動き……掴みました！', '騎士団の型、思い出しました！'],
        promote: ['新しい誓いを、立てます。', '一歩、団長に近づけました。'],
      },
      memories: ['寒いのは平気です。……なのに雪の匂いがすると、胸が痛むんです。',
        '氷の国フロスベルには、白い大聖堂を守る騎士団がありました。わたしは、いちばん若い騎士でした。',
        '吹雪の夜、大聖堂の鐘が鳴りやみました。氷の魔女が、王も騎士も、みんな凍らせていったんです。',
        '団長は凍りつく前に、わたしへ盾を投げて言いました。「主を見つけろ。今度こそ守り抜け」と。……だから、マスターのそばを離れません。'] },
    // 第70版: ヴァレン（VRoid のキャラ・3 人目）
    { id: 'valen', name: 'ヴァレン', en: 'VALEN', title: '灰の公子', cls: 'mage', rarity: 3, special: true, handmade: true, art: 'valen',
      signature: 'kaijin', attrMod: { int: 2, vit: -1 },
      pers: 'whimsical', land: 'necroa',
      profile: '没落した名家の跡取り。皮肉屋で気まぐれ、礼を言われるのが苦手。口では面倒がるが、仲間が危ないときは誰より先に炎を放つ。古い本と紅茶が好きで、火の匂いは嫌い。',
      tone: '一人称は「僕」。少し気取った皮肉っぽい話し方（「〜だろうね」「悪くない」）。主人公を「君」と呼ぶ。',
      skill: { name: '灰燼', type: 'aoe', mult: 1.5, cd: 4, desc: '黒い炎で、まわりの敵をまとめて灰にする' }, line: '……灰になれ。',
      look: { skin: '#f6e2d8', hair: '#c41e2a', style: 'messy', eye: '#8a2a2a', top: 'coat', c1: '#1a1a1e', c2: '#b8963a', pants: '#1a1a1e', boots: '#1a1a1e', weapon: 'orb', gear: ['cape'], cape: '#8a1a22', build: 'slim', h: 0 },
      voice: {
        hello: ['ヴァレンだ。呼んだのは君かい？ ……まあ、悪くない。', '灰の中から呼び戻すとはね。物好きな人だ。'],
        idle: ['……退屈だね。', '本の続きが気になるんだが。', '用があるなら、手短に頼むよ。', '静かなのは、嫌いじゃない。'],
        morning: ['……朝か。紅茶はあるかい？', 'おはよう。早起きは得意じゃない。'],
        night: ['夜は本を読むのにちょうどいい。', 'おやすみ。……灯りは消しておくよ。'],
        eat: ['味は……悪くない。', '紅茶があれば、もっといい。', '……もう一杯、もらえるかな。'],
        train: ['魔法は、才能だけじゃないからね。', 'もう一度。今のは遅い。'],
        work: ['力仕事は柄じゃないんだが。', '……仕方ない、運ぶよ。'],
        talk: ['へえ、面白いことを言う。', '君は、物好きだね。', '……その話、続けて。', '昔の家にも、そんな本があったよ。'],
        rest: ['少し、目を休める。'],
        wave: ['遅かったね。……無事なら、いい。', 'おかえり。紅茶でも淹れようか。'],
        quarrel: ['口が過ぎるね。', '……燃やされたいのかい？'],
        start: ['さて、行こうか。前は任せたよ。', '僕の炎の届くところにいてくれ。', '面倒だが、片づけよう。'],
        clue: ['これは……古い文字だね。', '君、これを見てごらん。'],
        enemy: ['来たね。下がって。', '数が多い。……まとめて焼こう。'],
        hurt: ['っ……服が汚れた。', 'この程度、何でもないさ。'],
        allyDown: ['……ふざけるな。', '僕の前で、仲間を……！'],
        victory: ['……灰になれ。いや、もうなったか。', '終わりだ。帰って紅茶にしよう。'],
        defeat: ['……僕の炎が、足りなかった。', '次は、こうはいかない。'],
        levelup: ['少しは、ましになったかな。'],
        weapon: ['いい品だ。……大事にするよ。', '手に馴染む。悪くない。'],
        inspire: ['なるほど、こう組むのか。', '書庫で読んだ術……思い出した。'],
        promote: ['家の名に、少しは近づけたかな。', '……礼は言っておくよ。'],
      },
      memories: ['火の匂いは嫌いだ。……なのに、炎の魔法だけは手に馴染む。',
        '骨の帝国ネクロアには、黒い書庫を守る古い家があった。僕は、その家の跡取りだった。',
        '帝国が骨の王に呑まれた夜、屋敷は燃えた。火を放ったのは僕だ。禁じられた本を、渡さないために。',
        '家族も書庫も、灰になった。灰の中で誓ったんだ。次に燃やすのは、守るためだけだ、と。'] },
    // 第70版: カリナ（VRoid のキャラ・4 人目）
    { id: 'karina', name: 'カリナ', en: 'KARINA', title: '赤羽の弓', cls: 'archer', rarity: 2, special: true, handmade: true, art: 'karina',
      signature: 'akabane', attrMod: { agi: 1, str: 1, int: -1 },
      pers: 'brave', land: 'elde',
      profile: '城下町育ちの元気な射手。負けず嫌いで、何でもすぐ張り合う。祭りの射的では負けなしだった。よく食べ、よく笑い、落ちこんでも次の日には立ち直る。',
      tone: '一人称は「あたし」。元気なくだけた話し方（「〜だよ！」「任せて！」）。主人公を「マスター」と呼ぶ。',
      skill: { name: '赤羽の連射', type: 'multi', mult: 0.8, hits: 4, cd: 3, desc: '赤い羽根の矢を、続けざまに射ちこむ' }, line: 'ど真ん中！',
      look: { skin: '#f8e4da', hair: '#c8303c', style: 'ponytail', eye: '#6a4a3a', top: 'vest', c1: '#6a4428', c2: '#a8c8ec', pants: '#1e1e24', boots: '#f0f0f0', weapon: 'bow', gear: [], build: 'slim', h: 1 },
      voice: {
        hello: ['カリナだよ！ 弓なら誰にも負けないから！', 'あたしを呼んだのはマスター？ よろしくね！'],
        idle: ['ねえねえ、何か面白いことない？', '的、どこかにないかなあ。', 'ふわぁ……ひまだー。', '弓の弦、張り直しとこ。'],
        morning: ['おはよう、マスター！ いい天気！', '朝ごはん、まだかな？'],
        night: ['おやすみー！ また明日ね！', '星がきれい……ちょっとだけ見てから寝る。'],
        eat: ['いっただきまーす！', 'おいしい！ おかわり！', 'これ、町の屋台の味に似てる！'],
        train: ['もう一本！ 次は当てる！', '的が止まってるのは、簡単すぎ！'],
        work: ['任せて！ 体力はあるよ！', 'よいしょっと！'],
        talk: ['えー、ほんとに？', 'あはは、それ最高！', 'じゃあ、勝負しよ！', 'あたしの町にもね、そういう人いたよ。'],
        rest: ['ちょっと休憩ー。'],
        wave: ['おかえり！ けがしてない？', 'マスター、おかえりー！'],
        quarrel: ['なによ、やる気？', 'それ、言いすぎじゃない？'],
        start: ['よーし、行くよ！', '後ろはあたしが守るから！', '一番乗りはもらった！'],
        clue: ['見て見て、これ！', 'ここ、何かあるよ！'],
        enemy: ['いた！ 射つよ！', '来るよ、みんな気をつけて！'],
        hurt: ['いったぁ……でも平気！', 'まだまだ、これから！'],
        allyDown: ['うそ……！ しっかりして！', '絶対、許さないんだから！'],
        victory: ['ど真ん中！ あたしの勝ち！', 'やったね、マスター！'],
        defeat: ['……くやしい。次は外さない。', 'ごめん、マスター……。'],
        levelup: ['やった、強くなった！'],
        weapon: ['わあ、いい弓！ ありがとう！', 'これなら、どこでも当てられる！'],
        inspire: ['今の、いける気がする！', '父さんの射ち方……こうだった！'],
        promote: ['もっと遠くまで、届くようになった！', 'えへへ、ちょっと自慢していい？'],
      },
      memories: ['赤い羽根を見ると、なぜか背筋がしゃんと伸びるんだ。',
        '緑の王国エルデの城下町で、毎年弓の大会に出てた。父さんの作る矢羽根は、いつも赤かった。',
        '祭りの日、森から魔物の群れが来た。門を閉めるまで、みんなで屋根の上から射ち続けた。',
        '最後の一本を、外したんだ。そのせいで門が破られた。……だから、もう二度と外さない。'] },
  ];
  const HANDMADE_ONLY = true;          // true: 召喚で出るのは ROSTER の英雄だけ（テストでは false にして自動の英雄も使う）
  // 新しい英雄がいないときに召喚で出るもの（武器と物資）
  const GACHA_MATERIAL = { weapon: 0, res: 0.6, shards: 0.4, rare: 0, res_amount: { ore: [30, 90], silver: [10, 30], mana: [8, 30], wood: [60, 160], stone: [50, 140] }, shards_amount: [20, 60] };   // 第54版: 武器は出ない（鍛冶で作る）

  const HEROES = [
    // ★3
    { id: 'seres',    name: 'セレス',   title: '光の剣士',   cls: 'swordsman', rarity: 3, special: true, pers: 'brave', land: 'astra',
      skill: { name: '聖光斬', type: 'single', mult: 2.8, cd: 3, desc: '敵1体に大ダメージ' }, line: '光よ、切り裂け！',
      look: { skin: '#f4d6bf', hair: '#f0d070', style: 'long', eye: '#3a6ad8', top: 'coat', c1: '#e8eaf4', c2: '#d4a640', pants: '#2e3a6e', boots: '#5a3a2a', weapon: 'sword', gear: ['cape'], cape: '#2f4fa8', build: 'slim', h: 0 },
      memories: ['夜空を見上げると、懐かしくて、少し怖い。',
        '星の海アストラでは、星ひとつひとつに国があった。私はその守り手の一人だった。',
        '星喰らいが現れて、星がひとつ、またひとつと消えた。空が暗くなるたびに、国が消えていった。',
        '最後の星で、私は剣を折られた。……それでも、光はまだここにある。今度は、折れない。'] },
    { id: 'verna',    name: 'ヴェルナ', title: '炎の魔女',   cls: 'mage',      rarity: 3, special: true, pers: 'whimsical', land: 'nox',
      skill: { name: '業火', type: 'aoe', mult: 1.4, cd: 3, desc: '敵全体にダメージ' }, line: 'まとめて燃えなさい！',
      look: { skin: '#f6dac6', hair: '#d8402a', style: 'long', eye: '#f0a030', top: 'robe', c1: '#3e1f56', c2: '#e8902a', pants: '#2a1838', boots: '#2a1838', weapon: 'staff', gem: '#ff6a3a', gear: ['wizardHat'], hat: '#2c1440', build: 'slim', h: 0 },
      memories: ['火を見ていると落ち着く。燃やしたいわけじゃない……たぶん。',
        '影の都ノクスの魔導院で、一番の問題児だった。先生たちはいつも頭を抱えていた。',
        '都の灯りがひとつずつ影に食われていった。わたしの炎だけが、最後まで消えなかった。',
        '影の騎士は、わたしに炎を教えてくれた師匠だった。……弟子として、けじめをつける。'] },
    { id: 'gard',     name: 'ガルド',   title: '鉄の守護者', cls: 'warrior',   rarity: 3, special: true, pers: 'caring', land: 'necroa',
      skill: { name: '不動の誓い', type: 'taunt', partyDef: true, cd: 4, desc: '敵の攻撃を引きつけ、味方全員の防御を上げる' }, line: '俺の後ろに下がれ！',
      look: { skin: '#d29a76', hair: '#5e3a22', style: 'short', eye: '#3a2a1a', top: 'armor', c1: '#8a2a2a', c2: '#d4a640', pants: '#3a3030', boots: '#8a92a6', weapon: 'shield', gear: ['beard'], beard: '#5e3a22', build: 'broad', h: -1 },
      memories: ['盾を構えると、心が静まる。誰かを背中にかばう形が、体にしみついている。',
        '帝国の近衛だった。皇帝ではなく、城下の子どもたちを守るのが好きだった。',
        '骨の竜が空を覆った夜、死んだ者たちが起き上がり、生きている者を襲いはじめた。',
        '倒れた部下たちが、骨になって俺に剣を向けた。……もう誰も、あんな姿にはさせない。'] },
    { id: 'riina',    name: 'リィナ',   title: '森の射手',   cls: 'archer',    rarity: 3, special: true, pers: 'careful', land: 'garm',
      skill: { name: '千本矢', type: 'multi', hits: 5, mult: 0.75, spread: true, cd: 3, desc: 'ランダムな敵に5回攻撃' }, line: '逃がさないよ！',
      look: { skin: '#f4dcc6', hair: '#e6e0a8', style: 'ponytail', eye: '#3a9a5a', top: 'leather', c1: '#3e7a44', c2: '#8a5a32', pants: '#2e4a30', boots: '#5a3a24', weapon: 'bow', gear: ['elfEars', 'headband'], build: 'slim', h: 0 },
      memories: ['風の向きで、獲物の居場所がわかる。森の中にいるみたいに。',
        '獣の大陸ガルムの大森林で、エルフの見張りをしていた。木の上が家だった。',
        '巨人たちが森を焼いた。魔獣たちは狂ったように暴れ、森の歌が聞こえなくなった。',
        '最後に聞いたのは、焼け落ちる世界樹のきしむ音。あの音を、二度と誰にも聞かせない。'] },
    { id: 'mireille', name: 'ミレイユ', title: '白の聖女',   cls: 'priest',    rarity: 3, special: true, pers: 'caring', land: 'frosbel',
      skill: { name: '大いなる癒し', type: 'heal_all', mult: 1.7, cd: 3, desc: '味方全体を大きく回復' }, line: 'みんな、まだ戦えます！',
      look: { skin: '#fae4d4', hair: '#e2e6f2', style: 'long', eye: '#8a7ad8', top: 'dress', c1: '#f4f2ec', c2: '#d8b04a', pants: '#e8e2d4', boots: '#c8b890', weapon: 'staff', gem: '#ffe27a', gear: ['halo'], build: 'slim', h: 1 },
      memories: ['祈りの言葉を、ひとつ残らず覚えている。でも、誰に祈っていたのかは思い出せない。',
        '凍える人々のために、大聖堂の扉をいつも開けていた。',
        '氷の魔女は、わたしの妹だった。人々を救えない自分を責めて、冬に心を明け渡してしまった。',
        'あの子を止められるのは、わたしの祈りだけ。……今度こそ、手を離さない。'] },
    // ★2
    { id: 'baruk',    name: 'バルク',   title: '傭兵',       cls: 'warrior',   rarity: 2, special: true, pers: 'brave', land: 'necroa',
      skill: { name: '挑発', type: 'taunt', cd: 4, desc: '敵の攻撃を引きつけて守りを固める' }, line: 'こっちだ、かかってこい！',
      look: { skin: '#d8a07c', hair: '#c03a24', style: 'spiky', eye: '#5a3a1a', top: 'vest', c1: '#5e3e26', c2: '#2e2018', pants: '#3e3226', boots: '#2e2018', weapon: 'axe', gear: ['scar'], build: 'broad', h: -1 },
      memories: ['金のために戦っていた。……それだけだったはずだ。',
        '傭兵団の連中は、うるさくて、汚くて、最高の仲間だった。',
        '帝国が崩れたとき、雇い主は真っ先に逃げた。俺たちは金にならない撤退戦を引き受けた。',
        '団長は言った。「報酬は、誰かが明日を迎えることだ」。俺はまだ、その報酬を受け取りに行く途中だ。'] },
    { id: 'kai',      name: 'カイ',     title: '双剣使い',   cls: 'thief',     rarity: 2, special: true, pers: 'whimsical', land: 'necroa',
      skill: { name: '連撃', type: 'multi', hits: 3, mult: 0.85, cd: 3, desc: '敵1体に3回攻撃' }, line: '遅い遅い！',
      look: { skin: '#e8c4a6', hair: '#1e1e28', style: 'swept', eye: '#e03a3a', top: 'coat', c1: '#34364a', c2: '#a83a44', pants: '#24242e', boots: '#1a1a22', weapon: 'daggers', gear: ['hood', 'mask'], hat: '#44465c', mask: '#7a2a34', build: 'slim', h: 0 },
      memories: ['暗い路地の歩き方を知っている。音を立てない足の運びも。',
        '帝国の裏の部隊で、誰かの命令で誰かを消していた。名前の代わりに、番号で呼ばれていた。',
        '最後の命令は「竜を呼んだ司祭を殺せ」。間に合わなかった。',
        '司祭は笑っていた。「帝国は永遠になる。死者として」。……あの笑い声を、止めに行く。'] },
    { id: 'nono',     name: 'ノノ',     title: '見習い魔導士', cls: 'mage',    rarity: 2, special: true, pers: 'careful', land: 'frosbel',
      skill: { name: '雷撃', type: 'aoe', mult: 1.1, cd: 3, desc: '敵全体にダメージ' }, line: 'え、えいっ！',
      look: { skin: '#fae0cc', hair: '#5a86d8', style: 'bob', eye: '#2a4aa8', top: 'robe', c1: '#34529c', c2: '#ecd060', pants: '#26386a', boots: '#26386a', weapon: 'staff', gem: '#9ad8ff', gear: ['wizardHat'], hat: '#2a4488', build: 'slim', h: 4 },
      memories: ['寒いのは苦手。なのに、雪の結晶の形を見ると胸がぎゅっとなる。',
        '魔法学院の一番の下っ端だった。先生の杖を磨くのが、わたしの仕事。',
        '雪がやまなくなって百日目、先生は「春を呼ぶ魔法」を完成させるために塔へ登った。',
        '先生の魔法は、氷の魔女に奪われた。……あの魔法の続きを書けるのは、わたしだけ。'] },
    { id: 'jin',      name: 'ジン',     title: '狩人',       cls: 'archer',    rarity: 2, special: true, pers: 'loyal', land: 'garm',
      skill: { name: '狙い撃ち', type: 'single', mult: 2.3, sure: true, cd: 3, desc: '敵1体に必ず会心の一撃' }, line: 'そこだ。',
      look: { skin: '#e2c2a4', hair: '#c4c8d4', style: 'swept', eye: '#6a8a5a', top: 'leather', c1: '#2e4430', c2: '#6a4a2e', pants: '#34342a', boots: '#3e2a1c', weapon: 'bow', gear: ['elfEars', 'cape'], cape: '#243a28', build: 'normal', h: -1 },
      memories: ['獲物は必要なぶんだけ狩る。それが掟だった気がする。',
        '群れからはぐれた狼の子を育てていた。名前はハイロ。',
        '大陸じゅうの獣が狂ったとき、ハイロも牙をむいた。俺は弓を下ろせなかった。',
        '獣を狂わせたのは、闘技場で育てられた双頭の怪物だった。……ハイロの仇は、あいつだ。'] },
    { id: 'ema',      name: 'エマ',     title: '森の妖精',   cls: 'priest',    rarity: 2, special: true, pers: 'loyal', land: 'garm',
      skill: { name: '癒しの風', type: 'heal_all', mult: 1.2, cd: 3, desc: '味方全体を回復' }, line: '風よ、みんなを癒して！',
      look: { skin: '#fce6d6', hair: '#f088b8', style: 'twin', eye: '#3aa87a', top: 'dress', c1: '#78c888', c2: '#f6f0a0', pants: '#5aa86a', boots: '#5aa86a', weapon: 'wand', gem: '#b8fff0', gear: ['wings'], build: 'slim', h: 4 },
      memories: ['花が咲く音が聞こえる。人には聞こえないなんて、知らなかった。',
        '世界樹の葉っぱの上で生まれた。仲間の妖精は、百人くらいいた。',
        '森が燃えた日、羽の小さい子たちから順に、煙にのまれていった。',
        '最後のひとりになったわたしを、誰かの手が門の中へ押し込んだ。……あれは、誰の手だったの？'] },
    { id: 'roran',    name: 'ロラン',   title: '王子騎士',   cls: 'swordsman', rarity: 2, special: true, pers: 'caring', land: 'frosbel',
      skill: { name: '鼓舞の剣', type: 'single', mult: 1.8, partyAtk: true, cd: 4, desc: '敵1体を攻撃し、味方全員の攻撃を上げる' }, line: '皆、続け！',
      look: { skin: '#f4d4ba', hair: '#e6be50', style: 'short', eye: '#3a5ab0', top: 'coat', c1: '#2a52a8', c2: '#e6be50', pants: '#ece6d8', boots: '#4a2e20', weapon: 'sword', gear: ['circlet', 'cape'], cape: '#a82a34', build: 'normal', h: -1 },
      memories: ['人の前に立つと、自然と背筋が伸びる。誰に教わったのだろう。',
        '氷の国フロスベルの第二王子だった。兄上のほうが、ずっと王にふさわしかった。',
        '兄上は民を逃がすために、凍った城に一人で残った。私は逃げる側だった。',
        '王冠は兄上のものだ。私はただ、兄上が守ろうとした人々の前に立ち続ける。'] },
    // ★1
    { id: 'tom',      name: 'トム',     title: '村の若者',   cls: 'swordsman', rarity: 1, special: true, pers: 'brave', land: 'elde',
      skill: { name: '力いっぱい斬り', type: 'single', mult: 2.0, cd: 3, desc: '敵1体に大きめのダメージ' }, line: 'うおおお！',
      look: { skin: '#eec09a', hair: '#7e5230', style: 'messy', eye: '#5a3a1a', top: 'tunic', c1: '#c4a274', c2: '#6a4a2c', pants: '#54463a', boots: '#46301e', weapon: 'sword', gear: [], build: 'normal', h: 0 },
      memories: ['麦畑の匂いを覚えている。毎朝、誰かと剣のまねごとをしていた。',
        '幼なじみがいた。「騎士になったら、この村を守ってね」と笑っていた。',
        '空が緑色ににごった日、ゴブリンの群れが丘を越えてきた。俺は棒きれ一本で立っていた。',
        '守れなかった。だから今度こそ、あの丘の向こうまで剣を届かせる。'] },
    { id: 'dolf',     name: 'ドルフ',   title: '農夫',       cls: 'warrior',   rarity: 1, special: true, pers: 'loyal', land: 'elde',
      skill: { name: '踏ん張り', type: 'taunt', cd: 4, desc: '敵の攻撃を引きつけて守りを固める' }, line: 'ここは通さねえ！',
      look: { skin: '#d49c74', hair: '#76563a', style: 'short', eye: '#3a2a1a', top: 'overalls', c1: '#46669c', c2: '#e0d2b0', pants: '#46669c', boots: '#523622', weapon: 'fork', gear: ['strawHat', 'beard'], beard: '#76563a', build: 'broad', h: 0 },
      memories: ['土を耕す手の感触だけは、忘れていない。',
        '女房と娘がいた。収穫祭の夜、三人で焼いた芋がうまかった。',
        '王国の騎士たちは先に逃げた。残ったのは、鍬を持った俺たち農夫だけだった。',
        '最後まで畑の前に立っていた。……あの子たちが逃げる時間は、稼げたんだろうか。'] },
    { id: 'yuna',     name: 'ユナ',     title: '薬師',       cls: 'priest',    rarity: 1, special: true, pers: 'careful', land: 'elde',
      skill: { name: '薬草の雨', type: 'heal_all', mult: 1.0, cd: 4, desc: '味方全体を少し回復' }, line: 'お薬の時間です！',
      look: { skin: '#f4d0b4', hair: '#663822', style: 'ponytail', eye: '#5a3a22', top: 'dress', c1: '#5e8e50', c2: '#f0e8d4', pants: '#46663a', boots: '#46301e', weapon: 'staff', gem: '#9be07a', gear: ['satchel'], build: 'slim', h: 2 },
      memories: ['薬草の名前は、なぜか全部すらすら出てくる。',
        '師匠のおばあさんに「薬は人を待ってくれない」と、よく叱られていた。',
        '病に倒れた人であふれた教会で、薬が尽きるまで走り回った。',
        '最後の一瓶を、知らない兵士に渡した。あの人は、生き延びられたのかな。'] },
    { id: 'pico',     name: 'ピコ',     title: '弓の練習生', cls: 'archer',    rarity: 1, special: true, pers: 'whimsical', land: 'elde',
      skill: { name: '二連射', type: 'multi', hits: 2, mult: 1.0, cd: 3, desc: '敵1体に2回攻撃' }, line: '当たれー！',
      look: { skin: '#f6d6be', hair: '#ee8838', style: 'twin', eye: '#6a4a22', top: 'tunic', c1: '#d4ac6c', c2: '#8a5a30', pants: '#76582e', boots: '#583a22', weapon: 'bow', gear: [], build: 'slim', h: 3 },
      memories: ['的の真ん中に当てると、誰かが頭をなでてくれた気がする。',
        '兄さんは王国一の弓使いだった。わたしはいつも、追いかけてばかり。',
        '兄さんは城壁の上から矢を射ち続けて、そのまま帰ってこなかった。',
        '兄さんの弓、ずっと重くて引けなかった。今なら、引けるよ。'] },
    { id: 'nez',      name: 'ネズ',     title: 'すばしっこい盗賊', cls: 'thief', rarity: 1, special: true, pers: 'careful', land: 'garm',
      skill: { name: '急所突き', type: 'single', mult: 1.8, sure: true, cd: 3, desc: '敵1体に必ず会心の一撃' }, line: 'チュッ、もらった！',
      look: { skin: '#f0d2be', hair: '#9898a6', style: 'messy', eye: '#2a2a2a', top: 'leather', c1: '#76563a', c2: '#c49c5e', pants: '#563e2e', boots: '#3a2a1e', weapon: 'daggers', gear: ['mouseEars', 'scarf'], scarf: '#b03a3a', build: 'slim', h: 3 },
      memories: ['鍵穴を見ると、指がむずむずする。',
        'ネズミの耳の一族は、大陸の地下に町を作って暮らしていた。',
        '地上が魔獣だらけになって、地下の町へ逃げてくる人たちを、こっそり助けていた。',
        '町の入口を最後に閉めたのは、おいらだ。外に残った仲間の声が、まだ耳に残ってる。'] },
    { id: 'maro',     name: 'マロ',     title: '占い師',     cls: 'mage',      rarity: 1, special: true, pers: 'loyal', land: 'nox',
      skill: { name: '星くず', type: 'aoe', mult: 0.9, cd: 3, desc: '敵全体に少しダメージ' }, line: '星よ、降り注げ…',
      look: { skin: '#e4bc9c', hair: '#e6e6ee', style: 'bald', eye: '#4a3a6a', top: 'robe', c1: '#62468a', c2: '#dcbc5c', pants: '#46366a', boots: '#382848', weapon: 'orb', gem: '#c8a8ff', gear: ['wizardHat', 'longBeard'], hat: '#46286a', beard: '#ececf4', build: 'normal', h: 1 },
      memories: ['星の並びを見ると、明日のことが少しだけわかる。',
        '影の都ノクスの王宮で、星読みをしていた。王は占いを信じない人だった。',
        '「都は影に沈む」と告げた日、わしは牢に入れられた。……当たってほしくなかった。',
        '牢の窓から、最後の星が消えるのを見ていた。だが、星はまた昇る。それも、わしの占いじゃ。'] },
  ];

  const STARTER_HEROES = ['tom', 'dolf', 'yuna'];

  // 敵（レベル1のときの能力）。sprite はドット絵の種類、tint は色違い
  // 第24版: ユーザーの指定でスライム（4種）とコウモリはゲームから外した。第32版で大ネズミも外した
  const ENEMIES = {
    // 第40版: 動きの印 howl 遠吠え / coward 弱ると逃げる / rush 突進 / ambush 草むらで待ち伏せ
    // 第48版: art = 自分の絵の名前（Gemini の絵がそろうと、色違いの sprite の代わりにそれを使う）
    goblin:     { way: 'hop', name: 'ゴブリン',   sprite: 'goblin',   hp: 150, atk: 21, def: 8,  spd: 95, coward: true, ambush: true },
    wolf:       { way: 'pack', name: 'オオカミ',   sprite: 'wolf',     hp: 170, atk: 25, def: 8,  spd: 125, howl: true, ambush: true },
    shaman:     { way: 'kite', name: '呪術師',     sprite: 'shaman',   hp: 140, atk: 26, def: 6,  spd: 100,
                  skill: { name: '呪いの炎', type: 'aoe', mult: 0.7, cd: 3 } },
    skeleton:   { way: 'ward', name: 'スケルトン', sprite: 'skeleton', hp: 210, atk: 28, def: 16, spd: 90 },
    orc:        { way: 'slam', name: 'オーク',     sprite: 'orc',      hp: 330, atk: 33, def: 15, spd: 80, rush: true,
                  skill: { name: '叩きつけ', type: 'single', mult: 1.8, cd: 3 } },
    ghost:      { way: 'blink', name: 'ゴースト',   sprite: 'ghost',    hp: 120, atk: 26, def: 4,  spd: 135, ambush: true },
    iceWolf:    { way: 'pack', name: '雪狼',       sprite: 'wolf',  tint: 'ice', hp: 200, atk: 30, def: 10, spd: 130, howl: true },
    golem:      { way: 'slam', name: 'ゴーレム',   sprite: 'golem',    hp: 420, atk: 30, def: 30, spd: 60, rush: true },
    gargoyle:   { way: 'swoop', name: 'ガーゴイル', sprite: 'bat', art: 'gargoyle',   tint: 'stone', hp: 190, atk: 30, def: 20, spd: 110 },
    deathKnight:{ way: 'ward', name: '死霊騎士',   sprite: 'skeleton', art: 'deathKnight', tint: 'dark', hp: 300, atk: 38, def: 22, spd: 95, rush: true,
                  skill: { name: '死霊の剣', type: 'single', mult: 1.8, cd: 3 } },
    imp:        { way: 'kite', name: 'インプ',     sprite: 'shaman', art: 'imp', tint: 'fire', hp: 150, atk: 32, def: 8, spd: 120, coward: true,
                  skill: { name: '火の粉', type: 'aoe', mult: 0.6, cd: 3 } },
    // 塔の上の区域の敵
    lavaGolem:  { way: 'slam', name: '溶岩ゴーレム', sprite: 'golem', tint: 'lava', hp: 460, atk: 36, def: 30, spd: 60 },
    drowned:    { way: 'ward', name: '溺れた兵士', sprite: 'skeleton', art: 'drowned', tint: 'sea', hp: 280, atk: 36, def: 20, spd: 95, bleed: 0.25 },
    harpy:      { way: 'swoop', name: 'ハーピー',   sprite: 'bat', art: 'harpy', tint: 'sky', hp: 200, atk: 36, def: 12, spd: 145, bleed: 0.2 },
    sentinel:   { way: 'ward', name: '天空の番兵', sprite: 'golem', art: 'sentinel', tint: 'sky', hp: 420, atk: 38, def: 34, spd: 75,
                  skill: { name: '光線', type: 'single', mult: 1.8, cd: 3 } },
    starling:   { way: 'swoop', name: '星の眷属',   sprite: 'eye', art: 'starling', tint: 'small', hp: 240, atk: 40, def: 18, spd: 115, fear: 0.15 },
    // 第16版: 81階から上に出る、世界を滅ぼした生命体（欠片は小さく素早い・結晶は大きく硬い）
    chaosShard:   { way: 'kite', name: '混沌の欠片', sprite: 'shard', tint: 'chaos', abyss: true, hp: 260, atk: 44, def: 16, spd: 125, ranged: true,
                    skill: { name: '混沌の波', type: 'aoe', mult: 0.7, cd: 3 } },
    despairShard: { way: 'blink', name: '絶望の欠片', sprite: 'shard', tint: 'despair', abyss: true, hp: 280, atk: 40, def: 18, spd: 115, fear: 0.25 },
    grudgeShard:  { way: 'swoop', name: '怨念の欠片', sprite: 'shard', tint: 'grudge', abyss: true, hp: 270, atk: 46, def: 14, spd: 120, bleed: 0.35 },
    chaosCrystal:   { name: '混沌の結晶', sprite: 'crystal', tint: 'chaos', abyss: true, hp: 520, atk: 48, def: 30, spd: 85, barrier: 0.25,
                      skill: { name: '混沌の奔流', type: 'aoe', mult: 0.9, cd: 3 } },
    despairCrystal: { name: '絶望の結晶', sprite: 'crystal', tint: 'despair', abyss: true, hp: 560, atk: 44, def: 34, spd: 80, fear: 0.35, freeze: 350,
                      skill: { name: '絶望の帳', type: 'aoe', mult: 0.6, cd: 4 } },
    grudgeCrystal:  { name: '怨念の結晶', sprite: 'crystal', tint: 'grudge', abyss: true, hp: 500, atk: 52, def: 28, spd: 90, enrage: 0.04, double: true },
    // ボス
    goblinKing: { way: 'slam', name: 'ゴブリンキング', sprite: 'goblin', art: 'goblinKing', tint: 'king', boss: true, hp: 700, atk: 36, def: 16, spd: 90,
                  skill: { name: '王の号令', type: 'aoe', mult: 0.8, cd: 3 }, summon: 'goblin', summonMax: 3,
                  trait: '手下のゴブリンを呼び続ける。王を倒さないと終わらない。' },
    boneDragon: { name: '骨の竜',     sprite: 'dragon', art: 'boneDragon', boss: true, hp: 800, atk: 56, def: 20, spd: 95,
                  skill: { name: '死の息', type: 'aoe', mult: 1.0, cd: 3 }, enrage: 0.06,
                  trait: '行動するたびに怒りが増し、攻撃力が上がっていく。' },
    iceWitch:   { way: 'kite', name: '氷の魔女',   sprite: 'human', art: 'iceWitch', boss: true, hp: 900, atk: 50, def: 18, spd: 100,
                  skill: { name: '氷嵐', type: 'aoe', mult: 0.8, cd: 3 }, freeze: 450,
                  look: { skin: '#e4ecfc', hair: '#eef6ff', style: 'long', eye: '#40d0ff', top: 'dress', c1: '#4a7ac8', c2: '#cceeff', pants: '#2e4e8e', boots: '#2e4e8e', weapon: 'staff', gem: '#a0f0ff', gear: ['crown'], build: 'slim', h: -1 },
                  trait: '氷嵐で凍えさせ、英雄の行動を遅らせる。素早い英雄や「先制」が役に立つ。' },
    ogre:       { way: 'slam', name: '双頭のオーガ', sprite: 'orc', art: 'ogre', tint: 'ogre', boss: true, hp: 1400, atk: 58, def: 22, spd: 85,
                  skill: { name: '大地割り', type: 'aoe', mult: 0.9, cd: 4 }, double: true,
                  trait: '2つの頭で、1回の行動で2人を同時に殴る。前衛の守りが大切。' },
    shadowKnight:{ way: 'blink', name: '影の騎士',  sprite: 'human', art: 'shadowKnight', boss: true, hp: 1000, atk: 62, def: 26, spd: 105,
                  skill: { name: '影斬り', type: 'single', mult: 2.0, cd: 3 }, barrier: 0.35,
                  look: { skin: '#584868', hair: '#18121f', style: 'short', eye: '#c050ff', top: 'armor', c1: '#2a2238', c2: '#9a4ad8', pants: '#18121f', boots: '#3a3448', weapon: 'greatsword', gear: ['helmet', 'cape'], cape: '#40185e', metal: '#5a5468', build: 'broad', h: -1 },
                  trait: '影の盾で守られている。盾は時間がたつと張り直される。一気に削り切ろう。' },
    starEater:  { name: '星喰らい',   sprite: 'eye', art: 'starEater', boss: true, hp: 1200, atk: 54, def: 26, spd: 100,
                  skill: { name: '星喰い', type: 'aoe', mult: 1.0, cd: 3 }, summon: 'imp', summonMax: 3, enrage: 0.03,
                  trait: 'インプを呼び、時間がたつほど強くなる。塔の最後の敵。', fear: 0.25 },
    fireGiant:  { way: 'slam', name: '炎の巨人',   sprite: 'golem', art: 'fireGiant', tint: 'lavaBoss', boss: true, hp: 1500, atk: 60, def: 30, spd: 80,
                  skill: { name: '大噴火', type: 'aoe', mult: 1.0, cd: 3 }, enrage: 0.03, bleed: 0.4,
                  trait: '大噴火で全体を焼き、出血させる。時間がたつほど強くなる。' },
    seaSerpent: { name: '深淵の海竜', sprite: 'dragon', art: 'seaSerpent', tint: 'sea', boss: true, hp: 1400, atk: 58, def: 26, spd: 100,
                  skill: { name: '大渦', type: 'aoe', mult: 0.9, cd: 3 }, summon: 'drowned', summonMax: 3, freeze: 350,
                  trait: '大渦で英雄の動きを鈍らせ、手下を呼ぶ。' },
    steelAngel: { way: 'swoop', name: '鋼の天使',   sprite: 'human', art: 'steelAngel', boss: true, hp: 1300, atk: 64, def: 34, spd: 110,
                  skill: { name: '裁きの光', type: 'aoe', mult: 0.9, cd: 3 }, barrier: 0.3,
                  look: { skin: '#e8e8f0', hair: '#f4f0ff', style: 'long', eye: '#ffe060', top: 'armor', c1: '#e8e2c8', c2: '#f0c850', pants: '#c8ccd8', boots: '#c8ccd8', weapon: 'greatsword', gear: ['halo', 'wings'], metal: '#e4e8f0', build: 'normal', h: -1 },
                  trait: '光の盾に守られ、盾は張り直される。' },
    fallenHero: { way: 'duel', name: '堕ちた勇者', sprite: 'human', art: 'fallenHero', boss: true, hp: 1400, atk: 70, def: 30, spd: 115,
                  skill: { name: '絶望の剣', type: 'single', mult: 2.2, cd: 3 }, double: true, fear: 0.35,
                  look: { skin: '#c8b8b0', hair: '#e8e8e8', style: 'swept', eye: '#ff3a3a', top: 'coat', c1: '#2a1a1e', c2: '#a02a2a', pants: '#1a1214', boots: '#1a1214', weapon: 'greatsword', gear: ['cape', 'scar'], cape: '#4a0a14', metal: '#8a8a96', build: 'normal', h: -1 },
                  trait: 'かつての勇者。2人を同時に斬り、英雄たちに恐怖を与える。' },
  };

  // ---------- 塔: 100階。10階ごとに区域があり、区域の最後の階にボスがいる ----------
  // land は、その区域がかつてどの地方だったか（英雄の故郷）
  const ZONES = [
    { name: '緑の王国エルデ',   land: 'elde',    boss: 'goblinKing', pool: ['goblin', 'wolf', 'shaman'],
      places: ['草原の入口', '麦畑の跡', '湿った回廊', '獣の通り道', 'ゴブリンの巣', '崩れた砦', '風の丘', '荒れた村', '古井戸'], bossRoom: 'ゴブリン王の間' },
    { name: '骨の帝国ネクロア', land: 'necroa',  boss: 'boneDragon', pool: ['skeleton', 'wolf', 'orc', 'shaman', 'ghost'],
      places: ['骨の回廊', '静寂の墓所', 'オークの砦', '闇の階段', '帝都の廃墟', '死者の行進路', '錆びた城門', '鐘のない鐘楼', '近衛の詰所'], bossRoom: '骨の竜の玉座' },
    { name: '氷の国フロスベル', land: 'frosbel', boss: 'iceWitch',   pool: ['iceWolf', 'golem', 'gargoyle', 'shaman'],
      places: ['凍える通路', '霧氷の森', '石像の間', '吹雪の階段', '凍った城下町', '氷柱の洞窟', '白い大聖堂', '雪に埋もれた学院', '氷の橋'], bossRoom: '氷の魔女の間' },
    { name: '獣の大陸ガルム',   land: 'garm',    boss: 'ogre',       pool: ['wolf', 'iceWolf', 'orc', 'golem', 'imp'],
      places: ['焼けた森', '魔獣の檻', '巨人の足あと', '地下の町', '世界樹の根', '狩人の小屋', '牙の谷', '吠える岩場', '闘技場の控え室'], bossRoom: 'オーガの闘技場' },
    { name: '影の都ノクス',     land: 'nox',     boss: 'shadowKnight', pool: ['ghost', 'deathKnight', 'gargoyle', 'shaman', 'skeleton'],
      places: ['亡霊の書庫', '死霊の砦', '消えた灯りの通り', '魔導院の廃墟', '影の回廊', '星読みの牢', '崩れた礼拝堂', '黒い運河', '王宮の裏門'], bossRoom: '影の騎士の間' },
    { name: '灼熱の山脈',       land: null,      boss: 'fireGiant',  pool: ['lavaGolem', 'imp', 'orc'],
      places: ['炎の回廊', '溶岩の川', '灰の村', '鍛冶神の炉', '火口の縁', '黒曜石の谷', '煙る坑道', '燃える橋', '熱風の洞'], bossRoom: '炎の巨人の炉' },
    { name: '沈んだ海の都',     land: null,      boss: 'seaSerpent', pool: ['drowned', 'ghost', 'harpy'],
      places: ['水没した広場', '珊瑚の回廊', '沈んだ船', '潮の満ちる階段', '泡の神殿', '深い井戸', '海藻の森', '溺れた王宮', '渦の入口'], bossRoom: '海竜の淵' },
    { name: '天空の回廊',       land: null,      boss: 'steelAngel', pool: ['harpy', 'sentinel', 'gargoyle', 'golem'],
      places: ['雲の上の橋', '風の神殿', '浮かぶ庭', '番兵の門', '光の階段', '空中庭園', '雷の塔', '翼の墓所', '天の書庫'], bossRoom: '天使の聖堂' },
    { name: '星の海アストラ',   land: 'astra',   boss: 'fallenHero', pool: ['chaosShard', 'despairShard', 'grudgeShard', 'chaosShard', 'despairShard', 'grudgeShard', 'chaosCrystal', 'despairCrystal', 'grudgeCrystal'],
      places: ['星の見える橋', '消えた星の跡', '黄昏の庭', '歪んだ回廊', '星屑の階段', '光の墓標', '折れた剣の丘', '眠る星の部屋', '最後の灯台'], bossRoom: '勇者の墓' },
    { name: '終焉の深淵',       land: null,      boss: 'starEater',  pool: ['chaosShard', 'despairShard', 'grudgeShard', 'chaosCrystal', 'despairCrystal', 'grudgeCrystal', 'chaosCrystal', 'despairCrystal', 'grudgeCrystal'],
      places: ['終わりの門', '世界の記憶', '時の止まった広間', '名もなき回廊', '空の裂け目', '星喰らいの影', '最後の階段', '静寂の間', '玉座の前'], bossRoom: '星喰らいの玉座' },
  ];
  const FLOORS_PER_ZONE = 10;
  // 第16版: 81階から上（滅びの領域）。どの世界でも同じ強さ（世界の難易度は効かない）。
  // ★6 Lv99 をふつうに育てただけでは勝てない。S ランクの武器と英雄の覚醒がそろって、ようやく勝てる
  // ward: 英雄の攻撃の通り方（覚醒で ×awakenPierce、S ランクの武器で ×sPierce。両方そろうとふつうに通る）
  const ABYSS = { from: 80, hp: 3, atk: 3.2, def: 1.3, ward: 0.25, awakenPierce: 2, sPierce: 2, name: '滅びの領域' };
  // 第16版: 英雄の覚醒（★6 で Lv が上限の英雄。マスターの理解か、英雄の努力で、覚醒の試練に挑める）
  const AWAKEN = {
    trustNeed: 90,                  // マスターの理解: 信頼が「絆」のとき、性格に合う言葉をかけられる
    effortNeed: 100,                // 英雄の努力: ★6 になってから積んだ努力
    wrongTrust: -8,                 // 合わない言葉をかけたときの信頼
    trial: 74,                      // 覚醒の試練の階（0 から数える。ひとりで挑む）
    mult: { hp: 1.35, atk: 1.35, def: 1.2, spd: 1.08 },
    // 性格ごとの覚醒の力と、心に届く言葉
    pers: {
      loyal:     { name: '誓いの剣',   desc: '攻撃 +12%',              atk: 0.12, word: '命令ではなく、願いだ。最後まで、共に戦ってほしい' },
      brave:     { name: '不退の闘志', desc: '会心の確率 +15%',        crit: 0.15, word: '誰よりも前へ行け。背中は私が守る' },
      careful:   { name: '見切りの瞳', desc: '回避 +12%',              evade: 0.12, word: '急がなくていい。あなたの目を、私は信じている' },
      whimsical: { name: '天賦の閃き', desc: '技の待ち時間 -30%',      cd: 0.3, word: '好きにやれ。おまえの勘は、いつも正しい' },
      caring:    { name: '守護の誓い', desc: 'HP +15%・防御 +10%',     hp: 0.15, def: 0.1, word: '仲間を守るその手で、自分のことも守ってくれ' },
    },
  };
  const WORLD_NAME = 'エテルナ';

  // 敵のレベルの伸び方（今までの30階の伸び方を100階に引き伸ばしたもの）
  const LV_CURVE = [1, 3, 5, 7, 8, 10, 12, 14, 16, 17, 24, 28, 32, 36, 39, 46, 50, 54, 58, 60, 68, 75, 82, 88, 92, 106, 112, 118, 124, 126];
  function floorLevel(fi) {
    const x = fi * (LV_CURVE.length - 1) / 99;
    const i = Math.floor(x), t = x - i;
    const a = LV_CURVE[i], b = LV_CURVE[Math.min(LV_CURVE.length - 1, i + 1)];
    return Math.max(1, Math.round(a + (b - a) * t));
  }
  function makeFloors() {
    const out = [];
    let seed = 7;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    for (let fi = 0; fi < 100; fi++) {
      const z = ZONES[Math.floor(fi / FLOORS_PER_ZONE)];
      const k = fi % FLOORS_PER_ZONE;
      const pool = fi < 3 ? ['goblin'] : z.pool;      // 第32版: 大ネズミも外したので、最初の3階はゴブリンだけ
      const pick = () => pool[Math.floor(rnd() * pool.length)];
      const size = Math.min(4, 2 + Math.floor(k / 4) + (fi >= 50 ? 1 : 0));
      const waves = [];
      if (k === FLOORS_PER_ZONE - 1) {
        waves.push([pick(), pick(), pick()]);
        waves.push([pick(), z.boss, pick()]);
      } else {
        const n = (k === 4 || k === 8) ? 3 : 2;
        for (let w = 0; w < n; w++) { const wave = []; for (let i = 0; i < size; i++) wave.push(pick()); waves.push(wave); }
      }
      out.push({ name: k === FLOORS_PER_ZONE - 1 ? z.bossRoom : z.places[k], lv: floorLevel(fi), waves, zone: Math.floor(fi / FLOORS_PER_ZONE) });
    }
    return out;
  }
  const FLOORS = makeFloors();

  // 作戦の選択肢
  const TACTICS = {
    stance: {
      label: '作戦',
      options: [
        { value: 'attack',  name: '攻撃重視', desc: '攻撃力が上がり、防御が下がる。誰も守りに入らない。' },
        { value: 'balance', name: 'バランス', desc: '攻めと守りのバランスをとる。' },
        { value: 'defend',  name: '守り重視', desc: '防御が上がり、攻撃が下がる。HP が減ると早めに守りに入る。' },
      ],
    },
    target: {
      label: '狙う敵',
      options: [
        { value: 'weak',   name: '弱った敵', desc: '残り HP が一番少ない敵から倒す。' },
        { value: 'strong', name: '強い敵',   desc: 'ボスや攻撃力の高い敵を先に狙う。' },
        { value: 'front',  name: '前の敵',   desc: '一番前の敵から順に倒す。' },
        { value: 'auto',   name: 'おまかせ', desc: '英雄それぞれの性格で狙う敵を決める。' },
      ],
    },
    healLine: {
      label: '回復の目安',
      options: [
        { value: 0.3, name: 'HP 30%', desc: '仲間の HP が 30% を切ったら回復する。回復が少ないぶん攻撃が多い。' },
        { value: 0.5, name: 'HP 50%', desc: '仲間の HP が 50% を切ったら回復する。' },
        { value: 0.7, name: 'HP 70%', desc: '仲間の HP が 70% を切ったら回復する。とても安全だが攻撃が減る。' },
      ],
    },
    skill: {
      label: 'スキル',
      options: [
        { value: 'now',  name: 'すぐ使う', desc: '使えるようになったらすぐ使う。' },
        { value: 'save', name: '温存',     desc: 'ボス戦か、自分がピンチのときまでとっておく。' },
      ],
    },
    retreat: {
      label: '撤退',
      options: [
        { value: 'never',  name: 'しない',     desc: '最後まで戦う。倒れた英雄は二度と戻らない。' },
        { value: 'down',   name: '1人倒れたら', desc: '誰かが倒れたら、残りの英雄を連れて撤退する。' },
        { value: 'danger', name: '危なくなったら', desc: 'HP が 15% を切った仲間が出たら、倒れる前に撤退する。' },
      ],
    },
  };

  const DEFAULT_TACTICS = { stance: 'balance', target: 'weak', healLine: 0.5, skill: 'now', retreat: 'never' };

  const GACHA = {
    cost1: 100,
    cost10: 1000,
    rates: { 3: 0.05, 2: 0.25, 1: 0.70 },
    pityMax: 60,                         // この回数までに★3が出なければ必ず★3
    dupShards: { 1: 5, 2: 15, 3: 50 },   // 同じ英雄が出たときにもらえる星の欠片
  };
  // 送り出す（お別れ）ときにもらえる星の欠片（元のレア度ごと、★の数を掛ける）
  const FAREWELL_SHARDS = { 1: 5, 2: 15, 3: 40 };

  const PARTY_SIZE = 5;
  const START_GEMS = 1500;
  const START_GOLD = 300;

  // ---------- 英雄の状態（英雄の声は聞こえない。状態はメッセージで伝わる） ----------
  const STATUS = {
    fear:  { name: '恐怖', icon: '', turns: 3, mult: 0.7, msg: '{n}が恐怖状態、能力値が30%減少' },
    bleed: { name: '出血', icon: '', turns: 3, dmg: 0.06, msg: '{n}が出血状態、体力が減少中' },
    cold:  { name: '凍え', icon: '', msg: '{n}が凍えている、行動が遅れる' },
    hunger: { name: '空腹', icon: '', mult: 0.85, msg: '{n}が空腹状態、能力値が15%減少' },
  };
  // 英雄の今の行動（戦闘の映像の英雄一覧に出す）
  // 第116版: 協力して崖を登らないと先へ進めない階（階の番号 - 1）。6・15・25・35・45・56・69・94 階
  const CLIFF_FLOORS = [5, 14, 24, 34, 44, 55, 68, 93];
  /** 第118版: 石板と扉の階（0 から数えた番号）。12・22・36・53・62・73・79・84階 */
  const GATE_FLOORS = [11, 21, 35, 52, 61, 72, 78, 83];
  const ACTIONS = { attack: '攻撃', skill: 'スキル', heal: '回復', guard: '防御', slack: 'サボり', freeze: '立ちすくむ', dodge: '移動', wait: '待機', down: '戦闘不能', investigate: '調査', climb: '登る', shove: '石像を押す', unbar: 'かんぬきを外す', follow: '同行', explore: '探索', move: '移動', flee: '逃走' };

  // ---------- 提案（英雄がマスターに何かを提案する） ----------
  // 待機所での提案。accept で信頼度が上がり、断ると少し下がる
  const PROPOSALS = {
    // 第57版: 「特訓」はなくした（金貨は建物のレベルアップにだけ使う）
    join:   { name: '次の戦いへの参加', trust: 6, desc: '編成に入る（いっぱいなら一番弱い英雄と交代）' },
    tactic: { name: '作戦の変更',       trust: 4, desc: '作戦をこの英雄の考えに変える' },
    feast:  { name: '宴会',             trust: 3, desc: '食料を使い、待機室の全員の信頼度が上がる' },
    potion: { name: '薬の補充',         trust: 3, desc: '魔力を使い、初級ポーションを1つ作る', need: 'alchemy' },
  };
  // 戦闘中の提案
  const BATTLE_PROPOSALS = {
    retreat: { name: '撤退',               desc: '残りの英雄を連れて撤退する' },
    sense:   { name: '撤退',               desc: 'とても強い敵の気配。戦わずに引き返す' },   // 第52版: 気配察知
    defend:  { name: '作戦「守り重視」',   desc: '作戦を守り重視に変える' },
    focus:   { name: 'ボスへの集中攻撃',   desc: '全員でボスを狙う' },
  };

  // ---------- 英雄の故郷（この世界の地方。区域のボスを倒すと、その地方を取り戻せる） ----------
  const LANDS = [
    { id: 'elde',    name: '緑の王国エルデ',   desc: '草原と麦畑の王国。ゴブリンの大群に飲み込まれた。' },
    { id: 'necroa',  name: '骨の帝国ネクロア', desc: '死の竜が呼ばれ、死者が生者を襲う国になった。' },
    { id: 'frosbel', name: '氷の国フロスベル', desc: '雪がやまなくなり、永遠の冬に閉ざされた。' },
    { id: 'garm',    name: '獣の大陸ガルム',   desc: '魔獣と巨人が暴れ、森ごと焼かれた。' },
    { id: 'nox',     name: '影の都ノクス',     desc: '都の灯りが影に食われ、闇に沈んだ。' },
    { id: 'astra',   name: '星の海アストラ',   desc: '星を喰らう怪物に、空ごと食べられた。' },
  ];

  // ---------- 世界の難易度（始めたときにランダムで決まる） ----------
  const DIFFICULTIES = {
    calm:   { name: '穏やか', weight: 20, enemy: 0.9,  reward: 0.9 },
    normal: { name: 'ふつう', weight: 45, enemy: 1.0,  reward: 1.0 },
    harsh:  { name: '過酷',   weight: 25, enemy: 1.1,  reward: 1.25 },
    hell:   { name: '地獄',   weight: 10, enemy: 1.2,  reward: 1.5 },
  };

  // ---------- 待機所の施設 ----------
  const BUILDINGS = {
    gate:     { name: '召喚所',   icon: '', start: 1, desc: '英雄を呼ぶ魔法陣。レベルが上がると ★3 が出やすくなる' },
    dorm:     { name: '宿舎',     icon: '', start: 1, desc: '暮らせる英雄が増える。英雄の一覧' },
    plaza:    { name: '広場',     icon: '', start: 1, desc: '英雄が集まって過ごす。仲が深まり、提案が出やすくなる' },
    training: { name: '訓練所',   icon: '', start: 1, desc: '訓練した英雄の能力が上がる（才能がないと上がらない）' },
    strategy: { name: '作戦の間', icon: '', start: 0, desc: '時空の隙間（塔への門）のそばの部屋。細かい作戦が使え、命令を出しやすくなる' },
    storage:  { name: '倉庫',     icon: '', start: 1, desc: '物資と素材の置き場。レベルが上がるとたくさんためられる' },   // 第54版: 合成所の代わり
    armory:   { name: '鍛冶場', icon: '', start: 0, desc: '鍛冶の英雄が、鉱石と魔物の素材で武器と防具を作る。良い素材を扱えるようになる' },
    alchemy:  { name: '錬金場',   icon: '', start: 0, desc: 'ポーションを作る。持っていける数が増え、上のポーションを作れるようになる' },
  };
  // 第6版: 物資を作る施設（城壁の外側に広げた陣地に建つ）
  BUILDINGS.farm =   { name: '畑',     icon: '', start: 1, prod: true, desc: '食料を作る。働く英雄が多いほど増える' };
  BUILDINGS.lumber = { name: '製材所', icon: '', start: 1, prod: true, desc: '木材を作る。建設に使う' };
  BUILDINGS.mine =   { name: '採掘場', icon: '', start: 0, prod: true, desc: '石材と鉱石を掘る。レベルが上がると銀・ミスリル・星鉄の鉱石も出る。魔石と、召喚に使う魔晶石もときどき出る' };
  // 第19版: 飛行船で別の島へ（曜日のダンジョン）
  BUILDINGS.dock =   { name: '飛行船発着場', icon: '', start: 1, desc: '曜日ごとに変わる島へ物資を取りに行く。レベルが上がると、物資と1日の回数が増える' };
  const BUILDING_ORDER = ['gate', 'dorm', 'plaza', 'training', 'strategy', 'storage', 'armory', 'alchemy', 'farm', 'lumber', 'mine', 'dock'];
  const DOCK_MULT = [0, 1, 1.15, 1.3, 1.5, 1.75];    // 曜日のダンジョンで持ち帰る物資
  const DOCK_TRIES = [0, 3, 3, 4, 4, 5];              // 1日に行ける回数
  const PROD_BUILDINGS = ['farm', 'lumber', 'mine'];
  const BUILDING_MAX = 5;
  const BUILD_COST = { 1: 300, 2: 800, 3: 2000, 4: 4500, 5: 9000 };  // そのレベルにするのに必要な金貨
  const BUILD_RES = {                                                  // そのレベルにするのに必要な物資
    1: { wood: 40 }, 2: { wood: 120, stone: 30 }, 3: { wood: 300, stone: 140 }, 4: { wood: 600, stone: 350, ore: 60 }, 5: { wood: 1100, stone: 700, ore: 150, mana: 80 },
  };

  // ---------- 第6版: 物資（現実の時間で少しずつ作られる） ----------
  const RESOURCES = {
    food: { name: '食料',       icon: '', short: '食' },
    wood: { name: '木材',       icon: '', short: '木' },
    stone: { name: '石材',      icon: '', short: '石' },
    ore:  { name: '鉄鉱石',     icon: '', short: '鉄' },
    silver: { name: '銀鉱石',   icon: '', short: '銀' },        // 第54版: 鉱石を素材ごとに分けた
    mithril: { name: 'ミスリル鉱石', icon: '', short: 'ミ' },
    starIron: { name: '星鉄鉱石', icon: '', short: '星' },
    mana: { name: '魔石',       icon: '', short: '魔' },
  };
  const RES_KEYS = ['food', 'wood', 'stone', 'ore', 'silver', 'mithril', 'starIron', 'mana'];
  const START_RES = { food: 120, wood: 80, stone: 40, ore: 20, silver: 0, mithril: 0, starIron: 0, mana: 10 };
  // 1分（待機室の時間1つ）あたりにできる量 = 施設 Lv × base + 働いている英雄1人あたり worker
  const PRODUCTION = {
    farm:   { food: { base: 0.45, worker: 0.35 } },
    lumber: { wood: { base: 0.35, worker: 0.3 } },
    mine:   { stone: { base: 0.3, worker: 0.26 }, ore: { base: 0.2, worker: 0.17 }, silver: { base: 0.06, worker: 0.05, min: 2 }, mithril: { base: 0.03, worker: 0.025, min: 3 },
              starIron: { base: 0.016, worker: 0.013, min: 4 }, mana: { base: 0.06, worker: 0.05 } },   // 第54版: min = その鉱石が出はじめる採掘場のレベル
  };
  const MINE_GEMS = { base: 0.02, worker: 0.015 };   // 第54版: 採掘場で魔晶石（召喚の石）も少しずつ出る（1分あたり。base は採掘場のレベルを掛ける）
  const FOOD_PER_HERO = 0.04;          // 英雄1人が1分に食べる量（足りないと空腹になり、訓練で伸びず信頼度が下がる）
  const RATION_PER_HERO = 4;           // 塔へ出かけるときに持っていく食料（1人あたり）。足りないと空腹で戦う

  // ---------- 第6版: 陣地（城壁と見張り塔。物資で広げる） ----------
  const FORT = {
    wall:  { name: '城壁',     icon: '', max: 5, desc: '陣地を広げる。畑・製材所・採掘場のレベルの上限が上がる' },
    tower: { name: '見張り塔', icon: '', max: 5, desc: '塔の偵察。入ったときに見える範囲が広がり、Lv3 から手掛かりの場所、Lv5 から魔物の巣がはじめからわかる' },
  };
  const FORT_COST = {                  // そのレベルにするのに必要なもの
    wall:  [null, null, { gold: 400, wood: 100, stone: 60 }, { gold: 1200, wood: 250, stone: 250 }, { gold: 3000, wood: 500, stone: 700, ore: 80 }, { gold: 7000, wood: 1000, stone: 1500, ore: 200, mana: 120 }],
    tower: [null, { gold: 300, wood: 100 }, { gold: 800, wood: 200, stone: 80 }, { gold: 2000, wood: 400, stone: 250, ore: 40 }, { gold: 4500, wood: 800, stone: 600, ore: 120, mana: 60 }, { gold: 9000, wood: 1400, stone: 1200, ore: 300, mana: 150 }],
  };
  const FORT_REQ = [0, 0, 5, 20, 45, 70];                       // そのレベルにするのに必要なクリア階数
  const RES_CAP = [0, 400, 900, 1800, 3500, 6000];              // 倉庫のレベルごとの、物資をためておける量（種類ごと。第54版: 城壁から倉庫へ）
  const WALL_RADIUS = [0, 19, 21.5, 24, 26.5, 29];               // 待機室の城壁の大きさ（立体の表示）

  // ---------- 第6版: 曜日のダンジョン（現実の曜日で入れる場所が変わる。1日に3回まで） ----------
  const DAILY = [
    { day: 0, name: '黄金の回廊',   icon: '', zone: 7, reward: { gold: 900 },             desc: '金貨がたくさん手に入る' },
    { day: 1, name: '実りの森',     icon: '', zone: 0, reward: { food: 260 },             desc: '食料がたくさん手に入る' },
    { day: 2, name: '炎の坑道',     icon: '', zone: 5, reward: { ore: 160, silver: 40, mithril: 8 }, desc: '鉄・銀・ミスリルの鉱石が手に入る' },
    { day: 3, name: '魔石の泉',     icon: '', zone: 6, reward: { mana: 70 },              desc: '魔石がたくさん手に入る' },
    { day: 4, name: '古代樹の森',   icon: '', zone: 3, reward: { wood: 220, stone: 160 }, desc: '木材と石材がたくさん手に入る' },
    { day: 5, name: '星屑の聖堂',   icon: '', zone: 8, reward: { shards: 40, gems: 60 },  desc: '星のかけらと魔晶石が手に入る' },
    { day: 6, name: '修練の迷宮',   icon: '', zone: 4, reward: { exp: 2.5, food: 80, wood: 60, stone: 40, ore: 40, mana: 15 }, desc: '経験値が多く、物資も少しずつ手に入る' },
  ];
  const DAY_NAMES = ['日', '月', '火', '水', '木', '金', '土'];
  const DAILY_TIERS = [                                           // 難しさ（クリアした階数で選べるようになる）
    { name: '初級', req: 3,  lv: 4,  mult: 1 },
    { name: '中級', req: 25, lv: 30, mult: 2 },
    { name: '上級', req: 55, lv: 60, mult: 3.2 },
    { name: '超級', req: 85, lv: 88, mult: 4.5 },
  ];
  const DAILY_TRIES = 3;
  const BUILD_REQ = { 1: 0, 2: 10, 3: 25, 4: 50, 5: 75 };            // そのレベルにするのに必要なクリア階数
  const DORM_CAP = [0, 12, 15, 18, 21, 24];
  const TRAINING_SHARE = [0, 0.2, 0.35, 0.5, 0.65, 0.8];
  const GATE_RATE3 = [0, 0.05, 0.06, 0.07, 0.08, 0.09];
  const PLAZA_CHANCE = [0.3, 0.45, 0.55, 0.65, 0.75, 0.85];       // 戦闘のあとに提案が出る確率
  const PLAZA_MAX = [2, 3, 3, 4, 4, 5];                           // ためておける提案の数
  const POTION_CAP = [0, 4, 6, 8, 10, 12];                        // ポーションを持っていける数（合計）
  const TACTIC_UNLOCK = { stance: 0, retreat: 1, target: 2, healLine: 3, skill: 4, perHero: 5 };
  const CMD_COST = [6, 5, 4, 4, 3, 2];
  const BASE_NAMES = ['灰色の灯台', '銀の鐘', '名もなき港', '月影の宿', '星屑の庭', '風見の塔', '琥珀の家', '白樺の館', '夜明けの砦', '黄昏の宿場', '迷い星の巣', '静かな方舟'];

  // ---------- 装備（鍛冶場で作る。倒れた英雄の装備は一緒に失われる） ----------
  const EQUIP_TIERS = [
    null,
    { name: '鉄',       atk: 0.08, def: 0.08, hp: 0.06, cost: 200 },
    { name: '鋼',       atk: 0.16, def: 0.16, hp: 0.12, cost: 600 },
    { name: '銀',       atk: 0.25, def: 0.25, hp: 0.18, cost: 1500 },
    { name: 'ミスリル', atk: 0.35, def: 0.35, hp: 0.25, cost: 3500 },
    { name: '星鉄',     atk: 0.5,  def: 0.5,  hp: 0.35, cost: 8000 },
  ];
  const EQUIP_KINDS = { weapon: { name: '武器', icon: '' }, armor: { name: '防具', icon: '' } };

  // ---------- 武器（第7版: 召喚したときは素手。はじめの1本はもらえる。鍛冶場で作る・塔で拾う） ----------
  // classes: この武器が合う職業（合うと強く、スキルも使える）。mod: 種類ごとのくせ
  const WEAPONS = {
    sword:      { name: '剣',     classes: ['swordsman', 'warrior'], mod: {} },
    greatsword: { name: '大剣',   classes: ['swordsman', 'warrior'], mod: { atk: 1.08, spd: 0.94 } },
    axe:        { name: '斧',     classes: ['warrior'],              mod: { atk: 1.06, spd: 0.97 } },
    shield:     { name: '剣と盾', classes: ['warrior'],              mod: { atk: 0.95, def: 1.12 } },
    daggers:    { name: '短剣',   classes: ['thief'],                mod: { spd: 1.05 } },
    bow:        { name: '弓',     classes: ['archer'],               mod: {} },
    staff:      { name: '杖',     classes: ['mage', 'priest'],       mod: {} },
    wand:       { name: 'ワンド', classes: ['mage', 'priest'],       mod: { spd: 1.04, atk: 0.97 } },
    orb:        { name: '宝玉',   classes: ['mage'],                 mod: { atk: 1.04, spd: 0.97 } },
    // 第52版: 新しい武器
    katana:     { name: '刀',     classes: ['swordsman', 'thief'],   mod: { atk: 1.02, spd: 1.02, crit: 0.04 } },
    spear:      { name: '槍',     classes: ['warrior', 'swordsman'], mod: { atk: 1.04, spd: 0.97, reach: 0.6 } },
    mace:       { name: '鎚矛',   classes: ['priest', 'warrior'],    mod: { atk: 1.03, def: 1.05, spd: 0.96 } },
    knuckle:    { name: '籠手',   classes: ['thief', 'warrior'],     mod: { atk: 0.95, spd: 1.08 } },
    crossbow:   { name: '弩',     classes: ['archer'],               mod: { atk: 1.12, spd: 0.9 } },
    tome:       { name: '聖典',   classes: ['priest', 'mage'],       mod: { atk: 0.96, heal: 1.12 } },
    fork:       { name: '農具のフォーク', classes: ['warrior'], mod: {}, special: true },
  };
  const WEAPON_ORDER = ['sword', 'greatsword', 'katana', 'axe', 'spear', 'shield', 'mace', 'daggers', 'knuckle', 'bow', 'crossbow', 'staff', 'wand', 'orb', 'tome'];
  // 第52版: 武器のくせの説明（武器一覧に出す）
  const WEAPON_NOTES = {
    sword: '癖がなく扱いやすい', greatsword: '重く強い一撃。少し遅い', katana: '鋭い切れ味で会心が出やすい', axe: '力まかせの重い刃',
    spear: '長い柄で少し離れた敵にも届く', shield: '盾で身を守りながら戦う', mace: '聖なる鎚。神聖術を磨ける。守りも固い', daggers: '二本の短剣で素早く斬る',
    knuckle: '拳で殴る。体術を磨ける。とても速い', bow: '遠くから射る', crossbow: '重い矢で強く射る。装填が遅い', staff: '魔力を込めた杖',
    wand: '軽くて速い魔法の短杖', orb: '強い魔力を秘めた宝玉', tome: '祈りの書。神聖術を磨け、回復が強くなる', fork: '農具。思い出の品',
  };
  // 第52版: 防具の種類（素材は EQUIP_TIERS。種類で効き方が変わる）。fits: 向いている職業（だれでも着られる）
  const ARMORS = {
    mail:    { name: '鎧',     icon: '', mod: {},                                   fits: ['warrior', 'swordsman'], note: '守りと体力をバランスよく上げる' },
    plate:   { name: '重鎧',   icon: '', mod: { def: 1.4, hp: 1.25, spd: 0.94 },     fits: ['warrior'],              note: 'とても硬いが、動きが遅くなる' },
    leather: { name: '革鎧',   icon: '', mod: { def: 0.7, hp: 0.8, spd: 1.04, evade: 0.03 }, fits: ['thief', 'archer', 'swordsman'], note: '軽くて動きやすく、攻撃をよけやすい' },
    robe:    { name: 'ローブ', icon: '', mod: { def: 0.45, hp: 0.6, cd: 0.92, heal: 1.08 }, fits: ['mage', 'priest'], note: '守りは薄いが、技を早く使え、回復も強くなる' },
  };
  const ARMOR_ORDER = ['mail', 'plate', 'leather', 'robe'];
  // 素材（0 = 木。1〜5 は防具と同じ段階）
  const WEAPON_TIERS = [
    { name: '木',       rank: 'F', atk: 0 },
    { name: '鉄',       rank: 'E', atk: 0.08 },
    { name: '鋼',       rank: 'D', atk: 0.16 },
    { name: '銀',       rank: 'C', atk: 0.25 },
    { name: 'ミスリル', rank: 'B', atk: 0.35 },
    { name: '星鉄',     rank: 'A', atk: 0.5 },
    { name: 'オリハルコン', rank: 'S', atk: 0.85 },   // 第54版: 倉庫でオリハルコン塊を合成し、極の鍛冶の英雄が作る
  ];
  // ---------- 第54版: 鍛冶（鍛冶場で、鍛冶の術を持つ英雄が、鉱石＋魔物の素材で作る） ----------
  //   need = 素材ごとに要るもの（その素材の鉱石＋α）。mats = 魔物の素材をいくつ使うか。smith = 要る鍛冶の級（-1 = 覚えかけでよい・0 下級・1 中級・2 上級・3 極）
  const FORGE_NEED = [
    { need: { wood: 20 },                                       mats: 0, smith: -1 },
    // 第57版: 金貨は建物のレベルアップにだけ使う → 鍛冶は素材だけ
    { need: { wood: 10, ore: 25 },                   mats: 1, smith: -1 },
    { need: { wood: 15, steel: 3 },                  mats: 2, smith: 0 },
    { need: { wood: 20, silver: 40 },                mats: 2, smith: 1 },
    { need: { wood: 30, mithril: 50, mana: 30 },    mats: 3, smith: 2 },
    { need: { wood: 40, starIron: 60, mana: 80 },   mats: 3, smith: 2 },
    { need: { wood: 50, orichalcum: 3, mana: 120 }, mats: 4, smith: 3 },
  ];
  // ---------- 第120版: 合金（主な鉱石に、ほかの鉱石を 2 つまで混ぜる） ----------
  //   番号は鉱石の段（1 鉄・2 鋼・3 銀・4 ミスリル・5 星鉄・6 オリハルコン）。混ぜる量は、その鉱石で作るときの 1/3
  //   fx = 混ぜた鉱石ごとに付く効き目。主な鉱石より格上の鉱石を混ぜると、もとの等級が 1 つ上がる
  const ALLOY_MAX = 2;
  const ALLOY_ORE = { 1: { key: 'ore', n: 8, fx: { hp: 0.02 } }, 2: { key: 'steel', n: 1, fx: { def: 0.03 } }, 3: { key: 'silver', n: 13, fx: { crit: 0.01 } }, 4: { key: 'mithril', n: 17, fx: { spd: 0.015 } }, 5: { key: 'starIron', n: 20, fx: { cd: 0.02 } }, 6: { key: 'orichalcum', n: 1, fx: { atk: 0.03 } } };
  //   相性のいい組み合わせ（どれが主でもよい）。名前が変わり、さらに効き目が付く。3 つそろう物を先に、2 つの物は下にあるほど優先
  const ALLOYS = [
    { set: '123', name: '三重鋼', fx: { hp: 0.02, def: 0.03 } }, { set: '345', name: '月星銀', fx: { crit: 0.02, spd: 0.02 } }, { set: '456', name: '神代金', fx: { atk: 0.04, cd: 0.03 } },
    { set: '12', name: '重ね鋼', fx: { def: 0.02 } }, { set: '13', name: '白鉄', fx: { hp: 0.02 } }, { set: '23', name: '月鋼', fx: { crit: 0.01 } }, { set: '34', name: '聖銀', fx: { cd: 0.02 } },
    { set: '25', name: '隕鋼', fx: { atk: 0.02 } }, { set: '45', name: '蒼星銀', fx: { spd: 0.02 } }, { set: '56', name: '星辰金', fx: { atk: 0.03 } }];
  /** 混ぜる鉱石の並びを整える（主な鉱石と同じ物・重なり・多すぎる分を除く。なければ null） */
  const cleanAlloy = (tier, a) => { if (!Array.isArray(a) || !(tier >= 1)) return null; const o = [...new Set(a.map(Number))].filter(t => ALLOY_ORE[t] && t !== tier).slice(0, ALLOY_MAX).sort(); return o.length ? o : null; };
  /** できる合金（相性のいい組み合わせがなければ null） */
  const alloyOf = (tier, a) => { a = cleanAlloy(tier, a); if (!a) return null; const s = a.concat(tier).sort().join(''); return ALLOYS.find(A => A.set === s) || ALLOYS.filter(A => A.set.length === 2 && [...A.set].every(c => s.includes(c))).pop() || null; };
  // 防具の種類ごとの、鉱石の量の倍率と、魔物の素材の追加（革鎧とローブは鉱石が少なく、素材を多く使う）
  const ARMOR_NEED = { mail: { ore: 0.8, mats: 0 }, plate: { ore: 1.3, mats: 0 }, leather: { ore: 0.4, mats: 1 }, robe: { ore: 0.3, mats: 1, mana: 10 } };
  // ---------- 第74版: 等級（E- 〜 S+ の 18 段）。装備とポーションの強さは等級で決まる ----------
  //   鉱石ごとの「もとの等級」から、ミニゲームの出来で上がる（難易度が高いほど、たくさん上げられる）。下手だと 2 つまで下がる
  const GRADES = ['E-', 'E', 'E+', 'D-', 'D', 'D+', 'C-', 'C', 'C+', 'B-', 'B', 'B+', 'A-', 'A', 'A+', 'S-', 'S', 'S+'];
  const GRADE_MAX = GRADES.length - 1;
  const GRADE_BASE_W = [0, 2, 4, 7, 10, 13, 16];       // 武器の鉱石（木・鉄・鋼・銀・ミスリル・星鉄・オリハルコン）のもとの等級
  const GRADE_BASE_A = [0, 2, 4, 7, 10, 13];           // 防具の鉱石（1 鉄〜5 星鉄）のもとの等級
  const Q_OFF = [-1, 0, 1, 2, 3, 4];                   // 第72版までの出来ばえ（粗悪・並・良質・上質・極上・傑作）→ 等級のずれ
  // 等級ごとの強さ（あいだは直線でつなぐ）。武器の攻撃・防具の守りと体力
  const GRADE_ATK = [[0, 0], [2, 0.08], [4, 0.16], [7, 0.25], [10, 0.35], [13, 0.5], [16, 0.85], [17, 1]];
  const GRADE_DEF = [[0, 0.02], [2, 0.08], [4, 0.16], [7, 0.25], [10, 0.35], [13, 0.5], [16, 0.62], [17, 0.7]];
  const GRADE_HP = [[0, 0.02], [2, 0.06], [4, 0.12], [7, 0.18], [10, 0.25], [13, 0.35], [16, 0.44], [17, 0.5]];
  const lerpT = (T, g) => { g = Math.max(0, Math.min(GRADE_MAX, g)); for (let i = 1; i < T.length; i++) if (g <= T[i][0]) { const [x0, y0] = T[i - 1], [x1, y1] = T[i]; return y0 + (y1 - y0) * (g - x0) / (x1 - x0); } return T[T.length - 1][1]; };
  // 等級が高い装備だけの特別な効き目（A- から・S- から）
  const GRADE_EXTRA = [{ g: 12, weapon: { crit: 0.02 }, armor: { hp: 0.03 } }, { g: 15, weapon: { crit: 0.04, spd: 0.03 }, armor: { hp: 0.05, cd: 0.04 } }];
  // 第74版: ミニゲームの難易度（8 つ）。工程の数 = 何番目か（最下級 1 つ 〜 超地獄級 8 つ）
  //   wide = 当たりの幅の倍率・speed = 動きの速さの倍率・raise = 等級をいくつまで上げられるか
  const CRAFT_DIFF = [
    { name: '最下級',   wide: 1.7,  speed: 0.7,  raise: 1 },
    { name: '下級',     wide: 1.45, speed: 0.8,  raise: 2 },
    { name: '中級',     wide: 1.25, speed: 0.9,  raise: 3 },
    { name: '上級',     wide: 1.08, speed: 1,    raise: 4 },
    { name: '超上級',   wide: 0.92, speed: 1.12, raise: 5 },
    { name: '超絶級',   wide: 0.78, speed: 1.25, raise: 6 },
    { name: '地獄級',   wide: 0.66, speed: 1.4,  raise: 8 },
    { name: '超地獄級', wide: 0.55, speed: 1.55, raise: 10 },
  ];
  // 第120版: S級の条件（鍛冶だけ）。どれも出来が Excellent（作る英雄の腕を足して 90 点以上）のとき。diff = 要る難易度。S+ は合わせ打ちの成功と、ボスの素材も要る。満たさなければ A+ で止まる
  const S_RULE = [{ g: 15, diff: 3 }, { g: 16, diff: 5 }, { g: 17, diff: 6, awase: true, boss: true }];
  // 出来の評価（完成画面）。点は、作る英雄の腕を足したもの
  const FORGE_EVAL = [[90, 'Excellent'], [70, 'Great'], [40, 'Good'], [-1, 'Poor']];
  // 種類ごとの、槌で打つ回数（大きい物・長い物ほど多い）。難易度が 3 つ上がるごとに 1 回増える
  const FORGE_HITS = { sword: 6, greatsword: 9, katana: 8, axe: 7, spear: 7, shield: 7, mace: 7, daggers: 5, knuckle: 5, bow: 6, crossbow: 7, staff: 6, wand: 5, orb: 4, tome: 5, mail: 8, plate: 10, leather: 5, robe: 5 };
  // ミニゲームの工程（鍛冶とポーション）。mech = 遊び方の種類（同じ遊び方でも絵が違う）
  const CRAFT_PHASES = {
    hammer:  { name: '槌打ち',     mech: 'ring' },    heat:    { name: '火入れ',   mech: 'needle' },  quench: { name: '焼き入れ', mech: 'color' },
    grind:   { name: '研ぎ',       mech: 'sweep' },   fold:    { name: '折り返し', mech: 'rhythm' },  engrave: { name: '彫金', mech: 'circle' },
    enchant: { name: '魔力の付与', mech: 'balance' }, polish:  { name: '仕上げ磨き', mech: 'react' }, pour:   { name: '流し込み', mech: 'pour' },
    stir:    { name: 'かき混ぜる', mech: 'spin' },  simmer:  { name: '煮込む',   mech: 'balance' }, chop:   { name: '刻む',     mech: 'sweep' },
    measure: { name: '計る',       mech: 'pour' },    color:   { name: '色を見る', mech: 'color' },   infuse: { name: '魔力を注ぐ', mech: 'ring' },
    strain:  { name: '漉す',       mech: 'react' },   bottle:  { name: '瓶に詰める', mech: 'rhythm' },
  };
  // 第74版: 鍛冶の方法。order = 工程の順（難易度の数だけ前から使う）。ore = 鉱石の量の倍率・grade = 等級のずれ・fx = 特別な効き目・lv = 要る鍛冶場のレベル
  const FORGE_METHODS = {
    forge: { name: '鍛造',         icon: '', lv: 1, ore: 1,   order: ['hammer', 'heat', 'quench', 'grind', 'fold', 'engrave', 'enchant', 'polish'], note: 'たたいて鍛える。ふつうの作り方' },
    cast:  { name: '鋳造',         icon: '', lv: 1, ore: 0.7, grade: -1, order: ['pour', 'quench', 'grind', 'polish', 'heat', 'engrave', 'hammer', 'enchant'], note: '型に流す。鉱石が少なくて済むが、等級が 1 つ下がる' },
    fold:  { name: '折り返し鍛錬', icon: '', lv: 2, ore: 1.3, fx: { weapon: { crit: 0.02 }, armor: { hp: 0.03 } }, order: ['fold', 'hammer', 'heat', 'quench', 'grind', 'engrave', 'polish', 'enchant'], note: '何度も折り返す。鉱石が多く要るが、会心（防具は体力）が上がる' },
    magic: { name: '魔法鍛冶',     icon: '', lv: 3, ore: 1,   mana: 12, fx: { weapon: { cd: 0.03 }, armor: { cd: 0.03 } }, order: ['enchant', 'hammer', 'heat', 'quench', 'engrave', 'grind', 'fold', 'polish'], note: '魔石を込める。技の待ち時間が短くなる' },
  };
  const FORGE_METHOD_ORDER = ['forge', 'cast', 'fold', 'magic'];
  // ---------- 第120版: S級（S-・S・S+）の武器と防具に付く、特別な名前（銘） ----------
  //   「霊剣『狼哭』」= 格の言葉（種類 × S-/S/S+）＋ 銘（素材の字 × 種類の字）。S+ には二つ名も付く。保存するのは銘の漢字だけで、読み・格・説明は計算で出す
  const EPI_G = 15;
  const EPI_RANK = { sword: ['名剣', '霊剣', '神剣'], greatsword: ['剛剣', '覇剣', '天剣'], katana: ['名刀', '妖刀', '神刀'], axe: ['戦斧', '覇斧', '神斧'], spear: ['名槍', '霊槍', '神槍'],
    shield: ['守剣', '聖盾', '神盾'], mace: ['聖鎚', '霊鎚', '神鎚'], daggers: ['双刃', '霊刃', '神刃'], knuckle: ['闘拳', '霊拳', '天拳'], bow: ['名弓', '霊弓', '神弓'], crossbow: ['強弩', '霊弩', '神弩'],
    staff: ['名杖', '霊杖', '神杖'], wand: ['銀枝', '霊枝', '神枝'], orb: ['宝珠', '霊珠', '神珠'], tome: ['聖典', '秘典', '神典'], fork: ['名具', '霊具', '神具'],
    mail: ['名鎧', '霊鎧', '神鎧'], plate: ['剛鎧', '覇鎧', '天鎧'], leather: ['影衣', '霊装', '神装'], robe: ['法衣', '霊衣', '神衣'] };
  const EPI_HEAD = { 狼: 'ろう', 獣: 'じゅう', 鬼: 'き', 凶: 'きょう', 呪: 'じゅ', 妖: 'よう', 古: 'こ', 冥: 'めい', 剛: 'ごう', 霊: 'れい', 幽: 'ゆう', 霜: 'そう', 凍: 'とう', 岩: 'がん', 嵐: 'らん', 宵: 'しょう',
    影: 'えい', 炎: 'えん', 魔: 'ま', 焔: 'えん', 紅: 'こう', 海: 'かい', 蒼: 'そう', 風: 'ふう', 天: 'てん', 星: 'せい', 銀: 'ぎん', 虚: 'きょ', 淵: 'えん', 無: 'む', 王: 'おう', 竜: 'りゅう', 雷: 'らい',
    氷: 'ひょう', 涙: 'るい', 巨: 'きょ', 潮: 'ちょう', 聖: 'せい', 勇: 'ゆう', 暁: 'ぎょう' };
  const EPI_MAT = { goblinClaw: '鬼凶', wolfFang: '狼獣', cursedCharm: '呪妖', oldBone: '古冥', orcHide: '剛獣', ghostMist: '霊幽', snowPelt: '霜凍', golemCore: '岩剛', gargoyleWing: '嵐宵', cursedBone: '冥影', impHorn: '炎魔',
    lavaCore: '焔紅', seaScale: '海蒼', harpyFeather: '風嵐', skyCrystal: '天蒼', starSand: '星銀', ruinShard: '虚淵', ruinCrystal: '虚無', kingTusk: '王鬼', dragonBone: '竜雷', witchTear: '氷涙', ogreHide: '鬼剛',
    shadowGem: '影宵', giantHeart: '巨雷', serpentScale: '潮竜', angelFeather: '天聖', heroBlade: '勇暁', eaterEye: '星虚' };
  const EPI_TAIL = { 閃: 'せん', 哭: 'こく', 断: 'だん', 牙: 'が', 斬: 'ざん', 葬: 'そう', 誓: 'せい', 痕: 'こん', 絶: 'ぜつ', 月: 'げつ', 砕: 'さい', 轟: 'ごう', 衝: 'しょう', 震: 'しん', 鎮: 'ちん', 烈: 'れつ', 角: 'かく',
    穿: 'せん', 貫: 'かん', 弦: 'げん', 翔: 'しょう', 雨: 'う', 瞬: 'しゅん', 追: 'つい', 詠: 'えい', 眼: 'がん', 灯: 'とう', 輪: 'りん', 鏡: 'きょう', 冠: 'かん', 律: 'りつ',
    鱗: 'りん', 衛: 'えい', 護: 'ご', 帳: 'ちょう', 衣: 'い', 城: 'じょう', 殻: 'かく' };
  const EPI_BLADE = '閃哭断牙斬葬誓痕絶月', EPI_HEAVY = '砕轟衝震鎮烈断角', EPI_SHOT = '穿弦翔雨瞬貫追哭', EPI_SPELL = '詠眼灯輪鏡冠律月', EPI_ARMOR = '鱗衛護帳衣城殻誓';
  const EPI_FORM = { sword: EPI_BLADE, greatsword: EPI_BLADE, katana: EPI_BLADE, daggers: EPI_BLADE, shield: EPI_BLADE, axe: EPI_HEAVY, mace: EPI_HEAVY, knuckle: EPI_HEAVY, fork: EPI_HEAVY, spear: '穿角閃貫衝哭誓', bow: EPI_SHOT, crossbow: EPI_SHOT,
    staff: EPI_SPELL, wand: EPI_SPELL, orb: EPI_SPELL, tome: EPI_SPELL, mail: EPI_ARMOR, plate: EPI_ARMOR, leather: EPI_ARMOR, robe: EPI_ARMOR };
  // 別の意味・別の読みの言葉になってしまう組み合わせは使わない
  const EPI_NG = new Set(['海月', '霜月', '宵月', '氷雨', '風雨', '雷雨', '涙雨', '涙眼', '天城', '岩城', '古城', '無断', '無灯', '銀輪', '獣衣', '炎衝', '焔衝', '炎翔', '焔翔', '凍衝', '凍翔', '淵衝', '淵翔', '鬼灯', '風眼', '王冠', '無冠', '無眼', '無衣', '古衣', '聖衣']);
  const EPI_TITLE = {
    fang: ['王の喉に届くもの', '獣の夜を継ぐもの', '血に渇くもの'], bone: ['死してなお立つもの', '墓標を越えるもの', '名もなき者の証'], hide: ['倒れざるもの', '百の傷を負うもの', '荒野を渡るもの'],
    scale: ['砕けざるもの', '深き底に眠るもの', '大地の重みを負うもの'], spirit: ['終わらぬ夢を見るもの', '星の声を聞くもの', '夜の向こうを知るもの'], feather: ['空に還るもの', '風より先を行くもの', '落日を追うもの'] };
  const EPI_LORE = {
    fang:    { weapon: ['夜になると、獲物を求めて低く唸る。', '一度噛みついた敵を、決して離さない。'], armor: ['触れた刃のほうが、噛み砕かれる。', '身につけた者の鼓動に、獣の息が重なる。'] },
    bone:    { weapon: ['振るうたび、死者の声が主の名を呼ぶ。', '折れた誓いの数だけ、重く、鋭くなる。'], armor: ['主が倒れるまで、膝をつくことを許さない。', '古い墓の静けさが、恐れを遠ざける。'] },
    hide:    { weapon: ['どれほど打ち合っても、握る手に傷がつかない。', '荒野を渡る風の匂いが、まだ残っている。'], armor: ['受けた傷を覚え、次からは通さない。', '吹雪の夜でも、ぬくもりを失わない。'] },
    scale:   { weapon: ['千の刃を受けても、欠けたことがない。', '地の底の熱を、今も宿している。'], armor: ['降りそそぐ矢が、雨音のように弾かれる。', '山がそこに立つように、主を守る。'] },
    spirit:  { weapon: ['灯りのない部屋で、かすかに歌う。', '見つめた者の迷いを、静かに映す。'], armor: ['まとう者の足音が、夜に溶けて消える。', '月のない夜だけ、淡く光る。'] },
    feather: { weapon: ['振るう前に、もう風が斬れている。', '手を離しても、地に落ちるのをためらう。'], armor: ['まとえば、体の重さを忘れる。', '高い空の冷たさが、心を澄ませる。'] } };
  const epiKind = (it) => (it.kind === 'armor' ? 'armor' : 'weapon');
  const epiFam = (it) => { const M = it.mat && MATERIALS[it.mat]; return M && EPI_TITLE[M.fam] ? M.fam : 'spirit'; };
  const epiHash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822507) >>> 0; return (h ^ (h >>> 13)) >>> 0; };
  const epiOK = (a, b, pre) => a !== b && EPI_HEAD[a] !== EPI_TAIL[b] && !EPI_NG.has(a + b) && a + b !== pre;
  const EPI_GEN = ['', '二代', '三代', '四代', '五代', '六代', '七代', '八代', '九代'];
  // カタカナの銘（武器だけ）: 素材の字ごとの頭 × 武器の種類ごとの結び。「霊剣『ヴォルグザード』」
  const KANA_HEAD = { 狼: 'ヴォルグ', 獣: 'ベスティ', 鬼: 'オーグ', 凶: 'マリグ', 呪: 'カース', 妖: 'フェイ', 古: 'アルケ', 冥: 'ネクロ', 剛: 'ガルド', 霊: 'ファント', 幽: 'レイス', 霜: 'フリム', 凍: 'グラキ', 岩: 'ゴルム', 嵐: 'テンペ', 宵: 'ヴェスパ',
    影: 'ノクス', 炎: 'フラム', 魔: 'デモル', 焔: 'イグニ', 紅: 'ルベル', 海: 'マリス', 蒼: 'アズル', 風: 'ゼフィ', 天: 'セレス', 星: 'ステラ', 銀: 'アルジェ', 虚: 'ヴォイド', 淵: 'アビス', 無: 'ニヒル', 王: 'レグナ', 竜: 'ドラグ', 雷: 'ヴォルト',
    氷: 'クリオ', 涙: 'ラクリマ', 巨: 'ギガン', 潮: 'タイダ', 聖: 'サンクト', 勇: 'ヴァリア', 暁: 'アウロ' };
  const KANA_BLADE = ['ザード', 'ヴェイン', 'リオン', 'レイザ', 'グラム'], KANA_HEAVY = ['ガント', 'ブレイク', 'ドーン', 'クラッド', 'ヴァルク'], KANA_SHOT = ['ストレイ', 'ウィング', 'ヴォレイ', 'フィール', 'シルフ'], KANA_SPELL = ['ロード', 'ルーン', 'エイル', 'ノート', 'セイン'];
  const KANA_FORM = { sword: KANA_BLADE, greatsword: KANA_BLADE, katana: KANA_BLADE, daggers: KANA_BLADE, shield: KANA_BLADE, axe: KANA_HEAVY, mace: KANA_HEAVY, knuckle: KANA_HEAVY, fork: KANA_HEAVY, spear: ['ランス', 'スティング', 'グニル', 'ヴェイン', 'ザイン'],
    bow: KANA_SHOT, crossbow: KANA_SHOT, staff: KANA_SPELL, wand: KANA_SPELL, orb: KANA_SPELL, tome: KANA_SPELL };
  const KANA_NG = new Set(['ヴォルトリオン']);
  /** つなぎ目で同じ音が続くものと、ほかで知られた名前になるものは使わない */
  const kanaNames = (heads, type) => heads.flatMap(a => (KANA_FORM[type] || []).map(b => [KANA_HEAD[a], b]).filter(([a, b]) => a && a[a.length - 1] !== b[0] && !KANA_NG.has(a + b)).map(([a, b]) => a + b));
  const KANA_ALL = new Set(Object.keys(KANA_FORM).flatMap(t => kanaNames(Object.keys(KANA_HEAD), t)));
  const epiSplit = (s) => { const m = /^(.*?)([二三四五六七八九]代)?$/.exec(s); return [m[1], m[2] || '']; };
  const epiKana = (s) => typeof s === 'string' && KANA_ALL.has(epiSplit(s)[0]);
  /** 銘として正しいか（保存を読むとき） */
  const epiValid = (s) => { if (typeof s !== 'string') return false; if (epiKana(s)) return true; const c = [...s]; return !!EPI_HEAD[c[0]] && !!EPI_TAIL[c[1]] && EPI_GEN.includes(c.slice(2).join('')); };
  /** 銘を決める。used = いま持っている銘（重ならないように）、seed = 同じ物ならいつも同じ銘になるように */
  function makeEpithet(it, used, seed) {
    const pre = (MATERIALS[it.mat] || {}).pre, tails = [...(EPI_FORM[it.type] || (epiKind(it) === 'armor' ? EPI_ARMOR : EPI_BLADE))], own = [...(EPI_MAT[it.mat] || '星暁蒼')];
    const names = (heads) => heads.flatMap(a => tails.filter(b => epiOK(a, b, pre)).map(b => a + b));
    const h = epiHash(seed), pick = (a) => { for (let i = 0; i < a.length; i++) { const n = a[(h + i) % a.length]; if (!used.has(n)) return n; } return null; };
    // 武器は、半分くらいがカタカナの銘になる。どちらかを使い切ったら、もう片方から選ぶ
    const kanji = names(own), kana = epiKind(it) === 'weapon' ? kanaNames(own, it.type) : [], first = kana.length && (h >>> 9) % 2 ? kana : kanji, mine = kanji.concat(kana), n = pick(first) || pick(mine);
    if (n) return n;
    for (const g of EPI_GEN.slice(1)) { const m = pick(mine.map(x => x + g)); if (m) return m; }   // 使い切ったら「狼哭二代」
    return mine[h % mine.length];
  }

  // 第74版: ポーション。工程の順・要る薬草の数・もとの等級（回復の量は等級で上下する: 1 つにつき 4%）・錬金の練度
  // 作る英雄の腕（0〜1）の効き方。width = 当たりの幅が最大で何倍広がるか、time = 動きが最大で何倍ゆっくりになるか、points = 点に最大で足す分
  const FORGE_SKILL = { width: 0.8, time: 0.35, points: 12 };
  const POTION_ORDER = ['stir', 'simmer', 'chop', 'measure', 'color', 'infuse', 'strain', 'bottle'];
  const POTION_HERB = { lesser: 2, mid: 4, high: 6 };
  const POTION_BASE_G = { lesser: 2, mid: 7, high: 13 };
  const POTION_G_STEP = 0.04;
  const ALCH_EXP = { lesser: 10, mid: 18, high: 30 };
  const HERB_FARM = { base: 0.03, worker: 0.05, moon: 0.006 };   // 農場で 1 分に採れる薬草（Lv × base ＋ 働く英雄 × worker）と、月光草が見つかる見込み（Lv ごと）
  const HERB_FIND = 0.22;                                          // 塔で勝ったとき、めずらしい薬草が見つかる見込み
  const SMITH_EXP = { forge: [8, 12, 18, 26, 36, 48, 64], work: 1 };   // 鍛冶の練度: 作った素材ごと / 鍛冶場で 1 分働くごと
  // 魔物の素材の系統。fx = 素材の質（grade）1 つあたりの効き目
  const MAT_FAMS = {
    fang:    { icon: '', name: '牙・爪', fx: { crit: 0.01 },  text: (g) => '会心+' + g + '%' },
    bone:    { icon: '', name: '骨',     fx: { atk: 0.02 },   text: (g) => '攻撃+' + g * 2 + '%' },
    hide:    { icon: '', name: '皮',     fx: { hp: 0.03 },    text: (g) => 'HP+' + g * 3 + '%' },
    scale:   { icon: '', name: '鱗・殻', fx: { def: 0.03 },   text: (g) => '守り+' + g * 3 + '%' },
    spirit:  { icon: '', name: '霊気',   fx: { cd: 0.02 },    text: (g) => '技の待ち時間-' + g * 2 + '%' },
    feather: { icon: '', name: '羽',     fx: { spd: 0.015 },  text: (g) => '速さ+' + Math.round(g * 1.5 * 10) / 10 + '%' },
  };
  // 魔物の素材（塔の中で魔物を倒すと落とす）と、倉庫で合成するもの。pre = 装備の名前に使う言葉
  const MATERIALS = {
    goblinClaw:   { name: 'ゴブリンの爪',   fam: 'fang',    grade: 1, pre: '鬼爪' },
    wolfFang:     { name: '狼の牙',         fam: 'fang',    grade: 1, pre: '狼牙' },
    cursedCharm:  { name: '呪いの護符',     fam: 'spirit',  grade: 1, pre: '呪符' },
    oldBone:      { name: '古びた骨',       fam: 'bone',    grade: 1, pre: '古骨' },
    orcHide:      { name: 'オークの皮',     fam: 'hide',    grade: 2, pre: '剛皮' },
    ghostMist:    { name: '霊の霧',         fam: 'spirit',  grade: 2, pre: '霊霧' },
    snowPelt:     { name: '雪狼の毛皮',     fam: 'hide',    grade: 2, pre: '雪狼' },
    golemCore:    { name: 'ゴーレムの石核', fam: 'scale',   grade: 2, pre: '岩核' },
    gargoyleWing: { name: '石像の翼',       fam: 'feather', grade: 2, pre: '石翼' },
    cursedBone:   { name: '死霊騎士の骨',   fam: 'bone',    grade: 3, pre: '死霊' },
    impHorn:      { name: 'インプの角',     fam: 'fang',    grade: 3, pre: '炎角' },
    lavaCore:     { name: '溶岩の核',       fam: 'scale',   grade: 3, pre: '溶岩' },
    seaScale:     { name: '海の鱗',         fam: 'scale',   grade: 3, pre: '海鱗' },
    harpyFeather: { name: 'ハーピーの羽',   fam: 'feather', grade: 3, pre: '疾風' },
    skyCrystal:   { name: '天空の結晶',     fam: 'spirit',  grade: 4, pre: '天晶' },
    starSand:     { name: '星の砂',         fam: 'spirit',  grade: 4, pre: '星砂' },
    ruinShard:    { name: '滅びの欠片',     fam: 'fang',    grade: 5, pre: '混沌' },
    ruinCrystal:  { name: '滅びの結晶',     fam: 'scale',   grade: 5, pre: '滅晶' },
    // ボスの素材
    kingTusk:     { name: 'ゴブリン王の牙', fam: 'fang',    grade: 3, pre: '王牙', boss: true },
    dragonBone:   { name: '竜の骨',         fam: 'bone',    grade: 4, pre: '竜骨', boss: true },
    witchTear:    { name: '氷の魔女の涙',   fam: 'spirit',  grade: 4, pre: '氷涙', boss: true },
    ogreHide:     { name: 'オーガの剛皮',   fam: 'hide',    grade: 5, pre: '鬼神', boss: true },
    shadowGem:    { name: '影の結晶',       fam: 'spirit',  grade: 5, pre: '影晶', boss: true },
    giantHeart:   { name: '巨人の心臓石',   fam: 'scale',   grade: 5, pre: '巨神', boss: true },
    serpentScale: { name: '海竜の鱗',       fam: 'scale',   grade: 6, pre: '海竜', boss: true },
    angelFeather: { name: '天使の羽',       fam: 'feather', grade: 6, pre: '天翼', boss: true },
    heroBlade:    { name: '勇者の折れた剣', fam: 'bone',    grade: 6, pre: '勇者', boss: true },
    eaterEye:     { name: '星喰らいの瞳',   fam: 'spirit',  grade: 6, pre: '星喰', boss: true },
    // 第74版: 薬草（ポーションの材料）。薬草は農場で採れる。めずらしい薬草は塔で見つかる。g = 等級を上げる・n = 作れる数を増やす
    herb:          { name: '薬草',         herb: true, icon: '' },
    moonGrass:     { name: '月光草',       herb: true, icon: '', g: 1, note: '等級 +1' },
    sunPetal:      { name: '陽だまりの花', herb: true, icon: '', n: 1, note: '作れる数 +1' },
    dragonBlossom: { name: '竜血花',       herb: true, icon: '', g: 3, note: '等級 +3', floor: 30 },
    // 倉庫で合成するもの（装備の「＋α」には使わない）
    steel:        { name: '鋼塊',           made: true, icon: '' },
    orichalcum:   { name: 'オリハルコン塊', made: true, icon: '' },
    ascend:       { name: '昇級石',         made: true, icon: '' },
  };
  for (const M of Object.values(MATERIALS)) if (!M.icon) M.icon = M.fam ? MAT_FAMS[M.fam].icon : '';   // 第56版: 素材のアイコン（系統ごと。絵ができたら差しかえる）
  // 第58版: 物資・お金・素材・ポーションの絵（ユーザーが Gemini で描いた絵を tests/cut_icons.py で img/items.webp にまとめた。1 つ 96 ドット、横 8 つ）
  // 第93版: スキルの絵（ユーザーが Gemini で描いた絵を正六角形に切り抜いたもの。img/skills.webp。作り直しは tests/cut_skills.py）
  const SKILL_ICONS = {"cols":6, "rows":6, "keys":["sword", "axe", "shield", "dagger", "bow", "magic", "holy", "fist", "spear", "smith", "alchemy", "kagenui", "shippu", "kaiten", "daichi", "teppeki", "hyouka", "kaijin", "kaen", "raigeki", "akabane", "nerai", "ame", "midare", "iyashi", "seiken", "sutemi", "renda", "tsuranuki", "senpu", "chikage", "hyokajo", "kokurai", "hiyoku"]};
  const ITEM_ICONS = { cols: 8, rows: 7, keys: ["food", "wood", "stone", "ore", "silver", "mithril", "starIron", "mana", "gold", "shards", "gems", "steel", "orichalcum", "ascend", "lesser", "mid", "high", "goblinClaw", "wolfFang", "cursedCharm", "oldBone", "orcHide", "ghostMist", "snowPelt", "golemCore", "gargoyleWing", "cursedBone", "impHorn", "lavaCore", "seaScale", "harpyFeather", "skyCrystal", "starSand", "ruinShard", "ruinCrystal", "kingTusk", "dragonBone", "witchTear", "ogreHide", "shadowGem", "giantHeart", "serpentScale", "angelFeather", "heroBlade", "eaterEye", "tower", "rift", "party", "summon", "herb", "moonGrass", "sunPetal", "dragonBlossom"] };
  // 魔物 → 落とす素材
  const ENEMY_DROPS = {
    goblin: 'goblinClaw', wolf: 'wolfFang', shaman: 'cursedCharm', skeleton: 'oldBone', orc: 'orcHide', ghost: 'ghostMist', iceWolf: 'snowPelt',
    golem: 'golemCore', gargoyle: 'gargoyleWing', deathKnight: 'cursedBone', imp: 'impHorn', lavaGolem: 'lavaCore', drowned: 'seaScale', harpy: 'harpyFeather',
    sentinel: 'skyCrystal', starling: 'starSand', chaosShard: 'ruinShard', despairShard: 'ruinShard', grudgeShard: 'ruinShard',
    chaosCrystal: 'ruinCrystal', despairCrystal: 'ruinCrystal', grudgeCrystal: 'ruinCrystal',
    goblinKing: 'kingTusk', boneDragon: 'dragonBone', iceWitch: 'witchTear', ogre: 'ogreHide', shadowKnight: 'shadowGem', fireGiant: 'giantHeart',
    seaSerpent: 'serpentScale', steelAngel: 'angelFeather', fallenHero: 'heroBlade', starEater: 'eaterEye',
  };
  const DROP_RATE = 0.45;            // ふつうの魔物が素材を落とす確率（ボスは必ず 2 つ）
  // 倉庫での合成。lv = 要る倉庫のレベル
  const SYNTH = {
    ascend:     { from: { shards: 10 },                                   lv: 1, desc: '英雄の★の昇級に使う' },
    steel:      { from: { ore: 12, wood: 6 },                             lv: 1, desc: '鋼の装備に使う' },
    orichalcum: { from: { starIron: 30, ruinCrystal: 2, mana: 20 },       lv: 4, desc: 'オリハルコンの装備に使う' },
  };
  const WEAPON_UNFIT = { atk: 0.85, bonus: 0.6 };   // 合わない武器: 攻撃 ×0.85、武器の強さは 6 割。スキルは使えない
  const UNARMED_ATK = 0.6;                          // 素手: 攻撃 ×0.6。スキルは使えない
  const RARE_WEAPON_NAMES = ['古王の', '風切りの', '月影の', '紅蓮の', '霜の', '雷鳴の', '聖なる', '黒鉄の', '星詠みの', '獅子の', '竜殺しの', '夜明けの'];

  // ---------- 薬（錬金場で作る。戦闘中、英雄が自分で使う） ----------
  const POTIONS = {
    // 第54版: ポーションは初級・中級・上級の 3 つ（どれも HP を回復）。慎重な英雄は早め、勇敢な英雄は粘ってから飲む。仲間思いの英雄は倒れそうな仲間に渡す
    // 第57版: 金貨は使わない（魔力だけ）
    lesser: { name: '初級ポーション', icon: '', heal: 0.25, mana: 5,  lv: 1, desc: 'HP を 25% 回復' },
    mid:    { name: '中級ポーション', icon: '', heal: 0.45, mana: 12, lv: 3, desc: 'HP を 45% 回復' },
    high:   { name: '上級ポーション', icon: '', heal: 0.7,  mana: 30, lv: 5, desc: 'HP を 70% 回復' },
  };

  // ---------- 第5版: 才能・訓練・仲・時間 ----------
  // 能力ごとの才能（0 なし / 1 C / 2 B / 3 A / 4 S）。訓練と戦闘で伸びる量と、伸びる上限が決まる
  // 第10版: 能力値は 筋力・知能・体力・敏捷（★1 Lv1 で 10 前後。職業で上下する）
  //   筋力 = 武器の攻撃 / 知能 = 魔法・回復の強さ、技を使える間隔 / 体力 = HP・防御 / 敏捷 = 速さ・よける・会心
  const STAT_KEYS = ['str', 'int', 'vit', 'agi'];
  const STAT_NAMES = { str: '筋力', int: '知能', vit: '体力', agi: '敏捷' };
  // 第93版: 受けの得意・不得意（0 = 苦手 / 1 = ふつう / 2 = 得意）。[防ぐ, はじく, よける]
  const REACT_NAMES = { guard: '防ぐ', parry: 'はじく', dodge: 'よける' }, REACT_APT = [0.4, 1, 1.55];
  const REACT = {
    shiel: [0, 2, 2], iris: [2, 1, 0], valen: [0, 0, 0], karina: [0, 1, 2],        // 影の剣士は受け流す / 盾の騎士は動かない / 公子は受けが苦手 / 弓使いは身軽
    seres: [2, 2, 2], verna: [0, 0, 1], gard: [2, 2, 0], riina: [0, 0, 2], mireille: [2, 0, 1],
    baruk: [2, 1, 0], kai: [0, 2, 2], nono: [0, 0, 0], jin: [1, 1, 2], ema: [0, 0, 2], roran: [2, 2, 1],
    tom: [1, 1, 1], dolf: [2, 0, 0], yuna: [1, 0, 1], pico: [0, 0, 1], nez: [0, 1, 2], maro: [0, 1, 0],
  };
  const REACT_CLASS = { warrior: [2, 1, 0], swordsman: [1, 2, 1], thief: [0, 1, 2], archer: [0, 1, 2], mage: [0, 0, 1], priest: [1, 0, 1] };
  /** その英雄の受けの得意・不得意。決めていない英雄は、職業の形から id で少し変える */
  function reactApt(def) {
    if (REACT[def.id]) return REACT[def.id];
    const b = (REACT_CLASS[def.cls] || [1, 1, 1]).slice(); let h = 0;
    for (const c of String(def.id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const i = h % 3, d = (h >>> 4) % 3 - 1;
    b[i] = Math.max(0, Math.min(2, b[i] + d));
    return b;
  }
  const CLASS_ATTR = {
    warrior:   { str: 13, int: 7,  vit: 14, agi: 8 },
    swordsman: { str: 12, int: 8,  vit: 11, agi: 12 },
    thief:     { str: 10, int: 9,  vit: 8,  agi: 15 },
    archer:    { str: 11, int: 9,  vit: 9,  agi: 13 },
    mage:      { str: 6,  int: 15, vit: 8,  agi: 10 },
    priest:    { str: 7,  int: 14, vit: 11, agi: 9 },
  };
  const MAGIC_CLASSES = ['mage', 'priest'];           // 攻撃と回復に知能を使う職業
  // 術（ずっと効く。使うほど練度がたまり、下級→中級→上級→極）。武器の種類で使う術が決まる
  const ARTS = {
    sword:  { name: '剣術' }, axe: { name: '斧術' }, shield: { name: '盾術' }, dagger: { name: '短剣術' },
    bow: { name: '弓術' }, magic: { name: '魔術' }, holy: { name: '神聖術' }, fist: { name: '体術' },
    spear: { name: '槍術' },   // 第52版
    smith: { name: '鍛冶', craft: true },   // 第54版: 武器と防具を作る腕（戦いでは使わない）
    alchemy: { name: '錬金', craft: true },  // 第74版: ポーションを作る腕
  };
  const WEAPON_ART = { sword: 'sword', greatsword: 'sword', axe: 'axe', fork: 'axe', shield: 'shield', daggers: 'dagger', bow: 'bow', staff: 'magic', wand: 'magic', orb: 'magic',
    katana: 'sword', spear: 'spear', mace: 'holy', knuckle: 'fist', crossbow: 'bow', tome: 'holy' };   // 第52版: 鎚矛と聖典で神聖術、籠手で体術を磨ける
  const CLASS_ART = { warrior: 'shield', swordsman: 'sword', thief: 'dagger', archer: 'bow', mage: 'magic', priest: 'holy' };
  const ART_RANKS = [
    { name: '下級', exp: 0,    mult: 1.0 },
    { name: '中級', exp: 300,  mult: 1.08 },
    { name: '上級', exp: 1200, mult: 1.18 },
    { name: '極',   exp: 4000, mult: 1.32 },
  ];
  const ART_LEARN = 60;                                // まだ覚えていない術は、これだけ練度がたまると「下級」になる
  // 第39版: スキルのレベル。術は級（下級〜極）の中で Lv1〜10。技はランク（D〜S）と Lv1〜10
  //   Lv10 になったら、さらに修行を続ける（術: 練度・技: 使った回数）か、極限の戦いで覚醒すると、次の級・ランクへ進化する
  const SKILL_MAX_LV = 10;
  const ART_TOP_SPAN = 3000;                           // 「極」の Lv1〜10 にかかる練度
  const ART_OVER = 0.3;                                // 術: Lv10 のあと、その級の練度の 3 割を修行すると進化
  const TECH_RANKS = [
    { key: 'D', mult: 1.0,  cd: 1.0 },
    { key: 'C', mult: 1.12, cd: 0.94 },
    { key: 'B', mult: 1.26, cd: 0.88 },
    { key: 'A', mult: 1.42, cd: 0.82 },
    { key: 'S', mult: 1.62, cd: 0.75 },
  ];
  const TECH_LV_MULT = 0.03;                           // 技: Lv が 1 上がるごとに威力 +3%
  const TECH_NEED = (lv) => 2 + lv;                    // 技: 次の Lv までに使う回数
  const TECH_OVER = 25;                                // 技: Lv10 のあと、これだけ使うと進化
  const SKILL_AWAKEN = { art: 0.2, tech: 0.14 };       // 極限の戦い（HP3割以下・ボス）で Lv10 のスキルが覚醒する確率（第52版: 0.35/0.25 から下げた）
  // 第52版: スキル（術・技）の伸びをゆっくりに（長く遊べるように）。SKILL_GROWTH が全体の速さ、
  //   SKILL_TALENT はその術に使う能力の才能（— C B A S）ごとの倍率。才能 S（凄まじい才能）の英雄だけは速く伸びる
  const SKILL_GROWTH = 0.35;
  const SKILL_TALENT = [0.6, 0.8, 1, 1.4, 2.6];
  const ART_STAT = { sword: 'str', axe: 'str', shield: 'vit', spear: 'str', fist: 'str', dagger: 'agi', bow: 'agi', magic: 'int', holy: 'int', smith: 'agi', alchemy: 'int' };
  const ART_SIDE = 0.25;                               // 第52版: 近くで戦う英雄は、殴る・蹴るで体術の練度も少したまる（武器の術の 25%。訓練所でも）
  // 技（戦いの中で閃いて覚える。極限ほど閃きやすい）。art: その術の武器を持っていると使える
  const TECHS = {
    kagenui:  { name: '影縫い',   art: 'sword',  type: 'single', mult: 2.7, cd: 4, sure: true, desc: '影から踏み込む、必ず当たる重い一撃', signature: true },
    shippu:   { name: '疾風斬り', art: 'sword',  type: 'single', mult: 2.2, cd: 3, desc: '踏み込んで斬る' },
    kaiten:   { name: '回転斬り', art: 'sword',  type: 'aoe',    mult: 1.2, cd: 4, desc: 'まわりの敵をまとめて斬る' },
    daichi:   { name: '大地割り', art: 'axe',    type: 'aoe',    mult: 1.4, cd: 4, desc: '地面ごと叩き割る' },
    teppeki:  { name: '鉄壁',     art: 'shield', type: 'taunt',  cd: 5, partyDef: true, desc: '敵を引きつけ、仲間の守りも固める' },
    hyouka:   { name: '氷華の一閃', art: 'shield', type: 'single', mult: 2.4, cd: 4, partyAtk: true, desc: '凍てつく盾で打ち払い、仲間を奮い立たせる一撃', signature: true },   // 第43版: アイリスの技
    kaijin:   { name: '灰燼',     art: 'magic',  type: 'aoe',    mult: 2.3, cd: 4, desc: '詠唱のあと、黒い炎でまわりの敵をまとめて灰にする', signature: true, chant: 2.4 },        // 第70版: ヴァレンの技
    akabane:  { name: '赤羽の連射', art: 'bow',  type: 'multi',  mult: 0.8, hits: 4, cd: 3, desc: '赤い羽根の矢を、続けざまに射ちこむ', signature: true },   // 第70版: カリナの技
    midare:   { name: '乱れ突き', art: 'dagger', type: 'multi',  mult: 0.75, hits: 4, cd: 3, desc: 'すばやく何度も突く' },
    nerai:    { name: '狙い撃ち', art: 'bow',    type: 'single', mult: 2.4, cd: 3, sure: true, desc: '急所を狙って射る' },
    ame:      { name: '雨矢',     art: 'bow',    type: 'multi',  mult: 0.6, hits: 5, spread: true, cd: 4, desc: '矢の雨を降らせる' },
    kaen:     { name: '火球',     art: 'magic',  type: 'aoe',    mult: 2.1, cd: 4, desc: '詠唱のあと、燃える球が弾ける', chant: 1.2 },
    raigeki:  { name: '雷撃',     art: 'magic',  type: 'single', mult: 4.2, cd: 4, desc: '詠唱のあと、雷を落とす', chant: 1.5 },
    iyashi:   { name: '癒しの光', art: 'holy',   type: 'heal_all', mult: 2.0, cd: 5, desc: '詠唱のあと、仲間みんなの傷を癒す', chant: 1.5 },
    seiken:   { name: '聖なる槌', art: 'holy',   type: 'single', mult: 3.0, cd: 4, desc: '詠唱のあと、光の槌を振り下ろす', chant: 1.2 },
    sutemi:   { name: '捨て身',   art: 'fist',   type: 'single', mult: 2.0, cd: 4, desc: '身を投げ出して殴る' },
    // 第52版: 新しい術の技
    renda:    { name: '連打',     art: 'fist',   type: 'multi',  mult: 0.7, hits: 4, cd: 3, desc: '拳を何度も叩きこむ' },
    tsuranuki: { name: '貫き',    art: 'spear',  type: 'single', mult: 2.4, cd: 3, desc: '槍で深く突き通す' },
    senpu:    { name: '旋風槍',   art: 'spear',  type: 'aoe',    mult: 1.3, cd: 4, desc: '槍を振り回し、まわりをなぎ払う' },
  };
  // 第94版: 合成で生まれる上位スキル（その英雄だけ）。from の2つの技が、極限の戦いの中で1つになる
  Object.assign(TECHS, {
    chikage: { name: '影疾風・千影', art: 'sword', type: 'chain', mult: 0.85, hits: 5, cd: 4, sure: true, desc: '敵を宙へ打ち上げて駆け抜けざまに斬り、影の大狼を呼んで光線で薙ぎ払う。必ず当たる', signature: true, fused: 'shiel', from: ['kagenui', 'shippu'] },
    hyokajo: { name: '氷華城', art: 'shield', type: 'castle', mult: 1.8, cd: 6, partyDef: true, partyAtk: true, desc: '氷の城で仲間を守り、砕けた氷でまわりの敵を凍らせる', signature: true, fused: 'iris', from: ['hyouka', 'teppeki'] },
    kokurai: { name: '黒雷葬', art: 'magic', type: 'storm', mult: 2.9, tick: 0.93, hits: 4, cd: 5, desc: '長い詠唱のあと、黒い炎の中に、雷が落ち続ける', signature: true, chant: 2.8, fused: 'valen', from: ['kaijin', 'raigeki'] },
    hiyoku:  { name: '緋翼の天穿', art: 'bow', type: 'multi', mult: 0.5, hits: 10, spread: true, cd: 4, desc: '赤い羽根の矢が、空から広く降りそそぐ', signature: true, fused: 'karina', from: ['akabane', 'ame'] },
  });
  const FUSION = { lv: 5, hp: 0.3, chance: 0.25, step: 0.15, foes: 3 };   // 2つの技の Lv・HP の割合・起こりやすさ（外れるたびに step ずつ上がる）・囲まれている数
  const fusionOf = (heroId) => Object.keys(TECHS).find(k => TECHS[k].fused === heroId) || null;
  /** その英雄が覚えられる技か（signature はその英雄だけ） */
  const ownTech = (def, id) => { const t = TECHS[id]; return !!t && (!t.signature || def.signature === id || t.fused === def.id); };
  const MAX_TECHS = 4;
  // 閃きやすさ（1回の戦いで、1人1つまで）
  const INSPIRE = { desperate: 0.3, avenge: 0.35, boss: 0.45, surrounded: 0.08, kill: 0.01 };
  const INSPIRE_NAMES = { desperate: '窮地で敵を倒した', avenge: '仲間が倒れた直後に敵を倒した', boss: 'ボスにとどめを刺した', surrounded: '囲まれながら戦った', kill: '敵を倒した' };
  const TALENT_NAMES = ['—', 'C', 'B', 'A', 'S'];
  const TALENT_MULT = [0, 0.5, 1, 1.5, 2];
  const TALENT_CAP = [0, 0.12, 0.22, 0.36, 0.5];      // 訓練と戦闘で伸ばせる上限（基本の能力に対する割合。★で増える）
  const TALENT_TOTAL = { 1: 3, 2: 5, 3: 7 };           // 生まれのレア度ごとの才能の合計
  // 待機室の時間（現実の時間で進む）
  const TICK_MS = 60 * 1000;                           // 1回の「待機室の時間」= 現実の1分
  const OFFLINE_MAX_TICKS = 240;                       // 閉じていた間に進むのは最大4時間ぶん
  const TRAIN_GAIN = 0.0035;                           // 1回の訓練で伸びる割合（才能 B・訓練所 Lv1 のとき）
  const INJURY_TICKS = 20;                             // けがが治るまで（分）
  // 仲（-100〜100）
  const REL_COMPAT = {                                 // 性格の相性（はじめの仲に足す）
    // 第94版: 合わない性格どうしの差を小さくした（はじめから仲が悪い英雄は、ごく一部）
    loyal: { loyal: 12, brave: 4, careful: 8, whimsical: -4, caring: 10 },
    brave: { loyal: 4, brave: 8, careful: -8, whimsical: 0, caring: 5 },
    careful: { loyal: 8, brave: -8, careful: 10, whimsical: -6, caring: 8 },
    whimsical: { loyal: -4, brave: 0, careful: -6, whimsical: 6, caring: 5 },
    caring: { loyal: 10, brave: 5, careful: 8, whimsical: 5, caring: 12 },
  };
  // 第72版: サブマスター（マスターの代わりに待機室の管理を任せる英雄）。性格ごとの向き不向き（0〜1）。信頼が高いほど上手になる
  const SUB = {
    apt: {
      caring:    { mediate: 1,    nurse: 1,    work: 0.7,  food: 0.9, explore: 0.6 },
      loyal:     { mediate: 0.85, nurse: 0.7,  work: 1,    food: 0.8, explore: 0.8 },
      careful:   { mediate: 0.75, nurse: 0.8,  work: 0.9,  food: 1,   explore: 0.85 },
      brave:     { mediate: 0.6,  nurse: 0.45, work: 0.55, food: 0.5, explore: 1 },
      whimsical: { mediate: 0.45, nurse: 0.5,  work: 0.4,  food: 0.4, explore: 0.6 },
    },
    duties: { mediate: '喧嘩の仲裁', nurse: 'けが人の看病', work: '仕事の割り振り', food: '食料の管理', explore: '探索の指揮' },
    mediateBase: 0.35,   // 1分ごとの仲裁の成功しやすさ（腕 × これ ＋ 広場の Lv × 0.04）
    mediateRel: 10,      // 仲裁に成功したとき、二人の仲がよくなる量
    nurse: 0.45,         // 1分ごとに、けががもう 1 分早く治る見込み（腕 × これ）
    work: 0.12,          // 物資づくりが増える割合（腕 × これ）
    foodMinutes: 30,     // 食料が英雄全員の何分ぶんより少ないと、農場で働かせるか
    exploreEvery: 20,    // マスターが見ていないあいだ、何分ごとに探索に出すか
    exploreMax: 6,       // 1 回の留守で探索に出す回数の上限
    margin: { careful: 4, caring: 4, loyal: 3, whimsical: 2, brave: 1 },   // 探索先を選ぶとき、英雄の Lv より何 Lv 下の階にするか（慎重な英雄ほど安全な所）
  };
  const QUARREL = {
    line: -20,          // 仲がこれより悪いと喧嘩が起きる
    chance: 0.0015,     // 1分ごとの、同じ場所にいる仲の悪い二人の喧嘩の起きやすさ（仲 -50 のとき）。第94版: 0.06 から下げた
    timeoutMs: 90000,   // 仲裁しないまま、これだけたつと喧嘩がひどくなる
    murderLine: -70,    // これより仲が悪いと、殺し合いになることがある
    murderChance: 0.08,
    vent: 6,            // 第94版: 喧嘩のあとは気が晴れて、少し仲が戻る（前は -12 で、悪くなる一方だった）
    betrayLine: -70,    // 塔の中で裏切りが起きる仲
    betrayChance: 0.006,
  };
  // 第94版: 同じ場所で過ごすほど、少しずつ親しくなる。1分ごとに仲が 1 上がる見込み（親しくなるほどゆっくり）
  const BOND = {
    room: 0.25,         // 広場・宿舎
    near: 0.1,          // 訓練所や仕事場など
    good: 1.4, bad: 0.7, // 性格が合う・合わないときの倍率
    plaza: 0.15,        // 広場の Lv ごとの上乗せ
    tower: 2,           // いっしょに塔から生きて帰った（仲が悪い二人は 2 倍）
  };

  // 塔の任務（最初は不明。NPC や石碑から聞くと判明する）
  // 第34版: 区域の大地図（試作は骨の帝国だけ）。req はその前の区域を抜けた階数
  const REGIONS = {
    necro: { zone: 1, req: 10, caches: 14 },          // 第42版: 時間制限なし（好きなときに「帰還」）
  };
  // 第35版: 拠点（潰した巣のかがり火）に建てる守り。Lv1〜3
  const REGION_BUILD = {
    fence: { name: '柵', icon: '', desc: 'かがり火の耐久を上げ、受けるダメージを減らす', cost: [null, { wood: 15, stone: 10 }, { wood: 30, stone: 25 }, { wood: 50, stone: 45 }] },
    tower: { name: '見張り台', icon: '', desc: '近づいた敵に矢を射る', cost: [null, { wood: 20, ore: 8 }, { wood: 35, ore: 18 }, { wood: 55, ore: 32, mana: 3 }] },
    trap:  { name: '罠', icon: '', desc: '拠点に近づいた敵に、一度だけ傷を負わせる', cost: [null, { wood: 8, ore: 12 }, { wood: 16, ore: 24 }, { wood: 28, ore: 40, mana: 2 }] },
  };
  const MISSIONS = {
    hunt:    { name: '討伐', desc: '魔物の巣をすべて潰せ' },
    relic:   { name: '回収', desc: '散らばった{item}を3つ集めよ' },
    escort:  { name: '護衛', desc: '{who}を出口まで連れて行け' },
    explore: { name: '探索', desc: '隠された出口を見つけ出せ' },
    survive: { name: '生存', desc: '押し寄せる魔物から90秒耐え抜け' },
    boss:    { name: '主の討伐', desc: 'この階の主を倒せ' },
    // 第49版: 新しい任務
    rescue:  { name: '救出', desc: '捕まっている{who}を3人助け出せ' },
    purify:  { name: '浄化', desc: '{what}を3つ清めよ（そばで祈る）' },
    elite:   { name: '精鋭の討伐', desc: '「{name}」を倒せ' },
    thief:   { name: '奪還', desc: '{item}を持って逃げる「{name}」を捕まえろ' },
    defend:  { name: '防衛', desc: '{ward}の城壁と砦を、魔物の群れから守りぬけ（75秒）' },
    region:  { name: '大地図の探索', desc: '霧を晴らし、魔物の巣を潰し、物資を持ち帰れ' },
  };
  // 第6版: 任務の手掛かり。調べた手掛かりの点数が CLUE_NEED に届くと、任務が判明する
  const CLUES = {
    tracks: { name: '足跡',         pts: 1, verb: '足跡を見つけた',         hint: 0 },
    note:   { name: '書き置き',     pts: 1, verb: '書き置きを拾った',       hint: 1 },
    corpse: { name: '冒険者の亡骸', pts: 1, verb: '冒険者の亡骸を調べた',   hint: 2 },
    mural:  { name: '壁画',         pts: 2, verb: '壁画を読み解いた',       hint: 3 },
    stele:  { name: '石碑',         pts: 2, verb: '石碑を調べた',           hint: 3 },
    npc:    { name: '人影',         pts: 2, verb: '{npc}から話を聞いた',   hint: 3 },
  };
  const CLUE_NEED = 2;
  const CLUE_HINTS = {
    hunt:    ['魔物の群れの足跡が、いくつもの巣へ続いている', '「巣を潰さないかぎり、扉は開かない」と書いてある', '巣から出てきた魔物に襲われたらしい'],
    relic:   ['光るかけらが落ちている。ほかにもありそうだ', '「遺物を3つ集めた者に扉は開く」と書いてある', '遺物のかけらを握りしめたまま倒れている'],
    escort:  ['小さな足跡が、助けを求めるように奥へ続いている', '「誰か、わたしをここから連れ出して」と書いてある', '生存者をかばって倒れたらしい'],
    explore: ['足跡が壁の前で消えている。隠された道がある', '「出口は隠されている。歩いて探せ」と書いてある', '地図の切れはしに、隠された出口の印がある'],
    survive: ['大群が通った跡がある。ここで迎え撃つしかない', '「魔物の波を耐えた者だけが進める」と書いてある', '魔物の大群に飲まれたらしい'],
    boss:    ['巨大な足跡がある。この階の主のものだ', '「主を倒せ。それが扉の鍵」と書いてある', '巨大な爪の跡が残っている'],
    rescue:  ['縄の切れはしが落ちている。だれかが連れて行かれた', '「仲間が捕まった。助けて」と書いてある', '捕まった仲間を助けに来て、力尽きたらしい'],
    purify:  ['黒いしみが床に広がっている。呪いの出どころがある', '「穢れを清めよ。祈れば消える」と書いてある', '呪いに当てられて倒れたらしい'],
    elite:   ['ひときわ大きな足跡がある。手強いやつがいる', '「あいつにだけは近づくな」と書いてある', '一撃で倒されたらしい。強い魔物の仕業だ'],
    defend:  ['城壁に、魔物の爪あとがいくつもある', '「門を閉じろ。砦が落ちたら終わりだ」と書いてある', '城壁の上で、最後まで戦っていたらしい'],
    thief:   ['小さな足跡が、あちこちへ走り回っている', '「大事なものを盗まれた。取り返して」と書いてある', '盗っ人を追いかけて倒れたらしい'],
  };
  // 第49版: 任務の説明の {item} {who} {what} {name} を埋める（名前がないときのふつうの言い方）
  const MISSION_NAMES = { item: '遺物', who: '取り残された生存者', what: '呪いの祭壇', name: '手強い魔物', ward: '見張りの砦' };
  function missionDesc(kind, names) {
    const m = MISSIONS[kind];
    if (!m) return '';
    const n = Object.assign({}, MISSION_NAMES, names || {});
    if (kind === 'defend' && n.town) return `${n.ward}の中へ転送される。2分の準備（英雄の配置・柵と罠）のあと、南の門に魔物の群れが押し寄せる。門から打って出て全6波を退け、神殿の${n.treasure || '宝'}を守りぬけ`;   // 第57版: 町の防衛。第62版: 準備と打って出る形に
    if (kind === 'defend' && n.castle) return `${n.ward}の中へ転送される。南の門から押し寄せる魔物の群れから、${n.lord || '城主'}を守りぬけ（75秒）`;   // 第50版: 城の防衛
    return m.desc.replace(/\{(item|who|what|name|ward)\}/g, (_, k) => n[k]);
  }
  const STORY_API = (typeof module !== 'undefined' && module.exports) ? require('./story.js') : root.GameStory;
  const NPCS = [
    { name: '生き残りの兵士', kind: 'npc' }, { name: '迷子の子ども', kind: 'npc' }, { name: '旅の商人', kind: 'npc' },
    { name: '亡霊の騎士', kind: 'npc' }, { name: '年老いた巡礼者', kind: 'npc' }, { name: '石碑', kind: 'stele' },
  ];

  // 待機室（滅んだ世界）の名前: カタカナ5文字ほど
  const WORLD_HEADS = ['ニブル', 'ヴァル', 'アス', 'ミズ', 'エル', 'グラ', 'ノル', 'ザル', 'セフィ', 'リュ', 'カル', 'オル', 'ティア', 'ルミ', 'ゼノ', 'アル', 'イス', 'ヘル'];
  const WORLD_TAILS = ['ヘイム', 'ガルド', 'ディア', 'ローグ', 'ネリア', 'ドール', 'ゼリア', 'フェン', 'リオン', 'トリス', 'グラム', 'ヴェイン', 'ナリス', 'メリア'];

  // ---------- 戦闘中の命令 ----------
  const ORDERS = {
    target: { name: '狙え', icon: '' },
    skill:  { name: 'スキル', icon: '' },
    guard:  { name: '守れ', icon: '' },
    move:   { name: 'ここへ', icon: '' },
    flee:   { name: '逃げろ', icon: '' },
  };

  const data = {
    ABYSS, AWAKEN, CLASSES, STARS, MAX_STAR, PERSONALITIES, TRUST_TIERS, TRAITS, MAX_TRAIT_LV, HEROES, STARTER_HEROES, ENEMIES, FLOORS,
    TACTICS, DEFAULT_TACTICS, GACHA, FAREWELL_SHARDS, PARTY_SIZE, START_GEMS, START_GOLD,
    ZONES, FLOORS_PER_ZONE, WORLD_NAME, LANDS, STATUS, ACTIONS, PROPOSALS, BATTLE_PROPOSALS,
    DOCK_MULT, DOCK_TRIES, DIFFICULTIES, BUILDINGS, BUILDING_ORDER, BUILDING_MAX, BUILD_COST, BUILD_REQ, DORM_CAP, TRAINING_SHARE, GATE_RATE3,
    PLAZA_CHANCE, PLAZA_MAX, POTION_CAP, TACTIC_UNLOCK, CMD_COST, BASE_NAMES, EQUIP_TIERS, EQUIP_KINDS, POTIONS, ORDERS,
    WEAPONS, WEAPON_ORDER, WEAPON_NOTES, ARMORS, ARMOR_ORDER, WEAPON_TIERS, WEAPON_UNFIT, UNARMED_ATK, RARE_WEAPON_NAMES,
    FORGE_NEED, ARMOR_NEED, GRADES, GRADE_MAX, GRADE_BASE_W, GRADE_BASE_A, Q_OFF, GRADE_EXTRA, CRAFT_DIFF, CRAFT_PHASES, FORGE_METHODS, FORGE_METHOD_ORDER, POTION_ORDER, POTION_HERB, POTION_BASE_G, POTION_G_STEP, ALCH_EXP, HERB_FARM, HERB_FIND, FORGE_SKILL, SMITH_EXP, MAT_FAMS, MATERIALS, ITEM_ICONS, ENEMY_DROPS, CLIFF_FLOORS, GATE_FLOORS, DROP_RATE, SYNTH, MINE_GEMS,
    ROSTER, HANDMADE_ONLY, GACHA_MATERIAL,
    CLASS_ATTR, REACT_NAMES, REACT_APT, reactApt, MAGIC_CLASSES, ARTS, WEAPON_ART, CLASS_ART, ART_RANKS, ART_LEARN, SKILL_MAX_LV, ART_TOP_SPAN, ART_OVER, TECH_RANKS, TECH_LV_MULT, TECH_NEED, TECH_OVER, SKILL_AWAKEN, SKILL_GROWTH, SKILL_TALENT, ART_STAT, ART_SIDE, TECHS, FUSION, fusionOf, ownTech, MAX_TECHS, INSPIRE, INSPIRE_NAMES,
    STAT_KEYS, STAT_NAMES, TALENT_NAMES, TALENT_MULT, TALENT_CAP, TALENT_TOTAL, TICK_MS, OFFLINE_MAX_TICKS, TRAIN_GAIN, INJURY_TICKS,
    REL_COMPAT, QUARREL, BOND, SUB, MISSIONS, REGIONS, REGION_BUILD, NPCS, WORLD_HEADS, WORLD_TAILS,
    PROD_BUILDINGS, BUILD_RES, RESOURCES, RES_KEYS, START_RES, PRODUCTION, FOOD_PER_HERO, RATION_PER_HERO,
    FORT, FORT_COST, FORT_REQ, RES_CAP, WALL_RADIUS, DAILY, DAY_NAMES, DAILY_TIERS, DAILY_TRIES, CLUES, CLUE_NEED, CLUE_HINTS,
    /** 第74版: 装備の等級（0〜17）。g があればそれ、なければ鉱石のもとの等級 ＋ 前の出来ばえのずれ */
    itemGrade(it, kind) {
      if (!it) return 0;
      if (it.g != null) return Math.max(0, Math.min(GRADE_MAX, Math.round(it.g)));
      const base = (kind === 'armor' ? GRADE_BASE_A : GRADE_BASE_W)[it.tier] || 0;
      return Math.max(0, Math.min(GRADE_MAX, base + (it.q != null ? (Q_OFF[it.q] || 0) : 0)));
    },
    // 第120版: S級の特別な名前
    ALLOY_MAX, ALLOY_ORE, ALLOYS, cleanAlloy, alloyOf, S_RULE, FORGE_EVAL, FORGE_HITS, EPI_G, EPI_MAT, EPI_FORM, EPI_RANK, EPI_HEAD, EPI_TAIL, KANA_HEAD, KANA_FORM, KANA_ALL, makeEpithet, epiValid,
    isNamed(it) { return !!it && !!it.epi && data.itemGrade(it, epiKind(it)) >= EPI_G; },
    /** S級の名前の中身 { rank: '霊剣', name: '狼哭', read: 'ろうこく', title: S+ だけの二つ名, full: '霊剣「狼哭」' }。S級でなければ null */
    epithet(it) {
      if (!data.isNamed(it)) return null;
      const g = data.itemGrade(it, epiKind(it)), c = [...it.epi], gen = c.slice(2).join(''), rank = (EPI_RANK[it.type] || EPI_RANK[epiKind(it) === 'armor' ? 'mail' : 'sword'])[g - EPI_G];
      const T = EPI_TITLE[epiFam(it)];
      return { rank, name: it.epi, kana: epiKana(it.epi), read: epiKana(it.epi) ? '' : EPI_HEAD[c[0]] + EPI_TAIL[c[1]] + (gen ? { 二: 'に', 三: 'さん', 四: 'よん', 五: 'ご', 六: 'ろく', 七: 'なな', 八: 'はち', 九: 'きゅう' }[gen[0]] + 'だい' : ''),
        title: g >= GRADE_MAX ? T[epiHash(it.epi) % T.length] : '', full: rank + '「' + it.epi + '」' };
    },
    /** 装備の説明（1〜3 文の配列）。どの等級にも付き、S級は言い伝えの文になる */
    itemDesc(it) {
      if (!it) return [];
      const kind = epiKind(it), armor = kind === 'armor', W = armor ? ARMORS[it.type] || ARMORS.mail : WEAPONS[it.type], M = it.mat && MATERIALS[it.mat];
      const ore = (armor ? EQUIP_TIERS : WEAPON_TIERS)[it.tier].name, how = { cast: '型に流して作った', fold: '幾度も折り返して鍛えた', magic: '魔力を込めて鍛えた' }[it.method] || (it.tier ? '鍛えた' : '削り出した'), mix = cleanAlloy(it.tier, it.alloy);
      const made = `${it.smith ? it.smith + 'が、' : ''}${ore}${mix ? 'に' + mix.map(t => WEAPON_TIERS[t].name).join('と') + 'を混ぜ、' : ''}${M && M.fam ? (mix ? '' : 'に') + M.name + 'を合わせ、' : it.tier ? 'を' : 'から'}${how}${W.name}。`;
      if (!data.isNamed(it)) return [(armor ? W.note : WEAPON_NOTES[it.type]).replace(/。?$/, '。'), made];
      const L = EPI_LORE[epiFam(it)][kind];
      return [L[epiHash(it.epi) % L.length], made];
    },
    gradeAtk: (g) => lerpT(GRADE_ATK, g),
    gradeArmor: (g) => ({ def: lerpT(GRADE_DEF, g), hp: lerpT(GRADE_HP, g) }),
    potionHeal: (key, g) => { const P = POTIONS[key] || POTIONS.lesser; return P.heal * (1 + POTION_G_STEP * ((g == null ? POTION_BASE_G[key] : g) - POTION_BASE_G[key])); },
    zoneOfFloor: (fi) => ZONES[Math.floor(fi / FLOORS_PER_ZONE)],
    /** 第58版: 物資・素材・ポーションの絵の HTML（img/items.webp の 1 マス。css の i.ii）。絵がないキーは '' */
    skillIcon: (k) => { const F = TECHS[k] && TECHS[k].fused && !SKILL_ICONS.keys.includes(k) ? TECHS[k].from : null; if (F) return `<i class="si si-fused" aria-hidden="true">${F.map(x => data.skillIcon(x)).join('')}</i>`; const i = SKILL_ICONS.keys.indexOf(k), c = SKILL_ICONS.cols, r = SKILL_ICONS.rows; return i < 0 ? '' : `<i class="si" style="background-position:${(i % c) / (c - 1) * 100}% ${Math.floor(i / c) / (r - 1) * 100}%" aria-hidden="true"></i>`; },
    itemIcon: (k) => { const i = ITEM_ICONS.keys.indexOf(k); if (i < 0) return ''; const c = ITEM_ICONS.cols, r = ITEM_ICONS.rows; return `<i class="ii" style="background-position:${(i % c) / (c - 1) * 100}% ${Math.floor(i / c) / (r - 1) * 100}%" aria-hidden="true"></i>`; },
    MISSION_NAMES, missionDesc, STORY: STORY_API.STORY, floorStory: STORY_API.floorStory, clueNeedAt: STORY_API.clueNeedAt,
    heroById: Object.fromEntries(HEROES.concat(ROSTER).map(h => [h.id, h])),
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = data;
  else root.GameData = data;
})(typeof window !== 'undefined' ? window : globalThis);
