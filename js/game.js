/* 星喚の塔 — 進行データ（保存・ガチャ・育成・昇級・信頼度・特性・永久ロスト・報酬） */
(function (root) {
  'use strict';
  const isNode = typeof module !== 'undefined' && module.exports;
  const D = isNode ? require('./data.js') : root.GameData;
  const E = isNode ? require('./battle.js') : root.BattleEngine;
  const HG = isNode ? require('./herogen.js') : root.HeroGen;

  const SAVE_KEY = 'seikan-tower-save-v1';
  const VERSION = 11;   // 第74版: 等級・薬草・ポーションの等級   // 第54版: 素材・鍛冶・ポーション・倉庫

  function expToNext(lv) { return 30 + 25 * (lv - 1); }
  const isBossFloor = (fi) => (fi + 1) % D.FLOORS_PER_ZONE === 0;
  function floorExp(fi) { return 40 + 9 * (fi + 1); }
  // 第34版: 見た場所（0/1 の並び）を小さく保存する
  const b64enc = (u8) => (typeof Buffer !== 'undefined' ? Buffer.from(u8).toString('base64') : btoa(Array.from(u8, c => String.fromCharCode(c)).join('')));
  const b64dec = (str) => (typeof Buffer !== 'undefined' ? new Uint8Array(Buffer.from(str, 'base64')) : Uint8Array.from(atob(str), c => c.charCodeAt(0)));
  function packBits(arr) { const out = new Uint8Array(Math.ceil(arr.length / 8) + 4); new DataView(out.buffer).setUint32(0, arr.length); for (let i = 0; i < arr.length; i++) if (arr[i]) out[4 + (i >> 3)] |= 1 << (i & 7); return b64enc(out); }
  function unpackBits(str) { if (!str) return null; try { const b = b64dec(str); const n = new DataView(b.buffer, b.byteOffset).getUint32(0); const out = new Uint8Array(n); for (let i = 0; i < n; i++) out[i] = (b[4 + (i >> 3)] >> (i & 7)) & 1; return out; } catch (e) { return null; } }
  function floorGold(fi) { return 50 + 12 * (fi + 1); }
  function firstClearGems(fi) { return isBossFloor(fi) ? 800 : 100; }
  function firstClearShards(fi) { return 4 + Math.floor(0.6 * (fi + 1)) + (isBossFloor(fi) ? 30 : 0); }
  function repeatShards(fi) { return 1 + Math.floor((fi + 1) / 10); }
  function traitSlots(star) { return 1 + (star >= 3 ? 1 : 0) + (star >= 5 ? 1 : 0); }
  const clampTrust = (t) => Math.max(0, Math.min(100, Math.round(t)));

  function randomTrait(rng, exclude) {
    const keys = Object.keys(D.TRAITS).filter(k => !(exclude || []).includes(k));
    return keys[Math.floor(rng() * keys.length)];
  }

  function newOwned(id, rng) {
    rng = rng || Math.random;
    const def = D.heroById[id];
    const traits = [];
    const star0 = Math.min(D.MAX_STAR, Math.max(1, def.rarity || 1));   // 第18版: レア度の★で仲間になる（シエルは★3）
    for (let i = 0; i < traitSlots(star0); i++) traits.push({ id: randomTrait(rng, traits.map(t => t.id)), lv: 1 });
    const arts = {}; arts[D.CLASS_ART[def.cls]] = 0;     // 第10版: はじめは職業の術が「下級」
    return { lv: 1, exp: 0, star: star0, trust: D.PERSONALITIES[def.pers].trust, traits, equip: { armor: 0, armorType: 'mail' },
      arts, artProgress: {}, techs: [], techLv: {}, artOver: {},   // 術（練度）・まだ覚えていない術の練度・技・第39版: 技のランクとレベル・術の進化の目盛り
      weapon: null, starter: false,                 // 第7版: 召喚したときは素手。はじめの1本はもらえる
      bonus: { str: 0, int: 0, vit: 0, agi: 0 }, injured: 0, activity: 'wander', work: null, joined: Date.now(),
      awakened: false, effort: 0, understood: false };   // 第16版: 覚醒・★6 になってからの努力・マスターの理解
  }

  function rollDifficulty(rng) {
    rng = rng || Math.random;
    const list = Object.entries(D.DIFFICULTIES);
    let r = rng() * list.reduce((a, [, d]) => a + d.weight, 0);
    for (const [k, d] of list) { r -= d.weight; if (r < 0) return k; }
    return 'normal';
  }
  function randomBaseName(rng) { return HG.worldName(rng); }
  /** 現実の日付（その日の曜日のダンジョンの回数を数える） */
  function dayKey(now) { const d = new Date(now || Date.now()); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  /** 費用の表（{ gold, wood, ore, mana, food }）を「🪙300 🪵40」の形にする */
  function costText(cost) {
    if (!cost) return '';
    const out = [];
    if (cost.gold) out.push('金貨' + cost.gold);
    if (cost.shards) out.push('星のかけら' + cost.shards);
    for (const k of D.RES_KEYS) if (cost[k]) out.push(D.RESOURCES[k].name + cost[k]);
    for (const k of Object.keys(D.MATERIALS)) if (cost[k]) out.push(D.MATERIALS[k].name + '×' + cost[k]);   // 第54版: 素材・昇級石
    return out.join('・');
  }
  const ORE_KEYS = ['ore', 'silver', 'mithril', 'starIron', 'steel', 'orichalcum'];   // 第74版: 鍛冶の方法で量が変わる鉱石
  const relKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
  // ---------- 第54版: 装備の名前（素材から自動で作る） ----------
  const WEAPON_SHORT = { sword: '剣', greatsword: '大剣', katana: '刀', axe: '斧', spear: '槍', shield: '盾剣', mace: '鎚矛', daggers: '双短剣', knuckle: '籠手', bow: '弓',
    crossbow: '弩', staff: '杖', wand: 'ワンド', orb: '宝玉', tome: '聖典', fork: 'フォーク' };
  const ARMOR_SHORT = { mail: '鎧', plate: '重鎧', leather: '革鎧', robe: 'ローブ' };
  /** 「狼牙の鋼剣」「良質・霊霧のミスリルローブ」のような名前。mat = 魔物の素材（なければ素材だけ）、q = 質 */
  function equipName(kind, type, tier, mat, q, alloy) {
    const A = D.alloyOf(tier, alloy), tierName = A ? A.name : kind === 'weapon' ? D.WEAPON_TIERS[tier].name : D.EQUIP_TIERS[tier].name;
    const body = tierName + (kind === 'weapon' ? WEAPON_SHORT[type] || '' : ARMOR_SHORT[type] || '鎧');
    const m = mat && D.MATERIALS[mat] && D.MATERIALS[mat].pre;
    return (m ? m + 'の' : '') + body;   // 第74版: 等級は名前に入れず、印で見せる
  }
  /** 魔物の素材の効き目（素材の系統 × 質）。q は装備の質 */
  function matFx(mat) {
    const M = D.MATERIALS[mat];
    if (!M || !M.fam) return null;
    const fx = {};
    for (const [k, v] of Object.entries(D.MAT_FAMS[M.fam].fx)) fx[k] = Math.round(v * M.grade * 1000) / 1000;
    return fx;
  }
  /** 保存してあった効き目を確かめる */
  function cleanFx(fx) {
    if (!fx || typeof fx !== 'object') return null;
    const out = {};
    for (const k of ['atk', 'hp', 'def', 'spd', 'crit', 'cd']) if (Number(fx[k])) out[k] = Math.max(0, Math.min(0.3, Number(fx[k])));
    return Object.keys(out).length ? out : null;
  }
  /** 英雄の定義を登録する（自動で作った英雄も D.heroById から引けるようにする） */
  function registerDef(def) { D.heroById[def.id] = def; if (!def.talents) def.talents = HG.talentsFor(def); return def; }
  for (const h of D.HEROES) registerDef(h);
  function startBuildings() {
    const b = {};
    for (const k of D.BUILDING_ORDER) b[k] = D.BUILDINGS[k].start;
    return b;
  }

  function newState() {
    const heroes = {};
    const heroDefs = {};
    const usedNames = D.HEROES.map(h => h.name);
    const used = new Set(usedNames);
    const starters = [];
    const handmade = D.HANDMADE_ONLY && D.ROSTER.length > 0;
    if (handmade) {
      // 第11版: はじめは英雄がいない。最初の召喚（無料）で英雄を手に入れる
    } else ['warrior', 'priest', 'swordsman'].forEach((cls, i) => {
      const def = registerDef(HG.generate(Math.random, 1, used, i + 1, cls));
      used.add(def.name); usedNames.push(def.name);
      heroDefs[def.id] = def;
      heroes[def.id] = newOwned(def.id);
      heroes[def.id].trust += 10;                  // 最初からいる仲間は少しだけ信頼している
      starters.push(def.id);
    });
    const rel = {};
    for (let i = 0; i < starters.length; i++) for (let j = i + 1; j < starters.length; j++) rel[relKey(starters[i], starters[j])] = 15;
    return {
      v: VERSION,
      gems: D.START_GEMS,
      gold: D.START_GOLD,
      shards: 0,
      heroes,
      party: starters.concat([null, null, null, null]).slice(0, D.PARTY_SIZE),
      leader: starters[0] || null,                  // 第9版: パーティーのリーダー
      freePull: handmade,                           // 第11版: 最初の召喚は無料
      rows: {},
      tactics: Object.assign({}, D.DEFAULT_TACTICS),
      cleared: 0,
      pity: 0,
      speed: 1,
      seenIntro: false,
      seenDeathWarning: false,
      fallen: [],                                   // 慰霊碑: 倒れた英雄の記録
      stats: { pulls: 0, battles: 0, wins: 0, lost: 0, promotions: 0, farewells: 0, commands: 0 },
      difficulty: rollDifficulty(),                 // 世界の難易度（始めたときにランダムで決まる）
      base: { name: randomBaseName(), buildings: startBuildings() },
      heroTactics: {},                              // 英雄ごとの「狙う敵」（戦略室 Lv5）
      proposals: [],                                // 英雄からの提案（待機所）
      items: [],                                    // 鍛冶場にある装備 [{ uid, kind, tier }]
      potions: { lesser: 0, mid: 0, high: 0 }, potionG: { lesser: [], mid: [], high: [] },   // 第74版: ポーションの等級（強い順）
           // 錬金場で作ったポーション（第54版: 初級・中級・上級）
      mats: { herb: 6 },                            // 第74版: 薬草も。第54版: 魔物の素材と、倉庫で合成したもの（鋼塊・オリハルコン塊・昇級石）
      nextUid: 1,
      worldSaved: false,
      // 第5版
      heroDefs,                                     // 自動で作った英雄の定義（id → 定義）
      usedNames,                                    // 一度でも出た名前（同じ英雄は二度と出ない）
      everSummoned: handmade ? starters.slice() : [],   // 一度でも出た特別な英雄（第9版: 手作りの英雄）
      serial: 4,
      rel, relV: 94,                                // 英雄どうしの仲（"a|b" → -100〜100）
      quarrels: [],                                 // 喧嘩 [{ id, a, b, at }]
      clock: { last: Date.now(), ticks: 0 },        // 待機室の時間
      log: [],                                      // 待機室で起きたこと
      seed: 1 + Math.floor(Math.random() * 99999),  // 塔のマップの種
      // 第6版
      res: Object.assign({}, D.START_RES),          // 物資（食料・木材と石材・鉱石・魔石）
      fort: { wall: 1, tower: 0 },                  // 陣地（城壁・見張り塔）
      daily: { day: '', tries: 0 },                 // 曜日のダンジョンに入った回数（その日の分）
      refund: {},                                   // 第89版: 返ってくる物資（倉庫に空きができると届く）
      regions: {},                                  // 第34版: 区域の大地図の進み具合 { key: { seed, explored(base64), cleared, taken, runs, pct } }
      hungry: false,                                // 食料が尽きている
      sub: { id: null, explore: false, target: 'tower', since: 0, away: 0, report: null },   // 第72版: サブマスター（待機室の管理を任せる英雄）
    };
  }

  function int(v, d) { const n = Math.floor(Number(v)); return Number.isFinite(n) ? n : d; }
  function num2(v) { const n = Math.round(Number(v) * 100) / 100; return Number.isFinite(n) ? n : 0; }   // 第52版: 技の使った回数は小数も残す（伸びをゆっくりにしたため）
  function initialRel(a, b, rng) {
    const da = D.heroById[a], db = D.heroById[b];
    const base = (D.REL_COMPAT[da.pers] || {})[db.pers] || 0;
    return Math.round(base + (rng() - 0.5) * 30 + (da.land && da.land === db.land ? 10 : 0));
  }

  /** 第120版: S級の特別な名前（銘）を残す。S級でなくなった物・おかしな名前は残さない */
  function keepEpi(out, from, kind) { if (D.epiValid(from.epi) && D.itemGrade(out, kind) >= D.EPI_G) out.epi = from.epi; }
  /** 第120版: S級なのに名前のない武器と防具に、特別な名前を付ける（倉庫の物も、英雄が持っている物も。前の版で作った物にも付く） */
  function nameRares(s) {
    const used = new Set(), todo = [];
    const see = (it, set, seed) => { if (it.epi && !used.has(it.epi)) used.add(it.epi); else if (D.itemGrade(it, it.kind) >= D.EPI_G) todo.push([it, set, seed]); };
    for (const it of s.items) see(it, n => { it.epi = n; }, 'i' + it.uid);
    for (const [id, h] of Object.entries(s.heroes)) {
      if (h.weapon) see(h.weapon, n => { h.weapon.epi = n; }, 'w' + id);
      if (h.equip.armor) see(armorItemOf(h.equip, 0), n => { h.equip.armorEpi = n; }, 'a' + id);
    }
    for (const [it, set, seed] of todo) { const n = D.makeEpithet(it, used, seed + it.type + (it.mat || '')); used.add(n); set(n); }
  }
  /** 武器（持ち物）を整える。おかしいものは null */
  function cleanWeapon(w) {
    if (!w || typeof w !== 'object' || !D.WEAPONS[w.type]) return null;
    const out = { type: w.type, tier: Math.max(0, Math.min(D.WEAPON_TIERS.length - 1, int(w.tier, 0))) };
    if (typeof w.name === 'string' && w.name) out.name = w.name.slice(0, 24);
    if (w.bonus) out.bonus = Math.max(0, Math.min(0.3, Number(w.bonus) || 0));
    if (w.q != null && D.Q_OFF[int(w.q, 1)] != null) out.q = int(w.q, 1);    // 第54版: 質（第72版までの出来ばえ）・魔物の素材・効き目・作った英雄
    if (w.g != null) out.g = Math.max(0, Math.min(D.GRADE_MAX, int(w.g, 0)));   // 第74版: 等級
    if (D.FORGE_METHODS[w.method]) out.method = w.method;
    if (typeof w.mat === 'string' && D.MATERIALS[w.mat]) out.mat = w.mat;
    const al = D.cleanAlloy(out.tier, w.alloy); if (al) out.alloy = al;   // 第120版: 混ぜた鉱石
    const fx = cleanFx(w.fx); if (fx) out.fx = fx;
    if (typeof w.smith === 'string') out.smith = w.smith.slice(0, 24);
    keepEpi(out, w, 'weapon');
    return out;
  }
  /** その職業に合う武器の種類（はじめの1本に選べるもの） */
  function fitTypes(cls) { const a = D.WEAPON_ORDER.filter(t => D.WEAPONS[t].classes.includes(cls)); return a.filter(t => !NEW_WEAPONS.has(t)).concat(a.filter(t => NEW_WEAPONS.has(t))); }
  const NEW_WEAPONS = new Set(['katana', 'spear', 'mace', 'knuckle', 'crossbow', 'tome']);   // 第52版で足した武器（はじめの1本や提案では、前からある種類を先に選ぶ）
  /** 第52版: 防具の種類（なければ鎧） */
  const armorType = (t) => (D.ARMORS[t] ? t : 'mail');
  /** 第52版: その職業に向いている防具の種類 */
  const armorFor = (cls) => D.ARMOR_ORDER.find(k => D.ARMORS[k].fits.includes(cls)) || 'mail';
  /** 第54版: 倉庫の防具（質・素材・名前つき） */
  function cleanArmor(it, uid) {
    const t = int(it.tier, 0);
    if (t < 1 || t > 5) return null;
    const out = { uid, kind: 'armor', tier: t, type: armorType(it.type) };
    if (it.q != null && D.Q_OFF[int(it.q, 1)] != null) out.q = int(it.q, 1);
    if (it.g != null) out.g = Math.max(0, Math.min(D.GRADE_MAX, int(it.g, 0)));
    if (D.FORGE_METHODS[it.method]) out.method = it.method;
    if (typeof it.mat === 'string' && D.MATERIALS[it.mat]) out.mat = it.mat;
    const al = D.cleanAlloy(t, it.alloy); if (al) out.alloy = al;
    const fx = cleanFx(it.fx); if (fx) out.fx = fx;
    if (typeof it.name === 'string' && it.name) out.name = it.name.slice(0, 30);
    if (typeof it.smith === 'string') out.smith = it.smith.slice(0, 24);   // 第120版: 防具も作り手を残す（説明に出す）
    keepEpi(out, it, 'armor');
    return out;
  }
  /** 英雄が着ている防具 → 倉庫の防具 */
  const armorItemOf = (eq, uid) => cleanArmor({ tier: eq.armor, type: eq.armorType, q: eq.armorQ, g: eq.armorG, method: eq.armorMethod, mat: eq.armorMat, alloy: eq.armorAlloy, fx: eq.armorFx, name: eq.armorName, smith: eq.armorSmith, epi: eq.armorEpi }, uid);

  function sanitizeOwned(id, h, version) {
    const def = D.heroById[id];
    const out = newOwned(id);
    const b = (h.bonus && typeof h.bonus === 'object') ? h.bonus : {};
    const OLD = { str: 'atk', int: 'atk', vit: 'hp', agi: 'spd' };   // 第9版までの能力（体力・攻撃・防御・速さ）から
    for (const k of D.STAT_KEYS) out.bonus[k] = Math.max(0, Math.min(1, Number(b[k] != null ? b[k] : b[OLD[k]]) || 0));
    const arts = (h.arts && typeof h.arts === 'object') ? h.arts : {};
    out.arts = {};
    for (const [k, v] of Object.entries(arts)) if (D.ARTS[k]) out.arts[k] = Math.max(0, Math.min(99999, int(v, 0)));
    if (!Object.keys(out.arts).length) out.arts[D.CLASS_ART[def.cls]] = 0;
    const ap = (h.artProgress && typeof h.artProgress === 'object') ? h.artProgress : {};
    out.artProgress = {};
    for (const [k, v] of Object.entries(ap)) if (D.ARTS[k] && out.arts[k] == null) out.artProgress[k] = Math.max(0, Math.min(D.ART_LEARN, int(v, 0)));
    out.techs = Array.isArray(h.techs) ? [...new Set(h.techs.filter(id => D.ownTech(def, id)))].slice(0, D.MAX_TECHS) : [];
    // 第39版: 技のランクとレベル・術の進化の目盛り
    if (h.fuseTry > 0) out.fuseTry = Math.min(20, int(h.fuseTry, 0));   // 第94版: 合成が起きそうで起きなかった回数
    out.techLv = {};
    const tl = (h.techLv && typeof h.techLv === 'object') ? h.techLv : {};
    for (const t of out.techs) if (tl[t]) out.techLv[t] = { r: Math.max(0, Math.min(D.TECH_RANKS.length - 1, int(tl[t].r, 0))), lv: Math.max(1, Math.min(D.SKILL_MAX_LV, int(tl[t].lv, 1))), xp: Math.max(0, num2(tl[t].xp)), over: Math.max(0, num2(tl[t].over)) };
    out.artOver = {};
    const ao = (h.artOver && typeof h.artOver === 'object') ? h.artOver : {};
    for (const [k, v] of Object.entries(ao)) if (out.arts[k] != null) out.artOver[k] = Math.max(0, int(v, 0));
    out.injured = Math.max(0, int(h.injured, 0));
    out.activity = typeof h.activity === 'string' ? h.activity : 'wander';
    out.work = typeof h.work === 'string' ? h.work : null;
    out.joined = int(h.joined, Date.now());
    out.star = Math.min(D.MAX_STAR, Math.max(def.rarity || 1, version < 9 ? 1 : int(h.star, 1)));   // 第18版: ★はレア度より下がらない（前は、だれでも★1から）
    out.lv = Math.min(D.STARS[out.star].maxLv, Math.max(1, int(h.lv, 1)));
    out.exp = Math.max(0, int(h.exp, 0));
    if (version >= 2) {
      out.trust = clampTrust(int(h.trust, out.trust));
      const eq = (h.equip && typeof h.equip === 'object') ? h.equip : {};
      out.equip = { armor: Math.max(0, Math.min(5, int(eq.armor, 0))), armorType: armorType(eq.armorType) };
      if (out.equip.armor) { const a = cleanArmor({ tier: out.equip.armor, type: eq.armorType, q: eq.armorQ, g: eq.armorG, method: eq.armorMethod, mat: eq.armorMat, alloy: eq.armorAlloy, fx: eq.armorFx, name: eq.armorName, smith: eq.armorSmith, epi: eq.armorEpi }, 0); if (a) Object.assign(out.equip, { armorG: a.g, armorMethod: a.method, armorQ: a.q, armorMat: a.mat, armorAlloy: a.alloy, armorFx: a.fx, armorName: a.name, armorSmith: a.smith, armorEpi: a.epi }); }
      const tr = Array.isArray(h.traits) ? h.traits.filter(t => t && D.TRAITS[t.id]) : [];
      const seen = new Set();
      const clean = [];
      for (const t of tr) {
        if (seen.has(t.id) || clean.length >= traitSlots(out.star)) continue;
        seen.add(t.id);
        clean.push({ id: t.id, lv: Math.min(D.MAX_TRAIT_LV, Math.max(1, int(t.lv, 1))) });
      }
      if (clean.length > 0) out.traits = clean;
    } else {
      out.trust = clampTrust(out.trust + 10);
    }
    if (version < 7) {
      // 第6版までの英雄は、見た目の武器を、そのときの段階のまま持っている
      const eq = (h.equip && typeof h.equip === 'object') ? h.equip : {};
      const type = D.WEAPONS[def.look && def.look.weapon] ? def.look.weapon : (fitTypes(def.cls)[0] || 'sword');
      out.weapon = { type, tier: Math.max(0, Math.min(5, int(eq.weapon, 0))) };
      out.starter = true;
    } else {
      out.weapon = cleanWeapon(h.weapon);
      out.starter = !!h.starter || !!out.weapon;
    }
    out.awakened = !!h.awakened && out.star >= D.MAX_STAR;
    out.effort = Math.max(0, Math.min(D.AWAKEN.effortNeed, int(h.effort, 0)));
    out.understood = !!h.understood;
    return out;
  }

  /** 第89版: 返ってくる物資を、倉庫に空きがある分だけ入れる。残りは空きができたときに届く */
  function settleRefund(s) {
    if (!s.refund) return;
    const cap = D.RES_CAP[Math.max(1, (s.base.buildings || {}).storage || 1)];
    for (const k of Object.keys(s.refund)) {
      const n = Math.min(s.refund[k], Math.max(0, Math.floor(cap - (s.res[k] || 0))));
      if (n > 0) { s.res[k] = (s.res[k] || 0) + n; s.refund[k] -= n; }
      if (!(s.refund[k] > 0)) delete s.refund[k];
    }
  }

  /** 保存データを確かめて整える（前の版のデータもここで引き継ぐ） */
  function sanitize(s) {
    const base = newState();
    if (!s || typeof s !== 'object' || !(Number.isInteger(s.v) && s.v >= 1 && s.v <= VERSION)) return base;
    if (D.HANDMADE_ONLY && s.v < 8) return base;      // 第9版: 英雄が手作りだけになったので、前の版の保存データは引き継がない（はじめから）
    const version = s.v;
    // 自動で作った英雄の定義を先に登録する
    const defs = {};
    for (const [id, def] of Object.entries((s.heroDefs && typeof s.heroDefs === 'object') ? s.heroDefs : {})) {
      if (def && def.id === id && D.CLASSES[def.cls] && def.look && def.name) defs[id] = registerDef(def);
    }
    const out = Object.assign(base, s, { v: VERSION });
    if (!out.regions || typeof out.regions !== 'object') out.regions = {};
    out.refund = out.refund && typeof out.refund === 'object' ? out.refund : {};
    for (const k of Object.keys(out.refund)) { const n = Math.floor(Number(out.refund[k])); if (!D.RES_KEYS.includes(k) || !(n > 0)) delete out.refund[k]; else out.refund[k] = n; }
    out.heroDefs = defs;
    out.tactics = Object.assign({}, D.DEFAULT_TACTICS, s.tactics || {});
    out.heroes = {};
    let shards = Math.max(0, int(s.shards, 0));
    for (const [id, h] of Object.entries(s.heroes || {})) {
      if (!D.heroById[id] || !h) continue;
      out.heroes[id] = sanitizeOwned(id, h, version);
      if (version === 1) shards += Math.max(0, int(h.awaken, 0)) * D.GACHA.dupShards[D.heroById[id].rarity];
    }
    out.shards = shards;
    if (Object.keys(out.heroes).length === 0 && version === 1) return base;
    const party = Array.isArray(s.party) ? s.party.slice(0, D.PARTY_SIZE) : [];
    while (party.length < D.PARTY_SIZE) party.push(null);
    const seen = new Set();
    out.party = party.map(id => (id && out.heroes[id] && !seen.has(id) && seen.add(id)) ? id : null);
    // 第3版まで（30階）の進み具合は、100階の塔に引き伸ばす
    const oldCleared = Math.max(0, int(s.cleared, 0));
    out.cleared = Math.min(D.FLOORS.length, version < 4 ? Math.round(Math.min(30, oldCleared) * 10 / 3) : oldCleared);
    out.gems = Math.max(0, int(s.gems, 0));
    out.gold = Math.max(0, int(s.gold, 0));
    out.pity = Math.max(0, int(s.pity, 0));
    out.speed = version < 6 ? 1 : [1, 2, 4].includes(s.speed) ? s.speed : 1;
    out.fallen = Array.isArray(s.fallen) ? s.fallen.filter(f => f && D.heroById[f.id]).slice(-50) : [];
    out.stats = Object.assign(base.stats, s.stats || {});
    out.seenDeathWarning = !!s.seenDeathWarning;
    // 第3版: 世界の難易度・待機所の施設・英雄ごとの作戦
    out.difficulty = D.DIFFICULTIES[s.difficulty] ? s.difficulty : 'normal';
    const sb = (s.base && typeof s.base === 'object') ? s.base : {};
    out.base = { name: typeof sb.name === 'string' && sb.name.trim() ? sb.name.trim().slice(0, 30) : base.base.name, buildings: {} };
    for (const k of D.BUILDING_ORDER) {
      const def = D.BUILDINGS[k];
      let lv = sb.buildings ? int(sb.buildings[k], def.start) : def.start;
      if (k === 'storage' && version < 10 && sb.buildings) lv = Math.max(1, int(sb.buildings.fusion, 0), Math.min(5, int((s.fort || {}).wall, 1)));   // 第54版: 合成所は倉庫に（城壁で広げていた物資の上限を引きつぐ）
      if (version < 3) {
        // 前の版からは、今いる英雄が暮らせる宿舎と、進み具合に合った戦略室を用意する
        if (k === 'dorm') { lv = 1; while (lv < D.BUILDING_MAX && D.DORM_CAP[lv] < Object.keys(out.heroes).length) lv++; }
        if (k === 'strategy') lv = Math.min(D.BUILDING_MAX, Math.floor(oldCleared / 5));
      }
      out.base.buildings[k] = Math.max(def.start, Math.min(D.BUILDING_MAX, lv));
    }
    out.heroTactics = {};
    for (const [id, t] of Object.entries(s.heroTactics || {})) {
      if (out.heroes[id] && t && D.TACTICS.target.options.some(o => o.value === t.target)) out.heroTactics[id] = { target: t.target };
    }
    out.stats.commands = Math.max(0, int(out.stats.commands, 0));
    // 第4版: 提案・装備・薬
    out.nextUid = Math.max(1, int(s.nextUid, 1));
    out.items = (Array.isArray(s.items) ? s.items : []).map(it => {
      if (!it || !D.EQUIP_KINDS[it.kind]) return null;
      const uid = Math.max(1, int(it.uid, out.nextUid++));
      if (it.kind === 'armor') return cleanArmor(it, uid);
      const w = cleanWeapon(version < 7 ? { type: 'sword', tier: it.tier } : it);   // 第6版までの武器は剣として残す
      return w ? Object.assign({ uid, kind: 'weapon' }, w) : null;
    }).filter(Boolean).slice(0, 80);
    for (const it of out.items) out.nextUid = Math.max(out.nextUid, it.uid + 1);
    nameRares(out);   // 第120版
    const sp = (s.potions && typeof s.potions === 'object') ? s.potions : {};
    out.potions = {};
    for (const k of Object.keys(D.POTIONS)) out.potions[k] = Math.max(0, Math.min(20, int(sp[k], 0)));
    if (version < 10) { out.potions.mid += int(sp.heal, 0); out.potions.lesser += int(sp.styptic, 0) + int(sp.calm, 0); }
    // 第74版: ポーションの等級（数と合わせる。足りない分はもとの等級）
    const sg = (s.potionG && typeof s.potionG === 'object') ? s.potionG : {};
    out.potionG = {};
    for (const k of Object.keys(D.POTIONS)) {
      const a = (Array.isArray(sg[k]) ? sg[k] : []).map(v => Math.max(0, Math.min(D.GRADE_MAX, int(v, D.POTION_BASE_G[k])))).slice(0, out.potions[k]);
      while (a.length < out.potions[k]) a.push(D.POTION_BASE_G[k]);
      out.potionG[k] = a.sort((x, y) => y - x);
    }   // 第54版: 回復薬は中級、止血薬と鎮静薬は初級に
    // 第54版: 素材
    const sm = (s.mats && typeof s.mats === 'object') ? s.mats : {};
    out.mats = {};
    for (const [k, v] of Object.entries(sm)) if (D.MATERIALS[k] && int(v, 0) > 0) out.mats[k] = Math.min(99999, int(v, 0));
    if (version < 11) out.mats.herb = (out.mats.herb || 0) + 6;   // 第74版: 薬草を少し配る（ポーションを作ってみられるように）
    // 第54版: 前の版から: 鍛冶のできる英雄がいなければ、手先の器用な（敏捷の才能が高い）英雄が鍛冶を覚えている
    if (version < 10 && Object.keys(out.heroes).length && !Object.values(out.heroes).some(h => h.arts.smith != null)) {
      const best = Object.keys(out.heroes).sort((a, b) => (((D.heroById[b] || {}).talents || {}).agi || 0) - (((D.heroById[a] || {}).talents || {}).agi || 0))[0];
      out.heroes[best].arts.smith = 0;
    }
    out.proposals = Array.isArray(s.proposals) ? s.proposals.filter(p => p && out.heroes[p.heroId] && D.PROPOSALS[p.kind]).slice(0, 5) : [];
    // 第57版: 第54版より前の「薬づくり」の提案（止血薬・鎮静薬・回復薬）が残っていると、英雄の「くわしく」が開けなかった → 今の薬に直す
    for (const p of out.proposals) {
      if (!p.data || typeof p.data !== 'object') p.data = {};
      if (p.kind === 'potion' && !D.POTIONS[p.data.potion]) p.data.potion = p.data.potion === 'heal' ? 'mid' : 'lesser';
    }
    out.worldSaved = !!s.worldSaved || out.cleared >= D.FLOORS.length;
    // 第5版: 一度だけの英雄・仲・喧嘩・待機室の時間
    const names = new Set(Array.isArray(s.usedNames) ? s.usedNames.filter(n => typeof n === 'string') : []);
    for (const h of D.HEROES) names.add(h.name);
    for (const d of Object.values(defs)) names.add(d.name);
    out.usedNames = [...names];
    const ever = new Set(Array.isArray(s.everSummoned) ? s.everSummoned : []);
    for (const id of Object.keys(out.heroes)) if (!defs[id]) ever.add(id);
    for (const f of out.fallen) if (!defs[f.id]) ever.add(f.id);
    out.everSummoned = [...ever].filter(id => D.heroById[id] && !D.heroById[id].generated);
    out.serial = Math.max(int(s.serial, 1), ...Object.keys(defs).map(id => int(id.slice(1), 0) + 1), 1);
    out.rel = {};
    const ids = Object.keys(out.heroes);
    const srel = (s.rel && typeof s.rel === 'object') ? s.rel : {};
    // 保存されていた仲を、保存されていた順のまま戻す。足りない組み合わせは新しく決める
    for (const [k, v] of Object.entries(srel)) { const [a, b] = k.split('|'); if (out.heroes[a] && out.heroes[b] && Number.isFinite(v) && k === relKey(a, b)) out.rel[k] = Math.max(-100, Math.min(100, v)); }
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const k = relKey(ids[i], ids[j]);
      if (k in out.rel && out.rel[k] < -20 && !(s.relV >= 94)) out.rel[k] = Math.round(out.rel[k] * 0.4);   // 第94版: 悪くなる一方だったころの仲を、1回だけ和らげる
      if (!(k in out.rel)) out.rel[k] = initialRel(ids[i], ids[j], Math.random);
    }
    out.relV = 94;
    out.quarrels = Array.isArray(s.quarrels) ? s.quarrels.filter(q => q && out.heroes[q.a] && out.heroes[q.b]).slice(0, 3) : [];
    const c = (s.clock && typeof s.clock === 'object') ? s.clock : {};
    out.clock = { last: int(c.last, Date.now()), ticks: Math.max(0, int(c.ticks, 0)) };
    out.log = Array.isArray(s.log) ? s.log.slice(-40) : [];
    out.seed = int(s.seed, 1 + Math.floor(Math.random() * 99999));
    if (version < 5) {
      if (typeof s.base === 'object' && /待機所/.test(String(s.base && s.base.name))) out.base.name = randomBaseName();
      for (const k of ['plaza', 'training']) out.base.buildings[k] = Math.max(1, out.base.buildings[k]);
    }
    // 第6版: 物資・陣地・曜日のダンジョン
    const sr = (s.res && typeof s.res === 'object') ? s.res : D.START_RES;
    out.res = {};
    for (const k of D.RES_KEYS) out.res[k] = Math.max(0, Number.isFinite(Number(sr[k])) ? Number(sr[k]) : D.START_RES[k]);
    const sf = (s.fort && typeof s.fort === 'object') ? s.fort : {};
    out.fort = { wall: Math.max(1, Math.min(5, int(sf.wall, 1))), tower: Math.max(0, Math.min(5, int(sf.tower, 0))) };
    for (const k of D.RES_KEYS) out.res[k] = Math.min(D.RES_CAP[out.base.buildings.storage || 1], out.res[k]);
    // 第89版: 大地図の形が変わったので、前の形の探索の記録は最初に戻し、拠点の守りに使った物資を全額返す（out.refund。倉庫に入る分から順に届く）
    for (const [key, st] of Object.entries(out.regions)) {
      if (!st || typeof st !== 'object' || !D.REGIONS[key]) { delete out.regions[key]; continue; }
      if (st.gen === E.REGION_GEN) continue;
      for (const b of Object.values(st.builds && typeof st.builds === 'object' ? st.builds : {})) for (const [kind, def] of Object.entries(D.REGION_BUILD)) {
        for (let lv = 1; lv <= Math.min(3, int(b && b[kind], 0)); lv++) for (const [k, n] of Object.entries(def.cost[lv])) out.refund[k] = (out.refund[k] || 0) + n;
      }
      out.regions[key] = { gen: E.REGION_GEN, seed: int(st.seed, 1), explored: '', cleared: [], taken: [], runs: 0, pct: 0, renewed: true };
      out.log.push({ t: Date.now(), text: D.ZONES[D.REGIONS[key].zone].name + 'の大地図が新しくなった。探索は最初から。拠点の守りに使った物資は返ってくる', kind: 'build' });
    }
    settleRefund(out);
    for (const k of D.PROD_BUILDINGS) out.base.buildings[k] = Math.min(out.base.buildings[k], out.fort.wall);
    const sd = (s.daily && typeof s.daily === 'object') ? s.daily : {};
    out.daily = { day: typeof sd.day === 'string' ? sd.day : '', tries: Math.max(0, int(sd.tries, 0)) };
    out.hungry = !!s.hungry && out.res.food <= 0;
    { const sb = (s.sub && typeof s.sub === 'object') ? s.sub : {};   // 第72版: サブマスター
      out.sub = { id: typeof sb.id === 'string' && out.heroes[sb.id] ? sb.id : null, explore: !!sb.explore, target: ['tower', 'daily', 'both'].includes(sb.target) ? sb.target : 'tower',
        since: Math.max(0, int(sb.since, 0)), away: Math.max(0, int(sb.away, 0)), report: sb.report && typeof sb.report === 'object' ? sb.report : null }; }
    out.freePull = s.freePull === true || (D.HANDMADE_ONLY && Object.keys(out.heroes).length === 0);   // 第11版: 最初の召喚は無料
    out.leader = out.party.includes(s.leader) ? s.leader : (out.party.find(Boolean) || null);
    for (const id of Object.keys(out.heroes)) { const w = out.heroes[id].work; if (w && !D.PROD_BUILDINGS.includes(w) && w !== 'armory') out.heroes[id].work = null; }
    // 戦略室でまだ使えない作戦は、ふつうの作戦にそろえる
    for (const key of Object.keys(D.TACTICS)) {
      if (D.TACTIC_UNLOCK[key] > out.base.buildings.strategy) out.tactics[key] = D.DEFAULT_TACTICS[key];
    }
    return out;
  }

  const Game = {
    state: null,
    storage: null,
    rng: Math.random,

    init(storage) {
      this.storage = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
      let parsed = null;
      try {
        const raw = this.storage && this.storage.getItem(SAVE_KEY);
        parsed = raw ? JSON.parse(raw) : null;
      } catch (e) { parsed = null; }
      this.state = sanitize(parsed);
      this.ensureSomeone();
      return this.state;
    },

    save() { settleRefund(this.state);
      try { this.storage && this.storage.setItem(SAVE_KEY, JSON.stringify(this.state)); } catch (e) { /* 容量不足などは無視 */ }
    },

    reset() { this.state = newState(); this.save(); },

    // ---------- 英雄の定義 ----------
    talents(id) { return D.heroById[id].talents || HG.talentsFor(D.heroById[id]); },
    /** 訓練と戦闘で伸ばせる上限（★が上がると増える） */
    bonusCap(id, stat) { const t = this.talents(id)[stat]; return D.TALENT_CAP[t] * (1 + 0.25 * (this.owned(id).star - 1)); },
    addBonus(id, stat, amount) {
      const h = this.owned(id);
      if (!h || amount <= 0) return 0;
      const cap = this.bonusCap(id, stat);
      const before = h.bonus[stat] || 0;
      h.bonus[stat] = Math.min(cap, before + amount);
      return h.bonus[stat] - before;
    },
    isInjured(id) { const h = this.owned(id); return !!h && h.injured > 0; },

    // ---------- 仲 ----------
    rel(a, b) { if (a === b) return 100; const v = this.state.rel[relKey(a, b)]; return v == null ? 0 : v; },
    addRel(a, b, d) { if (a === b || !this.owned(a) || !this.owned(b)) return; const k = relKey(a, b); this.state.rel[k] = Math.max(-100, Math.min(100, Math.round((this.state.rel[k] || 0) + d))); },
    /** 仲の悪い組み合わせ（悪い順） */
    badPairs() {
      const out = [];
      for (const [k, v] of Object.entries(this.state.rel)) { const [a, b] = k.split('|'); if (this.owned(a) && this.owned(b) && v < D.QUARREL.line) out.push({ a, b, rel: v }); }
      return out.sort((x, y) => x.rel - y.rel);
    },
    addLog(text, kind) { this.state.log.push({ t: Date.now(), text, kind: kind || 'info' }); if (this.state.log.length > 40) this.state.log.shift(); },

    // ---------- 待機室の時間（現実の時間で進む） ----------
    /**
     * 現実の時間に合わせて待機室を進める。now は今の時刻（ミリ秒）。
     * online=false（起動したとき）は、閉じていた間の分をまとめて進める（最大 4 時間）。
     * 戻り値: その間に起きたことのまとめ
     */
    advance(now, online, watching) {
      const s = this.state;
      now = now || Date.now();
      let ticks = Math.floor((now - s.clock.last) / D.TICK_MS);
      if (ticks <= 0) return null;
      const capped = ticks > D.OFFLINE_MAX_TICKS;
      ticks = Math.min(ticks, D.OFFLINE_MAX_TICKS);
      const sum = { ticks, gains: {}, quarrels: 0, proposals: 0, healed: [], noTalent: {}, res: {}, hungry: false, acts: {} };
      for (let i = 0; i < ticks; i++) this.tick(sum, online, !!watching);   // 第72版: watching = マスターが待機室を見ているか（見ていないあいだはサブマスターが管理する）
      s.clock.last = capped ? now : s.clock.last + ticks * D.TICK_MS;
      s.clock.ticks += ticks;
      // 閉じていた間の喧嘩は、マスターが戻ってきてから時間を数えはじめる
      for (const q of s.quarrels) if (!q.at) q.at = now;
      this.save();
      return sum;
    },

    /** 待機室の時間を1つ（1分）進める */
    tick(sum, online, watching) {
      const s = this.state;
      const sub = this.subMaster();                                  // 第72版: サブマスター（けがをしていると休む）
      const rep = !watching && sub ? this.subReport() : null;         // マスターが見ていないあいだのことは報告にためる
      const foodLow = sub && this.buildingLv('farm') > 0 && s.res.food < Object.keys(s.heroes).length * D.FOOD_PER_HERO * D.SUB.foodMinutes;
      for (const [k, v] of Object.entries({ gains: {}, quarrels: 0, proposals: 0, healed: [], noTalent: {}, res: {}, acts: {} })) if (sum[k] == null) sum[k] = v;
      const actN = (id, k) => { const A = sum.acts[id] = sum.acts[id] || {}; A[k] = (A[k] || 0) + 1; };   // 第49版: 英雄ごとに、何をして過ごしたか（分）
      const ids = Object.keys(s.heroes);
      const trainLv = this.buildingLv('training');
      const places = {};
      const prodBuilt = D.PROD_BUILDINGS.filter(k => this.buildingLv(k) > 0);
      const workPlaces = prodBuilt.concat(this.buildingLv('armory') > 0 ? ['armory'] : []);   // 第54版: 鍛冶場で鍛冶をする
      const workers = {};
      for (const id of ids) {
        const h = s.heroes[id];
        const def = D.heroById[id];
        if (h.injured > 0) {
          h.injured--;
          if (sub && h.injured > 0 && this.rng() < D.SUB.nurse * this.subApt(sub, 'nurse')) { h.injured--; if (rep) rep.nursed = (rep.nursed || 0) + 1; }   // 第72版: サブマスターの看病
          h.activity = 'rest'; actN(id, 'injured'); if (h.injured === 0) sum.healed.push(id); continue;
        }
        // 何をするかは性格で決まる（勝手に訓練して強くなる・物資づくりを手伝う）
        const w = { brave: [5, 2, 1, 2, 2], careful: [4, 2, 3, 1, 3], loyal: [4, 3, 2, 1, 4], whimsical: [2, 3, 2, 3, 1], caring: [3, 4, 2, 1, 4] }[def.pers].slice();
        const keys = ['train', 'social', 'rest', 'wander', 'work'];
        if (trainLv <= 0) w[0] = 0;
        if (!workPlaces.length) w[4] = 0;
        let x = this.rng() * w.reduce((a, b) => a + b, 0), act = 'wander';
        for (let k = 0; k < 5; k++) { x -= w[k]; if (x < 0) { act = keys[k]; break; } }
        let managing = false, toFarm = false;
        if (id === sub && this.rng() < 0.5) { act = 'wander'; managing = true; }   // 第72版: サブマスターは半分の時間、待機室を見回る（訓練しない）
        else if (foodLow && (act === 'train' || act === 'wander') && this.rng() < this.subApt(sub, 'food')) { act = 'work'; toFarm = true; if (rep) rep.fed = (rep.fed || 0) + 1; }   // 食料が少ないと農場へ
        h.activity = act;
        h.work = act === 'work' ? (toFarm ? 'farm' : workPlaces[Math.floor(this.rng() * workPlaces.length)]) : null;
        if (h.work === 'armory') { const up = this.addArtExp(id, 'smith', D.SMITH_EXP.work); if (up) { sum.smith = sum.smith || []; sum.smith.push(Object.assign({ id }, up)); } }
        if (h.work) workers[h.work] = (workers[h.work] || 0) + 1;
        actN(id, managing ? 'manage' : act === 'work' ? 'work:' + h.work : act === 'train' && s.hungry ? 'hungry' : act);
        const place = act === 'train' ? 'training' : act === 'social' ? 'plaza' : act === 'rest' ? 'dorm' : act === 'work' ? h.work : 'yard';
        (places[place] = places[place] || []).push(id);
        if (act === 'train') {
          if (s.hungry) continue;                                                          // おなかがすいていると訓練にならない
          const tal = this.talents(id);
          const stat = D.STAT_KEYS[Math.floor(this.rng() * 4)];
          const mult = D.TALENT_MULT[tal[stat]];
          if (mult <= 0) { sum.noTalent[id] = (sum.noTalent[id] || 0) + 1; continue; }   // 才能がない能力は伸びない
          const g = this.addBonus(id, stat, D.TRAIN_GAIN * mult * (1 + 0.2 * (trainLv - 1)));
          if (g > 0) { sum.gains[id] = sum.gains[id] || {}; sum.gains[id][stat] = (sum.gains[id][stat] || 0) + g; }
        }
      }
      // 同じ場所にいる英雄どうしの仲が変わる。仲が悪いと喧嘩になる
      const plazaLv = this.buildingLv('plaza');
      for (const [place, list] of Object.entries(places)) {
        if (list.length < 2) continue;
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
          const a = list[i], b = list[j];
          const compat = (D.REL_COMPAT[D.heroById[a].pers] || {})[D.heroById[b].pers] || 0;
          // 第94版: いっしょに過ごすほど、少しずつ親しくなる（前は合わない二人が悪くなる一方だった）
          const r0 = this.rel(a, b), B = D.BOND, room = place === 'plaza' || place === 'dorm';
          const p = (room ? B.room : B.near) * (compat > 0 ? B.good : compat < 0 ? B.bad : 1) * (place === 'plaza' ? 1 + B.plaza * plazaLv : 1) * (1 - Math.max(0, r0) / 125);
          if (this.rng() < p) this.addRel(a, b, 1);
          const r = this.rel(a, b);
          if (r < D.QUARREL.line && (place === 'plaza' || place === 'dorm' || place === 'yard') && s.quarrels.length < 2 &&
              !s.quarrels.some(q => q.a === a || q.b === a || q.a === b || q.b === b) && this.rng() < D.QUARREL.chance * (-r / 50)) {
            s.quarrels.push({ id: s.nextUid++, a, b, at: online ? Date.now() : null, place });
            sum.quarrels++;
            this.addLog(`${D.heroById[a].name}と${D.heroById[b].name}が喧嘩を始めた`, 'quarrel');
          }
        }
      }
      // 第72版: マスターが見ていないあいだは、サブマスターが喧嘩を仲裁する
      if (sub && !watching) this.subMediate(sub, rep);
      // 広場で提案が生まれることがある
      if (this.rng() < 0.02 * plazaLv && this.maybePropose(true)) sum.proposals++;
      // 物資づくり（施設のレベルと、働いている英雄の数で決まる）
      for (const k of prodBuilt) {
        const lv = this.buildingLv(k);
        for (const [r, p] of Object.entries(D.PRODUCTION[k])) {
          if (p.min && lv < p.min) continue;                     // 第54版: 珍しい鉱石は採掘場のレベルが上がると出る
          const wm = sub ? 1 + D.SUB.work * this.subApt(sub, 'work') : 1;   // 第72版: サブマスターの仕事の割り振り
          const got = this.addRes(r, (p.base * lv + p.worker * (workers[k] || 0)) * wm);
          sum.res[r] = (sum.res[r] || 0) + got;
          if (rep && wm > 1 && got > 0) { rep.work = rep.work || {}; rep.work[r] = (rep.work[r] || 0) + got * (1 - 1 / wm); }
        }
        if (k === 'farm') {                                      // 第74版: 農場で薬草が採れる。ときどき月光草も
          this.herbFrac = (this.herbFrac || 0) + D.HERB_FARM.base * lv + D.HERB_FARM.worker * (workers.farm || 0);
          const n = Math.floor(this.herbFrac);
          if (n > 0) { this.herbFrac -= n; s.mats.herb = Math.min(99999, (s.mats.herb || 0) + n); sum.herbs = (sum.herbs || 0) + n; }
          if (this.rng() < D.HERB_FARM.moon * lv) { s.mats.moonGrass = (s.mats.moonGrass || 0) + 1; sum.herbs = (sum.herbs || 0) + 1; }
        }
        if (k === 'mine') {                                      // 第54版: 魔晶石（召喚の石）もときどき出る
          this.gemFrac = (this.gemFrac || 0) + D.MINE_GEMS.base * lv + D.MINE_GEMS.worker * (workers.mine || 0);
          const g = Math.floor(this.gemFrac);
          if (g > 0) { this.gemFrac -= g; s.gems += g; sum.gems = (sum.gems || 0) + g; }
        }
      }
      // 英雄は食料を食べる。足りないと空腹になる
      const eat = ids.length * D.FOOD_PER_HERO;
      if (s.res.food >= eat) { s.res.food -= eat; sum.res.food = (sum.res.food || 0) - eat; if (s.hungry) { s.hungry = false; this.addLog('食料が届き、英雄たちの空腹がおさまった', 'info'); } }
      else {
        sum.res.food = (sum.res.food || 0) - s.res.food;
        s.res.food = 0;
        if (!s.hungry) { s.hungry = true; this.addLog('食料が尽きた。英雄たちが空腹になっている', 'hunger'); }
        sum.hungry = true;
        this.hungryTicks = (this.hungryTicks || 0) + 1;
        if (this.hungryTicks % 30 === 0) for (const id of ids) s.heroes[id].trust = clampTrust(s.heroes[id].trust - 1);
      }
      // 第72版: マスターが見ていないあいだ、サブマスターが探索に出す（設定でオンのとき・20 分ごと・1 回の留守で 6 回まで）
      if (watching) { s.sub.since = 0; s.sub.away = 0; }
      else if (sub && s.sub.explore && s.sub.away < D.SUB.exploreMax && ++s.sub.since >= D.SUB.exploreEvery) {
        s.sub.since = 0;
        const run = this.subExplore(sub);
        if (run) { s.sub.away++; if (rep) (rep.runs = rep.runs || []).push(run); }
      }
    },

    // ---------- 第6版: 物資 ----------
    resCap() { return D.RES_CAP[Math.max(1, this.buildingLv('storage'))]; },   // 第54版: 倉庫のレベルで決まる
    /** 物資を足す（ためておける量まで）。実際に増えた量を返す */
    addRes(k, n) {
      const s = this.state;
      const before = s.res[k] || 0;
      s.res[k] = Math.max(0, Math.min(this.resCap(), before + n));
      return s.res[k] - before;
    },
    /** 1時間あたりにできる量（今働いている英雄の数で計算） */
    productionPerHour() {
      const out = {};
      for (const k of D.RES_KEYS) out[k] = 0;
      const workers = {};
      for (const h of Object.values(this.state.heroes)) if (h.work) workers[h.work] = (workers[h.work] || 0) + 1;
      for (const k of D.PROD_BUILDINGS) {
        const lv = this.buildingLv(k);
        if (!lv) continue;
        for (const [r, p] of Object.entries(D.PRODUCTION[k])) if (!p.min || lv >= p.min) out[r] += (p.base * lv + p.worker * (workers[k] || 0)) * 60;
      }
      out.food -= Object.keys(this.state.heroes).length * D.FOOD_PER_HERO * 60;
      return out;
    },
    workersAt(k) { return Object.keys(this.state.heroes).filter(id => this.state.heroes[id].work === k); },
    /** 費用（{ gold, food, wood, ore, mana }）を払えるか。足りないものの名前を返す（払えるなら null） */
    lack(cost) {
      const s = this.state;
      if (!cost) return null;
      if (cost.gold && s.gold < cost.gold) return 'gold';
      if (cost.shards && s.shards < cost.shards) return 'shards';
      for (const k of D.RES_KEYS) if (cost[k] && (s.res[k] || 0) < cost[k]) return k;
      for (const k of Object.keys(D.MATERIALS)) if (cost[k] && (s.mats[k] || 0) < cost[k]) return k;
      return null;
    },
    pay(cost) {
      if (!cost || this.lack(cost)) return false;
      if (cost.gold) this.state.gold -= cost.gold;
      if (cost.shards) this.state.shards -= cost.shards;
      for (const k of D.RES_KEYS) if (cost[k]) this.state.res[k] -= cost[k];
      for (const k of Object.keys(D.MATERIALS)) if (cost[k]) { this.state.mats[k] -= cost[k]; if (this.state.mats[k] <= 0) delete this.state.mats[k]; }
      return true;
    },
    costText,

    // ---------- 第6版: 陣地（城壁・見張り塔） ----------
    fortLv(k) { return this.state.fort[k] || 0; },
    fortInfo(k) {
      const lv = this.fortLv(k);
      const def = D.FORT[k];
      if (lv >= def.max) return { can: false, reason: 'max', lv };
      const next = lv + 1;
      const cost = D.FORT_COST[k][next];
      const req = D.FORT_REQ[next];
      if (this.state.cleared < req) return { can: false, reason: 'floor', lv, next, cost, req };
      const l = this.lack(cost);
      if (l) return { can: false, reason: l, lv, next, cost, req };
      return { can: true, lv, next, cost, req };
    },
    buildFort(k) {
      const info = this.fortInfo(k);
      if (!info.can) return Object.assign({ ok: false }, info);
      this.pay(info.cost);
      this.state.fort[k] = info.next;
      this.addLog(`${D.FORT[k].name}を Lv${info.next} にした`, 'build');
      this.save();
      return { ok: true, lv: info.next };
    },
    /** 塔へ出かけるとき、食料を持たせる。足りなければ空腹で戦う（true を返す） */
    takeRations(n) {
      const need = n * D.RATION_PER_HERO;
      const s = this.state;
      if (s.res.food >= need) { s.res.food -= need; this.save(); return false; }
      s.res.food = 0;
      this.save();
      return true;
    },

    // ---------- 第34版: 区域の大地図 ----------
    regionOpen(key) { const R = D.REGIONS[key]; return !!R && this.state.cleared >= R.req; },
    regionState(key) {
      const s = this.state, R = D.REGIONS[key];
      if (!s.regions) s.regions = {};
      if (!s.regions[key]) s.regions[key] = { gen: E.REGION_GEN, seed: (s.seed * 13 + R.zone * 977) % 99991 + 1, explored: '', cleared: [], taken: [], runs: 0, pct: 0 };
      const st = s.regions[key];
      if (!st.builds || typeof st.builds !== 'object') st.builds = {};
      if (st.startAt != null && !st.cleared.includes(st.startAt)) st.startAt = null;
      return st;
    },
    /** 第35版: 拠点の一覧（潰した巣。地名つき） */
    regionOutposts(key) {
      const R = D.REGIONS[key], st = this.regionState(key);
      const map = E.makeRegionMap(st.seed, R.zone);
      return st.cleared.map(id => {
        const a = id < 100 ? map.areas[id] : null;
        return { id, name: (st.names || {})[id] || (a ? a.name : '通路の拠点'), b: Object.assign({ fence: 0, tower: 0, trap: 0 }, st.builds[id] || {}) };
      });
    },
    regionSetStart(key, id) { const st = this.regionState(key); st.startAt = id == null || !st.cleared.includes(id) ? null : id; this.save(); return st.startAt; },
    regionBuildInfo(key, id, kind) {
      const st = this.regionState(key), def = D.REGION_BUILD[kind];
      if (!def || !st.cleared.includes(id)) return { can: false, reason: 'bad' };
      const lv = (st.builds[id] || {})[kind] || 0;
      if (lv >= 3) return { can: false, reason: 'max', lv };
      const cost = def.cost[lv + 1];
      const l = this.lack(cost);
      return l ? { can: false, reason: l, lv, cost } : { can: true, lv, cost };
    },
    regionBuild(key, id, kind) {
      const info = this.regionBuildInfo(key, id, kind);
      if (!info.can) return Object.assign({ ok: false }, info);
      this.pay(info.cost);
      const st = this.regionState(key);
      st.builds[id] = Object.assign({ fence: 0, tower: 0, trap: 0 }, st.builds[id] || {});
      st.builds[id][kind] = info.lv + 1;
      this.addLog(D.REGION_BUILD[kind].name + 'を Lv' + (info.lv + 1) + ' にした（大地図の拠点）', 'build');
      this.save();
      return { ok: true, lv: info.lv + 1 };
    },
    /** 大地図に出かける。戦闘に渡す設定を返す */
    regionStart(key) {
      const R = D.REGIONS[key];
      if (!R) return { ok: false, reason: 'bad' };
      if (!this.regionOpen(key)) return { ok: false, reason: 'floor', req: R.req };
      const st = this.regionState(key);
      const z = D.ZONES[R.zone];
      const fi = R.zone * D.FLOORS_PER_ZONE + 4;
      return { ok: true, opts: {
        region: { key, zone: R.zone, seed: st.seed, explored: unpackBits(st.explored), cleared: st.cleared.slice(), taken: st.taken.slice(), builds: JSON.parse(JSON.stringify(st.builds)), startAt: st.startAt },
        mission: 'region', caches: R.caches, floorIndex: fi,
        floor: { name: z.name, lv: D.FLOORS[fi].lv, waves: [z.pool.slice(0, 1)], zone: R.zone }, label: z.name + '（大地図）', seed: st.seed } };
    },
    /** 大地図の進み具合を保存する（全滅・撤退でも、見た場所と潰した巣は残る） */
    regionSave(r) {
      if (!r || !D.REGIONS[r.key]) return;
      const st = this.regionState(r.key);
      st.explored = packBits(r.explored); st.cleared = r.cleared.slice(); st.taken = r.taken.slice(); st.runs++; st.pct = r.pct;
      st.names = Object.assign(st.names || {}, r.names || {});
      for (const id of r.lostIds || []) delete st.builds[id];             // 奪われた拠点の守りはこわされる
      if (st.startAt != null && !st.cleared.includes(st.startAt)) st.startAt = null;
    },

    // ---------- 第6版: 曜日のダンジョン ----------
    dailyToday(now) { return D.DAILY[new Date(now || Date.now()).getDay()]; },
    /** 第19版: 1日に行ける回数は飛行船発着場で増える */
    dailyTries() { return D.DOCK_TRIES[Math.max(1, this.buildingLv('dock'))]; },
    dailyTriesLeft(now) { const d = this.state.daily; return d.day === dayKey(now) ? Math.max(0, this.dailyTries() - d.tries) : this.dailyTries(); },
    dailyTierOpen(t) { return this.state.cleared >= D.DAILY_TIERS[t].req; },
    /** 曜日のダンジョンに入る。戦闘に渡す設定を返す */
    dailyStart(tier, now) {
      const s = this.state;
      const T = D.DAILY_TIERS[tier];
      if (!T) return { ok: false, reason: 'bad' };
      if (!this.dailyTierOpen(tier)) return { ok: false, reason: 'floor', req: T.req };
      if (this.dailyTriesLeft(now) <= 0) return { ok: false, reason: 'tries' };
      const def = this.dailyToday(now);
      const key = dayKey(now);
      if (s.daily.day !== key) s.daily = { day: key, tries: 0 };
      s.daily.tries++;
      const z = D.ZONES[def.zone];
      let seed = (s.seed * 31 + s.daily.tries * 977 + new Date(now || Date.now()).getDate() * 7) >>> 0;
      const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
      const size = tier >= 2 ? 4 : tier === 0 ? 2 : 3;
      const waves = [];
      for (let w = 0; w < 3; w++) { const wave = []; for (let i = 0; i < size; i++) wave.push(z.pool[Math.floor(rnd() * z.pool.length)]); waves.push(wave); }
      this.save();
      return { ok: true, def, tier, opts: { floor: { name: def.name, lv: T.lv, waves, zone: def.zone }, floorIndex: def.zone * D.FLOORS_PER_ZONE + 4,
        mission: 'hunt', caches: 3, label: `${def.name}（${T.name}）`, seed: seed % 99991 + 1 } };
    },
    /** 曜日のダンジョンの報酬（勝てば全部、負けても見つけた箱の分だけ） */
    dailyReward(def, tier, win, caches) {
      const T = D.DAILY_TIERS[tier];
      const k = (win ? 1 : 0) + 0.25 * (caches || 0);
      const out = {};
      const dm = D.DOCK_MULT[Math.max(1, this.buildingLv('dock'))];       // 第19版: 飛行船発着場で持ち帰る物資が増える
      for (const [r, v] of Object.entries(def.reward)) if (r !== 'exp') out[r] = Math.round(v * T.mult * k * dm);
      return out;
    },

    /** 喧嘩を仲裁しないまま時間がたつと、ひどくなる（殺し合いになることもある） */
    updateQuarrels(now, online, watching) {
      if (!online) return [];
      const s = this.state;
      const out = [];
      const sub = watching ? null : this.subMaster();   // 第72版: マスターが見ていないときは、サブマスターが割って入る（けがで止まる）
      for (const q of s.quarrels.slice()) {
        if (!q.at || now - q.at < D.QUARREL.timeoutMs) continue;
        out.push(this.escalate(q, sub && sub !== q.a && sub !== q.b ? sub : null));
      }
      return out;
    },
    escalate(q, guard) {
      const s = this.state;
      s.quarrels = s.quarrels.filter(x => x.id !== q.id);
      const A = D.heroById[q.a], B = D.heroById[q.b];
      const r = this.rel(q.a, q.b);
      this.addRel(q.a, q.b, D.QUARREL.vent);
      const pa = this.power(q.a), pb = this.power(q.b);
      const loser = this.rng() < pb / (pa + pb) ? q.a : q.b;
      const winner = loser === q.a ? q.b : q.a;
      if (!guard && r <= D.QUARREL.murderLine && this.rng() < D.QUARREL.murderChance) {
        const h = s.heroes[loser];
        s.fallen.push({ id: loser, name: D.heroById[loser].name, star: h.star, lv: h.lv, floor: 0, battle: s.stats.battles, cause: 'murder', by: D.heroById[winner].name });
        this.removeHero(loser);
        s.stats.lost++;
        for (const id of Object.keys(s.heroes)) { s.heroes[id].trust = clampTrust(s.heroes[id].trust - 8); if (id !== winner) this.addRel(id, winner, -25); }
        const text = `${D.heroById[winner].name}が${D.heroById[loser].name}を殺した`;
        this.addLog(text, 'murder');
        this.save();
        return { kind: 'murder', killer: winner, victim: loser, text };
      }
      s.heroes[loser].injured = D.INJURY_TICKS;
      for (const id of [q.a, q.b]) if (s.heroes[id]) s.heroes[id].trust = clampTrust(s.heroes[id].trust - 3);
      const text = guard ? `${A.name}と${B.name}の喧嘩がひどくなった。サブマスターの${D.heroById[guard].name}が割って入り、${D.heroById[loser].name}のけがで済んだ`
        : `${A.name}と${B.name}の喧嘩がひどくなり、${D.heroById[loser].name}がけがをした`;
      this.addLog(text, 'injury');
      if (guard) { const rp = this.subReport(); (rp.guarded = rp.guarded || []).push({ a: q.a, b: q.b, loser }); }
      this.save();
      return { kind: 'injury', a: q.a, b: q.b, loser, text, guard: guard || null };
    },
    // ---------- 第72版: サブマスター（マスターが見ていないあいだ、待機室の管理を任せる英雄） ----------
    /** いま働けるサブマスター（けがをしていると休む）。いなければ null */
    subMaster() { const id = this.state.sub && this.state.sub.id; return id && this.state.heroes[id] && !(this.state.heroes[id].injured > 0) ? id : null; },
    /** サブマスターを選ぶ（null で任命を解く） */
    setSubMaster(id) {
      const s = this.state;
      if (id != null && !s.heroes[id]) return false;
      s.sub.id = id || null; s.sub.since = 0;
      if (id) this.addLog(`${D.heroById[id].name}をサブマスターに任命した`, 'info');
      this.save();
      return true;
    },
    /** 探索の設定 { explore: true/false, target: 'tower' | 'daily' | 'both' } */
    setSubOptions(o) {
      const sb = this.state.sub;
      if (o.explore != null) sb.explore = !!o.explore;
      if (['tower', 'daily', 'both'].includes(o.target)) sb.target = o.target;
      this.save();
    },
    /** 仕事の腕（0〜1）: 性格の向き不向き × 信頼（信頼 0 で 7 割・100 で 10 割） */
    subApt(id, duty) {
      const def = D.heroById[id], h = this.owned(id);
      if (!def || !h) return 0;
      const a = (D.SUB.apt[def.pers] || D.SUB.apt.loyal)[duty] || 0.5;
      return Math.round(a * (0.7 + 0.3 * Math.max(0, Math.min(100, h.trust)) / 100) * 1000) / 1000;
    },
    /** マスターが見ていないあいだにしたことの報告（戻ってきたら見せて消す） */
    subReport() { const sb = this.state.sub; if (!sb.report) sb.report = { since: Date.now(), by: sb.id }; return sb.report; },
    takeSubReport() {
      const r = this.state.sub.report;
      this.state.sub.report = null;
      if (!r) return null;
      const has = (r.mediated && r.mediated.length) || (r.guarded && r.guarded.length) || r.nursed || r.fed || (r.runs && r.runs.length) || (r.work && Object.values(r.work).some(v => v >= 1));
      return has ? r : null;
    },
    /** 喧嘩を仲裁する（サブマスター自身の喧嘩はできない） */
    subMediate(sub, rep) {
      const s = this.state;
      const apt = this.subApt(sub, 'mediate'), plaza = this.buildingLv('plaza');
      for (const q of s.quarrels.slice()) {
        if (q.a === sub || q.b === sub) continue;
        const like = (this.rel(sub, q.a) + this.rel(sub, q.b)) / 2;              // 二人に好かれているほど聞いてもらえる
        const p = D.SUB.mediateBase * apt + plaza * 0.04 + like / 400;
        if (this.rng() >= p) continue;
        s.quarrels = s.quarrels.filter(x => x.id !== q.id);
        this.addRel(q.a, q.b, D.SUB.mediateRel);
        this.addLog(`サブマスターの${D.heroById[sub].name}が、${D.heroById[q.a].name}と${D.heroById[q.b].name}の喧嘩を仲裁した`, 'mediate');
        if (rep) (rep.mediated = rep.mediated || []).push({ a: q.a, b: q.b });
      }
    },
    /** 探索に出す英雄（サブマスター本人・けが人・喧嘩中は出さない。とても仲の悪い二人は一緒にしない） */
    subParty(sub) {
      const s = this.state;
      const busy = new Set(); for (const q of s.quarrels) { busy.add(q.a); busy.add(q.b); }
      const list = Object.keys(s.heroes).filter(id => id !== sub && !this.isInjured(id) && !busy.has(id)).sort((a, b) => this.power(b) - this.power(a));
      const pick = [];
      for (const id of list) {
        if (pick.length >= D.PARTY_SIZE) break;
        if (pick.some(p => this.rel(p, id) <= D.QUARREL.betrayLine)) continue;
        pick.push(id);
      }
      return pick;
    },
    /** 探索先を選ぶ。慎重な英雄ほど、パーティーの Lv より低い所を選ぶ。{ kind: 'tower', fi } / { kind: 'daily', tier } / null */
    subTarget(sub, party) {
      const s = this.state;
      if (!party.length) return null;
      const lv = party.reduce((t, id) => t + this.owned(id).lv, 0) / party.length;
      const margin = D.SUB.margin[D.heroById[sub].pers] || 3;
      const want = s.sub.target;
      if (want !== 'tower' && this.dailyTriesLeft() > 0) {
        for (let t = D.DAILY_TIERS.length - 1; t >= 0; t--) if (this.dailyTierOpen(t) && D.DAILY_TIERS[t].lv <= lv - margin) return { kind: 'daily', tier: t };
      }
      if (want === 'daily') return null;
      for (let fi = Math.min(s.cleared, D.FLOORS.length) - 1; fi >= 0; fi--) {
        if (isBossFloor(fi)) continue;                                          // ボスの階と、物語の防衛の階には行かない
        const st = D.floorStory ? D.floorStory(fi) : null;
        if (st && st.kind === 'defend') continue;
        if (D.FLOORS[fi].lv <= lv - margin) return { kind: 'tower', fi };
      }
      return null;
    },
    /** 探索に出す（画面なしで戦いを最後まで動かす）。倒れた英雄はサブマスターの指示で連れ帰り、けがで済む。ポーションは使わない */
    subExplore(sub) {
      if (!E || !E.Expedition) return null;
      const s = this.state;
      const ids = this.subParty(sub);
      if (ids.length < 2) return null;                                      // 2 人そろわなければ出さない
      const tg = this.subTarget(sub, ids);
      if (!tg) return null;
      let extra = {}, fi = tg.fi, daily = null;
      if (tg.kind === 'daily') {
        const r = this.dailyStart(tg.tier);
        if (!r.ok) return null;
        extra = r.opts; fi = r.opts.floorIndex; daily = { def: r.def, tier: tg.tier };
      }
      const party = ids.map(id => ({ def: D.heroById[id], owned: JSON.parse(JSON.stringify(this.owned(id))), row: this.rowOf(id), tactic: null }));
      const hungry = this.takeRations(party.length);
      const ex = new E.Expedition(Object.assign({ party, floorIndex: fi, tactics: s.tactics }, this.battleOptions(),
        { leader: ids[0], potions: {}, seed: 1 + Math.floor(this.rng() * 99990) }, extra, { hungry }));
      const r = ex.runToEnd(0.1);
      if (!r) return null;
      const down = (r.fallen || []).filter(id => s.heroes[id]);
      const res = this.applyBattleResult(fi, r.win, ids, [], r.reason, Object.assign({}, r, { fallen: [], betrayals: [] }, daily ? { daily: { def: daily.def, tier: daily.tier, caches: r.caches } } : {}));
      for (const id of down) if (s.heroes[id]) s.heroes[id].injured = D.INJURY_TICKS;
      const label = daily ? `${daily.def.name}（${D.DAILY_TIERS[daily.tier].name}）` : `${fi + 1}階`;
      this.addLog(`サブマスターの${D.heroById[sub].name}が${ids.map(id => D.heroById[id].name).join('・')}を${label}へ探索に出した（${r.win ? '勝利' : '撤退'}）`, 'explore');
      this.save();
      return { label, win: !!r.win, party: ids, injured: down, gold: res.gold || 0, shards: res.shards || 0, exp: res.exp || 0,
        drops: res.drops || {}, supplies: res.supplies || {}, levelUps: (res.levelUps || []).length };
    },
    /** 仲裁する。side: 'a'（a の味方）/ 'b' / 'both'（両方を叱る） */
    mediate(qid, side) {
      const s = this.state;
      const q = s.quarrels.find(x => x.id === qid);
      if (!q) return { ok: false };
      s.quarrels = s.quarrels.filter(x => x.id !== qid);
      const ha = s.heroes[q.a], hb = s.heroes[q.b];
      let text;
      if (side === 'both') {
        ha.trust = clampTrust(ha.trust - 2); hb.trust = clampTrust(hb.trust - 2);
        this.addRel(q.a, q.b, 14);
        text = `二人を叱った。${D.heroById[q.a].name}と${D.heroById[q.b].name}はしぶしぶ仲直りした`;
      } else {
        const win = side === 'a' ? q.a : q.b, lose = side === 'a' ? q.b : q.a;
        s.heroes[win].trust = clampTrust(s.heroes[win].trust + 5);
        s.heroes[lose].trust = clampTrust(s.heroes[lose].trust - 6);
        this.addRel(q.a, q.b, 6);
        text = `${D.heroById[win].name}の味方をした。${D.heroById[lose].name}は不満そうだ`;
      }
      this.addLog(text, 'mediate');
      this.save();
      return { ok: true, text };
    },

    // ---------- 待機所の施設 ----------
    buildingLv(k) { return this.state.base.buildings[k] || 0; },
    dormCap() { return D.DORM_CAP[Math.max(1, this.buildingLv('dorm'))]; },
    cmdCost() { return D.CMD_COST[this.buildingLv('strategy')]; },
    tacticUnlocked(key) { return this.buildingLv('strategy') >= D.TACTIC_UNLOCK[key]; },
    trainingShare() { return D.TRAINING_SHARE[this.buildingLv('training')]; },
    /** 建てる・レベルを上げるのに必要なものと、できるかどうか */
    buildInfo(k) {
      const lv = this.buildingLv(k);
      const def = D.BUILDINGS[k];
      if (lv >= D.BUILDING_MAX) return { can: false, reason: 'max', lv };
      const next = lv + 1;
      const cost = D.BUILD_COST[next];
      const req = D.BUILD_REQ[next];
      const price = Object.assign({ gold: cost }, D.BUILD_RES[next]);
      const base = { lv, next, cost, req, price };
      if (def.prod && next > this.fortLv('wall')) return Object.assign({ can: false, reason: 'wall' }, base);
      if (this.state.cleared < req) return Object.assign({ can: false, reason: 'floor' }, base);
      const l = this.lack(price);
      if (l) return Object.assign({ can: false, reason: l }, base);
      return Object.assign({ can: true }, base);
    },
    build(k) {
      const info = this.buildInfo(k);
      if (!info.can) return Object.assign({ ok: false }, info);
      this.pay(info.price);
      this.state.base.buildings[k] = info.next;
      this.save();
      return { ok: true, lv: info.next, cost: info.cost, isNew: info.next === 1 };
    },
    /** 建っている施設（下の階から） */
    floorsBuilt() { return D.BUILDING_ORDER.filter(k => this.buildingLv(k) > 0); },

    // ---------- 世界の難易度・滅んだ世界 ----------
    difficulty() { return D.DIFFICULTIES[this.state.difficulty]; },
    /** 区域のボスを倒して、その地方を取り戻したか */
    zoneCleared(zi) { return this.state.cleared >= (zi + 1) * D.FLOORS_PER_ZONE; },
    landFreed(landId) { const zi = D.ZONES.findIndex(z => z.land === landId); return zi >= 0 && this.zoneCleared(zi); },
    /** その英雄がいま思い出している記憶の数（★2で1つ、★5で4つ） */
    memoryCount(id) { return Math.min(4, this.owned(id).star - 1); },

    // ---------- 英雄ごとの作戦（戦略室 Lv5） ----------
    heroTarget(id) { const t = this.state.heroTactics[id]; return t ? t.target : null; },
    setHeroTarget(id, target) {
      if (!target) delete this.state.heroTactics[id];
      else this.state.heroTactics[id] = { target };
      this.save();
    },

    /** 戦闘に渡す設定（難易度・命令ゲージ） */
    battleOptions() { return { leader: this.leader(), enemyMult: this.difficulty().enemy, cmdCost: this.cmdCost(), potions: Object.assign({}, this.state.potions), potionG: Object.fromEntries(Object.entries(this.state.potionG || {}).map(([k, a]) => [k, a.slice()])), rels: (a, b) => this.rel(a, b), seed: this.state.seed, scout: this.fortLv('tower') }; },

    // ---------- 能力値・術・技（第10版） ----------
    attrs(id) { return E.attrsOf(D.heroById[id], this.owned(id)); },
    /** 術の一覧 [{ art, rank, lv, exp, next, name, p（次の Lv までの割合）, max（Lv10）, over（進化までの割合）, top（極） }]（まだ覚えていない術の練度も） */
    arts(id) {
      const h = this.owned(id);
      const out = Object.entries(h.arts || {}).map(([art, exp]) => {
        const rank = E.artRank(h.arts, art);
        const nx = D.ART_RANKS[rank + 1];
        const L = E.artLevel(h.arts, art);
        const step = L.span / D.SKILL_MAX_LV;
        const max = L.lv >= D.SKILL_MAX_LV;
        const over = max && !L.top ? Math.min(1, ((h.artOver || {})[art] || 0) / (L.span * D.ART_OVER)) : 0;
        return { art, rank, lv: L.lv, exp, next: nx ? nx.exp : null, name: E.artName(art, rank), p: max ? 1 : Math.min(1, (exp - L.base - (L.lv - 1) * step) / step), max, over, top: L.top };
      }).sort((a, b) => b.exp - a.exp);
      for (const [art, p] of Object.entries(h.artProgress || {})) if (p > 0) out.push({ art, rank: -1, exp: p, next: D.ART_LEARN, name: D.ARTS[art].name + '（修行中）' });
      return out;
    },
    techs(id) {
      const o = this.owned(id);
      return (o.techs || []).map(t => {
        const L = E.techLevel(o, t), max = L.lv >= D.SKILL_MAX_LV, top = L.r >= D.TECH_RANKS.length - 1;
        return Object.assign({ id: t }, D.TECHS[t], { r: L.r, rank: D.TECH_RANKS[L.r].key, lv: L.lv, max, top, p: max ? 1 : Math.min(1, L.xp / D.TECH_NEED(L.lv)), over: max && !top ? Math.min(1, L.over / D.TECH_OVER) : 0 });
      });
    },
    /** 第52版: スキルの伸びの倍率（全体をゆっくりに。その術に使う能力の才能が S なら速い） */
    skillGrowth(id, art) {
      const tal = this.talents(id) || {};
      return D.SKILL_GROWTH * D.SKILL_TALENT[tal[D.ART_STAT[art] || 'str'] || 0];
    },
    /** 第52版: その術の伸びが速いか（才能 S） */
    skillGifted(id, art) { const tal = this.talents(id) || {}; return (tal[D.ART_STAT[art] || 'str'] || 0) >= 4; },
    /** 第39版: 技を使った回数を足す。Lv が上がったり、進化したりしたら返す */
    addTechUse(id, t, n) {
      const o = this.owned(id);
      if (!o || !D.TECHS[t] || !(o.techs || []).includes(t) || n <= 0) return null;
      n = Math.round(n * this.skillGrowth(id, D.TECHS[t].art) * 100) / 100;
      if (!o.techLv) o.techLv = {};
      const L = E.techLevel(o, t);
      const from = { r: L.r, lv: L.lv };
      let { r, lv, xp, over } = L;
      xp = Math.round((xp + n) * 100) / 100;
      while (lv < D.SKILL_MAX_LV && xp >= D.TECH_NEED(lv)) { xp -= D.TECH_NEED(lv); lv++; }
      if (lv >= D.SKILL_MAX_LV) { over += xp; xp = 0; }
      let evolved = false;
      if (lv >= D.SKILL_MAX_LV && r < D.TECH_RANKS.length - 1 && over >= D.TECH_OVER) { r++; lv = 1; over = 0; evolved = true; }
      if (r >= D.TECH_RANKS.length - 1 && lv >= D.SKILL_MAX_LV) over = 0;
      o.techLv[t] = { r, lv, xp, over };
      return (lv !== from.lv || r !== from.r) ? { kind: 'tech', id: t, name: D.TECHS[t].name, rank: D.TECH_RANKS[r].key, lv, evolved } : null;
    },
    /** 第39版: スキルの覚醒（極限の戦いで）。術は次の級へ、技は次のランクへ */
    awakenSkill(id, a) {
      const o = this.owned(id);
      if (!o) return null;
      if (a.kind === 'art') {
        const L = E.artLevel(o.arts, a.art);
        if (!L || L.top) return null;
        o.arts[a.art] = L.cap + 1;
        if (o.artOver) delete o.artOver[a.art];
        const r = E.artRank(o.arts, a.art);
        return { kind: 'art', art: a.art, rank: r, lv: 1, name: E.artName(a.art, r), evolved: true, awakened: true };
      }
      if (a.kind === 'tech' && (o.techs || []).includes(a.id)) {
        if (!o.techLv) o.techLv = {};
        const L = E.techLevel(o, a.id);
        if (L.r >= D.TECH_RANKS.length - 1) return null;
        o.techLv[a.id] = { r: L.r + 1, lv: 1, xp: 0, over: 0 };
        return { kind: 'tech', id: a.id, name: D.TECHS[a.id].name, rank: D.TECH_RANKS[L.r + 1].key, lv: 1, evolved: true, awakened: true };
      }
      return null;
    },
    /** 術の練度を足す。級が上がったり、新しく覚えたりしたら返す */
    addArtExp(id, art, n) {
      const h = this.owned(id);
      if (!h || !D.ARTS[art] || n <= 0) return null;
      n = Math.max(1, Math.round(n * this.skillGrowth(id, art)));   // 第52版: ゆっくり伸びる（才能 S は速い）
      if (h.arts[art] == null) {
        h.artProgress[art] = (h.artProgress[art] || 0) + n;
        if (h.artProgress[art] < D.ART_LEARN) return null;
        delete h.artProgress[art];
        h.arts[art] = 0;
        return { art, rank: 0, learned: true, name: E.artName(art, 0) };
      }
      // 第39版: 級の中は Lv1〜10。Lv10 になったら練度は止まり、そのあとの修行は「進化」の目盛りにたまる
      const L0 = E.artLevel(h.arts, art);
      let add = Math.round(n);
      const room = L0.cap - h.arts[art];
      if (add > room) {
        const extra = add - Math.max(0, room);
        h.arts[art] = L0.cap;
        if (!L0.top) {
          if (!h.artOver) h.artOver = {};
          h.artOver[art] = (h.artOver[art] || 0) + extra;
          if (h.artOver[art] >= L0.span * D.ART_OVER) {
            h.arts[art] = L0.cap + 1; delete h.artOver[art];
            const r = E.artRank(h.arts, art);
            return { art, rank: r, lv: 1, name: E.artName(art, r), evolved: true };
          }
        }
      } else h.arts[art] += add;
      const L1 = E.artLevel(h.arts, art);
      if (L1.t > L0.t) return { art, rank: L1.t, lv: L1.lv, name: E.artName(art, L1.t), evolved: true };
      return L1.lv > L0.lv ? { art, rank: L1.t, lv: L1.lv, name: E.artName(art, L1.t), lvUp: true } : null;
    },

    // ---------- リーダー（第9版） ----------
    /** パーティーのリーダー（決めていなければ、編成の先頭） */
    leader() {
      const s = this.state;
      const ids = s.party.filter(Boolean);
      return ids.includes(s.leader) ? s.leader : (ids[0] || null);
    },
    setLeader(id) {
      if (!this.state.party.includes(id)) return false;
      this.state.leader = id;
      this.save();
      return true;
    },

    // ---------- 武器（第7版） ----------
    weaponOf(id) { const h = this.owned(id); return h ? h.weapon : null; },
    weaponFits(id, w) { const def = D.heroById[id]; w = w === undefined ? this.weaponOf(id) : w; return !!w && !!def && D.WEAPONS[w.type].classes.includes(def.cls); },
    fitTypes(id) { return fitTypes(D.heroById[id].cls); },
    weaponName(w) { const e = D.epithet(w); return e ? e.full : E.weaponName(w); },   // 第120版: S級は特別な名前
    weaponRank(w) { return E.weaponRank(w); },
    weaponItems() { return this.state.items.filter(it => it.kind === 'weapon'); },
    /** はじめの1本（木の武器・無料）をもらえるか */
    canClaimStarter(id) { const h = this.owned(id); return !!h && !h.weapon && !h.starter; },
    claimStarter(id, type) {
      const h = this.owned(id);
      if (!this.canClaimStarter(id) || !this.fitTypes(id).includes(type)) return false;
      h.weapon = { type, tier: 0 };
      h.starter = true;
      this.save();
      return true;
    },
    // ---------- 第54版: 鍛冶（鍛冶場で、鍛冶の術を持つ英雄が、鉱石＋魔物の素材で作る） ----------
    /** 鍛冶の級（-2 = 鍛冶を知らない・-1 = 覚えかけ・0 下級〜3 極）と Lv */
    smithRank(id) {
      const h = this.owned(id);
      if (!h) return { r: -2, lv: 0 };
      if (h.arts.smith == null) return { r: (h.artProgress.smith || 0) > 0 ? -1 : -2, lv: 0, progress: h.artProgress.smith || 0 };
      const L = E.artLevel(h.arts, 'smith');
      return { r: L.t, lv: L.lv };
    },
    /** 鍛冶のできる英雄（腕のいい順）。覚えかけの英雄も入る */
    smiths() {
      return Object.keys(this.state.heroes).filter(id => this.smithRank(id).r >= -1 && !(this.owned(id).injured > 0))
        .sort((a, b) => { const A = this.smithRank(a), B = this.smithRank(b); return B.r - A.r || B.lv - A.lv || (B.progress || 0) - (A.progress || 0); });
    },
    /** 作るのに要るもの { need: 費用, mats: 魔物の素材の数, smith: 要る鍛冶の級, armory: 要る鍛冶場のレベル }。第74版: method = 鍛冶の方法 */
    forgeNeed(kind, type, tier, method, alloy) {
      const F = D.FORGE_NEED[tier];
      if (!F) return null;
      const M = D.FORGE_METHODS[method] || D.FORGE_METHODS.forge;
      const need = Object.assign({}, F.need);
      const mix = D.cleanAlloy(tier, alloy) || [];
      for (const t of mix) need[D.ALLOY_ORE[t].key] = D.ALLOY_ORE[t].n;
      let mats = F.mats;
      if (kind === 'armor') {
        delete need.wood;
        const A = D.ARMOR_NEED[armorType(type)];
        for (const k of ORE_KEYS) if (need[k]) need[k] = Math.max(1, Math.round(need[k] * A.ore));
        if (A.mana) need.mana = (need.mana || 0) + A.mana * tier;
        mats += A.mats;
      }
      if (M.ore !== 1) for (const k of ORE_KEYS) if (need[k]) need[k] = Math.max(1, Math.round(need[k] * M.ore));
      if (M.mana) need.mana = (need.mana || 0) + M.mana * Math.max(1, tier);
      const top = Math.max(tier, ...mix);      // 混ぜる鉱石も、扱える腕と鍛冶場が要る
      return { need, mats, smith: Math.max(F.smith, D.FORGE_NEED[top].smith), armory: Math.max(Math.min(5, top), M.lv || 1) };
    },
    /** 作れるか。理由（armory / smith / mats / 足りない物の名前）を返す。作れるなら null */
    forgeBlock(kind, type, tier, mat, smithId, method, alloy) {
      const N = this.forgeNeed(kind, type, tier, method, alloy);
      if (!N || (kind === 'weapon' && (!D.WEAPONS[type] || D.WEAPONS[type].special)) || (kind === 'armor' && (tier < 1 || tier > 5))) return 'bad';
      if (this.buildingLv('armory') < N.armory) return 'armory';
      const sid = smithId || this.smiths()[0];
      if (!sid) return 'nosmith';
      if (this.smithRank(sid).r < N.smith) return 'smith';
      if (N.mats) {
        if (!mat || !D.MATERIALS[mat] || !D.MATERIALS[mat].fam) return 'mat';
        if ((this.state.mats[mat] || 0) < N.mats) return 'matcount';
      }
      return this.lack(N.need);
    },
    /** 第72版: 鍛冶の腕（0〜1）。級 × 10 ＋ Lv を 40 で割る（覚えかけは 0） */
    smithSkill(id) { const R = this.smithRank(id); return R.r < 0 ? 0 : Math.max(0, Math.min(1, (R.r * 10 + R.lv) / 40)); },
    /** 第74版: ミニゲームの難しさ（鍛冶・ポーション共通）。diff = 難易度（0 最下級〜7 超地獄級）、skill = 作る英雄の腕、order = 工程の順
     *  wide = 当たりの幅の倍率（大きいほどやさしい）、slow = 動きのゆっくりさ（大きいほどやさしい）、phases = 遊ぶ工程（難易度の数だけ） */
    craftParams(diff, skill, order) {
      const C = D.CRAFT_DIFF[diff];
      if (!C) return null;
      skill = Math.max(0, Math.min(1, skill || 0));
      return { diff, name: C.name, raise: C.raise, skill, wide: C.wide * (1 + D.FORGE_SKILL.width * skill), slow: (1 + D.FORGE_SKILL.time * skill) / C.speed, phases: order.slice(0, diff + 1), level: diff };
    },
    forgeGameParams(diff, smithId, method) { return this.craftParams(diff, this.smithSkill(smithId), (D.FORGE_METHODS[method] || D.FORGE_METHODS.forge).order); },
    /** 第74版: ミニゲームの点（0〜100）→ 等級をいくつ上げるか（難易度で上限が違う。下手だと 2 つまで下がる） */
    craftRaise(score, diff, skill) {
      const C = D.CRAFT_DIFF[diff] || D.CRAFT_DIFF[0];
      const pts = Math.max(0, Math.min(100, Number(score) || 0)) + D.FORGE_SKILL.points * Math.max(0, Math.min(1, skill || 0));
      return Math.max(-2, Math.min(C.raise, Math.round((pts - 50) / 50 * C.raise)));
    },
    /** ミニゲームをしない「おまかせ」: 腕と運で -1〜+1 */
    autoRaise(skill) { return Math.max(-1, Math.min(1, Math.round(-0.4 + skill * 1.5 + (this.rng() - 0.5) * 1.6))); },
    /** 第120版: 出来の点（作る英雄の腕を足す）と評価 */
    forgePoints(score, skill) { return Math.max(0, Math.min(100, Number(score) || 0)) + D.FORGE_SKILL.points * Math.max(0, Math.min(1, skill || 0)); },
    forgeEval(score, skill) { const p = Math.round(this.forgePoints(score, skill)); return D.FORGE_EVAL.find(E => p >= E[0])[1]; },
    /** 第120版: S級の条件で決まる、等級の上限。c = { diff, excellent, awase, mat }（おまかせは null） */
    forgeCap(c) {
      let cap = D.EPI_G - 1;
      if (c && c.excellent) for (const R of D.S_RULE) if (c.diff >= R.diff && (!R.awase || c.awase) && (!R.boss || (D.MATERIALS[c.mat] || {}).boss)) cap = R.g;
      return cap;
    },
    /** 第74版: 鉱石のもとの等級と、その難易度で出せるいちばん上の等級（mat = 魔物の素材。省くとボスの素材を使うとして） */
    forgeBase(kind, tier, alloy) { return ((kind === 'armor' ? D.GRADE_BASE_A : D.GRADE_BASE_W)[tier] || 0) + ((D.cleanAlloy(tier, alloy) || []).some(t => t > tier) ? 1 : 0); },
    /** 第120版: 混ぜた鉱石の効き目（鉱石ごとの分 ＋ 相性のいい組み合わせの分） */
    alloyFx(tier, alloy) {
      const a = D.cleanAlloy(tier, alloy), A = D.alloyOf(tier, a), fx = {}; if (!a) return null;
      for (const F of a.map(t => D.ALLOY_ORE[t].fx).concat(A ? [A.fx] : [])) for (const [k, v] of Object.entries(F)) fx[k] = Math.round(((fx[k] || 0) + v) * 1000) / 1000;
      return fx;
    },
    forgeMaxGrade(kind, tier, diff, method, mat, alloy) {
      const M = D.FORGE_METHODS[method] || D.FORGE_METHODS.forge;
      return Math.max(0, Math.min(this.forgeCap({ diff, excellent: true, awase: true, mat: mat === undefined ? 'eaterEye' : mat }), this.forgeBase(kind, tier, alloy) + (M.grade || 0) + (D.CRAFT_DIFF[diff] || D.CRAFT_DIFF[0]).raise));
    },
    /** 第74版: 等級の効き目（＋α の効き目に倍率を掛け、A- から・S- からの特別な効き目と、方法の効き目を足す） */
    gradeFx(kind, g, base, mat, method, mix) {
      const fx = {};
      const m = mat ? matFx(mat) : null;
      const k0 = kind === 'weapon' ? 'weapon' : 'armor';
      const f = Math.max(0.6, Math.min(2, 1 + 0.1 * (g - base)));
      if (m) for (const [k, v] of Object.entries(m)) fx[k] = v * f;
      const ex = D.GRADE_EXTRA.filter(E => g >= E.g).pop();
      if (ex) for (const [k, v] of Object.entries(ex[k0])) fx[k] = (fx[k] || 0) + v;
      const M = D.FORGE_METHODS[method];
      if (M && M.fx) for (const [k, v] of Object.entries(M.fx[k0])) fx[k] = (fx[k] || 0) + v;
      if (mix) for (const [k, v] of Object.entries(mix)) fx[k] = (fx[k] || 0) + v;
      for (const k of Object.keys(fx)) fx[k] = Math.round(fx[k] * 1000) / 1000;
      return Object.keys(fx).length ? fx : null;
    },
    /** 作る。mat = 「＋α」に使う魔物の素材、smithId = 作る英雄（なければいちばん腕のいい英雄）、heroId があればその英雄に持たせる
     *  play = ミニゲームの結果 { diff, score }（なければ「おまかせ」）。第74版: method = 鍛冶の方法。等級 g（E-〜S+）が決まる */
    forgeItem(kind, type, tier, mat, smithId, heroId, play, method, alloy) {
      const s = this.state;
      method = D.FORGE_METHODS[method] ? method : 'forge';
      const M = D.FORGE_METHODS[method];
      const sid = smithId || this.smiths()[0];
      const block = this.forgeBlock(kind, type, tier, mat, sid, method, alloy);
      if (block) return { ok: false, reason: block };
      const N = this.forgeNeed(kind, type, tier, method, alloy), mix = D.cleanAlloy(tier, alloy);
      this.pay(N.need);
      const useMat = N.mats ? mat : null;
      if (useMat) { s.mats[useMat] -= N.mats; if (s.mats[useMat] <= 0) delete s.mats[useMat]; }
      const played = !!(play && D.CRAFT_DIFF[play.diff] && play.score != null);
      const skill = this.smithSkill(sid);
      const raise = played ? this.craftRaise(play.score, play.diff, skill) : this.autoRaise(skill);
      const base = this.forgeBase(kind, tier, mix), evalName = played ? this.forgeEval(play.score, skill) : null;
      const cap = this.forgeCap(played ? { diff: play.diff, excellent: evalName === 'Excellent', awase: !!play.awase, mat: useMat } : null);   // 第120版: S級の条件
      const g = Math.max(0, Math.min(cap, base + raise + (M.grade || 0)));
      const fx = this.gradeFx(kind, g, base, useMat, method, this.alloyFx(tier, mix));
      const item = { uid: s.nextUid++, kind, tier, g, smith: D.heroById[sid].name };
      if (method !== 'forge') item.method = method;
      if (kind === 'weapon') item.type = type; else item.type = armorType(type);
      if (useMat) item.mat = useMat;
      if (mix) item.alloy = mix;
      if (fx) item.fx = fx;
      item.name = equipName(kind, item.type, tier, useMat, null, mix);
      s.items.push(item);
      nameRares(s);   // 第120版: S級なら特別な名前が付く
      // ミニゲームで良い出来・難しい難易度だと、鍛冶の腕も多く上がる
      const expMul = played ? (1 + 0.5 * Math.max(0, Math.min(100, play.score)) / 100) * (1 + 0.08 * play.diff) : 1;
      const up = this.addArtExp(sid, 'smith', Math.round((D.SMITH_EXP.forge[tier] || 8) * expMul));
      if (heroId) this.equip(heroId, item.uid);
      this.save();
      return { ok: true, item, smith: sid, smithUp: up, g, raise, base, played, eval: evalName };
    },

    // ---------- 第74版: 錬金（ポーション作り）。作る英雄の錬金の腕・薬草・ミニゲームで、等級と作れる数が決まる ----------
    alchRank(id) {
      const h = this.owned(id);
      if (!h) return { r: -2, lv: 0 };
      if (h.arts.alchemy == null) return { r: (h.artProgress.alchemy || 0) > 0 ? -1 : -2, lv: 0, progress: h.artProgress.alchemy || 0 };
      const L = E.artLevel(h.arts, 'alchemy');
      return { r: L.t, lv: L.lv };
    },
    alchSkill(id) { const R = this.alchRank(id); return R.r < 0 ? 0 : Math.max(0, Math.min(1, (R.r * 10 + R.lv) / 40)); },
    /** ポーションを作れる英雄（だれでも手伝える。腕のいい順。けが人は除く） */
    alchemists() {
      return Object.keys(this.state.heroes).filter(id => !(this.owned(id).injured > 0))
        .sort((a, b) => { const A = this.alchRank(a), B = this.alchRank(b); return B.r - A.r || B.lv - A.lv || (B.progress || 0) - (A.progress || 0); });
    },
    herbs() { return Object.keys(D.MATERIALS).filter(k => D.MATERIALS[k].herb && k !== 'herb'); },
    brewNeed(key, extra) {
      const P = D.POTIONS[key];
      if (!P) return null;
      const need = { mana: P.mana || 0, herb: D.POTION_HERB[key] };
      if (extra && D.MATERIALS[extra] && D.MATERIALS[extra].herb && extra !== 'herb') need[extra] = 1;
      return need;
    },
    brewBlock(key, extra, alchId) {
      if (!D.POTIONS[key]) return 'bad';
      if (!this.canBrew(key)) return 'alchemy';
      if (this.potionTotal() >= this.potionCap()) return 'cap';
      if (!alchId || !this.owned(alchId) || this.owned(alchId).injured > 0) return 'noalch';
      return this.lack(this.brewNeed(key, extra));
    },
    brewParams(diff, alchId) { return this.craftParams(diff, this.alchSkill(alchId), D.POTION_ORDER); },
    brewMaxGrade(key, extra, diff) { const H = D.MATERIALS[extra] || {}; return Math.max(0, Math.min(D.GRADE_MAX, D.POTION_BASE_G[key] + (H.g || 0) + (D.CRAFT_DIFF[diff] || D.CRAFT_DIFF[0]).raise)); },
    /** 作る。play = { diff, score }（なければおまかせ）。返り値 { ok, n: 作った数, g: 等級, ... } */
    brewPotion(key, extra, alchId, play) {
      const s = this.state;
      alchId = alchId || this.alchemists()[0];
      const block = this.brewBlock(key, extra, alchId);
      if (block) return { ok: false, reason: block };
      const need = this.brewNeed(key, extra);
      this.pay(need);
      const H = (extra && need[extra]) ? D.MATERIALS[extra] : {};
      const played = !!(play && D.CRAFT_DIFF[play.diff] && play.score != null);
      const skill = this.alchSkill(alchId);
      const raise = played ? this.craftRaise(play.score, play.diff, skill) : this.autoRaise(skill);
      const g = Math.max(0, Math.min(D.GRADE_MAX, D.POTION_BASE_G[key] + raise + (H.g || 0)));
      const pts = played ? Math.max(0, Math.min(100, play.score)) + D.FORGE_SKILL.points * skill : 0;
      let n = played ? 1 + (pts >= 60 ? 1 : 0) + (pts >= 90 ? 1 : 0) : 1 + (this.rng() < 0.2 + skill * 0.3 ? 1 : 0);
      n += H.n || 0;
      n = Math.max(1, Math.min(n, this.potionCap() - this.potionTotal()));
      this.addPotion(key, g, n);
      const expMul = played ? (1 + 0.5 * Math.max(0, Math.min(100, play.score)) / 100) * (1 + 0.08 * play.diff) : 1;
      const up = this.addArtExp(alchId, 'alchemy', Math.round(D.ALCH_EXP[key] * expMul));
      this.save();
      return { ok: true, key, n, g, raise, alch: alchId, alchUp: up, played, extra: H.name ? extra : null };
    },
    addPotion(key, g, n) {
      const s = this.state;
      if (!s.potionG) s.potionG = { lesser: [], mid: [], high: [] };
      if (!s.potionG[key]) s.potionG[key] = [];
      for (let i = 0; i < n; i++) s.potionG[key].push(g);
      s.potionG[key].sort((a, b) => b - a);
      s.potions[key] = (s.potions[key] || 0) + n;
    },
    /** 使ったポーションを減らす（戦いの中と同じく、強い順に使う） */
    takePotions(key, n) {
      const s = this.state;
      n = Math.min(n, s.potions[key] || 0);
      s.potions[key] -= n;
      if (s.potionG && s.potionG[key]) s.potionG[key].splice(0, n);
    },
    equipName, matFx,
    /** 拾った武器を倉庫に入れる */
    addWeaponItem(w) {
      const c = cleanWeapon(w);
      if (!c) return null;
      const item = Object.assign({ uid: this.state.nextUid++, kind: 'weapon' }, c);
      this.state.items.push(item);
      return item;
    },

    // ---------- 装備（鍛冶場） ----------
    maxForgeTier() { return this.buildingLv('armory'); },
    /** 第52版: 防具の名前（「鋼の重鎧」など）。it は倉庫の防具か { tier, type } */
    armorName(it) { const e = it && it.tier && D.epithet(it); return e ? e.full : it && it.tier ? (it.name || `${D.EQUIP_TIERS[it.tier].name}の${D.ARMORS[armorType(it.type)].name}`) : 'なし'; },
    /** 第120版: 特別な名前になる前の、素材と種類の名前 */
    plainName(it) { return it.kind === 'armor' ? it.name || `${D.EQUIP_TIERS[it.tier].name}の${D.ARMORS[armorType(it.type)].name}` : E.weaponName(it); },
    itemName(it) { return it.kind === 'armor' ? this.armorName(it) : this.weaponName(it); },
    /** 英雄が着ている防具（倉庫の防具と同じ形） */
    armorOf(id) { const h = this.owned(id); return h && h.equip.armor ? armorItemOf(h.equip, 0) : null; },
    armorFor(id) { return armorFor(D.heroById[id].cls); },
    /** 倉庫の装備を英雄に持たせる（持っていた装備は倉庫に戻る） */
    equip(heroId, uid) {
      const s = this.state;
      const h = this.owned(heroId);
      const i = s.items.findIndex(it => it.uid === uid);
      if (!h || i < 0) return false;
      const item = s.items[i];
      s.items.splice(i, 1);
      if (item.kind === 'weapon') {
        if (h.weapon) s.items.push(Object.assign({ uid: s.nextUid++, kind: 'weapon' }, h.weapon));
        h.weapon = cleanWeapon(item);
        h.starter = true;
      } else {
        if (h.equip.armor) s.items.push(armorItemOf(h.equip, s.nextUid++));
        h.equip = { armor: item.tier, armorType: armorType(item.type), armorQ: item.q, armorG: item.g, armorMethod: item.method, armorMat: item.mat, armorAlloy: item.alloy, armorFx: item.fx, armorName: item.name, armorSmith: item.smith, armorEpi: item.epi };
      }
      this.save();
      return true;
    },
    unequip(heroId, kind) {
      const h = this.owned(heroId);
      if (!h) return false;
      if (kind === 'weapon') {
        if (!h.weapon) return false;
        this.state.items.push(Object.assign({ uid: this.state.nextUid++, kind: 'weapon' }, h.weapon));
        h.weapon = null;
      } else {
        if (!h.equip[kind]) return false;
        this.state.items.push(armorItemOf(h.equip, this.state.nextUid++));
        h.equip = { armor: 0, armorType: h.equip.armorType };
      }
      this.save();
      return true;
    },

    // ---------- ポーション（錬金場。第54版: 初級・中級・上級） ----------
    potionCap() { return D.POTION_CAP[this.buildingLv('alchemy')]; },
    potionTotal() { return Object.values(this.state.potions).reduce((a, b) => a + b, 0); },
    canBrew(key) { return this.buildingLv('alchemy') >= D.POTIONS[key].lv; },
    /** おまかせでポーションを作る（いちばん腕のいい英雄が、薬草だけで） */
    brew(key) { return this.brewPotion(key, null, this.alchemists()[0], null); },

    // ---------- 第54版: 倉庫の合成（星のかけら → 昇級石・鉄鉱石 → 鋼塊・星鉄鉱石 → オリハルコン塊） ----------
    synthCost(key, n) { const R = D.SYNTH[key]; if (!R) return null; const c = {}; for (const [k, v] of Object.entries(R.from)) c[k] = v * (n || 1); return c; },
    canSynth(key) { return !!D.SYNTH[key] && this.buildingLv('storage') >= D.SYNTH[key].lv; },
    /** いくつ作れるか */
    synthMax(key) {
      const R = D.SYNTH[key];
      if (!R || !this.canSynth(key)) return 0;
      let n = 9999;
      for (const [k, v] of Object.entries(R.from)) { const have = k === 'shards' ? this.state.shards : D.RES_KEYS.includes(k) ? this.state.res[k] || 0 : this.state.mats[k] || 0; n = Math.min(n, Math.floor(have / v)); }
      return n;
    },
    synth(key, n) {
      n = Math.max(1, int(n, 1));
      if (!this.canSynth(key)) return { ok: false, reason: 'storage' };
      const cost = this.synthCost(key, n);
      const l = this.lack(cost);
      if (l) return { ok: false, reason: l };
      this.pay(cost);
      this.state.mats[key] = (this.state.mats[key] || 0) + n;
      this.save();
      return { ok: true, key, n };
    },
    matCount(k) { return this.state.mats[k] || 0; },
    /** 装備の「＋α」に使える魔物の素材（持っているもの） */
    forgeMats() { return Object.keys(this.state.mats).filter(k => D.MATERIALS[k] && D.MATERIALS[k].fam && this.state.mats[k] > 0).sort((a, b) => D.MATERIALS[b].grade - D.MATERIALS[a].grade); },

    // ---------- 英雄からの提案（待機所） ----------
    /** 戦闘のあとなどに、英雄が提案をすることがある。できた提案を返す */
    maybePropose(force) {
      const s = this.state;
      const plaza = this.buildingLv('plaza');
      if (s.proposals.length >= D.PLAZA_MAX[plaza]) return null;
      if (!force && this.rng() > D.PLAZA_CHANCE[plaza]) return null;
      const ids = Object.keys(s.heroes).filter(id => !s.proposals.some(p => p.heroId === id));
      if (!ids.length) return null;
      const heroId = ids[Math.floor(this.rng() * ids.length)];
      const h = this.owned(heroId);
      const def = D.heroById[heroId];
      const kinds = ['feast', 'tactic'];   // 第57版: 「特訓」はなくした
      if (!this.inParty(heroId)) kinds.push('join', 'join');
      if (this.buildingLv('alchemy') >= 1 && this.potionTotal() < this.potionCap()) kinds.push('potion');
      const kind = kinds[Math.floor(this.rng() * kinds.length)];
      const p = { id: s.nextUid++, heroId, kind, data: {} };
      if (kind === 'feast') p.data.food = 60;
      if (kind === 'tactic') {
        const wish = { brave: ['stance', 'attack'], careful: ['stance', 'defend'], caring: ['healLine', 0.7], loyal: ['stance', 'balance'], whimsical: ['target', 'auto'] }[def.pers];
        p.data = this.tacticUnlocked(wish[0]) ? { key: wish[0], value: wish[1] } : { key: 'stance', value: def.pers === 'brave' ? 'attack' : 'defend' };
        if (s.tactics[p.data.key] === p.data.value) p.data = { key: 'stance', value: s.tactics.stance === 'attack' ? 'balance' : 'attack' };
      }
      if (kind === 'potion') { p.data.potion = 'lesser'; p.data.mana = D.POTIONS.lesser.mana; }
      s.proposals.push(p);
      this.save();
      return p;
    },
    /** 提案の文（「〜が〜を提案しています」） */
    proposalText(p) {
      const n = D.heroById[p.heroId].name;
      let what = D.PROPOSALS[p.kind].name;
      if (p.kind === 'tactic' && D.TACTICS[p.data.key]) {
        const opt = D.TACTICS[p.data.key].options.find(o => o.value === p.data.value);
        what = p.data.key === 'stance' ? `作戦「${opt ? opt.name : ''}」` : `作戦「${D.TACTICS[p.data.key].label}: ${opt ? opt.name : ''}」`;
      }
      if (p.kind === 'potion') what = `${(D.POTIONS[p.data.potion] || D.POTIONS.lesser).name}づくり`;   // 第57版: 古い薬の名前でも落ちない
      return `${n}が${what}を提案しています`;
    },
    answerProposal(pid, accept) {
      const s = this.state;
      const i = s.proposals.findIndex(p => p.id === pid);
      if (i < 0) return { ok: false, reason: 'none' };
      const p = s.proposals[i];
      const h = this.owned(p.heroId);
      if (!accept) {
        s.proposals.splice(i, 1);
        h.trust = clampTrust(h.trust - 2);
        this.save();
        return { ok: true, accepted: false, trust: -2 };
      }
      const price = { food: p.data.food || 0, mana: p.data.mana || 0 };   // 第57版: 金貨は使わない
      const l = this.lack(price);
      if (l) return { ok: false, reason: l, price };
      this.pay(price);
      let detail = '';
      if (p.kind === 'join') {
        if (!this.inParty(p.heroId)) {
          const empty = s.party.indexOf(null);
          if (empty >= 0) s.party[empty] = p.heroId;
          else { const weakest = this.partyIds().reduce((m, id) => (this.power(id) < this.power(m) ? id : m)); s.party[s.party.indexOf(weakest)] = p.heroId; detail = `${D.heroById[weakest].name}と交代した`; }
        }
      }
      if (p.kind === 'tactic') s.tactics[p.data.key] = p.data.value;
      if (p.kind === 'feast') for (const id of Object.keys(s.heroes)) s.heroes[id].trust = clampTrust(s.heroes[id].trust + 2);
      if (p.kind === 'potion') { if (this.potionTotal() < this.potionCap()) this.addPotion(p.data.potion, D.POTION_BASE_G[p.data.potion], 1); }
      const d = D.PROPOSALS[p.kind].trust;
      h.trust = clampTrust(h.trust + d);
      s.proposals.splice(s.proposals.findIndex(x => x.id === pid), 1);
      this.save();
      return { ok: true, accepted: true, trust: d, price, detail };
    },

    // ---------- 英雄 ----------
    owned(id) { return this.state.heroes[id] || null; },
    def(id) { return D.heroById[id]; },
    star(id) { return this.owned(id).star; },
    maxLv(id) { return D.STARS[this.star(id)].maxLv; },
    rowOf(id) { return this.state.rows[id] || D.CLASSES[D.heroById[id].cls].row; },
    stats(id) { return E.heroStats(D.heroById[id], this.owned(id)); },
    power(id) { return E.power(this.stats(id)); },
    trustTier(id) { return E.trustTier(this.owned(id).trust); },

    ownedList() {
      return Object.keys(this.state.heroes).sort((a, b) => {
        const ha = this.state.heroes[a], hb = this.state.heroes[b];
        return hb.star - ha.star || hb.lv - ha.lv || D.HEROES.indexOf(D.heroById[a]) - D.HEROES.indexOf(D.heroById[b]);
      });
    },

    partyIds() { return this.state.party.filter(id => id && !this.isInjured(id)); },

    partyForBattle() {
      const perHero = this.tacticUnlocked('perHero');
      return this.partyIds().map(id => ({
        def: D.heroById[id],
        owned: JSON.parse(JSON.stringify(this.owned(id))),
        row: this.rowOf(id),
        tactic: perHero && this.heroTarget(id) ? { target: this.heroTarget(id) } : null,
      }));
    },

    partyPower() { return this.partyIds().reduce((s, id) => s + this.power(id), 0); },
    inParty(id) { return this.state.party.includes(id); },

    togglePartyMember(id) {
      const p = this.state.party;
      const i = p.indexOf(id);
      if (i >= 0) { p[i] = null; this.save(); return 'removed'; }
      const empty = p.indexOf(null);
      if (empty < 0) return 'full';
      p[empty] = id;
      this.save();
      return 'added';
    },

    removeFromSlot(i) { this.state.party[i] = null; this.save(); },

    toggleRow(id) {
      this.state.rows[id] = this.rowOf(id) === 'front' ? 'back' : 'front';
      this.save();
      return this.state.rows[id];
    },

    /** おすすめ編成: 戦士1・僧侶1を優先し、残りを戦力の高い順に */
    autoParty() {
      const list = this.ownedList().slice().sort((a, b) => this.power(b) - this.power(a));
      const pick = [];
      const take = (cls) => {
        const id = list.find(x => D.heroById[x].cls === cls && !pick.includes(x));
        if (id) pick.push(id);
      };
      take('warrior');
      take('priest');
      for (const id of list) if (pick.length < D.PARTY_SIZE && !pick.includes(id)) pick.push(id);
      const party = pick.slice(0, D.PARTY_SIZE);
      while (party.length < D.PARTY_SIZE) party.push(null);
      this.state.party = party;
      this.save();
    },

    /** 経験値を加える。上がったレベル数を返す */
    gainExp(id, amount) {
      const h = this.owned(id);
      const maxLv = this.maxLv(id);
      if (h.lv >= maxLv) return 0;
      const before = h.lv;
      h.exp += amount;
      while (h.lv < maxLv && h.exp >= expToNext(h.lv)) {
        h.exp -= expToNext(h.lv);
        h.lv++;
      }
      if (h.lv >= maxLv) h.exp = 0;
      return h.lv - before;
    },

    // 第57版: 金貨で経験値を買う「特訓」はなくした（金貨は建物のレベルアップにだけ使う）

    // ---------- ★の昇級 ----------
    /** 昇級できるか（★ごとの上限のレベル・素材。素材がそろえば「試練」に挑める） */
    promoteInfo(id) {
      const h = this.owned(id);
      if (h.star >= D.MAX_STAR) return { can: false, reason: 'max' };
      const cost = D.STARS[h.star].cost;
      if (h.lv < this.maxLv(id)) return { can: false, reason: 'level', cost, needLv: this.maxLv(id) };
      const l = this.lack(cost);
      if (l) return { can: false, reason: 'materials', lack: l, cost };
      if (this.isInjured(id)) return { can: false, reason: 'injured', cost };
      return { can: true, cost, trial: D.STARS[h.star].trial };
    },
    /** 試練（その英雄ひとりで挑む特別な階）の設定。★6 なら覚醒の試練 */
    trialOptions(id) {
      const h = this.owned(id);
      if (h.star >= D.MAX_STAR) return { trial: true, awaken: true, floorIndex: D.AWAKEN.trial, mission: 'hunt', label: '覚醒の試練' };
      return { trial: true, floorIndex: D.STARS[h.star].trial, mission: 'hunt', label: `試練 ★${h.star + 1}への昇級` };
    },

    // ---------- 第16版: 英雄の覚醒 ----------
    /** 覚醒の試練に挑めるか。道は2つ: マスターの理解（言葉が届いた）か、英雄の努力（努力が満ちた） */
    awakenInfo(id) {
      const h = this.owned(id), A = D.AWAKEN;
      const base = { effort: h.effort, effortNeed: A.effortNeed, understood: h.understood, trust: h.trust, trustNeed: A.trustNeed, power: A.pers[D.heroById[id].pers] };
      if (h.awakened) return Object.assign(base, { can: false, reason: 'done' });
      if (h.star < D.MAX_STAR) return Object.assign(base, { can: false, reason: 'star' });
      if (h.lv < this.maxLv(id)) return Object.assign(base, { can: false, reason: 'level', needLv: this.maxLv(id) });
      const canSpeak = !h.understood && h.trust >= A.trustNeed;
      if (!h.understood && h.effort < A.effortNeed) return Object.assign(base, { can: false, reason: 'path', canSpeak });
      if (this.isInjured(id)) return Object.assign(base, { can: false, reason: 'injured' });
      return Object.assign(base, { can: true, via: h.understood ? 'understood' : 'effort' });
    },
    /** マスターが英雄にかける言葉の候補（ひとつだけ、その英雄の性格に合う） */
    awakenWords(id) {
      const own = D.heroById[id].pers;
      const keys = Object.keys(D.AWAKEN.pers).filter(k => k !== own);
      // 並び順は英雄ごとに決まっている（何度開いても同じ）
      let seed = [...id].reduce((a, c) => a + c.charCodeAt(0), 0);
      const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
      const others = keys.sort((a, b) => (a < b ? -1 : 1)).sort(() => rnd() - 0.5).slice(0, 2);
      const list = [own, ...others].sort(() => rnd() - 0.5);
      return list.map(k => ({ key: k, text: D.AWAKEN.pers[k].word }));
    },
    /** 言葉をかける。性格に合えば心に届き（理解）、合わなければ信頼が下がる */
    speakToHero(id, key) {
      const h = this.owned(id), def = D.heroById[id];
      if (h.understood || h.star < D.MAX_STAR || h.trust < D.AWAKEN.trustNeed) return { ok: false, reason: 'not-now' };
      if (key === def.pers) { h.understood = true; this.save(); return { ok: true, reached: true }; }
      h.trust = clampTrust(h.trust + D.AWAKEN.wrongTrust);
      this.save();
      return { ok: true, reached: false, trust: h.trust };
    },
    /** 覚醒する（覚醒の試練を突破したとき） */
    awaken(id) {
      const info = this.awakenInfo(id);
      if (!info.can) return Object.assign({ ok: false }, info);
      const h = this.owned(id);
      h.awakened = true;
      h.trust = clampTrust(h.trust + 10);
      this.state.stats.awakenings = (this.state.stats.awakenings || 0) + 1;
      this.save();
      return { ok: true, power: info.power };
    },
    /** 努力を積む（★6 になってから。覚醒したら止まる） */
    addEffort(id, n) {
      const h = this.owned(id);
      if (!h || h.awakened || h.star < D.MAX_STAR || n <= 0) return 0;
      const before = h.effort;
      h.effort = Math.min(D.AWAKEN.effortNeed, h.effort + n);
      return h.effort - before;
    },
    /** 昇級する（ふつうは試練を突破したとき。素材を払う） */
    promote(id, viaTrial) {
      const info = this.promoteInfo(id);
      if (!info.can) return Object.assign({ ok: false }, info);
      if (!viaTrial) return { ok: false, reason: 'trial', cost: info.cost };
      const h = this.owned(id);
      this.pay(info.cost);
      h.star++;
      h.trust = clampTrust(h.trust + 10);
      let newTrait = null;
      if (h.traits.length < traitSlots(h.star)) {
        newTrait = { id: randomTrait(this.rng, h.traits.map(t => t.id)), lv: 1 };
        h.traits.push(newTrait);
      }
      this.state.stats.promotions++;
      this.save();
      const memory = D.heroById[id].memories[this.memoryCount(id) - 1] || null;
      return { ok: true, star: h.star, newTrait, cost: info.cost, memory, maxLv: this.maxLv(id) };
    },

    // ---------- 送り出す（第54版: 特性の継承はなくした） ----------
    farewellShards(id) { return D.FAREWELL_SHARDS[D.heroById[id].rarity] * this.owned(id).star; },

    /** 英雄を送り出す（星のかけらを残していく） */
    farewell(id) {
      const s = this.state;
      const h = this.owned(id);
      if (!h) return { ok: false, reason: 'none' };
      if (Object.keys(s.heroes).length <= 1) return { ok: false, reason: 'last' };
      const shards = this.farewellShards(id);
      s.shards += shards;
      // 送り出す英雄の装備は倉庫に戻る
      if (h.equip.armor) s.items.push(armorItemOf(h.equip, s.nextUid++));
      if (h.weapon) s.items.push(Object.assign({ uid: s.nextUid++, kind: 'weapon' }, h.weapon));
      this.removeHero(id);
      s.stats.farewells++;
      this.save();
      return { ok: true, shards };
    },

    removeHero(id) {
      const s = this.state;
      delete s.heroes[id];
      delete s.rows[id];
      delete s.heroTactics[id];
      s.proposals = s.proposals.filter(p => p.heroId !== id);
      s.quarrels = s.quarrels.filter(q => q.a !== id && q.b !== id);
      for (const k of Object.keys(s.rel)) if (k.split('|').includes(id)) delete s.rel[k];
      s.party = s.party.map(x => (x === id ? null : x));
    },

    /** 英雄が一人もいなくなり、召喚もできないときは、流れ者の英雄が来てくれる */
    ensureSomeone() {
      const s = this.state;
      if (Object.keys(s.heroes).length > 0 || s.gems >= D.GACHA.cost1) return null;
      const def = this.newHeroDef(1, this.rng);
      if (!def) return null;                          // もう誰も来ない
      const r = this.welcome(def);
      s.party[0] = r.id;
      this.save();
      return r.id;
    },

    // ---------- ガチャ ----------
    /** 召喚の確率（次元の門のレベルで★3が出やすくなる） */
    gachaRates() {
      const r3 = D.GATE_RATE3[Math.max(1, this.buildingLv('gate'))];
      return { 3: r3, 2: D.GACHA.rates[2], 1: Math.round((1 - r3 - D.GACHA.rates[2]) * 100) / 100 };
    },

    rollRarity(rng, guaranteeTwo) {
      if (this.state.pity + 1 >= D.GACHA.pityMax) return 3;
      const rates = this.gachaRates();
      const r = rng();
      if (r < rates[3]) return 3;
      if (r < rates[3] + rates[2]) return 2;
      return guaranteeTwo ? 2 : 1;
    },

    roomLeft() { return this.dormCap() - Object.keys(this.state.heroes).length; },

    /** 新しい英雄を待機室に迎える（宿舎がいっぱいなら帰ってしまい、二度と会えない） */
    welcome(def) {
      const s = this.state;
      if (D.heroById[def.id] && !def.generated && s.everSummoned.includes(def.id) && !s.heroes[def.id]) return { id: def.id, isNew: false, gone: true };
      if (def.generated) { registerDef(def); s.heroDefs[def.id] = def; }
      else if (!s.everSummoned.includes(def.id)) s.everSummoned.push(def.id);
      if (!s.usedNames.includes(def.name)) s.usedNames.push(def.name);
      if (this.roomLeft() <= 0) {
        const shards = D.FAREWELL_SHARDS[def.rarity];
        s.shards += shards;
        if (def.generated) delete s.heroDefs[def.id];
        return { id: def.id, isNew: false, full: true, shards, name: def.name, rarity: def.rarity, def };
      }
      s.heroes[def.id] = newOwned(def.id, this.rng);
      this.giveSmith(def.id);
      for (const other of Object.keys(s.heroes)) if (other !== def.id) s.rel[relKey(def.id, other)] = initialRel(def.id, other, this.rng);
      return { id: def.id, isNew: true, name: def.name, rarity: def.rarity, def };
    },
    /** 新しく英雄を1人作る（特別な英雄は、一度も出ていなければ低い確率で出る） */
    newHeroDef(rarity, rng) {
      const s = this.state;
      if (D.HANDMADE_ONLY) {                          // まだ一度も出ていない手作りの英雄（いなければ null）
        const left = D.ROSTER.filter(h => !s.everSummoned.includes(h.id) && !s.heroes[h.id]);
        return left.length ? left[Math.floor(rng() * left.length)] : null;
      }
      const specials = D.HEROES.filter(h => h.rarity === rarity && !s.everSummoned.includes(h.id) && !s.heroes[h.id]);
      if (specials.length && rng() < 0.12) return specials[Math.floor(rng() * specials.length)];
      const def = HG.generate(rng, rarity, new Set(s.usedNames), s.serial++);
      return def;
    },
    addHero(id) {
      const s = this.state;
      if (!s.heroes[id] && D.heroById[id] && !D.heroById[id].generated) return this.welcome(D.heroById[id]);
      if (!s.heroes[id]) {
        if (this.roomLeft() <= 0) {
          // 宿舎がいっぱい: 新しい英雄は門の向こうへ帰り、星の欠片を残していく
          const shards = D.FAREWELL_SHARDS[D.heroById[id].rarity];
          s.shards += shards;
          return { id, isNew: false, full: true, shards };
        }
        s.heroes[id] = newOwned(id, this.rng);
        this.giveSmith(id);
        return { id, isNew: true };
      }
      const shards = D.GACHA.dupShards[D.heroById[id].rarity];
      s.shards += shards;
      return { id, isNew: false, shards };
    },

    /** 第54版: 鍛冶のできる英雄が一人もいなければ必ず、そうでなければ 2 割で、来た英雄が鍛冶（下級）を知っている */
    giveSmith(id) {
      const h = this.owned(id);
      if (!h || h.arts.smith != null) return false;
      const none = !Object.keys(this.state.heroes).some(k => k !== id && this.owned(k).arts.smith != null);
      if (!none && this.rng() >= 0.2) return false;
      h.arts.smith = 0;
      return true;
    },
    /** 新しい英雄がいないときに召喚で出るもの（物資・星のかけら） */
    gachaMaterial(rng) {
      const s = this.state, G = D.GACHA_MATERIAL;
      const r = rng();
      const k = 1 + s.cleared / 30;
      if (r < G.res) {
        const keys = Object.keys(G.res_amount);
        const key = keys[Math.floor(rng() * keys.length)];
        const [lo, hi] = G.res_amount[key];
        const got = Math.round(this.addRes(key, Math.round((lo + rng() * (hi - lo)) * k)));
        if (got > 0) return { material: 'res', res: key, amount: got };   // 倉庫がいっぱいなら、代わりに星のかけら
      }
      const [lo, hi] = G.shards_amount;
      const n = Math.round((lo + rng() * (hi - lo)) * k);
      s.shards += n;
      return { material: 'shards', amount: n };
    },
    /** まだ出ていない手作りの英雄の数 */
    unsummonedCount() { return D.ROSTER.filter(h => !this.state.everSummoned.includes(h.id) && !this.state.heroes[h.id]).length; },
    /** 英雄が一人もおらず、もう誰も来ない（世界は滅びた） */
    worldLost() { return D.HANDMADE_ONLY && Object.keys(this.state.heroes).length === 0 && this.unsummonedCount() === 0; },

    pull(n, rng) {
      rng = rng || this.rng;
      const s = this.state;
      const free = n === 1 && s.freePull;           // 最初の召喚は無料
      const cost = free ? 0 : n === 10 ? D.GACHA.cost10 : D.GACHA.cost1 * n;
      if (s.gems < cost) return null;
      s.gems -= cost;
      if (free) s.freePull = false;
      const results = [];
      if (D.HANDMADE_ONLY) {
        for (let i = 0; i < n; i++) {
          const def = this.newHeroDef(3, rng);
          results.push(def ? this.welcome(def) : this.gachaMaterial(rng));
        }
        s.stats.pulls += n;
        for (const r of results) if (r.isNew && s.party.includes(null) && !s.party.includes(r.id)) s.party[s.party.indexOf(null)] = r.id;
        this.save();
        return results;
      }
      for (let i = 0; i < n; i++) {
        const lastOfTen = n === 10 && i === n - 1 && !results.some(r => r.rarity >= 2);
        const rarity = this.rollRarity(rng, lastOfTen);
        s.pity = rarity === 3 ? 0 : s.pity + 1;
        results.push(this.welcome(this.newHeroDef(rarity, rng)));
      }
      s.stats.pulls += n;
      for (const r of results) {
        if (r.isNew && s.party.includes(null) && !s.party.includes(r.id)) s.party[s.party.indexOf(null)] = r.id;
      }
      this.save();
      return results;
    },

    pityLeft() { return D.GACHA.pityMax - this.state.pity; },

    // ---------- 塔 ----------
    isUnlocked(fi) { return fi <= this.state.cleared && fi < D.FLOORS.length; },

    /**
     * 戦闘の結果を反映して、報酬の内訳を返す。
     * fallenIds の英雄は永久に失われる。
     */
    applyBattleResult(fi, win, partyIds, fallenIds, reason, extra) {
      const s = this.state;
      fallenIds = fallenIds || [];
      extra = extra || {};
      // 使った薬
      for (const [k, n] of Object.entries(extra.potionsUsed || {})) if (s.potions[k] != null && n > 0) this.takePotions(k, n);
      s.stats.battles++;
      const survivors = partyIds.filter(id => !fallenIds.includes(id) && s.heroes[id]);
      const daily = extra.daily || null;          // 曜日のダンジョン { def, tier, caches }
      const region = extra.region || null;        // 第34版: 大地図 { key, explored, cleared, taken, newCamps, newCaches, pct }
      const dailyLv = daily ? D.DAILY_TIERS[daily.tier].lv : 0;
      const exp = daily ? Math.round((40 + 9 * dailyLv) * (win ? (daily.def.reward.exp || 1) : 0.3))
        : Math.round(floorExp(fi) * (win ? 1 : region ? 0.5 : 0.3));
      const rm = this.difficulty().reward;
      let gold = win && !daily && !region && !extra.trial ? Math.round(floorGold(fi) * rm) : 0;   // 試練は階の進み具合にも報酬にもならない
      let gems = 0;
      let shards = 0;
      let firstClear = false;
      const dailyGot = {};
      if (daily) {
        const rw = this.dailyReward(daily.def, daily.tier, win, daily.caches);
        for (const [k, v] of Object.entries(rw)) {
          if (k === 'gold') gold += v; else if (k === 'gems') gems += v; else if (k === 'shards') shards += v;
          else { const g = this.addRes(k, v); if (g > 0) dailyGot[k] = Math.round(g); continue; }
          dailyGot[k] = v;
        }
        if (win) s.stats.wins++;
      } else if (region) {
        this.regionSave(region);
        gold += Math.round((region.newCamps * 45 + (region.raidsWon || 0) * 60) * rm);
        shards += Math.round(region.newCamps * 3 * rm);
        if (win) s.stats.wins++;
      } else if (win && !extra.trial) {
        s.stats.wins++;
        if (fi + 1 > s.cleared) {
          s.cleared = fi + 1;
          gems = Math.round(firstClearGems(fi) * rm / 10) * 10;
          shards = Math.round(firstClearShards(fi) * rm);
          firstClear = true;
        } else {
          shards = Math.round(repeatShards(fi) * rm);
        }
      }
      const chestGold = extra.chest && survivors.length && !daily && !region && !extra.trial ? Math.round(floorGold(fi) * 0.2 * rm) : 0; gold += chestGold;      // 第116版: 崖の上の宝箱
      s.gold += gold;
      s.gems += gems;
      s.shards += shards;
      const loot = [];
      // 第54版: 塔でとれるのは、倒した魔物が落とした素材だけ（誰かが帰ってくれば持ち帰れる）
      const drops = {};
      if (survivors.length) for (const [k, n] of Object.entries(extra.drops || {})) if (D.MATERIALS[k] && n > 0) { s.mats[k] = Math.min(99999, (s.mats[k] || 0) + n); drops[k] = n; }
      if (survivors.length && win && this.rng() < D.HERB_FIND) {   // 第74版: 勝つと、めずらしい薬草が見つかることがある
        const pool = ['moonGrass', 'sunPetal'].concat(fi + 1 >= D.MATERIALS.dragonBlossom.floor ? ['dragonBlossom'] : []);
        const k = pool[Math.floor(this.rng() * pool.length)];
        s.mats[k] = (s.mats[k] || 0) + 1; drops[k] = (drops[k] || 0) + 1;
      }
      // 物資（曜日のダンジョンで持ち帰ったもの）
      const supplies = daily ? dailyGot : {};
      if (region && survivors.length) {           // 物資の箱は、誰かが帰ってくれば持ち帰れる
        const add = (k, n) => { const g = this.addRes(k, Math.round(n * rm)); if (g > 0) supplies[k] = (supplies[k] || 0) + Math.round(g); };
        if (region.newCaches) { const g = Math.round(region.newCaches * 30 * rm); s.gold += g; gold += g; }   // 第54版: 物資の箱は金貨
      }

      // 戦闘を通して伸びる（使った能力が伸びる。才能がないと少しだけ）
      const growth = {};
      const artUps = [];
      const techUps = [];
      // 閃いた技を覚える
      const learned = [];
      for (const l of extra.learned || []) {
        const h = s.heroes[l.heroId];
        if (!h || fallenIds.includes(l.heroId) || !D.TECHS[l.tech] || h.techs.includes(l.tech) || h.techs.length >= D.MAX_TECHS) continue;
        h.techs.push(l.tech);
        learned.push(l);
      }
      // 第94版: スキルの合成（生きて帰った英雄だけ）。2つの技が、1つの上位スキルになる
      const fusions = [];
      for (const [id, n] of Object.entries(extra.fuseTries || {})) if (s.heroes[id] && !fallenIds.includes(id)) s.heroes[id].fuseTry = n;
      for (const f of extra.fusions || []) {
        const h = s.heroes[f.heroId], T = D.TECHS[f.tech];
        if (!h || fallenIds.includes(f.heroId) || !T || T.fused !== f.heroId || h.techs.includes(f.tech) || !T.from.every(k => h.techs.includes(k))) continue;
        h.techs = h.techs.filter(k => !T.from.includes(k)).concat(f.tech);
        h.techLv = h.techLv || {};
        for (const k of T.from) delete h.techLv[k];
        delete h.fuseTry;
        h.techLv[f.tech] = { r: f.r, lv: f.lv, xp: 0, over: 0 };
        fusions.push(f);
      }
      // 昇級の試練: 勝てば昇級。負けてもけがで済む
      let promoted = null, awakened = null;
      if (extra.trial && partyIds[0] && s.heroes[partyIds[0]]) {
        const tid = partyIds[0];
        if (extra.awaken) { if (win) { const r = this.awaken(tid); if (r.ok) awakened = Object.assign({ id: tid }, r); } else s.heroes[tid].injured = D.INJURY_TICKS; }
        else if (win) { const r = this.promote(tid, true); if (r.ok) promoted = Object.assign({ id: tid }, r); }
        else s.heroes[tid].injured = D.INJURY_TICKS;
      }
      // 第16版: ★6 の英雄の努力（勝った戦い・深い階・MVP・閃いた技）
      const effort = {};
      if (!daily && !extra.trial) {
        for (const id of partyIds) {
          if (!s.heroes[id] || fallenIds.includes(id)) continue;
          let n = win ? (fi >= 60 ? 3 : 1) : (fi >= 80 ? 1 : 0);
          if (win && extra.mvp === id) n += 3;
          n += 10 * learned.filter(l => l.heroId === id).length;
          const got = this.addEffort(id, n);
          if (got) effort[id] = got;
        }
      }
      for (const st of extra.heroStats || []) {
        const id = st.heroId;
        if (!s.heroes[id] || fallenIds.includes(id)) continue;
        const tal = this.talents(id);
        const k = win ? 1 : 0.5;
        const g = {};
        const add = (stat, n) => { const m = Math.max(0.25, D.TALENT_MULT[tal[stat]]); const v = this.addBonus(id, stat, D.TRAIN_GAIN * m * n * k); if (v >= 0.0005) g[stat] = v; };
        const magic = D.MAGIC_CLASSES.includes(D.heroById[id].cls);
        add(magic ? 'int' : 'str', Math.min(5, (st.hits || 0) / 6));
        add('int', Math.min(2, ((st.heal || 0) / 200) + (magic ? 0 : (st.acts || 0) / 60)));
        add('vit', Math.min(4, (st.taken || 0) / (this.stats(id).hp * 0.6)));
        add('agi', Math.min(3, (st.acts || 0) / 15));
        if (Object.keys(g).length) growth[id] = g;
        // 術: 使った武器の術の練度がたまる
        const wArt = E.artOfWeapon(this.owned(id).weapon), artGain = (st.hits || 0) * 3 + (win ? 20 : 6);
        const up = this.addArtExp(id, wArt, artGain);
        if (up) artUps.push(Object.assign({ id }, up));
        // 第52版: 近くで戦う職業は、殴る・蹴るで体術の練度も少したまる（前は素手のときだけで、武器を持つと「修行中」のまま止まっていた）
        if (wArt !== 'fist' && !D.MAGIC_CLASSES.includes(D.heroById[id].cls) && D.heroById[id].cls !== 'archer') { const fu = this.addArtExp(id, 'fist', artGain * D.ART_SIDE); if (fu) artUps.push(Object.assign({ id }, fu)); }
        // 第39版: 使った技のレベル
        for (const [t, n] of Object.entries(st.techUse || {})) { const tu = this.addTechUse(id, t, n); if (tu) techUps.push(Object.assign({}, tu, { id, tech: tu.id })); }   // 第49版: 技の id で英雄の id を上書きしていた（結果の画面が出ず、塔から出られなかった）
      }
      // 第39版: 極限の戦いで覚醒したスキル（生きて帰った英雄だけ）
      for (const a of extra.awakenings || []) {
        if (!s.heroes[a.heroId] || fallenIds.includes(a.heroId)) continue;
        const r = this.awakenSkill(a.heroId, a);
        if (r) (r.kind === 'art' ? artUps : techUps).push(Object.assign({ id: a.heroId }, r));
      }
      // 第94版: いっしょに塔から生きて帰ると、仲がよくなる
      if (!extra.trial) { const back = partyIds.filter(id => s.heroes[id] && !fallenIds.includes(id)); for (let i = 0; i < back.length; i++) for (let j = i + 1; j < back.length; j++) this.addRel(back[i], back[j], D.BOND.tower * (this.rel(back[i], back[j]) < 0 ? 2 : 1)); }
      // 裏切り: 仲は戻らないほど悪くなる
      const betrayed = new Map();
      for (const b of extra.betrayals || []) { this.addRel(b.by, b.victim, -100); if (b.killed) betrayed.set(b.victim, b.by); }
      // 永久ロスト
      const fallen = [];
      for (const id of fallenIds) {
        const h = s.heroes[id];
        if (!h) continue;
        fallen.push({ id, name: D.heroById[id].name, star: h.star, lv: h.lv, floor: fi + 1, battle: s.stats.battles,
          cause: betrayed.has(id) ? 'betrayal' : 'battle', by: betrayed.has(id) ? D.heroById[betrayed.get(id)].name : null });
        this.removeHero(id);
        s.stats.lost++;
      }
      s.fallen = s.fallen.concat(fallen).slice(-50);

      // 信頼度の変化
      const trust = {};
      const change = (id, d) => {
        const h = s.heroes[id];
        if (!h || d === 0) return;
        const before = h.trust;
        h.trust = clampTrust(h.trust + d);
        trust[id] = (trust[id] || 0) + (h.trust - before);
      };
      for (const id of survivors) change(id, win ? 4 : reason === 'retreat' ? -1 : -2);
      for (const [id, d] of Object.entries(extra.trustDelta || {})) change(id, d);      // 戦闘中の提案への答え
      const mvp = extra.mvp && s.heroes[extra.mvp] ? extra.mvp : null;
      if (mvp && win) change(mvp, 3);
      if (fallen.length) {
        for (const id of Object.keys(s.heroes)) {
          const inParty = survivors.includes(id);
          const caring = D.heroById[id].pers === 'caring';
          change(id, -fallen.length * (inParty ? (caring ? 12 : 8) : (caring ? 5 : 3)));
        }
      }

      // 区域のボスを初めて倒した: その地方の出身の英雄は信頼度が上がる。100階で世界を救う
      let freedZone = null;
      let worldSaved = false;
      if (win && firstClear && isBossFloor(fi) && !daily) {
        const z = D.zoneOfFloor(fi);
        const natives = z.land ? Object.keys(s.heroes).filter(id => D.heroById[id].land === z.land) : [];
        for (const id of natives) change(id, 10);
        freedZone = { name: z.name, land: z.land, natives };
        if (fi + 1 >= D.FLOORS.length && !s.worldSaved) { s.worldSaved = true; worldSaved = true; }
      }

      const levelUps = [];
      for (const id of survivors) {
        const before = this.owned(id).lv;
        const up = this.gainExp(id, id === mvp && win ? Math.round(exp * 1.2) : exp);
        if (up > 0) levelUps.push({ id, from: before, to: this.owned(id).lv });
      }
      // 訓練所: 編成に入っていない英雄も経験値をもらう
      const trainExp = Math.round(exp * this.trainingShare());
      const trained = [];
      if (trainExp > 0) {
        for (const id of Object.keys(s.heroes)) {
          if (partyIds.includes(id)) continue;
          const before = this.owned(id).lv;
          const up = this.gainExp(id, trainExp);
          trained.push(id);
          // 第39版: 訓練所での修行でも、武器の術の練度がたまる（Lv10 からは進化の目盛りに）
          const au = this.addArtExp(id, E.artOfWeapon(this.owned(id).weapon), Math.round(trainExp * 0.25));
          if (au && !au.lvUp) artUps.push(Object.assign({ id, training: true }, au));
          // 第52版: 訓練所では体術の稽古もする
          if (E.artOfWeapon(this.owned(id).weapon) !== 'fist') { const fu = this.addArtExp(id, 'fist', Math.round(trainExp * 0.25 * D.ART_SIDE)); if (fu && !fu.lvUp) artUps.push(Object.assign({ id, training: true }, fu)); }
          if (up > 0) levelUps.push({ id, from: before, to: this.owned(id).lv, training: true });
        }
      }
      const newcomer = this.ensureSomeone();
      const proposal = this.maybePropose();
      this.save();
      return { win, reason: reason || null, exp, gold, gems, shards, firstClear, levelUps, fallen, trust, newcomer, freedZone, worldSaved, mvp,
        trainExp: trained.length ? trainExp : 0, trained, proposal, growth, supplies, loot, drops, artUps, techUps, learned, fusions, promoted, awakened, effort };
    },
  };

  const api = {
    Game, expToNext, floorExp, floorGold, firstClearGems, firstClearShards, repeatShards, traitSlots, dayKey, costText,
    newState, newOwned, sanitize, SAVE_KEY, rollDifficulty, isBossFloor, relKey, registerDef,
  };
  if (isNode) module.exports = api;
  else root.GameCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
