/* 星喚の塔 — 塔の中（広いマップを英雄が自分で探索する。画面に依存しない。Node でもシミュレーションできる） */
(function (root) {
  'use strict';
  const D = (typeof module !== 'undefined' && module.exports) ? require('./data.js') : root.GameData;
  const CASTLES = (typeof module !== 'undefined' && module.exports) ? require('./castles.js') : (root.GameCastles || {});

  // ---------- 能力 ----------
  const STANCE = {
    attack:  { atk: 1.2,  def: 0.8,  flee: 0.12 },
    balance: { atk: 1.0,  def: 1.0,  flee: 0.2 },
    defend:  { atk: 0.9,  def: 1.5,  flee: 0.3 },
  };
  function traitVal(traits, id) { const t = (traits || []).find(x => x.id === id); return t ? D.TRAITS[id].vals[t.lv - 1] : 0; }
  function disobeyChance(trust) { return Math.max(0, (45 - trust) / 100); }
  function trustBonus(trust) { return trust >= 90 ? 0.1 : trust >= 60 ? 0.05 : 0; }
  function trustTier(trust) { let i = 0; D.TRUST_TIERS.forEach((t, k) => { if (trust >= t.min) i = k; }); return i; }

  // ---------- 第10版: 能力値（筋力・知能・体力・敏捷）・術・技 ----------
  /** 能力値（★1 Lv1 で 10 前後。レベルと★で伸び、訓練と戦闘で伸びた分も入る） */
  function attrsOf(def, owned) {
    const base = D.CLASS_ATTR[def.cls], mod = def.attrMod || {};
    const star = D.STARS[owned.star || 1] || D.STARS[1];
    const g = (1 + 0.07 * ((owned.lv || 1) - 1)) * star.mult;
    const b = owned.bonus || {};
    const out = {};
    for (const k of D.STAT_KEYS) out[k] = Math.round((base[k] + (mod[k] || 0)) * g * (1 + (b[k] || 0)) * 10) / 10;
    return out;
  }
  /** 武器の術（素手は体術） */
  function artOfWeapon(w) { return w && D.WEAPON_ART[w.type] ? D.WEAPON_ART[w.type] : 'fist'; }
  /** 術の級（-1 = まだ覚えていない / 0 下級 / 1 中級 / 2 上級 / 3 極） */
  function artRank(arts, art) {
    const e = arts && arts[art];
    if (e == null) return -1;
    let r = 0;
    D.ART_RANKS.forEach((k, i) => { if (e >= k.exp) r = i; });
    return r;
  }
  function artName(art, rank) { return (rank >= 0 ? D.ART_RANKS[rank].name : '') + D.ARTS[art].name; }
  /** 第39版: 術のレベル { t 級, lv 1〜10, base その級のはじまりの練度, span その級の練度の幅, top 最後の級か, cap これ以上たまらない練度 } */
  function artLevel(arts, art) {
    const e = arts && arts[art];
    if (e == null) return null;
    const t = artRank(arts, art);
    const base = D.ART_RANKS[t].exp, next = D.ART_RANKS[t + 1];
    const span = next ? next.exp - base : D.ART_TOP_SPAN;
    const lv = Math.max(1, Math.min(D.SKILL_MAX_LV, 1 + Math.floor((e - base) / (span / D.SKILL_MAX_LV))));
    return { t, lv, base, span, top: !next, cap: next ? next.exp - 1 : base + span, exp: e };
  }
  /** 術の強さの倍率（級の中でも Lv で少しずつ上がる） */
  function artMult(arts, art) {
    const L = artLevel(arts, art);
    if (!L) return 0.95;
    const a = D.ART_RANKS[L.t].mult, b = D.ART_RANKS[L.t + 1] ? D.ART_RANKS[L.t + 1].mult : a + 0.12;
    return a + (b - a) * (L.lv - 1) / D.SKILL_MAX_LV;
  }
  /** 第39版: 技のランクとレベル */
  function techLevel(owned, id) { const v = (owned.techLv || {})[id] || {}; return { r: Math.max(0, Math.min(D.TECH_RANKS.length - 1, v.r | 0)), lv: Math.max(1, Math.min(D.SKILL_MAX_LV, v.lv || 1)), xp: v.xp || 0, over: v.over || 0 }; }

  /** 英雄の戦う力（能力値・信頼度・特性・装備・術から） */
  /** 第54版: 装備の「＋α」（魔物の素材）と質の効き目を合わせる { atk, hp, def, spd, crit, cd } */
  function equipFx(owned) {
    const out = { atk: 0, hp: 0, def: 0, spd: 0, crit: 0, cd: 0 };
    const eq = owned.equip || {};
    for (const fx of [owned.weapon && owned.weapon.fx, eq.armorFx]) if (fx) for (const k of Object.keys(out)) out[k] += Number(fx[k]) || 0;
    return out;
  }
  /** 第93版: 受けのうまさ（防ぐ = 体力と筋力 / はじく = 筋力と敏捷 / よける = 敏捷）。能力値が上がるほど伸び、術のレベルも少し効く。
   *  { guard, parry, dodge }: 得意・不得意を掛けた値、base: 掛ける前、apt: 0〜2 */
  function reactStats(def, A, artLv) {
    const q = (v) => 0.36 + 0.62 * v / (v + 45) + 0.14 * Math.min(1, (artLv || 0) / 50), a = D.reactApt(def);
    const base = { guard: q(0.6 * A.vit + 0.4 * A.str), parry: q((A.str + A.agi) / 2), dodge: q(A.agi) };
    return { guard: base.guard * D.REACT_APT[a[0]], parry: base.parry * D.REACT_APT[a[1]], dodge: base.dodge * D.REACT_APT[a[2]], base, apt: { guard: a[0], parry: a[1], dodge: a[2] } };
  }
  function heroStats(def, owned) {
    const c = D.CLASSES[def.cls];
    const base = D.CLASS_ATTR[def.cls], mod = def.attrMod || {};
    const star = D.STARS[owned.star || 1] || D.STARS[1];
    const g = (1 + 0.07 * ((owned.lv || 1) - 1)) * star.mult;
    const A = attrsOf(def, owned);
    const nA = (k) => A[k] / g;                         // レベルと★を除いた能力値（生まれと鍛えた分）
    const tb = 1 + trustBonus(owned.trust == null ? 50 : owned.trust);
    const tr = owned.traits || [];
    const eq = owned.equip || {};
    const at = D.EQUIP_TIERS[eq.armor || 0];
    // 第52版: 防具の種類（鎧・重鎧・革鎧・ローブ）で、素材の強さの効き方が変わる
    const am0 = (eq.armor && D.ARMORS[eq.armorType || 'mail']) ? D.ARMORS[eq.armorType || 'mail'].mod : {};
    const aG = at ? D.gradeArmor(D.itemGrade({ tier: eq.armor, g: eq.armorG, q: eq.armorQ }, 'armor')) : null;   // 第74版: 防具の等級（E-〜S+）
    const aHp = aG ? aG.hp * (am0.hp || 1) : 0, aDef = aG ? aG.def * (am0.def || 1) : 0;
    const ef = equipFx(owned);
    // 武器: 合う武器なら強く技も使える。合わない武器は弱め・技なし。素手はもっと弱い（体術の技だけ）
    const wp = owned.weapon && D.WEAPONS[owned.weapon.type] ? owned.weapon : null;
    const fit = !!wp && D.WEAPONS[wp.type].classes.includes(def.cls);
    const wb = wp ? D.gradeAtk(D.itemGrade(wp, 'weapon')) + (wp.bonus || 0) : 0;   // 第74版: 武器の等級（E-〜S+）
    const wm = wp ? (D.WEAPONS[wp.type].mod || {}) : {};
    const atkW = !wp ? D.UNARMED_ATK : fit ? 1 + wb : D.WEAPON_UNFIT.atk * (1 + wb * D.WEAPON_UNFIT.bonus);
    const art = artOfWeapon(wp);
    const rank = artRank(owned.arts, art);
    const am = artMult(owned.arts, art);
    const artL = artLevel(owned.arts, art);
    const main = D.MAGIC_CLASSES.includes(def.cls) ? 'int' : 'str';
    // 第16版: 覚醒した英雄は大きく強くなり、性格ごとの力が目覚める
    const aw = owned.awakened ? D.AWAKEN.mult : { hp: 1, atk: 1, def: 1, spd: 1 };
    const ap = owned.awakened ? (D.AWAKEN.pers[def.pers] || {}) : {};
    return {
      hp: Math.round(c.hp * (A.vit / base.vit) * (1 + traitVal(tr, 'sturdy')) * (1 + aHp) * aw.hp * (1 + (ap.hp || 0)) * (1 + ef.hp)),
      atk: Math.round(c.atk * (A[main] / base[main]) * tb * (1 + traitVal(tr, 'might')) * atkW * (wm.atk || 1) * am * aw.atk * (1 + (ap.atk || 0)) * (1 + ef.atk)),
      def: Math.round(c.def * (0.65 * A.vit / base.vit + 0.35 * A.str / base.str) * tb * (1 + traitVal(tr, 'guard')) * (1 + aDef) * (wm.def || 1) * aw.def * (1 + (ap.def || 0)) * (1 + ef.def)),
      // 速さ: 敏捷が高いほど速い（レベルと★で伸びた敏捷も効く。伸び方はゆるやか）
      spd: Math.round(c.spd * (1 + 0.4 * (nA('agi') / base.agi - 1)) * (1 + 0.22 * Math.log(g)) * (1 + traitVal(tr, 'swift')) * (wm.spd || 1) * (am0.spd || 1) * aw.spd * (1 + ef.spd)),
      critAdd: Math.max(-0.03, (nA('agi') - 10) * 0.004) + (ap.crit || 0) + (fit ? (wm.crit || 0) : 0) + ef.crit,
      evade: Math.min(0.25 + (ap.evade || 0), Math.max(0, (nA('agi') - 8) * 0.004 + (owned.lv || 1) * 0.0005) + (ap.evade || 0)) + (am0.evade || 0),
      cdMul: 1 / (1 + Math.max(0, nA('int') - 8) * 0.025) * (1 - (ap.cd || 0)) * (am0.cd || 1) * (1 - Math.min(0.3, ef.cd)),
      healMul: (fit ? (wm.heal || 1) : 1) * (am0.heal || 1), reach: fit ? (wm.reach || 0) : 0,   // 第52版: 聖典・ローブは回復が強く、槍は少し遠くまで届く
      react: reactStats(def, A, artL ? artL.lv : 0), armed: !!wp, fit, attrs: A, art, artRank: rank, artLv: artL ? artL.lv : 0, artTop: artL ? artL.top : true, awakened: !!owned.awakened,
    };
  }
  /** その英雄が、いまの武器で使える技 */
  function techsFor(def, owned, st) {
    const art = st.art;
    const ok = st.fit || (!st.armed && art === 'fist');
    if (!ok) return [];
    return (owned.techs || []).filter(id => D.TECHS[id] && D.TECHS[id].art === art).map(id => {
      const L = techLevel(owned, id), R = D.TECH_RANKS[L.r], base = D.TECHS[id];
      // 第39版: ランクとレベルで威力が上がり、使う間隔が短くなる
      return Object.assign({ id }, base, { r: L.r, lv: L.lv, mult: base.mult * R.mult * (1 + D.TECH_LV_MULT * (L.lv - 1)), cd: base.cd * R.cd });
    });
  }
  /** まだ覚えていない技（閃くときの候補）。その英雄だけの技は、その英雄にだけ */
  function techPool(def, owned, art) {
    const have = owned.techs || [];
    if (have.length >= D.MAX_TECHS) return [];
    return Object.keys(D.TECHS).filter(id => !have.includes(id) && D.TECHS[id].art === art && !D.TECHS[id].fused && D.ownTech(def, id) && !have.some(h => (D.TECHS[h].from || []).includes(id)));   // 第94版: 合成した技の元の技は、もう覚えない
  }

  function enemyStats(tpl, lv) {
    const n = lv - 1;
    return { hp: Math.round(tpl.hp * (1 + 0.08 * n)), atk: Math.round(tpl.atk * (1 + 0.11 * n)), def: Math.round(tpl.def * (1 + 0.05 * n)), spd: tpl.spd };
  }
  function weaponRank(w) { return w && D.WEAPON_TIERS[w.tier] ? D.GRADES[D.itemGrade(w, 'weapon')] : ''; }   // 第74版: 等級
  function weaponName(w) { return !w ? '素手' : w.name || (D.WEAPON_TIERS[w.tier].name + 'の' + D.WEAPONS[w.type].name); }

  function power(st) { return Math.round(st.hp * 0.25 + st.atk * 3 + st.def * 2 + st.spd * 0.5); }

  // ---------- マップ ----------
  const T = { FLOOR: 0, WALL: 1, WATER: 2, BUSH: 3, HIGH: 4 };
  function mulberry(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const passable = (t) => t !== T.WALL && t !== T.WATER;

  // ---------- 第80版: 段差（段 0〜3・坂・階段）----------
  // map.lv: マスの段（0〜3。1 段は LV_H の高さ）。map.ramp: 0 なし・1〜4 坂（上る向き +x, -x, +y, -y）・5〜8 階段（同じ向き）。
  // 坂と階段は「低い段」のマスに置き、上る向きのとなりが 1 段上のマス。段がちがうマスへは、坂・階段を通るときだけ行ける。
  const LV_H = 0.5;
  const RAMP_D = [null, [1, 0], [-1, 0], [0, 1], [0, -1]];
  const rampDir = (r) => (r ? RAMP_D[((r - 1) % 4) + 1] : null);
  /** となりのマス（上下左右）へ行けるか（段差） */
  function stepOK(map, p, np) {
    const lv = map.lv; if (!lv) return true;
    const a = lv[p], b = lv[np]; if (a === b) return true;
    if (Math.abs(a - b) !== 1) return false;
    const lo = a < b ? p : np, hi = a < b ? np : p, d = rampDir(map.ramp[lo]);
    return !!d && (lo % map.w) + d[0] === hi % map.w && ((lo / map.w) | 0) + d[1] === ((hi / map.w) | 0);
  }
  /** 斜めに動けるか（4 マスとも同じ段で、坂・階段がない） */
  function diagOK(map, p, a, b, np) {
    const lv = map.lv; if (!lv) return true;
    const L = lv[p]; return lv[a] === L && lv[b] === L && lv[np] === L && !map.ramp[p] && !map.ramp[a] && !map.ramp[b] && !map.ramp[np];
  }
  /** 地面の高さ（坂・階段は上る向きに沿って高くなる。HIGH は 0.5 足す） */
  function groundH(map, x, y) {
    const tx = Math.round(x), ty = Math.round(y);
    if (tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return 0;
    const i = ty * map.w + tx;
    let h = map.tiles[i] === T.HIGH ? 0.5 : 0;
    if (!map.lv) return h;
    h += map.lv[i] * LV_H;
    const d = rampDir(map.ramp[i]);
    if (d) { const f = Math.max(0, Math.min(1, (x - tx) * d[0] + (y - ty) * d[1] + 0.5)); h += (map.ramp[i] > 4 ? (Math.min(3, Math.floor(f * 4)) + 1) / 4 : f) * LV_H; }
    return h;
  }
  /** 位置 a から b へ（近く）、段差を越えずに動けるか */
  function canMove(map, ax, ay, bx, by) {
    if (!map.lv) return true;
    const x0 = Math.round(ax), y0 = Math.round(ay), x1 = Math.round(bx), y1 = Math.round(by);
    if (x0 === x1 && y0 === y1) return true;
    if (x1 < 0 || y1 < 0 || x1 >= map.w || y1 >= map.h || x0 < 0 || y0 < 0 || x0 >= map.w || y0 >= map.h) return false;
    const p = y0 * map.w + x0, np = y1 * map.w + x1;
    if (Math.abs(x1 - x0) + Math.abs(y1 - y0) === 1) return stepOK(map, p, np);
    return map.lv[p] === map.lv[np] && !map.ramp[p] && !map.ramp[np];
  }
  /** 高さの順位（高台の有利さ）: 段 ×2 + HIGH */
  function elev(map, x, y) {
    const tx = Math.round(x), ty = Math.round(y);
    if (tx < 0 || ty < 0 || tx >= map.w || ty >= map.h) return 0;
    const i = ty * map.w + tx;
    return (map.lv ? map.lv[i] * 2 : 0) + (map.tiles[i] === T.HIGH ? 1 : 0);
  }

  function bfs(map, sx, sy) {
    const { w, h, tiles } = map;
    const dist = new Int32Array(w * h).fill(-1);
    const q = [sy * w + sx];
    dist[q[0]] = 0;
    for (let i = 0; i < q.length; i++) {
      const p = q[i], x = p % w, y = (p / w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const np = ny * w + nx;
        if (dist[np] >= 0 || !passable(tiles[np]) || !stepOK(map, p, np)) continue;
        dist[np] = dist[p] + 1;
        q.push(np);
      }
    }
    return dist;
  }

  // ---------- 第80版: 区域ごとの形（HD-2D マップ工房の考え方で、区域ごとに作り方を変える）----------
  const D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const dirIndex = (dx, dy) => (dx === 1 ? 1 : dx === -1 ? 2 : dy === 1 ? 3 : 4);
  /**
   * 段の仕上げ: とがった段をならし、段のかたまりごとに坂（o.stairs なら階段）を置き、すべての床へ行けるようにする。
   * どうしても行けない床は、となりの段にそろえる（それでもだめなら壁にする）
   */
  function finishLevels(map, rng, start, o) {
    o = o || {};
    const { w, h, tiles, lv, ramp } = map, N = w * h;
    const ok = (i) => passable(tiles[i]);
    const inb = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
    const base = o.stairs ? 4 : 0;
    // 1. とがった段をならす（同じ段以上のとなりが 1 つ以下なら 1 段下げる）
    for (let it = 0; it < (o.keep ? 0 : 3); it++) for (let i = 0; i < N; i++) {   // o.keep: 手で設計した階はならさない
      if (!lv[i]) continue;
      const x = i % w, y = (i / w) | 0; let n = 0;
      for (const [dx, dy] of D4) if (inb(x + dx, y + dy) && lv[(y + dy) * w + x + dx] >= lv[i]) n++;
      if (n <= 1) lv[i]--;
    }
    // 2. 坂を置ける所: 低いマス i（床・坂なし）、上る先 hi が 1 段上の床、手前 back が同じ段の床、横は同じ段か高い（低い崖に突き出さない）
    const canRamp = (i, d) => {
      const x = i % w, y = (i / w) | 0, hx = x + d[0], hy = y + d[1], bx = x - d[0], by = y - d[1];
      if (!inb(hx, hy) || !inb(bx, by) || !ok(i) || ramp[i]) return false;
      const hi = hy * w + hx, bk = by * w + bx;
      if (!ok(hi) || ramp[hi] || lv[hi] !== lv[i] + 1 || !ok(bk) || ramp[bk] || lv[bk] !== lv[i]) return false;
      for (const s of [-1, 1]) { const lx = x + d[1] * s, ly = y + d[0] * s; if (inb(lx, ly) && ok(ly * w + lx) && lv[ly * w + lx] < lv[i]) return false; }
      if (start && Math.abs(x - start.x) + Math.abs(y - start.y) <= 1) return false;
      return true;
    };
    const put = (i, d) => { ramp[i] = base + dirIndex(d[0], d[1]); };
    // 段をそろえ直したあとで、上る先が 1 段上でなくなった坂を消す
    const dropBroken = () => { for (let i = 0; i < N; i++) { const d = rampDir(ramp[i]); if (!d) continue; const x = i % w + d[0], y = ((i / w) | 0) + d[1]; if (!inb(x, y) || lv[y * w + x] !== lv[i] + 1 || !ok(y * w + x)) ramp[i] = 0; } };
    // 3. 段のかたまりごとに、離れた場所へ坂を o.per 本（広いかたまりは 1 本多く）
    const comp = new Int32Array(N).fill(-1); let nc = 0;
    for (let i = 0; i < N; i++) {
      if (comp[i] >= 0 || !lv[i] || !ok(i)) continue;
      const q = [i]; comp[i] = nc;
      for (let k = 0; k < q.length; k++) { const p = q[k], x = p % w, y = (p / w) | 0; for (const [dx, dy] of D4) { if (!inb(x + dx, y + dy)) continue; const j = (y + dy) * w + x + dx; if (comp[j] < 0 && ok(j) && lv[j] === lv[i]) { comp[j] = nc; q.push(j); } } }
      const cand = [];
      for (let k = 0; k < N; k++) if (!ramp[k] && lv[k] === lv[i] - 1) for (const d of D4) { const x = k % w, y = (k / w) | 0; if (inb(x + d[0], y + d[1]) && comp[(y + d[1]) * w + x + d[0]] === nc && canRamp(k, d)) cand.push([k, d]); }
      const want = o.per === 0 ? 0 : (o.per || 1) + (q.length > 60 ? 1 : 0);
      const chosen = [];
      for (let n = 0; n < want && cand.length; n++) {
        let best = null, bs = -1;
        for (let t = 0; t < 12; t++) { const c = cand[Math.floor(rng() * cand.length)]; if (ramp[c[0]]) continue; const sc = chosen.length ? Math.min(...chosen.map(e => Math.abs(e % w - c[0] % w) + Math.abs(((e / w) | 0) - ((c[0] / w) | 0)))) : 0; if (sc > bs) { bs = sc; best = c; } }
        if (best && (!chosen.length || bs >= 6)) { put(best[0], best[1]); chosen.push(best[0]); }
      }
      nc++;
    }
    // 4. 行けない床をなくす
    dropBroken();
    for (let guard = 0; guard < 400; guard++) {
      const d0 = bfs(map, start.x, start.y);
      let fixed = false, lost = -1;
      for (let i = 0; i < N && !fixed; i++) {
        if (!ok(i) || d0[i] >= 0) continue;
        lost = i;
        const x = i % w, y = (i / w) | 0;
        for (const d of D4) {               // i が行けない低いマスで、上る先が行ける → i に坂（手前は行けない側）。i が行けない高いマスで、下の k が行ける → k に坂
          const kx = x - d[0], ky = y - d[1];
          if (canRamp(i, d) && d0[(y + d[1]) * w + x + d[0]] >= 0) { put(i, d); fixed = true; break; }
          if (inb(kx, ky) && d0[ky * w + kx] >= 0 && canRamp(ky * w + kx, d)) { put(ky * w + kx, d); fixed = true; break; }
        }
      }
      if (fixed) continue;
      if (lost < 0) break;
      // 坂を置けない: 行けないかたまりを、行けるとなりの段にそろえる
      const q = [lost], seen = new Uint8Array(N); seen[lost] = 1; let to = -1;
      for (let k = 0; k < q.length; k++) { const p = q[k], x = p % w, y = (p / w) | 0; for (const [dx, dy] of D4) { if (!inb(x + dx, y + dy)) continue; const j = (y + dy) * w + x + dx; if (!ok(j)) continue; if (d0[j] >= 0) { if (to < 0) to = lv[j]; continue; } if (!seen[j] && lv[j] === lv[lost]) { seen[j] = 1; q.push(j); } } }
      if (to >= 0) { for (const p of q) { lv[p] = to; ramp[p] = 0; } dropBroken(); continue; }
      // 壁や水で切れている: 行ける床までの近い道をあける（生け垣のすき間・小川の浅瀬）
      const prev = new Int32Array(N).fill(-2); const q2 = q.slice(); for (const p of q2) prev[p] = -1; let hit = -1;
      for (let k = 0; k < q2.length && hit < 0; k++) { const p = q2[k], x = p % w, y = (p / w) | 0; for (const [dx, dy] of D4) { const nx = x + dx, ny = y + dy; if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1) continue; const j = ny * w + nx; if (prev[j] !== -2) continue; prev[j] = p; if (ok(j) && d0[j] >= 0) { hit = j; break; } q2.push(j); } }
      if (hit < 0) { for (const p of q) tiles[p] = T.WALL; continue; }
      for (let p = prev[hit]; p >= 0 && prev[p] !== -1; p = prev[p]) { if (tiles[p] !== T.BUSH) tiles[p] = T.FLOOR; lv[p] = lv[hit]; ramp[p] = 0; }   // 道は行ける側の段にそろえる
      dropBroken();
    }
  }

  /** 緑の王国エルデ（1〜10階）: 森と草原。開けた草地を木の列（生け垣）と小川で区切り、なだらかな丘（1〜2 段）に土の坂 */
  function makeEldeMap(fi, seed) {
    if (fi % 10 === 9) return makeBossFloor(fi, seed, 0);   // 10 階: 手で設計したボスの階
    const rng = mulberry(seed * 7919 + fi * 104729 + 17);
    const w = 38, h = 32, N = w * h;
    const tiles = new Uint8Array(N).fill(T.FLOOR), lv = new Uint8Array(N), ramp = new Uint8Array(N);
    const I = (x, y) => y * w + x;
    const map = { w, h, tiles, lv, ramp, zone: 0, shape: 'elde' };
    // 外まわりは森（2 マス、ところどころ 3〜4 マス）
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const e = Math.min(x, y, w - 1 - x, h - 1 - y);
      if (e < 2 || (e < 4 && rng() < (e === 2 ? 0.5 : 0.18))) tiles[I(x, y)] = T.WALL;
    }
    const start = { x: 3, y: 3 };
    const nearS = (x, y, r) => Math.abs(x - start.x) + Math.abs(y - start.y) <= r;
    // 丘: 2〜3 個（1 つは中に 2 段目）。スタートの近くには置かない
    const hills = 2 + Math.floor(rng() * 2);
    for (let k = 0; k < hills; k++) {
      let cx = 0, cy = 0;
      for (let t = 0; t < 40; t++) { cx = 7 + Math.floor(rng() * (w - 14)); cy = 6 + Math.floor(rng() * (h - 12)); if (!nearS(cx, cy, 12)) break; }
      const rx = 4 + rng() * 3.5, ry = 3 + rng() * 2.5, ph = rng() * 6.3;
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const a = Math.atan2(y - cy, x - cx), wob = 1 + 0.18 * Math.sin(a * 3 + ph) + 0.08 * Math.sin(a * 5 + ph * 2);
        const q = Math.hypot((x - cx) / rx, (y - cy) / ry) / wob;
        if (q <= 1) lv[I(x, y)] = Math.max(lv[I(x, y)], 1);
        if (k === 0 && q <= 0.5) lv[I(x, y)] = 2;
      }
    }
    // 木の列（生け垣）: 2〜3 本。横か縦にゆらぎ、2〜3 マスのすき間を 1〜2 か所
    const hedges = 2 + Math.floor(rng() * 2);
    for (let k = 0; k < hedges; k++) {
      const horiz = rng() < 0.5, len = horiz ? w : h, cross = horiz ? h : w;
      let c = 7 + Math.floor(rng() * (cross - 14)); const gaps = [];
      const ng = 1 + Math.floor(rng() * 2);
      for (let g = 0; g < ng; g++) gaps.push([5 + Math.floor(rng() * (len - 10)), 2 + Math.floor(rng() * 2)]);
      for (let a = 2; a < len - 2; a++) {
        if (rng() < 0.12) c += rng() < 0.5 ? -1 : 1;
        c = Math.max(5, Math.min(cross - 6, c));
        if (gaps.some(([g0, gw]) => a >= g0 && a < g0 + gw)) continue;
        const x = horiz ? a : c, y = horiz ? c : a;
        if (nearS(x, y, 4) || lv[I(x, y)]) continue;   // 生け垣は丘のふもとで止める（丘を細切れにしない）
        tiles[I(x, y)] = T.WALL;
      }
    }
    // 小川: 端から端へ（幅 1、ところどころ 2）。丘の上は通らない。浅瀬（渡れる所）を 2 か所
    {
      const horiz = rng() < 0.5, len = horiz ? w : h, cross = horiz ? h : w;
      let c = 6 + Math.floor(rng() * (cross - 12));
      const fords = [4 + Math.floor(rng() * (len / 2 - 6)), Math.floor(len / 2) + Math.floor(rng() * (len / 2 - 6))];
      for (let a = 1; a < len - 1; a++) {
        if (rng() < 0.3) c += rng() < 0.5 ? -1 : 1;
        c = Math.max(4, Math.min(cross - 5, c));
        if (fords.some(f => Math.abs(a - f) <= 1)) continue;
        for (const o of (rng() < 0.3 ? [0, 1] : [0])) {
          const x = horiz ? a : c + o, y = horiz ? c + o : a, i = I(x, y);
          if (tiles[i] === T.WALL || lv[i] || nearS(x, y, 5)) continue;
          tiles[i] = T.WATER;
        }
      }
    }
    // 木立（小さい森）と草むら
    const blob = (type, count, size, onHill) => {
      for (let n = 0; n < count; n++) for (let t = 0; t < 30; t++) {
        const cx = 3 + Math.floor(rng() * (w - 6)), cy = 3 + Math.floor(rng() * (h - 6));
        if (tiles[I(cx, cy)] !== T.FLOOR || nearS(cx, cy, 6) || (!onHill && lv[I(cx, cy)])) continue;
        const r = size * (0.6 + rng() * 0.6);
        for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx - 3; x <= cx + 3; x++) {
          if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) continue;
          if (tiles[I(x, y)] === T.FLOOR && Math.hypot(x - cx, y - cy) <= r && !nearS(x, y, 3) && lv[I(x, y)] === lv[I(cx, cy)]) tiles[I(x, y)] = type;
        }
        break;
      }
    };
    blob(T.WALL, 3 + Math.floor(rng() * 2), 1.6, true);
    blob(T.BUSH, 6, 1.8, true);
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0], [0, -1]]) { const i = I(start.x + dx, start.y + dy); tiles[i] = T.FLOOR; lv[i] = 0; }
    finishLevels(map, rng, start, { per: 2 });
    // 出口: いちばん遠い所。遠い丘の上があればそこ（入口から見える目印になる）
    const dist = bfs(map, start.x, start.y);
    let far = 0, farP = 0;
    for (let i = 0; i < N; i++) if (dist[i] > far) { far = dist[i]; farP = i; }
    let hillP = -1, hd = 0;
    for (let i = 0; i < N; i++) if (lv[i] && !ramp[i] && dist[i] >= far * 0.7 && dist[i] > hd && tiles[i] === T.FLOOR) { hd = dist[i]; hillP = i; }
    const ex = hillP >= 0 ? hillP : farP;
    map.start = start;
    map.exit = { x: ex % w, y: (ex / w) | 0 };
    map.dist = dist;
    map.far = far;
    map.rng = rng;
    return map;
  }
  // ---------- 第80版: 手で設計したボスの階（10 階ごと）。入口からボスのいる高い所（目印）が見え、回り道して近づく ----------
  /** 形を描く道具: 丸・四角・線・坂。坂は「低いマスから 1 段上のマスへ」の向きで、(px, py) にいちばん近い置ける所に置く */
  function bossKit(w, h, rng) {
    const N = w * h, tiles = new Uint8Array(N).fill(T.FLOOR), lv = new Uint8Array(N), ramp = new Uint8Array(N), prop = new Uint8Array(N), ice = new Uint8Array(N);
    const I = (x, y) => y * w + x, inb = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
    const k = {
      w, h, tiles, lv, ramp, prop, ice, I, inb, ford: new Uint8Array(N), houses: [],
      house(x0, y0, x1, y1) { k.rect(x0, y0, x1, y1, (i) => { tiles[i] = T.WALL; }); k.houses.push([x0, y0, x1, y1]); },
      iceAt(i) { tiles[i] = T.FLOOR; ice[i] = 1; },
      hole(i) { if (ice[i]) { tiles[i] = T.WATER; ice[i] = 0; } },
      post(x, y) { const i = I(x, y); if (tiles[i] === T.FLOOR && !ramp[i]) { tiles[i] = T.WALL; prop[i] = 1; } },             // 墓石・氷の柱
      stair(x0, y0, x1, y1, dir) { k.rect(x0, y0, x1, y1, (i) => { tiles[i] = T.FLOOR; ramp[i] = 4 + dir; }); },                 // 石の階段（dir: 1 +x・2 -x・3 +y・4 -y へ上る）
      ruin(x0, y0, x1, y1) { const mx = (x0 + x1) >> 1; k.rect(x0, y0, x1, y1, (i, x, y) => { if ((x === x0 || x === x1 || y === y0 || y === y1) && Math.abs(x - mx) > 1 && rng() > 0.15) tiles[i] = T.WALL; }); },
      border(t) { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const e = Math.min(x, y, w - 1 - x, h - 1 - y); if (e < t || (e === t && rng() < 0.35)) tiles[I(x, y)] = T.WALL; } },
      ell(cx, cy, rx, ry, f) { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) f(I(x, y), x, y); },
      rect(x0, y0, x1, y1, f) { for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) f(I(x, y), x, y); },
      line(pts, f) { for (let n = 0; n + 1 < pts.length; n++) { const [ax, ay] = pts[n], [bx, by] = pts[n + 1], st = Math.max(Math.abs(bx - ax), Math.abs(by - ay)); for (let t = 0; t <= st; t++) { const x = Math.round(ax + (bx - ax) * t / st), y = Math.round(ay + (by - ay) * t / st); if (inb(x, y)) f(I(x, y), x, y); } } },
      setLv(v) { return (i) => { lv[i] = v; }; },
      tile(t) { return (i) => { tiles[i] = t; }; },
      rampAt(px, py, from) {
        let best = -1, bd = 1e9, bdir = null;
        for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
          const i = I(x, y); if (lv[i] !== from || ramp[i] || tiles[i] !== T.FLOOR) continue;
          for (const d of D4) {
            const hx = x + d[0], hy = y + d[1], bx = x - d[0], by = y - d[1];
            if (!inb(hx, hy) || !inb(bx, by)) continue;
            const hi = I(hx, hy), bk = I(bx, by);
            if (lv[hi] !== from + 1 || tiles[hi] !== T.FLOOR || ramp[hi] || lv[bk] !== from || !passable(tiles[bk]) || ramp[bk]) continue;
            if ([-1, 1].some(sg => { const lx = x + d[1] * sg, ly = y + d[0] * sg; return inb(lx, ly) && lv[I(lx, ly)] < from; })) continue;
            const dd = Math.hypot(x - px, y - py); if (dd < bd) { bd = dd; best = i; bdir = d; }
          }
        }
        if (best >= 0) ramp[best] = dirIndex(bdir[0], bdir[1]);
        return best;
      },
      // 第85版: 床のない空から始める。disc = 円い島、slab = 四角い床、bridge = 空の上の橋（段がちがえば階段つき）
      sky() {
        tiles.fill(T.WATER); const on = (v) => (i) => { tiles[i] = T.FLOOR; lv[i] = v; };
        return { disc: (cx, cy, rx, ry, v) => k.ell(cx, cy, rx, ry, on(v)), slab: (x0, y0, x1, y1, v) => k.rect(x0, y0, x1, y1, on(v)), bridge: (ax, ay, bx, by) => { if (!skyBridge(k, ax, ay, bx, by)) throw new Error('橋をかけられない ' + [ax, ay, bx, by]); } };
      },
      // 低い所の木立と草むら（決まった場所のまわりに少しゆらす）
      grove(cx, cy, r, t) { k.ell(cx, cy, r + rng() * 0.6, r * (0.8 + rng() * 0.4), (i) => { if (tiles[i] === T.FLOOR && !ramp[i]) tiles[i] = t; }); },
    };
    return k;
  }
  /** 区域ごとのボスの階。BOSS_PLAN で使う案を決める */
  const BOSS_LAYOUTS = {
    // 緑の王国「三つの段丘」: 手前から奥へ 3 段。段ごとに坂が右・左と入れかわり、つづら折りで上る
    terraces(k) {
      const { w, h } = k;
      k.border(2);
      for (let x = 0; x < w; x++) { const e1 = 18 + Math.round(Math.sin(x * 0.45) * 0.8), e2 = 11 + Math.round(Math.sin(x * 0.37 + 1) * 0.8); k.rect(x, 0, x, e1, k.setLv(1)); k.rect(x, 0, x, e2, k.setLv(2)); }
      k.rampAt(w - 6, 19, 0);    // 1 段目へは右の端
      k.rampAt(5, 12, 1);        // 2 段目へは左の端
      k.ell(15, 23, 3.2, 1.6, (i) => { if (!k.lv[i]) k.tiles[i] = T.WATER; });   // 手前の池
      k.grove(24, 22, 1.4, T.WALL); k.grove(8, 23, 1.2, T.BUSH); k.grove(14, 15, 1.4, T.BUSH); k.grove(22, 15, 1.2, T.WALL);
      k.grove(10, 7, 1.2, T.WALL); k.grove(27, 7, 1.3, T.WALL); k.grove(19, 9, 1.0, T.BUSH);
      return { start: { x: 4, y: h - 4 }, boss: { x: 18, y: 6 } };
    },
    // ---- 骨の帝国 20 階の案（40×32） ----
    // 「帝都の大階段」: 正面の大階段のまっすぐ先に玉座。最後の段だけは左右の端の階段から
    avenue(k) {
      const { w, h } = k;
      k.border(2);
      k.rect(0, 0, w, 20, k.setLv(1)); k.rect(0, 0, w, 11, k.setLv(2));
      k.rect(2, 24, w - 3, 25, k.tile(T.WATER)); k.rect(17, 24, 22, 25, k.tile(T.FLOOR));      // 堀と橋
      k.stair(17, 21, 22, 21, 4); k.stair(5, 12, 7, 12, 4); k.stair(32, 12, 34, 12, 4);
      k.rect(14, 12, 25, 13, k.tile(T.WALL));                                                 // 玉座の下の壁
      for (const x of [15, 24]) for (const y of [15, 17, 19, 22, 28]) k.post(x, y);
      for (const x of [16, 23]) for (const y of [4, 6, 8]) k.post(x, y);
      k.ruin(5, 15, 11, 19); k.ruin(28, 15, 34, 19);
      for (const x0 of [5, 28]) for (let y = 27; y <= 28; y += 2) for (let x = x0; x < x0 + 8; x += 2) k.post(x, y);
      k.grove(10, 7, 1.1, T.BUSH); k.grove(29, 7, 1.1, T.BUSH); k.grove(20, 17, 0.9, T.BUSH);
      return { start: { x: 20, y: h - 4 }, boss: { x: 20, y: 6 } };
    },
    // 「黒い堀の玉座」: 丸い堀に囲まれた島。橋は奥の 2 か所だけ。手前の階段で 1 段、奥の階段で玉座へ
    moat(k) {
      const { h } = k, cx = 22, cy = 15;
      k.border(2);
      k.ell(cx, cy, 13, 11, k.tile(T.WATER)); k.ell(cx, cy, 10.2, 8.4, k.tile(T.FLOOR));
      k.rect(cx - 1, 2, cx + 1, cy - 6, k.tile(T.FLOOR)); k.rect(cx + 8, cy - 1, 37, cy + 1, k.tile(T.FLOOR));
      k.rect(cx - 7, cy - 5, cx + 7, cy + 4, k.setLv(1)); k.rect(cx - 3, cy - 2, cx + 3, cy + 2, k.setLv(2));
      k.stair(cx - 1, cy + 5, cx + 1, cy + 5, 4); k.stair(cx - 1, cy - 3, cx + 1, cy - 3, 3);
      for (const x of [cx - 6, cx + 6]) for (const y of [cy - 4, cy, cy + 3]) k.post(x, y);
      for (let y = 5; y <= 11; y += 2) for (let x = 3; x <= 7; x += 2) k.post(x, y);
      k.grove(5, 20, 1.2, T.BUSH); k.grove(35, 26, 1.6, T.WALL); k.grove(20, 28, 1.0, T.BUSH); k.grove(35, 5, 1.2, T.BUSH);
      return { start: { x: 4, y: h - 5 }, boss: { x: cx, y: cy } };
    },
    // 「三つの霊廟」: 三方に霊廟の台座。まん中の 2 段の祭壇へは、奥（北と東）の階段から
    tombs(k) {
      const { h } = k;
      k.border(2);
      for (const [x, y] of [[4, 4], [28, 4], [28, 23]]) { k.rect(x, y, x + 7, y + 5, k.setLv(1)); k.rect(x + 3, y + 1, x + 4, y + 3, k.tile(T.WALL)); }
      k.stair(7, 10, 8, 10, 4); k.stair(31, 10, 32, 10, 4); k.stair(27, 25, 27, 26, 1);
      k.rect(13, 10, 26, 21, k.setLv(1)); k.rect(17, 13, 23, 18, k.setLv(2));
      k.stair(19, 9, 21, 9, 3); k.stair(27, 15, 27, 17, 2);
      k.stair(16, 15, 16, 17, 1);
      for (const x of [14, 25]) for (const y of [11, 20]) k.post(x, y);
      for (let x = 14; x <= 26; x += 3) { k.post(x, 5); k.post(x, 26); }
      k.grove(6, 17, 1.3, T.BUSH); k.grove(33, 17, 1.0, T.BUSH); k.grove(18, 24, 1.0, T.WALL); k.ruin(4, 13, 9, 18);
      return { start: { x: 4, y: h - 5 }, boss: { x: 20, y: 15 } };
    },
    // ---- 氷の国 30 階の案（40×32） ----
    // 「凍った湖のすり鉢」: ふちの高い所から、湖の上のボスを見下ろす。段丘をまわりながら 2 段下りる
    basin(k) {
      const { w, h } = k, cx = 20, cy = 15;
      k.border(2);
      k.rect(0, 0, w, h, k.setLv(2)); k.ell(cx, cy, 15.5, 11.6, k.setLv(1)); k.ell(cx, cy, 11, 7.8, k.setLv(0)); k.ell(cx, cy, 9.4, 6.4, k.iceAt);
      for (const [x, y] of [[14, 12], [26, 18], [25, 11]]) k.ell(x, y, 1.5, 1.2, k.hole);
      k.rampAt(6, 10, 1); k.rampAt(35, 18, 1); k.rampAt(20, 6, 0); k.rampAt(21, 24, 0);
      for (const [x, y] of [[8, 5], [32, 5], [34, 26], [12, 27], [27, 28], [4, 15]]) k.post(x, y);
      k.grove(33, 10, 1.0, T.BUSH); k.grove(9, 21, 1.0, T.BUSH); k.grove(16, 28, 1.0, T.BUSH);
      return { start: { x: 4, y: h - 5 }, boss: { x: cx, y: cy } };
    },
    // 「湖の氷の塔」: 広い凍った湖のまん中に、2 段の氷の塔。割れ目をよけて湖を渡り、裏側の坂から上る
    tower(k) {
      const { w, h } = k, cx = 21, cy = 15;
      k.border(2);
      k.rect(0, 0, w, h, k.setLv(1)); k.ell(cx, cy, 15.6, 11.8, k.setLv(0)); k.ell(cx, cy, 14.4, 10.8, k.iceAt);
      k.ell(cx, cy, 6, 4.8, (i) => { k.ice[i] = 0; k.lv[i] = 1; }); k.ell(cx, cy, 3.3, 2.6, k.setLv(2));
      for (const [x, y, r] of [[11, 19, 1.7], [17, 23, 1.6], [12, 11, 1.4], [30, 20, 1.6], [28, 8, 1.4]]) k.ell(x, y, r, r * 0.8, k.hole);
      k.rampAt(6, 23, 0); k.rampAt(36, 8, 0); k.rampAt(28, 14, 0); k.rampAt(17, 15, 1);
      for (const [x, y] of [[4, 5], [36, 27], [35, 3], [28, 28], [19, 11], [24, 11], [16, 13], [26, 13], [16, 18], [26, 17], [19, 19], [23, 19]]) k.post(x, y);   // 島のふちに氷の柱
      k.grove(6, 6, 1.1, T.BUSH); k.grove(34, 26, 1.1, T.BUSH);
      return { start: { x: 4, y: h - 5 }, boss: { x: cx, y: cy } };
    },
    // 「二つの氷の橋」: 深い裂け目を、右の橋・左の橋と順に渡って、奥の高台へ
    bridges(k) {
      const { w, h } = k;
      k.border(2);
      k.rect(0, 0, w, 17, k.setLv(1));
      k.ell(28, 5, 9, 4.6, k.setLv(2));
      k.rect(2, 20, w - 3, 22, k.tile(T.WATER)); k.rect(31, 20, 33, 22, k.iceAt);
      k.rect(2, 11, w - 3, 13, k.tile(T.WATER)); k.rect(6, 11, 8, 13, k.iceAt);
      k.rampAt(20, 18, 0); k.rampAt(18, 6, 1);
      for (const [x, y] of [[30, 24], [34, 24], [5, 15], [9, 15], [23, 4], [33, 4]]) k.post(x, y);
      k.grove(14, 26, 1.2, T.WALL); k.grove(22, 26, 1.0, T.BUSH); k.grove(26, 15, 1.0, T.BUSH); k.grove(13, 6, 1.0, T.BUSH);
      return { start: { x: 4, y: h - 5 }, boss: { x: 28, y: 5 } };
    },
    // ---- 獣の大陸 40 階の案（46×32） ----
    // 「獣王の大岩」: 谷のまん中にそびえる 3 段の岩山。坂は段ごとに反対側にあり、ぐるりと回って登る
    mesa(k) {
      const { w, h } = k, cx = 25, cy = 15;
      k.border(2);
      k.ell(cx, cy, 14, 10.6, k.setLv(1)); k.ell(cx, cy, 9.6, 7.2, k.setLv(2)); k.ell(cx, cy, 5.6, 4.2, k.setLv(3));
      k.line([[2, 6], [9, 5], [12, 3]], k.tile(T.WATER)); k.line([[2, 7], [9, 6], [12, 4]], k.tile(T.WATER));
      for (const x of [22, 23, 24]) { k.rampAt(x, 26, 0); k.rampAt(x + 2, 7, 1); k.rampAt(x + 1, 20, 2); }   // 幅 3 の坂: 正面 → 裏 → 正面
      k.rampAt(38, 8, 0); k.rampAt(33, 21, 1);
      for (const [x, y] of [[8, 20], [10, 27], [36, 27], [41, 16], [18, 6], [32, 22], [37, 13], [14, 14]]) k.post(x, y);
      k.grove(40, 5, 1.6, T.WALL); k.grove(41, 24, 1.8, T.WALL); k.grove(6, 14, 1.3, T.BUSH); k.grove(22, 28, 1.2, T.BUSH); k.grove(34, 4, 1.1, T.BUSH);
      return { start: { x: 4, y: h - 5 }, boss: { x: cx, y: cy } };
    },
    // 「谷底の闘技場」: せまい谷の道を抜けると、切り立った崖に囲まれた丸い闘技場。崖の上へも登れる
    arena(k) {
      const { w, h } = k, cx = 29, cy = 15;
      k.border(2);
      k.rect(0, 0, w, h, k.setLv(2)); k.ell(cx, cy, 13.4, 10.6, k.setLv(1)); k.ell(cx, cy, 11, 8.4, k.setLv(0));
      k.rect(2, 21, 9, h - 3, k.setLv(0)); k.line([[8, 24], [15, 22], [21, 19]], (i, x, y) => k.rect(x - 1, y - 1, x + 1, y + 2, k.setLv(0)));
      k.ell(cx, cy, 3.4, 2.6, k.setLv(1));
      k.rampAt(cx - 5, cy, 0); k.rampAt(cx + 5, cy, 0); k.rampAt(cx, 6, 0); k.rampAt(38, 21, 0); k.rampAt(17, 9, 1); k.rampAt(40, 9, 1);
      for (const [x, y] of [[22, 9], [36, 9], [22, 21], [36, 21], [6, 8], [12, 5]]) k.post(x, y);
      k.grove(8, 12, 1.8, T.WALL); k.grove(13, 14, 1.2, T.BUSH); k.grove(24, 12, 1.0, T.BUSH); k.grove(34, 18, 1.0, T.BUSH);
      return { start: { x: 4, y: h - 5 }, boss: { x: cx, y: cy } };
    },
    // 「向かい合う高台」: 高台から谷へ下り、濁った川の浅瀬を渡って、向こうの高台（3 段）へ登る
    twin(k) {
      const { w, h } = k;
      k.border(2);
      k.rect(0, 0, 14, h, k.setLv(1)); k.rect(0, 0, 10, h, k.setLv(2)); k.rect(28, 0, w, h, k.setLv(1)); k.rect(33, 0, w, h, k.setLv(2)); k.ell(40, 14, 5.4, 6, k.setLv(3));
      k.line([[20, 2], [22, 9], [20, 16], [22, 23], [20, 29]], (i, x, y) => k.rect(x, y, x + 2, y, k.tile(T.WATER)));
      for (const y of [6, 24]) k.rect(18, y, 26, y + 2, (i) => { if (k.tiles[i] === T.WATER) { k.tiles[i] = T.FLOOR; k.ford[i] = 1; } });
      k.rampAt(11, 9, 1); k.rampAt(11, 26, 1); k.rampAt(15, 20, 0); k.rampAt(15, 5, 0); k.rampAt(27, 22, 0); k.rampAt(27, 8, 0); k.rampAt(32, 26, 1); k.rampAt(32, 4, 1); k.rampAt(38, 21, 2); k.rampAt(35, 11, 2);
      for (const [x, y] of [[6, 6], [6, 15], [13, 14], [17, 12], [25, 16], [30, 14], [36, 27], [42, 25]]) k.post(x, y);
      k.grove(17, 25, 1.1, T.BUSH); k.grove(26, 12, 1.1, T.BUSH); k.grove(7, 21, 1.3, T.WALL); k.grove(41, 4, 1.4, T.WALL);
      return { start: { x: 4, y: h - 5 }, boss: { x: 40, y: 14 } };
    },
    // ---- 影の都 50 階の案（46×34） ----
    // 「大運河の橋の島」: 広い運河のまん中の島に玉座。左右の岸から太鼓橋が 1 本ずつ
    isle(k) {
      const { w, h } = k, cx = 23, cy = 16;
      k.border(2);
      k.rect(12, 2, 34, h - 3, k.tile(T.WATER)); k.rect(12, 26, 34, 28, k.tile(T.FLOOR));                // 運河と、下手の平らな橋
      k.rect(16, 9, 30, 23, (i) => { k.tiles[i] = T.FLOOR; k.lv[i] = 1; }); k.rect(19, 12, 27, 20, k.setLv(2));
      k.rect(12, 15, 15, 17, (i) => { k.tiles[i] = T.FLOOR; k.lv[i] = 1; }); k.rect(31, 15, 34, 17, (i) => { k.tiles[i] = T.FLOOR; k.lv[i] = 1; });
      k.stair(11, 15, 11, 17, 1); k.stair(35, 15, 35, 17, 2); k.stair(21, 11, 25, 11, 3); k.stair(21, 21, 25, 21, 4);
      for (const x of [17, 29]) for (const y of [10, 13, 19, 22]) k.post(x, y);
      for (const x of [20, 26]) for (const y of [13, 19]) k.post(x, y);
      k.house(4, 4, 7, 6); k.house(4, 9, 6, 11); k.house(38, 4, 41, 6); k.house(39, 9, 41, 11); k.house(38, 21, 41, 23); k.house(38, 26, 40, 28); k.house(4, 20, 7, 22); k.grove(6, 15, 0.9, T.BUSH); k.grove(40, 15, 1.0, T.BUSH);
      return { start: { x: 4, y: h - 5 }, boss: { x: cx, y: cy } };
    },
    // 「影の宮殿」: 池の庭を抜け、正面の大階段、左右の階段、最後の正面の階段と、3 段を上りつめる
    palace(k) {
      const { w, h } = k, cx = 23;
      k.border(2);
      k.rect(0, 0, w, 21, k.setLv(1)); k.rect(6, 0, 40, 14, k.setLv(2)); k.rect(15, 0, 31, 9, k.setLv(3));
      k.stair(cx - 4, 22, cx + 4, 22, 4); k.stair(9, 15, 12, 15, 4); k.stair(34, 15, 37, 15, 4); k.stair(cx - 2, 10, cx + 2, 10, 4);
      k.rect(16, 15, 30, 15, k.tile(T.WALL));
      k.rect(7, 25, 16, 28, k.tile(T.WATER)); k.rect(30, 25, 39, 28, k.tile(T.WATER));
      for (const x of [cx - 5, cx + 5]) for (const y of [4, 7, 13, 18, 20, 25, 28]) k.post(x, y);
      k.house(3, 17, 6, 19); k.house(39, 17, 42, 19); k.house(8, 3, 11, 5); k.house(35, 3, 38, 5); k.grove(10, 9, 1.1, T.BUSH); k.grove(36, 9, 1.1, T.BUSH);
      return { start: { x: 4, y: h - 5 }, boss: { x: cx, y: 5 } };
    },
    // 「十字の水路」: 十字の水路で 4 つに分かれた町。まん中の丸い島へは、奥の町の橋から
    cross(k) {
      const { w, h } = k, cx = 23, cy = 16;
      k.border(2);
      k.rect(24, 2, w - 3, 15, k.setLv(1));
      k.rect(cx - 2, 2, cx + 2, h - 3, k.tile(T.WATER)); k.rect(2, cy - 2, w - 3, cy + 2, k.tile(T.WATER));
      k.ell(cx, cy, 10, 8.4, k.tile(T.WATER)); k.ell(cx, cy, 7.6, 6.3, (i) => { k.tiles[i] = T.FLOOR; k.lv[i] = 1; }); k.ell(cx, cy, 4.2, 3.3, k.setLv(2));
      k.rect(cx - 2, 27, cx + 2, 29, k.tile(T.FLOOR)); k.rect(38, cy - 2, 40, cy + 2, (i) => { k.tiles[i] = T.FLOOR; k.lv[i] = 0; }); k.stair(38, cy, 40, cy, 4); k.rect(38, cy - 2, 40, cy - 1, k.setLv(1));
      k.rect(5, cy - 2, 7, cy + 2, k.tile(T.FLOOR));
      k.rect(25, 5, 27, 12, (i) => { k.tiles[i] = T.FLOOR; k.lv[i] = 1; });
      k.stair(cx - 1, cy - 4, cx + 1, cy - 4, 3); k.stair(cx - 1, cy + 4, cx + 1, cy + 4, 4);
      k.house(5, 5, 8, 7); k.house(12, 5, 15, 7); k.house(33, 6, 36, 8); k.house(39, 6, 41, 8); k.house(32, 24, 35, 26); k.house(38, 24, 41, 26); k.house(9, 24, 12, 26);
      for (const [x, y] of [[cx - 6, cy], [cx + 6, cy]]) k.post(x, y);
      k.grove(4, 11, 1.0, T.BUSH); k.grove(30, 11, 0.9, T.BUSH);
      return { start: { x: 4, y: h - 5 }, boss: { x: cx, y: cy } };
    },
    // ---- 灼熱の山脈 60 階の案（46×32） ----
    // 「巨人の採掘場」: 段々に掘り下げた大穴。ふち（3 段）から左右に折り返しながら、底の溶岩のほとりのボスへ下りる
    pit(k) {
      const { w, h } = k;
      k.border(2);
      k.rect(0, 0, w, h, k.setLv(3)); k.rect(2, 2, 43, 22, k.setLv(2)); k.rect(6, 2, 39, 17, k.setLv(1)); k.rect(11, 2, 34, 12, k.setLv(0));
      k.ell(22.5, 3, 9, 2.6, k.tile(T.WATER)); k.rect(2, 2, 5, 14, (i, x, y) => { if (x < 4) k.tiles[i] = T.WATER; }); k.rect(42, 2, 43, 14, k.tile(T.WATER));
      for (let x = 25; x <= 27; x++) k.rampAt(x, 22, 2); for (let x = 12; x <= 14; x++) k.rampAt(x, 17, 1); for (let x = 25; x <= 27; x++) k.rampAt(x, 12, 0);
      for (const [x, y] of [[14, 5], [31, 5], [16, 11], [20, 15], [36, 14], [30, 20], [7, 20], [14, 26], [28, 27], [40, 26]]) k.post(x, y);
      k.grove(20, 25, 1.4, T.WALL); k.grove(34, 27, 1.2, T.WALL); k.grove(8, 9, 0.9, T.BUSH); k.grove(18, 20, 1.0, T.BUSH);
      return { start: { x: 4, y: h - 5 }, boss: { x: 22, y: 8 }, flip: true };   // 手前へ下りる向き（崖の面が見える）
    },
    // 「溶岩の大炉」: 奥の炉から 2 本の溶岩の川が流れ出す。石の橋を渡り、正面の広い坂を 2 つ上って炉の前へ
    furnace(k) {
      const { w, h } = k, cx = 23;
      k.border(2);
      k.rect(8, 0, 37, 15, k.setLv(1)); k.rect(14, 0, 31, 9, k.setLv(2));
      k.line([[12, 2], [11, 8], [6, 14], [8, 21], [15, 24], [17, 29]], (i, x, y) => k.rect(x - 1, y, x + 1, y, k.tile(T.WATER)));
      k.line([[33, 2], [34, 8], [39, 14], [37, 21], [30, 24], [28, 29]], (i, x, y) => k.rect(x - 1, y, x + 1, y, k.tile(T.WATER)));
      k.rect(19, 2, 26, 3, k.tile(T.WATER));
      k.line([[7, 26], [18, 26]], (i, x, y) => k.rect(x, y, x, y + 2, (j) => { k.tiles[j] = T.FLOOR; k.ford[j] = 1; }));
      k.line([[27, 26], [38, 26]], (i, x, y) => k.rect(x, y, x, y + 2, (j) => { k.tiles[j] = T.FLOOR; k.ford[j] = 1; }));
      for (let x = cx - 2; x <= cx + 2; x++) { k.rampAt(x, 16, 0); k.rampAt(x, 10, 1); }
      for (const x of [cx - 5, cx + 5]) for (const y of [5, 8, 13, 19]) k.post(x, y);
      k.grove(5, 6, 1.6, T.WALL); k.grove(41, 6, 1.6, T.WALL); k.grove(cx - 4, 22, 1.0, T.BUSH); k.grove(40, 24, 1.1, T.BUSH);
      return { start: { x: 4, y: h - 5 }, boss: { x: cx, y: 6 } };
    },
    // 「火口の渦の道」: 溶岩の火口を、うず巻きの細い道が中心へ上っていく
    vortex(k) {
      const { w, h } = k, cx = 24, cy = 15;
      k.border(2);
      k.ell(cx, cy, 18, 12.4, k.tile(T.WATER));
      const way = (pts, v) => k.line(pts, (i, x, y) => k.rect(x - 1, y - 1, x + 1, y + 1, (j) => { k.tiles[j] = T.FLOOR; k.lv[j] = v; }));
      way([[9, 26], [14, 22], [32, 22]], 0); way([[37, 22], [37, 8]], 1); way([[32, 7], [12, 7]], 2); way([[11, 7], [11, 15], [16, 15]], 2);
      k.rect(33, 21, 35, 23, (j) => { k.tiles[j] = T.FLOOR; k.lv[j] = 0; }); k.rect(35, 21, 35, 23, (j) => { k.ramp[j] = 1; });
      k.rect(33, 6, 35, 8, (j) => { k.tiles[j] = T.FLOOR; k.lv[j] = 1; }); k.rect(34, 6, 34, 8, (j) => { k.ramp[j] = 2; k.lv[j] = 1; }); k.rect(33, 6, 33, 8, k.setLv(2));
      k.ell(cx, cy, 6.4, 4.2, (j) => { k.tiles[j] = T.FLOOR; k.lv[j] = 3; }); k.rect(16, 14, 18, 16, (j) => { k.tiles[j] = T.FLOOR; k.lv[j] = 2; }); k.rect(17, 14, 17, 16, (j) => { k.ramp[j] = 1; }); k.rect(18, 14, 18, 16, k.setLv(3));
      for (const [x, y] of [[20, 13], [28, 13], [20, 17], [28, 17], [5, 20], [42, 27]]) k.post(x, y);
      return { start: { x: 4, y: h - 5 }, boss: { x: cx + 1, y: cy } };
    },
    // ---- 沈んだ海の都 70 階の案（48×32） ----
    // 「沈んだ神殿の参道」: 横に長い参道。両側は浅瀬。階段を 2 つ上り、柱のならぶ神殿の奥（3 段）へ
    shrine(k) {
      const { w, h } = k, cy = 15;
      k.border(2);
      k.rect(2, 2, w - 3, h - 3, k.tile(T.WATER));
      const f = (v) => (i) => { k.tiles[i] = T.FLOOR; k.lv[i] = v; k.ford[i] = 0; }, sh = (i) => { if (k.tiles[i] === T.WATER) { k.tiles[i] = T.FLOOR; k.ford[i] = 1; } };
      k.ell(6, 25, 5, 4, f(0)); k.ell(15, 8, 7, 4, sh); k.ell(17, 22, 8, 4, sh); k.rect(3, 12, 7, 24, f(0));
      k.rect(9, cy - 2, 26, cy + 2, f(1)); k.rect(26, cy - 8, 44, cy + 8, f(2)); k.rect(34, cy - 5, 44, cy + 5, f(3));
      k.stair(8, cy - 2, 8, cy + 2, 1); k.stair(25, cy - 2, 25, cy + 2, 1); k.stair(33, cy - 2, 33, cy + 2, 1); k.stair(15, cy - 3, 17, cy - 3, 3); k.stair(15, cy + 3, 17, cy + 3, 4);
      for (let x = 11; x <= 22; x += 4) for (const y of [cy - 2, cy + 2]) if (x < 14 || x > 18) k.post(x, y);
      for (let x = 28; x <= 43; x += 3) for (const y of [cy - 7, cy + 7]) k.post(x, y);
      for (const x of [36, 40]) for (const y of [cy - 4, cy + 4]) k.post(x, y);
      for (const [x, y] of [[21, 4], [23, 27], [10, 4]]) k.rect(x, y, x + 1, y + 1, k.tile(T.WALL));
      return { start: { x: 4, y: h - 6 }, boss: { x: 39, y: cy } };
    },
    // 「輪の回廊」: 深い水の上の輪の回廊（1〜2 段）を半周し、内側の浅瀬へ下りて海竜と戦う
    ring(k) {
      const { w, h } = k, cx = 25, cy = 15;
      k.border(2);
      k.rect(2, 2, w - 3, h - 3, k.tile(T.WATER));
      const f = (v) => (i) => { k.tiles[i] = T.FLOOR; k.lv[i] = v; k.ford[i] = 0; };
      k.ell(6, 26, 4.6, 3.6, f(0)); k.rect(6, 22, 8, 25, f(0));
      k.rect(6, 3, 44, 27, (i, x, y) => { if (Math.min(x - 6, 44 - x, y - 3, 27 - y) < 3 && !(x < 11 && y > 20)) f(1)(i); });
      k.rect(39, 3, 44, 9, f(2)); k.rect(39, 21, 44, 27, f(2)); k.rect(6, 3, 11, 8, f(2));
      k.stair(6, 20, 8, 20, 4); k.rect(6, 21, 8, 25, f(0)); k.rect(11, 25, 11, 27, f(0)); k.rect(8, 25, 11, 27, f(0)); k.stair(11, 25, 11, 27, 1);
      k.stair(6, 9, 8, 9, 4); k.stair(12, 3, 12, 5, 2); k.stair(38, 3, 38, 5, 1); k.stair(42, 10, 44, 10, 4); k.stair(42, 20, 44, 20, 3); k.stair(38, 25, 38, 27, 1);
      k.ell(cx, cy, 11.5, 7.2, (i) => { if (k.tiles[i] === T.WATER) { k.tiles[i] = T.FLOOR; k.ford[i] = 1; } });
      k.rect(cx - 2, 6, cx + 2, 8, (i) => { if (k.tiles[i] === T.WATER || k.ford[i]) { k.tiles[i] = T.FLOOR; k.lv[i] = 0; k.ford[i] = 1; } }); k.stair(cx - 2, 6, cx + 2, 6, 4); k.rect(cx - 2, 22, cx + 2, 24, (i) => { k.tiles[i] = T.FLOOR; k.lv[i] = 0; k.ford[i] = 1; }); k.stair(cx - 2, 24, cx + 2, 24, 3);
      k.rect(37, cy - 1, 41, cy + 1, (i) => { if (k.tiles[i] === T.WATER) { k.tiles[i] = T.FLOOR; k.ford[i] = 1; } }); k.stair(41, cy - 1, 41, cy + 1, 1);
      for (const [x, y] of [[40, 4], [43, 8], [40, 26], [43, 22], [7, 4], [10, 7], [18, 11], [32, 11], [18, 19], [32, 19]]) k.post(x, y);
      return { start: { x: 5, y: h - 6 }, boss: { x: cx, y: cy } };
    },
    // 「折れ曲がる海の道」: 沈んだ塔をめぐる長い道。3 つの台座を順に上り、いちばん高い玉座へ
    zigzag(k) {
      const { w, h } = k;
      k.border(2);
      k.rect(2, 2, w - 3, h - 3, k.tile(T.WATER));
      const f = (v) => (i) => { k.tiles[i] = T.FLOOR; k.lv[i] = v; k.ford[i] = 0; };
      k.ell(6, 26, 5, 4, f(0)); k.rect(8, 25, 18, 27, f(0)); k.rect(18, 22, 26, 28, f(1)); k.stair(17, 25, 17, 27, 1);
      k.rect(21, 13, 23, 21, f(1)); k.rect(17, 5, 27, 12, f(2)); k.stair(21, 13, 23, 13, 4);
      k.rect(28, 7, 34, 9, f(2)); k.rect(35, 3, 44, 13, f(3)); k.stair(34, 7, 34, 9, 1);
      k.ell(34, 22, 8, 5, (i) => { if (k.tiles[i] === T.WATER) { k.tiles[i] = T.FLOOR; k.ford[i] = 1; } }); k.stair(27, 23, 27, 25, 2); k.ell(9, 13, 5, 5, (i) => { if (k.tiles[i] === T.WATER) { k.tiles[i] = T.FLOOR; k.ford[i] = 1; } }); k.rect(8, 17, 10, 25, (i) => { if (k.tiles[i] === T.WATER) { k.tiles[i] = T.FLOOR; k.ford[i] = 1; } });
      for (const [x, y] of [[19, 23], [25, 23], [19, 27], [25, 27], [18, 6], [26, 6], [18, 11], [26, 11], [36, 4], [43, 4], [36, 12], [43, 12], [40, 4]]) k.post(x, y);
      for (const [x, y] of [[31, 13], [14, 19], [29, 4], [43, 26]]) k.rect(x, y, x + 1, y + 1, k.tile(T.WALL));
      return { start: { x: 4, y: h - 6 }, boss: { x: 40, y: 8 } };
    },
    // ---- 天空の回廊 80 階の案（48×34）。床のない所は空 ----
    // 「天へ上る島々」: 島を 1 つずつ上り、いちばん高い大きな島へ。左の小島を通る別の道もある
    ascent(k) {
      const c = k.sky();
      c.disc(7, 27, 5, 4, 0); c.disc(23, 27, 5, 4, 1); c.disc(39, 26, 5.4, 4.6, 2); c.disc(34, 9, 11, 6.6, 3); c.disc(11, 11, 6, 5, 1);
      c.bridge(7, 27, 23, 27); c.bridge(23, 26, 39, 26); c.bridge(39, 26, 39, 9); c.bridge(8, 27, 8, 11); c.bridge(11, 10, 34, 10);
      for (const [x, y] of [[27, 6], [31, 4], [37, 4], [41, 6], [28, 13], [35, 14], [21, 25], [25, 29], [36, 28], [42, 28], [9, 8], [14, 13]]) k.post(x, y);
      k.grove(13, 9, 1.2, T.BUSH); k.grove(24, 30, 1.1, T.BUSH); k.grove(41, 23, 1.0, T.BUSH);
      return { start: { x: 6, y: 27 }, boss: { x: 33, y: 8 } };
    },
    // 「雲海の輪」: 大きな島を小島の輪が囲む。どの小島からも橋で中央へ攻めこめる
    crown(k) {
      const c = k.sky(), cx = 24, cy = 17;
      c.disc(cx, cy, 9, 6.5, 2); c.disc(8, 28, 5, 3.7, 0); c.disc(24, 29, 5, 2.8, 1); c.disc(40, 28, 4.4, 3.6, 1); c.disc(42, 16, 4, 4.6, 1); c.disc(24, 5, 6, 2.6, 1); c.disc(7, 15, 4, 4.4, 1); c.disc(9, 5, 4.2, 3, 1); c.disc(40, 5, 4.2, 3, 1);
      c.bridge(8, 28, 24, 28); c.bridge(24, 28, 40, 28); c.bridge(41, 28, 41, 16); c.bridge(41, 16, 41, 5); c.bridge(40, 5, 24, 5); c.bridge(24, 5, 9, 5); c.bridge(8, 5, 8, 15); c.bridge(7, 15, 7, 28);
      c.bridge(24, 29, 24, 17); c.bridge(24, 5, 24, 17); c.bridge(7, 16, 24, 16); c.bridge(42, 16, 24, 16);
      for (const [x, y] of [[19, 13], [29, 13], [18, 20], [30, 20], [21, 29], [43, 19], [6, 12], [38, 4], [11, 4], [27, 4]]) k.post(x, y);
      k.grove(42, 29, 1.0, T.BUSH); k.grove(9, 7, 0.9, T.BUSH); k.grove(20, 4, 0.9, T.BUSH);
      return { start: { x: 7, y: 28 }, boss: { x: cx, y: cy } };
    },
    // 「天空の大神殿」: 正面の橋から広場へ上り、柱のならぶ神殿の奥の祭壇（3 段）へ。左右の翼からも回りこめる
    sanctum(k) {
      const c = k.sky(), cx = 24;
      c.disc(cx, 29, 6, 3.4, 0); c.slab(8, 17, 40, 22, 1); c.slab(16, 3, 32, 13, 2); c.slab(5, 6, 13, 13, 2); c.slab(35, 6, 43, 13, 2);
      c.bridge(cx, 29, cx, 20); c.bridge(cx, 20, cx, 10); c.bridge(10, 19, 10, 10); c.bridge(38, 19, 38, 10); c.bridge(10, 10, 20, 10); c.bridge(38, 10, 28, 10);
      k.rect(19, 3, 29, 7, k.setLv(3)); k.stair(cx - 2, 8, cx + 2, 8, 4);
      for (const y of [4, 10, 12]) for (const x of [17, 31]) k.post(x, y);
      for (const x of [20, 28]) k.post(x, 4);
      for (const x of [12, 17, 31, 36]) for (const y of [18, 21]) k.post(x, y);
      for (const x of [6, 42]) for (const y of [7, 12]) k.post(x, y);
      k.grove(7, 9, 1.0, T.BUSH); k.grove(41, 9, 1.0, T.BUSH);
      return { start: { x: cx, y: 30 }, boss: { x: cx, y: 5 } };
    },
    // ---- 星の海 90 階の案（48×36） ----
    // 「星の円環」: 輪の床をめぐり、4 本の階段のどれかで中央の円い舞台（2 段）へ
    orbit(k) {
      const c = k.sky(), cx = 24, cy = 18;
      k.rect(1, 1, k.w - 2, k.h - 2, (i, x, y) => { const d = Math.hypot(x - cx, y - cy); if (d <= 8.6 || d >= 12.2 && d <= 16.3) { k.tiles[i] = T.FLOOR; k.lv[i] = d <= 6.3 ? 2 : d <= 8.6 ? 1 : 0; } });
      c.disc(5, 31, 3.6, 3.6, 0); c.disc(43, 5, 3.6, 3.6, 1); c.disc(43, 31, 3.6, 3.6, 1); c.disc(5, 5, 3.6, 3.6, 1);
      for (const [dx, dy, r] of [[0, -1, 3], [0, 1, 4], [-1, 0, 1], [1, 0, 2]]) { c.bridge(cx + dx * 14, cy + dy * 14, cx + dx * 8, cy + dy * 8); for (let q = -1; q <= 1; q++) k.ramp[k.I(cx + dx * 7 + dy * q, cy + dy * 7 + dx * q)] = 4 + r; }
      c.bridge(5, 30, 16, 30); c.bridge(43, 6, 32, 6); c.bridge(43, 30, 32, 30); c.bridge(5, 6, 16, 6);
      for (let n = 0; n < 16; n++) { const a = (n + 0.5) * Math.PI / 8; k.post(Math.round(cx + Math.cos(a) * 15.4), Math.round(cy + Math.sin(a) * 15.4)); if (n % 4 === 1 || n % 4 === 2) k.post(Math.round(cx + Math.cos(a) * 4.4), Math.round(cy + Math.sin(a) * 4.4)); }
      return { start: { x: 4, y: 31 }, boss: { x: cx, y: cy } };
    },
    // 「星座の道」: 星（円い床）と星を細い橋で結んだ星座。2 つの道が、いちばん明るい大きな星（3 段）で出会う
    constel(k) {
      const c = k.sky();
      c.disc(6, 29, 4.2, 4.2, 0); c.disc(20, 30, 3.6, 3.6, 1); c.disc(6, 15, 3.6, 3.6, 1); c.disc(19, 17, 3.6, 3.6, 1); c.disc(35, 29, 4, 4, 2); c.disc(18, 5, 3.6, 3.6, 2); c.disc(37, 11, 8.6, 8.6, 3);
      c.bridge(6, 29, 20, 29); c.bridge(6, 29, 6, 15); c.bridge(6, 16, 19, 16); c.bridge(20, 30, 35, 30); c.bridge(18, 17, 18, 5); c.bridge(35, 29, 35, 11); c.bridge(18, 6, 37, 6);
      for (const [x, y] of [[33, 5], [41, 5], [31, 11], [43, 11], [33, 17], [41, 17], [22, 32], [38, 30], [4, 13], [21, 19], [16, 3]]) k.post(x, y);
      return { start: { x: 5, y: 30 }, boss: { x: 38, y: 11 } };
    },
    // 「三日月の祭壇」: 三日月の床（1 段）が、うかぶ円い祭壇（2〜3 段）を抱く
    crescent(k) {
      const c = k.sky(), bx = 30, by = 14;
      k.rect(1, 1, k.w - 2, k.h - 2, (i, x, y) => { const d = Math.hypot(x - bx, y - by); if (Math.hypot(x - 25, y - 18) <= 16.2 && d >= 11.4 && !(x > 36 && y < 24)) { k.tiles[i] = T.FLOOR; k.lv[i] = 1; } if (d <= 8.2) { k.tiles[i] = T.FLOOR; k.lv[i] = d <= 4.6 ? 3 : 2; } });
      c.disc(5, 31, 3.8, 3.8, 0); c.bridge(5, 31, 17, 31); c.bridge(12, by, bx, by); c.bridge(bx, 29, bx, by);
      for (let q = -1; q <= 1; q++) { k.ramp[k.I(bx - 5, by + q)] = 5; k.ramp[k.I(bx + q, by + 5)] = 8; }
      for (let n = 0; n < 8; n++) { const a = (n + 0.5) * Math.PI / 4; k.post(Math.round(bx + Math.cos(a) * 7.2), Math.round(by + Math.sin(a) * 7.2)); }
      for (const [x, y] of [[10, 14], [12, 25], [20, 32], [35, 31], [14, 8]]) k.post(x, y);
      k.grove(12, 20, 1.1, T.BUSH); k.grove(26, 32, 1.0, T.BUSH);
      return { start: { x: 4, y: 31 }, boss: { x: bx, y: by } };
    },
    // ---- 終焉の深淵 100 階の案 ----
    // 「玉座への大階段」（50×38・奈落の上）: まっすぐな参道と 3 つの大階段。いちばん高い所に玉座。左右の翼からも回りこめる
    throne(k) {
      const c = k.sky(), cx = 25;
      c.slab(17, 29, 33, 35, 0); c.slab(11, 21, 39, 27, 1); c.slab(16, 13, 34, 19, 2); c.slab(14, 3, 36, 11, 3);
      c.slab(3, 12, 8, 26, 1); c.slab(41, 12, 46, 26, 1); c.slab(3, 3, 9, 10, 2); c.slab(40, 3, 46, 10, 2);
      for (const [y, v] of [[28, 0], [20, 1], [12, 2]]) { k.rect(cx - 4, y, cx + 4, y, (i) => { k.tiles[i] = T.FLOOR; k.lv[i] = v; }); k.stair(cx - 4, y, cx + 4, y, 4); }
      for (const [x0, x1] of [[4, 7], [42, 45]]) { k.rect(x0, 11, x1, 11, (i) => { k.tiles[i] = T.FLOOR; k.lv[i] = 1; }); k.stair(x0, 11, x1, 11, 4); }
      c.bridge(6, 24, 20, 24); c.bridge(44, 24, 30, 24); c.bridge(6, 6, 20, 6); c.bridge(44, 6, 30, 6);
      for (const y of [30, 34, 22, 26, 14, 18]) for (const x of [cx - 6, cx + 6]) k.post(x, y);
      for (const y of [4, 7, 10]) for (const x of [16, 34]) k.post(x, y);
      for (const x of [19, 22, 28, 31]) k.post(x, 3);
      for (const [x, y] of [[13, 22], [13, 26], [37, 22], [37, 26], [4, 14], [4, 20], [45, 14], [45, 20], [4, 4], [45, 4]]) k.post(x, y);
      return { start: { x: cx, y: 33 }, boss: { x: cx + 7, y: 7 }, boss2: { x: cx, y: 7 }, seat: { x: cx, y: 4 }, shape: 'void' };
    },
    // 「迷宮の心臓」: 三重の輪の壁。戸口はたがいちがいで、輪をめぐりながら 1 段ずつ中心の深い穴へ下りる
    heart(k) {
      const cx = 25, cy = 19;
      k.tiles.fill(T.WALL);
      k.rect(1, 1, k.w - 2, k.h - 2, (i, x, y) => { const d = Math.round(Math.hypot(x - cx, y - cy)); const v = d <= 5 ? 0 : d >= 7 && d <= 9 ? 1 : d >= 11 && d <= 13 ? 2 : d >= 15 && d <= 17 ? 3 : -1; if (v >= 0) { k.tiles[i] = T.FLOOR; k.lv[i] = v; } });
      const door = (dx, dy, d, v) => { for (let q = -1; q <= 1; q++) { const i = k.I(cx + dx * d + dy * q, cy + dy * d + dx * q); k.tiles[i] = T.FLOOR; k.lv[i] = v; k.ramp[i] = 4 + dirIndex(dx, dy); } };
      door(-1, 0, 14, 2); door(1, 0, 14, 2); door(0, -1, 10, 1); door(0, 1, 10, 1); door(-1, 0, 6, 0); door(1, 0, 6, 0);
      const at = (a, d, f) => f(cx + Math.round(Math.cos(a) * d), cy + Math.round(Math.sin(a) * d));
      for (let n = 0; n < 8; n++) { const a = (n + 0.5) * Math.PI / 4; at(a, 4.4, (x, y) => k.post(x, y)); at(a, 13, (x, y) => k.post(x, y)); if (n % 2) at(a, 17, (x, y) => k.post(x, y)); }
      for (const a of [0.4, 2.7, 3.6, 5.8]) at(a, 10, (x, y) => { k.tiles[k.I(x, y)] = T.WATER; k.lv[k.I(x, y)] = 1; });
      return { start: { x: cx, y: cy + 16 }, boss: { x: cx - 4, y: cy }, boss2: { x: cx, y: cy }, seat: { x: cx, y: cy - 3 } };
    },
    // 「砕けた世界」（奈落の上）: これまでの 9 つの区域のかけらが輪になってうかぶ。右回りか左回りでめぐり、まん中の玉座（3 段）へ
    shards(k) {
      const c = k.sky(), cx = 25, cy = 18;
      c.disc(cx, cy, 8.2, 6, 3);
      const S = [[6, 31, 0], [18, 31, 0], [31, 31, 1], [44, 30, 1], [44, 18, 2], [44, 6, 2], [25, 5, 2], [6, 6, 2], [6, 18, 1]];   // 区域 0〜8 の順
      k.shard = new Uint8Array(k.w * k.h);
      S.forEach(([x, y, v], n) => { const r = n % 2 ? 3.7 : 4.1; k.ell(x, y, r, r * 0.92, (i) => { k.tiles[i] = T.FLOOR; k.lv[i] = v; k.shard[i] = n + 1; }); });
      for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8], [8, 0]]) { const p = S[a], q = S[b], hz = Math.abs(p[0] - q[0]) > Math.abs(p[1] - q[1]), m = hz ? (p[1] + q[1]) >> 1 : (p[0] + q[0]) >> 1; if (hz) c.bridge(p[0], m, q[0], m); else c.bridge(m, p[1], m, q[1]); }
      c.bridge(25, 5, 25, cy); c.bridge(44, cy, cx, cy);
      for (let n = 0; n < 8; n++) { const a = (n + 0.5) * Math.PI / 4; k.post(Math.round(cx + Math.cos(a) * 6.6), Math.round(cy + Math.sin(a) * 4.6)); }
      k.grove(8, 33, 0.8, T.BUSH); k.grove(42, 32, 0.8, T.BUSH);
      return { start: { x: 5, y: 31 }, boss: { x: cx + 5, y: cy }, boss2: { x: cx, y: cy + 1 }, seat: { x: cx, y: cy - 2 }, shape: 'void', shard: k.shard };
    },
  };
  const BOSS_PLAN = { 0: 'terraces', 1: 'avenue', 2: 'tower', 3: 'mesa', 4: 'isle', 5: 'vortex', 6: 'shrine', 7: 'sanctum', 8: 'orbit', 9: 'throne' };   // 区域ごとに使う形（3 案から選んだもの）
  const BOSS_STYLE = { 0: { w: 36, h: 30, shape: 'elde' }, 1: { w: 40, h: 32, shape: 'necro', brick: true }, 2: { w: 40, h: 32, shape: 'frost' }, 3: { w: 46, h: 32, shape: 'garm' }, 4: { w: 46, h: 34, shape: 'nox', brick: true }, 5: { w: 46, h: 32, shape: 'mine' }, 6: { w: 48, h: 32, shape: 'sunken', brick: true }, 7: { w: 48, h: 34, shape: 'isles' }, 8: { w: 48, h: 36, shape: 'stars', brick: true }, 9: { w: 50, h: 38, shape: 'maze', brick: true } };
  function makeBossFloor(fi, seed, zone, plan) {
    const rng = mulberry(seed * 7919 + fi * 104729 + 23);
    const st = BOSS_STYLE[zone], { w, h } = st;
    const k = bossKit(w, h, rng);
    const r = BOSS_LAYOUTS[plan || BOSS_PLAN[zone]](k);
    const map = { w, h, tiles: k.tiles, lv: k.lv, ramp: k.ramp, prop: k.prop, ice: k.ice, ford: k.ford, houses: k.houses, house: new Uint8Array(w * h), brick: !!st.brick, zone, shape: r.shape || st.shape, boss: plan || BOSS_PLAN[zone], shard: r.shard || null };
    if (r.seat) { for (let q = -1; q <= 1; q++) k.post(r.seat.x + q, r.seat.y); map.bossAt = r.boss2; map.seat = r.seat; }   // 第87版: 終焉の玉座。ボスは玉座の前、星の門はその横
    let { start } = r;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0], [0, -1]]) { const i = k.I(start.x + dx, start.y + dy); k.tiles[i] = T.FLOOR; k.ramp[i] = 0; }
    finishLevels(map, rng, start, { per: 0, keep: true, stairs: !!st.brick });   // 手で置いた坂のまま。行けない所だけ直す
    for (let i = 0; i < w * h; i++) { if (k.tiles[i] !== T.WALL) k.prop[i] = 0; if (k.tiles[i] !== T.FLOOR || k.ramp[i]) k.ice[i] = k.ford[i] = 0; }
    keepHouses(map);
    if (r.flip) { const mv = flipMap(map, false, true); start = mv(start); r.boss = mv(r.boss); }
    const dist = bfs(map, start.x, start.y);
    let far = 0; for (let i = 0; i < w * h; i++) if (dist[i] > far) far = dist[i];
    map.start = start; map.exit = { x: r.boss.x, y: r.boss.y }; map.dist = dist; map.far = far; map.rng = rng;
    return map;
  }
  // ---------- 第81版: 骨の帝国（11〜20階）と氷の国（21〜30階） ----------
  // map.prop: 1 のマスは「低い置き物」（墓石・氷の柱）。通れないが、壁のように高くしない / map.ice: 1 のマスは歩ける氷 / map.brick: 段の崖と壁を石積みで描く
  /** 骨の帝国ネクロア: 墓地と廃都。石畳の通りで 3×3 の区画に分け、奥の 1 列は 1 段高い「上の区画」。通りの石の階段で上る */
  function makeNecroMap(fi, seed) {
    if (fi % 10 === 9) return makeBossFloor(fi, seed, 1);
    const rng = mulberry(seed * 7919 + fi * 104729 + 17);
    const w = 42, h = 34, N = w * h;
    const tiles = new Uint8Array(N).fill(T.FLOOR), lv = new Uint8Array(N), ramp = new Uint8Array(N), prop = new Uint8Array(N);
    const I = (x, y) => y * w + x;
    const map = { w, h, tiles, lv, ramp, prop, zone: 1, shape: 'necro', brick: true };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const e = Math.min(x, y, w - 1 - x, h - 1 - y); if (e < 2) tiles[I(x, y)] = T.WALL; }
    // 通り（幅 3）: 縦 2 本・横 2 本
    const jit = () => Math.floor(rng() * 3) - 1;
    const vx = [13 + jit(), 26 + jit()], hy = [10 + jit(), 21 + jit()];
    const cols = [[2, vx[0] - 1], [vx[0] + 3, vx[1] - 1], [vx[1] + 3, w - 3]], rows = [[2, hy[0] - 1], [hy[0] + 3, hy[1] - 1], [hy[1] + 3, h - 3]];
    // 上の区画: 右の列か、下の行
    const side = rng() < 0.5;
    const up = (x, y) => (side ? x >= cols[2][0] : y >= rows[2][0]);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (up(x, y)) lv[I(x, y)] = 1;
    for (const s of (side ? hy : vx)) for (let k = 0; k < 3; k++) { if (side) ramp[I(cols[2][0] - 1, s + k)] = 5; else ramp[I(s + k, rows[2][0] - 1)] = 7; }
    // 区画の中身
    const kinds = ['tomb', 'ruin', 'ruin', 'graves', 'graves', 'pool', rng() < 0.5 ? 'rubble' : 'tomb'];
    for (let i = kinds.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
    const bigYard = rng() < 0.6 ? (rng() < 0.5 ? 0 : 1) : -1;   // 2 区画をつないだ大きな墓地（まん中の行）
    let goal = null;
    const wall = (x, y) => { tiles[I(x, y)] = T.WALL; };
    for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 3; gx++) {
      const [x0, x1] = cols[gx], [y0, y1] = rows[gy], last = gx === 2 && gy === 2;
      const kind = gx + gy === 0 ? 'plaza' : last ? 'tomb' : gy === 1 && bigYard >= 0 && (gx === bigYard || gx === bigYard + 1) && !up(x0, y0) ? 'graves' : kinds.pop();
      const cx = (x0 + x1) >> 1, cy = (y0 + y1) >> 1;
      if (kind === 'tomb') {                 // 霊廟: 1 段高い台座の奥に、石の建物
        for (let y = y0 + 1; y < y1; y++) for (let x = x0 + 1; x < x1; x++) lv[I(x, y)]++;
        for (let y = cy - 1; y <= cy; y++) for (let x = cx - 1; x <= cx + 1; x++) wall(x, y);
        if (last) goal = { x: cx, y: cy + 1 };
      } else if (kind === 'ruin') {          // 廃屋: くずれた壁の四角。入口は 2 か所
        const door = [cx + jit(), cy + jit()];
        for (let y = y0 + 1; y < y1; y++) for (let x = x0 + 1; x < x1; x++) {
          if (x > x0 + 1 && x < x1 - 1 && y > y0 + 1 && y < y1 - 1) continue;
          if (Math.abs(x - door[0]) <= 1 || Math.abs(y - door[1]) <= 0 || rng() < 0.16) continue;
          wall(x, y);
        }
        for (let k = 0; k < 5; k++) { const x = x0 + 2 + Math.floor(rng() * (x1 - x0 - 3)), y = y0 + 2 + Math.floor(rng() * (y1 - y0 - 3)); tiles[I(x, y)] = T.BUSH; }
      } else if (kind === 'graves') {        // 墓地: 1 つおきに並ぶ墓石
        for (let y = y0 + 1; y < y1; y += 2) for (let x = x0 + 1; x < (gy === 1 && gx === bigYard && !up(cols[gx + 1][0], y0) ? cols[gx + 1][0] : x1); x += 2) if (rng() < 0.7) { wall(x, y); prop[I(x, y)] = 1; } else if (rng() < 0.5) tiles[I(x, y)] = T.BUSH;
      } else if (kind === 'pool') {          // 黒い水のたまった広場
        for (let y = y0 + 2; y < y1 - 1; y++) for (let x = x0 + 2; x < x1 - 1; x++) if (!((x < x0 + 4 || x > x1 - 4) && (y < y0 + 4 || y > y1 - 4) && rng() < 0.5)) tiles[I(x, y)] = T.WATER;   // ふちが所々くずれる
      } else if (kind === 'rubble') {        // くずれた建物のがれき
        for (let y = y0 + 1; y < y1; y++) for (let x = x0 + 1; x < x1; x++) if (Math.hypot((x - cx) / (x1 - x0), (y - cy) / (y1 - y0)) < 0.36 + rng() * 0.12) wall(x, y);
      }
    }
    const start = { x: 4, y: 4 };
    for (let i = 0; i < 8; i++) { const x = 3 + Math.floor(rng() * (vx[0] - 4)), y = 6 + Math.floor(rng() * (hy[0] - 7)); if (tiles[I(x, y)] === T.FLOOR) { if (i < 4) { wall(x, y); prop[I(x, y)] = 1; } else tiles[I(x, y)] = T.BUSH; } }
    finishLevels(map, rng, start, { per: 1, stairs: true, keep: true });
    for (let i = 0; i < N; i++) if (tiles[i] !== T.WALL) prop[i] = 0;
    const mv = flipMap(map, rng() < 0.5, rng() < 0.5);
    return finishMap(map, rng, mv(start), mv(goal));
  }

  /** 氷の国フロスベル: まん中の凍った湖（歩ける氷。ところどころ割れて水）を、氷の段丘（1・2 段）が囲む洞窟 */
  function makeFrostMap(fi, seed) {
    if (fi % 10 === 9) return makeBossFloor(fi, seed, 2);
    const rng = mulberry(seed * 7919 + fi * 104729 + 17);
    const w = 44, h = 36, N = w * h;
    let tiles = new Uint8Array(N);
    const lv = new Uint8Array(N), ramp = new Uint8Array(N), prop = new Uint8Array(N), ice = new Uint8Array(N);
    const I = (x, y) => y * w + x;
    // 湖の形は 3 通り: まん中に 1 つ・片側に寄った大きい湖・2 つの湖
    const kind = Math.floor(rng() * 3), ph = rng() * 6.3;
    const lakes = kind === 0 ? [[w / 2 + (rng() - 0.5) * 8, h / 2 + (rng() - 0.5) * 6, 8 + rng() * 2.5, 5.5 + rng() * 2]]
      : kind === 1 ? [[w * 0.72, h * (0.4 + rng() * 0.2), 9 + rng() * 1.5, 9 + rng() * 2]]
        : [[w * 0.3, h * 0.66, 6 + rng() * 1.5, 5 + rng()], [w * 0.7, h * 0.34, 6 + rng() * 1.5, 5 + rng()]];
    const cx = lakes[0][0], cy = lakes[0][1];
    const Q = new Float32Array(N);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 99; for (const [lx, ly, rx, ry] of lakes) { const a = Math.atan2(y - ly, x - lx); v = Math.min(v, Math.hypot((x - lx) / rx, (y - ly) / ry) / (1 + 0.13 * Math.sin(a * 3 + ph) + 0.07 * Math.sin(a * 5 - ph))); } Q[I(x, y)] = v; }
    for (let i = 0; i < N; i++) tiles[i] = rng() < 0.41 ? T.WALL : T.FLOOR;
    const edge = (x, y) => x < 2 || y < 2 || x >= w - 2 || y >= h - 2;
    for (let it = 0; it < 4; it++) {
      const next = new Uint8Array(N);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && (edge(x + dx, y + dy) || tiles[I(x + dx, y + dy)] === T.WALL)) n++;
        next[I(x, y)] = edge(x, y) || n >= 5 ? T.WALL : T.FLOOR;
      }
      tiles = next;
    }
    const map = { w, h, tiles, lv, ramp, prop, ice, zone: 2, shape: 'frost' };
    for (let i = 0; i < N; i++) {
      const x = i % w, y = (i / w) | 0;
      if (Q[i] <= 1.22 && !edge(x, y)) tiles[i] = T.FLOOR;
      lv[i] = Q[i] <= 1.22 ? 0 : Q[i] <= 1.75 ? 1 : 2;
      if (Q[i] <= 1 && !edge(x, y)) ice[i] = 1;
    }
    // 氷の割れ目（落ちるので通れない）
    for (let n = 0; n < 4; n++) { const [lx, ly, rx, ry] = lakes[n % lakes.length], a = rng() * 6.3, d = 0.25 + rng() * 0.4, hx = lx + Math.cos(a) * rx * d, hy = ly + Math.sin(a) * ry * d, r = 1 + rng() * 0.8; for (let i = 0; i < N; i++) if (ice[i] && Math.hypot(i % w - hx, ((i / w) | 0) - hy) <= r) { tiles[i] = T.WATER; ice[i] = 0; } }
    // いちばん広い場所だけを残す
    const seen = new Int32Array(N).fill(-1); let best = -1, size = 0, nr = 0;
    for (let i = 0; i < N; i++) { if (!passable(tiles[i]) || seen[i] >= 0) continue; const q = [i]; seen[i] = nr; for (let k = 0; k < q.length; k++) for (const [dx, dy] of D4) { const j = q[k] + dy * w + dx; if (passable(tiles[j]) && seen[j] < 0) { seen[j] = nr; q.push(j); } } if (q.length > size) { size = q.length; best = nr; } nr++; }
    for (let i = 0; i < N; i++) if (passable(tiles[i]) && seen[i] !== best) { tiles[i] = T.WALL; ice[i] = 0; }
    let start = null;
    for (let s = 6; s < w + h && !start; s++) for (let x = 3; x <= s - 3; x++) { const y = s - x; if (x < w - 3 && y < h - 3 && tiles[I(x, y)] === T.FLOOR && Q[I(x, y)] > 1.22) { start = { x, y }; break; } }
    if (!start) start = { x: Math.round(cx), y: Math.round(cy) };
    const sl = lv[I(start.x, start.y)];
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0], [0, -1]]) { const i = I(start.x + dx, start.y + dy); tiles[i] = T.FLOOR; lv[i] = sl; ice[i] = 0; }
    // 氷の柱と、霜の草むら（段丘の上だけ）
    const near = (x, y) => Math.abs(x - start.x) + Math.abs(y - start.y) <= 4;
    for (let n = 0; n < 60; n++) { const x = 3 + Math.floor(rng() * (w - 6)), y = 3 + Math.floor(rng() * (h - 6)), i = I(x, y); if (tiles[i] !== T.FLOOR || !lv[i] || near(x, y)) continue; let open = true; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!passable(tiles[i + dy * w + dx])) open = false; if (open) { tiles[i] = T.WALL; prop[i] = 1; } }
    for (let n = 0; n < 7; n++) { const bx = 3 + Math.floor(rng() * (w - 6)), by = 3 + Math.floor(rng() * (h - 6)), r = 1 + rng() * 0.9; for (let i = 0; i < N; i++) { const x = i % w, y = (i / w) | 0; if (tiles[i] === T.FLOOR && lv[i] && !near(x, y) && Math.hypot(x - bx, y - by) <= r) tiles[i] = T.BUSH; } }
    finishLevels(map, rng, start, { per: 2 });
    for (let i = 0; i < N; i++) { if (tiles[i] !== T.WALL) prop[i] = 0; if (tiles[i] !== T.FLOOR || lv[i] || ramp[i]) ice[i] = 0; }
    const mv = flipMap(map, rng() < 0.5, rng() < 0.5);
    return finishMap(map, rng, mv(start), null);
  }

  /** 第82版: 家（map.houses = [x0,y0,x1,y1]）のうち、あとから道が通って欠けたものは家として描かない */
  function keepHouses(map) {
    const { w, tiles, house } = map; house.fill(0);
    map.houses = map.houses.filter(([x0, y0, x1, y1]) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (tiles[y * w + x] !== T.WALL || map.prop[y * w + x]) return false; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) house[y * w + x] = 1; return true; });
  }
  /** 地図を左右・上下にうら返す（入口と出口の角を変える）。坂の向きも合わせる。返り値は点を移す関数 */
  function flipMap(map, fx, fy) {
    const { w, h } = map, N = w * h, to = (x, y) => [fx ? w - 1 - x : x, fy ? h - 1 - y : y];
    if (map.houses) map.houses = map.houses.map(([x0, y0, x1, y1]) => { const [a, b] = to(x0, y0), [c, d] = to(x1, y1); return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)]; });
    for (const key of ['tiles', 'lv', 'ramp', 'prop', 'ice', 'ford', 'house']) { const a = map[key]; if (!a) continue; const b = a.slice(); for (let i = 0; i < N; i++) { const [x, y] = to(i % w, (i / w) | 0); a[y * w + x] = b[i]; } }
    for (let i = 0; i < N; i++) { const r = map.ramp[i]; if (!r) continue; const d = rampDir(r); map.ramp[i] = (r > 4 ? 4 : 0) + dirIndex(fx ? -d[0] : d[0], fy ? -d[1] : d[1]); }
    return (p) => { if (!p) return p; const [x, y] = to(p.x, p.y); return { x, y }; };
  }
  // ---------- 第82版: 獣の大陸（31〜40階）と影の都（41〜50階） ----------
  /** 獣の大陸ガルム: 横長の谷。谷底（0 段）を濁った川が流れ、両側は岩棚（1 段）と高台（2 段）、ところどころ岩山（3 段） */
  function makeGarmMap(fi, seed) {
    if (fi % 10 === 9) return makeBossFloor(fi, seed, 3);
    const rng = mulberry(seed * 7919 + fi * 104729 + 17);
    const w = 54, h = 34, N = w * h;
    const tiles = new Uint8Array(N).fill(T.FLOOR), lv = new Uint8Array(N), ramp = new Uint8Array(N), prop = new Uint8Array(N);
    const I = (x, y) => y * w + x;
    const ford = new Uint8Array(N);   // 浅瀬（明るい砂。歩ける）
    const map = { w, h, tiles, lv, ramp, prop, ford, zone: 3, shape: 'garm' };
    const p = Array.from({ length: 6 }, () => rng() * 6.3);
    const mid = (x) => h / 2 + 3.2 * Math.sin(x / 9 + p[0]) + 1.2 * Math.sin(x / 4 + p[1]), half = (x) => 4.4 + 1.2 * Math.sin(x / 6 + p[2]);
    const shelf = (x, s) => Math.max(0, 1.8 + 2.8 * Math.sin(x / 5.5 + p[s > 0 ? 3 : 4]));   // 岩棚の幅。0 の所は谷底から 2 段の崖
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = I(x, y), e = Math.min(x, y, w - 1 - x, h - 1 - y), d = y - mid(x), a = Math.abs(d);
      if (e < 2 || (e === 2 && rng() < 0.4)) tiles[i] = T.WALL;
      lv[i] = a <= half(x) ? 0 : a <= half(x) + shelf(x, d) ? 1 : 2;
    }
    for (let k = 0; k < 4; k++) {   // 岩山
      const cx = 10 + rng() * (w - 16), s = k % 2 ? 1 : -1, cy = mid(cx) + s * (half(cx) + shelf(cx, s) + 4), rx = 3 + rng() * 2.5, ry = 2.2 + rng();
      for (let i = 0; i < N; i++) if (lv[i] === 2 && Math.hypot((i % w - cx) / rx, (((i / w) | 0) - cy) / ry) <= 1) lv[i] = 3;
    }
    // 濁った川と、3 マス幅の浅瀬
    const off = 11 + Math.floor(rng() * 5);
    for (let x = 9; x < w - 2; x++) { const shoal = (x + off) % 11 < 3, cy = mid(x) + 1.6 * Math.sin(x / 3.4 + p[5]); for (let y = 2; y < h - 2; y++) if (Math.abs(y - cy) <= 1.05) { if (shoal) ford[I(x, y)] = 1; else tiles[I(x, y)] = T.WATER; } }
    const start = { x: 4, y: Math.round(mid(4)) }, near = (x, y) => Math.abs(x - start.x) + Math.abs(y - start.y) <= 4;
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0], [0, -1]]) { tiles[I(start.x + dx, start.y + dy)] = T.FLOOR; lv[I(start.x + dx, start.y + dy)] = 0; }
    const spot = () => [3 + Math.floor(rng() * (w - 6)), 3 + Math.floor(rng() * (h - 6))];
    const blob = (n, r0, t) => { for (let k = 0; k < n; k++) { const [bx, by] = spot(), r = r0 + rng() * 0.8; for (let y = by - 2; y <= by + 2; y++) for (let x = bx - 2; x <= bx + 2; x++) if (x > 1 && y > 1 && x < w - 2 && y < h - 2 && tiles[I(x, y)] === T.FLOOR && !near(x, y) && Math.hypot(x - bx, y - by) <= r) tiles[I(x, y)] = t; } };
    blob(9, 0.9, T.WALL); blob(9, 1.1, T.BUSH);
    for (let k = 0; k < 26; k++) { const [x, y] = spot(), i = I(x, y); if (near(x, y) || tiles[i] !== T.FLOOR || D4.some(([dx, dy]) => !passable(tiles[i + dy * w + dx]))) continue; tiles[i] = T.WALL; prop[i] = 1; }   // 骨
    finishLevels(map, rng, start, { per: 1 });
    for (let i = 0; i < N; i++) { if (tiles[i] !== T.WALL) prop[i] = 0; if (tiles[i] !== T.FLOOR || ramp[i]) ford[i] = 0; }
    const mv = flipMap(map, rng() < 0.5, rng() < 0.5);
    return finishMap(map, rng, mv(start), null);
  }

  /** 影の都ノクス: 運河の廃都。折れ曲がる大運河の手前が低い町（0 段）、向こうが高い町（1 段）。太鼓橋で渡り、大階段を上って宮殿（3 段）へ */
  function makeNoxMap(fi, seed) {
    if (fi % 10 === 9) return makeBossFloor(fi, seed, 4);
    const rng = mulberry(seed * 7919 + fi * 104729 + 17);
    const w = 52, h = 40, N = w * h, R = (n) => Math.floor(rng() * n);
    const tiles = new Uint8Array(N).fill(T.FLOOR), lv = new Uint8Array(N), ramp = new Uint8Array(N), prop = new Uint8Array(N);
    const I = (x, y) => y * w + x;
    const map = { w, h, tiles, lv, ramp, prop, zone: 4, shape: 'nox', brick: true, house: new Uint8Array(N), houses: [] };
    const fill = (x0, y0, x1, y1, f) => { for (let y = Math.max(2, y0); y <= Math.min(h - 3, y1); y++) for (let x = Math.max(2, x0); x <= Math.min(w - 3, x1); x++) f(I(x, y), x, y); };
    const post = (x, y) => { const i = I(x, y); if (tiles[i] === T.FLOOR && !ramp[i]) { tiles[i] = T.WALL; prop[i] = 1; } };
    const stair = (x0, y0, x1, y1, dir) => fill(x0, y0, x1, y1, (i) => { tiles[i] = T.FLOOR; prop[i] = 0; ramp[i] = 4 + dir; });
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.min(x, y, w - 1 - x, h - 1 - y) < 2) tiles[I(x, y)] = T.WALL;
    // 大運河（幅 4）: 2 か所で折れる
    const s = rng() < 0.5 ? 1 : -1, m0 = 21 + R(3) + (s < 0 ? 4 : 0), m1 = m0 + s * (4 + R(3)), ya = 11 + R(3), yb = 24 + R(3);
    const cl = [], cr = [];
    for (let y = 0; y < h; y++) { const turn = (y >= ya && y < ya + 4) || (y >= yb && y < yb + 4), m = y < ya || y >= yb + 4 ? m0 : m1; cl[y] = turn ? Math.min(m0, m1) : m; cr[y] = (turn ? Math.max(m0, m1) : m) + 3; }
    for (let y = 0; y < h; y++) for (let x = cr[y] + 1; x < w; x++) lv[I(x, y)] = 1;
    for (let y = 2; y < h - 2; y++) fill(cl[y], y, cr[y], y, (i) => { tiles[i] = T.WATER; });
    // 細い水路（幅 2）と平らな橋
    const cut = [[13 + R(3), 26 + R(3)], [17 + R(4)]], blocks = [];
    cut.forEach((rows, side) => {
      let y0 = 2;
      for (const c of [...rows, h - 2]) {
        const y1 = c - 1; let x0 = 2, x1 = w - 3;
        for (let y = y0; y <= y1; y++) { if (side) x0 = Math.max(x0, cr[y] + 1); else x1 = Math.min(x1, cl[y] - 1); }
        blocks.push({ side, x0, y0, x1, y1 }); y0 = c + 2;
        if (c < h - 2) for (let y = c; y < c + 2; y++) { if (side) fill(cr[y] + 1, y, w - 3, y, (i) => { tiles[i] = T.WATER; }); else fill(2, y, cl[y] - 1, y, (i) => { tiles[i] = T.WATER; }); }
      }
    });
    // 区画の中身
    const start = { x: 4, y: 4 };
    let goal = null;
    const kinds = ['houses', 'court', 'plaza', 'market', 'houses', 'plaza', 'court', 'market', 'houses', 'houses'];
    for (let i = kinds.length - 1; i > 0; i--) { const j = R(i + 1); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
    const inner = (kind, x0, y0, x1, y1) => {
      const cx = (x0 + x1) >> 1, cy = (y0 + y1) >> 1;
      if (x1 - x0 < 4 || y1 - y0 < 4) kind = 'market';
      if (kind === 'houses') {               // 家並み: 路地をはさんで並ぶ石の家
        for (let y = y0; y + 2 <= y1; y += 5) for (let x = x0; x + 2 <= x1; x += 6) { const ww = 3 + R(2), hh = 2 + R(2); if (rng() < 0.88) { const xb = Math.min(x1, x + ww - 1), yb2 = Math.min(y1, y + hh - 1); fill(x, y, xb, yb2, (i) => { tiles[i] = T.WALL; }); map.houses.push([x, y, xb, yb2]); } }
      } else if (kind === 'court') {         // 中庭のある屋敷。入口は 3 か所
        fill(x0, y0, x1, y1, (i, x, y) => { if ((x === x0 || x === x1 || y === y0 || y === y1) && Math.abs(x - cx) > 1 && !(x === x0 && Math.abs(y - cy) <= 1) && rng() > 0.1) tiles[i] = T.WALL; });
        fill(cx - 1, cy - 1, cx + 1, cy + 1, (i) => { tiles[i] = T.BUSH; });
      } else if (kind === 'plaza') {         // 1 段高い広場と柱
        fill(x0, y0, x1, y1, (i) => { lv[i]++; });
        stair(cx - 1, y0 - 1, cx + 1, y0 - 1, 3); stair(cx - 1, y1 + 1, cx + 1, y1 + 1, 4);
        for (const x of [x0 + 1, x1 - 1]) for (let y = y0 + 1; y < y1; y += 2) post(x, y);
      } else for (let y = y0 + 1; y < y1; y += 3) for (let x = x0 + 1; x < x1; x += 3) { if (rng() < 0.6) post(x, y); else if (rng() < 0.5) fill(x, y, x + 1, y, (i) => { tiles[i] = T.BUSH; }); }   // くずれた柱の並ぶ市場
    };
    blocks.forEach((b, n) => {
      const x0 = b.x0 + 2, x1 = b.x1 - 2, y0 = b.y0 + 2, y1 = b.y1 - 2;
      if (n === blocks.length - 1) {          // 宮殿: 2 段つづきの大階段
        const cy = (b.y0 + b.y1) >> 1, px = Math.max(x0 + 1, w - 16);
        fill(px, y0 - 1, w - 3, y1 + 1, (i) => { lv[i] = 2; }); fill(px + 5, cy - 4, w - 3, cy + 4, (i) => { lv[i] = 3; });
        stair(px - 1, cy - 2, px - 1, cy + 2, 1); stair(px + 4, cy - 1, px + 4, cy + 1, 1);
        for (const y of [cy - 6, cy - 4, cy + 4, cy + 6]) if (y > y0 && y < y1) post(px + 2, y);
        for (const y of [cy - 3, cy + 3]) for (const x of [px + 6, px + 8]) post(x, y);
        goal = { x: w - 6, y: cy }; return;
      }
      if (x1 - x0 >= 13) { const c = (x0 + x1) >> 1; inner(n ? kinds.pop() : 'market', x0, y0, c - 2, y1); inner(kinds.pop(), c + 1, y0, x1, y1); } else inner(n ? kinds.pop() : 'market', x0, y0, x1, y1);
    });
    cut.forEach((rows, side) => rows.forEach((c) => {   // 平らな橋を 2 本ずつ
      const a = side ? Math.max(cr[c], cr[c + 1]) + 1 : 2, b = side ? w - 3 : Math.min(cl[c], cl[c + 1]) - 1, len = b - a;
      for (const f of [0.22, 0.75]) { const x = a + Math.round(len * f) - 1 + R(2); fill(x, c - 2, x + 2, c + 3, (i, xx, y) => { if (ramp[i]) return; if (y >= c && y < c + 2 || tiles[i] !== T.FLOOR) { tiles[i] = T.FLOOR; prop[i] = 0; } lv[i] = side; }); }
    }));
    for (const [a, b] of [[4, ya - 4], [ya + 5, yb - 4], [yb + 5, h - 6]]) {   // 大運河の太鼓橋: 手前の岸の階段で 1 段上がり、そのまま高い町へ
      let y = -1; for (let t = 0; t < 30 && y < 0; t++) { const c = a + R(b - a + 1); if (![...cut[0], ...cut[1]].some(q => c + 3 >= q && c - 1 <= q + 1)) y = c; }
      if (y < 0) continue;
      for (let k = 0; k < 3; k++) { const l = cl[y + k], r = cr[y + k]; fill(l - 4, y + k, l - 1, y + k, (i) => { tiles[i] = T.FLOOR; lv[i] = 0; ramp[i] = 0; prop[i] = 0; }); fill(l, y + k, r + 3, y + k, (i) => { tiles[i] = T.FLOOR; if (lv[i] !== 1) lv[i] = 1; ramp[i] = 0; prop[i] = 0; }); ramp[I(l - 1, y + k)] = 5; }
    }
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0], [0, -1]]) { const i = I(start.x + dx, start.y + dy); tiles[i] = T.FLOOR; prop[i] = 0; ramp[i] = 0; lv[i] = 0; }
    finishLevels(map, rng, start, { per: 1, stairs: true, keep: true });
    for (let i = 0; i < N; i++) if (tiles[i] !== T.WALL) prop[i] = 0;
    keepHouses(map);
    const mv = flipMap(map, rng() < 0.5, rng() < 0.5);
    return finishMap(map, rng, mv(start), mv(goal));
  }

  // ---------- 第83版: 灼熱の山脈（51〜60階）と沈んだ海の都（61〜70階） ----------
  /** 3×3 などの升目に置いた部屋を、すべてつながるように結ぶ辺。extra はよぶんに足す割合 */
  function gridLinks(gw, gh, rng, extra) {
    const all = [], par = Array.from({ length: gw * gh }, (_, i) => i), root = (i) => (par[i] === i ? i : (par[i] = root(par[i])));
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { if (x + 1 < gw) all.push([y * gw + x, y * gw + x + 1]); if (y + 1 < gh) all.push([y * gw + x, (y + 1) * gw + x]); }
    for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
    return all.filter(([a, b]) => { const p = root(a), q = root(b); if (p !== q) { par[p] = q; return true; } return rng() < extra; });
  }
  /** 灼熱の山脈: 溶岩の坑道。掘られた広間を坑道（幅 3）で結び、奥へ行くほど段々に下りる（3 → 0 段）。岩の割れ目を溶岩の川が流れ、坑道は石の橋で越える */
  function makeMineMap(fi, seed) {
    if (fi % 10 === 9) return makeBossFloor(fi, seed, 5);
    const rng = mulberry(seed * 7919 + fi * 104729 + 17);
    const w = 50, h = 40, N = w * h, R = (n) => Math.floor(rng() * n);
    const tiles = new Uint8Array(N).fill(T.WALL), lv = new Uint8Array(N), ramp = new Uint8Array(N), prop = new Uint8Array(N), ford = new Uint8Array(N);
    const I = (x, y) => y * w + x;
    const map = { w, h, tiles, lv, ramp, prop, ford, zone: 5, shape: 'mine' };
    const rooms = [], LV = [[3, 2, 2], [2, 2, 1], [1, 1, 0]];
    for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 3; gx++) rooms.push({ x: 9 + gx * 16 + R(3) - 1, y: 8 + gy * 12 + R(3) - 1, rx: 4.6 + rng() * 1.3, ry: 3.6 + rng() * 0.8, lv: LV[gy][gx], ph: rng() * 6.3 });
    for (const r of rooms) for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const a = Math.atan2(y - r.y, x - r.x); if (Math.hypot((x - r.x) / r.rx, (y - r.y) / r.ry) <= 1 + 0.12 * Math.sin(a * 3 + r.ph) + 0.06 * Math.sin(a * 7 - r.ph)) { tiles[I(x, y)] = T.FLOOR; lv[I(x, y)] = r.lv; } }
    // 坑道: まっすぐ掘る。段がちがえば、まん中に幅いっぱいの坂
    for (const [a, b] of gridLinks(3, 3, rng, 0.55)) {
      const A = rooms[a], B = rooms[b], hz = Math.abs(A.x - B.x) > Math.abs(A.y - B.y), m = hz ? (A.x + B.x) >> 1 : (A.y + B.y) >> 1;
      for (let t = hz ? A.x : A.y; t <= (hz ? B.x : B.y); t++) for (let k = -1; k <= 1; k++) {
        const i = hz ? I(t, A.y + k) : I(A.x + k, t), near = t <= m ? A : B;
        if (tiles[i] === T.WALL) { tiles[i] = T.FLOOR; lv[i] = near.lv; ford[i] = 1; }
        if (A.lv > B.lv && t === m + 1) ramp[i] = hz ? 2 : 4;
        if (A.lv < B.lv && t === m) ramp[i] = hz ? 1 : 3;
      }
    }
    // 溶岩の川: 岩の割れ目だけを流れる（床は石の橋として残る）
    const p1 = rng() * 6.3, p2 = rng() * 6.3, ry = 14 + 12 * R(2), rx = 17 + 16 * R(2);
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) if (tiles[I(x, y)] === T.WALL && (Math.abs(y - ry - 1.5 * Math.sin(x / 5 + p1)) <= 1.2 || Math.abs(x - rx - 1.5 * Math.sin(y / 5 + p2)) <= 1.2)) tiles[I(x, y)] = T.WATER;
    // 広間の中: 溶岩だまり・1 段高い足場・黒曜石・灰の草
    const start = { x: rooms[0].x, y: rooms[0].y }, goal = { x: rooms[8].x, y: rooms[8].y };
    rooms.forEach((r, n) => {
      if (n === 0 || n === 8) return;
      const ox = r.x + (rng() < 0.5 ? -3 : 3), oy = r.y + (rng() < 0.5 ? -2 : 2), k = rng();
      for (let y = oy - 2; y <= oy + 2; y++) for (let x = ox - 3; x <= ox + 3; x++) {
        const i = I(x, y); if (tiles[i] !== T.FLOOR || ford[i] || ramp[i] || Math.abs(x - r.x) <= 1 || Math.abs(y - r.y) <= 1) continue;
        if (k < 0.5) { if (Math.hypot((x - ox) / 2, y - oy) <= 1.3) tiles[i] = T.WATER; } else if (r.lv < 3 && k < 0.8) lv[i] = r.lv + 1;
      }
      for (let c = 0; c < 4; c++) { const x = r.x - 4 + R(9), y = r.y - 3 + R(7), i = I(x, y); if (tiles[i] !== T.FLOOR || ford[i] || Math.abs(x - r.x) <= 1 || Math.abs(y - r.y) <= 1) continue; if (c < 2) { tiles[i] = T.WALL; prop[i] = 1; } else tiles[i] = T.BUSH; }
    });
    finishLevels(map, rng, start, { per: 1, keep: true });
    for (let i = 0; i < N; i++) { if (tiles[i] !== T.WALL) prop[i] = 0; if (tiles[i] !== T.FLOOR || ramp[i]) ford[i] = 0; }
    const mv = flipMap(map, rng() < 0.5, rng() < 0.5);
    return finishMap(map, rng, mv(start), mv(goal));
  }

  /** 沈んだ海の都: 水没遺跡。一面の深い水から、石の台座（1〜2 段）と通路が出ている。歩ける浅瀬（0 段）へは石の階段で下りる。奥に神殿（3 段） */
  function makeSunkenMap(fi, seed) {
    if (fi % 10 === 9) return makeBossFloor(fi, seed, 6);
    const rng = mulberry(seed * 7919 + fi * 104729 + 17);
    const w = 54, h = 42, N = w * h, R = (n) => Math.floor(rng() * n);
    const tiles = new Uint8Array(N).fill(T.WATER), lv = new Uint8Array(N), ramp = new Uint8Array(N), prop = new Uint8Array(N), ford = new Uint8Array(N);
    const I = (x, y) => y * w + x;
    const map = { w, h, tiles, lv, ramp, prop, ford, zone: 6, shape: 'sunken', brick: true };
    const fill = (x0, y0, x1, y1, f) => { for (let y = Math.max(2, y0); y <= Math.min(h - 3, y1); y++) for (let x = Math.max(2, x0); x <= Math.min(w - 3, x1); x++) f(I(x, y), x, y); };
    const post = (x, y) => { const i = I(x, y); if (tiles[i] === T.FLOOR && !ramp[i]) { tiles[i] = T.WALL; prop[i] = 1; } };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.min(x, y, w - 1 - x, h - 1 - y) < 2) tiles[I(x, y)] = T.WALL;
    // 台座 4×3。段は となりと 1 段まで
    const nodes = [];
    for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 4; gx++) {
      const last = gx === 3 && gy === 2, x = 7 + gx * 13 + R(3) - 1, y = 7 + gy * 13 + R(3) - 1, hw = last ? 5 : 3 + R(2), hh = last ? 4 : 2 + R(2);
      nodes.push({ x: last ? w - 9 : x, y: last ? h - 8 : y, hw, hh, lv: last ? 2 : gx + gy === 0 ? 1 : 1 + R(2), last });
    }
    for (const n of nodes) fill(n.x - n.hw, n.y - n.hh, n.x + n.hw, n.y + n.hh, (i) => { tiles[i] = T.FLOOR; lv[i] = n.lv; });
    // 通路（幅 3）。段がちがえば、高い台座の手前に幅いっぱいの階段
    for (const [a, b] of gridLinks(4, 3, rng, 0.35)) {
      const A = nodes[a], B = nodes[b], hz = b === a + 1, c = hz ? Math.max(A.y - A.hh + 1, B.y - B.hh + 1, Math.min(A.y, B.y)) : Math.max(A.x - A.hw + 1, B.x - B.hw + 1, Math.min(A.x, B.x));
      const t0 = hz ? A.x + A.hw + 1 : A.y + A.hh + 1, t1 = hz ? B.x - B.hw - 1 : B.y - B.hh - 1, low = Math.min(A.lv, B.lv);
      for (let t = t0; t <= t1; t++) for (let k = -1; k <= 1; k++) {
        const i = hz ? I(t, c + k) : I(c + k, t); tiles[i] = T.FLOOR; lv[i] = low;
        if (A.lv > low && t === t0) ramp[i] = 4 + (hz ? 2 : 4);
        if (B.lv > low && t === t1) ramp[i] = 4 + (hz ? 1 : 3);
      }
    }
    // 浅瀬: 台座のそばの、砂のたまった所
    const shallow = (cx, cy, rx, ry) => { for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) if (tiles[I(x, y)] === T.WATER && Math.hypot((x - cx) / rx, (y - cy) / ry) <= 1 + 0.15 * Math.sin(x * 1.7 + y)) { tiles[I(x, y)] = T.FLOOR; lv[I(x, y)] = 0; ford[I(x, y)] = 1; } };
    nodes.forEach((n, k) => { if (k && !n.last && (k === 5 || rng() < 0.62)) { const s = rng() < 0.5 ? 1 : -1; if (rng() < 0.5) shallow(n.x + s * (n.hw + 2), n.y + n.hh, 3.6, 2.8); else shallow(n.x, n.y + s * (n.hh + 2), 4.2, 2.6); } });   // まん中の台座（5）のそばには必ず置く
    // 台座の上と、水の中の廃墟
    const start = { x: nodes[0].x, y: nodes[0].y };
    let goal = null;
    nodes.forEach((n, k) => {
      if (n.last) {   // 神殿
        fill(n.x - 2, n.y - 2, n.x + 4, n.y + 2, (i) => { lv[i] = 3; });
        fill(n.x - 3, n.y - 1, n.x - 3, n.y + 1, (i) => { ramp[i] = 5; });
        for (const y of [n.y - 3, n.y + 3]) for (let x = n.x - 4; x <= n.x + 4; x += 2) post(x, y);
        goal = { x: n.x + 1, y: n.y }; return;
      }
      if (!k) return;
      const c = rng();
      if (c < 0.45) for (const x of [n.x - n.hw, n.x + n.hw]) for (const y of [n.y - n.hh, n.y + n.hh]) post(x, y);
      else if (c < 0.75) fill(n.x - n.hw, n.y - n.hh, n.x + n.hw, n.y + n.hh, (i, x, y) => { if ((x === n.x - n.hw || y === n.y - n.hh) && Math.abs(x - n.x) > 1 && Math.abs(y - n.y) > 1 && rng() < 0.7) tiles[i] = T.WALL; });
      else fill(n.x - 1, n.y - 1, n.x + 1, n.y, (i) => { tiles[i] = T.BUSH; });
    });
    for (let k = 0; k < 14; k++) { const x = 4 + R(w - 9), y = 4 + R(h - 9), ww = 1 + R(2), hh = 1 + R(2); let ok = true; fill(x - 1, y - 1, x + ww, y + hh, (i) => { if (tiles[i] !== T.WATER) ok = false; }); if (ok) fill(x, y, x + ww - 1, y + hh - 1, (i) => { tiles[i] = T.WALL; if (ww * hh === 1) prop[i] = 1; }); }
    finishLevels(map, rng, start, { per: 1, stairs: true, keep: true });
    for (let i = 0; i < N; i++) { if (tiles[i] !== T.WALL) prop[i] = 0; if (tiles[i] !== T.FLOOR || ramp[i] || lv[i]) ford[i] = 0; }
    const mv = flipMap(map, rng() < 0.5, rng() < 0.5);
    return finishMap(map, rng, mv(start), mv(goal));
  }

  // ---------- 第85版: 天空の回廊（71〜80階）と星の海（81〜90階）。島や床のない所は「空」（WATER のマス。通れない） ----------
  /** a から b（たてか横にまっすぐ）へ、空の上に幅 3 の橋をかける。両はしの段がちがえば、橋のまん中に石の階段を並べる。橋のマスは map.ford */
  function skyBridge(map, ax, ay, bx, by) {
    const { w, tiles, lv, ramp, ford } = map, hz = ay === by, n = hz ? Math.abs(bx - ax) : Math.abs(by - ay), s = Math.sign(hz ? bx - ax : by - ay) || 1;
    const at = (t, k) => (hz ? (ay + k) * w + ax + t * s : (ay + t * s) * w + ax + k);
    const la = lv[ay * w + ax], lb = lv[by * w + bx], d = Math.abs(lb - la), up = Math.sign(lb - la);
    const gap = []; for (let t = 0; t <= n; t++) if ([-1, 0, 1].every(k => tiles[at(t, k)] === T.WATER)) gap.push(t);
    if (gap.length < Math.max(1, d * 2 - 1)) return false;
    const mid = gap[gap.length >> 1] , st = []; for (let i = 0; i < d; i++) st.push(mid - (d - 1) + i * 2);
    if (d && (st[0] < gap[0] || st[d - 1] > gap[gap.length - 1])) return false;
    for (let t = 0; t <= n; t++) for (let k = -1; k <= 1; k++) {
      const i = at(t, k); if (tiles[i] !== T.WATER) continue;
      const pass = st.filter(q => (up > 0 ? q < t : q <= t)).length;   // t までに越えた階段の数（下りの階段のマスは、下の段に数える）
      tiles[i] = T.FLOOR; ford[i] = 1; lv[i] = la + up * pass;
      if (st.includes(t)) { ramp[i] = 4 + (hz ? (up * s > 0 ? 1 : 2) : (up * s > 0 ? 3 : 4)); ford[i] = 0; }
    }
    return true;
  }
  /** 天空の回廊: 雲の上の浮島。島ごとに高さがちがい（0〜3 段）、白い石の橋と階段でつながる */
  function makeIslesMap(fi, seed) {
    if (fi % 10 === 9) return makeBossFloor(fi, seed, 7);
    const rng = mulberry(seed * 7919 + fi * 104729 + 17);
    const w = 58, h = 44, N = w * h, R = (n) => Math.floor(rng() * n);
    const tiles = new Uint8Array(N).fill(T.WATER), lv = new Uint8Array(N), ramp = new Uint8Array(N), prop = new Uint8Array(N), ford = new Uint8Array(N);
    const I = (x, y) => y * w + x;
    const map = { w, h, tiles, lv, ramp, prop, ford, zone: 7, shape: 'isles' };
    const nodes = [];
    for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 4; gx++) {
      const k = gx + gy, ends = k === 0 || k === 5;
      nodes.push({ x: 8 + gx * 14 + R(3) - 1, y: 8 + gy * 14 + R(3) - 1, rx: ends ? 4.7 : 3.5 + rng() * 1.2, ry: ends ? 4.5 : 3.4 + rng() * 1.2, lv: k === 0 ? 0 : k === 5 ? 3 : Math.min(3, Math.floor(k * 0.6 + rng() * 1.3)), ph: rng() * 6.3 });
    }
    // となりの島との段の差は 2 まで（入口 0 段・出口 3 段）
    for (let it = 0; it < 4; it++) nodes.forEach((n, i) => { for (const j of [i % 4 < 3 ? i + 1 : -1, i + 4]) { const m = nodes[j]; if (!m) continue; if (m.lv - n.lv > 2) { if (i) n.lv = m.lv - 2; else m.lv = n.lv + 2; } if (n.lv - m.lv > 2) n.lv = m.lv + 2; } });
    nodes.forEach((n, i) => { for (const j of [i % 4 < 3 ? i + 1 : -1, i + 4]) { const m = nodes[j]; if (m && Math.abs(m.lv - n.lv) === 2) for (const o of [n, m]) { o.rx = Math.min(o.rx, 3.7); o.ry = Math.min(o.ry, 3.6); } } });   // 2 段ちがう島の間は、階段 2 つぶん空ける
    for (const n of nodes) for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const a = Math.atan2(y - n.y, x - n.x); if (Math.hypot((x - n.x) / n.rx, (y - n.y) / n.ry) <= 1 + 0.1 * Math.sin(a * 3 + n.ph) + 0.05 * Math.sin(a * 5 - n.ph)) { tiles[I(x, y)] = T.FLOOR; lv[I(x, y)] = n.lv; } }
    for (const [a, b] of gridLinks(4, 3, rng, 0.4)) {
      const A = nodes[a], B = nodes[b], hz = b === a + 1, c = hz ? (A.y + B.y) >> 1 : (A.x + B.x) >> 1;
      if (hz) skyBridge(map, A.x, c, B.x, c); else skyBridge(map, c, A.y, c, B.y);
    }
    // 島の上: くずれた回廊の柱・石の壁・花の草むら
    const start = { x: nodes[0].x, y: nodes[0].y }, goal = { x: nodes[11].x, y: nodes[11].y };
    const free = (x, y) => { const i = I(x, y); return tiles[i] === T.FLOOR && !ramp[i] && !ford[i]; };
    nodes.forEach((n, k) => {
      if (k === 0) return;
      if (k === 11 || rng() < 0.4) { for (const sx of [-2, 2]) for (const sy of [-2, 2]) if (free(n.x + sx, n.y + sy)) { tiles[I(n.x + sx, n.y + sy)] = T.WALL; prop[I(n.x + sx, n.y + sy)] = 1; } return; }
      const sx = rng() < 0.5 ? -1 : 1, sy = rng() < 0.5 ? -1 : 1;
      if (rng() < 0.5) for (const [dx, dy] of [[2, 2], [3, 2], [2, 3]]) { if (free(n.x + sx * dx, n.y + sy * dy)) tiles[I(n.x + sx * dx, n.y + sy * dy)] = T.WALL; }
      for (const [dx, dy] of [[-2, 2], [-3, 2], [-2, 3]]) if (free(n.x + sx * dx, n.y + sy * dy)) tiles[I(n.x + sx * dx, n.y + sy * dy)] = T.BUSH;
    });
    // 空にうかぶ小さな岩（通れない）
    for (let k = 0; k < 16; k++) { const x = 3 + R(w - 6), y = 3 + R(h - 6); let ok = true; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (tiles[I(x + dx, y + dy)] !== T.WATER) ok = false; if (!ok) continue; const v = R(4); for (const [dx, dy] of [[0, 0], [1, 0], [0, 1]]) if (rng() < 0.75 || !(dx + dy)) { tiles[I(x + dx, y + dy)] = T.WALL; lv[I(x + dx, y + dy)] = v; } }
    finishLevels(map, rng, start, { per: 1, stairs: true, keep: true });
    for (let i = 0; i < N; i++) { if (tiles[i] !== T.WALL) prop[i] = 0; if (tiles[i] !== T.FLOOR || ramp[i]) ford[i] = 0; }
    const mv = flipMap(map, rng() < 0.5, rng() < 0.5);
    return finishMap(map, rng, mv(start), mv(goal));
  }

  /** 星の海: 星の広間。星空にうかぶ同心円の床（外の輪 0 段・中の輪 1 段・中央 2 段・祭壇 3 段）を、放射の階段で中央へ上る。四すみに小さな円い部屋 */
  function makeStarMap(fi, seed) {
    if (fi % 10 === 9) return makeBossFloor(fi, seed, 8);
    const rng = mulberry(seed * 7919 + fi * 104729 + 17);
    const w = 50, h = 50, N = w * h, C = 25, R = (n) => Math.floor(rng() * n);
    const tiles = new Uint8Array(N).fill(T.WATER), lv = new Uint8Array(N), ramp = new Uint8Array(N), prop = new Uint8Array(N), ford = new Uint8Array(N);
    const I = (x, y) => y * w + x;
    const map = { w, h, tiles, lv, ramp, prop, ford, zone: 8, shape: 'stars', brick: true };
    const each = (f) => { for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) f(I(x, y), x, y, Math.hypot(x - C, y - C), Math.atan2(y - C, x - C)); };
    const wide = 17 + rng() * 0.9;
    each((i, x, y, d) => { const v = d <= 2.6 ? 3 : d <= 5.3 ? 2 : d >= 7.4 && d <= 10.6 ? 1 : d >= 13 && d <= wide ? 0 : -1; if (v >= 0) { tiles[i] = T.FLOOR; lv[i] = v; } });
    // 四すみの円い部屋。右下が入口（あとで裏返す）
    const rooms = [[1, 1], [-1, 1], [1, -1], [-1, -1]].filter((_, k) => k === 0 || rng() < 0.75).map(([sx, sy], k) => ({ x: C + sx * 15, y: C + sy * 15, r: 4.3 + rng() * 0.8 }));
    for (const r of rooms) each((i, x, y) => { if (Math.hypot(x - r.x, y - r.y) <= r.r) { if (tiles[i] === T.WATER) lv[i] = 0; tiles[i] = T.FLOOR; } });
    // 輪の切れ目: 1 か所ずつ。近道をなくし、輪をめぐらせる
    const ang = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
    const c0 = (22.5 + 45 * R(8)) * Math.PI / 180, c1 = (45 + 90 * R(4)) * Math.PI / 180;
    each((i, x, y, d, a) => { if (rooms.some(r => Math.hypot(x - r.x, y - r.y) <= r.r)) return; if (d > 12 && ang(a, c0) * d < 1.6 || d > 7 && d < 11 && ang(a, c1) * d < 1.6) { tiles[i] = T.WATER; lv[i] = 0; } });
    // 放射の橋と階段: 外 → 中は入口から遠い上・左、中 → 中央はそれと別の向き
    const D = [[0, -1], [-1, 0], [1, 0], [0, 1]], p = R(3), outs = p === 2 ? [0, 1] : [p], ins = [0, 1, 2, 3].filter(k => !outs.includes(k)), in1 = ins[R(ins.length)];
    for (const k of outs) skyBridge(map, C + D[k][0] * 15, C + D[k][1] * 15, C + D[k][0] * 9, C + D[k][1] * 9);
    skyBridge(map, C + D[in1][0] * 9, C + D[in1][1] * 9, C + D[in1][0] * 4, C + D[in1][1] * 4);
    const up = [0, 1, 2, 3].filter(k => k !== in1)[R(3)];
    for (let q = -1; q <= 1; q++) ramp[I(C + D[up][0] * 3 + D[up][1] * q, C + D[up][1] * 3 + D[up][0] * q)] = 4 + dirIndex(-D[up][0], -D[up][1]);
    // 柱: 輪にそって等間隔。星の草むら
    const start = { x: rooms[0].x, y: rooms[0].y }, goal = { x: C, y: C };
    const put = (x, y, t) => { const i = I(x, y); if (tiles[i] !== T.FLOOR || ramp[i] || ford[i]) return; tiles[i] = t; if (t === T.WALL) prop[i] = 1; };
    for (let k = 0; k < 16; k++) { const a = (k + 0.5) * Math.PI / 8; if (k % 2 || rng() < 0.4) put(Math.round(C + Math.cos(a) * (wide - 0.9)), Math.round(C + Math.sin(a) * (wide - 0.9)), T.WALL); if (k % 4 === 1) put(Math.round(C + Math.cos(a) * 8.2), Math.round(C + Math.sin(a) * 8.2), T.WALL); }
    rooms.slice(1).forEach(r => { const t = rng() < 0.5 ? T.WALL : T.BUSH; for (const [dx, dy] of [[2, 2], [-2, 2], [2, -2], [-2, -2]]) put(r.x + dx, r.y + dy, t); if (t === T.BUSH) put(r.x, r.y, t); });
    for (let k = 0; k < 5; k++) { const a = rng() * 6.3; for (let q = 0; q < 3; q++) put(Math.round(C + Math.cos(a + q * 0.07) * 15), Math.round(C + Math.sin(a + q * 0.07) * 15), T.BUSH); }
    finishLevels(map, rng, start, { per: 0, stairs: true, keep: true });
    for (let i = 0; i < N; i++) { if (tiles[i] !== T.WALL) prop[i] = 0; if (tiles[i] !== T.FLOOR || ramp[i]) ford[i] = 0; }
    const mv = flipMap(map, rng() < 0.5, rng() < 0.5);
    return finishMap(map, rng, mv(start), mv(goal));
  }

  // ---------- 第87版: 終焉の深淵（91〜100階） ----------
  /** 終焉の深淵: 迷宮。9×9 の升目に幅 2〜3 の通路を掘り、厚さ 2 の壁で仕切る。外の 3 段から中心の 0 段へ、石段で 1 段ずつ下りる。行き止まりはほとんど残さず、回り道がある */
  function makeMazeMap(fi, seed) {
    if (fi % 10 === 9) return makeBossFloor(fi, seed, 9);
    const rng = mulberry(seed * 7919 + fi * 104729 + 17);
    const G = 9, w = G * 5 + 4, h = w, N = w * h, R = (n) => Math.floor(rng() * n);
    const tiles = new Uint8Array(N).fill(T.WALL), lv = new Uint8Array(N), ramp = new Uint8Array(N), prop = new Uint8Array(N);
    const I = (x, y) => y * w + x, X = (g) => 3 + g * 5;                                 // 升目 g の通路は X(g)〜X(g)+2
    const map = { w, h, tiles, lv, ramp, prop, zone: 9, shape: 'maze', brick: true };
    const C = (G - 1) / 2, cell = (gx, gy) => gy * G + gx;
    const L = new Uint8Array(G * G); for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) L[cell(gx, gy)] = Math.max(0, Math.max(Math.abs(gx - C), Math.abs(gy - C)) - 1);
    // 広間: 2×2 の升目を 1 つの部屋にする（段は、いちばん多い段にそろえる）
    const hall = new Int8Array(G * G).fill(-1), halls = [];
    for (let t = 0; t < 40 && halls.length < 5; t++) {
      const gx = R(G - 1), gy = R(G - 1), cs = [cell(gx, gy), cell(gx + 1, gy), cell(gx, gy + 1), cell(gx + 1, gy + 1)];
      if (cs.some(c => hall[c] >= 0) || cs.includes(cell(C, C)) || gx + gy < 2 || new Set(cs.map(c => L[c])).size > 1 && rng() < 0.5) continue;
      if (halls.some(o => Math.abs(o.gx - gx) < 3 && Math.abs(o.gy - gy) < 3)) continue;
      const v = cs.map(c => L[c]).sort((a, b) => a - b)[2]; for (const c of cs) { L[c] = v; hall[c] = halls.length; }
      halls.push({ gx, gy, v });
    }
    // 通路: 全部の升目がつながるように結ぶ。段のちがう升目どうしは後まわしにして、階段を増やしすぎない
    const par = Array.from({ length: G * G }, (_, i) => i), root = (i) => (par[i] === i ? i : (par[i] = root(par[i])));
    const E = []; for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) for (const [dx, dy] of [[1, 0], [0, 1]]) { if (gx + dx >= G || gy + dy >= G) continue; const a = cell(gx, gy), b = cell(gx + dx, gy + dy), d = Math.abs(L[a] - L[b]); if (d < 2) E.push({ a, b, d, hz: !!dx, same: hall[a] >= 0 && hall[a] === hall[b], k: rng() + d * 0.55 }); }
    E.sort((p, q) => (q.same - p.same) || p.k - q.k);
    const deg = new Uint8Array(G * G), open = (e) => { e.on = true; deg[e.a]++; deg[e.b]++; };
    for (const e of E) { const p = root(e.a), q = root(e.b); if (p !== q) { par[p] = q; open(e); } else if (e.same || rng() < (e.d ? 0.1 : 0.14)) open(e); }
    for (let c = 0; c < G * G; c++) if (deg[c] < 2 && c) { const o = E.filter(e => !e.on && (e.a === c || e.b === c)).sort((p, q) => p.d - q.d); if (o.length) open(o[0]); }   // 行き止まりを回り道に
    const fill = (x0, y0, x1, y1, f) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) f(I(x, y), x, y); };
    for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) fill(X(gx), X(gy), X(gx) + 2, X(gy) + 2, (i) => { tiles[i] = T.FLOOR; lv[i] = L[cell(gx, gy)]; });
    for (const e of E) {
      const ax = X(e.a % G), ay = X((e.a / G) | 0), [x0, y0] = e.hz ? [ax + 3, ay] : [ax, ay + 3];
      if (!e.on) {                                                       // 仕切り: ところどころ壁が落ちて、紅い裂け目になっている
        if (rng() < 0.15) fill(x0, y0, x0 + (e.hz ? 1 : 2), y0 + (e.hz ? 2 : 1), (i) => { tiles[i] = T.WATER; lv[i] = Math.min(L[e.a], L[e.b]); });
        continue;
      }
      for (let q = 0; q < 2; q++) for (let k = 0; k < 3; k++) {
        const i = e.hz ? I(x0 + q, y0 + k) : I(x0 + k, y0 + q); tiles[i] = T.FLOOR;
        lv[i] = q ? L[e.b] : L[e.a];
        if (L[e.a] > L[e.b] && q === 1) ramp[i] = 4 + (e.hz ? 2 : 4);
        if (L[e.a] < L[e.b] && q === 0) ramp[i] = 4 + (e.hz ? 1 : 3);
      }
    }
    for (const o of halls) {                                             // 広間: まん中のすき間も床に。柱か、紅い裂け目
      const x = X(o.gx), y = X(o.gy); fill(x, y, x + 7, y + 7, (i) => { tiles[i] = T.FLOOR; lv[i] = o.v; });
      if (rng() < 0.5) fill(x + 3, y + 3, x + 4, y + 4, (i) => { tiles[i] = T.WATER; }); else for (const [px, py] of [[2, 2], [5, 2], [2, 5], [5, 5]]) { tiles[I(x + px, y + py)] = T.WALL; prop[I(x + px, y + py)] = 1; }
    }
    // 中心の広間（0 段）: 柱に囲まれた出口
    const cx = X(C) + 1; fill(cx - 4, cx - 4, cx + 4, cx + 4, (i) => { tiles[i] = T.FLOOR; lv[i] = 0; ramp[i] = 0; });
    for (const [dx, dy] of [[3, 3], [-3, 3], [3, -3], [-3, -3]]) { tiles[I(cx + dx, cx + dy)] = T.WALL; prop[I(cx + dx, cx + dy)] = 1; }
    // 通路に変化: 壁ぎわの 1 列をふさいで幅 2 に・黒い草むら
    const linked = new Set(E.filter(e => e.on).flatMap(e => (e.hz ? [e.a + ':r', e.b + ':l'] : [e.a + ':d', e.b + ':u'])));
    for (let c = 1; c < G * G; c++) {
      const gx = c % G, gy = (c / G) | 0; if (hall[c] >= 0 || Math.max(Math.abs(gx - C), Math.abs(gy - C)) < 2) continue;
      const x = X(gx), y = X(gy), k = rng();
      if (k < 0.28) { const s = ['l', 'r', 'u', 'd'].filter(q => !linked.has(c + ':' + q)); if (!s.length) continue; const q = s[R(s.length)]; for (let t = 0; t < 3; t++) tiles[q === 'l' ? I(x, y + t) : q === 'r' ? I(x + 2, y + t) : q === 'u' ? I(x + t, y) : I(x + t, y + 2)] = T.WALL; } else if (k < 0.42) { const i = I(x + 2 * R(2), y + 2 * R(2)); if (!ramp[i]) tiles[i] = T.BUSH; }
    }
    const start = { x: X(0) + 1, y: X(0) + 1 }, goal = { x: cx, y: cx };
    finishLevels(map, rng, start, { per: 0, stairs: true, keep: true });
    for (let i = 0; i < N; i++) if (tiles[i] !== T.WALL) prop[i] = 0;
    const mv = flipMap(map, rng() < 0.5, rng() < 0.5);
    return finishMap(map, rng, mv(start), mv(goal));
  }

  /** 出口を決めて仕上げる。goal がなければ、いちばん遠い所（遠くにいちばん高い段があればそこ） */
  function finishMap(map, rng, start, goal) {
    const { w, h, tiles, lv, ramp } = map, N = w * h, dist = bfs(map, start.x, start.y);
    let far = 0, best = -1;
    for (let i = 0; i < N; i++) if (dist[i] > far) { far = dist[i]; best = i; }
    if (goal) best = goal.y * w + goal.x;
    else { let bs = -1; for (let i = 0; i < N; i++) if (dist[i] >= far * 0.7 && !ramp[i] && tiles[i] === T.FLOOR) { const s = lv[i] * 1000 + dist[i]; if (s > bs) { bs = s; best = i; } } }
    map.start = start; map.exit = { x: best % w, y: (best / w) | 0 }; map.dist = dist; map.far = far; map.rng = rng;
    return map;
  }
  const SHAPES = { 0: makeEldeMap, 1: makeNecroMap, 2: makeFrostMap, 3: makeGarmMap, 4: makeNoxMap, 5: makeMineMap, 6: makeSunkenMap, 7: makeIslesMap, 8: makeStarMap, 9: makeMazeMap };

  /** その階のマップを作る（seed が同じなら同じマップ） */
  function makeMap(fi, seed) {
    const zone0 = Math.floor(fi / D.FLOORS_PER_ZONE);
    if (SHAPES[zone0]) return SHAPES[zone0](fi, seed);   // 第80版: 形を作り直した区域
    const rng = mulberry(seed * 7919 + fi * 104729 + 17);
    const zone = Math.floor(fi / D.FLOORS_PER_ZONE);
    const w = 34 + Math.min(10, zone), h = 30 + Math.min(10, zone);
    let tiles = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) tiles[i] = rng() < 0.42 ? T.WALL : T.FLOOR;
    const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? T.WALL : tiles[y * w + x];
    for (let it = 0; it < 4; it++) {
      const next = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && at(x + dx, y + dy) === T.WALL) n++;
        next[y * w + x] = (n >= 5 || (it < 2 && n <= 1 && rng() < 0.3)) ? T.WALL : T.FLOOR;
      }
      tiles = next;
    }
    for (let x = 0; x < w; x++) { tiles[x] = T.WALL; tiles[(h - 1) * w + x] = T.WALL; }
    for (let y = 0; y < h; y++) { tiles[y * w] = T.WALL; tiles[y * w + w - 1] = T.WALL; }
    // いちばん広い場所だけを残す
    const seen = new Int32Array(w * h).fill(-1);
    let best = -1, bestSize = 0, region = 0;
    for (let i = 0; i < w * h; i++) {
      if (tiles[i] !== T.FLOOR || seen[i] >= 0) continue;
      const q = [i]; seen[i] = region;
      for (let k = 0; k < q.length; k++) {
        const p = q[k], x = p % w, y = (p / w) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const np = (y + dy) * w + x + dx; if (tiles[np] === T.FLOOR && seen[np] < 0) { seen[np] = region; q.push(np); } }
      }
      if (q.length > bestSize) { bestSize = q.length; best = region; }
      region++;
    }
    for (let i = 0; i < w * h; i++) if (tiles[i] === T.FLOOR && seen[i] !== best) tiles[i] = T.WALL;
    const map = { w, h, tiles, zone };
    // スタート（左上に近い床）と、いちばん遠い場所
    let start = null;
    for (let s = 0; s < w + h && !start; s++) for (let x = 0; x <= s; x++) { const y = s - x; if (x < w && y < h && tiles[y * w + x] === T.FLOOR) { start = { x, y }; break; } }
    const dist = bfs(map, start.x, start.y);
    let far = 0, farP = 0;
    for (let i = 0; i < w * h; i++) if (dist[i] > far) { far = dist[i]; farP = i; }
    const exit = { x: farP % w, y: (farP / w) | 0 };
    // 地形: 水・草むら・高台（スタートと出口のまわりは空ける）
    const near = (x, y, p, r) => Math.abs(x - p.x) + Math.abs(y - p.y) <= r;
    const blob = (type, count, size) => {
      for (let n = 0; n < count; n++) {
        for (let tries = 0; tries < 30; tries++) {
          const cx = 2 + Math.floor(rng() * (w - 4)), cy = 2 + Math.floor(rng() * (h - 4));
          if (tiles[cy * w + cx] !== T.FLOOR || near(cx, cy, start, 5) || near(cx, cy, exit, 4)) continue;
          const r = size * (0.6 + rng() * 0.6);
          for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx - 3; x <= cx + 3; x++) {
            if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue;
            if (tiles[y * w + x] === T.FLOOR && Math.hypot(x - cx, y - cy) <= r && !near(x, y, start, 3) && !near(x, y, exit, 2)) tiles[y * w + x] = type;
          }
          break;
        }
      }
    };
    blob(T.HIGH, 4, 2.2);
    blob(T.BUSH, 7, 1.8);
    blob(T.WATER, 2, 1.6);
    const d2 = bfs(map, start.x, start.y);
    if (d2[exit.y * w + exit.x] < 0) for (let i = 0; i < w * h; i++) if (tiles[i] === T.WATER) tiles[i] = T.FLOOR;
    map.start = start;
    map.exit = exit;
    map.dist = bfs(map, start.x, start.y);
    map.far = far;
    map.rng = rng;
    return map;
  }

  /** 第50版: 防衛の城の地図（js/castles.js。背景ガチャの城を Blender で軽くし、2m を 1 マスにしたもの） */
  function makeCastleMap(c, fi, seed) {
    const rng = mulberry(seed * 7919 + fi * 104729 + 29);
    const { w, h } = c;
    const tiles = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) tiles[y * w + x] = c.grid[y][x] === '#' ? T.WALL : T.FLOOR;
    const map = { w, h, tiles, zone: Math.floor(fi / D.FLOORS_PER_ZONE), castle: c.key };
    map.start = { x: c.heroes[0], y: c.heroes[1] };
    map.exit = { x: c.heroes[0], y: c.heroes[1] };          // 守りぬいたら、転送されてきた場所から帰る
    map.dist = bfs(map, map.start.x, map.start.y);
    map.far = 0;
    for (let i = 0; i < w * h; i++) if (map.dist[i] > map.far) map.far = map.dist[i];
    map.rng = rng;
    return map;
  }

  /**
   * 第57版: 防衛の町（城壁に囲まれた町）。城の地図と同じ形（grid・gate・lord・heroes・enemy）で作るので、城の防衛の仕組みがそのまま使える。
   *   lord = 町の奥の神殿にある宝の場所。heroes = 転送されてくる場所（門の内側の大通り）。enemy = 魔物が来る場所（南の門の外）
   *   描くための情報: walls（城壁のマス）・towers・houses（家の四角）・temple（神殿の四角）・streets（石畳のマス）・plaza
   */
  const TOWN_W = 34, TOWN_H = 42;
  function makeTownDef(fi, seed) {
    const rng = mulberry(seed * 4241 + fi * 7307 + 11);
    const W = TOWN_W, H = TOWN_H;
    const X0 = 3, X1 = 30, Y0 = 3, Y1 = 31;                 // 城壁の四角（このマスが壁）
    const GX = 16;                                          // 門は GX と GX+1 の 2 マス
    const cell = [];
    for (let y = 0; y < H; y++) cell.push(new Array(W).fill('.'));
    const walls = [], towers = [], houses = [], streets = [];
    for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
      if (x !== X0 && x !== X1 && y !== Y0 && y !== Y1) continue;
      if (y === Y1 && (x === GX || x === GX + 1)) continue;   // 門
      cell[y][x] = '#'; walls.push({ x, y });
    }
    for (const [x, y] of [[X0, Y0], [X1, Y0], [X0, Y1], [X1, Y1], [GX - 1, Y1], [GX + 2, Y1], [X0, 17], [X1, 17], [10, Y0], [23, Y0]]) towers.push({ x, y });
    // 神殿（北のまん中）。前に 2 マスのくぼみ（宝の祭壇）がある
    const temple = { x: 13, y: 5, w: 8, h: 5 };
    for (let y = temple.y; y < temple.y + temple.h; y++) for (let x = temple.x; x < temple.x + temple.w; x++) cell[y][x] = '#';
    for (let y = 7; y < temple.y + temple.h; y++) for (const x of [GX, GX + 1]) cell[y][x] = '.';
    const plaza = { x: 12, y: 10, w: 10, h: 3 };
    // 石畳: 大通り（門 → 神殿）・横の通り・広場・城壁の内側の小道
    const street = (x, y) => { if (cell[y][x] === '.') streets.push({ x, y }); };
    for (let y = 10; y < Y1; y++) { street(GX, y); street(GX + 1, y); }
    for (let x = X0 + 1; x < X1; x++) { street(x, 18); street(x, 19); }
    for (let y = plaza.y; y < plaza.y + plaza.h; y++) for (let x = plaza.x; x < plaza.x + plaza.w; x++) if (x !== GX && x !== GX + 1) street(x, y);
    for (let y = Y1 + 1; y < H; y++) { street(GX, y); street(GX + 1, y); }      // 門の外の道
    // 家: 4 つの区画に、3〜4 × 3 の家を 1 マスのすき間をあけて並べる（ところどころ庭）
    const blocks = [{ x0: 5, x1: 11, y0: 5, y1: 17 }, { x0: 22, x1: 28, y0: 5, y1: 17 }, { x0: 5, x1: 15, y0: 21, y1: 29 }, { x0: 18, x1: 28, y0: 21, y1: 29 }];
    const yards = [];
    for (const b of blocks) {
      for (let by = b.y0; by + 2 <= b.y1; by += 4) {
        for (let bx = b.x0; bx <= b.x1;) {
          const hw = Math.min(b.x1 - bx + 1, rng() < 0.5 ? 3 : 4);
          if (hw < 3) break;
          if (rng() < 0.84) {
            houses.push({ x: bx, y: by, w: hw, h: 3, v: Math.floor(rng() * 4), door: rng() < 0.5 ? 1 : -1 });
            for (let y = by; y < by + 3; y++) for (let x = bx; x < bx + hw; x++) cell[y][x] = '#';
          } else yards.push({ x: bx + Math.floor(hw / 2), y: by + 1 });
          bx += hw + 1;
        }
      }
    }
    const lord = [GX, 7];
    const grid = cell.map(r => r.join(''));
    const floor = []; for (let y = 0; y < H; y++) floor.push(new Array(W).fill(0));
    const gate = [[GX, Y1], [GX + 1, Y1]];
    return { key: 'town' + fi, town: true, w: W, h: H, grid, floor, gate, lord, heroes: [GX, Y1 - 3], enemy: [GX, H - 4],
      walls, towers, houses, temple, plaza, streets, yards, box: { X0, X1, Y0, Y1 }, zone: Math.floor(fi / D.FLOORS_PER_ZONE) };
  }

  // ---------- 第34版: 区域の大地図（同じ seed なら毎回同じ地図。探索した場所は保存して次も使う） ----------
  // 第89版: 大地図の形の版。形を変えたら上げる（保存してある探索の記録は、game.js の sanitize が使った物資を返して最初に戻す）
  const REGION_GEN = 2;
  /**
   * 第89版: 骨の帝国の「滅びた帝都」。縦 2 本・横 2 本の大通りで 3×3 の街区に分け、奥（右下）へ行くほど段が上がる。
   * 街区はそれぞれ形がちがい、どれも 2 つ以上の門で大通りとつながる。左上がスタート、右下のいちばん高い段が骨の竜の玉座
   * 返り値は makeMap と同じ形 + areas（[{ x, y, name }]）・region: true・road（大通り）・marks（遠くから見える目印）
   */
  function makeRegionMap(seed, zone) {
    const W = 112, H = 112, N = W * H;
    const rng = mulberry(seed * 7919 + zone * 104729 + 31);
    const Z = D.ZONES[zone] || D.ZONES[1];
    const k = bossKit(W, H, rng), { tiles, lv, ramp, prop, I } = k;
    const road = new Uint8Array(N), marks = [];
    const ri = (lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
    // 街区と大通りの位置（大通りは幅 5。少しずれる）
    const cut = () => { const p = 35 + ri(-2, 2), q = 72 + ri(-2, 2); return [[3, p - 1], [p, p + 4], [p + 5, q - 1], [q, q + 4], [q + 5, 108]]; };
    const cs = cut(), rs = cut();
    const LV = [[0, 0, 1, 1, 2], [0, 0, 1, 1, 1], [0, 0, 1, 1, 1], [1, 1, 1, 1, 2], [1, 1, 2, 2, 2]];
    tiles.fill(T.WALL);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) k.rect(cs[c][0], rs[r][0], cs[c][1], rs[r][1], (i) => { tiles[i] = T.FLOOR; lv[i] = LV[r][c]; if (r % 2 || c % 2) road[i] = 1; });
    // 段のちがう所に石段を置く（低い側の端の列。lo から hi へ上る）。(x0,y0)-(x1,y1) は低い側のマス
    const step = (x0, y0, x1, y1, dx, dy) => k.rect(x0, y0, x1, y1, (i) => { tiles[i] = T.FLOOR; prop[i] = 0; ramp[i] = 4 + dirIndex(dx, dy); });
    for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) {           // 大通りどうしの境目
      if (c < 4 && r % 2) { const u = LV[r][c], v = LV[r][c + 1]; if (v > u) step(cs[c][1], rs[r][0], cs[c][1], rs[r][1], 1, 0); else if (v < u) step(cs[c + 1][0], rs[r][0], cs[c + 1][0], rs[r][1], -1, 0); }
      if (r < 4 && c % 2) { const u = LV[r][c], v = LV[r + 1][c]; if (v > u) step(cs[c][0], rs[r][1], cs[c][1], rs[r][1], 0, 1); else if (v < u) step(cs[c][0], rs[r + 1][0], cs[c][1], rs[r + 1][0], 0, -1); }
    }
    const areas = [];
    const wall = (x, y) => { const i = I(x, y); if (!ramp[i]) { tiles[i] = T.WALL; prop[i] = 0; } };
    const flat = (x0, y0, x1, y1, v) => k.rect(x0, y0, x1, y1, (i) => { tiles[i] = T.FLOOR; lv[i] = v; ramp[i] = 0; prop[i] = 0; });
    const water = (x, y) => { const i = I(x, y); if (tiles[i] === T.FLOOR && !ramp[i]) tiles[i] = T.WATER; };
    const bush = (x, y) => { const i = I(x, y); if (tiles[i] === T.FLOOR && !ramp[i]) tiles[i] = T.BUSH; };
    /** 目印: 足もとの (2r+1) 四方…ではなく [x0..x1]×[y0..y1] を通れなくし、その上に大きな物を 1 つ置く */
    const mark = (kind, x, y, hw, hh, o) => { k.rect(x - hw, y - hh, x + hw, y + hh, (i) => { tiles[i] = T.WALL; prop[i] = 2; ramp[i] = 0; }); marks.push(Object.assign({ kind, x, y, ry: 0, s: 1 }, o)); };
    /** 地面をふさがない目印（骨のアーチなど）。足もとの 2 マスだけふさぐ */
    const arch = (kind, x, y, half, along, o) => { for (const s of [-1, 1]) { const i = along ? I(x, y + s * half) : I(x + s * half, y); if (!ramp[i]) { tiles[i] = T.WALL; prop[i] = 2; } } marks.push(Object.assign({ kind, x, y, ry: along ? Math.PI / 2 : 0, s: half / 3 }, o)); };
    const graves = (x0, y0, x1, y1, p) => { for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) if (rng() < p) k.post(x, y); else if (rng() < 0.3) bush(x, y); };
    /** 1 段高い台（四角）。石段の位置 stairs: [[辺 'n'|'s'|'w'|'e', まん中, 幅の半分]] */
    const dais = (x0, y0, x1, y1, base, stairs) => {
      flat(x0, y0, x1, y1, base + 1);
      for (const [e, m, hw] of stairs) { if (e === 'n') step(m - hw, y0 - 1, m + hw, y0 - 1, 0, 1); else if (e === 's') step(m - hw, y1 + 1, m + hw, y1 + 1, 0, -1); else if (e === 'w') step(x0 - 1, m - hw, x0 - 1, m + hw, 1, 0); else step(x1 + 1, m - hw, x1 + 1, m + hw, -1, 0); }
    };
    const kinds = {
      // 骨の回廊: 墓地のまん中を、巨大な肋骨のアーチの道が通る
      corridor(x0, y0, x1, y1, cx, cy) {
        graves(x0 + 8, y0 + 3, x1 - 3, cy - 5, 0.55); graves(x0 + 3, cy + 5, x1 - 3, y1 - 3, 0.55);
        for (let x = x0 + 5; x <= x1 - 3; x += 5) arch('ribs', x, cy, 3, true);
        k.rect(x0 + 1, cy - 2, x1, cy + 2, (i) => { if (tiles[i] !== T.WALL) road[i] = 1; });
      },
      // 静寂の墓所: 1 段低い墓の庭を、霊廟が囲む
      tombs(x0, y0, x1, y1, cx, cy, b) {
        flat(cx - 7, cy - 6, cx + 7, cy + 6, b - 1);
        step(cx - 2, cy + 6, cx + 2, cy + 6, 0, 1); step(cx - 2, cy - 6, cx + 2, cy - 6, 0, -1); step(cx - 7, cy - 1, cx - 7, cy + 1, -1, 0); step(cx + 7, cy - 1, cx + 7, cy + 1, 1, 0);
        graves(cx - 5, cy - 4, cx - 3, cy + 4, 0.9); graves(cx + 3, cy - 4, cx + 5, cy + 4, 0.9);
        for (const [x, y] of [[x0 + 4, y0 + 4], [x1 - 4, y0 + 4], [x0 + 4, y1 - 4], [x1 - 4, y1 - 4]]) mark('tomb', x, y, 2, 1);
        graves(cx - 4, y0 + 2, cx + 4, y0 + 4, 0.4); graves(cx - 4, y1 - 4, cx + 4, y1 - 2, 0.4);
      },
      // オークの砦: 1 段高い台の上の、厚い壁の砦。門は 2 つ、四隅に塔
      fort(x0, y0, x1, y1, cx, cy, b) {
        dais(cx - 9, cy - 8, cx + 9, cy + 8, b, [['w', cy, 2], ['s', cx, 2]]);
        k.rect(cx - 9, cy - 8, cx + 9, cy + 8, (i, x, y) => { if (x === cx - 9 || x === cx + 9 || y === cy - 8 || y === cy + 8) if (!(x === cx - 9 && Math.abs(y - cy) <= 2) && !(y === cy + 8 && Math.abs(x - cx) <= 2)) wall(x, y); });
        for (const [x, y] of [[cx - 9, cy - 8], [cx + 9, cy - 8], [cx - 9, cy + 8], [cx + 9, cy + 8]]) mark('watch', x, y, 1, 1);
        for (const [x, y] of [[cx - 5, cy - 5], [cx + 4, cy - 5], [cx + 4, cy + 3]]) k.rect(x, y, x + 2, y + 1, (i, X, Y) => wall(X, Y));
        // まわりに丸太の杭の柵、門の前と中庭にかがり火
        for (let n = 0; n < 7; n++) { const x = ri(x0 + 2, x1 - 5), y = rng() < 0.5 ? ri(y0 + 1, y0 + 2) : ri(y1 - 2, y1 - 1); if (Math.abs(x + 1 - cx) > 4) for (let q = 0; q < 3; q++) if (tiles[I(x + q, y)] === T.FLOOR) mark('stakes', x + q, y, 0, 0); }
        for (const [x, y] of [[cx - 4, cy + 11], [cx + 4, cy + 11], [cx - 12, cy - 4], [cx - 12, cy + 4], [cx - 3, cy - 2], [cx + 7, cy]]) mark('bonfire', x, y, 0, 0);
      },
      // 闇の階段: 黒い水をめぐる、2 段の石の段丘
      stairs(x0, y0, x1, y1, cx, cy, b) {
        dais(cx - 11, cy - 11, cx + 11, cy + 11, b, [['e', cy - 5, 2], ['s', cx + 5, 2], ['n', cx, 2]]);
        dais(cx - 6, cy - 6, cx + 6, cy + 6, b + 1, [['w', cy, 2], ['e', cy, 2]]);
        for (const [x, y] of [[cx - 10, cy - 10], [cx + 8, cy - 10], [cx - 10, cy + 8], [cx + 8, cy + 8]]) k.rect(x, y, x + 2, y + 2, (i, X, Y) => water(X, Y));
        for (const [x, y] of [[-5, -5], [5, -5], [-5, 5], [5, 5]]) mark('obelisk', cx + x, cy + y, 0, 0);
        mark('descent', cx, cy - 4, 2, 1);
        graves(x0 + 2, y1 - 3, x1 - 2, y1 - 1, 0.35);
      },
      // 帝都の廃墟: 家並みと裏道。まん中は枯れた噴水の広場
      ruins(x0, y0, x1, y1, cx, cy) {
        for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 3; gx++) {
          if (gx === 1 && gy === 1) continue;
          const bx = x0 + 2 + Math.round(gx * (x1 - x0 - 3) / 3), by = y0 + 2 + Math.round(gy * (y1 - y0 - 3) / 3), w = ri(4, 6), h = ri(4, 6);
          if (rng() < 0.62) { k.house(bx, by, bx + w, by + h - 1); if (rng() < 0.5) k.post(bx + w + 1, by + h); }
          else k.ruin(bx, by, bx + w + 1, by + h + 1);
        }
        mark('fountain', cx, cy - 4, 1, 1);
        for (const [x, y] of [[-5, -4], [5, -4], [-5, 4], [5, 4]]) k.post(cx + x, cy + y);
      },
      // 死者の行進路: 石像の並ぶ広い参道。両わきは 1 段高い観覧の台
      parade(x0, y0, x1, y1, cx, cy, b) {
        for (const s of [-1, 1]) { const u = s < 0 ? x0 + 2 : cx + 6, v = s < 0 ? cx - 6 : x1 - 2; dais(u, y0 + 4, v, y1 - 4, b, [[s < 0 ? 'e' : 'w', cy - 6, 1], [s < 0 ? 'e' : 'w', cy + 6, 1]]); graves(u + 1, y0 + 6, v - 1, y1 - 6, 0.4); }
        k.rect(cx - 2, y0, cx + 2, y1, (i) => { if (tiles[i] === T.FLOOR) road[i] = 1; });
        for (let y = y0 + 3; y <= y1 - 3; y += 6) if (Math.abs(y - cy) > 2) arch('ribs', cx, y, 4, false);
      },
      // 錆びた城門: 街区を横切る厚い城壁と、まん中の大きな門
      gate(x0, y0, x1, y1, cx, cy) {
        k.rect(x0, cy - 5, x1, cy - 3, (i, x, y) => { if (Math.abs(x - cx) > 2 && !(x > x1 - 6 && x < x1 - 2)) wall(x, y); });
        for (const s of [-1, 1]) for (let y = cy - 5; y <= cy - 3; y++) { const i = I(cx + s * 3, y); tiles[i] = T.WALL; prop[i] = 2; }
        marks.push({ kind: 'gatehouse', x: cx, y: cy - 4, ry: 0, s: 1 });
        k.rect(cx - 2, y0, cx + 2, y1, (i) => { if (tiles[i] === T.FLOOR) road[i] = 1; });
        k.ruin(x0 + 2, cy + 2, x0 + 9, cy + 9); k.ruin(x1 - 9, cy + 2, x1 - 2, cy + 9);
        for (let n = 0; n < 14; n++) { const x = ri(x0 + 2, x1 - 2); if (Math.abs(x - cx) > 3) (rng() < 0.6 ? k.post : bush)(x, ri(y0 + 2, cy - 8)); }
      },
      // 鐘のない鐘楼: 1 段高い台に立つ大きな塔。まわりは崩れた回廊
      belfry(x0, y0, x1, y1, cx, cy, b) {
        dais(cx - 7, cy - 7, cx + 7, cy + 7, b, [['n', cx, 2], ['e', cy + 2, 2], ['w', cy + 2, 2]]);
        mark('belfry', cx, cy - 4, 2, 1);
        for (const [x, y] of [[-6, -6], [6, -6], [-6, 6], [6, 6], [0, 6]]) k.post(cx + x, cy + y);
        for (const s of [-1, 1]) for (let y = y0 + 3; y <= y1 - 3; y += 3) k.post(s < 0 ? x0 + 3 : x1 - 3, y);
        for (let n = 0; n < 4; n++) { const x = ri(x0 + 5, x1 - 5), y = y1 - 2; bush(x, y); bush(x + 1, y); }
      },
      // 骨の竜の玉座: 大階段を 2 つ上った、帝都でいちばん高い台。奥に竜の骨
      throne(x0, y0, x1, y1, cx, cy, b) {
        dais(x0 + 4, y0 + 5, x1 - 1, y1 - 1, b, [['n', cx + 1, 7], ['w', cy + 1, 7]]);
        dais(cx - 5, cy - 5, x1 - 3, y1 - 5, b + 1, [['s', cx + 3, 7], ['w', cy + 2, 4]]);
        mark('dragon', cx + 4, cy - 3, 5, 1);   // カメラは手前（+x+y）から見るので、奥に置いて正面をこちらへ向ける
        for (const x of [cx - 4, x1 - 4]) for (const y of [cy + 5, y1 - 6]) k.post(x, y);
        for (const [x, y] of [[x0 + 5, y0 + 6], [x1 - 2, y0 + 6], [x0 + 5, y1 - 2]]) mark('obelisk', x, y, 0, 0);
      },
    };
    const order = ['corridor', 'tombs', 'fort', 'stairs', 'ruins', 'parade', 'gate', 'belfry', 'throne'];
    const gates = [];
    order.forEach((kind, n) => {
      const gx = n % 3, gy = (n / 3) | 0, [x0, x1] = cs[gx * 2], [y0, y1] = rs[gy * 2], cx = (x0 + x1) >> 1, cy = (y0 + y1) >> 1, b = LV[gy * 2][gx * 2];
      areas.push({ gx, gy, x: cx, y: cy, name: n === 8 ? Z.bossRoom : Z.places[n % Z.places.length] });
      kinds[kind](x0 + 1, y0 + 1, x1 - 1, y1 - 1, cx, cy, b);
      // 街区のまわりの壁（ところどころ崩れて低い）と、大通りへの門。辺ごとに広い門 1 つと、狭い裏口 1 つ
      const sides = [[gy > 0, 'n'], [gy < 2, 's'], [gx > 0, 'w'], [gx < 2, 'e']];
      for (const [open, e] of sides) {
        const hz = e === 'n' || e === 's', lo = hz ? x0 : y0, hi = hz ? x1 : y1, fx = e === 'w' ? x0 : x1, fy = e === 'n' ? y0 : y1;
        for (let q = lo; q <= hi; q++) { const x = hz ? q : fx, y = hz ? fy : q; tiles[I(x, y)] = T.WALL; ramp[I(x, y)] = 0; prop[I(x, y)] = open && rng() < 0.16 ? 1 : 0; }
        if (!open) continue;
        const mid = hz ? cx : cy, back = rng() < 0.5 ? lo + ri(3, 6) : hi - ri(3, 6), out = LV[gy * 2 + (e === 'n' ? -1 : e === 's' ? 1 : 0)][gx * 2 + (e === 'w' ? -1 : e === 'e' ? 1 : 0)];
        for (const [m, hw] of [[mid, 2], [back, 1]]) gates.push({ e, hz, m, hw, fx, fy, b, out });
      }
    });
    // 門: 壁のマスを、低いほうの段の石段（同じ段なら床）にする。内と外のとなりは空けておく
    for (const { e, hz, m, hw, fx, fy, b, out } of gates) for (let q = m - hw; q <= m + hw; q++) {
      const x = hz ? q : fx, y = hz ? fy : q, ox = e === 'w' ? -1 : e === 'e' ? 1 : 0, oy = e === 'n' ? -1 : e === 's' ? 1 : 0, i = I(x, y);
      tiles[i] = T.FLOOR; prop[i] = 0; road[i] = hw > 1 ? 1 : 0; lv[i] = Math.min(b, out);
      if (b !== out) ramp[i] = 4 + (b > out ? dirIndex(-ox, -oy) : dirIndex(ox, oy));
      for (const d of [1, 2]) { const j = I(x - ox * d, y - oy * d); if (tiles[j] !== T.FLOOR && prop[j] !== 2) { tiles[j] = T.FLOOR; prop[j] = 0; } }
    }
    // 大通りのがれき・黒い水たまり・柱（道はいつも 2 マス以上あける）
    const nearRamp = (x, y) => { for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (ramp[I(x + dx, y + dy)]) return true; return false; };
    for (const c of [1, 3]) for (let p = 8; p < 104; p += ri(6, 10)) {
      for (const vert of [true, false]) {
        const [a0, a1] = (vert ? cs : rs)[c], side = rng() < 0.5, at = (u, v) => (vert ? [u, v] : [v, u]), kind = rng();
        const [tx, ty] = at((a0 + a1) >> 1, p); if (nearRamp(tx, ty)) continue;
        for (let d = 0; d < 2; d++) for (let l = 0; l < ri(2, 3); l++) { const [x, y] = at(side ? a0 + d : a1 - d, p + l); if (kind < 0.4) { if (d === 0 || rng() < 0.6) wall(x, y); } else if (kind < 0.65) water(x, y); else if (d === 0 && l === 0) k.post(x, y); }
      }
    }
    for (let n = 0; n < 90; n++) { const x = ri(5, 106), y = ri(5, 106); if (!road[I(x, y)]) { bush(x, y); if (rng() < 0.6) bush(x + 1, y); } }
    const map = { w: W, h: H, tiles, lv, ramp, prop, road, marks, houses: k.houses, house: new Uint8Array(N), zone, areas, region: true, shape: 'necro', brick: true };
    const start = { x: cs[0][0] + 4, y: areas[0].y }, exit = { x: areas[8].x, y: areas[8].y };
    for (const p of [start].concat(areas)) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const i = I(p.x + dx, p.y + dy); tiles[i] = T.FLOOR; prop[i] = 0; }
    finishLevels(map, rng, start, { per: 0, keep: true, stairs: true });
    for (let i = 0; i < N; i++) if (tiles[i] !== T.WALL) prop[i] = 0;
    keepHouses(map);
    return finishMap(map, rng, start, exit);
  }
  /** その場所がどのエリアか（いちばん近いエリアの中心） */
  function areaAt(map, x, y) {
    if (!map.areas) return null;
    let best = null, bd = Infinity;
    for (const a of map.areas) { const d = Math.hypot(a.x - x, a.y - y); if (d < bd) { bd = d; best = a; } }
    return best;
  }

  /** 床のうち、スタートからの距離が [lo, hi]（割合）の場所を1つ選ぶ（others から gap 以上離す） */
  function placeAt(map, lo, hi, others, gap) {
    const { w, h, tiles, dist, far, rng } = map;
    const cand = [];
    for (let i = 0; i < w * h; i++) {
      if (tiles[i] === T.WALL || tiles[i] === T.WATER || dist[i] < 0) continue;
      const r = dist[i] / far;
      if (r < lo || r > hi) continue;
      const x = i % w, y = (i / w) | 0;
      if (others.some(o => Math.abs(o.x - x) + Math.abs(o.y - y) < gap)) continue;
      cand.push({ x, y });
    }
    return cand.length ? cand[Math.floor(rng() * cand.length)] : null;
  }

  /** 第50版: 砦を建てる場所（まわり 5 マスを広場にできる・ほかの物から gap 以上離れている） */
  function pickFortSpot(map, others, gap) {
    const { w, h, tiles, dist, far, rng } = map;
    const cand = [];
    const m = FORT_R + 3;
    for (let y = m; y < h - m; y++) for (let x = m; x < w - m; x++) {
      const i = y * w + x;
      if (tiles[i] !== T.FLOOR || dist[i] < 0) continue;
      const r = dist[i] / far;
      if (r < 0.3 || r > 0.78) continue;
      if (others.some(o => Math.abs(o.x - x) + Math.abs(o.y - y) < gap)) continue;
      cand.push({ x, y });
    }
    return cand.length ? cand[Math.floor(rng() * cand.length)] : null;
  }
  /** 第50版: 砦。まわりを切り開き、半径 5 の四角い城壁を建てる。各面の真ん中が門で、その両わきに見張り塔。四隅は大きな塔（崩れない）。中に天守。
   *  mask: 魔物が通れないマス / solid: 英雄も通れないマス（四隅の塔・天守） / top: 英雄が上に立つマス（1 城壁・2 見張り塔。門は地面の高さ） */
  const FORT_R = 5;
  const KEEP_MUL = 1.15, WALL_MUL = 0.5;
  const LORD_MUL = 0.5, GATE_MUL = 0.6;          // 第50版: 城主の体力・南の門の耐久（拠点の耐久に対する倍率）
  const TOWN_GATE_MUL = 1.4;    // 第57版: 町の門の耐久（拠点の耐久に対する倍率）。第62版: 0.75 → 1.4（打って出るあいだ、門が持ちこたえるように）
  // 第62版: 町の防衛は、2 分の準備（英雄の配置・柵と罠）→ 全 6 波（最後の波に隊長）。柵は魔物の足を止め、罠は踏んだ魔物のまわりを吹き飛ばす
  const TOWN_PREP = 120, TOWN_WAVES = 6, TOWN_CAP = 10;
  const TOWN_WORK = { fence: { name: '柵', cost: { wood: 30 }, max: 6 }, trap: { name: '罠', cost: { stone: 25 }, max: 4 } };
  /** 第50版: 城の南の門。門の通り道は、門が破られるまで魔物だけ通れない。inside は城の中（門を閉じたまま城主から歩いて行けるマス） */
  function buildCastleGate(map, c, o, hp) {
    const { w, h } = map;
    const mask = new Uint8Array(w * h), solid = new Uint8Array(w * h), top = new Uint8Array(w * h), inside = new Uint8Array(w * h);
    // 門の通り道のうち、両わきが壁になっている（門楼の中の）マスだけを閉じる。門の前の地面は、ふつうに歩ける
    const xs = c.gate.map(g => g[0]), x0 = Math.min(...xs), x1 = Math.max(...xs);
    const wall = (x, y) => x < 0 || x >= w || !passable(map.tiles[y * w + x]);
    let tiles = c.gate.filter(([x, y]) => wall(x0 - 1, y) && wall(x1 + 1, y)).map(([x, y]) => ({ x, y, gate: true }));
    if (!tiles.length) tiles = c.gate.map(([x, y]) => ({ x, y, gate: true }));
    for (const q of tiles) mask[q.y * w + q.x] = 1;
    const q = [o.y * w + o.x]; inside[q[0]] = 1;
    for (let i = 0; i < q.length; i++) {
      const p = q[i], x = p % w, y = (p / w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, np = ny * w + nx;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || inside[np] || mask[np] || !passable(map.tiles[np])) continue;
        inside[np] = 1; q.push(np);
      }
    }
    const front = tiles.reduce((m, t) => (t.y > m.y ? t : m), tiles[0]);
    const side = { id: 's', name: '南の門', nx: 0, ny: 1, tiles, gate: front, hp, maxHp: hp, broken: false };
    return { castle: true, cx: o.x, cy: o.y, R: 0, sides: [side], corners: [], keep: { x: o.x, y: o.y }, mask, solid, top, inside, breached: false,
      enemyAt: { x: c.enemy[0], y: c.enemy[1] }, gateAt: front };
  }   // 砦の耐久・城壁 1 面の耐久（拠点の耐久に対する倍率）
  function buildFort(map, cx, cy, wallHp) {
    const { w, h, tiles } = map;
    const R = FORT_R, CR = R * Math.SQRT2 + 1.6;      // 切り開く広さ（四隅の塔の外も歩ける）
    for (let y = cy - R - 3; y <= cy + R + 3; y++) for (let x = cx - R - 3; x <= cx + R + 3; x++) {
      if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1) continue;
      if (Math.hypot(x - cx, y - cy) <= CR || Math.max(Math.abs(x - cx), Math.abs(y - cy)) <= R + 2) tiles[y * w + x] = T.FLOOR;
    }
    map.dist = bfs(map, map.start.x, map.start.y);
    const mask = new Uint8Array(w * h), top = new Uint8Array(w * h), solid = new Uint8Array(w * h);
    const DIRS = [{ id: 'n', name: '北', nx: 0, ny: -1 }, { id: 'e', name: '東', nx: 1, ny: 0 }, { id: 's', name: '南', nx: 0, ny: 1 }, { id: 'w', name: '西', nx: -1, ny: 0 }];
    const sides = DIRS.map(dd => {
      const tl = [];
      for (let k = -(R - 1); k <= R - 1; k++) {
        const x = cx + (dd.nx ? dd.nx * R : k), y = cy + (dd.ny ? dd.ny * R : k);
        tl.push({ x, y, gate: k === 0, tower: Math.abs(k) === 1 });
        mask[y * w + x] = 1; top[y * w + x] = k === 0 ? 0 : Math.abs(k) === 1 ? 2 : 1;
      }
      return { id: dd.id, name: dd.name, nx: dd.nx, ny: dd.ny, tiles: tl, gate: tl.find(t => t.gate), hp: wallHp, maxHp: wallHp, broken: false };
    });
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => ({ x: cx + sx * R, y: cy + sy * R }));
    for (const c of corners) { mask[c.y * w + c.x] = 1; solid[c.y * w + c.x] = 1; }
    const keep = { x: cx, y: cy - 2 };                      // 天守（かがり火の奥）
    mask[keep.y * w + keep.x] = 1; solid[keep.y * w + keep.x] = 1;
    return { cx, cy, R, sides, corners, keep, mask, solid, top, breached: false };
  }

  // ---------- 経路 ----------
  /** block: 第50版 城壁のマス（魔物だけ通れない。英雄は壁の上を歩ける） */
  function findPath(map, sx, sy, tx, ty, block) {
    const { w, h, tiles } = map;
    sx = Math.round(sx); sy = Math.round(sy); tx = Math.round(tx); ty = Math.round(ty);
    if (sx === tx && sy === ty) return [];
    if (tx < 0 || ty < 0 || tx >= w || ty >= h) return null;
    if (w * h > 2500) return findPathBig(map, sx, sy, tx, ty, block);
    const ok = block ? (p) => passable(tiles[p]) && !block[p] : (p) => passable(tiles[p]);
    const start = sy * w + sx, goal = ty * w + tx;
    const came = new Int32Array(w * h).fill(-1);
    const g = new Float32Array(w * h).fill(Infinity);
    const f = new Float32Array(w * h).fill(Infinity);
    const inOpen = new Uint8Array(w * h);
    const open = [start];
    inOpen[start] = 1;
    g[start] = 0;
    const H = (p) => { const x = p % w, y = (p / w) | 0, dx = Math.abs(x - tx), dy = Math.abs(y - ty); return Math.max(dx, dy) + 0.41 * Math.min(dx, dy); };
    f[start] = H(start);
    let guard = 0;
    while (open.length && guard++ < 4000) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (f[open[i]] < f[open[bi]]) bi = i;
      const p = open[bi];
      open[bi] = open[open.length - 1]; open.pop(); inOpen[p] = 0;
      if (p === goal) break;
      const x = p % w, y = (p / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const np = ny * w + nx;
        if (!ok(np) && np !== goal) continue;
        if (dx && dy && (!ok(y * w + nx) || !ok(ny * w + x))) continue;   // 角を斜めに抜けない
        if (map.lv && (dx && dy ? !diagOK(map, p, y * w + nx, ny * w + x, np) : !stepOK(map, p, np))) continue;   // 第80版: 段差
        const cost = g[p] + (dx && dy ? 1.41 : 1);
        if (cost < g[np]) { g[np] = cost; came[np] = p; f[np] = cost + H(np); if (!inOpen[np]) { open.push(np); inOpen[np] = 1; } }
      }
    }
    if (came[goal] < 0) return null;
    const path = [];
    for (let p = goal; p !== start; p = came[p]) path.push({ x: p % w, y: (p / w) | 0 });
    return path.reverse();
  }

  /** 第34版: 大地図用（二分ヒープで速く。遠くまで探せる） */
  function findPathBig(map, sx, sy, tx, ty, block) {
    const { w, h, tiles } = map;
    const ok = block ? (p) => passable(tiles[p]) && !block[p] : (p) => passable(tiles[p]);
    const N = w * h, start = sy * w + sx, goal = ty * w + tx;
    const came = new Int32Array(N).fill(-1), g = new Float32Array(N).fill(Infinity), closed = new Uint8Array(N);
    const heap = [], hf = [];
    const push = (p, f) => { heap.push(p); hf.push(f); let i = heap.length - 1; while (i > 0) { const q = (i - 1) >> 1; if (hf[q] <= hf[i]) break; [heap[q], heap[i]] = [heap[i], heap[q]]; [hf[q], hf[i]] = [hf[i], hf[q]]; i = q; } };
    const pop = () => { const top = heap[0], lp = heap.pop(), lf = hf.pop(); if (heap.length) { heap[0] = lp; hf[0] = lf; let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < heap.length && hf[l] < hf[m]) m = l; if (r < heap.length && hf[r] < hf[m]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; [hf[m], hf[i]] = [hf[i], hf[m]]; i = m; } } return top; };
    const H = (p) => { const x = p % w, y = (p / w) | 0, dx = Math.abs(x - tx), dy = Math.abs(y - ty); return Math.max(dx, dy) + 0.41 * Math.min(dx, dy); };
    g[start] = 0; push(start, H(start));
    let guard = 0;
    while (heap.length && guard++ < N) {
      const p = pop();
      if (closed[p]) continue;
      closed[p] = 1;
      if (p === goal) break;
      const x = p % w, y = (p / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const np = ny * w + nx;
        if (closed[np] || (!ok(np) && np !== goal)) continue;
        if (dx && dy && (!ok(y * w + nx) || !ok(ny * w + x))) continue;
        if (map.lv && (dx && dy ? !diagOK(map, p, y * w + nx, ny * w + x, np) : !stepOK(map, p, np))) continue;   // 第80版: 段差
        const cost = g[p] + (dx && dy ? 1.41 : 1);
        if (cost < g[np]) { g[np] = cost; came[np] = p; push(np, cost + H(np)); }
      }
    }
    if (came[goal] < 0) return null;
    const path = [];
    for (let p = goal; p !== start; p = came[p]) path.push({ x: p % w, y: (p / w) | 0 });
    return path.reverse();
  }

  function lineOfSight(map, ax, ay, bx, by) {
    if (map.tiers && tierOf(map, ax, ay) !== tierOf(map, bx, by)) return false;      // 第116版: 崖の上と下は見えない
    let x0 = Math.round(ax), y0 = Math.round(ay);
    const x1 = Math.round(bx), y1 = Math.round(by);
    const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx - dy, guard = 0;
    while ((x0 !== x1 || y0 !== y1) && guard++ < 200) {
      if (map.tiles[y0 * map.w + x0] === T.WALL) return false;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x0 += sx; }
      if (e2 < dx) { err += dx; y0 += sy; }
    }
    return true;
  }

  // ---------- 第116版: 崖（2 人で協力して越える高い段差）と、その上の宝箱 ----------
  //   いま壁になっているかたまり（3×3 か 2×3）を崖にする。マスは壁のままなので、道・敵・見通しは変わらない。越えなくても攻略できる寄り道
  const LEDGE = { H: 3, rate: 0.7, chestAt: 7.5, end: 9.9, up: 2.1, chestD: -2.45, pull: 3.3, solo: 12, base: 1.25, run: 2.75 };
  function findLedge(map, rng, avoid) {
    const { w, h, tiles } = map, list = [];
    const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? T.WALL : tiles[y * w + x]);
    const rock = (x, y) => x > 0 && y > 0 && x < w - 1 && y < h - 1 && at(x, y) === T.WALL && !(map.prop && map.prop[y * w + x]) && !(map.house && map.house[y * w + x]);
    for (const [nx, ny] of [[0, 1], [1, 0]]) for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      if (!passable(at(x, y)) || map.dist[y * w + x] < 0) continue;
      const lv = map.lv ? map.lv[y * w + x] : 0, tx = ny, ty = nx, tl = [];
      let ok = true;
      for (let s = -1; s <= 1 && ok; s++) {
        for (let d = 0; d < (s ? 1 : 3) && ok; d++) { const a = x + tx * s + nx * d, b = y + ty * s + ny * d, q = at(a, b); ok = (q === T.FLOOR || q === T.BUSH) && (map.lv ? map.lv[b * w + a] : 0) === lv && !(map.ramp && map.ramp[b * w + a]) && !(map.ice && map.ice[b * w + a]); }
        for (let d = 1; d <= (s ? 2 : 3) && ok; d++) { const a = x + tx * s - nx * d, b = y + ty * s - ny * d; ok = rock(a, b); tl.push(b * w + a); }
      }
      if (!ok || Math.hypot(x - map.start.x, y - map.start.y) < 5 || avoid.some(p => Math.hypot(p.x - x - nx, p.y - y - ny) < (p.far || 2.4))) continue;
      let hide = 0; for (const i of tl) for (let k = 1; k <= 3; k++) { const a = i % w - k, b = ((i / w) | 0) - k; if (!tl.includes(b * w + a) && passable(at(a, b))) hide++; }      // 崖のかげに隠れる床が少ない所を選ぶ
      list.push({ x, y, nx, ny, tiles: tl, lv, s: hide + rng() * 4 });
    }
    list.sort((a, b) => a.s - b.s);
    return list[0] || null;
  }

  /**
   * 第116版: 協力して崖を登らないと進めない階の地図。3 つの段があり、坂はない。1 段 = 高さ 3（lv 6 つぶん）。
   *   下の段（手前・スタート）→ 崖1（手前向き）→ 中の段（右奥）→ 崖2（右向き）→ 上の段（左奥・目的地）
   */
  const TIER = 6;
  const tierOf = (map, x, y) => (map.cliffs ? (map.lv[Math.round(y) * map.w + Math.round(x)] / TIER) | 0 : map.room ? map.room[Math.round(y) * map.w + Math.round(x)] : 0);      // 第118版: 石板の階では「部屋の番号」
  function makeCliffMap(fi, seed) { for (let k = 0; ; k++) { const m = cliffMapTry(fi, seed + k * 100003); if (m || k > 40) return m; } }      // 壁でつながらない地図は、作り直す
  function cliffMapTry(fi, seed) {
    const rng = mulberry(seed * 7919 + fi * 104729 + 61), w = 38, h = 38, N = w * h, I = (x, y) => y * w + x;
    const tiles = new Uint8Array(N).fill(T.FLOOR), lv = new Uint8Array(N), ramp = new Uint8Array(N), zone = Math.floor(fi / D.FLOORS_PER_ZONE);
    const map = { w, h, tiles, lv, ramp, zone, shape: ['elde', 'necro', 'frost', 'garm', 'nox', 'mine', 'sunken', 'isles', 'stars', 'maze'][zone], cliffStage: true, tiers: true };
    const c1 = { x: 25 + Math.floor(rng() * 6), y: 24, nx: 0, ny: 1 }, c2 = { x: 19, y: 8 + Math.floor(rng() * 6), nx: 1, ny: 0 };
    const p1 = rng() * 6.3, p2 = rng() * 6.3, wob = (a, at, ph) => (Math.abs(a - at) <= 4 ? 0 : Math.round(1.3 * Math.sin(a * 0.55 + ph)));      // 崖のふちのゆらぎ（登る所のまわりは、まっすぐ）
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      lv[I(x, y)] = y >= c1.y + wob(x, c1.x, p1) ? 0 : x >= c2.x + wob(y, c2.y, p2) ? TIER : TIER * 2;
      const e = Math.min(x, y, w - 1 - x, h - 1 - y); if (e < 2 || (e < 4 && rng() < (e === 2 ? 0.45 : 0.15))) tiles[I(x, y)] = T.WALL;
    }
    map.start = { x: 6, y: 32 };
    const keep = [map.start], cl = map.cliffs = [c1, c2];
    for (const c of cl) { c.lv = lv[I(c.x, c.y)]; c.tiles = []; keep.push({ x: c.x + c.nx, y: c.y + c.ny }, { x: c.x - c.nx * 3, y: c.y - c.ny * 3 }); for (let d = 1; d <= 3; d++) for (let s = -1; s <= 1; s++) c.tiles.push(I(c.x + c.ny * s - c.nx * d, c.y + c.nx * s - c.ny * d)); }
    const free = (x, y, r) => keep.every(k => Math.hypot(k.x - x, k.y - y) > r + 3.6);
    const blob = (type, n, size) => { for (let k = 0; k < n; k++) for (let t = 0; t < 30; t++) { const cx = 4 + Math.floor(rng() * (w - 8)), cy = 4 + Math.floor(rng() * (h - 8)), r = size * (0.6 + rng() * 0.6); if (!free(cx, cy, r)) continue;
      for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx - 3; x <= cx + 3; x++) if (x > 0 && y > 0 && x < w - 1 && y < h - 1 && tiles[I(x, y)] === T.FLOOR && lv[I(x, y)] === lv[I(cx, cy)] && Math.hypot(x - cx, y - cy) <= r) tiles[I(x, y)] = type; break; } };
    for (const k of keep) for (let y = -3; y <= 3; y++) for (let x = -3; x <= 3; x++) if (Math.hypot(x, y) <= 3.3 && k.x + x > 1 && k.y + y > 1 && k.x + x < w - 2 && k.y + y < h - 2) tiles[I(k.x + x, k.y + y)] = T.FLOOR;
    blob(T.WALL, 11, 1.9); blob(T.BUSH, 7, 1.7);
    // 歩いた距離: 崖は「となりへ 1 歩」と数えてつなぐ。どの段からも行けない所は壁で埋める
    const dist = bfs(map, map.start.x, map.start.y);
    for (const c of cl) { const x = c.x - c.nx, y = c.y - c.ny, d = bfs(map, x, y), b = dist[I(c.x, c.y)] + 1; if (b < 1) return null; for (let i = 0; i < N; i++) if (d[i] >= 0 && dist[i] < 0) dist[i] = b + d[i]; }
    let far = 0, fp = 0; for (let i = 0; i < N; i++) { if (dist[i] < 0 && passable(tiles[i])) tiles[i] = T.WALL; if (dist[i] > far && lv[i] === TIER * 2) { far = dist[i]; fp = i; } }
    const room = [0, 0, 0]; for (let i = 0; i < N; i++) if (passable(tiles[i])) room[(lv[i] / TIER) | 0]++;
    if (Math.min(...room) < 130) return null;
    map.exit = { x: fp % w, y: (fp / w) | 0 }; map.dist = dist; map.far = Math.max(...dist); map.rng = rng;
    return map;
  }
  // ---------- 第118版: 石板と扉の階（3 つの部屋。同じ紋章の石板にだれかが乗っているあいだだけ、扉が開く） ----------
  //   入口の部屋（手前）→ 扉①（月）→ 中の部屋 → 扉②（太陽）→ 奥の部屋（目的地）。石板は扉の手前と裏に 1 枚ずつ。ひとりになったら、手前の石像を石板へ押す
  const GATE = { open: 0.8, close: 0.5, plate: 3, off: 4, statue: 3, push: 0.9 };
  function makeGateMap(fi, seed) { for (let k = 0; ; k++) { const m = gateMapTry(fi, seed + k * 100003); if (m || k > 60) return m; } }
  function gateMapTry(fi, seed) {
    const rng = mulberry(seed * 7927 + fi * 104743 + 118), w = 34, h = 42, N = w * h, I = (x, y) => y * w + x, zone = Math.floor(fi / D.FLOORS_PER_ZONE);
    const tiles = new Uint8Array(N).fill(T.FLOOR), room = new Uint8Array(N), map = { w, h, tiles, lv: new Uint8Array(N), ramp: new Uint8Array(N), room, zone, shape: ['elde', 'necro', 'frost', 'garm', 'nox', 'mine', 'sunken', 'isles', 'stars', 'maze'][zone], gateStage: true, tiers: true };
    const side = rng() < 0.5 ? 1 : -1, ys = [27, 14], keep = [], p1 = rng() * 6.3;
    const gates = map.gates = ys.map((y, r) => { const s = r ? -side : side, x = (s > 0 ? 21 : 9) + Math.floor(rng() * 4), px = x + (s > 0 ? -GATE.off : GATE.off + 1);      // 石板は、広いほうの側
      return { k: r ? 'sun' : 'moon', x: x + 0.5, y, room: r, tiles: [I(x, y), I(x + 1, y)], plates: [{ x: px, y: y + GATE.plate, room: r }, { x: px, y: y - GATE.plate, room: r + 1 }], statue: { x: px, y: y + GATE.plate + GATE.statue }, open: false, o: 0, on: false, seen: false, fixed: false }; });
    const wob = (x, g) => (Math.abs(x - g.x) <= 7 ? 0 : Math.round(1.1 * Math.sin(x * 0.6 + p1 + g.room * 2)));      // 部屋を分ける壁のゆらぎ
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = ys[0] + wob(x, gates[0]), b = ys[1] + wob(x, gates[1]); room[I(x, y)] = y >= a ? 0 : y >= b ? 1 : 2;
      const e = Math.min(x, y, w - 1 - x, h - 1 - y); if (y === a || y === b || (y === a - 1 && Math.abs(x - gates[0].x) > 7) || (y === b - 1 && Math.abs(x - gates[1].x) > 7) || e < 2 || (e < 4 && rng() < (e === 2 ? 0.4 : 0.12))) tiles[I(x, y)] = T.WALL;
    }
    for (const g of gates) for (const i of g.tiles) { tiles[i] = T.FLOOR; room[i] = g.room; }
    map.start = { x: side > 0 ? 6 : 27, y: 37 }; keep.push(map.start);
    for (const g of gates) { keep.push(...g.plates, g.statue, { x: g.statue.x, y: g.statue.y + 1 }, { x: g.x, y: g.y + 2 }, { x: g.x, y: g.y - 2 }, { x: (g.x + g.plates[0].x) / 2, y: g.y + 2 }, { x: (g.x + g.plates[0].x) / 2, y: g.y - 2 }); }
    for (const k of keep) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const a = Math.round(k.x + x), b = Math.round(k.y + y); if (a > 1 && b > 1 && a < w - 2 && b < h - 2 && Math.hypot(x, y) <= 2.4 && !gates.some(g => Math.abs(b - g.y) < 1 && Math.abs(a - g.x) <= 7.5)) tiles[I(a, b)] = T.FLOOR; }
    const free = (x, y, r) => keep.every(k => Math.hypot(k.x - x, k.y - y) > r + 2.6);
    const blob = (type, n, size) => { for (let k = 0; k < n; k++) for (let t = 0; t < 30; t++) { const cx = 4 + Math.floor(rng() * (w - 8)), cy = 4 + Math.floor(rng() * (h - 8)), r = size * (0.6 + rng() * 0.6); if (!free(cx, cy, r)) continue;
      for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx - 3; x <= cx + 3; x++) if (x > 0 && y > 0 && x < w - 1 && y < h - 1 && tiles[I(x, y)] === T.FLOOR && room[I(x, y)] === room[I(cx, cy)] && Math.hypot(x - cx, y - cy) <= r) tiles[I(x, y)] = type; break; } };
    blob(T.WALL, 9, 1.8); blob(T.BUSH, 6, 1.6);
    // 歩いた距離は、扉を開けた形で数える。行けない所は壁で埋める。扉のほかでつながっていたら作り直す
    const dist = bfs(map, map.start.x, map.start.y); let far = 0, fp = 0; const n = [0, 0, 0];
    for (let i = 0; i < N; i++) { if (!passable(tiles[i])) continue; if (dist[i] < 0) { tiles[i] = T.WALL; continue; } n[room[i]]++; if (room[i] === 2 && dist[i] > far) { far = dist[i]; fp = i; } }
    if (Math.min(...n) < 120 || !far) return null;
    for (let i = 0; i < N - w; i++) if (passable(tiles[i]) && passable(tiles[i + w]) && room[i] !== room[i + w] && !gates.some(g => g.tiles.includes(i + w))) return null;
    for (let i = 0; i < N - 1; i++) if (passable(tiles[i]) && passable(tiles[i + 1]) && room[i] !== room[i + 1]) return null;
    map.exit = { x: fp % w, y: (fp / w) | 0 }; map.dist = dist; map.far = far; map.rng = rng; map.props = [];
    for (const g of gates) { for (const i of g.tiles) { tiles[i] = T.WALL; map.props.push(i); } const i = I(g.statue.x, g.statue.y); tiles[i] = T.WALL; map.props.push(i); }      // props = 物が立っているマス（見た目の床は敷く）
    return map;
  }
  // ---------- 第118版: 近道の扉。うすい壁の両側が大きく遠回りになる所に置き、奥の側からだけ開く ----------
  function findShortcut(map, rng, avoid) {
    const { w, h, tiles } = map, list = [], at = (x, y) => (x < 1 || y < 1 || x >= w - 1 || y >= h - 1 ? -1 : tiles[y * w + x]);
    const wall = (x, y) => at(x, y) === T.WALL && !(map.prop && map.prop[y * w + x]) && !(map.house && map.house[y * w + x]) && !(map.ledge && map.ledge.tiles.includes(y * w + x));
    const lvl = (x, y) => (map.lv ? map.lv[y * w + x] : 0), flr = (x, y, l) => { const i = y * w + x; return at(x, y) === T.FLOOR && map.dist[i] >= 0 && lvl(x, y) === l && !(map.ramp && map.ramp[i]) && !(map.ice && map.ice[i]) && !(map.ford && map.ford[i]); };
    const soft = (x, y, l) => { const i = y * w + x; return at(x, y) >= 0 && passable(at(x, y)) && map.dist[i] >= 0 && Math.abs(lvl(x, y) - l) < 2; };
    for (const [nx, ny] of [[0, 1], [1, 0]]) for (let y = 2; y < h - 3; y++) for (let x = 2; x < w - 3; x++) for (let t = 1; t <= 2; t++) {      // (x, y) = 壁のすぐ外の 2 マスのうち左（上）のほう。n の向きに壁が t マス続き、また床になる
      const tx = ny, ty = nx, l = lvl(x, y); let ok = true; const tl = [];
      for (let s = 0; s < 2 && ok; s++) for (let d = 0; d < 2 && ok; d++) ok = (d ? soft : flr)(x + tx * s - nx * d, y + ty * s - ny * d, l) && (d ? soft : flr)(x + tx * s + nx * (t + 1 + d), y + ty * s + ny * (t + 1 + d), l);
      for (let s = -1; s < 3 && ok; s++) for (let d = 1; d <= t && ok; d++) { const a = x + tx * s + nx * d, b = y + ty * s + ny * d; ok = wall(a, b); if (s === 0 || s === 1) tl.push(b * w + a); }
      if (!ok) continue;
      const A = { x: x + tx / 2, y: y + ty / 2 }, B = { x: A.x + nx * (t + 1), y: A.y + ny * (t + 1) }, da = map.dist[y * w + x], db = map.dist[(y + ny * (t + 1)) * w + x + nx * (t + 1)], fw = db > da ? 1 : -1, near = fw > 0 ? A : B, far = fw > 0 ? B : A;
      const cx = (A.x + B.x) / 2, cy = (A.y + B.y) / 2; if (Math.abs(da - db) < 8 || avoid.some(p => Math.hypot(p.x - cx, p.y - cy) < (p.far || 3))) continue;
      const p = findPath(map, near.x, near.y, Math.floor(far.x), Math.floor(far.y)), n = p ? p.length : 0; if (n < 14) continue;
      list.push({ x: cx, y: cy, nx: -nx * fw, ny: -ny * fw, t, tiles: tl, lv: l, near, far, gain: n, s: n + rng() * 8 });      // n = 手前（入口に近い側）の向き
    }
    list.sort((a, b) => b.s - a.s); return list[0] || null;
  }

  /** その段の中で、ほかと離れた場所 */
  function tierSpot(map, t, others, gap) {
    for (let g = gap; g >= 1; g -= 2) { const L = []; for (let i = 0; i < map.tiles.length; i++) { const x = i % map.w, y = (i / map.w) | 0; if (map.dist[i] >= 0 && passable(map.tiles[i]) && tierOf(map, x, y) === t && [[2, 0], [-2, 0], [0, 2], [0, -2]].every(([a, b]) => tierOf(map, Math.min(map.w - 1, x + a), Math.min(map.h - 1, y + b)) === t) && !others.some(o => Math.abs(o.x - x) + Math.abs(o.y - y) < g)) L.push({ x, y }); } if (L.length) return L[Math.floor(map.rng() * L.length)]; }
    return null;
  }

  // ---------- 遠征（塔の1つの階） ----------
  const TIME_LIMIT = 900;          // 秒（第40版から塔の階では使わない。ほかから参照されるので残す）
  const SAFETY_LIMIT = 3600;       // 第40版: 時間制限はなし。英雄が進めなくなったときだけ、1時間（ゲームの中）で引き返す
  const PACE = 1.8;                // 歩く速さ（タイル/秒・速さ100のとき）
  const CD = 1.3;                  // 攻撃の間隔の倍率（第6版でゆっくりにした）
  const AGGRO = 5.5, LEASH = 11, SIGHT = 6.5;
  const RANGE = { warrior: 1.4, swordsman: 1.4, thief: 1.4, archer: 5, mage: 4.5, priest: 4 };

  /**
   * opts: { party:[{def, owned, row, tactic}], floorIndex, tactics, enemyMult, cmdCost, potions, rels, seed, rng,
   *         scout（見張り塔の Lv）, hungry（食料が足りない）, floor / mission / caches / label（曜日のダンジョン） }
   *   rels: (heroIdA, heroIdB) => 仲（-100〜100）
   */
  function Expedition(opts) {
    this.rng = opts.rng || Math.random;
    this.tactics = opts.tactics;
    this.floorIndex = opts.floorIndex;
    this.floor = opts.floor || D.FLOORS[opts.floorIndex];
    this.label = opts.label || `${opts.floorIndex + 1}階`;
    this.daily = !!opts.floor;
    this.enemyMult = opts.enemyMult || 1;
    // 第16版: 81階から上はどの世界でも同じ強さ（世界の難易度は効かない）
    this.abyss = !opts.floor && !opts.trial && opts.floorIndex >= D.ABYSS.from;
    if (this.abyss) this.enemyMult = 1;
    this.cmdCost = opts.cmdCost || 6;
    this.cmdCharge = this.cmdCost;
    this.rels = opts.rels || (() => 0);
    this.potions = Object.assign({ lesser: 0, mid: 0, high: 0 }, opts.potions || {});   // 第54版: 初級・中級・上級ポーション
    this.potionsUsed = { lesser: 0, mid: 0, high: 0 };
    // 第74版: ポーションの等級（強い順）。なければもとの等級
    this.potionG = {};
    for (const k of Object.keys(this.potions)) { const a = (opts.potionG && Array.isArray(opts.potionG[k])) ? opts.potionG[k].slice(0, this.potions[k]) : []; while (a.length < this.potions[k]) a.push(D.POTION_BASE_G[k]); this.potionG[k] = a.sort((x, y) => y - x); }
    this.time = 0;
    this.state = 'running';
    this.result = null;
    this.events = [];
    this.proposal = null; this.proposed = {}; this.trustDelta = {}; this.betrayals = [];
    this.drops = {};                      // 第54版: 倒した魔物が落とした素材（素材の名前 → 数）
    this.leaderId = opts.leader || null;  // 第9版: リーダー（英雄の id）
    this.plan = 'together';               // リーダーの指示: together まとまって / split 二手に / scout 偵察 / hold 守りを固める
    this.leaderDown = false;
    this.learned = [];                    // 第10版: この戦いで閃いた技 [{ heroId, tech, cond }]
    this.fusions = [];                    // 第94版: この戦いで生まれた上位スキル [{ heroId, tech, from, r, lv }]
    this.fuseTries = {};                  // 外れた回数（次の戦いへ持ちこし、起こりやすさが上がっていく）
    this.fields = [];                     // 第94版: あとから効く技（黒雷葬・氷華城）
    this.awakenings = [];                 // 第39版: この戦いで覚醒したスキル [{ heroId, kind: 'art'|'tech', art|id }]
    this.trial = !!opts.trial;            // 昇級の試練（倒れても死なない）
    this.awakenTrial = !!opts.awaken;     // 第114版: 覚醒の試練（前は結果に伝わらず、勝っても覚醒しなかった）
    this.lastHeroDeath = -99;
    this.summary = { deaths: 0, healed: 0, dodged: 0, guarded: 0, parried: 0, skills: 0, foeSteps: 0, blinks: 0, dives: 0, warded: 0, steps: 0, backs: 0, flanks: 0, follows: 0, switches: 0, disobeyed: 0, commands: 0, obeyed: 0, slacked: 0, feared: 0, bled: 0, fled: 0, undying: 0, bossReached: false };
    this.uid = 0;
    // 第34版: 区域の大地図（opts.region = { key, zone, seed, explored, cleared, taken }）
    this.region = opts.region || null;
    this.timeLimit = opts.timeLimit || 0;          // 第40版: 塔の階・曜日のダンジョンは時間制限なし（大地図だけ、時間になったら帰還）
    // 第50版: 物語で城が決まっている防衛の階は、城の中へ転送される（城の地図を使う）
    const story0 = (!opts.floor && !opts.trial && !this.region && !opts.mission && D.floorStory) ? D.floorStory(opts.floorIndex) : null;
    // 第57版: 物語の防衛の階（7・27・47階）は、城壁に囲まれた町（makeTownDef）。第62版: 準備のあと門から打って出て、全 6 波を退ければ達成
    let castle = opts.castle ? CASTLES[opts.castle] : null;
    if (!castle && story0 && story0.kind === 'defend') { castle = makeTownDef(opts.floorIndex, opts.seed || 1); CASTLES[castle.key] = castle; }
    this.castle = castle || null;
    const map = this.map = this.region ? makeRegionMap(this.region.seed, this.region.zone) : castle ? makeCastleMap(castle, opts.floorIndex, opts.seed || 1) : !opts.floor && !opts.trial && !opts.mission && opts.cliff !== false && D.CLIFF_FLOORS.includes(opts.floorIndex) ? makeCliffMap(opts.floorIndex, opts.seed || 1) : !opts.floor && !opts.trial && !opts.mission && opts.gate !== false && D.GATE_FLOORS.includes(opts.floorIndex) ? makeGateMap(opts.floorIndex, opts.seed || 1) : makeMap(opts.floorIndex, opts.seed || 1);
    this.explored = new Uint8Array(map.w * map.h);
    if (castle) this.explored.fill(1);                // 城の中は、はじめから全部見えている
    if (this.region && this.region.explored && this.region.explored.length === this.explored.length) this.explored.set(this.region.explored);
    this.areaName = null;
    // 任務
    const boss = this.floor.waves.some(wv => wv.some(k => D.ENEMIES[k].boss));
    // 第49版: 塔の階の任務は物語で決まっている（昇級の試練・曜日のダンジョン・大地図は今までどおり）
    this.story = (!opts.floor && !opts.trial && !this.region && !opts.mission && D.floorStory) ? D.floorStory(opts.floorIndex) : null;
    const kinds = ['hunt', 'relic', 'escort', 'explore', 'survive'];
    let kind = castle ? 'defend' : opts.mission || (this.story ? this.story.kind : null) || (boss ? 'boss' : kinds[Math.floor(map.rng() * kinds.length)]);
    if (this.story && (kind === 'boss') !== boss) kind = boss ? 'boss' : 'hunt';
    this.mission = { kind, revealed: false, clues: 0, done: false, progress: 0, goal: (kind === 'relic' || kind === 'rescue' || kind === 'purify') ? 3 : 1, exitOpen: false, exitFound: kind !== 'explore', surviveLeft: 90, surviveStarted: false,
      names: Object.assign({}, this.story ? this.story.names : {}) };
    // 英雄
    this.heroes = opts.party.map((p, i) => {
      const st = heroStats(p.def, p.owned);
      const c = D.CLASSES[p.def.cls];
      const tr = p.owned.traits || [];
      const pos = this.freeNear(map.start.x + (i % 2), map.start.y + Math.floor(i / 2));
      return this.unit({
        id: 'h' + i, side: 'hero', heroId: p.def.id, lv: p.owned.lv || 1, name: p.def.name, cls: p.def.cls, row: p.row || c.row, pers: p.def.pers,
        skills: techsFor(p.def, p.owned, st), skillIdx: 0, techPool: techPool(p.def, p.owned, st.art), signature: p.def.signature || null, fuseTry: p.owned.fuseTry || 0, art: st.art,
        evade: st.evade, react: st.react, cdMul: st.cdMul,
        // 第16版: 滅びの生命体への通りやすさ（覚醒と S ランクの武器で上がる）
        abyssPow: (st.awakened ? D.ABYSS.awakenPierce : 1) * (p.owned.weapon && p.owned.weapon.tier >= 6 ? D.ABYSS.sPierce : 1),
        armed: st.armed, weapon: p.owned.weapon ? p.owned.weapon.type : null, healer: !!c.healer, crit: c.crit + traitVal(tr, 'keen') + st.critAdd, range: RANGE[p.def.cls] + (st.reach || 0),
        maxHp: st.hp, hp: st.hp, atk: st.atk, def: st.def, spd: st.spd, star: p.owned.star || p.def.rarity,
        trust: p.owned.trust == null ? 50 : p.owned.trust, traits: tr, healMul: (1 + traitVal(tr, 'mend')) * (st.healMul || 1), sense: traitVal(tr, 'sense'), drain: traitVal(tr, 'drain'),
        undying: traitVal(tr, 'undying'), undyingUsed: false, counter: traitVal(tr, 'counter'),
        tacOverride: p.tactic || null, x: pos.x, y: pos.y, stats: { dmg: 0, heal: 0, taken: 0, kills: 0, slack: 0, acts: 0, hits: 0 },
        hungry: !!opts.hungry, artLv: st.artLv, artTop: st.artTop, techUse: {}, awoke: {},
      });
    });
    for (const u of this.heroes) u.skill = u.skills[0] || null;
    if (opts.hungry) for (const u of this.heroes) { u.atk = Math.round(u.atk * D.STATUS.hunger.mult); u.def = Math.round(u.def * D.STATUS.hunger.mult); }
    // 敵の巣・NPC・遺物
    this.enemies = [];
    const placed = [map.start], goalSpot = (r, lo, gap) => (map.tiers ? tierSpot(map, r ? 2 : 1, placed, gap) : placeAt(map, lo, 1, placed, gap) || placeAt(map, 0.2, 1, placed, 3));      // 第116版: 崖の階では、目的地は上の段
    if (map.gates) for (const g of map.gates) placed.push(...g.plates, g.statue, { x: Math.round(g.x), y: g.y + 1 }, { x: Math.round(g.x), y: g.y - 1 });
    if (map.cliffs) for (const c of map.cliffs) placed.push({ x: c.x + c.nx, y: c.y + c.ny }, { x: c.x - c.nx * 3, y: c.y - c.ny * 3 });
    const waves = this.floor.waves.slice();
    const normalWaves = waves.filter(wv => !wv.some(k => D.ENEMIES[k].boss));
    const campCount = this.region || castle ? 0 : opts.trial ? 2 : kind === 'hunt' ? 4 : 3;      // 試練はひとりなので巣は2つ
    this.camps = [];
    if (this.region) this.placeRegionCamps(placed);
    for (let c = 0; c < campCount; c++) {
      const isBossCamp = boss && c === campCount - 1;
      const wave = isBossCamp ? waves.find(wv => wv.some(k => D.ENEMIES[k].boss)) : normalWaves[c % Math.max(1, normalWaves.length)] || waves[0];
      const spot = isBossCamp ? map.bossAt || map.exit : map.tiers ? tierSpot(map, c % 3, placed, 9) : placeAt(map, 0.25 + c * 0.18, 0.55 + c * 0.15, placed, 7) || placeAt(map, 0.2, 1, placed, 4);
      if (!spot) continue;
      placed.push(spot);
      const camp = { id: c, x: spot.x, y: spot.y, boss: isBossCamp, cleared: false, units: [] };
      wave.forEach((key) => camp.units.push(this.spawnEnemy(key, spot.x, spot.y, camp)));
      this.camps.push(camp);
    }
    const npcSpot = placeAt(map, 0.3, 0.6, placed, 5) || placeAt(map, 0.1, 1, placed, 3) || map.start;
    placed.push(npcSpot);
    const npcDef = D.NPCS[Math.floor(map.rng() * D.NPCS.length)];
    this.npc = { name: kind === 'escort' ? (this.mission.names.who || D.MISSION_NAMES.who) : npcDef.name, kind: kind === 'escort' ? 'npc' : npcDef.kind, x: npcSpot.x, y: npcSpot.y, met: false, following: false, spd: 90 };
    if (this.daily || castle) this.npc.hidden = true;
    // 手掛かり（NPC・石碑のほかに、足跡・書き置き・亡骸・壁画が散らばっている）
    this.clues = [];
    if (!this.daily && !castle) {
      if (kind !== 'escort') this.clues.push({ id: 0, kind: this.npc.kind === 'stele' ? 'stele' : 'npc', x: npcSpot.x, y: npcSpot.y, found: false, seen: false, npc: true });
      const minor = ['tracks', 'note', 'corpse', 'mural'];
      for (let c = 0; c < 3; c++) {
        const sp = placeAt(map, 0.08 + c * 0.12, 0.45 + c * 0.15, placed, 5) || placeAt(map, 0.05, 1, placed, 3);
        if (!sp) continue;
        placed.push(sp);
        const k = minor.splice(Math.floor(map.rng() * minor.length), 1)[0];
        this.clues.push({ id: this.clues.length, kind: k, x: sp.x, y: sp.y, found: false, seen: false });
      }
    }
    this.relics = [];
    if (kind === 'relic') for (let r = 0; r < 3; r++) { const sp = goalSpot(r, 0.35, 6); if (sp) { placed.push(sp); this.relics.push({ x: sp.x, y: sp.y, taken: false }); } }
    // 第49版: 救出（捕まっている人）・浄化（呪いの祭壇）
    this.spots = [];
    if (kind === 'rescue' || kind === 'purify') for (let r = 0; r < 3; r++) { const sp = goalSpot(r, 0.35, 6); if (sp) { placed.push(sp); this.spots.push({ id: r, kind: kind === 'rescue' ? 'captive' : 'altar', x: sp.x, y: sp.y, done: false, prog: 0, spawnT: 5 + r * 2, woke: false }); } }
    // 第50版: 防衛（75 秒守る）。守るのは城壁に囲まれた砦。まわりを広場に切り開き、四方の城壁（真ん中に門・四隅に塔）を建てる
    this.defense = null;
    this.fort = null;
    if (kind === 'defend' && castle && castle.town) {
      // 第62版: 町の防衛。準備のあと、門から打って出て全 6 波を退ければ達成。門が破られ、魔物が神殿の宝にたどり着いたら負け
      const lv = this.floor.lv;
      const mult = this.enemyMult * (this.abyss ? D.ABYSS.atk : 1);
      const o = { id: 900, name: this.mission.names.treasure || '町の宝', x: castle.lord[0], y: castle.lord[1], lv, fence: 0, tower: 0, trap: 0, lost: false, treasure: true, hp: 1, maxHp: 1 };
      this.outposts = [];
      this.defense = { o, started: false, prep: TOWN_PREP, prepNoted: false, left: 0, spawnT: 0, wave: 0, waves: TOWN_WAVES, done: false, castle: true, town: true, works: [], workDef: TOWN_WORK };
      this.fenceGrid = new Int32Array(map.w * map.h);
      this.fort = buildCastleGate(map, castle, o, Math.round(FORT.hp(lv, 1) * TOWN_GATE_MUL * mult));
      this.fort.town = true;
    } else if (kind === 'defend' && castle) {
      const lv = this.floor.lv;
      const mult = this.enemyMult * (this.abyss ? D.ABYSS.atk : 1);
      const o = { id: 900, name: this.mission.names.lord || '城主', x: castle.lord[0], y: castle.lord[1], lv, fence: 0, tower: 0, trap: 0, lost: false, lord: true };
      o.maxHp = o.hp = Math.round(FORT.hp(lv, 1) * LORD_MUL * mult);
      this.outposts = [o];
      this.defense = { o, started: false, left: DEFEND_TIME, spawnT: 0, wave: 0, done: false, castle: true };
      this.fort = buildCastleGate(map, castle, o, Math.round(FORT.hp(lv, 1) * GATE_MUL * mult));
    } else if (kind === 'defend') {
      const sp = pickFortSpot(map, placed.concat([map.exit]), 2 * FORT_R + 3) || pickFortSpot(map, placed.concat([map.exit]), 2 * FORT_R) || pickFortSpot(map, [map.start, map.exit], 2 * FORT_R) || placeAt(map, 0.35, 0.8, placed, 6) || this.freeNear(map.start.x + 4, map.start.y + 4);
      placed.push(sp);
      const lv = this.floor.lv;
      const mult = this.enemyMult * (this.abyss ? D.ABYSS.atk : 1);
      const o = { id: 900, name: this.mission.names.ward || D.MISSION_NAMES.ward, x: sp.x, y: sp.y, lv, fence: 0, tower: 0, trap: 0, lost: false, keep: true };
      o.maxHp = o.hp = Math.round(FORT.hp(lv, 1) * KEEP_MUL * mult);
      this.outposts = [o];
      this.defense = { o, started: false, left: DEFEND_TIME, spawnT: 0, wave: 0, done: false };
      this.fort = buildFort(map, sp.x, sp.y, Math.round(FORT.hp(lv, 1) * WALL_MUL * mult));
      this.moveOutOfFort(placed);
    }
    // 第49版: 精鋭（とても強い 1 体）・盗っ人（宝を持って逃げ回る）
    this.target = null;
    if (kind === 'elite' || kind === 'thief') {
      const nm = this.mission.names;
      const pool = (D.ZONES[map.zone] || D.ZONES[0]).pool.filter(k => !D.ENEMIES[k].boss);
      const key = nm.key && D.ENEMIES[nm.key] ? nm.key : pool[Math.floor(map.rng() * pool.length)];
      const sp = map.tiers ? tierSpot(map, 2, placed, 6) : placeAt(map, kind === 'elite' ? 0.5 : 0.3, 0.95, placed, 6) || placeAt(map, 0.2, 1, placed, 3) || map.exit;
      placed.push(sp);
      const e = this.spawnEnemy(key, sp.x, sp.y, null);
      e.name = nm.name || (kind === 'elite' ? '手強い' : 'すばしこい') + e.name;
      if (kind === 'elite') { e.elite = true; e.maxHp = e.hp = Math.round(e.maxHp * 3.2); e.atk = Math.round(e.atk * 1.35); e.def = Math.round(e.def * 1.15); }
      else { e.thief = true; e.maxHp = e.hp = Math.round(e.maxHp * 1.8); e.atk = Math.round(e.atk * 0.6); e.spd = Math.round(e.spd * 1.2); e.fleeLeft = 4.5; e.restT = 0; }
      e.hidden = false;
      nm.name = e.name;
      this.target = e;
    }
    // 曜日のダンジョン: 物資の箱
    this.caches = [];
    for (let r = 0; r < (opts.caches || 0); r++) { const sp = placeAt(map, 0.15, 1, placed, 5) || placeAt(map, 0.1, 1, placed, 3); if (sp) { placed.push(sp); this.caches.push({ id: r, x: sp.x, y: sp.y, taken: false }); } }
    if (this.region) this.setupOutposts();
    if (this.region) {
      const taken = new Set(this.region.taken || []);
      for (const c of this.caches) if (taken.has(c.id)) c.taken = true;
      this.startCleared = this.camps.filter(c => c.cleared).map(c => c.id);
      this.startTaken = this.caches.filter(c => c.taken).map(c => c.id);
    }
    // 第116版: 崖と宝箱（ボス・防衛・試練・曜日のダンジョン・大地図には出ない）。専用の乱数なので、ほかの置き方は変わらない
    this.ledge = this.coop = null; this.chest = 0;
    if (map.cliffs) { for (const c of map.cliffs) Object.assign(c, { cliff: true, seen: false, open: false, tries: 0, next: 0, wait: 0 }); this.ledge = map.cliffs[0]; this.note('坂のない崖が行く手をふさいでいる。力を合わせて登るしかない', 'mission'); }
    else if (map.gates) this.note('石の扉が行く手をふさいでいる。だれかが石板に乗って、扉を開けておくしかない', 'mission');
    else if (!this.region && !castle && !this.daily && !this.trial && !boss && kind !== 'defend' && opts.ledge !== false) {
      const lr = mulberry((opts.seed || 1) * 6151 + opts.floorIndex * 92821 + 5);
      if (lr() < LEDGE.rate || opts.ledge) {
        const L = findLedge(map, lr, placed.slice(1).concat(map.exit, this.camps.map(c => ({ x: c.x, y: c.y, far: 4.5 }))));
        const pool = [...new Set(this.enemies.filter(e => !e.boss).map(e => D.ENEMY_DROPS[e.key]).filter(Boolean))];
        if (L) { map.ledge = this.ledge = Object.assign(L, { seen: false, open: false, tries: 0, next: 0, wait: 0, mat: pool.length ? pool[Math.floor(lr() * pool.length)] : null, n: 2 }); }
      }
    }
    // 第118版: 近道の扉（崖と同じく、寄り道。開けなくても攻略できる）
    this.short = null; this.gc = null;
    if (!map.tiers && !this.region && !castle && !this.daily && !this.trial && !boss && kind !== 'defend' && opts.short !== false) {
      const L = findShortcut(map, mulberry((opts.seed || 1) * 4327 + opts.floorIndex * 91193 + 118), placed.concat(map.exit, this.camps.map(c => ({ x: c.x, y: c.y, far: 4 })), this.ledge ? { x: this.ledge.x, y: this.ledge.y, far: 6 } : []));
      if (L) { map.short = this.short = Object.assign(L, { seen: false, told: false, open: false, by: null, want: null, job: 0, next: 0, tries: 0 }); map.props = L.tiles.slice(); if (map.lv) for (const i of L.tiles) map.lv[i] = L.lv; }
    }
    // 見張り塔の偵察
    this.scout = Math.max(0, Math.min(5, opts.scout || 0));
    this.reveal(map.start.x, map.start.y, SIGHT + 1 + this.scout * 1.5);
    if (this.scout >= 3) for (const c of this.clues) { c.seen = true; this.reveal(c.x, c.y, 1.5); }
    if (this.scout >= 5) for (const c of this.camps) this.reveal(c.x, c.y, 1.5);
    this.lastCombat = -99;
    // 第49版: 判明に要る手掛かりの点数（下の階ほど少なく、1〜10階ははじめからわかる）。置いた手掛かりの点数より多くはしない
    const cluePts = this.clues.reduce((a, c) => a + D.CLUES[c.kind].pts, 0);
    this.clueNeed = (this.daily || this.region || castle) ? 0 : opts.trial || !D.clueNeedAt ? D.CLUE_NEED : Math.min(D.clueNeedAt(opts.floorIndex), Math.max(1, cluePts));
    if (this.daily || !this.clueNeed) {
      this.mission.revealed = true;
      this.mission.clues = this.clueNeed;
      const m = D.MISSIONS[kind];
      this.note(`${this.label}に入った。任務「${m.name}: ${D.missionDesc(kind, this.mission.names)}」`, 'mission');
      if (this.story) this.note(this.story.brief, 'story');
    } else {
      this.note(`${this.label}に入った。任務はまだわからない。手掛かりを探そう`, 'mission');
      if (this.scout >= 3 && this.clues.length) this.note(`見張り塔の偵察で、手掛かりの場所が${this.clues.length}つわかっている`, 'sys');
    }
    if (opts.hungry) this.note(D.STATUS.hunger.msg.replace('{n}', '英雄たち'), 'hunger');
  }

  const P = Expedition.prototype;
  // ---------- 第35版: 拠点（潰した巣のかがり火）と防衛 ----------
  const RAID_FIRST = 150, RAID_EVERY = 150, RAID_WARN = 40;
  /** 拠点の守り（柵・見張り台・罠）の強さ */
  const FORT = {
    hp: (lv, fence) => Math.round((90 + lv * 22) * (1 + fence * 0.6)),          // 拠点（かがり火）の耐久
    guard: (fence) => 1 - fence * 0.15,                                         // 柵: 拠点が受けるダメージを減らす
    shot: (lv, tower) => Math.round((8 + lv * 1.6) * (0.6 + tower * 0.5)),       // 見張り台の矢
    shotCd: (tower) => 2.6 - tower * 0.35,
    trap: (lv, trap) => Math.round((10 + lv * 2) * trap),                       // 罠: 近づいた敵に一度だけ
  };
  P.setupOutposts = function () {
    const R = this.region, builds = R.builds || {};
    this.outposts = [];
    this.raid = null; this.raidN = 0; this.raidsWon = 0; this.raidsLost = 0;
    this.nextRaidAt = RAID_FIRST;
    for (const c of this.camps) if (c.cleared) this.addOutpost(c, builds[c.id], true);
    // 拠点から出かける
    const from = R.startAt != null ? this.outposts.find(o => o.id === R.startAt) : null;
    if (from) {
      this.heroes.forEach((h, i) => { const p = this.freeNear(from.x + 1 + (i % 2), from.y + Math.floor(i / 2)); h.x = p.x; h.y = p.y; });
      this.reveal(from.x, from.y, SIGHT + 1);
      this.startFrom = from.name;
    }
  };
  P.addOutpost = function (camp, b, quiet) {
    b = b || {};
    const lv = camp.lv || this.floor.lv;
    const a = areaAt(this.map, camp.x, camp.y);
    const o = { id: camp.id, x: camp.x, y: camp.y, camp, lv, name: a ? a.name + (camp.id >= 100 ? 'の外れ' : '') : '拠点', fence: b.fence || 0, tower: b.tower || 0, trap: b.trap || 0, lost: false, shotT: 1 };
    o.maxHp = FORT.hp(lv, o.fence); o.hp = o.maxHp;
    this.outposts.push(o);
    if (!quiet) { this.note(`魔物の巣を潰した。「${o.name}」にかがり火を灯し、拠点にした`, 'mission'); this.emit({ type: 'outpost', id: o.id }); }
    return o;
  };
  /** 襲撃: 予告 → 拠点の近くに群れが現れ、拠点へ向かう。群れを倒せば守りきり、かがり火が消えれば拠点を失う */
  P.updateRaids = function (dt) {
    const live = this.outposts.filter(o => !o.lost);
    // 拠点の守り: 見張り台の矢・罠・英雄がそばにいれば直す
    for (const o of live) {
      if (o.tower > 0) {
        o.shotT -= dt;
        if (o.shotT <= 0) {
          const foes = this.aliveEnemies().filter(e => this.dist(e, o) < 6.5);
          if (foes.length) {
            o.shotT = FORT.shotCd(o.tower);
            const e = foes.reduce((m, x) => (this.dist(x, o) < this.dist(m, o) ? x : m));
            const amount = Math.max(1, Math.round(FORT.shot(o.lv, o.tower) * (0.9 + 0.2 * this.rng())));
            e.hp = Math.max(0, e.hp - amount);
            this.emit({ type: 'tower', id: o.id, to: e.id, x: o.x, y: o.y });
            this.emit({ type: 'hit', from: 'fort' + o.id, to: e.id, amount, crit: false, dead: e.hp === 0, kind: 'shot' });
            if (e.hp === 0) this.kill(e, null);
          } else o.shotT = 0.5;
        }
      }
      if (o.trap > 0) for (const e of this.aliveEnemies()) {
        if (e.trapped || this.dist(e, o) > 2.6) continue;
        e.trapped = true;
        const amount = FORT.trap(o.lv, o.trap);
        e.hp = Math.max(0, e.hp - amount);
        this.emit({ type: 'trap', id: o.id, to: e.id });
        this.emit({ type: 'hit', from: 'fort' + o.id, to: e.id, amount, crit: false, dead: e.hp === 0, kind: 'trap' });
        if (e.hp === 0) this.kill(e, null);
      }
      if (o.hp > 0 && o.hp < o.maxHp && this.aliveHeroes().some(h => this.dist(h, o) < 2.6) && !this.aliveEnemies().some(e => this.dist(e, o) < 5)) o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.03 * dt);
    }
    // 拠点のそばでは早く休める
    for (const h of this.aliveHeroes()) if (live.some(o => this.dist(h, o) < 3) && this.time - this.lastCombat > 2) h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.05 * dt);
    // 予告
    if (!this.raid && live.length && this.time >= this.nextRaidAt - RAID_WARN && (!this.timeLimit || this.time < this.timeLimit - 30)) {
      // 英雄たちにいちばん近い拠点をねらう（守りに行ける距離のものを）
      const hs = this.aliveHeroes();
      const c = hs.length ? hs[0] : this.map.start;
      const o = live.slice().sort((p, q) => this.dist(p, c) - this.dist(q, c))[0];
      this.raidN++;
      this.raid = { o, at: this.nextRaidAt, units: [], started: false, n: this.raidN };
      this.note(`魔物の群れが「${o.name}」の拠点へ向かっている（${RAID_WARN}秒後）`, 'mission');
      this.emit({ type: 'raidWarn', id: o.id, name: o.name, in: RAID_WARN });
      return;
    }
    const r = this.raid;
    if (!r) return;
    if (!r.started && this.time >= r.at) {
      r.started = true;
      const spot = this.raidSpot(r.o);
      const pool = D.ZONES[this.map.zone].pool;
      const size = Math.min(6, 2 + r.n + (r.o.lv >= 16 ? 1 : 0));
      const host = { id: 'raid' + r.n, lv: r.o.lv + r.n - 1, units: [], cleared: true, raid: true };
      const ids = [];
      for (let i = 0; i < size; i++) {
        const e = this.spawnEnemy(pool[Math.floor(this.rng() * pool.length)], spot.x, spot.y, host);
        e.home = null; e.raid = r.o; host.units.push(e); r.units.push(e); ids.push(e.id);
      }
      this.emit({ type: 'spawn', ids });
      this.emit({ type: 'raid', id: r.o.id, name: r.o.name });
      this.note(`「${r.o.name}」の拠点に魔物が押し寄せてきた`, 'mission');
      return;
    }
    if (!r.started) return;
    if (r.o.hp <= 0 && !r.o.lost) {
      r.o.lost = true; r.o.camp.cleared = false;
      for (const e of r.units) if (e.alive) { e.raid = null; e.home = { x: r.o.x, y: r.o.y }; e.camp = r.o.camp; r.o.camp.units.push(e); }   // 残った群れが居すわる（倒せば取り返せる）
      this.raidsLost++;
      this.note(`「${r.o.name}」のかがり火が消えた。拠点を魔物に奪われた`, 'down');
      this.emit({ type: 'raidEnd', id: r.o.id, ok: false });
      this.raid = null; this.nextRaidAt = this.time + RAID_EVERY;
    } else if (r.units.every(e => !e.alive)) {
      this.raidsWon++;
      this.note(`「${r.o.name}」の拠点を守りきった`, 'mission');
      this.emit({ type: 'raidEnd', id: r.o.id, ok: true });
      this.raid = null; this.nextRaidAt = this.time + RAID_EVERY;
    }
  };
  /** 拠点から歩いて 10〜15 マスの場所（群れが現れるところ） */
  P.raidSpot = function (o) {
    // 第50版: 城のときは、南の端（城の外の庭）から来る
    if (this.fort && this.fort.castle) { const a = this.fort.enemyAt; return this.freeNear(Math.round(a.x + (this.rng() - 0.5) * 8), Math.round(a.y - this.rng() * 3)); }
    const { w, h, tiles } = this.map;
    const d = new Int16Array(w * h).fill(-1);
    const q = [o.y * w + o.x]; d[q[0]] = 0;
    const cand = [];
    for (let i = 0; i < q.length; i++) {
      const p = q[i], x = p % w, y = (p / w) | 0;
      const lo = this.fort ? FORT_R + 8 : 10, hi = lo + 5;          // 第50版: 砦のときは城壁の外から
      if (d[p] >= lo && d[p] <= hi && !this.heroes.some(hh => hh.alive && Math.abs(hh.x - x) + Math.abs(hh.y - y) < 6) && !(this.fort && this.inFort({ x, y }, FORT_R + 1))) cand.push({ x, y });
      if (d[p] >= hi) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy, np = ny * w + nx; if (nx < 0 || ny < 0 || nx >= w || ny >= h || d[np] >= 0 || !passable(tiles[np]) || !stepOK(this.map, p, np)) continue; d[np] = d[p] + 1; q.push(np); }
    }
    return cand.length ? cand[Math.floor(this.rng() * cand.length)] : this.freeNear(o.x + 6, o.y);
  };

  /** 第34版: 大地図の魔物の巣（エリアごとに1つ + 通路に少し。置き場所は毎回同じ。潰した巣はもう出ない） */
  P.placeRegionCamps = function (placed) {
    const map = this.map, R = this.region;
    const cleared = new Set(R.cleared || []);
    const zone = map.zone;
    const add = (id, spot) => {
      const ratio = Math.max(0, map.dist[spot.y * map.w + spot.x]) / Math.max(1, map.far);
      const fl = D.FLOORS[zone * D.FLOORS_PER_ZONE + Math.min(8, Math.round(ratio * 8))];
      const normal = fl.waves.map(wv => wv.filter(k => !D.ENEMIES[k].boss)).filter(wv => wv.length);
      const wave = normal[id % Math.max(1, normal.length)] || ['skeleton'];
      const camp = { id, x: spot.x, y: spot.y, boss: false, cleared: cleared.has(id), units: [], lv: fl.lv };
      if (!camp.cleared) wave.forEach((key) => camp.units.push(this.spawnEnemy(key, spot.x, spot.y, camp)));
      this.camps.push(camp);
      placed.push(spot);
    };
    map.areas.forEach((a, i) => { if (i > 0) add(i, this.freeNear(a.x, a.y)); });
    for (let k = 0; k < 4; k++) { const sp = placeAt(map, 0.2, 0.95, placed, 10); if (sp) add(100 + k, sp); }
  };
  P.unit = function (u) {
    return Object.assign({ uid: ++this.uid, alive: true, atkT: this.rng() * 0.8, skillT: 2 + this.rng() * 2, guardT: 0, tauntT: 0, defUpT: 0, atkUpT: 0,
      fear: 0, bleed: 0, bleedT: 0, path: null, pathT: 0, goal: null, order: null, action: 'wait', slackT: 0, fleeT: 0, target: null, think: 0, face: 1,
      pace: 1, dirX: 1, dirY: 0, inv: null }, u);
  };
  P.freeNear = function (x, y, tier) {
    const { w, tiles, tiers: cliffs } = this.map; if (cliffs && tier == null) tier = tierOf(this.map, x, y);      // 第116版: 崖の階では、同じ段の中で探す
    for (let r = 0; r < 6; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx > 0 && ny > 0 && nx < this.map.w - 1 && ny < this.map.h - 1 && passable(tiles[ny * w + nx]) && (!cliffs || tierOf(this.map, nx, ny) === tier)) return { x: nx, y: ny };
    }
    return { x, y };
  };
  P.spawnEnemy = function (key, x, y, camp) {
    const tpl = D.ENEMIES[key];
    const st = enemyStats(tpl, (camp && camp.lv) || this.floor.lv);
    const pos = this.freeNear(x + Math.round((this.rng() - 0.5) * 3), y + Math.round((this.rng() - 0.5) * 3), this.map.tiers ? tierOf(this.map, x, y) : null);
    const ranged = tpl.sprite === 'shaman' || tpl.sprite === 'eye' || key === 'iceWitch' || !!tpl.ranged;
    const ab = this.abyss ? D.ABYSS : { hp: 1, atk: 1, def: 1 };
    const u = this.unit({
      id: 'e' + (this.uid + 1), side: 'enemy', key, name: tpl.name, boss: !!tpl.boss, skill: tpl.skill || null, crit: 0.05,
      maxHp: Math.round(st.hp * this.enemyMult * ab.hp), hp: Math.round(st.hp * this.enemyMult * ab.hp), atk: Math.round(st.atk * this.enemyMult * ab.atk), def: Math.round(st.def * ab.def), spd: st.spd,
      range: ranged ? 4 : 1.4, x: pos.x, y: pos.y, home: { x: pos.x, y: pos.y }, camp, lv: (camp && camp.lv) || this.floor.lv,
    });
    if (tpl.barrier) { u.maxShield = Math.round(u.maxHp * tpl.barrier); u.shield = u.maxShield; u.shieldT = 0; }
    // 第40版: 待ち伏せする魔物は、巣のそばに草むらがあれば、ときどきそこに隠れている
    if (tpl.ambush && camp && !camp.raid && this.rng() < 0.4) {
      for (let r = 1; r <= 4 && !u.hidden; r++) for (let dy = -r; dy <= r && !u.hidden; dy++) for (let dx = -r; dx <= r; dx++) {
        const bx = x + dx, by = y + dy;
        if (this.tileAt(bx, by) === T.BUSH) { u.x = bx; u.y = by; u.home = { x: bx, y: by }; u.hidden = true; break; }
      }
    }
    this.enemies.push(u);
    return u;
  };

  P.emit = function (e) { e.t = this.time; this.events.push(e); };
  P.note = function (text, kind, unit) { this.emit({ type: 'note', text, kind: kind || 'info', unit: unit ? unit.id : null }); };
  P.aliveHeroes = function () { return this.heroes.filter(u => u.alive); };
  P.aliveEnemies = function () { return this.enemies.filter(u => u.alive); };
  P.unitById = function (id) { return this.heroes.find(u => u.id === id) || this.enemies.find(u => u.id === id) || null; };
  P.tileAt = function (x, y) { const tx = Math.round(x), ty = Math.round(y); return (tx < 0 || ty < 0 || tx >= this.map.w || ty >= this.map.h) ? T.WALL : this.map.tiles[ty * this.map.w + tx]; };
  P.dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  /** 第116版: 崖の階では、段のちがう相手は「遠い」（攻撃も調べるのも届かない） */
  const flatDist = P.dist;
  P.dist = function (a, b) { const d = flatDist.call(this, a, b); return this.map.tiers && tierOf(this.map, a.x, a.y) !== tierOf(this.map, b.x, b.y) ? d + 100 : d; };
  P.reveal = function (x, y, r) {
    const { w, h } = this.map;
    const R = Math.ceil(r);
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const nx = Math.round(x) + dx, ny = Math.round(y) + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || dx * dx + dy * dy > r * r) continue;
      this.explored[ny * w + nx] = 1;
    }
  };
  P.fallenHeroIds = function () { return this.heroes.filter(u => !u.alive).map(u => u.heroId); };

  // ---------- 状態（恐怖・出血） ----------
  P.inflict = function (u, key) {
    if (!u.alive || u.side !== 'hero') return;
    const fresh = !(u[key] > 0);
    u[key] = key === 'fear' ? 8 : 3;
    if (key === 'bleed') u.bleedT = 2;
    if (fresh) {
      this.summary[key === 'fear' ? 'feared' : 'bled']++;
      this.note(D.STATUS[key].msg.replace('{n}', u.name), key, u);
      this.emit({ type: 'status', id: u.id, status: key });
    }
  };
  P.fearOnDeath = function (dead) {
    for (const h of this.aliveHeroes()) {
      if (h === dead) continue;
      const p = 0.22 + (h.pers === 'careful' || h.pers === 'whimsical' ? 0.15 : 0) - (h.pers === 'brave' ? 0.15 : 0) + (h.trust < 45 ? 0.1 : 0);
      if (this.rng() < p) this.inflict(h, 'fear');
    }
  };
  /** 薬を使う（giver があれば、その英雄が u に渡して飲ませる） */
  P.usePotion = function (u, key, giver) {
    if (this.potions[key] <= 0) return false;
    this.potions[key]--; this.potionsUsed[key]++;
    this.lastPotionG = this.potionG[key] && this.potionG[key].length ? this.potionG[key].shift() : D.POTION_BASE_G[key];
    if (giver && giver !== u) this.note(`${giver.name}が${u.name}に${D.POTIONS[key].name}を渡した`, 'potion', giver);
    else this.note(`${u.name}が${D.POTIONS[key].name}を使った`, 'potion', u);
    this.emit({ type: 'potion', id: u.id, potion: key, from: giver && giver !== u ? giver.id : null });
    return true;
  };

  /** 第54版: どのポーションを使うか（とても危ないときは強いものから、そうでなければ弱いものから） */
  P.pickPotion = function (u) {
    const order = u.hp / u.maxHp < 0.18 ? ['high', 'mid', 'lesser'] : ['lesser', 'mid', 'high'];
    return order.find(k => this.potions[k] > 0) || null;
  };
  P.potionHeal = function (u, giver, key) {
    const a = Math.min(u.maxHp - u.hp, Math.round(u.maxHp * D.potionHeal(key, this.lastPotionG)));   // 第74版: 等級で効き目が変わる
    u.hp += a;
    this.emit({ type: 'hit', from: giver.id, to: u.id, amount: a, heal: true, kind: 'potion' });
  };

  // ---------- ダメージ ----------
  /** 第39版: 技を使った（回数を数える。Lv10 の技は、極限の戦いの中で覚醒することがある） */
  P.usedSkill = function (u, sk) {
    if (!sk || !sk.id || u.side !== 'hero') return;
    u.techUse[sk.id] = (u.techUse[sk.id] || 0) + 1;
    const extreme = u.hp / u.maxHp < 0.3 || this.aliveEnemies().some(e => e.boss && this.dist(e, u) < 10);
    if (extreme && sk.lv >= D.SKILL_MAX_LV && sk.r < D.TECH_RANKS.length - 1 && !u.awoke['t:' + sk.id] && this.rng() < D.SKILL_AWAKEN.tech) {
      u.awoke['t:' + sk.id] = true;
      this.awakenings.push({ heroId: u.heroId, kind: 'tech', id: sk.id });
      this.note(`${u.name}の技「${sk.name}」が、極限の中で覚醒した（${D.TECH_RANKS[sk.r + 1].key}ランクへ）`, 'inspire', u);
      this.emit({ type: 'skillAwaken', unit: u.id, name: sk.name });
    }
  };
  // 第94版: スキルの合成。2つの技を育てた英雄が極限状態で技を出そうとしたとき、1つの上位スキルになる
  P.fusionReady = function (u) {
    const id = D.fusionOf(u.heroId), T = id && D.TECHS[id], F = D.FUSION;
    if (!T || u.fused || !T.from.every(k => u.skills.some(s => s.id === k && s.lv >= F.lv))) return null;
    if (u.hp / u.maxHp > F.hp) return null;
    const foes = this.aliveEnemies();
    return foes.some(e => e.boss && this.dist(e, u) < 10) || this.time - this.lastHeroDeath < 6 || foes.filter(e => this.dist(e, u) < 4).length >= F.foes ? id : null;
  };
  P.tryFuse = function (u, sk) {
    if (!sk || u.side !== 'hero' || !(D.TECHS[D.fusionOf(u.heroId)] || { from: [] }).from.includes(sk.id)) return false;
    const id = this.fusionReady(u), F = D.FUSION;
    if (!id) return false;
    u.fuseTry++; this.fuseTries[u.heroId] = u.fuseTry;
    if (this.rng() >= F.chance + F.step * (u.fuseTry - 1)) return false;
    const base = D.TECHS[id], P2 = base.from.map(k => u.skills.find(s => s.id === k));
    const r = Math.max(...P2.map(s => s.r)), lv = Math.min(...P2.map(s => s.lv)), R = D.TECH_RANKS[r];
    const tech = Object.assign({ id }, base, { r, lv, mult: base.mult * R.mult * (1 + D.TECH_LV_MULT * (lv - 1)), tick: (base.tick || 0) * R.mult * (1 + D.TECH_LV_MULT * (lv - 1)), cd: base.cd * R.cd });
    u.fused = id; u.fuseCast = true;
    u.skills = u.skills.filter(s => !base.from.includes(s.id)).concat(tech);
    u.skill = tech; u.skillIdx = u.skills.length - 1; u.skillT = 0; u.atkT = 0.1;
    this.fusions.push({ heroId: u.heroId, tech: id, from: base.from.slice(), r, lv });
    this.emit({ type: 'fusion', unit: u.id, tech: id, from: base.from.slice() });
    return true;
  };
  /** あとから効く技: 黒雷葬の雷、氷華城が砕けるとき */
  P.fieldsStep = function (dt) {
    for (const f of this.fields.slice()) {
      f.t -= dt;
      if (f.t > 0) continue;
      const u = f.u, sk = f.sk;
      if (!u.alive || --f.n <= 0) this.fields.splice(this.fields.indexOf(f), 1);
      if (!u.alive) continue;
      f.t += f.gap;
      if (sk.type === 'castle') { f.x = u.x; f.y = u.y; }
      this.emit({ type: 'skill', from: u.id, name: sk.name, skill: 'aoe', tech: sk.id, x: f.x, y: f.y, pulse: true });
      for (const e of this.aliveEnemies()) if (this.dist(e, f) < f.r) {
        this.damage(u, e, sk.type === 'castle' ? sk.mult : sk.tick, false, true, 'skill');
        if (sk.type === 'castle' && e.alive) e.stunT = Math.max(e.stunT || 0, e.boss ? 0.5 : 1.8);
      }
    }
  };
  P.nextSkill = function (u) { if (u.skills && u.skills.length > 1) { u.skillIdx = (u.skillIdx + 1) % u.skills.length; u.skill = u.skills[u.skillIdx]; } };
  // ---------- 第92版: 攻撃の 3 段階（構え → 当たる → 隙）と、英雄の よける・防ぐ・はじく ----------
  //   ふつうの攻撃: 短い構え。狙われた英雄が、武器の得意な形で受ける（readAttack → strikeLight）
  //   大技: 床に範囲が出る。気づいた英雄は外へ走るか、構えて耐える（reactHeavy → strikeHeavy）
  const STYLE = {      // 武器ごとの得意な受け方（腕が最高のときの割合）
    sword: { guard: .34, parry: .14, dodge: .2 }, greatsword: { guard: .44, parry: .06, dodge: .1 }, axe: { guard: .36, parry: .06, dodge: .14 }, mace: { guard: .42, parry: .08, dodge: .1 }, fork: { guard: .3, parry: .06, dodge: .16 },
    shield: { guard: .62, parry: .16, dodge: .04 }, katana: { guard: .16, parry: .24, dodge: .3 }, spear: { guard: .28, parry: .1, dodge: .24 }, daggers: { guard: .06, parry: .12, dodge: .5 }, knuckle: { guard: .16, parry: .18, dodge: .36 },
    bow: { guard: .04, parry: 0, dodge: .42 }, crossbow: { guard: .08, parry: 0, dodge: .36 }, staff: { guard: .2, parry: 0, dodge: .26 }, wand: { guard: .1, parry: 0, dodge: .34 }, orb: { guard: .22, parry: 0, dodge: .24 }, tome: { guard: .24, parry: 0, dodge: .22 },
  };
  const BARE = { guard: .14, parry: .04, dodge: .3 };
  const HIT = { light: 1.72, heavy: 1.78, guard: .42, shield: .28, brace: .45, open: 1.25, back: 1.15 };   // 受けられなかったときの重さ・防いだときに通る割合・隙への追い打ち
  const PLAIN = { guard: 0.6, parry: 0.6, dodge: 0.6, base: { guard: 0.6, parry: 0.6, dodge: 0.6 }, apt: { guard: 1, parry: 1, dodge: 1 } };
  const reactOf = (u) => u.react || PLAIN;                                         // 第93版: 能力値と得意・不得意（heroStats の react）
  const guardLean = (u) => Math.min(0.9, (u.weapon === 'shield' ? 0.65 : 0.12) * D.REACT_APT[reactOf(u).apt.guard] / D.REACT_APT[reactOf(u).apt.dodge]);   // 大技を、よけずに耐えて受ける割合
  const blockMul = (u) => (u.weapon === 'shield' ? HIT.shield : HIT.guard);
  P.inShape = function (s, x, y, m) {
    m = m || 0;
    if (s.kind === 'circle') return Math.hypot(x - s.x, y - s.y) <= s.r + m;
    const px = x - s.x, py = y - s.y, a = px * s.dx + py * s.dy, b = Math.abs(px * -s.dy + py * s.dx);
    return a >= -0.3 - m && a <= s.len + m && b <= s.w + m;
  };
  P.freeLine = function (u, x, y) {
    const L = Math.hypot(x - u.x, y - u.y), n = Math.max(1, Math.ceil(L / 0.3)), mk = this.fort ? this.fort.solid : null;
    let px = u.x, py = u.y;
    for (let i = 1; i <= n; i++) {
      const nx = u.x + (x - u.x) * i / n, ny = u.y + (y - u.y) * i / n;
      if (!passable(this.tileAt(nx, ny)) || !canMove(this.map, px, py, nx, ny) || (mk && mk[Math.round(ny) * this.map.w + Math.round(nx)])) return false;
      px = nx; py = ny;
    }
    return true;
  };
  /** 第104版: 近づきすぎた英雄同士は、少しずつ離れる（壁・段差・城壁はまたがない。足を使っている英雄は動かさない） */
  const ROOM = 0.75, ROOM_SP = 1.8;
  P.spreadHeroes = function (dt) {
    const L = this.aliveHeroes();
    for (let i = 0; i < L.length; i++) for (let k = i + 1; k < L.length; k++) {
      const a = L[i], b = L[k], d = Math.hypot(b.x - a.x, b.y - a.y); if (this.coop && this.coop.phase !== 'go' && a.action === 'climb' && b.action === 'climb') continue;
      if (d >= ROOM) continue;
      const w = (i * 2 + k) * 1.3, same = d < 0.05, dx = same ? Math.cos(w) : (b.x - a.x) / d, dy = same ? Math.sin(w) : (b.y - a.y) / d;      // まったく同じ所なら、決まった向きへ
      const go = Math.min(ROOM - d, ROOM_SP * dt), A = !a.dash && !a.charging, B = !b.dash && !b.charging, n = A && B ? go / 2 : go;
      const ok = (A && this.shiftHero(a, -dx, -dy, n)) | (B && this.shiftHero(b, dx, dy, n));
      if (!ok) { if (B) this.shiftHero(b, -dy, dx, go) || this.shiftHero(b, dy, -dx, go); else if (A) this.shiftHero(a, -dy, dx, go) || this.shiftHero(a, dy, -dx, go); }      // 細い道では横へ
    }
  };
  P.shiftHero = function (u, dx, dy, n) {
    const x = u.x + dx * n, y = u.y + dy * n;
    if (!this.flatLine(u, x, y) || (this.fort && this.fort.castle && this.inCastleHold(u) !== this.inCastleHold({ x, y }))) return false;
    u.x = x; u.y = y; return true;
  };
  P.stepDash = function (u, dt) {
    const d = u.dash, L = Math.hypot(d.x - u.x, d.y - u.y), s = d.sp * dt;
    d.t -= dt;
    const k = L <= s ? 1 : s / L, nx = u.x + (d.x - u.x) * k, ny = u.y + (d.y - u.y) * k;
    if (this.freeLine(u, nx, ny)) { u.x = nx; u.y = ny; } else d.t = 0;
    u.action = d.foot ? 'step' : 'dodge'; u.path = null;
    if (k < 1 && d.t > 0) return;
    u.dash = null;
    if (d.next) { u.dash = d.next; return; }
    if (u.side === 'enemy') { if (d.hit && d.hit.alive && this.dist(u, d.hit) <= u.range + 0.5) this.windUp(u, d.hit, false); return; }   // 第97版: 飛びこんで、すぐ構える
    if (d.hit && d.hit.alive && this.dist(u, d.hit) <= u.range + 0.5) { u.atkT = 0; u.comboBonus = d.bonus; this.attack(u, d.hit); }   // 連携: 飛びこんで、そのまま一撃
  };
  // ---------- 第95版: 足を使う（攻撃の合間に位置を変える）と、2人の連携 ----------
  //   剣・双剣など: 狙われていなければ背後へ、狙われていれば横へ回る / 盾と戦士: 正面に立つ / 弓と魔法: 撃ったら下がる・横へ動く
  //   挟み撃ち: 仲間が引きつけている敵の背後へ回って斬る / 追い打ち: はじいた直後に仲間が飛びこむ / 交代: 傷ついた英雄が下がり、仲間が前に出る
  const TEAM = { flank: 1.3, follow: 1.25, flankCd: 6, followCd: 4, swapCd: 11 };
  const between = (v, a, b) => Math.max(a, Math.min(b, v));
  const melee = (u) => u.range <= 2;
  const frontLiner = (u) => u.weapon === 'shield' || u.cls === 'warrior';
  /** 敵が向いている方向（狙っている相手のほう。ひるんでいるあいだは、最後に向いていたまま） */
  P.facingOf = function (e) {
    const t = e.wind ? e.wind.target : e.target;
    if (t && t.alive && !(e.stunT > 0) && !(e.recT > 0.4)) { const L = Math.hypot(t.x - e.x, t.y - e.y) || 1; e.fx = (t.x - e.x) / L; e.fy = (t.y - e.y) / L; }
    return e.fx == null ? [e.face || 1, 0] : [e.fx, e.fy];
  };
  P.isBehind = function (u, e) {
    const [fx, fy] = this.facingOf(e), L = Math.hypot(u.x - e.x, u.y - e.y);
    return L > 0.2 && ((u.x - e.x) * fx + (u.y - e.y) * fy) / L < -0.35;
  };
  /** 同じ高さの平らな床だけを通って行けるか（足を使う動きは、坂や段差をまたがない） */
  P.flatLine = function (u, x, y) {
    if (!this.freeLine(u, x, y)) return false;
    const m = this.map; if (!m.lv) return true;
    const at = (a, b) => Math.round(b) * m.w + Math.round(a), h = m.lv[at(u.x, u.y)], n = Math.max(1, Math.ceil(Math.hypot(x - u.x, y - u.y) / 0.25));
    for (let i = 0; i <= n; i++) { const k = at(u.x + (x - u.x) * i / n, u.y + (y - u.y) * i / n); if (m.lv[k] !== h || (m.ramp && m.ramp[k])) return false; }
    return true;
  };
  /** その場所が、ほかの誰かと重ならないか */
  P.roomAt = function (u, x, y) { return !this.heroes.some(h => h !== u && h.alive && Math.hypot(h.x - x, h.y - y) < 0.5) && !this.enemies.some(e => e !== u && e.alive && !e.hidden && Math.hypot(e.x - x, e.y - y) < 0.5); };
  P.footDash = function (u, x, y, sp, more) { return Object.assign({ x, y, sp, t: Math.hypot(x - u.x, y - u.y) / sp + 0.15, foot: true }, more || {}); };
  /** 敵のまわりを角度 a の所まで回る。行けなければ null（大きく回るときは、途中の一点を通る） */
  P.circleTo = function (u, e, a, r, sp, more) {
    const x = e.x + Math.cos(a) * r, y = e.y + Math.sin(a) * r;
    if (!this.roomAt(u, x, y)) return null;
    const a0 = Math.atan2(u.y - e.y, u.x - e.x), da = Math.atan2(Math.sin(a - a0), Math.cos(a - a0));
    if (Math.abs(da) < 1.35) return this.flatLine(u, x, y) ? this.footDash(u, x, y, sp, more) : null;
    for (const m of [a0 + da / 2, a0 + da / 2 + Math.PI]) {
      const v = { x: e.x + Math.cos(m) * r * 1.15, y: e.y + Math.sin(m) * r * 1.15 };
      if (this.flatLine(u, v.x, v.y) && this.flatLine(v, x, y)) return this.footDash(u, v.x, v.y, sp, { kind: more && more.kind, next: this.footDash(v, x, y, sp, more) });
    }
    return null;
  };
  /** 攻撃の合間の一歩 */
  P.footwork = function (u, e, d, range) {
    if ((u.stepCd || 0) > 0 || u.atkT < 0.3 || (u.atkGap || 0) - u.atkT < 0.3 || u.guardT > 0) return false;
    if (e.wind && !e.wind.heavy && e.wind.target === u && e.wind.react) return false;                    // 受けると決めたら動かない
    if (this.fort && this.fort.castle && !this.fort.breached) return false;
    const a0 = Math.atan2(u.y - e.y, u.x - e.x), sg = this.rng() < 0.5 ? 1 : -1, sp = 2.9 * Math.sqrt(u.spd / 100);
    u.stepCd = (0.35 + this.rng() * 0.5) * Math.sqrt(100 / u.spd);
    let go = null;
    if (melee(u)) {
      const r = between(d, 0.85, Math.max(0.9, range - 0.15)), [fx, fy] = this.facingOf(e), f = Math.atan2(fy, fx), mine = e.target === u, front = frontLiner(u);
      const goal = front ? f : f + Math.PI, off = Math.atan2(Math.sin(goal - a0), Math.cos(goal - a0));
      const C = !mine && Math.abs(off) > 0.5 ? [between(off, -1.3, 1.3), between(off, -0.7, 0.7)] : front ? [0.4 * sg, -0.4 * sg] : [0.9 * sg, -0.9 * sg, 0.5 * sg];
      for (const c of C) if ((go = this.circleTo(u, e, a0 + c, r, sp))) break;
    } else {
      const back = d < Math.min(3.6, range - 0.8), C = back ? [[0, 1], [0.6 * sg, 1], [-0.6 * sg, 1], [1.4 * sg, 0.9]] : [[1.5 * sg, 0.9], [-1.5 * sg, 0.9]];
      for (const [da, L] of C) {
        const x = u.x + Math.cos(a0 + da) * L, y = u.y + Math.sin(a0 + da) * L;
        if (Math.hypot(x - e.x, y - e.y) <= range - 0.1 && this.roomAt(u, x, y) && this.flatLine(u, x, y) && lineOfSight(this.map, x, y, e.x, e.y)) { go = this.footDash(u, x, y, sp); break; }
      }
    }
    if (!go) return false;
    u.dash = go; u.action = 'step'; this.summary.steps++;
    return true;
  };
  const idle = (h) => h.alive && !h.dash && !(h.slackT > 0) && !(h.fleeT > 0) && !(h.restT > 0) && !h.order && !h.charging;
  /** 連携の起こりやすさ。仲がよい2人ほど息が合う */
  P.teamChance = function (a, b, base) { return between(base + (this.rels(a.heroId, b.heroId) || 0) * 0.005, 0.08, 0.9) * (a.fear > 0 || b.fear > 0 ? 0.5 : 1); };
  P.tryFlank = function (u, e, d) {
    if (!melee(u) || (u.teamCd || 0) > 0 || u.atkT > 0.5 || d > u.range + 1.2 || !idle(u) || this.heavies && this.heavies.length) return false;
    const b = e.target;
    if (!b || b === u || b.side !== 'hero' || !b.alive || !melee(b) || this.dist(b, e) > 2.4 || this.isBehind(u, e)) return false;
    if (this.rng() >= this.teamChance(u, b, 0.3)) { u.teamCd = 2; return false; }
    const [fx, fy] = this.facingOf(e), go = this.circleTo(u, e, Math.atan2(fy, fx) + Math.PI, Math.max(0.9, u.range - 0.25), 6.5, { kind: 'flank', hit: e, bonus: TEAM.flank });
    if (!go) { u.teamCd = 1.5; return false; }
    u.teamCd = TEAM.flankCd; u.dash = go; u.action = 'step'; this.summary.flanks++;
    this.emit({ type: 'flank', id: u.id, ally: b.id, to: e.id });
    return true;
  };
  P.tryFollow = function (t, e) {
    const L = this.aliveHeroes().filter(h => h !== t && melee(h) && idle(h) && (h.followCd || 0) <= 0 && this.dist(h, e) < 3.6).sort((a, b) => (this.rels(b.heroId, t.heroId) || 0) - (this.rels(a.heroId, t.heroId) || 0));
    for (const h of L) {
      if (this.rng() >= this.teamChance(h, t, 0.4)) continue;
      const a = Math.atan2(h.y - e.y, h.x - e.x);
      let go = null;
      for (const c of [0, 0.5, -0.5]) if ((go = this.circleTo(h, e, a + c, 0.95, 7.5, { kind: 'follow', hit: e, bonus: TEAM.follow }))) break;
      if (!go) continue;
      h.followCd = TEAM.followCd; h.dash = go; h.action = 'step'; this.summary.follows++;
      this.emit({ type: 'follow', id: h.id, ally: t.id, to: e.id });
      return true;
    }
    return false;
  };
  P.trySwitch = function (u) {
    if (!melee(u) || (u.swapCd || 0) > 0 || u.hp / u.maxHp >= 0.45 || u.fuseCast || !idle(u)) return false;
    const on = this.aliveEnemies().filter(e => e.target === u && this.dist(e, u) < 2.6);
    if (!on.length) return false;
    const L = this.aliveHeroes().filter(h => h !== u && melee(h) && idle(h) && (h.swapCd || 0) <= 0 && h.hp / h.maxHp > 0.6 && this.dist(h, u) < 4.2).sort((a, b) => (this.rels(b.heroId, u.heroId) || 0) - (this.rels(a.heroId, u.heroId) || 0) || b.hp - a.hp);
    if (!L.length) return false;
    const m = L[0], e = on.reduce((p, q) => (this.dist(q, u) < this.dist(p, u) ? q : p));
    if (this.rng() >= this.teamChance(u, m, 0.45)) { u.swapCd = 2.5; return false; }
    const a = Math.atan2(u.y - e.y, u.x - e.x);
    let out = null;
    for (const [da, r] of [[0, 2], [0.5, 2], [-0.5, 2], [0.9, 1.7], [-0.9, 1.7], [0, 1.2]]) { const x = u.x + Math.cos(a + da) * r, y = u.y + Math.sin(a + da) * r; if (this.flatLine(u, x, y) && this.roomAt(u, x, y)) { out = this.footDash(u, x, y, 6, { kind: 'away' }); break; } }
    if (!out) return false;
    const px = e.x + Math.cos(a) * 1, py = e.y + Math.sin(a) * 1;
    if (!this.flatLine(m, px, py)) return false;
    u.dash = out; u.restT = 2.6; u.swapCd = TEAM.swapCd; u.action = 'step';
    m.dash = this.footDash(m, px, py, 7, { kind: 'switch', hit: e, bonus: 1 }); m.swapCd = 3; m.action = 'step';
    for (const q of on) q.target = m;
    this.summary.switches++;
    this.emit({ type: 'switch', id: m.id, ally: u.id, to: e.id });
    return true;
  };
  /** 敵が構えに入る */
  P.windUp = function (u, t, heavy) {
    const sk = u.skill, w = { heavy: !!heavy, target: t, seen: {}, react: null, shape: null };
    if (heavy) {
      w.dur = (sk.type === 'aoe' ? 1.35 : 1.1) + (u.boss ? 0.25 : 0);
      if (sk.type === 'aoe') w.shape = u.range > 2 && !u.boss ? { kind: 'circle', x: t.x, y: t.y, r: 2.2 } : { kind: 'circle', x: u.x, y: u.y, r: D.ENEMIES[u.key].freeze ? 5 : u.boss ? 4 : 3.2 };
      else { const L = Math.max(0.01, this.dist(u, t)); w.shape = { kind: 'line', x: u.x, y: u.y, dx: (t.x - u.x) / L, dy: (t.y - u.y) / L, len: u.key === 'sentinel' ? 6 : 3.2, w: 0.8 }; }
    } else { w.dur = 0.42 * Math.sqrt(100 / Math.max(60, u.spd)); if (wayOf(u) === 'slam') { w.slow = true; w.dur *= WAY.slam.dur; } }
    w.t = w.dur; u.wind = w; u.action = 'windup'; u.face = t.x < u.x ? -1 : 1;
    this.emit({ type: 'windup', id: u.id, to: t.id, heavy: w.heavy, dur: w.dur, shape: w.shape, name: heavy ? sk.name : '' });
    if (!heavy) this.readAttack(t, u, w);
  };
  // ---------- 第97版: 敵ごとの戦い方（data.js の ENEMIES の way） ----------
  //   pack 狼: 群れで囲み、背後へ回りこむ / blink ゴースト: 消えて背後に出る / slam 巨人: 遅いが重い。防がないと吹き飛ぶ / ward 兵士: 盾を構え、正面からの攻撃が通りにくい
  //   swoop 飛ぶもの: 離れて回り、急降下して斬り、また離れる / kite 術師: 近づかれると下がる / hop ゴブリン: 斬っては跳びのく / duel 堕ちた勇者: 英雄のように足を使う
  const WAY = { slam: { dur: 2, hit: 1.45, gap: 1.2, rec: 0.75 }, ward: { t: 1.5, cd: 4.5, pass: 0.6 }, blink: { cd: 6, t: 0.5 }, back: 0.65 };
  const wayOf = (u) => (u.side === 'enemy' ? D.ENEMIES[u.key].way || '' : '');
  /** 攻撃の合間の動き。動いたら true */
  P.wayMove = function (u, t, d) {
    const w = wayOf(u);
    if (!w || u.raid || this.fort || this.fenceGrid || u.thief || u.rushing) return false;
    const a0 = Math.atan2(u.y - t.y, u.x - t.x), sg = this.rng() < 0.5 ? 1 : -1, go = (dash) => { if (!dash) return false; u.dash = dash; u.action = 'step'; this.summary.foeSteps++; return true; };
    const ready = (sec) => { if ((u.wayCd || 0) > 0) return false; u.wayCd = sec * (0.8 + this.rng() * 0.4); return true; };
    if (w === 'blink') {
      if (d > 5 || u.range > 2 || u.atkT > 0.5 || !ready(WAY.blink.cd)) return false;
      u.fadeT = WAY.blink.t; u.fadeTo = t; this.summary.blinks++; this.emit({ type: 'vanish', id: u.id }); return true;
    }
    if (w === 'kite') {
      if (d > 2.3 || !ready(3.2)) return false;
      for (const da of [0, 0.7 * sg, -0.7 * sg, 1.4 * sg]) { const x = u.x + Math.cos(a0 + da) * 1.6, y = u.y + Math.sin(a0 + da) * 1.6; if (this.roomAt(u, x, y) && this.flatLine(u, x, y)) return go(this.footDash(u, x, y, 4.6, { kind: 'away' })); }
      return false;
    }
    // 急降下: 少し離れた所から、一気に飛びこむ
    if (w === 'swoop' && d > 1.2 && d < 4 && u.atkT <= 0.3 && !(u.airT > 0) && ready(1.6)) {
      const g = this.circleTo(u, t, a0, 0.95, 7.5, { kind: 'dive', hit: t }); if (!g) return false;
      this.summary.dives++; this.emit({ type: 'dive', id: u.id, to: t.id }); return go(g);
    }
    if (d > u.range + 0.2) return false;
    if (u.atkT < 0.35) return false;
    if (w === 'pack' && ready(0.8)) {
      const m = this.aliveEnemies().filter(e => e.target === t && wayOf(e) === 'pack' && this.dist(e, t) < 3), k = m.indexOf(u), [fx, fy] = this.facingOf(t), f = Math.atan2(fy, fx);
      const goal = m.length > 1 ? f + Math.PI + (k / m.length) * Math.PI * 2 : a0 + 0.9 * sg, off = Math.atan2(Math.sin(goal - a0), Math.cos(goal - a0));
      return Math.abs(off) > 0.4 && go(this.circleTo(u, t, a0 + between(off, -1.3, 1.3), Math.min(1.15, u.range - 0.15), 3.6));
    }
    if (w === 'duel' && ready(0.9)) return go(this.circleTo(u, t, a0 + 1.1 * sg, Math.min(1.15, u.range - 0.15), 4.2));
    return false;
  };
  /** 攻撃を終えたあとの動き */
  P.wayAfter = function (u, t) {
    const w = wayOf(u); if (!w || !t.alive || u.raid || this.fort || this.fenceGrid) return;
    if (w === 'ward' && !(u.wardCd > 0) && this.rng() < 0.7) { u.wardT = WAY.ward.t; u.wardCd = WAY.ward.cd; this.emit({ type: 'ward', id: u.id }); }
    if ((w === 'hop' && this.rng() < 0.6) || w === 'swoop') {
      const a = Math.atan2(u.y - t.y, u.x - t.x), L = w === 'hop' ? 1.3 : 1.9, sg = this.rng() < 0.5 ? 1 : -1;
      for (const da of [0.5 * sg, -0.5 * sg, 1.1 * sg, -1.1 * sg]) { const x = u.x + Math.cos(a + da) * L, y = u.y + Math.sin(a + da) * L; if (this.roomAt(u, x, y) && this.flatLine(u, x, y)) { u.leap = this.footDash(u, x, y, w === 'hop' ? 4.4 : 5.5, { kind: 'away' }); u.airT = w === 'swoop' ? 0.7 + this.rng() * 0.6 : 0.35; this.summary.foeSteps++; return; } }
    }
  };
  /** 消えているあいだ。終わったら、狙った英雄の背後に現れて構える */
  P.fadeStep = function (u, dt) {
    u.fadeT -= dt; u.action = 'fade'; if (u.fadeT > 0) return;
    const t = u.fadeTo && u.fadeTo.alive ? u.fadeTo : null; u.fadeT = 0; u.fadeTo = null;
    if (t) {
      const [fx, fy] = this.facingOf(t), b = Math.atan2(-fy, -fx);
      for (const da of [0, 0.5, -0.5, 1, -1]) { const x = t.x + Math.cos(b + da), y = t.y + Math.sin(b + da); if (this.roomAt(u, x, y) && this.flatLine(t, x, y)) { u.x = x; u.y = y; u.path = null; u.snuck = true; break; } }
    }
    this.emit({ type: 'appear', id: u.id });
    if (t && this.dist(u, t) <= u.range + 0.2) this.windUp(u, t, false);
    u.snuck = false;
  };
  /** ふつうの攻撃を、狙われた英雄が見て受け方を決める */
  P.readAttack = function (h, e, w) {
    if (!h.alive || h.slackT > 0 || (h.dash && !h.dash.foot)) return;
    if (h.guardT > 0) { w.react = 'guard'; return; }
    if ((h.reactCd || 0) > 0) return;
    const G = (h.armed === false ? null : STYLE[h.weapon]) || BARE, k = h.fear > 0 ? 0.5 : 1, R = reactOf(h), more = (n) => (R.apt[n] === 2 ? 0.05 : 0);   // 得意な動きは、合わない武器でも少し出る
    let dodge = (G.dodge + more('dodge')) * R.dodge * k * (h.pers === 'careful' ? 1.25 : h.pers === 'brave' ? 0.8 : 1) + (h.evade || 0) * Math.min(1, D.REACT_APT[R.apt.dodge]), parry = (G.parry + more('parry')) * R.parry * k * (h.pers === 'brave' ? 1.4 : 1) * (e.range > 2 ? 0 : 1), guard = (G.guard + more('guard')) * R.guard * k;
    if (w.slow) { guard += parry; parry = 0; dodge *= 1.25; }                          // 第97版: 重い一撃は、はじけない。遅いので、よけやすい
    const from = wayOf(e); if ((from === 'pack' || from === 'blink') && (e.snuck || this.isBehind(e, h))) {      // 消えて現れた直後は、英雄はまだ振り向けていない
      dodge *= WAY.back; parry *= WAY.back; guard *= WAY.back; }   // 背後からは受けにくい
    const sum = dodge + parry + guard; if (sum > 0.92) { const c = 0.92 / sum; dodge *= c; parry *= c; guard *= c; }   // どんな達人でも、たまには受けそこねる
    let r = this.rng();
    if (h.chant) dodge = parry = 0;                                                     // 第113版: 唱えているあいだは動かない（受け止めることはある）
    if ((r -= dodge) < 0) { w.react = 'dodge'; h.reactCd = 1.6; }
    else if ((r -= parry) < 0) { w.react = 'parry'; h.reactCd = 2.2; }
    else if ((r -= guard) < 0) { w.react = 'guard'; h.reactCd = 0.6; }
  };
  /** 横（遠くから戦う英雄は後ろ）へ、すばやく一歩。よけられる場所がなければ受け止める */
  P.sidestep = function (h, e, w) {
    const dx = h.x - e.x, dy = h.y - e.y, L = Math.hypot(dx, dy) || 1, sg = this.rng() < 0.5 ? 1 : -1, ux = dx / L, uy = dy / L;
    const C = [[-uy * sg, ux * sg], [uy * sg, -ux * sg], [ux, uy]];
    if (h.range > 2) C.unshift(C.pop());
    for (const [cx, cy] of C) { const x = h.x + cx * 0.95, y = h.y + cy * 0.95; if (this.freeLine(h, x, y)) { h.dash = { x, y, sp: 5.2, t: 0.35 }; h.action = 'dodge'; return; } }
    w.react = 'guard';
  };
  P.windStep = function (u, dt) {
    const w = u.wind;
    w.t -= dt; u.action = 'windup';
    if (!w.heavy && w.react === 'dodge' && !w.moved && w.t <= 0.18 && w.target.alive) { w.moved = true; this.sidestep(w.target, u, w); }
    if (w.t > 0) return;
    u.wind = null; u.action = 'attack';
    u.atkT = Math.max(0.3, 1.7 * CD * 100 / u.spd * (w.slow ? WAY.slam.gap : 1) - w.dur);
    if (w.heavy) this.strikeHeavy(u, w); else { this.strikeLight(u, w); this.wayAfter(u, w.target); }
    const tpl = D.ENEMIES[u.key];
    if (tpl.enrage) { u.baseAtk = u.baseAtk || u.atk; u.atk = Math.round(u.atk + u.baseAtk * tpl.enrage); u.rage = (u.rage || 0) + 1; }
  };
  P.strikeOne = function (u, t, react) {
    if (wayOf(u) === 'slam') {                                                         // 第97版: 重い一撃。防いでも響き、まともに受けると吹き飛ぶ
      u.recT = WAY.slam.rec; const g = react === 'guard'; t.face = u.x < t.x ? -1 : 1;
      this.emit({ type: 'slam', id: u.id, to: t.id }); this.damage(u, t, HIT.light * WAY.slam.hit * (g ? blockMul(t) : 1), false, false, 'attack', g ? 'guard' : 'open');
      if (g) { this.summary.guarded++; this.emit({ type: 'guard', id: t.id, from: u.id, heavy: true }); return; }
      if (!t.alive) return;
      const L = this.dist(t, u) || 1, x = t.x + (t.x - u.x) / L * 0.8, y = t.y + (t.y - u.y) / L * 0.8;
      if (this.freeLine(t, x, y)) { t.x = x; t.y = y; t.path = null; t.dash = null; }
      t.atkT = Math.max(t.atkT, 0) + 0.35; this.emit({ type: 'knock', id: t.id, from: u.id }); return;
    }
    if (react === 'guard') { t.face = u.x < t.x ? -1 : 1; this.summary.guarded++; this.damage(u, t, HIT.light * blockMul(t), false, false, 'attack', 'guard'); this.emit({ type: 'guard', id: t.id, from: u.id }); }
    else this.damage(u, t, HIT.light * (D.ENEMIES[u.key].freeze ? 1.65 : 1), false, false, 'attack', 'open');   // 凍らせるボスは、受けそこねると重い
  };
  P.strikeLight = function (u, w) {
    const t = w.target, tpl = D.ENEMIES[u.key];
    u.recT = 0.28;
    if (!t.alive || (w.react !== 'dodge' && this.dist(u, t) > u.range + 1.1)) { this.emit({ type: 'whiff', id: u.id }); return; }
    if (w.react === 'dodge') { this.summary.dodged++; this.emit({ type: 'dodge', id: t.id, from: u.id }); u.recT = 0.55; }
    else if (w.react === 'parry') {
      this.summary.parried++;
      t.face = u.x < t.x ? -1 : 1; t.atkT = Math.min(t.atkT, 0.35);           // はじいたら、すぐ反撃（はじいた姿が見えるだけの間をおく）
      u.recT = 0; u.stunT = u.boss ? 0.6 : 1.1; u.atkT += 0.4;
      this.emit({ type: 'parry', id: t.id, from: u.id });
      this.tryFollow(t, u);
    } else this.strikeOne(u, t, w.react);
    if (tpl.double) { const t2 = this.aliveHeroes().find(h => h !== t && this.dist(h, u) < 2.2); if (t2) this.strikeOne(u, t2, t2.guardT > 0 ? 'guard' : null); }
  };
  P.strikeHeavy = function (u, w) {
    const tpl = D.ENEMIES[u.key], sk = u.skill, s = w.shape, cx = s.kind === 'circle' ? s.x : s.x + s.dx * 1.6, cy = s.kind === 'circle' ? s.y : s.y + s.dy * 1.6;
    const hv = HIT.heavy * (tpl.freeze ? 2.1 : 1);                                   // 凍らせるボスは、前は全員の手が止まった。範囲の中だけになったぶん、重くする
    u.recT = u.boss ? 0.9 : 1.1;
    this.emit({ type: 'skill', from: u.id, to: w.target.id, name: sk.name, skill: sk.type, x: cx, y: cy, enemy: true });
    let n = 0;
    for (const h of this.aliveHeroes()) {
      const sn = w.seen[h.id];
      if (!this.inShape(s, h.x, h.y)) { if (sn && sn.act === 'dodge') { this.summary.dodged++; this.emit({ type: 'dodge', id: h.id, from: u.id, heavy: true }); } continue; }
      n++;
      if ((sn && sn.act === 'guard') || h.guardT > 0) { this.summary.guarded++; this.damage(u, h, sk.mult * hv * (h.weapon === 'shield' ? HIT.shield : HIT.brace), false, false, 'skill', 'guard'); this.emit({ type: 'guard', id: h.id, from: u.id, heavy: true }); }
      else {
        this.damage(u, h, sk.mult * hv, false, false, 'skill', 'open');
        if (h.alive) {                                                                 // まともに受けると、よろめいて下がる
          const dx = h.x - (s.kind === 'circle' && s.r < 3 ? u.x : s.x), dy = h.y - (s.kind === 'circle' && s.r < 3 ? u.y : s.y), L = Math.hypot(dx, dy) || 1, nx = h.x + dx / L * 0.7, ny = h.y + dy / L * 0.7;
          if (this.freeLine(h, nx, ny)) { h.x = nx; h.y = ny; h.path = null; }
          h.atkT = Math.max(h.atkT, 0) + 0.5;
          this.chantBreak(h); this.emit({ type: 'knock', id: h.id, from: u.id });
        }
      }
      if (tpl.freeze && h.alive) h.atkT += tpl.freeze / 200;
    }
    if (!n) this.emit({ type: 'whiff', id: u.id, heavy: true });
    else if (tpl.freeze) { this.note(D.STATUS.cold.msg.replace('{n}', '英雄たち'), 'cold'); this.emit({ type: 'freeze' }); }
    if (tpl.summon && this.aliveEnemies().filter(e => e.camp === u.camp).length < tpl.summonMax + 1) {
      const sp = this.spawnEnemy(tpl.summon, u.x, u.y, u.camp);
      sp.summoned = true;
      if (u.camp) u.camp.units.push(sp);
      sp.target = w.target;
      this.emit({ type: 'spawn', ids: [sp.id] });
      this.note(`${sp.name}が呼び出された`, 'warn');
      this.emit({ type: 'summoned', id: sp.id });
    }
  };
  /** 大技の範囲の中にいる英雄: 気づいたら外へ走る。間に合わなければ構えて耐える。よけたあとは、技が終わるまで外で待つ */
  P.reactHeavy = function (u) {
    for (const e of this.heavies) {
      const w = e.wind;
      if (!w || !e.alive) continue;
      let sn = w.seen[u.id];
      if (!sn) {
        if (!this.inShape(w.shape, u.x, u.y, 0.15)) continue;
        const R = reactOf(u), top = Math.max(R.apt.guard, R.apt.dodge);
        const p = ((0.36 + 0.48 * Math.max(R.base.guard, R.base.dodge)) * [0.68, 1, 1.12][top] + (u.evade || 0) + (u.pers === 'careful' ? 0.12 : u.pers === 'brave' ? -0.1 : 0)) * (u.slackT > 0 || u.fear > 0 ? 0.4 : 1);
        const act = this.rng() < p ? (this.rng() < guardLean(u) ? 'guard' : 'dodge') : 'none';
        sn = w.seen[u.id] = { act, at: this.time + 0.18 + this.rng() * 0.3 };
      }
      if (sn.act === 'none' || this.time < sn.at) continue;
      if (sn.act === 'dodge' && !sn.go) {
        sn.go = true;
        const to = this.escapeFrom(u, w);
        if (to) { u.dash = { x: to.x, y: to.y, sp: 5.4, t: 1.2 }; u.slackT = 0; u.path = null; u.action = 'dodge'; return true; }
        sn.act = 'guard';
      }
      if (sn.act === 'guard') { u.action = 'guard'; u.face = e.x < u.x ? -1 : 1; u.bracing = 0.2; return true; }
      u.action = 'wait'; this.fightIfInRange(u); return true;                           // 範囲の外で待つ（届くなら攻撃する）
    }
    return false;
  };
  P.escapeFrom = function (u, w) {
    const s = w.shape, reach = Math.max(0, w.t - 0.05) * 5.4, C = [];
    if (s.kind === 'circle') {
      const dx = u.x - s.x, dy = u.y - s.y, a0 = Math.hypot(dx, dy) > 0.15 ? Math.atan2(dy, dx) : this.rng() * 6.28;
      for (const da of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) C.push([s.x + Math.cos(a0 + da) * (s.r + 0.45), s.y + Math.sin(a0 + da) * (s.r + 0.45)]);
    } else {
      const px = u.x - s.x, py = u.y - s.y, a = px * s.dx + py * s.dy, b = px * -s.dy + py * s.dx, sg = b >= 0 ? 1 : -1;
      for (const k of [sg, -sg]) C.push([s.x + s.dx * a - s.dy * k * (s.w + 0.45), s.y + s.dy * a + s.dx * k * (s.w + 0.45)]);
      C.push([s.x + s.dx * (s.len + 0.45) - s.dy * b, s.y + s.dy * (s.len + 0.45) + s.dx * b]);
    }
    for (const [x, y] of C) if (Math.hypot(x - u.x, y - u.y) <= reach && this.freeLine(u, x, y)) return { x, y };
    return null;
  };
  /** 命令「よけろ」: 大技の範囲にいて、まだよけようとしていない英雄がいるときだけ使える */
  P.dodgeNeeded = function () {
    if (this.state !== 'running' || !this.heavies || !this.heavies.length || (this.dodgeCd || 0) > 0) return [];
    return this.aliveHeroes().filter(h => !h.dash && this.heavies.some(e => e.alive && e.wind && e.wind.t > 0.3 && this.inShape(e.wind.shape, h.x, h.y) && !(e.wind.seen[h.id] && e.wind.seen[h.id].act === 'dodge')));
  };
  P.orderDodge = function () {
    const L = this.dodgeNeeded();
    if (!L.length) return { ok: false };
    this.dodgeCd = 6; this.summary.commands++;
    let n = 0;
    for (const h of L) {
      if (this.rng() < disobeyChance(h.trust)) { this.summary.disobeyed++; this.note(`${h.name}は命令に従わなかった`, 'slack', h); continue; }
      this.summary.obeyed++; n++; this.chantBreak(h);
      for (const e of this.heavies) if (e.wind && this.inShape(e.wind.shape, h.x, h.y)) e.wind.seen[h.id] = { act: 'dodge', at: this.time };
    }
    return { ok: true, moved: n };
  };
  P.damage = function (a, t, mult, forceCrit, noCounter, kind, how) {
    if (t.shadow || (t.combo && t.combo.t > t.combo.M.up - 0.05 && t.combo.t < t.combo.M.fin + 0.1)) { this.emit({ type: 'hit', from: a.id, to: t.id, amount: 0, miss: true, kind: kind || 'attack' }); return { from: a.id, to: t.id, amount: 0, miss: true, dead: false }; }   // 第102版: 影の中には当たらない
    const T0 = this.tactics;
    // 第40版: かばう（戦士は、HP の低い仲間への攻撃を前に出て受け止める）
    if (a.side === 'enemy' && t.side === 'hero' && t.hp / t.maxHp < 0.35 && !noCounter) {
      const g = this.heroes.find(h => h.alive && h !== t && h.cls === 'warrior' && (h.coverT || 0) <= 0 && h.hp / h.maxHp > 0.45 && this.dist(h, t) < 2.4);
      if (g) {
        g.coverT = 4;
        const p = this.freeNear(Math.round((t.x + a.x) / 2), Math.round((t.y + a.y) / 2));
        if (this.dist(p, t) < 2) { g.x = p.x; g.y = p.y; }
        this.emit({ type: 'cover', id: g.id, ally: t.id });
        if (this.rng() < 0.5) this.note(`${g.name}が${t.name}をかばった`, 'order', g);
        t = g; mult *= 0.55;
      }
    }
    if (!forceCrit && !how && t.evade > 0 && this.rng() < t.evade) {          // 敏捷が高いと、よける
      this.emit({ type: 'hit', from: a.id, to: t.id, amount: 0, miss: true, kind: kind || 'attack' });
      // 第40版: 回避ステップ（攻撃の向きと直角に一歩よける）
      if (t.side === 'hero') {
        const dx = t.x - a.x, dy = t.y - a.y, L = Math.hypot(dx, dy) || 1, sgn = this.rng() < 0.5 ? 1 : -1;
        const nx = t.x - dy / L * 0.55 * sgn, ny = t.y + dx / L * 0.55 * sgn;
        if (passable(this.tileAt(nx, ny)) && canMove(this.map, t.x, t.y, nx, ny)) { t.x = nx; t.y = ny; }
        this.emit({ type: 'dodge', id: t.id });
      }
      return { from: a.id, to: t.id, amount: 0, miss: true, dead: false };
    }
    if (a.chargeBonus) { mult *= a.chargeBonus; a.chargeBonus = 0; }          // 第40版: 突撃・突進の最初の一撃
    if (a.comboBonus) { mult *= a.comboBonus; a.comboBonus = 0; }             // 第95版: 挟み撃ち・追い打ちの一撃
    const back = a.side === 'hero' && t.side === 'enemy' && melee(a) && kind !== 'counter' && this.isBehind(a, t);
    if (back) { mult *= HIT.back; this.summary.backs++; }
    if (t.wardT > 0 && a.side === 'hero' && kind !== 'counter') {                       // 第97版: 盾を構えた兵士は、正面からの攻撃が通りにくい。背後からなら崩れる
      if (this.isBehind(a, t)) t.wardT = 0; else { mult *= WAY.ward.pass; this.summary.warded++; this.emit({ type: 'warded', id: t.id, from: a.id }); }
    }
    if (t.fadeT > 0) mult *= 0.5;
    if (a.ambushBonus) { mult *= a.ambushBonus; a.ambushBonus = 0; }          // 第40版: 待ち伏せの奇襲
    const fearMul = D.STATUS.fear.mult;
    let atkMul = (a.side === 'hero' ? STANCE[T0.stance].atk : 1) * (a.atkUpT > 0 ? 1.25 : 1) * (a.fear > 0 ? fearMul : 1);
    const defMul = (t.side === 'hero' ? STANCE[T0.stance].def : 1) * (t.guardT > 0 && how !== 'guard' ? 2 : 1) * (t.defUpT > 0 ? 1.35 : 1) * (t.fear > 0 ? fearMul : 1);
    if (elev(this.map, a.x, a.y) > elev(this.map, t.x, t.y)) atkMul *= 1.2;      // 高台から（第80版: 段の高さも）
    let dmg = a.atk * atkMul * mult * 50 / (50 + t.def * defMul) * (0.9 + 0.2 * this.rng());
    if (this.tileAt(t.x, t.y) === T.BUSH) dmg *= 0.75;                                              // 草むらに隠れている
    if (this.abyss && a.side === 'hero' && t.side === 'enemy') dmg *= Math.min(1, D.ABYSS.ward * (a.abyssPow || 1));   // 第16版: 滅びの領域の敵は、ふつうの力では傷つきにくい
    const crit = !!forceCrit || (how !== 'guard' && this.rng() < a.crit);
    if (crit) dmg *= 1.5;
    if (t.side === 'enemy' && (t.stunT > 0 || t.recT > 0.4)) dmg *= HIT.open;                   // 第92版: 大きな隙・ひるんでいる敵には、よく効く
    let amount = Math.max(1, Math.round(dmg));
    const res = { from: a.id, to: t.id, amount, crit, dead: false, kind: kind || 'attack', guard: how === 'guard', back };
    if (t.shield > 0) { const ab = Math.min(t.shield, amount); t.shield -= ab; amount -= ab; res.shield = ab; res.amount = amount; if (t.shield === 0) res.shieldBroken = true; }
    t.hp = Math.max(t.air && t.air.hold ? 1 : 0, t.hp - amount);                                // 第115版: 宙にいるあいだは倒れない（とどめは召喚）
    if (t.hp === 0 && t.side === 'hero' && t.undying > 0 && !t.undyingUsed && this.rng() < t.undying) { t.hp = 1; t.undyingUsed = true; res.undying = true; this.summary.undying++; }
    if (a.side === 'hero') { a.stats.dmg += amount; a.stats.hits++; }
    if (t.side === 'hero') t.stats.taken += amount;
    if (t.side === 'enemy' && !t.target && a.alive) t.target = a;
    this.emit(Object.assign({ type: 'hit' }, res));
    if (t.hp === 0) { res.dead = true; this.kill(t, a); }
    if (a.side === 'hero' && a.drain > 0 && a.alive && amount > 0) { const hh = Math.min(a.maxHp - a.hp, Math.round(amount * a.drain)); if (hh > 0) a.hp += hh; }
    if (a.side === 'enemy' && t.side === 'hero' && t.alive && amount > 0) {
      const tpl = D.ENEMIES[a.key];
      if ((tpl.bleed && this.rng() < tpl.bleed) || (crit && this.rng() < 0.5)) this.inflict(t, 'bleed');
      if (tpl.fear && this.rng() < tpl.fear) this.inflict(t, 'fear');
    }
    if (!noCounter && t.side === 'hero' && t.alive && t.counter > 0 && a.alive && this.dist(a, t) < 2 && this.rng() < t.counter) this.damage(t, a, 0.6, false, true, 'counter');
    return res;
  };
  P.kill = function (t, by) {
    if (!t.alive) return;
    t.alive = false;
    t.action = 'down'; if (t.combo) this.comboEnd(t);                                              // 第115版: 技の途中で倒れたら、宙の敵を放す
    if (by && by.side === 'hero' && by !== t) by.stats.kills++;
    if (by && by.side === 'hero' && by !== t && by.alive && t.side === 'enemy') this.tryInspire(by, t);
    // 第39版: Lv10 の術は、極限の戦い（HP3割以下・ボス）で敵を倒すと覚醒することがある
    if (by && by.side === 'hero' && by.alive && t.side === 'enemy' && by.art && by.artLv >= D.SKILL_MAX_LV && !by.artTop && !by.awoke['a'] && (by.hp / by.maxHp < 0.3 || t.boss) && this.rng() < D.SKILL_AWAKEN.art) {
      by.awoke['a'] = true;
      this.awakenings.push({ heroId: by.heroId, kind: 'art', art: by.art });
      this.note(`${by.name}の${D.ARTS[by.art].name}が、極限の中で覚醒した`, 'inspire', by);
      this.emit({ type: 'skillAwaken', unit: by.id, name: D.ARTS[by.art].name });
    }
    if (t.side === 'hero') this.lastHeroDeath = this.time;
    // 第54版: 魔物は素材を落とす（ボスは必ず 2 つ。呼ばれた手下は落としにくい）
    if (t.side === 'enemy' && !this.trial) {
      const mk = D.ENEMY_DROPS[t.key];
      const n = !mk ? 0 : t.boss ? 2 : this.rng() < D.DROP_RATE * (t.summoned ? 0.3 : 1) ? 1 : 0;
      if (n) { this.drops[mk] = (this.drops[mk] || 0) + n; this.emit({ type: 'drop', id: t.id, mat: mk, n }); }
    }
    this.emit({ type: 'death', id: t.id, side: t.side, by: by ? by.id : null });
    if (t.side === 'hero') {
      this.summary.deaths++;
      this.note(`${t.name}が倒れた`, 'down', t);
      this.emit({ type: 'status', id: t.id, status: 'down' });
      this.fearOnDeath(t);
    } else if (t.camp && t.camp.units.every(u => !u.alive) && !t.camp.cleared) {
      t.camp.cleared = true;
      this.emit({ type: 'camp', camp: t.camp.id });
      if (this.region && !t.camp.raid) { const old = this.outposts.find(o => o.id === t.camp.id); if (old) { old.lost = false; old.hp = old.maxHp; this.note(`「${old.name}」の拠点を取り返した`, 'mission'); this.emit({ type: 'outpost', id: old.id }); } else this.addOutpost(t.camp, (this.region.builds || {})[t.camp.id]); }
      if (this.mission.kind === 'hunt') this.note(`魔物の巣を潰した（${this.camps.filter(c => c.cleared).length}/${this.camps.length}）`, 'mission');
    }
  };
  /** 技を閃く（極限ほど閃きやすい。1回の戦いで1人1つまで） */
  P.tryInspire = function (u, victim) {
    if (u.inspired || !u.techPool || !u.techPool.length) return;
    const near = this.aliveEnemies().filter(e => this.dist(e, u) < 1.9).length + 1;
    const conds = [];
    if (u.hp / u.maxHp <= 0.25) conds.push('desperate');
    if (this.time - this.lastHeroDeath < 6) conds.push('avenge');
    if (victim.boss) conds.push('boss');
    if (near >= 3) conds.push('surrounded');
    conds.push('kill');
    const cond = conds.sort((a, b) => D.INSPIRE[b] - D.INSPIRE[a])[0];
    if (this.rng() >= D.INSPIRE[cond]) return;
    const pool = u.techPool;
    const mate = ((D.TECHS[D.fusionOf(u.heroId)] || {}).from || []).find(k => pool.includes(k));   // 第94版: 合成のもとになる技を先に閃く
    const id = pool.includes(u.signature) ? u.signature : mate || pool[Math.floor(this.rng() * pool.length)];
    u.inspired = id;
    u.techPool = pool.filter(x => x !== id);
    const tech = Object.assign({ id }, D.TECHS[id]);
    u.skills.push(tech);
    if (!u.skill) { u.skill = tech; u.skillIdx = u.skills.length - 1; }
    u.skillT = Math.min(u.skillT, 0.5);
    this.learned.push({ heroId: u.heroId, tech: id, cond });
    this.note(`${u.name}が閃いた。技「${tech.name}」を覚えた（${D.INSPIRE_NAMES[cond]}）`, 'inspire', u);
    this.emit({ type: 'inspire', unit: u.id, tech: id, cond });
  };
  P.heal = function (a, t, mult, tech) {
    const raw = Math.round(a.atk * mult * (a.healMul || 1) * (0.9 + 0.2 * this.rng()));
    const amount = Math.min(t.maxHp - t.hp, raw);
    t.hp += amount;
    this.summary.healed += amount;
    if (a.stats) a.stats.heal += amount;
    if (amount > 0) this.emit({ type: 'hit', from: a.id, to: t.id, amount, heal: true, kind: 'heal', tech });
    return amount;
  };

  // ---------- 命令・提案 ----------
  P.canCommand = function () { return this.state === 'running' && this.cmdCharge >= this.cmdCost; };
  /** type: target / skill / guard / move / flee。arg: 敵の id、または {x, y} */
  P.command = function (unitId, type, arg) {
    const u = this.heroes.find(h => h.id === unitId);
    if (!u || !u.alive) return { ok: false, reason: 'unit' };
    if (!this.canCommand()) return { ok: false, reason: 'charge' };
    if (type === 'skill' && u.skillT > 0) return { ok: false, reason: 'cd' };
    if (type === 'target' && !this.enemies.some(e => e.id === arg && e.alive)) return { ok: false, reason: 'target' };
    if (type === 'move' && (!arg || !passable(this.tileAt(arg.x, arg.y)))) return { ok: false, reason: 'tile' };
    if (!D.ORDERS[type]) return { ok: false, reason: 'type' };
    this.cmdCharge = 0;
    this.summary.commands++;
    if (this.rng() < disobeyChance(u.trust)) {
      this.summary.disobeyed++;
      const text = `${u.name}は命令に従わなかった`;
      this.note(text, 'slack', u);
      return { ok: true, obeyed: false, unit: u.id, text };
    }
    this.summary.obeyed++;
    u.order = { type, arg, until: this.time + (type === 'move' ? 25 : type === 'flee' ? 6 : 12) };
    u.slackT = 0;
    if (type === 'guard') u.guardT = 5;
    if (type === 'move' || type === 'flee') u.path = null;
    const text = `${u.name}が命令「${D.ORDERS[type].name}」に従う`;
    this.note(text, 'sys', u);
    return { ok: true, obeyed: true, unit: u.id, text };
  };
  /** 指示モード: 生きている英雄全員を (x, y) へ（英雄ごとに従うかが決まる） */
  P.partyMove = function (x, y) {
    if (!this.canCommand()) return { ok: false, reason: 'charge' };
    if (!passable(this.tileAt(x, y))) return { ok: false, reason: 'tile' };
    this.cmdCharge = 0;
    this.summary.commands++;
    let n = 0, i = 0;
    for (const u of this.aliveHeroes()) {
      if (this.rng() < disobeyChance(u.trust)) { this.summary.disobeyed++; continue; }
      const p = this.freeNear(Math.round(x) + (i % 2), Math.round(y) + (Math.floor(i / 2) % 2));
      u.order = { type: 'move', arg: p, until: this.time + 25 }; u.path = null; u.slackT = 0; n++; i++;
    }
    this.note(`マスターの指示: ${n}人が移動`, 'sys');
    return { ok: true, moved: n };
  };
  P.maybePropose = function (u) {
    if (this.proposal || !u.alive || this.state !== 'running' || this.rng() > 0.05) return null;
    const allies = this.aliveHeroes();
    const bossNear = this.aliveEnemies().some(e => e.boss && this.dist(e, u) < 9);
    let kind = null;
    if (!this.proposed.retreat && this.tactics.retreat === 'never' && (u.pers === 'careful' || u.pers === 'caring') && (this.summary.deaths > 0 || allies.some(a => a.hp / a.maxHp < 0.25))) kind = 'retreat';
    else if (!this.proposed.defend && this.tactics.stance !== 'defend' && u.pers !== 'brave' && u.hp / u.maxHp < 0.45) kind = 'defend';
    else if (!this.proposed.focus && bossNear && (u.pers === 'brave' || u.pers === 'loyal')) kind = 'focus';
    if (!kind) return null;
    this.proposed[kind] = true;
    this.proposal = { kind, unit: u.id, heroId: u.heroId, expires: this.time + 12 };
    this.emit({ type: 'proposal', proposal: this.proposal });
    return this.proposal;
  };
  /** 第52版: 気配察知の英雄が、とても強い敵（ひとりでパーティー全員ぶんより強い）の気配に気づくと、マスターに撤退を勧める（1回の戦いで1度まで） */
  const SENSE_THREAT = 1.8, SENSE_RANGE = 11;
  P.threatOf = function (e) {
    const pp = this.aliveHeroes().reduce((a, h) => a + h.maxHp * h.atk, 0);
    return pp > 0 ? e.maxHp * e.atk / pp : 0;
  };
  P.checkSense = function () {
    if (this.proposed.sense || this.state !== 'running') return;
    const seers = this.aliveHeroes().filter(h => h.sense > 0);
    if (!seers.length) return;
    for (const e of this.aliveEnemies()) {
      if (e.sensed) continue;
      const h = seers.find(q => this.dist(q, e) < SENSE_RANGE);
      if (!h || this.threatOf(e) < SENSE_THREAT) continue;
      if (this.proposal) return;                       // ほかの提案に答えるのを待つ
      e.sensed = true;
      if (this.rng() >= h.sense) continue;
      this.proposed.sense = true;
      this.proposal = { kind: 'sense', unit: h.id, heroId: h.heroId, enemy: e.name, enemyId: e.id, expires: this.time + 15 };
      this.note(`${h.name}が「${e.name}」の強い気配に気づいた。撤退を勧めている`, 'sense', h);
      this.emit({ type: 'proposal', proposal: this.proposal });
      return;
    }
  };
  P.answerProposal = function (accept) {
    const p = this.proposal;
    if (!p || this.state !== 'running') return { ok: false };
    this.proposal = null;
    const u = this.unitById(p.unit);
    const d = accept ? 2 : -1;
    u.trust = Math.max(0, Math.min(100, u.trust + d));
    this.trustDelta[u.heroId] = (this.trustDelta[u.heroId] || 0) + d;
    if (!accept) return { ok: true, accepted: false, kind: p.kind };
    if (p.kind === 'retreat' || p.kind === 'sense') { if (this.region) this.returnHome(); else this.finish(false, 'retreat'); return { ok: true, accepted: true, kind: p.kind, ended: true }; }
    if (p.kind === 'defend') this.tactics.stance = 'defend';
    if (p.kind === 'focus') { const boss = this.aliveEnemies().find(e => e.boss); if (boss) for (const h of this.aliveHeroes()) h.order = { type: 'target', arg: boss.id, until: this.time + 15 }; }
    return { ok: true, accepted: true, kind: p.kind };
  };
  P.retreat = function () { if (this.state === 'running') this.finish(false, 'retreat'); };
  /** 第42版: 大地図から帰る（負けではない。見つけた物・潰した巣はそのまま持ち帰る） */
  P.returnHome = function () { if (this.state === 'running' && this.region) { this.note('英雄たちは待機室へ帰った', 'mission'); this.finish(true, 'return'); } };

  // ---------- 任務 ----------
  /** 手掛かりを調べ終えた */
  P.findClue = function (u, c) {
    if (c.found) return;
    c.found = true;
    if (c.npc) this.npc.met = true;
    const def = D.CLUES[c.kind];
    const hints = D.CLUE_HINTS[this.mission.kind];
    const hint = def.hint >= 3 ? D.missionDesc(this.mission.kind, this.mission.names) : hints[def.hint];
    const need = this.clueNeed || D.CLUE_NEED;
    this.mission.clues = Math.min(need, this.mission.clues + def.pts);
    const verb = def.verb.replace('{npc}', this.npc.name);
    this.emit({ type: 'clue', id: c.id, kind: c.kind, x: c.x, y: c.y, unit: u.id });
    if (this.mission.revealed) { this.note(`${u.name}が${verb}。${hint}`, 'clue', u); return; }
    if (this.mission.clues < need) this.note(`${u.name}が${verb}。${hint}（手掛かり ${this.mission.clues}/${need}）`, 'clue', u);
    else this.revealMission(u, `${verb}。${hint}`);
  };
  P.revealMission = function (by, how) {
    if (this.mission.revealed) return;
    this.mission.revealed = true;
    this.mission.clues = this.clueNeed || D.CLUE_NEED;
    const m = D.MISSIONS[this.mission.kind];
    this.note(`${by.name}が${how || '手掛かりをつなぎ合わせた'}。任務「${m.name}: ${D.missionDesc(this.mission.kind, this.mission.names)}」が判明`, 'mission', by);
    if (this.story) this.note(this.story.brief, 'story');
    this.emit({ type: 'mission', mission: this.mission });
    if (this.mission.kind === 'escort' && this.npc.met) this.npc.following = true;
    if (this.mission.kind === 'survive') { this.mission.surviveStarted = true; this.surviveSpawnT = 4; }
  };
  P.updateMission = function (dt) {
    const m = this.mission;
    if (m.exitOpen) return;
    let done = false;
    if (m.kind === 'hunt') done = this.camps.every(c => c.cleared);
    else if (m.kind === 'boss') done = this.enemies.filter(e => e.boss).every(e => !e.alive);
    else if (m.kind === 'relic') done = this.relics.filter(r => r.taken).length >= 3;
    else if (m.kind === 'escort') done = this.npc.following && this.dist(this.npc, this.map.exit) < 2.5;
    else if (m.kind === 'explore') done = m.exitFound;
    else if (m.kind === 'defend') { const r = this.updateDefense(dt); if (r === 'lost') { this.finish(false, 'lost'); return; } done = r === true; }
    else if (m.kind === 'rescue') done = this.spots.length > 0 && this.spots.every(sp => sp.done);
    else if (m.kind === 'purify') { this.updateAltars(dt); done = this.spots.length > 0 && this.spots.every(sp => sp.done); }
    else if (m.kind === 'elite' || m.kind === 'thief') {
      done = !this.target || !this.target.alive;
      if (done && this.target && m.kind === 'thief') this.note(`${this.target.name}を捕まえ、${m.names.item || '盗まれた物'}を取り返した`, 'mission');
      if (done && this.target && m.kind === 'elite') this.note(`「${this.target.name}」を倒した`, 'mission');
    }
    else if (m.kind === 'survive' && !m.surviveStarted && this.time > (m.revealed && !this.daily ? 25 : 150)) {   // 第49版: はじめから任務がわかる階は、少し進んだら大群が来る
      m.surviveStarted = true; this.surviveSpawnT = 4; this.note('魔物の大群が近づいてくる……', 'mission'); }
    else if (m.kind === 'survive' && m.surviveStarted) {
      m.surviveLeft -= dt;
      this.surviveSpawnT -= dt;
      if (this.surviveSpawnT <= 0 && m.surviveLeft > 8) {
        this.surviveSpawnT = this.abyss ? 18 : 14;   // 第16版: 81階から上は敵が強いぶん、湧く数と間隔をゆるめる
        const pool = D.ZONES[this.map.zone].pool;
        const near = this.aliveHeroes()[0];
        if (near) {
          const cx = near.x + (this.rng() < 0.5 ? -6 : 6), cy = near.y + (this.rng() < 0.5 ? -5 : 5);
          const ids = [];
          for (let i = 0; i < (this.abyss ? 3 : 2 + Math.floor(this.floorIndex / 30)); i++) {
            const pos = this.freeNear(Math.round(Math.max(1, Math.min(this.map.w - 2, cx))), Math.round(Math.max(1, Math.min(this.map.h - 2, cy))));
            const e = this.spawnEnemy(pool[Math.floor(this.rng() * pool.length)], pos.x, pos.y, null);
            e.target = near; ids.push(e.id);
          }
          this.emit({ type: 'spawn', ids });
          this.note('魔物が押し寄せてきた', 'mission');
        }
      }
      done = m.surviveLeft <= 0;
    }
    m.progress = m.kind === 'hunt' ? this.camps.filter(c => c.cleared).length : m.kind === 'relic' ? this.relics.filter(r => r.taken).length : (m.kind === 'rescue' || m.kind === 'purify') ? this.spots.filter(sp => sp.done).length : m.progress;
    if (done) {
      m.done = true; m.exitOpen = true; m.exitFound = true; m.exitAt = this.time;
      this.note(m.revealed ? '任務を果たした。転送が始まる' : '転送が始まる（気づかないうちに任務を果たしていた）', 'mission');
      this.emit({ type: 'exit' });
    }
  };

  /** 第50版: 砦の中や城壁の上にかかってしまった巣・NPC・手掛かりを、外へ移す */
  P.moveOutOfFort = function (placed) {
    const R = FORT_R + 1, map = this.map;
    const away = () => { const others = placed.concat([{ x: this.fort.cx, y: this.fort.cy }]); for (const gap of [5, 3, 1]) { const sp = placeAt(map, 0.12, 1, others, gap); if (sp && !this.inFort(sp, R)) return sp; } return null; };
    for (const c of this.camps) if (this.inFort(c, R)) { const sp = away(); if (!sp) continue; placed.push(sp); for (const u of c.units) { u.x = sp.x; u.y = sp.y; u.home = { x: sp.x, y: sp.y }; } c.x = sp.x; c.y = sp.y; }
    if (this.npc && this.inFort(this.npc, R)) { const sp = away(); if (sp) { placed.push(sp); for (const c of this.clues) if (c.npc) { c.x = sp.x; c.y = sp.y; } this.npc.x = sp.x; this.npc.y = sp.y; } }
    for (const c of this.clues) if (!c.npc && this.inFort(c, R)) { const sp = away(); if (sp) { placed.push(sp); c.x = sp.x; c.y = sp.y; } }
  };
  /** 第50版: 砦の中か（中心から縦横 r マス以内） */
  P.inFort = function (p, r) {
    const F = this.fort;
    if (F && F.inside) { const x = Math.round(p.x), y = Math.round(p.y); return x >= 0 && y >= 0 && x < this.map.w && y < this.map.h && !!F.inside[y * this.map.w + x]; }   // 城は、城壁の内側かどうか
    return !!F && Math.max(Math.abs(Math.round(p.x) - F.cx), Math.abs(Math.round(p.y) - F.cy)) <= r;
  };
  /** 第50版: 城で英雄が守ってよい場所。城の中と、門が閉じているあいだは門楼の通路（扉のすぐ内側で魔物と戦える） */
  P.inCastleHold = function (p) {
    const F = this.fort, W = this.map.w, x = Math.round(p.x), y = Math.round(p.y);
    if (x < 0 || y < 0 || x >= W || y >= this.map.h) return false;
    const i = y * W + x;
    return !!F.inside[i] || (!F.breached && !!F.mask[i]);
  };
  /** 第50版: 魔物から見て手前の城壁（崩れていない面）。いちばん近い面を選ぶ */
  P.fortSideFor = function (u) {
    const F = this.fort;
    const dx = u.x - F.cx, dy = u.y - F.cy;
    const order = F.sides.slice().sort((a, b) => (b.nx * dx + b.ny * dy) - (a.nx * dx + a.ny * dy));
    return order.find(sd => !sd.broken) || null;
  };
  /** 第50版: 城壁が崩れる（そのマスは魔物も通れるようになる） */
  P.breakWall = function (sd) {
    const F = this.fort;
    if (!F || sd.broken) return;
    sd.broken = true; sd.hp = 0; F.breached = true;
    const W = this.map.w;
    for (const q of sd.tiles) { F.mask[q.y * W + q.x] = 0; F.top[q.y * W + q.x] = 0; }
    for (const e of this.enemies) e.path = null;
    this.note(F.town ? `${sd.name}が破られた！ 魔物が町の中へなだれこんでくる` : F.castle ? `${sd.name}が破られた！ 魔物が城の中へなだれこんでくる` : `${sd.name}の城壁が崩れた！ 魔物が砦になだれこんでくる`, 'down');
    this.emit({ type: 'wallBreak', side: sd.id });
  };
  /** 第50版: 防衛。英雄が灯に着く（または 4 分たつ）と群れが来はじめる。75 秒守りぬけば達成、灯が消えたら失敗 */
  const DEFEND_TIME = 75;
  const WALL_HIT = 0.55;
  const WALL_CAP = 8, WALL_WAVE_MAX = 6;   // 第50版: 城壁があるときの、残っている群れの上限・1 波の数の上限           // 第50版: 魔物が城壁に与える力（攻撃の割合）
  P.updateDefense = function (dt) {
    const d = this.defense;
    if (!d || d.done) return false;
    if (d.town) return this.updateTown(dt);
    const o = d.o;
    if (!d.started) {
      const h = this.aliveHeroes().find(hh => this.dist(hh, o) < 3.5);
      if (h || this.time > 240) {
        d.started = true; d.spawnT = 2;
        if (!this.mission.revealed && h) this.revealMission(h, `「${o.name}」を見つけた`);
        this.note(this.fort && this.fort.castle ? `魔物の群れが南の門に押し寄せてくる。${o.name}を${DEFEND_TIME}秒守りぬけ` : this.fort ? `魔物の群れが「${o.name}」の城壁に押し寄せてくる。${DEFEND_TIME}秒守りぬけ` : `魔物の群れが「${o.name}」をねらって押し寄せてくる。${DEFEND_TIME}秒守りぬけ`, 'mission');
        this.emit({ type: 'raid', id: o.id, name: o.name });
      }
      return false;
    }
    if (o.hp <= 0 && !o.lost) {
      o.lost = true; d.done = true;
      this.note(this.fort && this.fort.castle ? `${o.name}が倒れた。守りきれなかった` : this.fort ? `「${o.name}」の砦が落ちた。守りきれなかった` : `「${o.name}」が消えた。守りきれなかった`, 'down');
      this.emit({ type: 'raidEnd', id: o.id, ok: false });
      return 'lost';
    }
    d.left -= dt;
    d.spawnT -= dt;
    // 残っている群れが多いときは次の波を待つ。第50版: 城壁があるときは、群れは二方向から少し多めに来る
    const F = this.fort;
    if (d.spawnT <= 0 && d.left > 8 && this.aliveEnemies().filter(e => e.raid === o).length < (F ? WALL_CAP : 5)) {
      d.spawnT = this.abyss ? 16 : 13; d.wave++;
      const pool = (D.ZONES[this.map.zone] || D.ZONES[0]).pool.filter(k => !D.ENEMIES[k].boss);
      const n = F ? (this.abyss ? Math.min(4, 1 + Math.ceil(d.wave / 2)) : Math.min(WALL_WAVE_MAX, 2 + Math.ceil(d.wave / 2)))
        : this.abyss ? Math.min(3, 1 + Math.floor(d.wave / 2)) : Math.min(4, 1 + Math.ceil(d.wave / 2));
      const spots = [this.raidSpot(o)];
      if (F && !F.castle && n >= 2) { const far = []; for (let k = 0; k < 6; k++) far.push(this.raidSpot(o)); spots.push(far.reduce((a, b) => (Math.hypot(b.x - spots[0].x, b.y - spots[0].y) > Math.hypot(a.x - spots[0].x, a.y - spots[0].y) ? b : a))); }
      const host = { id: 'ward' + d.wave, lv: this.floor.lv, units: [], cleared: true, raid: true };
      const ids = [];
      for (let i = 0; i < n; i++) { const spot = spots[i % spots.length]; const e = this.spawnEnemy(pool[Math.floor(this.rng() * pool.length)], spot.x, spot.y, host); e.home = null; e.raid = o; host.units.push(e); ids.push(e.id); }
      this.emit({ type: 'spawn', ids });
      this.note(F && F.castle ? `魔物の群れが南の門に押し寄せてきた（第${d.wave}波）` : spots.length > 1 ? `魔物が二方向から「${o.name}」に押し寄せてきた（第${d.wave}波）` : `魔物が「${o.name}」に押し寄せてきた（第${d.wave}波）`, 'mission');
    }
    if (d.left <= 0) {
      d.done = true;
      for (const e of this.aliveEnemies()) if (e.raid === o) { e.raid = null; e.home = { x: Math.round(e.x), y: Math.round(e.y) }; }
      this.note(`「${o.name}」を守りぬいた`, 'mission');
      this.emit({ type: 'raidEnd', id: o.id, ok: true });
      return true;
    }
    return false;
  };
  /** 第62版: 町の防衛。はじめの 2 分は準備（群れは来ない・命令はいつでも出せて、みんな従う）。そのあと全 6 波。最後の波は隊長が率いる */
  P.updateTown = function (dt) {
    const d = this.defense, o = d.o;
    if (!d.started) {
      if (!d.prepNoted) {
        d.prepNoted = true;
        const h = this.aliveHeroes()[0];
        if (!this.mission.revealed && h) this.revealMission(h, `${this.mission.names.ward || '町'}に着いた`);
        this.note(`群れが来るまで準備の時間（${Math.round(d.prep / 60)}分）。英雄を配置し、門の前に柵と罠を置け`, 'mission');
        this.emit({ type: 'townPrep', left: d.prep });
      }
      this.cmdCharge = this.cmdCost;
      d.prep -= dt;
      if (d.prep > 0) return false;
      this.startTown();
      return false;
    }
    this.updateWorks();
    const raiders = this.aliveEnemies().filter(e => e.raid === o);
    if (raiders.some(e => this.dist(e, o) < 1.6)) {
      o.lost = true; d.done = true;
      this.note(`魔物が${o.name}にたどり着いた。町を守りきれなかった`, 'down');
      this.emit({ type: 'raidEnd', id: o.id, ok: false });
      return 'lost';
    }
    if (d.wave < d.waves) {
      if (!raiders.length && d.spawnT > 3) d.spawnT = 3;      // 群れを倒しきったら、すぐ次の波（3 秒だけ息をつける）
      d.spawnT -= dt;
      if (d.spawnT <= 0 && raiders.length < TOWN_CAP) this.townWave();
    } else if (!raiders.length) {
      d.done = true;
      this.note(`群れを退けた。${o.name}は守られた`, 'mission');
      this.emit({ type: 'raidEnd', id: o.id, ok: true });
      return true;
    }
    return false;
  };
  /** 第62版: 準備を終えて、群れが来はじめる（準備完了のボタン・2 分たったとき） */
  P.startTown = function () {
    const d = this.defense;
    if (!d || !d.town || d.started || d.done) return false;
    d.prep = 0; d.started = true; d.spawnT = 1;
    this.note(`魔物の群れが南の門に押し寄せてくる（全${d.waves}波）。門から打って出て、群れを退けろ`, 'mission');
    this.emit({ type: 'raid', id: d.o.id, name: d.o.name });
    return true;
  };
  P.townWave = function () {
    const d = this.defense, o = d.o;
    d.spawnT = this.abyss ? 18 : 16; d.wave++;
    const pool = (D.ZONES[this.map.zone] || D.ZONES[0]).pool.filter(k => !D.ENEMIES[k].boss);
    const n = this.abyss ? Math.min(5, 2 + Math.ceil(d.wave / 2)) : Math.min(7, 3 + Math.ceil(d.wave / 2));      // 4・4・5・5・6・6 体（＋最後に隊長）
    const host = { id: 'ward' + d.wave, lv: this.floor.lv, units: [], cleared: true, raid: true };
    const ids = [];
    for (let i = 0; i < n; i++) { const spot = this.raidSpot(o); const e = this.spawnEnemy(pool[Math.floor(this.rng() * pool.length)], spot.x, spot.y, host); e.home = null; e.raid = o; host.units.push(e); ids.push(e.id); }
    let cap = null;
    if (d.wave === d.waves) {          // 最後の波は、いちばん頑丈な魔物が隊長になって率いる
      const key = pool.slice().sort((p, q) => (D.ENEMIES[q].hp || 0) - (D.ENEMIES[p].hp || 0))[0];
      const spot = this.raidSpot(o);
      cap = this.spawnEnemy(key, spot.x, spot.y, host);
      cap.home = null; cap.raid = o; cap.elite = true; cap.captain = true; cap.name = cap.name + 'の隊長';
      cap.maxHp = cap.hp = Math.round(cap.maxHp * 3.2); cap.atk = Math.round(cap.atk * 1.35); cap.def = Math.round(cap.def * 1.15);
      host.units.push(cap); ids.push(cap.id);
    }
    this.emit({ type: 'spawn', ids });
    this.note(cap ? `${cap.name}が群れを率いて現れた！（最後の波 ${d.wave}/${d.waves}）` : `魔物の群れが南の門に押し寄せてきた（第${d.wave}波/${d.waves}）`, cap ? 'warn' : 'mission');
  };
  /** 第62版: 柵と罠を置ける場所（門の外の前、8 マス以内） */
  P.workSpotOk = function (x, y) {
    const F = this.fort, W = this.map.w, g = F && F.gateAt;
    if (!g || x < 1 || y < 1 || x >= W - 1 || y >= this.map.h - 1) return false;
    const i = y * W + x;
    if (!passable(this.map.tiles[i]) || F.mask[i] || F.inside[i]) return false;
    return y > g.y && y <= g.y + 8 && Math.abs(x - g.x - 0.5) <= 7.5;
  };
  /** 第62版: 柵（横に 3 マス）・罠を置く。準備のあいだだけ。費用は画面の側で払う */
  P.placeWork = function (kind, x, y) {
    const d = this.defense, def = TOWN_WORK[kind];
    if (!d || !d.town || d.started || d.done) return { ok: false, reason: 'time' };
    if (!def) return { ok: false, reason: 'kind' };
    x = Math.round(x); y = Math.round(y);
    if (d.works.filter(w => w.kind === kind).length >= def.max) return { ok: false, reason: 'max' };
    if (!this.workSpotOk(x, y)) return { ok: false, reason: 'place' };
    const W = this.map.w;
    let tiles = [{ x, y }];
    if (kind === 'fence') tiles = [-1, 0, 1].map(k => ({ x: x + k, y })).filter(q => this.workSpotOk(q.x, q.y) && !this.fenceGrid[q.y * W + q.x]);
    if (!tiles.some(q => q.x === x) || d.works.some(w => w.tiles.some(q => q.x === x && q.y === y))) return { ok: false, reason: 'taken' };
    const mult = this.enemyMult * (this.abyss ? D.ABYSS.atk : 1);
    const hp = kind === 'fence' ? Math.max(30, Math.round(FORT.hp(this.floor.lv, 1) * 0.22 * mult)) : 1;
    const w = { id: 1000 + d.works.length, kind, name: def.name, x, y, tiles, hp, maxHp: hp, used: false, broken: false };
    d.works.push(w);
    if (kind === 'fence') for (const q of tiles) this.fenceGrid[q.y * W + q.x] = w.id;
    this.emit({ type: 'work', id: w.id, kind, x, y });
    return { ok: true, work: w };
  };
  /** 第62版: 罠を踏んだ魔物のまわり（1.8 マス）を吹き飛ばす。ふつうの魔物は体力の 4 割、隊長・ボスは 1 割ちょっと */
  P.updateWorks = function () {
    const d = this.defense;
    for (const w of d.works) {
      if (w.kind !== 'trap' || w.used) continue;
      if (!this.aliveEnemies().some(e => Math.hypot(e.x - w.x, e.y - w.y) < 0.8)) continue;
      w.used = true;
      this.emit({ type: 'trap', id: w.id, x: w.x, y: w.y });
      let n = 0;
      for (const e of this.aliveEnemies()) {
        if (Math.hypot(e.x - w.x, e.y - w.y) >= 1.8) continue;
        const amount = Math.max(1, Math.round(e.maxHp * (e.elite || e.boss ? 0.12 : 0.4)));
        e.hp = Math.max(0, e.hp - amount); n++;
        this.emit({ type: 'hit', from: null, to: e.id, amount, kind: 'trap' });
        if (e.hp <= 0) this.kill(e, null);
      }
      this.note(`罠が弾けた！（魔物${n}体を巻きこんだ）`, 'mission');
    }
  };
  /** 第62版: 魔物のすぐそばにある、壊れていない柵 */
  P.fenceNear = function (u) {
    if (!this.fenceGrid) return null;
    const W = this.map.w, x0 = Math.round(u.x), y0 = Math.round(u.y);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = x0 + dx, y = y0 + dy;
      if (x < 0 || y < 0 || x >= W || y >= this.map.h) continue;
      const id = this.fenceGrid[y * W + x];
      if (id) { const w = this.defense.works.find(k => k.id === id); if (w && !w.broken) return w; }
    }
    return null;
  };
  P.breakWork = function (w) {
    if (w.broken) return;
    w.broken = true; w.hp = 0;
    const W = this.map.w;
    for (const q of w.tiles) if (this.fenceGrid[q.y * W + q.x] === w.id) this.fenceGrid[q.y * W + q.x] = 0;
    for (const e of this.enemies) e.path = null;
    this.note('柵が壊された', 'warn');
    this.emit({ type: 'workBreak', id: w.id, x: w.x, y: w.y });
  };
  /** 第62版: 町の防衛で、英雄の持ち場。指示で動かした場所があればそこ。なければ、近接は門の外の前、弓・魔法・回復は門の中 */
  P.townPost = function (u) {
    if (u.post) return u.post;
    const g = this.fort.gateAt, ranged = u.range > 2.2;
    const list = this.heroes.filter(h => (h.range > 2.2) === ranged);
    const k = Math.max(0, list.indexOf(u));
    if (ranged) return { x: g.x + (k % 2), y: g.y - Math.floor(k / 2) };
    const row = [[0, 3], [1, 3], [-1, 4], [2, 4], [0, 5], [1, 5]][k % 6];
    return { x: g.x + row[0], y: g.y + row[1] };
  };
  /** 第62版: 深手を負った英雄は門の中へ下がり、傷が癒えたら持ち場へ戻る */
  P.townRetreat = function (u, dt) {
    const r = u.hp / u.maxHp;
    if (u.retreat && r > 0.75) { u.retreat = false; this.note(`${u.name}が傷を癒やし、ふたたび持ち場へ向かう`, 'order', u); }
    if (!u.retreat && r < 0.3) { u.retreat = true; this.note(`${u.name}が深手を負い、門の中へ下がった`, 'warn', u); this.emit({ type: 'flee', id: u.id }); }
    if (!u.retreat) return false;
    const g = this.fort.gateAt, sp = this.freeNear(g.x + (this.heroes.indexOf(u) % 2), g.y - 3);
    u.target = null;
    if (Math.hypot(u.x - sp.x, u.y - sp.y) > 0.8) { u.action = 'move'; this.moveToward(u, sp.x, sp.y, dt, 0.5); this.fightIfInRange(u); return true; }
    u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.04 * dt);      // 門の中で休むと、少しずつ傷が癒える
    u.action = 'wait';
    this.fightIfInRange(u);
    return true;
  };
  /** 第49版: 呪いの祭壇。英雄が近づくと魔物を呼ぶ。そばに英雄がいて、近くに魔物がいなければ、祈りが進む（5 秒で清まる） */
  const PURIFY_TIME = 5;
  /** 第119版: p から歩いて何歩か（max 歩まで。届かない所は -1） */
  P.walkFrom = function (p, max) {
    const { w, h, tiles, room } = this.map, o = new Int32Array(w * h).fill(-1), s = Math.round(p.y) * w + Math.round(p.x), q = [s]; o[s] = 0;
    for (const i of q) {
      if (o[i] >= max) continue;
      const x = i % w, y = (i / w) | 0;
      for (const [dx, dy] of D4) { const nx = x + dx, ny = y + dy, n = ny * w + nx; if (nx < 0 || ny < 0 || nx >= w || ny >= h || o[n] >= 0 || !passable(tiles[n]) || !stepOK(this.map, i, n) || (room && room[n] !== room[s])) continue; o[n] = o[i] + 1; q.push(n); }
    }
    return o;
  };
  /** 第119版: 祈りを妨げている魔物。3.5 マス以内で、祭壇まで歩いて 8 歩以内のもの（崖や水路の向こうにいて、大きく回らないと来られない魔物は数えない） */
  P.altarFoes = function (sp) {
    const L = this.aliveEnemies().filter(e => !e.hidden && this.dist(e, sp) < 3.5);
    if (!L.length) return L;
    if (!sp.walk || this.time >= sp.walkT) { sp.walk = this.walkFrom(sp, 8); sp.walkT = this.time + 2; }
    return L.filter(e => { const i = Math.round(e.y) * this.map.w + Math.round(e.x); return sp.walk[i] >= 0 || !passable(this.map.tiles[i]); });
  };
  /** 第119版: 浄化が長いあいだ何も進まない（祈り・手掛かり・見て回った場所が増えない）ときは、引き返す。勝てないのに負けもしない戦いが、1時間続くことがあった。「守れ」や指示で動いているあいだは数えない */
  const STALL_MAX = 300;
  P.purifyStall = function (dt) {
    const k = this.stall || (this.stall = { t: 0, next: 0, v: -1 });
    if (this.plan === 'hold' || this.aliveHeroes().some(h => h.order)) { k.t = 0; return false; }
    k.t += dt;
    if (this.time >= k.next) {
      k.next = this.time + 1; let n = 0; for (const c of this.explored) n += c;
      const v = n + this.spots.reduce((a, q) => a + (q.done ? 99 : q.prog), 0) * 10 + this.clues.filter(c => c.found).length * 10;
      if (v > k.v + 0.01) { k.v = v; k.t = 0; }
    }
    return k.t >= STALL_MAX;
  };
  /** 第119版: 深手の先頭は、魔物から離れた所で傷を癒やしてから祭壇へ戻る（近づく → 逃げる をくり返して、いつまでも終わらなかった）。60 秒で癒えなければ、覚悟を決めて進む */
  const REST_TO = 0.6, REST_MAX = 60;
  P.altarRest = function (u, dt) {
    const r = u.hp / u.maxHp;
    if (!u.mend) {
      if (u.healer || u.braceT > this.time || r >= STANCE[this.tactics.stance].flee + 0.1 || !this.aliveEnemies().length) return false;
      u.mend = { until: this.time + REST_MAX, at: null };
      this.note(`${u.name}が深手を負い、離れた所で傷を癒やしている`, 'warn', u);
    }
    const m = u.mend;
    if (r >= REST_TO || this.time >= m.until) { u.mend = null; if (r < REST_TO) u.braceT = this.time + 30; return false; }
    const foes = this.aliveEnemies(), safe = (p) => foes.every(e => this.dist(e, p) > 8);
    if (!m.at || (!safe(m.at) && this.time >= m.next)) {
      const w = this.map.w, o = this.walkFrom(u, 60); let best = null, bs = Infinity;
      for (let i = 0; i < o.length; i++) if (o[i] >= 0 && o[i] < bs) { const p = { x: i % w, y: (i / w) | 0 }; if (safe(p)) { bs = o[i]; best = p; } }
      m.at = best || { x: Math.round(u.x), y: Math.round(u.y) }; m.next = this.time + 2;
    }
    if (Math.hypot(m.at.x - u.x, m.at.y - u.y) > 0.6) { u.action = 'move'; this.moveToward(u, m.at.x, m.at.y, dt, 0.4); } else u.action = 'wait';
    return true;
  };
  P.updateAltars = function (dt) {
    const pool = (D.ZONES[this.map.zone] || D.ZONES[0]).pool.filter(k => !D.ENEMIES[k].boss);
    for (const sp of this.spots) {
      if (sp.done || sp.kind !== 'altar') continue;
      const heroes = this.aliveHeroes();
      const near = heroes.filter(h => this.dist(h, sp) < 1.9);
      if (!sp.woke && heroes.some(h => this.dist(h, sp) < 7)) { sp.woke = true; sp.spawnT = 1.5; this.note(`${this.mission.names.what || D.MISSION_NAMES.what}が魔物を呼び寄せている`, 'mission'); }
      if (sp.woke) {
        sp.spawnT -= dt;
        if (sp.spawnT <= 0 && this.enemies.filter(e => e.alive && e.altar === sp).length < 8) {      // 第117版: 1つの祭壇が呼んだ魔物は、残り 8 体まで（離れているあいだに際限なくたまっていた）
          sp.spawnT = this.abyss ? 16 : 13;
          const ids = [];
          const n = this.abyss ? 1 : 1 + (this.floorIndex >= 30 ? 1 : 0);
          for (let i = 0; i < n; i++) {
            const pos = this.freeNear(Math.round(sp.x + (this.rng() < 0.5 ? -2 : 2)), Math.round(sp.y + (this.rng() < 0.5 ? -2 : 2)));
            const e = this.spawnEnemy(pool[Math.floor(this.rng() * pool.length)], pos.x, pos.y, null);
            const tgt = near[0] || heroes.reduce((a, h) => (!a || this.dist(h, sp) < this.dist(a, sp) ? h : a), null);
            if (tgt) e.target = tgt;
            e.altar = sp; ids.push(e.id);
          }
          this.emit({ type: 'spawn', ids });
        }
      }
      const blocked = near.length && this.altarFoes(sp).length;
      if (near.length && !blocked) {
        sp.prog += dt * Math.min(1.6, 0.8 + near.length * 0.2);
        if (Math.floor(sp.prog) !== sp.lastShown) { sp.lastShown = Math.floor(sp.prog); this.emit({ type: 'altar', id: sp.id, p: Math.min(1, sp.prog / PURIFY_TIME) }); }
        if (sp.prog >= PURIFY_TIME) {
          sp.done = true;
          this.emit({ type: 'spot', id: sp.id, kind: 'altar', x: sp.x, y: sp.y });
          this.note(`${near[0].name}たちの祈りで、${this.mission.names.what || D.MISSION_NAMES.what}が清まった（${this.spots.filter(q => q.done).length}/${this.spots.length}）`, 'mission', near[0]);
          if (!this.mission.revealed) this.revealMission(near[0], '呪いを清めて気づいた');
        }
      }
    }
  };

  // ---------- 1歩進める ----------
  P.step = function (dt) {
    if (this.state !== 'running') { const ev = this.events; this.events = []; return ev; }
    this.time += dt;
    if (this.cmdCharge < this.cmdCost) this.cmdCharge = Math.min(this.cmdCost, this.cmdCharge + dt / 1.5);
    if (this.proposal && this.time > this.proposal.expires) { this.emit({ type: 'proposalExpired', proposal: this.proposal }); this.proposal = null; }
    if (Math.floor(this.time * 2) !== Math.floor((this.time - dt) * 2)) this.checkSense();   // 第52版: 0.5 秒ごと
    if (this.map.tiers) this.tierGuard();
    if (this.map.gates) this.gateStep(dt);
    if (this.short && !this.short.open) this.shortStep(dt);
    if (this.ledge) this.ledgeStep(dt);
    const units = this.heroes.concat(this.enemies);
    this.heavies = this.enemies.filter(e => e.alive && e.wind && e.wind.heavy);
    if (this.dodgeCd > 0) this.dodgeCd -= dt;
    for (const u of units) {
      if (!u.alive) continue;
      u.atkT -= dt; u.skillT -= dt;
      if (u.guardT > 0) u.guardT -= dt;
      if (u.tauntT > 0) u.tauntT -= dt;
      if (u.defUpT > 0) u.defUpT -= dt;
      if (u.coverT > 0) u.coverT -= dt;
      if (u.reactCd > 0) u.reactCd -= dt;
      for (const k of ['stepCd', 'teamCd', 'followCd', 'swapCd']) if (u[k] > 0) u[k] -= dt;
      if (u.bracing > 0) u.bracing -= dt;
      if (u.chargeCd > 0) u.chargeCd -= dt;
      if (u.rallyCd > 0) u.rallyCd -= dt;
      if (u.fleeT2 > 0) u.fleeT2 -= dt;
      if (u.atkUpT > 0) u.atkUpT -= dt;
      if (u.fear > 0) u.fear -= dt;
      if (u.side === 'hero') this.heroStatus(u, dt);
      if (!u.alive) continue;
      u.think -= dt;
      // 第34版: 大地図では、英雄から遠い敵は眠らせておく（動かさない）
      if (this.region && u.side === 'enemy' && !u.target && !u.raid && this.heroes.every(h => !h.alive || Math.abs(h.x - u.x) + Math.abs(h.y - u.y) > 26)) continue;
      if (u.side === 'hero') this.heroThink(u, dt); else this.enemyThink(u, dt);
    }
    this.spreadHeroes(dt);
    if (this.fields.length) this.fieldsStep(dt);
    this.updateNpc(dt);
    this.updateMission(dt);
    if (this.region) { this.updateArea(); this.updateRaids(dt); }
    this.betrayalCheck(dt);
    // ひと息（敵が近くにいないと少しずつ回復）
    const fighting = this.map.tiers ? this.time - (this.fightAt == null ? -9 : this.fightAt) < 0.3 : this.aliveHeroes().some(h => this.aliveEnemies().some(e => this.dist(e, h) < 7));
    if (fighting) this.lastCombat = this.time;
    else if (this.time - this.lastCombat > 3) for (const h of this.aliveHeroes()) h.hp = Math.min(h.maxHp, h.hp + h.maxHp * 0.025 * dt);
    // 終わりの判定
    const alive = this.aliveHeroes();
    if (!alive.length) this.finish(false, 'wipe');
    else if (this.mission.exitOpen && this.transferReady()) this.finish(true);       // 第99版: 任務を果たしたら、その場から転送される
    else if (this.timeLimit && this.time >= this.timeLimit) { this.note('時間になった。英雄たちは待機室へ戻る', 'mission'); this.finish(true, 'return'); }
    else if (!this.timeLimit && this.time >= SAFETY_LIMIT) { if (this.region) this.returnHome(); else { this.note('戦いが長引きすぎた。英雄たちは引き返した', 'mission'); this.finish(false, 'retreat'); } }   // 進めなくなったときの安全装置（ふつうは届かない）
    else if (this.mission.kind === 'purify' && !this.mission.exitOpen && this.purifyStall(dt)) { this.note('これ以上は進めない。英雄たちは引き返した', 'mission'); this.finish(false, 'retreat'); }
    else this.autoRetreat();
    const ev = this.events; this.events = [];
    return ev;
  };

  /** 第99版: 任務のあと、転送してよいか。近くの敵を倒してから。敵が残っていても TRANSFER_WAIT 秒で転送する */
  const TRANSFER_WAIT = 10;
  P.foesNear = function () { const hs = this.aliveHeroes(); return this.aliveEnemies().some(e => !e.hidden && (e.target || hs.some(h => h.target === e)) && hs.some(h => this.dist(e, h) < 7)); };
  P.transferReady = function () { if (this.coop || this.heroes.some(h => h.alive && h.combo)) return false; const T = this.time - this.mission.exitAt; return T >= TRANSFER_WAIT || (T >= 0.8 && !this.foesNear()); };
  // ---------- 第116版: 踏み台と引き上げで崖を越える ----------
  /** 崖を登れる英雄（登る動きの絵がある英雄） */
  P.climbers = function () { return this.aliveHeroes().filter(h => D.heroById[h.heroId] && D.heroById[h.heroId].art); };
  /** 崖の階: 見える範囲を回り終えたら、この段に残っているものへ向かう。なければ、まだ見つけていない崖へ */
  P.tierGoal = function (u) {
    const m = this.mission, t = this.tier(u), here = (p) => this.tier(p) === t;
    const L = [].concat(m.revealed ? [] : this.clues.filter(c => !c.found && here(c)), m.kind === 'hunt' ? this.camps.filter(c => !c.cleared && here(c)) : [], this.relics.filter(q => !q.taken && here(q)), this.spots.filter(q => !q.done && here(q)), this.target && this.target.alive && here(this.target) ? [this.target] : [], m.kind === 'explore' && !m.exitFound && here(this.map.exit) ? [this.map.exit] : []);
    if (L.length) return L.reduce((a, b) => (this.dist(b, u) < this.dist(a, u) ? b : a));
    if (this.map.gates) { const g = this.map.gates[t]; return g && !g.seen ? g.plates[0] : null; }
    const c = this.map.cliffs[t]; return c && !c.seen ? { x: c.x, y: c.y } : null;
  };
  P.tier = function (p) { return tierOf(this.map, p.x, p.y); };
  /** 崖の階: 登る動き以外で段を越えない（技の瞬間移動など）。別の段の相手は追わない */
  P.tierGuard = function () {
    const c = this.coop;
    for (const u of this.heroes.concat(this.enemies)) {
      if (!u.alive) continue;
      if (c && c.phase !== 'go' && c.S && c.S[u.id]) u.tierAt = null; else if (!passable(this.tileAt(u.x, u.y))) { if (u.tierAt != null) continue; } else {      // 第117版: 壁のふちに触れているあいだは、段を決めない
        const t = this.tier(u); if (u.tierAt == null) u.tierAt = t; else if (t !== u.tierAt && this.map.gates && this.gc && u.side === 'hero' && Math.abs(t - u.tierAt) === 1 && this.map.gates[Math.min(t, u.tierAt)].open) u.tierAt = t; else if (t !== u.tierAt) { u.x = u.okX; u.y = u.okY; u.path = null; u.dash = null; } }
      u.okX = u.x; u.okY = u.y;
      if (u.target && this.tier(u.target) !== this.tier(u)) { u.target = null; u.path = null; }
      if (u.target && u.target.alive && u.target.side !== u.side) this.fightAt = this.time;
      if (u.chase && this.tier(u.chase.t) !== this.tier(u)) u.chase = null;
    }
  };
  /** 崖の階: この段で、まだやることが残っているか（手掛かり・任務の相手） */
  P.tierBusy = function (t) {
    const m = this.mission, here = (p) => this.tier(p) === t;
    if (!m.revealed && this.clues.some(c => !c.found && here(c))) return true;
    return m.kind === 'hunt' ? this.camps.some(c => !c.cleared && here(c)) : m.kind === 'relic' ? this.relics.some(r => !r.taken && here(r)) : m.kind === 'rescue' || m.kind === 'purify' ? this.spots.some(s => !s.done && here(s))
      : m.kind === 'elite' || m.kind === 'thief' ? !!(this.target && this.target.alive && here(this.target)) : m.kind === 'explore' ? !m.exitFound && here(this.map.exit) : false;
  };
  /** いま登れない理由（登れるなら null）。order = マスターの指示 */
  P.climbBlock = function () {
    const L = this.ledge, m = this.mission, hs = L && L.cliff ? this.aliveHeroes() : this.climbers();
    if (!L || !L.seen || L.open || m.exitOpen) return 'done';
    if (this.coop) return 'now';
    if (!L.cliff && hs.length < 2) return 'few';
    if (L.cliff ? this.time - (this.fightAt || -9) < 2 || this.foeClose(L.tries || this.time - (this.fightAt || -9) > 8 ? 4 : 8, this.lowHeroes()) : m.surviveStarted || this.time - this.lastCombat < 2 || this.foeClose(8)) return 'foes';
    if (hs.some(h => h.shadow || h.combo || h.chant || h.dash || h.fleeT > 0 || h.fear > 0 || h.slackT > 0)) return 'tired';
    if (L.cliff) { const ts = hs.map(h => this.tier(h)); return hs.some(h => h.hp / h.maxHp < 0.5) ? 'tired' : Math.max(...ts) === Math.min(...ts) && this.tierBusy(ts[0]) ? 'left' : null; }
    return hs.filter(h => h.hp / h.maxHp > 0.4).length < 2 ? 'tired' : null;
  };
  /** 気づいている敵、または見える敵が近くにいるか */
  P.lowHeroes = function () { const hs = this.aliveHeroes(), t = Math.min(...hs.map(h => this.tier(h))); return hs.filter(h => this.tier(h) === t); };
  P.foeClose = function (r, list) { const hs = list || this.aliveHeroes(); return this.aliveEnemies().some(e => !e.hidden && hs.some(h => h.target === e || (this.dist(e, h) < r && ((e.target && (!this.map.tiers || this.tier(e) === this.tier(h))) || lineOfSight(this.map, h.x, h.y, e.x, e.y))))); };
  P.ledgeSpot = function (d, s, L) { L = L || this.ledge; return { x: L.x + L.nx * (d - 0.5) + L.ny * (s || 0), y: L.y + L.ny * (d - 0.5) + L.nx * (s || 0) }; };
  /**
   * 登る手順を決める。S[id] = { r: 役, at: 引き上げの始まり, up: 上に着く時刻, d, s: 待つ所, td, ts: 上で立つ所 }
   *   a 踏み台（最後は引き上げてもらう）・b 先に登って引き上げる・c 引き上げてもらう・h もう上にいて引き上げる・l ひとりで古いはしごを登る
   */
  P.climbStart = function () {
    const L = this.ledge, str = (h) => h.maxHp + h.def * 3, S = {}, c = { phase: 'go', t: 0, L, S, end: LEDGE.end };
    const ok = L.cliff ? this.aliveHeroes() : this.climbers().filter(h => h.hp / h.maxHp > 0.4 && !h.order);
    const lo = L.cliff ? Math.min(...ok.map(h => this.tier(h))) : 0, up = L.cliff ? ok.filter(h => this.tier(h) > lo) : [], down = ok.filter(h => !up.includes(h));
    if (!L.cliff && ok.length < 2) return false;
    let rest = [], T0 = 3.8;
    if (up.length) { const b = up[0]; c.b = b.id; S[b.id] = { r: 'h', up: 0, d: -1.5, s: 0, td: -1.5, ts: 0 }; rest = down; T0 = 0.6; }
    else if (down.length < 2) { S[down[0].id] = { r: 'l', up: LEDGE.solo - 0.8, d: 1.3, s: 0, td: -1.5, ts: 0 }; c.b = down[0].id; c.solo = true; c.end = LEDGE.solo; }
    else {
      const a = down.slice().sort((p, q) => str(q) - str(p))[0], b = down.filter(h => h !== a).sort((p, q) => q.spd - p.spd)[0];      // 力のあるほうが踏み台、身軽なほうが先に登る
      c.a = a.id; c.b = b.id; S[a.id] = { r: 'a', d: LEDGE.base, s: 0 }; S[b.id] = { r: 'b', up: 3.62, d: LEDGE.run, s: 0, td: -1.5, ts: 0 }; rest = [a].concat(L.cliff ? down.filter(h => h !== a && h !== b) : []);
    }
    if (L.cliff && !c.solo) {
      const top = [[-2.4, 1.2], [-2.4, -1.2], [-3.4, 0.9], [-3.4, -1]], low = [[2.6, 1.15], [2.6, -1.15], [3.4, 0], [3.5, 1.6]];
      rest.forEach((h, i) => { const z = low[(up.length ? i : i + 3) % 4], q = S[h.id] || (S[h.id] = { r: 'c', d: z[0], s: z[1] }); q.at = T0 + LEDGE.pull * i; q.up = q.at + 2.82; q.td = top[i % 4][0]; q.ts = top[i % 4][1]; });
      c.end = T0 + LEDGE.pull * rest.length + 0.9;
    }
    this.coop = c;
    for (const h of this.aliveHeroes()) { h.path = null; h.target = null; h.chase = null; h.inv = null; }
    const nm = (id) => this.unitById(id).name;
    this.note(c.solo ? `${nm(c.b)}は、古いはしごを見つけた` : up.length ? `${nm(c.b)}が、上から仲間を引き上げる` : `${nm(c.a)}と${nm(c.b)}が、力を合わせて崖を登る`, 'order', this.unitById(c.b));
    this.emit({ type: 'climb', a: c.a, b: c.b });
    return true;
  };
  /** マスターの指示: あの崖を登れ */
  P.climbOrder = function () {
    if (this.state !== 'running') return { ok: false, reason: 'done' };
    const r = this.climbBlock(); if (r) return { ok: false, reason: r };
    this.ledge.tries = 0; for (const h of this.heroes) if (h.order && h.order.type === 'move') h.order = null;
    return this.climbStart() ? { ok: true } : { ok: false, reason: 'tired' };
  };
  /** 途中でやめる。登っている途中の人は、下へ跳び下りる（0.5 秒）。崖の階では、もう上に着いた人は上に残る */
  P.climbStop = function (why) {
    const c = this.coop; if (!c || c.phase === 'drop') return;
    const L = c.L; L.tries++; L.next = this.time + (L.cliff ? 3 : 12);
    if (c.phase === 'act' && (c.solo || c.a == null || c.t > LEDGE.up)) {
      c.phase = 'drop'; c.left = 0.5; c.settle = {};
      const stay = L.cliff && Object.entries(c.S).some(([id, q]) => id !== c.b && q.up <= c.t);
      for (const [id, q] of Object.entries(c.S)) { const on = q.r === 'h' || (L.cliff && q.up <= c.t && (id !== c.b || stay)); if (c.free && c.free[id]) continue; c.settle[id] = on ? this.ledgeSpot(q.td, q.ts, L) : q.r === 'c' ? this.ledgeSpot(q.d, q.s, L) : this.ledgeSpot(q.r === 'a' ? 1.9 : 0.95, 0, L); }
      this.climbSettle(c);
    } else this.coop = null;
    this.emit({ type: 'climbStop', why });
  };
  P.climbSettle = function (c) { for (const id of Object.keys(c.settle)) { const u = this.unitById(id), p = c.settle[id]; if (u.alive) { u.x = u.okX = p.x; u.y = u.okY = p.y; u.path = null; u.tierAt = this.map.cliffs ? this.tier(u) : null; } } };
  P.ledgeStep = function (dt) {
    const W = this.map.w, c = this.coop;
    if (!c) {
      if (this.map.cliffs) { const hs = this.aliveHeroes(); if (!hs.length) return; this.ledge = this.map.cliffs[Math.min(...hs.map(h => this.tier(h)))] || null; if (!this.ledge) return; }
      const L = this.ledge;
      if (L.open || this.mission.exitOpen || (L.wait -= dt) > 0) return;
      L.wait = 0.5;
      if (!L.seen) {
        const h = this.explored[L.y * W + L.x] ? this.aliveHeroes().find(q => L.cliff ? this.tier(q) === this.tier(L) : this.dist(q, L) < SIGHT + 1 && lineOfSight(this.map, q.x, q.y, L.x, L.y)) : null;
        if (!h) return;
        L.seen = true; for (const i of L.tiles) this.explored[i] = 1;
        this.note(L.cliff ? `${h.name}が、登れそうな崖を見つけた` : `${h.name}が崖の上に宝箱を見つけた${this.climbers().length < 2 ? '。ひとりでは登れない' : ''}`, 'mission', h);
        this.emit({ type: 'ledge', id: h.id });
      }
      if (this.time < L.next || this.climbBlock() || this.heroes.some(h => h.alive && h.order)) return;
      if (L.cliff) { this.climbStart(); return; }
      if (L.tries >= 3 || this.plan === 'hold') return;
      const lead = this.leader(); if (this.dist(lead, L) > 14) return;
      const path = findPath(this.map, lead.x, lead.y, L.x + L.nx, L.y + L.ny, null);
      if (path && path.length <= 18) this.climbStart();
      return;
    }
    const L = c.L, ids = Object.keys(c.S), us = ids.map(id => this.unitById(id));
    c.t += dt;
    if (c.phase === 'drop') { if ((c.left -= dt) <= 0) this.coop = null; return; }
    if (us.some(u => !u.alive || u.order || u.fear > 0)) { this.climbStop('order'); return; }
    if (this.mission.exitOpen && c.phase === 'go') { this.climbStop('exit'); return; }
    if (!L.cliff ? this.foeClose(6.5) : c.phase === 'go' ? this.foeClose(L.tries ? 3.5 : 6.5, this.lowHeroes()) : this.foeClose(L.tries ? 3 : 6.5, L.tries ? us.filter(u => c.S[u.id].r !== 'h' && !(c.S[u.id].up <= c.t)) : null)) { this.climbStop('foes'); return; }
    if (c.phase === 'go') {
      const at = us.map(u => this.ledgeSpot(c.S[u.id].d, c.S[u.id].s, L));
      if (us.every((u, i) => Math.hypot(u.x - at[i].x, u.y - at[i].y) < 0.22)) { c.phase = 'act'; c.t = 0; us.forEach((u, i) => { u.x = at[i].x; u.y = at[i].y; }); }
      else if (c.t > (L.cliff ? 90 : 25)) this.climbStop('far');
      return;
    }
    if (!L.cliff && !L.open && c.t >= LEDGE.chestAt) {
      const b = this.unitById(c.b); L.open = true; this.chest = 1;
      if (L.mat) this.drops[L.mat] = (this.drops[L.mat] || 0) + L.n;
      this.note(`${b.name}が崖の上の宝箱を開けた（${L.mat ? D.MATERIALS[L.mat].name + '×' + L.n + '・' : ''}金貨）`, 'mission', b);
      this.emit({ type: 'chest', unit: b.id, mat: L.mat, n: L.n });
    }
    if (c.t < c.end) return;
    c.settle = {}; for (const id of ids) { const q = c.S[id]; if (L.cliff && c.free && c.free[id]) continue; c.settle[id] = L.cliff ? this.ledgeSpot(q.td, q.ts, L) : this.ledgeSpot(q.r === 'a' ? 1.9 : 0.95, 0, L); }
    this.climbSettle(c); this.coop = null;
    if (L.cliff) { for (const u of us) { this.reveal(u.x, u.y, SIGHT); u.explore = null; u.aim = null; } if (!this.map.cliffs.some(q => q.tiles === L.tiles && q.done)) { L.done = true; this.note('崖を登りきった。先へ進む', 'mission'); } }
  };
  /** 崖を越えているあいだの動き。登る人は手順どおり、ほかの仲間は崖の前で待つ */
  // ---------- 第118版: 石板と扉 ----------
  P.gateStep = function (dt) {
    const map = this.map, hs = this.aliveHeroes(), all = hs.concat(this.aliveEnemies());
    for (const g of map.gates) {
      const by = g.plates.map(p => hs.some(h => Math.hypot(h.x - p.x, h.y - p.y) < 0.6)); g.by = by; g.on = g.fixed || by[0] || by[1];
      const was = g.open;
      if (g.on) { g.o = Math.min(1, g.o + dt / GATE.open); if (g.o >= 1) g.open = true; } else if (!all.some(u => Math.abs(u.x - g.x) < 1.7 && Math.abs(u.y - g.y) < 1)) { g.open = false; g.o = Math.max(0, g.o - dt / GATE.close); }      // 扉は人をはさまない
      if (g.open !== was) { for (const i of g.tiles) map.tiles[i] = g.open ? T.FLOOR : T.WALL; for (const h of hs) h.path = null; this.emit({ type: 'gate', room: g.room, open: g.open }); }
    }
    if (!hs.length) return;
    const r = this.gc ? Math.min(this.gc.g.room, ...hs.map(h => this.tier(h))) : Math.min(...hs.map(h => this.tier(h))), g = map.gates[r];      // 通っているあいだは、全員が抜けるまで同じ扉を見る
    if (!g || this.mission.exitOpen) { this.gc = null; return; }
    if (!g.seen) { const h = hs.find(q => this.tier(q) === r && [g.plates[0], { x: g.x, y: g.y + 1 }].some(p => Math.hypot(p.x - q.x, p.y - q.y) < SIGHT + 0.5 && lineOfSight(map, q.x, q.y, p.x, p.y))); if (h) { g.seen = true; for (const i of g.tiles) this.explored[i] = 1; this.note(`${h.name}が、${g.k === 'moon' ? '月' : '太陽'}の紋章の石板と扉を見つけた`, 'mission', h); this.emit({ type: 'gateSeen', id: h.id }); } }
    const mid = (h) => Math.abs(h.x - g.x) < 1.6 && Math.abs(h.y - g.y) < 1.3, lows = hs.filter(h => this.tier(h) === r || mid(h)), highs = hs.filter(h => !lows.includes(h));      // mid = 扉をくぐっている途中
    let c = this.gc; if (c && c.g !== g) c = this.gc = null;
    if (!c) { if (highs.length || (!this.gateBlock() && !hs.some(h => h.order) && this.time >= (this.gateNext || 0))) this.gateStart(); if (!(c = this.gc)) return; }
    c.t += dt;
    if (!highs.length && hs.length > 1 && lows.some(h => h.hp / h.maxHp < 0.3)) { this.gc = null; this.gateNext = this.time + 3; return; }      // 傷が深いときは、休んでから
    // 役を決める（毎回、いまの場所から決め直す）。戦っている部屋の仲間は、いつもの動きに戻る
    const can = (h) => !h.order && !(h.slackT > 0) && !(h.fleeT > 0) && !h.chant && !h.combo && !h.shadow && !h.dash, S = c.S = {}, fl = this.gateFoes(c, 'l', lows.filter(h => !mid(h)), dt), fh = this.gateFoes(c, 'h', highs, dt), gone = (h) => h.y < g.y - 1.1;
    if (!lows.length && highs.every(gone)) { this.gc = null; for (const h of hs) { h.path = null; h.explore = null; h.aim = null; } if (!g.done) { g.done = true; this.note('全員が扉の向こうへ抜けた', 'mission'); } return; }
    if (c.t > 120) { this.gc = null; this.gateNext = this.time + 4; for (const h of hs) h.path = null; return; }
    if (hs.length === 1 && !g.fixed && lows.length) { if (!fl && can(lows[0])) S[lows[0].id] = { r: 'push' }; }
    else {
      let back = !fh && highs.find(h => h.id === c.back && can(h)); if (!back && !fh && !g.fixed) { back = highs.filter(can).sort((p, q) => this.dist(p, g.plates[1]) - this.dist(q, g.plates[1]))[0]; if (back) c.back = back.id; }
      if (back && !g.fixed) S[back.id] = { r: 'back', p: g.plates[1] };
      highs.filter(h => h !== back && can(h) && !fh).forEach((h, i) => { S[h.id] = { r: 'wait', p: { x: g.x + [-0.6, 0.8, -1.6, 0.2][i % 4], y: g.y - [2.6, 3.2, 3.9, 4.6][i % 4] } }; });
      if (fl && g.open) for (const h of lows) if (mid(h) && can(h) && this.gc.t > 1) S[h.id] = { r: 'pass', p: { x: g.x, y: g.y - 2.2 } };
      if (!fl) {
        let keep = lows.find(h => h.id === c.keep && can(h)); if (!keep) { keep = lows.filter(can).sort((p, q) => q.maxHp + q.def * 3 - p.maxHp - p.def * 3)[0]; c.keep = keep ? keep.id : null; }      // 守りの固い人が残る
        const free = g.fixed || (g.by[1] && back);
        if (keep && !free) S[keep.id] = { r: 'keep', p: g.plates[0] };
        lows.filter(h => can(h) && (free || h !== keep)).forEach((h, i) => { S[h.id] = g.open ? { r: 'pass', p: { x: g.x + [-0.4, 0.5, -0.4, 0.5][i % 4], y: g.y - 2.2 } } : { r: 'wait', p: { x: g.x + [-0.9, 0.9, 0][i % 3], y: g.y + (i % 3 === 2 ? 2.9 : 2.1) } }; });
      }
    }
  };
  /** その部屋の仲間が戦う所か。見えているだけで、だれも戦わないまま 4 秒たったら気にしない */
  P.gateFoes = function (c, k, L, dt) {
    if (!L.some(h => (h.target && h.target.alive && h.target.side === 'enemy') || this.visibleEnemies(h, AGGRO + 0.8).length) && !this.aliveEnemies().some(e => e.target && !e.hidden && L.some(h => this.dist(e, h) < 6.5))) { c[k] = 0; return false; }
    c[k] = L.some(h => h.target && h.target.alive) || (c[k] >= 4 && c[k] < 5) ? (c[k] >= 4 ? c[k] : 0) : (c[k] || 0) + dt;
    return c[k] < 4;
  };
  /** いま扉へ向かえない理由（向かえるなら null） */
  P.gateBlock = function () {
    const hs = this.aliveHeroes(), r = Math.min(...hs.map(h => this.tier(h))), g = this.map.gates[r];
    if (!g || !g.seen || this.mission.exitOpen) return 'done';
    if (this.gc) return 'now';
    if (this.time - (this.fightAt == null ? -9 : this.fightAt) < 1.5 || this.foeClose(6.5)) return 'foes';
    if (hs.some(h => h.hp / h.maxHp < 0.5 || h.fleeT > 0 || h.shadow || h.combo || h.chant)) return 'tired';
    return this.tierBusy(r) ? 'left' : null;
  };
  P.gateStart = function (id) {
    const hs = this.aliveHeroes(), g = this.map.gates[Math.min(...hs.map(h => this.tier(h)))]; if (!g) return false;
    this.gc = { g, t: 0, S: {}, keep: id || null, back: null };
    for (const h of hs) { h.path = null; h.chase = null; h.inv = null; h.explore = null; }
    if (!g.said) { g.said = true; this.note(hs.length < 2 ? `${hs[0].name}は、そばの石像に目をとめた` : 'ひとりが石板に残って、仲間を先に通す', 'order', hs[0]); }
    this.emit({ type: 'gateStart', solo: hs.length < 2 });
    return true;
  };
  /** マスターの指示: 石板・扉にさわった（id = 石板に残す人） */
  P.gateOrder = function (id) {
    if (this.state !== 'running') return { ok: false, reason: 'done' };
    const u = id && this.aliveHeroes().find(h => h.id === id);
    if (this.gc && u && this.tier(u) === this.gc.g.room) { this.gc.keep = u.id; u.order = null; return { ok: true, id: u.id }; }      // 係を代わる
    const r = this.gateBlock(); if (r) return { ok: false, reason: r };
    for (const h of this.heroes) if (h.order && h.order.type === 'move') h.order = null;
    return this.gateStart(u ? u.id : null) ? { ok: true, id: u ? u.id : null } : { ok: false, reason: 'done' };
  };
  P.gateThink = function (u, dt) {
    const c = this.gc, q = c && c.S[u.id]; if (!q) return false;
    const g = c.g; u.target = null; u.chase = null; u.inv = null; u.help = false;
    if (q.r === 'push') {
      const s = g.statue, p = g.plates[0], i = p.y + GATE.statue;
      if (Math.hypot(u.x - s.x, u.y - s.y - 0.95) > 0.18 && !c.push) { u.action = 'move'; u.pace = 0.95; this.moveToward(u, s.x, s.y + 0.95, dt, 0.12); return true; }
      if (!c.push) { c.push = true; u.x = s.x; if (this.map.tiles[i * this.map.w + s.x] === T.WALL) this.map.tiles[i * this.map.w + s.x] = T.FLOOR; this.note(`${u.name}が石像を押しはじめた`, 'order', u); }
      s.y = Math.max(p.y, s.y - GATE.push * dt); u.x = s.x; u.y = s.y + 0.95; u.action = 'shove'; u.path = null; u.dirX = 0; u.dirY = -1;
      if (s.y <= p.y) { g.fixed = true; c.push = false; this.note('石像の重みで、扉が開いたままになった', 'mission', u); this.emit({ type: 'statue' }); }
      return true;
    }
    const far = Math.hypot(u.x - q.p.x, u.y - q.p.y); u.action = q.r === 'pass' ? 'move' : 'follow'; u.pace = q.r === 'wait' ? 0.85 : 1;
    if (this.moveToward(u, q.p.x, q.p.y, dt, q.r === 'wait' ? 0.35 : 0.15) || far < 0.15) { u.action = 'wait'; if (q.r !== 'wait') u.face = g.x < u.x ? -1 : 1; }
    return true;
  };
  // ---------- 第118版: 近道の扉 ----------
  P.shortStep = function () {
    const L = this.short, hs = this.aliveHeroes(), see = (h, p, r) => Math.hypot(h.x - p.x, h.y - p.y) < r && lineOfSight(this.map, h.x, h.y, p.x, p.y);
    if (L.by && !hs.some(h => h.id === L.by && (h.action === 'unbar' || h.shortT > this.time - 0.35))) { L.by = null; L.job = 0; }      // 戦いなどで手を離した
    if (!L.seen) { const h = hs.find(q => see(q, L.near, SIGHT) || see(q, L.far, SIGHT)); if (h) { L.seen = true; for (const i of L.tiles) this.explored[i] = 1; this.emit({ type: 'shortSeen', id: h.id }); } }
    if (!L.told) { const h = hs.find(q => see(q, L.near, 2.3)); if (h) { L.told = true; this.note(`${h.name}が扉を押してみた。向こう側から閉まっている`, 'sys', h); this.emit({ type: 'shortLocked', id: h.id }); } }
  };
  /** かんぬきを外しに行く。向かっているあいだは true */
  P.shortGo = function (u, dt) {
    const L = this.short; if (!L || L.open || !L.seen || this.mission.exitOpen || this.coop || this.npc.following || (L.by && L.by !== u.id)) return false;
    const mine = L.want ? L.want === u.id : this.groupLeader(u) === u;
    if (!mine) return false;
    const p = { x: L.far.x + L.nx * 0.12, y: L.far.y + L.ny * 0.12 };
    if (L.by !== u.id) {
      if (!L.want) { if (this.time < L.next || L.tries >= 3 || this.foeClose(8)) return false; L.next = this.time + 1; if (Math.hypot(u.x - p.x, u.y - p.y) > 9) return false; }
      const way = findPath(this.map, u.x, u.y, Math.floor(L.far.x), Math.floor(L.far.y)); if (!way || way.length > (L.want ? 30 : 10)) { L.want = null; return false; }
      L.by = u.id; L.job = 0; if (!L.want) L.tries++;
    }
    u.shortT = this.time;
    if (Math.hypot(u.x - p.x, u.y - p.y) > 0.2 && !L.job) { u.action = 'move'; u.pace = 0.9; this.moveToward(u, p.x, p.y, dt, 0.18); return true; }
    if (!L.job) { u.x = p.x; u.y = p.y; this.emit({ type: 'unbar', id: u.id }); }
    L.job += dt; u.action = 'unbar'; u.path = null; u.dirX = L.nx; u.dirY = L.ny;
    if (L.job >= SHORT.open) { L.open = true; L.by = L.want = null; for (const i of L.tiles) this.map.tiles[i] = T.FLOOR; u.shortEnd = this.time + SHORT.rest; for (const h of this.heroes) { h.path = null; h.far = null; } this.note(`${u.name}がかんぬきを外した。近道が通れるようになった`, 'mission', u); this.emit({ type: 'shortOpen', id: u.id }); }
    return true;
  };
  const SHORT = { open: 1.75, rest: 0.6 };
  /** マスターの指示: 近道の扉にさわった */
  P.shortOrder = function (id) {
    const L = this.short; if (!L || L.open || this.state !== 'running' || this.mission.exitOpen) return { ok: false, reason: 'done' };
    if (L.by) return { ok: false, reason: 'now' };
    if (this.foeClose(8)) return { ok: false, reason: 'foes' };
    const ok = this.aliveHeroes().filter(h => !id || h.id === id).map(h => { const p = findPath(this.map, h.x, h.y, Math.floor(L.far.x), Math.floor(L.far.y)); return { h, n: p ? p.length : 999 }; }).sort((a, b) => a.n - b.n)[0];
    if (!ok || ok.n > 11) return { ok: false, reason: 'bar' };
    L.want = ok.h.id; L.seen = true; if (ok.h.order && ok.h.order.type === 'move') ok.h.order = null; return { ok: true, id: ok.h.id };
  };
  P.coopThink = function (u, dt) {
    const c = this.coop, q = c.S[u.id], L = c.L, look = () => { u.face = L.nx ? -1 : 1; };
    if (q) {
      if (c.phase === 'drop') { u.action = 'climb'; u.path = null; look(); return true; }
      if (c.phase === 'act' && L.cliff && q.up <= c.t && u.id !== c.b && ((c.free || (c.free = {}))[u.id] || this.visibleEnemies(u, AGGRO + 1).length)) { c.free[u.id] = true; return false; }      // 上に着いた仲間は、敵がいれば戦う
      if (c.phase === 'act') { const on = q.up <= c.t && L.cliff, p = this.ledgeSpot(on ? q.td : q.d, on ? q.ts : q.s, L); u.x = p.x; u.y = p.y; u.action = 'climb'; u.path = null; look(); return true; }
      const p = this.ledgeSpot(q.d, q.s, L), far = Math.hypot(u.x - p.x, u.y - p.y); u.action = 'move'; u.pace = far > 6 && L.cliff ? 0.8 : 0.95;
      if (far < 0.2 || this.moveToward(u, p.x, p.y, dt, 0.2)) { u.action = 'wait'; look(); }
      return true;
    }
    if (u.order || u.slackT > 0) return false;
    const i = this.aliveHeroes().filter(h => !c.S[h.id]).indexOf(u), p = this.ledgeSpot(2.6 + (i >> 1) * 0.8, i % 2 ? -1.15 : 1.15, L);
    u.action = 'follow'; u.pace = 0.9;
    if (!passable(this.tileAt(p.x, p.y)) || this.moveToward(u, p.x, p.y, dt, 0.35)) { u.action = 'wait'; look(); }
    return true;
  };
  /** 第34版: 先頭の英雄が新しいエリアに入ったら知らせる */
  P.updateArea = function () {
    if (Math.floor(this.time) === this.areaT) return;
    this.areaT = Math.floor(this.time);
    const lead = this.aliveHeroes()[0];
    if (!lead) return;
    const a = areaAt(this.map, lead.x, lead.y);
    if (a && a.name !== this.areaName) {
      this.areaName = a.name;
      this.note(`「${a.name}」に入った`, 'sys');
      this.emit({ type: 'area', name: a.name });
    }
  };

  P.autoRetreat = function () {
    const r = this.tactics.retreat;
    if (r === 'down' && this.summary.deaths > 0) this.finish(false, 'retreat');
    else if (r === 'danger' && (this.summary.deaths > 0 || this.aliveHeroes().some(h => h.hp / h.maxHp < 0.15))) this.finish(false, 'retreat');
  };

  P.heroStatus = function (u, dt) {
    // 第48版: ポーションを飲む早さは性格しだい（慎重は 40%・勇敢は 22%・ほかは 30% を切ったら）。第54版: 初級・中級・上級から選ぶ
    const healAt = u.pers === 'careful' ? 0.4 : u.pers === 'brave' ? 0.22 : 0.3;
    if (u.hp / u.maxHp < healAt) { const k = this.pickPotion(u); if (k && this.usePotion(u, k)) this.potionHeal(u, u, k); }
    // 第48版: 仲間思いの英雄は、近くで倒れそうな仲間（HP 25% 未満）にポーションを渡す
    if (u.pers === 'caring' && !u.fear) {
      const ally = this.aliveHeroes().find(h => h !== u && h.hp / h.maxHp < 0.25 && this.dist(h, u) < 3.5);
      const k = ally && this.pickPotion(ally);
      if (k && this.usePotion(ally, k, u)) this.potionHeal(ally, u, k);
    }
    if (u.bleed > 0) {
      u.bleedT -= dt;
      if (u.bleedT <= 0) {
        u.bleedT = 2; u.bleed--;
        const amt = Math.max(1, Math.round(u.maxHp * D.STATUS.bleed.dmg));
        u.hp = Math.max(0, u.hp - amt);
        u.stats.taken += amt;
        this.emit({ type: 'hit', from: u.id, to: u.id, amount: amt, bleed: true, kind: 'bleed' });
        if (u.hp === 0) { this.kill(u, null); }
      }
    }
  };

  // 移動: 目標に向かって経路をたどる
  P.moveToward = function (u, tx, ty, dt, stopDist) {
    const d = Math.hypot(tx - u.x, ty - u.y);
    if (d <= (stopDist || 0.15)) { u.path = null; return true; }
    if (u.side === 'hero' && !this.fort && !passable(this.tileAt(u.x, u.y))) {      // 第117版: 壁や裂け目のマスに半分入ってしまうと道が見つからないので、先に床へ戻る
      const p = this.freeNear(Math.round(u.x), Math.round(u.y), this.map.tiers && u.tierAt != null ? u.tierAt : null), dd = Math.hypot(p.x - u.x, p.y - u.y), sp = Math.min(dd, PACE * dt); if (dd > 0.01) { u.x += (p.x - u.x) / dd * sp; u.y += (p.y - u.y) / dd * sp; }
      u.path = null; u.moving = true; return false;
    }
    const gx = Math.round(tx), gy = Math.round(ty);
    if (!u.path || u.pathT <= 0 || !u.goal || u.goal.x !== gx || u.goal.y !== gy) {
      u.path = findPath(this.map, u.x, u.y, gx, gy, this.fort ? (u.side === 'enemy' ? this.fort.mask : this.fort.solid) : null) || [];
      u.goal = { x: gx, y: gy };
      u.pathT = 1.2;
    }
    u.pathT -= dt;
    const next = u.path[0] || { x: tx, y: ty }, blind = !u.path.length;
    const sp = PACE * (u.pace || 1) * Math.sqrt((u.spd || 90) / 100) * (u.fear > 0 ? 0.8 : 1) * dt;
    const dx = next.x - u.x, dy = next.y - u.y, dd = Math.hypot(dx, dy);
    const ox = u.x, oy = u.y;
    if (dd <= sp) { u.x = next.x; u.y = next.y; if (u.path.length) u.path.shift(); }
    else { u.x += dx / dd * sp; u.y += dy / dd * sp; }
    // 第50版: 魔物は城壁を通り抜けられない（道が見つからず、まっすぐ進もうとしたときも止める）
    if (this.fort) {
      const mk = u.side === 'enemy' ? this.fort.mask : this.fort.solid, W = this.map.w, ni = Math.round(u.y) * W + Math.round(u.x);
      const oi = Math.round(oy) * W + Math.round(ox);
      // 城のときは、壁のマス（城壁・建物）にも入らない
      // 門が閉じているあいだは、英雄も門から外へは出られない（第62版: 町の防衛は通れる）
      if ((mk[ni] && !mk[oi]) || (this.fort.castle && !passable(this.map.tiles[ni]) && passable(this.map.tiles[oi]))
        || (this.fort.castle && !this.fort.town && u.side !== 'enemy' && !this.fort.breached && this.inCastleHold({ x: ox, y: oy }) && !this.inCastleHold(u))
        || (u.side === 'enemy' && this.fenceGrid && this.fenceGrid[ni] && this.fenceGrid[ni] !== this.fenceGrid[oi])) { u.x = ox; u.y = oy; u.path = null; return false; }   // 第62版: 町の門は英雄なら通れる（打って出る）。魔物は柵を越えられない
    }
    if (blind && u.side === 'hero' && !this.fort && passable(this.tileAt(ox, oy)) && !passable(this.tileAt(u.x, u.y))) { u.x = ox; u.y = oy; u.path = null; return false; }      // 第117版: 道がないとき、まっすぐ壁へ入らない
    if (this.map.lv && !canMove(this.map, ox, oy, u.x, u.y)) {   // 第80版: 段差は坂・階段からだけ。角で引っかかったら、横すべりか、いまのマスの真ん中へ寄る
      const mx = u.x - ox, my = u.y - oy;
      if (canMove(this.map, ox, oy, ox + mx, oy)) { u.x = ox + mx; u.y = oy; }
      else if (canMove(this.map, ox, oy, ox, oy + my)) { u.x = ox; u.y = oy + my; }
      else {
        const cx = Math.round(ox) - ox, cy = Math.round(oy) - oy, cd = Math.hypot(cx, cy), st = Math.hypot(mx, my);
        if (cd > 0.01) { const k = Math.min(1, st / cd); u.x = ox + cx * k; u.y = oy + cy * k; } else { u.x = ox; u.y = oy; }
        u.path = null; u.pathT = 0;
      }
    }
    if (Math.abs(dx) > 0.05) u.face = dx < 0 ? -1 : 1;
    if (dd > 0.01) { u.dirX = dx / dd; u.dirY = dy / dd; }
    u.moving = true;
    u.running = (u.pace || 1) >= 1.1 || (u.side === 'hero' && u.action === 'move' && !!(u.target && u.target.alive));   // 第75版: 駆けている（絵を小走りにする）
    if (u.side === 'hero') this.reveal(u.x, u.y, this.region ? 5 : SIGHT);   // 第34版: 大地図は見える範囲を少し狭く
    return false;
  };

  P.visibleEnemies = function (u, range) {
    return this.aliveEnemies().filter(e => {
      if (e.hidden) return false;                     // 第40版: 待ち伏せ中の魔物は見えない
      const d = this.dist(e, u);
      const r = this.tileAt(e.x, e.y) === T.BUSH ? range * 0.6 : range;
      return d <= r && lineOfSight(this.map, u.x, u.y, e.x, e.y);
    });
  };

  P.pickTarget = function (u, foes) {
    if (u.order && u.order.type === 'target') { const t = this.enemies.find(e => e.id === u.order.arg && e.alive); if (t) return t; u.order = null; }
    if (!foes.length) return null;
    const tac = Object.assign({}, this.tactics, u.tacOverride || {});
    let mode = tac.target;
    if (u.pers === 'whimsical' && this.rng() < 0.2) return foes[Math.floor(this.rng() * foes.length)];
    if (mode === 'auto') mode = { brave: 'strong', careful: 'weak' }[u.pers] || 'front';
    if (mode === 'weak') return foes.reduce((m, f) => (f.hp < m.hp ? f : m));
    if (mode === 'strong') return foes.find(f => f.boss) || foes.reduce((m, f) => (f.atk > m.atk ? f : m));
    return foes.reduce((m, f) => (this.dist(f, u) < this.dist(m, u) ? f : m));
  };

  // 英雄の思考
  /** 第40版: リーダーの鼓舞（仲間がおびえたり、倒れそうなとき。恐怖を消し、攻撃を上げる） */
  P.tryRally = function (u) {
    if ((u.rallyCd || 0) > 0 || u.fear > 0) return;
    const allies = this.aliveHeroes().filter(h => this.dist(h, u) < 7);
    const scared = allies.filter(h => h.fear > 0).length, weak = allies.some(h => h.hp / h.maxHp < 0.3);
    if (scared < 2 && !(weak && this.aliveEnemies().some(e => this.dist(e, u) < 6))) return;
    u.rallyCd = 28;
    for (const h of allies) { h.fear = 0; h.atkUpT = Math.max(h.atkUpT || 0, 6); }
    this.emit({ type: 'rally', id: u.id });
    this.note(`${u.name}が仲間を鼓舞した（恐怖が消え、攻撃が上がる）`, 'order', u);
  };
  // ---------- 第102版: 影縫い。少し離れた所で影に沈み、敵の影から出て斬る ----------
  //   reach = 沈める距離 / sink = 沈みきるまで / glide = 影で進む / rise = 敵の影から出て斬るまで（秒）。影のあいだは攻撃が当たらない
  const SHADOW = { tech: 'kagenui', reach: 4.6, sink: 0.2, glide: 0.2, rise: 0.2 };
  /** いま技を使ってよいか（作戦・ボス・体力・命令） */
  P.skillAllowed = function (u) {
    const tac = Object.assign({}, this.tactics, u.tacOverride || {});
    return u.skillT <= 0 && ((u.order && u.order.type === 'skill') || u.fuseCast || tac.skill === 'now' || this.aliveEnemies().some(e => e.boss && this.dist(e, u) < 10) || u.hp / u.maxHp < 0.35);
  };
  // ---------- 第115版: 打ち上げ → 空中の連続斬り → 召喚 ----------
  //   up 打ち上げの時刻 / air 駆け抜けて斬る時刻（宙の敵ぜんぶ） / fin 急降下 / help 仲間が追い打ちする時刻 / call 召喚の時刻 / beam 光線の時刻 / end 終わり。ボスは打ち上がらず、その場でひるむ
  const COMBO = { chikage: { up: 0.4, air: [0.9, 1.2, 1.5], fin: 2.0, help: 2.3, call: 2.7, beam: 3.4, end: 4.1, pow: { up: 0.3, air: 0.4, fin: 0.7, help: 0.6, beam: 1 }, max: 3, r: 1.9 } };
  P.comboBegin = function (u, target, sk) {
    const M = COMBO[sk.id];
    u.combo = { t: 0, i: 0, sk, M, to: target, list: [], x: u.x, y: u.y }; u.action = 'skill'; u.charging = false; u.path = null; u.target = target;
    target.stunT = Math.max(target.stunT || 0, target.boss ? 0.4 : M.up + 0.2);
    this.emit({ type: 'skill', from: u.id, to: target.id, name: sk.name, skill: 'multi', tech: sk.id, combo: true, x: target.x, y: target.y });
    this.usedSkill(u, sk);
  };
  P.comboEnd = function (u) {
    const c = u.combo; if (!c) return; u.combo = null;
    for (const e of c.list) if (e.air) { e.air = null; e.recT = Math.max(e.recT || 0, 0.6); this.emit({ type: 'land', id: e.id }); }
  };
  P.comboStep = function (u, dt) {
    const c = u.combo, M = c.M, a = c.t, b = c.t += dt, at = (k) => a < k - 1e-6 && b >= k - 1e-6; u.action = 'skill';
    const live = () => c.list.filter(e => e.alive), hit = (by, e, m, kind) => this.damage(by, e, m, true, true, kind || 'skill');
    if (at(M.up)) {
      c.list = this.aliveEnemies().filter(e => !e.hidden && this.dist(e, c.to) < M.r).sort((p, q) => this.dist(p, c.to) - this.dist(q, c.to)).slice(0, M.max);
      if (!c.list.length) { u.combo = null; u.skillT = Math.min(u.skillT, 1); return; }
      for (const e of c.list) {
        e.stunT = Math.max(e.stunT || 0, e.boss ? 0.6 : M.beam - M.up + 0.3); e.wind = e.dash = null; if (!e.boss) e.air = { hold: true };
        this.emit({ type: 'launch', id: e.id, from: u.id, heavy: !!e.boss }); hit(u, e, M.pow.up);
      }
    }
    for (const k of M.air) if (at(k)) { const L = live(); this.emit({ type: 'airPass', from: u.id, ids: L.map(e => e.id), i: c.i++ }); for (const e of L) hit(u, e, M.pow.air); }
    if (at(M.fin)) { const L = live(); this.emit({ type: 'airFin', from: u.id, ids: L.map(e => e.id) }); for (const e of L) hit(u, e, M.pow.fin); }
    if (at(M.help)) {
      const e = live()[0], h = e && this.aliveHeroes().filter(h => h !== u && !h.healer && !h.chant && !h.combo && !h.shadow && !h.dash && !(h.fleeT > 0) && !(h.slackT > 0) && this.dist(h, e) < Math.max(3.2, h.range + 0.5) && lineOfSight(this.map, h.x, h.y, e.x, e.y)).sort((p, q) => this.dist(p, e) - this.dist(q, e))[0];
      if (h) { this.emit({ type: 'airHelp', from: h.id, to: e.id, leap: melee(h) }); h.face = e.x < h.x ? -1 : 1; h.atkT = Math.max(h.atkT, 0.6); this.damage(h, e, M.pow.help, true, true, melee(h) ? 'skill' : 'shot'); }
    }
    if (at(M.call)) this.emit({ type: 'call', from: u.id, to: c.to.id, x: c.to.x, y: c.to.y, dur: M.beam - M.call, end: M.end - M.beam });
    if (at(M.beam)) {
      this.emit({ type: 'beam', from: u.id, ids: c.list.map(e => e.id) }); for (const e of c.list) if (e.air) e.air.hold = false;
      const dx = c.to.x - u.x, dy = c.to.y - u.y, L = Math.hypot(dx, dy) || 1;            // 光線は、狙った敵のうしろまで届く
      for (const e of this.aliveEnemies()) { const px = e.x - u.x, py = e.y - u.y, f = (px * dx + py * dy) / L, s = Math.abs(px * dy - py * dx) / L; if (c.list.includes(e) || (!e.hidden && f > 0 && f < 6 && s < 0.9)) hit(u, e, M.pow.beam); }
    }
    if (b >= M.end - 1e-6) this.comboEnd(u);
  };
  P.shadowBegin = function (u, target) {
    u.shadow = { t: 0, to: target, sk: u.skill, risen: false }; u.charging = false; u.path = null; u.action = 'skill';
    this.emit({ type: 'sink', id: u.id, to: target.id });
  };
  P.shadowStep = function (u, dt) {
    const s = u.shadow; s.t += dt; u.action = 'skill';
    if (!s.to.alive) {                                       // 影で進むあいだに倒れたら、近くの別の敵へ。いなければ、その場に出る
      const near = this.aliveEnemies().filter(e => !e.hidden && this.dist(e, u) < SHADOW.reach + 1 && this.flatLine(u, e.x, e.y)).sort((a, b) => this.dist(a, u) - this.dist(b, u))[0];
      if (near && !s.risen) s.to = near;
      else { if (!s.risen) this.emit({ type: 'rise', id: u.id }); u.shadow = null; u.skillT = Math.min(u.skillT, 1); return; }
    }
    const e = s.to;
    if (!s.risen && s.t >= SHADOW.sink + SHADOW.glide - 1e-6) {
      s.risen = true;
      const [fx, fy] = this.facingOf(e), r = Math.min(1.05, u.range - 0.1);
      for (const a of [Math.PI, 2.3, -2.3, 1.5, -1.5, 0]) {    // 背中の側から順に、立てる場所を探す
        const x = e.x + (fx * Math.cos(a) - fy * Math.sin(a)) * r, y = e.y + (fx * Math.sin(a) + fy * Math.cos(a)) * r;
        if (this.flatLine(e, x, y) && this.roomAt(u, x, y)) { u.x = x; u.y = y; break; }
      }
      u.face = e.x < u.x ? -1 : 1;
      this.emit({ type: 'rise', id: u.id, to: e.id });
    }
    if (s.risen && s.t >= SHADOW.sink + SHADOW.glide + SHADOW.rise - 1e-6) {
      u.shadow = null; u.target = e;
      this.emit({ type: 'skill', from: u.id, to: e.id, name: s.sk.name, skill: s.sk.type, tech: s.sk.id, x: e.x, y: e.y });
      this.usedSkill(u, s.sk);
      this.damage(u, e, s.sk.mult, s.sk.sure, false, 'skill');
    }
  };

  /** 第102版: 見えていても、段差や壁を大きく回り込まないと届かない相手か（1.5 秒ごとに調べ直す） */
  P.detour = function (u, t) {
    const d = this.dist(u, t);
    if (d <= u.range + 0.2) return false;      // 第117版: まっすぐ見えていても、裂け目の向こうなど道が遠いことがあるので、道で確かめる
    const m = u.far || (u.far = {}), k = m[t.id];
    if (k && this.time < k.until) return k.v;
    const p = findPath(this.map, u.x, u.y, t.x, t.y, this.fort ? this.fort.solid : null), v = !p || p.length > d + 3;
    m[t.id] = { v, until: this.time + 1.5 };
    return v;
  };
  /** 第108版: 詠唱。唱え終えるまで動かない。ふつうの攻撃では止まらず、吹き飛ばされたとき・「下がれ」「動け」の指示・HP が 2 割を切ったときは途切れる */
  const CHANT_HP = 0.2;
  /** 第113版: 唱え始める。cure = 仲間を癒やす術。戻り値が true なら、唱え始めた */
  P.chantStart = function (u, sk, target, cure) {
    u.chant = { t: sk.chant, sk, target, cure: !!cure, force: !!(u.order && u.order.type === 'skill') }; u.action = 'chant'; u.charging = false; u.path = null;
    this.emit({ type: 'chant', from: u.id, to: target.id, tech: sk.id, dur: sk.chant, x: target.x, y: target.y });
  };
  /** 自分の判断では、HP が 2 割を切ると唱えられない（「技を使え」と命じられたときは、最後まで唱える） */
  P.canChant = function (u) { return u.hp / u.maxHp >= CHANT_HP || !!(u.order && u.order.type === 'skill'); };
  P.chantStep = function (u, dt) {
    const c = u.chant; u.action = 'chant';
    if ((u.order && (u.order.type === 'flee' || u.order.type === 'move')) || (!c.force && u.hp / u.maxHp < CHANT_HP)) { this.chantBreak(u); return; }
    if (c.cure) { if ((c.t -= dt) <= 0) { u.chant = null; this.healAll(u, c.sk); u.action = 'heal'; } return; }
    if (!c.target.alive) {                                   // 唱えているあいだに倒れたら、近くの別の敵へ
      const e = this.visibleEnemies(u, u.range + 1).filter(q => q.alive).sort((a, b) => this.dist(a, u) - this.dist(b, u))[0];
      if (!e) { this.chantBreak(u); return; }
      c.target = e;
    }
    if ((c.t -= dt) > 0) return;
    u.chant = null; u.skill = c.sk; u.skillT = 0; u.chanted = true; this.attack(u, c.target); u.chanted = false;
  };
  /** 仲間みんなを癒やす技 */
  P.healAll = function (u, sk) {
    u.skillT = sk.cd * 3.5 * CD * (u.cdMul || 1); this.nextSkill(u); u.atkT = 1.4 * CD * 100 / u.spd; this.summary.skills++; u.stats.acts++;
    this.emit({ type: 'skill', from: u.id, name: sk.name, skill: sk.type, tech: sk.id, x: u.x, y: u.y });
    this.usedSkill(u, sk);
    for (const a of this.aliveHeroes()) if (this.dist(a, u) < 7) this.heal(u, a, sk.mult, sk.id);
    if (u.order && u.order.type === 'skill') u.order = null;
  };
  P.chantBreak = function (u) { if (!u.chant) return; u.chant = null; u.atkT = Math.max(u.atkT, 0.4); this.emit({ type: 'chantBreak', id: u.id }); };
  P.heroThink = function (u, dt) {
    u.moving = false;
    u.pace = 1;
    if (u.shadow) { this.shadowStep(u, dt); return; }
    if (u.combo) { this.comboStep(u, dt); return; }
    if (u.chant) { this.chantStep(u, dt); return; }
    // 第100版: 突撃の途中で相手が倒れた・見失った・逃げ出したら、突撃をやめる（前は低い姿勢のまま、土ぼこりを上げて歩き続けた）
    if (u.charging && ((u.chargeT -= dt) <= 0 || !u.target || !u.target.alive || u.fleeT > 0)) u.charging = false;
    if (u.dash) {                                                                       // 第92版
      const d0 = u.dash;
      if (d0.foot && this.heavies && this.heavies.length && this.reactHeavy(u)) { if (u.dash === d0) u.dash = null; return; }   // 足を使っている途中でも、大技には備える
      this.stepDash(u, dt); return;
    }
    if (this.heavies && this.heavies.length && this.reactHeavy(u)) return;
    if (u === this.leader()) this.tryRally(u);
    const T0 = this.tactics;
    if (u.order && this.time > u.order.until) u.order = null;
    if (this.coop && this.coopThink(u, dt)) return;
    if (this.gc && this.gateThink(u, dt)) return;      // 第118版: 石板と扉
    if (u.shortEnd > this.time) { u.action = 'unbar'; return; }
    if (u.slackT > 0) { u.slackT -= dt; u.action = 'slack'; return; }
    if (u.think <= 0) {
      u.think = 0.8 + this.rng() * 0.4;
      if (!u.order && this.rng() < disobeyChance(u.trust) * 0.12) {
        const slackP = u.trust < 25 ? 0.6 : u.pers === 'whimsical' ? 0.4 : 0.15;
        if (this.rng() < slackP) { u.slackT = 3 + this.rng() * 3; u.stats.slack++; this.summary.slacked++; this.summary.disobeyed++; this.note(`${u.name}がサボっている`, 'slack', u); u.action = 'slack'; return; }
      }
      this.maybePropose(u);
    }
    if (u.order && u.order.type === 'flee') { this.flee(u, dt); return; }
    if (u.order && u.order.type === 'move') {
      u.action = 'move';
      if (this.moveToward(u, u.order.arg.x, u.order.arg.y, dt, 0.3)) { if (this.defense && this.defense.town && !this.defense.done) u.post = { x: u.order.arg.x, y: u.order.arg.y }; u.order = null; }   // 第62版: 町の防衛では、指示で動いた場所がその英雄の持ち場になる
      this.fightIfInRange(u);
      return;
    }
    // 第62版: 町の防衛。準備のあいだは持ち場で待つ。群れが来たら、深手の英雄は門の中へ下がる
    const dTown = this.defense && this.defense.town && !this.defense.done ? this.defense : null;
    if (dTown && !u.order) {
      if (!dTown.started) { u.target = null; const p = u.post; if (p && Math.hypot(u.x - p.x, u.y - p.y) > 0.6) { u.action = 'move'; this.moveToward(u, p.x, p.y, dt, 0.3); } else u.action = 'wait'; return; }
      if (this.townRetreat(u, dt)) return;
    }
    if (u.restT > 0) {                                                                  // 第95版: 交代で下がったあいだは、息を整える
      u.restT -= dt;
      const f = this.aliveEnemies().filter(e => this.dist(e, u) < 6);
      if (f.length && !f.some(e => e.target === u && this.dist(e, u) < 2.5)) { u.action = 'wait'; u.face = f[0].x < u.x ? -1 : 1; return; }
      u.restT = 0;
    }
    if (this.trySwitch(u)) return;
    // 自分の判断で逃げる（HP が少ないとき）
    const foesNear = this.visibleEnemies(u, AGGRO + 1);
    const fleeLine = STANCE[T0.stance].flee + (u.pers === 'careful' ? 0.1 : 0) - (u.pers === 'brave' ? 0.1 : 0);
    if (u.fleeT > 0 || (foesNear.length && !(u.braceT > this.time) && u.hp / u.maxHp < fleeLine && !u.healer && !(u.order && u.order.type === 'target') && !(u.fuseCast || (u.skillT <= 1.5 && this.fusionReady(u))))) {   // 第94版: 合成が起きそうなときは、踏みとどまって技を出す
      if (u.fleeT <= 0) {
        // 第102版: だれにも傷つけられていないのに「逃げる → 戻る」をくり返すときは、覚悟を決めて 20 秒は戦う
        u.fleeN = u.fleeHp === u.hp ? (u.fleeN || 0) + 1 : 1; u.fleeHp = u.hp;
        if (u.fleeN > 3) { u.fleeN = 0; u.braceT = this.time + 20; }
        u.fleeT = 3; this.summary.fled++; this.emit({ type: 'flee', id: u.id }); }
      u.fleeT -= dt;
      this.flee(u, dt);
      return;
    }
    // 回復役
    if (u.healer) {
      const tac = Object.assign({}, T0, u.tacOverride || {});
      const allies = this.aliveHeroes();
      const needy = allies.filter(a => a.hp / a.maxHp < tac.healLine && this.dist(a, u) < 7).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
      if (needy.length) {
        const sk = u.skill;
        const force = u.order && u.order.type === 'skill';
        if (sk && sk.type === 'heal_all' && u.skillT <= 0 && (!sk.chant || this.canChant(u)) && (force || needy.length >= 2 || needy[0].hp / needy[0].maxHp < 0.3)) {
          if (u.atkT <= 0) { if (sk.chant) { this.chantStart(u, sk, u, true); return; } this.healAll(u, sk); }
          u.action = 'heal';
          return;
        }
        const t = needy[0];
        if (this.dist(t, u) > 4.5) { u.action = 'move'; this.moveToward(u, t.x, t.y, dt, 3.5); return; }
        if (u.atkT <= 0) { u.atkT = 1.5 * CD * 100 / u.spd; u.atkGap = u.atkT; this.heal(u, t, 1.0); u.stats.acts++; }
        else if (foesNear.length) { const f = foesNear.reduce((m, e) => (this.dist(e, u) < this.dist(m, u) ? e : m)), d = this.dist(f, u); if (d < 3.6 && this.footwork(u, f, d, 9)) return; }   // 第95版: 癒やす合間も、敵から離れる
        u.action = 'heal';
        return;
      }
    }
    // 第50版: 防衛中は、灯から離れすぎない（追いかけすぎたら灯へ戻る）
    const dfs = this.defense;
    // 第62版: 町の防衛。持ち場から離れすぎない（近接は 7 マス・弓や魔法は 3 マス）。持ち場の近くの敵と戦い、敵がいなければ持ち場へ戻る
    if (dfs && dfs.town && dfs.started && !dfs.done && !(u.order && u.order.type === 'target')) {
      const p = this.townPost(u), ranged = u.range > 2.2, leash = ranged ? 3 : 7;
      const far = Math.hypot(u.x - p.x, u.y - p.y);
      if (far > leash) { u.action = 'move'; u.target = null; this.moveToward(u, p.x, p.y, dt, 0.4); this.fightIfInRange(u); return; }
      const foes = foesNear.filter(f => Math.hypot(f.x - p.x, f.y - p.y) < leash + (ranged ? u.range : 2));
      const t = foes.length ? this.pickTarget(u, foes) : null;
      if (t) { this.engage(u, t, dt); return; }
      u.target = null;
      if (far > 0.6) { u.action = 'move'; this.moveToward(u, p.x, p.y, dt, 0.3); return; }
      u.action = 'guard'; u.face = 1;
      return;
    }
    // 城のときは、城の中ならどこで戦ってもよい（外へ出たら城主のもとへ戻る）
    if (dfs && !dfs.town && dfs.started && !dfs.done && !u.order && (this.fort && this.fort.castle ? !this.inCastleHold(u) : this.dist(u, dfs.o) > (this.fort ? FORT_R + 3 : 6))) { u.action = 'move'; u.target = null; this.moveToward(u, dfs.o.x, dfs.o.y, dt, 2); this.fightIfInRange(u); return; }
    // 城で門が閉じているあいだ、近くに魔物がいなければ門の内側へ向かう（扉ごしに門を叩く魔物と戦う）
    if (dfs && !dfs.town && dfs.started && !dfs.done && !u.order && this.fort && this.fort.castle && !this.fort.breached && !foesNear.length) {
      const g = this.fort.gateAt, k = this.heroes.indexOf(u), gx = g.x + (k % 2 ? 1 : 0) * (this.fort.sides[0].tiles.some(t => t.x === g.x + 1) ? 1 : -1), gy = g.y - Math.floor(Math.max(0, k) / 2) * (u.range > 2 ? 2 : 1);
      if (Math.hypot(u.x - gx, u.y - gy) > 0.6) { u.action = 'move'; u.target = null; this.moveToward(u, gx, gy, dt, 0.3); this.fightIfInRange(u); return; }
    }
    // 戦う
    // 第119版: 祭壇が見つかっている浄化では、大きく回り込まないと届かない敵を追わない（祭壇の目の前で、崖や水路の向こうの敵を見つけるたびに引き返していた）
    const pray = this.mission.kind === 'purify' && this.mission.revealed && this.spots.some(sp => !sp.done && this.explored[sp.y * this.map.w + sp.x]);
    if (pray && u.chase && !u.chase.altar && this.detour(u, u.chase.t)) u.chase = null;
    if (foesNear.length || (u.order && u.order.type === 'target')) {
      // 第102版: 遠回りして追っている間と、先頭についていく仲間は、回り込まないと届かない敵に気を取られない（襲ってきた敵とは戦う）
      const c = u.chase && u.chase.t.alive && !u.chase.t.hidden && this.time < u.chase.until ? u.chase : null;
            // 第117版: すぐ届く敵がいるあいだは、遠回りしないと届かない敵を狙わない（一歩ごとに狙いが入れ替わって、行ったり来たりしていた）。遠くからこちらに気づいただけの敵にも、追うのをやめない
      const easy = foesNear.filter(f => !this.detour(u, f)), hits = (f) => f.target && this.dist(f, u) <= (f.range || 1.4) + 1;
      const target = this.pickTarget(u, u.order && u.order.type === 'target' ? foesNear : pray && !c ? easy : c ? foesNear.filter(f => f === c.t || hits(f) || (this.dist(f, u) < 3 && easy.includes(f))) : this.groupLeader(u) !== u ? foesNear.filter(f => f.target || easy.includes(f)) : easy.length ? easy : foesNear);
      if (target) {
        u.help = false;
        this.engage(u, target, dt);
        // 第102版: 段差や壁を回り込んで向かう相手は覚えておく（途中で見えなくなっても引き返さない）
        const far = u.action === 'move' && u.path && (!this.flatLine(u, target.x, target.y) || u.path.length > 3);      // 第117版: 見えていても、着くまで少しかかる相手は覚えておく（途中で見失うたびに引き返していた）
        u.chase = far ? { t: target, until: this.time + 6 + u.path.length * 1.2, altar: !!(c && c.t === target && c.altar) } : null;
        return;
      }
    }
    if (u.chase) {
      const c = u.chase;
      if (c.t.alive && !c.t.hidden && this.time < c.until) { u.help = false; this.engage(u, c.t, dt); return; }
      u.chase = null;
    }
    // 仲間が戦っていれば加勢する
    const busy = this.aliveHeroes().find(h => h !== u && !h.help && !(h.chase && h.target && this.detour(u, h.target)) && h.target && h.target.alive && h.target.side === 'enemy' && this.dist(h, u) < (this.groupLeader(h) === this.groupLeader(u) ? 10 : 5) && (!this.map.tiers || this.tier(h) === this.tier(u)));      // 第118版: 別の組へは、すぐそばのときだけ加勢する
    if (busy && this.dist(busy.target, u) < 12) { u.help = true; this.engage(u, busy.target, dt); return; }      // 第117版: 加勢している仲間への加勢はしない（だれも見ていない敵を、互いに追い続けていた）
    u.target = null; u.help = false;
    this.pursueMission(u, dt);
  };

  P.fightIfInRange = function (u) {
    if (u.atkT > 0) return;
    const foes = this.visibleEnemies(u, u.range + 0.2);
    if (foes.length) this.attack(u, foes[0]);
  };

  P.flee = function (u, dt) {
    u.action = 'flee';
    const foes = this.aliveEnemies().filter(e => this.dist(e, u) < 9);
    if (!foes.length) { u.fleeT = 0; if (u.order && u.order.type === 'flee') u.order = null; return; }
    let ax = 0, ay = 0;
    for (const f of foes) { const d = Math.max(0.5, this.dist(f, u)); ax += (u.x - f.x) / d; ay += (u.y - f.y) / d; }
    const healer = this.aliveHeroes().find(h => h.healer && h !== u);
    let tx = u.x + ax * 3, ty = u.y + ay * 3;
    if (healer && this.dist(healer, u) > 2) { tx = (tx + healer.x) / 2; ty = (ty + healer.y) / 2; }
    tx = Math.max(1, Math.min(this.map.w - 2, tx)); ty = Math.max(1, Math.min(this.map.h - 2, ty));
    const p = this.freeNear(Math.round(tx), Math.round(ty));
    this.moveToward(u, p.x, p.y, dt, 0.3);
  };

  P.engage = function (u, target, dt) {
    u.target = target;
    const d = this.dist(u, target);
    const range = u.range + ((this.tileAt(u.x, u.y) === T.HIGH || elev(this.map, u.x, u.y) > elev(this.map, target.x, target.y)) && u.range > 2 ? 1 : 0);   // 第80版: 段の上からも
    // 第102版: 影縫いは、少し離れた所から使う
    if (u.skill && u.skill.id === SHADOW.tech && u.atkT <= 0 && d > range && d <= SHADOW.reach && !target.hidden && this.skillAllowed(u) && this.flatLine(u, target.x, target.y)) { this.attack(u, target); return; }
    // 第40版: 突撃（近接の英雄が、少し離れた敵へ駆け寄る。最初の一撃が強い）
    if (u.range <= 1.6 && !u.charging && (u.chargeCd || 0) <= 0 && d > 2.6 && d < 5.5 && (u.cls === 'swordsman' || u.cls === 'warrior') && lineOfSight(this.map, u.x, u.y, target.x, target.y)) {
      u.charging = true; u.chargeCd = 7; u.chargeT = 3;
      this.emit({ type: 'charge', id: u.id, to: target.id });
    }
    if (u.charging) { u.pace = 2.3; if (d <= range) { u.charging = false; u.chargeBonus = 1.35; u.pace = 1; } }
    if (!u.charging && this.tryFlank(u, target, d)) return;
    if (d > range || (u.range > 2 && !lineOfSight(this.map, u.x, u.y, target.x, target.y))) {
      u.action = 'move';
      this.moveToward(u, target.x, target.y, dt, u.range > 2 ? Math.min(range - 0.3, Math.max(1.5, d - 1)) : range - 0.2);
      return;
    }
    // 第40版: 弓・魔法は近寄られると下がって撃つ（引き撃ち）
    if (u.range > 2 && d < 1.6 && (u.pers === 'careful' || u.cls === 'archer' || u.cls === 'mage') && (target.range || 1.4) < 2) { const p = this.freeNear(Math.round(u.x + (u.x - target.x)), Math.round(u.y + (u.y - target.y)), this.map.tiers ? this.tier(u) : null); this.moveToward(u, p.x, p.y, dt, 0.2); }
    u.face = target.x < u.x ? -1 : 1;
    if (u.atkT <= 0) this.attack(u, target);
    else if (this.footwork(u, target, d, range)) return;
    else if (u.action !== 'skill' || u.atkT < 0.6) u.action = 'attack';
  };

  P.attack = function (u, target) {
    const sk = u.skill;
    const force = u.order && u.order.type === 'skill';
    let allow = u.chanted || this.skillAllowed(u);                                      // 第113版: 唱え終えた技は、必ず放つ
    const born = !!(sk && sk.fused && u.fuseCast);                                      // 生まれたばかりの技は、唱えずに放つ
    // 第114版: 合成技のカットイン（画面で遊ぶときだけ。1回の戦いで1人1回）。ここでは知らせるだけで、次の一手で詠唱か技に入る。生まれた直後は、合成の演出で見せたばかりなので出さない
    if (this.cutins && sk && allow && sk.fused && !u.chanted && !born && !u.cutShown && this.cutins.includes(u.heroId) && (!sk.chant || this.canChant(u))) {
      u.cutShown = true; u.atkT = 0; this.emit({ type: 'cutin', from: u.id, tech: sk.id });
      return;
    }
    u.atkT = u.atkGap = 1.6 * CD * 100 / u.spd;
    u.stats.acts++;
    u.face = target.x < u.x ? -1 : 1;
    if (allow && !u.chanted && this.tryFuse(u, sk)) { u.action = 'skill'; return; }          // 生まれた技は、次の一手ですぐ放つ
    if (sk && allow && sk.fused) u.fuseCast = false;
    if (sk && allow && sk.chant && !u.chanted && !born && sk.type !== 'heal_all') {
      if (this.canChant(u)) { this.chantStart(u, sk, target); return; }
      allow = false;                                                                    // 弱っていて唱えられないときは、ふつうに攻撃する
    }
    if (sk && allow && sk.type === 'castle') {
      u.skillT = sk.cd * 3.5 * CD * (u.cdMul || 1); this.nextSkill(u); u.tauntT = 6; u.guardT = 4; this.summary.skills++;
      for (const e of this.aliveEnemies()) if (this.dist(e, u) < 6) e.target = u;
      for (const a of this.aliveHeroes()) if (this.dist(a, u) < 7) { a.defUpT = 6; a.atkUpT = 6; }
      this.emit({ type: 'skill', from: u.id, name: sk.name, skill: 'taunt', tech: sk.id, x: u.x, y: u.y });
      this.fields.push({ u, sk, x: u.x, y: u.y, r: 4, t: 2.4, gap: 1, n: 1 });
      this.usedSkill(u, sk);
      u.action = 'skill'; if (force) u.order = null;
      return;
    }
    if (sk && allow && sk.type === 'taunt') {
      u.skillT = sk.cd * 3.5 * CD * (u.cdMul || 1); this.nextSkill(u); u.tauntT = 6; u.guardT = 4; this.summary.skills++;
      for (const e of this.aliveEnemies()) if (this.dist(e, u) < 6) e.target = u;
      if (sk.partyDef) for (const a of this.aliveHeroes()) if (this.dist(a, u) < 7) a.defUpT = 8;
      this.emit({ type: 'skill', from: u.id, name: sk.name, skill: 'taunt', tech: sk.id, x: u.x, y: u.y });
      this.usedSkill(u, sk);
      u.action = 'skill'; if (force) u.order = null;
      return;
    }
    if (sk && allow && sk.id === SHADOW.tech) {
      u.skillT = sk.cd * 3.5 * CD * (u.cdMul || 1); this.nextSkill(u); this.summary.skills++;
      if (force) u.order = null;
      this.shadowBegin(u, target); u.shadow.sk = sk;
      return;
    }
    if (sk && allow && sk.type === 'chain' && COMBO[sk.id]) {
      u.skillT = sk.cd * 3.5 * CD * (u.cdMul || 1); this.nextSkill(u); this.summary.skills++; if (force) u.order = null;
      this.comboBegin(u, target, sk); return;
    }
    if (sk && allow && (sk.type === 'single' || sk.type === 'multi' || sk.type === 'aoe' || sk.type === 'chain' || sk.type === 'storm')) {
      u.skillT = sk.cd * 3.5 * CD * (u.cdMul || 1); this.nextSkill(u); this.summary.skills++;
      this.emit({ type: 'skill', from: u.id, to: target.id, name: sk.name, skill: sk.type === 'chain' ? 'multi' : sk.type === 'storm' ? 'aoe' : sk.type, tech: sk.id, x: target.x, y: target.y });
      this.usedSkill(u, sk);
      if (sk.type === 'single') { this.damage(u, target, sk.mult, sk.sure, false, 'skill'); if (sk.partyAtk) for (const a of this.aliveHeroes()) a.atkUpT = 8; }
      else if (sk.type === 'chain') {                       // 第94版: 影から影へ。近い敵から順に、1体しかいなければ同じ敵を斬る
        const near = this.aliveEnemies().filter(e => this.dist(e, target) < 5).sort((p, q) => this.dist(p, target) - this.dist(q, target));
        for (let i = 0; i < sk.hits; i++) { const L = near.filter(e => e.alive); if (!L.length) break; this.damage(u, L[i % L.length], sk.mult, sk.sure, false, 'skill'); }
      }
      else if (sk.type === 'multi') {
        for (let i = 0; i < sk.hits; i++) {
          const pool = this.aliveEnemies().filter(e => this.dist(e, u) < u.range + 3);
          if (!pool.length) break;
          const t = sk.spread ? pool[Math.floor(this.rng() * pool.length)] : (target.alive ? target : pool[0]);
          this.damage(u, t, sk.mult, false, false, 'skill');
        }
      } else {
        for (const e of this.aliveEnemies()) if (this.dist(e, target) < 2.8) this.damage(u, e, sk.mult, false, false, 'skill');
        if (sk.type === 'storm') this.fields.push({ u, sk, x: target.x, y: target.y, r: 2.8, t: 1.1, gap: 0.8, n: sk.hits });
      }
      u.action = 'skill'; if (force) u.order = null;
      return;
    }
    this.damage(u, target, u.healer ? 0.7 : 1.0, false, false, u.range > 2 ? 'shot' : 'attack');
    u.action = 'attack';
  };

  /** 隊のリーダー（決めた英雄。倒れたら、信頼度のいちばん高い英雄が代わる） */
  P.leader = function () {
    const alive = this.aliveHeroes();
    if (!alive.length) return null;
    const chosen = alive.find(h => h.heroId === this.leaderId);
    if (chosen) return chosen;
    return alive.slice().sort((a, b) => b.trust - a.trust)[0];
  };
  /** リーダーの指示を変える（二手に分かれる・偵察を出すなど） */
  P.setPlan = function (plan) {
    const L = this.leader();
    if (!L || !['together', 'split', 'scout', 'hold'].includes(plan)) return false;
    const others = this.aliveHeroes().filter(h => h !== L);
    if ((plan === 'split' || plan === 'scout') && !others.length) return false;
    if (plan === 'split' && this.mission.kind === 'defend' && this.defense && !this.defense.done && this.mission.revealed) return false;      // 第118版: 守る任務では分かれない
    this.plan = plan; this.planLate = this.mission.revealed;
    for (const h of this.heroes) { h.group = 'A'; h.splitAt = null; }
    if (plan === 'split') others.forEach((h, i) => { h.group = i % 2 ? 'A' : 'B'; });
    if (plan === 'scout') others.slice().sort((a, b) => b.spd - a.spd)[0].group = 'S';
    const msg = { together: 'まとまって進む', split: '二手に分かれて探す', scout: `${(others.find(h => h.group === 'S') || {}).name || ''}を偵察に出す`, hold: '守りを固めて待つ' }[plan];
    for (const h of others) if (h.group !== 'A') { h.aim = h.explore = h.path = null; }
    this.note(`${L.name}が指示を出した。${msg}`, 'order', L);
    this.emit({ type: 'plan', plan, leader: L.id });
    return true;
  };
  /** その英雄がついて行く人（自分の組の先頭） */
  P.groupLeader = function (u) {
    const L = this.leader();
    if (!L || this.plan === 'together' || this.plan === 'hold' || (u.group || 'A') === 'A') return L;
    const mates = this.aliveHeroes().filter(h => h.group === u.group);
    return mates[0] || L;
  };
  /** 先頭のうしろの、自分の場所 */
  P.slotOf = function (u, leader) {
    const others = this.aliveHeroes().filter(h => h !== leader && this.groupLeader(h) === leader);
    const k = Math.max(0, others.indexOf(u));
    const back = 1.3 + Math.floor(k / 2) * 1.1, side = (k % 2 ? 0.9 : -0.9);
    const x = leader.x - leader.dirX * back - leader.dirY * side, y = leader.y - leader.dirY * back + leader.dirX * side;
    if (this.map.lv) return this.nearSlot(leader, x, y);   // 第80版: 段差・小川・生け垣の向こうに立ち位置を決めない
    return this.freeNear(Math.round(Math.max(1, Math.min(this.map.w - 2, x))), Math.round(Math.max(1, Math.min(this.map.h - 2, y))));
  };
  /** 先頭から 4 歩以内で歩いて行けるマスのうち、(x, y) にいちばん近い所 */
  P.nearSlot = function (leader, x, y) {
    const map = this.map, { w, h } = map, lx = Math.round(leader.x), ly = Math.round(leader.y);
    if (lx < 0 || ly < 0 || lx >= w || ly >= h) return { x: lx, y: ly };
    const s0 = ly * w + lx, q = [s0], dist = new Map([[s0, 0]]);
    let best = s0, bs = Infinity;
    for (let k = 0; k < q.length; k++) {
      const pp = q[k], px = pp % w, py = (pp / w) | 0, dd = dist.get(pp);
      const sc = Math.hypot(px - x, py - y) + (pp === s0 ? 0.8 : 0);
      if (sc < bs) { bs = sc; best = pp; }
      if (dd >= 4) continue;
      for (const [dx, dy] of D4) {
        const nx = px + dx, ny = py + dy; if (nx < 1 || ny < 1 || nx >= w - 1 || ny >= h - 1) continue;
        const np = ny * w + nx; if (dist.has(np) || !passable(map.tiles[np]) || !stepOK(map, pp, np)) continue;
        dist.set(np, dd + 1); q.push(np);
      }
    }
    return { x: best % w, y: (best / w) | 0 };
  };
  const SPLIT_OK = ['hunt', 'relic', 'rescue', 'purify', 'explore', 'thief', 'region'];      // 第118版: 分かれたまま進められる任務
  P.pursueMission = function (u, dt) {
    const m = this.mission;
    const leader = this.leader();
    // 手掛かりを調べている途中
    if (u.inv) {
      const c = u.inv.clue;
      if (c.found) u.inv = null;
      else {
        u.action = 'investigate';
        u.inv.t -= dt;
        if (u.inv.t <= 0) { u.inv = null; this.findClue(u, c); }
        return;
      }
    }
    // 近くの手掛かりは、通りかかった英雄が調べる
    for (const c of this.clues) {
      if (!c.found && this.dist(u, c) < 1.4 && !this.heroes.some(h => h.alive && h.inv && h.inv.clue === c)) {
        u.inv = { clue: c, t: c.npc ? 2 : 2.8 };
        u.action = 'investigate';
        c.seen = true;
        this.note(`${u.name}が${c.kind === 'npc' ? this.npc.name + 'に話しかけている' : D.CLUES[c.kind].name + 'を調べている'}`, 'sys', u);
        return;
      }
    }
    // 拾えるもの
    for (const r of this.relics) if (!r.taken && this.dist(u, r) < 1.2) {
      r.taken = true;
      this.emit({ type: 'relic', x: r.x, y: r.y });
      this.note(`${u.name}が${m.names.item || '遺物'}を拾った（${this.relics.filter(rr => rr.taken).length}/3）`, 'mission', u);
    }
    for (const r of this.caches) if (!r.taken && this.dist(u, r) < 1.2) {
      r.taken = true;
      this.emit({ type: 'relic', x: r.x, y: r.y, cache: true });
      this.note(`${u.name}が物資の箱を見つけた（${this.caches.filter(rr => rr.taken).length}/${this.caches.length}）`, 'mission', u);
    }
    for (const sp of this.spots) if (!sp.done && sp.kind === 'captive' && this.dist(u, sp) < 1.4) {
      sp.done = true;
      const who = m.names.who || D.MISSION_NAMES.who;
      this.emit({ type: 'spot', id: sp.id, kind: 'captive', x: sp.x, y: sp.y, unit: u.id });
      this.note(`${u.name}が${who}を助け出した（${this.spots.filter(q => q.done).length}/${this.spots.length}）`, 'mission', u);
      if (!m.revealed) this.revealMission(u, `捕まっていた${who}から話を聞いた`);
    }
    if (m.kind === 'escort' && !this.npc.met && this.dist(u, this.npc) < 1.6) {
      this.npc.met = true; this.npc.following = true;
      if (!m.revealed) this.revealMission(u, `${this.npc.name}を見つけた`);
      else this.note(`${u.name}が${this.npc.name}を見つけた。出口まで連れて行こう`, 'mission', u);
    }
    if (m.kind === 'explore' && !m.exitFound && this.dist(u, this.map.exit) < 3) { m.exitFound = true; this.note(`${u.name}が隠された出口を見つけた`, 'mission', u); }
    // リーダーが倒れたら、隊が動揺する（一度だけ）
    if (this.leaderId && !this.leaderDown && !this.heroes.some(h => h.alive && h.heroId === this.leaderId) && this.heroes.some(h => h.heroId === this.leaderId)) {
      this.leaderDown = true;
      this.emit({ type: 'leaderDown' });
      for (const h of this.aliveHeroes()) if (this.rng() < 0.5) this.inflict(h, 'fear');
      if (leader) this.note(`リーダーが倒れ、隊が動揺している。${leader.name}が代わりに隊を率いる`, 'warn', leader);
      if (this.plan !== 'together') this.setPlan('together');
    }
    // 任務がわかったら、分かれていた組は合流する
    // 第118版: 前は、任務がわかるとすぐ合流に戻っていた。手分けできる任務（討伐・遺物・救出・浄化・探索など）は、分かれたまま進める。わかったあとに出した指示にも従う
    if ((this.plan === 'split' || this.plan === 'scout') && (m.exitOpen || this.aliveHeroes().every(h => (h.group || 'A') === (leader.group || 'A')) || (m.kind === 'escort' && this.npc.met) || (m.revealed && !this.planLate && !(this.plan === 'split' && SPLIT_OK.includes(m.kind)))) && u === leader) {
      this.plan = 'together';
      for (const h of this.heroes) h.group = 'A';
      this.note(`${leader.name}が仲間を呼び戻した。合流して進む`, 'order', leader);
      this.emit({ type: 'plan', plan: 'together', leader: leader.id });
    }
    // 守りを固める: その場で構えて待つ
    if (this.plan === 'hold') {
      const L = leader;
      if (L && L !== u && this.dist(u, L) > 2.2) { u.action = 'follow'; u.pace = 0.9; this.moveToward(u, L.x, L.y, dt, 1.2); return; }
      u.action = 'guard';
      return;
    }
    if (this.short && this.shortGo(u, dt)) return;      // 第118版: 近道のかんぬきを外す
    const myLead = this.groupLeader(u);
    // 先頭以外は、自分の組の先頭のうしろについて歩く（いっしょに探索する）
    if (myLead && myLead !== u) {
      const slot = this.slotOf(u, myLead);
      const leader = myLead;
      const d = this.dist(u, slot);
      u.action = 'follow';
      if (d < 0.5) { u.face = leader.face; return; }
      u.pace = d > 4 ? 1.1 : 0.75;
      this.moveToward(u, slot.x, slot.y, dt, 0.3);
      return;
    }
    // 先頭: 行き先を決める
    const known = (p) => this.explored[Math.round(p.y) * this.map.w + Math.round(p.x)] === 1 && (!this.map.tiers || this.tier(p) === this.tier(u));
    const seenClue = (c) => { if (c.found || (this.map.tiers && this.tier(c) !== this.tier(u))) return false; if (!c.seen && known(c) && this.dist(c, u) < SIGHT + 1 && lineOfSight(this.map, u.x, u.y, c.x, c.y)) c.seen = true; return c.seen; };
    // 第102版: いちど決めた行き先は、着くまで変えない（同じくらい遠い 2 つのあいだで迷い続けていた）
    // 第118版: 二手のときは、もう一方の組が向かっている所を選ばない
    const sub = leader && u !== leader, mate = this.plan !== 'split' ? null : sub ? leader : this.aliveHeroes().find(h => h !== u && h.group === 'B' && this.groupLeader(h) === h);
    const nearest = (all) => { const rest = mate && mate.aim ? all.filter(q => q !== mate.aim) : all, list = sub || rest.length ? rest : all; if (!list.includes(u.aim)) u.aim = list.sort((a, b) => this.dist(a, u) - this.dist(b, u))[0] || null; return u.aim; };
    // 第117版: 巣に着いても魔物が残っていれば、その魔物の所へ行く（離れた所にいると、巣の跡で止まっていた）
    const rest = (cc) => { if (!cc) return cc; if (this.dist(u, cc) < 1.2) cc.reached = true; const L = cc.reached ? cc.units.filter(e => e.alive) : []; return L.length ? L.reduce((a, b) => (this.dist(b, u) < this.dist(a, u) ? b : a)) : cc; };
    let goal = null;
    if (m.exitOpen) { u.action = 'wait'; return; }                 // 第99版: その場で転送を待つ
    if (!m.revealed) goal = nearest(this.clues.filter(seenClue));
    else if (m.kind === 'hunt' || m.kind === 'boss') goal = rest(nearest(this.camps.filter(cc => !cc.cleared && (m.kind === 'hunt' || cc.boss) && known(cc))));
    else if (m.kind === 'relic') goal = nearest(this.relics.filter(rr => !rr.taken && known(rr)));
    else if (m.kind === 'escort') goal = this.npc.met ? this.map.exit : (known(this.npc) ? this.npc : null);
    else if (m.kind === 'defend' && this.defense && !this.defense.done && (known(this.defense.o) || this.defense.started)) { const o = this.defense.o; if (this.dist(u, o) > 2.2) goal = o; else { u.action = 'guard'; return; } }     // 第50版: 灯のそばで守る
    else if (m.kind === 'rescue') goal = nearest(this.spots.filter(sp => !sp.done && known(sp)));
    else if (m.kind === 'purify') {
      if (this.altarRest(u, dt)) return;
      goal = nearest(this.spots.filter(sp => !sp.done && known(sp)));
      const bl = goal && this.dist(u, goal) < 1.3 ? this.altarFoes(goal) : [];      // 第117版: 壁の向こうの魔物が祈りを妨げているときは、倒しに行く（祭壇の前で止まっていた）
      if (bl.length) { const e = bl.reduce((a, b) => (this.dist(b, u) < this.dist(a, u) ? b : a)); u.chase = { t: e, until: this.time + 25, altar: true }; this.engage(u, e, dt); return; }
      if (goal && this.dist(u, goal) < 1.3) { u.action = 'investigate'; u.face = goal.x < u.x ? -1 : 1; return; }     // そばで祈る
    } else if ((m.kind === 'elite' || m.kind === 'thief') && this.target && this.target.alive && known(this.target)) { goal = this.target; if (m.kind === 'thief') { u.action = 'explore'; u.pace = 1.05; this.moveToward(u, goal.x, goal.y, dt, 0.8); return; } }
    if (this.region && this.raid && !this.raid.o.lost) { const o = this.raid.o; if (this.dist(u, o) > 2.2) goal = o; else { u.action = 'guard'; return; } }
    if (!goal && !m.exitOpen) goal = nearest(this.caches.filter(r => !r.taken && known(r) && (!this.region || this.dist(r, u) < 20)));
    if (!goal && m.kind === 'region') goal = nearest(this.camps.filter(cc => !cc.cleared && known(cc) && this.dist(cc, u) < 16));
    if (!goal && !m.exitOpen && m.revealed && m.kind === 'survive') { u.action = 'guard'; return; }
    // 別の組の先頭（二手に分かれた・偵察）は、本隊から離れた場所を探す
    if (sub) {
      if (this.plan === 'scout' || !goal) goal = this.splitFrontier(u, leader);
      if (!goal) { this.setPlan('together'); this.note(`${u.name}たちは探し終えて、合流する`, 'order', u); return; }      // 手分けする場所が、もうない
    }
    if (!goal) goal = this.frontier(u);
    if (!goal) { u.action = 'wait'; return; }
    // 遅れている仲間（同じ組）を待つ
    if (this.aliveHeroes().some(h => h !== u && this.groupLeader(h) === u && (!this.map.gates || this.tier(h) === this.tier(u)) && this.dist(h, u) > 5.5 && h.action !== 'flee')) { u.action = 'wait'; return; }
    u.action = 'explore';
    u.pace = 0.7;
    this.moveToward(u, goal.x, goal.y, dt, 0.6);
  };

  /** 第117版: ぜんぶ見て回ったのに任務が終わらないとき、見落としている手掛かり・相手・目的の所へ行く（出口のそばで止まっていた）。決めたら着くまで変えない */
  P.leftGoal = function (u) {
    const m = this.mission, L = [].concat(m.revealed ? [] : this.clues.filter(c => !c.found), m.kind === 'escort' && this.npc && !this.npc.met ? [this.npc] : [], m.kind === 'hunt' || m.kind === 'boss' ? this.camps.filter(c => !c.cleared) : [], this.relics.filter(q => !q.taken), this.spots.filter(q => !q.done), this.target && this.target.alive ? [this.target] : []);
    if (!L.includes(u.left)) u.left = L.length ? L.reduce((a, b) => (this.dist(b, u) < this.dist(a, u) ? b : a)) : null;
    return u.left && { x: Math.round(u.left.x), y: Math.round(u.left.y) };
  };
  /** 第118版: 別の組の行き先。自分からは近く、本隊からは遠い、まだ見ていない場所。決めたら着くまで変えない */
  P.splitFrontier = function (u, lead) {
    const { w, h } = this.map, a = u.splitAt;
    if (a && Math.hypot(a.x - u.x, a.y - u.y) > 2 && this.time < a.until && (!this.map.tiers || this.tier(a) === this.tier(u))) return a;
    const walk = (p) => this.walkFrom(p, Infinity);
    const A = walk(u), B = walk(lead), e = lead.explore || lead.aim; let best = -1, bs = Infinity;
    for (let i = 0; i < w * h; i++) { if (A[i] < 3 || this.explored[i]) continue; const x = i % w, y = (i / w) | 0, s = A[i] - 0.7 * Math.max(0, B[i]) + (B[i] >= 0 && B[i] < 8 ? 30 : 0) + (e && Math.hypot(e.x - x, e.y - y) < 7 ? 25 : 0); if (s < bs) { bs = s; best = i; } }
    return (u.splitAt = best < 0 ? null : { x: best % w, y: (best / w) | 0, until: this.time + 12 + A[best] * 1.3 });
  };
  /** まだ見ていない場所のうち近いところ */
  P.frontier = function (u, avoid) {
    if (u.explore && Math.hypot(u.explore.x - u.x, u.explore.y - u.y) < 0.75) this.explored[u.explore.y * this.map.w + u.explore.x] = 1;      // 第117版: 着いた場所は、見たことにする
    if (u.explore && this.explored[u.explore.y * this.map.w + u.explore.x] === 0 && (!this.map.tiers || this.tier(u.explore) === this.tier(u)) && (!avoid || Math.hypot(u.explore.x - avoid.x, u.explore.y - avoid.y) > 6)) return u.explore;
    if (this.region || this.map.lv) { const f = this.frontierBfs(u, avoid); if (f || this.region) return (u.explore = f); if (this.map.tiers) return (u.explore = this.tierGoal(u)); }   // 第102版: 段差のある階も、歩いて近い順に回る（直線では近くても、回り込みで遠いことがある）
    const { w, h, tiles } = this.map;
    let best = null, bd = Infinity;
    for (let i = 0; i < 160; i++) {
      const x = 1 + Math.floor(this.rng() * (w - 2)), y = 1 + Math.floor(this.rng() * (h - 2));
      if (this.explored[y * w + x] || !passable(tiles[y * w + x]) || this.map.dist[y * w + x] < 0) continue;
      if (avoid && Math.hypot(x - avoid.x, y - avoid.y) < 8) continue;       // 本隊から離れたところ
      const d = Math.hypot(x - u.x, y - u.y);
      if (d < bd) { bd = d; best = { x, y }; }
    }
    if (!best && !avoid) best = this.leftGoal(u);
    u.explore = best || this.map.exit;
    return u.explore;
  };

  /** 第34版: 大地図では、歩いて行ける中でいちばん近いまだ見ていない場所へ（少し先を目指す） */
  P.frontierBfs = function (u, avoid) {
    const { w, h, tiles } = this.map;
    const s = Math.round(u.y) * w + Math.round(u.x);
    const seen = new Uint8Array(w * h);
    const q = [s]; seen[s] = 1;
    for (let i = 0; i < q.length; i++) {
      const p = q[i], x = p % w, y = (p / w) | 0;
      if (!this.explored[p] && (!avoid || Math.hypot(x - avoid.x, y - avoid.y) > 8)) {
        // 見えていない場所の少し奥を目指すと、ちょこちょこ止まらずに進む
        return { x, y };
      }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, np = ny * w + nx;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen[np]) continue;
        if (this.map.room && this.map.room[np] !== this.map.room[s]) continue;      // 第118版: 扉が開いていても、となりの部屋は探しに行かない
        seen[np] = 1;
        if (passable(tiles[np]) || !this.explored[np]) { if (passable(tiles[np]) && stepOK(this.map, p, np)) q.push(np); }
      }
    }
    return null;
  };

  P.updateNpc = function (dt) {
    const n = this.npc;
    if (!n.following) return;
    const leader = this.aliveHeroes()[0];
    if (!leader) return;
    if (this.dist(n, leader) > 1.5) this.moveToward(n, leader.x, leader.y, dt, 1.3);
  };

  // 敵の思考
  P.enemyThink = function (u, dt) {
    u.moving = false;
    const tpl = D.ENEMIES[u.key];
    if (u.shieldT !== undefined && u.shield === 0) { u.shieldT += dt; if (u.shieldT > 12) { u.shield = u.maxShield; u.shieldT = 0; this.emit({ type: 'reshield', id: u.id }); this.note(`${u.name}が盾を張り直した`, 'warn'); } }
    for (const k of ['wayCd', 'wardCd', 'wardT', 'airT']) if (u[k] > 0) u[k] -= dt;
    if (u.stunT > 0) { u.dash = u.leap = null; u.wardT = u.fadeT = 0; }
    if (u.fadeT > 0) { this.fadeStep(u, dt); return; }
    if (u.leap && !u.wind) { u.dash = u.leap; u.leap = null; if (!this.flatLine(u, u.dash.x, u.dash.y)) u.dash = null; else u.recT = 0; }
    if (u.dash) { this.stepDash(u, dt); return; }
    if (u.stunT > 0) { u.stunT -= dt; u.wind = null; u.action = 'stun'; return; }      // 第92版: はじかれてひるむ・技のあとの隙・構え
    if (u.recT > 0) { u.recT -= dt; if (u.recT < 0.3) u.action = 'recover'; return; }
    if (u.wind) { this.windStep(u, dt); return; }
    if (u.rushW > 0) { u.rushW -= dt; u.action = 'rushup'; return; }
    let t = u.target && u.target.alive ? u.target : null;
    const taunter = this.aliveHeroes().find(h => h.tauntT > 0 && this.dist(h, u) < 6);
    if (taunter) t = taunter;
    if (!t) {
      const seen = this.aliveHeroes().filter(h => { const r = this.tileAt(h.x, h.y) === T.BUSH ? AGGRO * 0.5 : AGGRO; return this.dist(h, u) < r && lineOfSight(this.map, u.x, u.y, h.x, h.y); });
      if (seen.length) t = seen.reduce((m, h) => (this.dist(h, u) < this.dist(m, u) ? h : m));
    }
    if (t && u.home && this.dist(t, u.home) > LEASH && !u.boss && this.mission.kind !== 'survive' && !u.raid) t = null;   // 巣から離れすぎない
    // 第50版: 城壁の外の魔物は、壁の中の英雄に届かない（壁の上の英雄には、すぐそばなら攻撃できる）。届かなければ壁を攻める（群れ）か、あきらめる
    if (t && this.fort && !this.fort.breached && this.inFort(t, FORT_R) && !this.inFort(u, FORT_R - 1) && this.dist(u, t) > u.range + 0.3) { t = null; u.target = null; }
    // 城の門が閉じているあいだは、外の魔物は扉の内側の英雄に手が届かない（門を叩くしかない）
    if (t && t !== taunter && this.fort && this.fort.castle && !this.fort.breached && this.inCastleHold(t) && !this.inCastleHold(u) && (!this.fort.town || this.dist(u, t) > u.range + 0.3)) { t = null; u.target = null; }   // 第62版: 町は、門に立つ英雄にはすぐそばなら届く
    // 城壁を破って中に入った群れは、挑発されない限り、英雄にかまわず砦へ向かう
    if (t && t !== taunter && u.raid && this.fort && this.fort.breached && this.inFort(u, FORT_R) && u.raid === (this.defense && this.defense.o) && !(this.fort.town && this.dist(u, t) < 2.2)) { t = null; u.target = null; }   // 第62版: 町では、すぐそばで立ちふさがる英雄とは戦う
    // 第40版: 待ち伏せ（草むらに隠れている。英雄がすぐそばに来たら、奇襲する）
    if (u.hidden) {
      let near = this.aliveHeroes().find(h => this.dist(h, u) < 2.6);
      // 巣の仲間が戦い始めたら（または全員倒れたら）、隠れていた魔物も飛び出す（巣が潰せなくならないように）
      if (!near && u.camp && u.camp.units.some(m => m !== u && m.alive ? !!m.target : true)) {
        const cand = this.aliveHeroes().filter(h => this.dist(h, u) < 14);
        if (cand.length) near = cand.reduce((m, h) => (this.dist(h, u) < this.dist(m, u) ? h : m));
      }
      if (!near) { u.action = 'wait'; return; }
      u.hidden = false; t = near; u.atkT = 0; u.ambushBonus = 1.3;
      this.emit({ type: 'ambush', id: u.id, to: near.id });
      this.note(`草むらから${u.name}が飛び出した！`, 'warn');
    }
    // 第40版: 遠吠え（はじめて敵を見つけた狼は、まわりの仲間を呼び、群れの攻撃が上がる）
    if (t && !u.target && tpl.howl && !u.howled) {
      u.howled = true;
      for (const e of this.aliveEnemies()) if (e !== u && this.dist(e, u) < 9 && !e.target) { e.target = t; e.hidden = false; if (D.ENEMIES[e.key].howl) e.atkUpT = 8; }
      u.atkUpT = 8;
      this.emit({ type: 'howl', id: u.id });
      this.note(`${u.name}が遠吠えで仲間を呼んだ`, 'warn');
    }
    u.target = t;
    // 第49版: 盗っ人は、英雄が近づくと逃げる。4.5 秒走ると 3.5 秒息切れして止まる（そのあいだに捕まえる）
    if (u.thief) {
      if (u.restT > 0) u.restT -= dt;
      else {
        const near = this.aliveHeroes().filter(h => this.dist(h, u) < 6.5);
        if (near.length) {
          u.fleeLeft -= dt;
          if (u.fleeLeft <= 0) { u.restT = 3.5; u.fleeLeft = 4.5; u.fleeing = false; this.note(`${u.name}が息を切らして立ち止まった`, 'mission'); }
          else {
            if (!u.fleeing) { u.fleeing = true; this.emit({ type: 'enemyFlee', id: u.id }); }
            const h = near.reduce((a, b) => (this.dist(b, u) < this.dist(a, u) ? b : a));
            const dx = u.x - h.x, dy = u.y - h.y, L = Math.hypot(dx, dy) || 1;
            const p = this.freeNear(Math.round(u.x + dx / L * 3), Math.round(u.y + dy / L * 3));
            u.fleeT2 = 0.3; u.action = 'move'; u.pace = 1.15; this.moveToward(u, p.x, p.y, dt, 0.3); u.pace = 1;
            u.home = { x: Math.round(u.x), y: Math.round(u.y) };
            return;
          }
        } else u.fleeing = false;
      }
    }
    // 第40版: 逃走（臆病な魔物は、弱ると巣のほうへ逃げる）
    if (t && tpl.coward && !u.boss && !u.fled && u.hp / u.maxHp < 0.22) { u.fled = true; u.fleeT2 = 4; this.emit({ type: 'enemyFlee', id: u.id }); }
    if ((u.fleeT2 || 0) > 0 && t) {
      const dx = u.x - t.x, dy = u.y - t.y, L = Math.hypot(dx, dy) || 1;
      const p = this.freeNear(Math.round(u.x + dx / L * 3), Math.round(u.y + dy / L * 3));
      u.action = 'move'; u.pace = 1.3; this.moveToward(u, p.x, p.y, dt, 0.3); u.pace = 1;
      return;
    }
    // 第62版: 柵に行く手をふさがれた魔物は、柵を壊すまで足止め（手の届く英雄がいれば、そちらを叩く）
    if (this.fenceGrid && !(t && this.dist(u, t) <= u.range + 0.2)) {
      const fw = this.fenceNear(u);
      if (fw) {
        u.face = fw.x < u.x ? -1 : fw.x > u.x ? 1 : u.face;
        if (u.atkT > 0) return;
        u.atkT = 1.7 * CD * 100 / u.spd;
        u.action = 'attack';
        const amount = Math.max(1, Math.round(u.atk * WALL_HIT * (0.9 + 0.2 * this.rng())));
        fw.hp = Math.max(0, fw.hp - amount);
        this.emit({ type: 'workHit', id: fw.id, from: u.id, amount, hp: fw.hp, maxHp: fw.maxHp, x: fw.x, y: fw.y });
        if (fw.hp <= 0) this.breakWork(fw);
        return;
      }
    }
    if (t && u.boss) this.summary.bossReached = true;
    if (!t && u.raid && !u.raid.lost) {
      const o = u.raid;
      // 第50版: 城壁が残っているうちは、自分のいる側の城壁を叩く。どこかが崩れたら、そこから砦へなだれこむ
      const F = this.fort;
      if (F && !F.breached && !this.inFort(u, FORT_R - 1) && o === (this.defense && this.defense.o)) {
        const sd = this.fortSideFor(u);
        if (sd) {
          const wt = sd.tiles.reduce((m, q) => (Math.hypot(q.x - u.x, q.y - u.y) < Math.hypot(m.x - u.x, m.y - u.y) ? q : m));
          const sx = wt.x + sd.nx, sy = wt.y + sd.ny;
          if (Math.hypot(sx - u.x, sy - u.y) > 0.55) { u.action = 'move'; this.moveToward(u, sx, sy, dt, 0.5); return; }
          u.face = wt.x < u.x ? -1 : wt.x > u.x ? 1 : u.face;
          if (u.atkT > 0) return;
          u.atkT = 1.7 * CD * 100 / u.spd;
          u.action = 'attack';
          const amount = Math.max(1, Math.round(u.atk * WALL_HIT * (0.9 + 0.2 * this.rng())));
          sd.hp = Math.max(0, sd.hp - amount);
          this.emit({ type: 'wallHit', side: sd.id, from: u.id, amount, hp: sd.hp, maxHp: sd.maxHp, x: wt.x, y: wt.y });
          if (sd.hp <= 0) this.breakWall(sd);
          return;
        }
      }
      if (this.dist(u, o) > 1.3) { u.action = 'move'; this.moveToward(u, o.x, o.y, dt, 1.1); return; }
      if (o.treasure) { u.action = 'attack'; u.face = o.x < u.x ? -1 : 1; return; }   // 第62版: 町の宝にたどり着かれたら負け（updateTown が判定する）
      u.face = o.x < u.x ? -1 : 1;
      if (u.atkT > 0) return;
      u.atkT = 1.7 * CD * 100 / u.spd;
      u.action = 'attack';
      const amount = Math.max(1, Math.round(u.atk * 0.55 * FORT.guard(o.fence) * (0.9 + 0.2 * this.rng())));
      o.hp = Math.max(0, o.hp - amount);
      this.emit({ type: 'fortHit', id: o.id, from: u.id, amount, hp: o.hp, maxHp: o.maxHp });
      return;
    }
    if (u.rushing && (!t || (u.rushT -= dt) <= 0)) u.rushing = false;                 // 第100版: 突進も、相手を失うか長引いたらやめる
    if (!t) {
      if (u.home && this.dist(u, u.home) > 0.8) { this.moveToward(u, u.home.x, u.home.y, dt, 0.5); if (!this.aliveHeroes().some(h => h.target === u && this.dist(h, u) < 7)) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * 0.05 * dt); }
      u.action = 'wait';
      return;
    }
    const d = this.dist(u, t);
    // 第40版: 突進（重い魔物が体当たり。当たると英雄を吹き飛ばし、ひるませる）
    if (tpl.rush && !u.rushing && (u.chargeCd || 0) <= 0 && d > 2.5 && d < 6.5 && lineOfSight(this.map, u.x, u.y, t.x, t.y)) {
      u.rushing = true; u.chargeCd = 9; u.rushT = 4.5; u.rushW = 0.55;                                // 第93版: 地面をかいて身がまえてから走り出す
      this.emit({ type: 'rush', id: u.id, to: t.id });
    }
    if (u.rushing && d <= u.range + 0.1) {
      u.rushing = false;
      // 第92版: 突進は、見切ればよけられる（よけられた魔物は大きな隙をさらす）
      if (!t.dash && !t.chant && this.rng() < (0.7 * reactOf(t).dodge + (t.evade || 0)) * (t.fear > 0 || t.slackT > 0 ? 0.4 : 1)) {
        const w = { react: 'dodge' }; this.sidestep(t, u, w);
        if (w.react === 'dodge') { u.recT = 1.2; u.atkT = 0.5; this.summary.dodged++; this.emit({ type: 'dodge', id: t.id, from: u.id, heavy: true }); this.emit({ type: 'whiff', id: u.id, heavy: true }); return; }
      }
      const dx = t.x - u.x, dy = t.y - u.y, L = Math.hypot(dx, dy) || 1;
      const nx = t.x + dx / L, ny = t.y + dy / L;
      if (passable(this.tileAt(nx, ny)) && canMove(this.map, t.x, t.y, nx, ny)) { t.x = nx; t.y = ny; }
      t.atkT = Math.max(t.atkT, 0) + 0.7; this.chantBreak(t);
      this.emit({ type: 'knock', id: t.id, from: u.id });
      u.atkT = 1.7 * CD * 100 / u.spd; u.action = 'attack'; u.recT = 0.4;
      const held = t.guardT > 0 || this.rng() < ((t.armed === false ? null : STYLE[t.weapon]) || BARE).guard * reactOf(t).guard;
      this.damage(u, t, 1.4 * (held ? blockMul(t) : 1.2), false, false, 'attack', held ? 'guard' : 'open');
      if (held) { this.summary.guarded++; this.emit({ type: 'guard', id: t.id, from: u.id, heavy: true }); }
      return;
    }
    if (this.wayMove(u, t, d)) return;                                                // 第97版
    if (u.airT > 0 && d < 3.6 && !u.boss) { u.face = t.x < u.x ? -1 : 1; u.action = 'wait'; return; }   // 離れて、すきをうかがう
    if (d > u.range) {
      u.action = 'move';
      // 第40版: 取り囲み（同じ英雄をねらう仲間が多いと、まわりに散って囲む）
      let gx = t.x, gy = t.y;
      if (!u.rushing && u.range < 2) {
        const mates = this.aliveEnemies().filter(e => e.target === t && e.range < 2);
        if (mates.length >= 2) { const k = mates.indexOf(u), ang = (k / mates.length) * Math.PI * 2 + (t.uid || 0); gx = t.x + Math.cos(ang) * 1.1; gy = t.y + Math.sin(ang) * 1.1; if (!passable(this.tileAt(gx, gy))) { gx = t.x; gy = t.y; } }
      }
      u.pace = u.rushing ? 2.4 : 1;
      this.moveToward(u, gx, gy, dt, gx === t.x && gy === t.y ? u.range - 0.2 : 0.25);
      u.pace = 1;
      return;
    }
    u.face = t.x < u.x ? -1 : 1;
    if (u.atkT > 0) return;
    const heavy = !!u.skill && u.skillT <= 0;                    // 第92版: ここでは構えるだけ。当たるのは windStep
    if (heavy) u.skillT = u.skill.cd * 3.5 * CD;
    this.windUp(u, t, heavy);
  };

  // 仲のとても悪い英雄どうしは、戦いのどさくさで裏切ることがある
  P.betrayalCheck = function (dt) {
    this.betrayT = (this.betrayT || 0) + dt;
    if (this.betrayT < 5) return;
    this.betrayT = 0;
    if (this.time - this.lastCombat > 2) return;
    const hs = this.aliveHeroes();
    for (const a of hs) for (const b of hs) {
      if (a === b || !a.alive || !b.alive) continue;
      const rel = this.rels(a.heroId, b.heroId);
      if (rel > D.QUARREL.betrayLine) continue;
      if (this.rng() > D.QUARREL.betrayChance * (-rel / 70)) continue;
      const amount = Math.round(b.maxHp * 0.3 + b.maxHp * 0.3 * (a.atk / Math.max(1, a.atk + b.def)));
      b.hp = Math.max(0, b.hp - amount);
      b.stats.taken += amount;
      this.emit({ type: 'hit', from: a.id, to: b.id, amount, crit: true, kind: 'betray' });
      const killed = b.hp === 0;
      this.betrayals.push({ by: a.heroId, victim: b.heroId, killed });
      this.note(`${a.name}が${b.name}に斬りかかった！（裏切り）`, 'down', a);
      if (killed) { this.note(`${b.name}は${a.name}に殺された`, 'down', b); this.kill(b, null); }
      return;
    }
  };

  P.finish = function (win, reason) {
    if (this.state !== 'running') return;
    this.state = 'done'; this.coop = null;
    this.proposal = null;
    const score = (h) => h.stats.dmg + h.stats.heal * 1.2 + h.stats.taken * 0.35 + h.stats.kills * 40 - h.stats.slack * 60 + (h.alive ? 50 : 0);
    let mvp = null;
    for (const h of this.heroes) if (!mvp || score(h) > score(mvp)) mvp = h;
    this.result = {
      win, chest: this.chest, reason: reason || null, fallen: this.trial ? [] : this.fallenHeroIds(), mvp: mvp ? mvp.heroId : null,
      heroStats: this.heroes.map(h => ({ heroId: h.heroId, alive: h.alive, score: Math.round(score(h)), ...h.stats, techUse: Object.assign({}, h.techUse) })),
      awakenings: this.awakenings.slice(),
      trustDelta: this.trustDelta, potionsUsed: this.potionsUsed, betrayals: this.betrayals, time: this.time,
      mission: { kind: this.mission.kind, revealed: this.mission.revealed, done: this.mission.done, names: this.mission.names },
      story: this.story ? { title: this.story.chapter.title, brief: this.story.brief, done: this.story.done, zone: this.story.zone, k: this.story.k } : null, caches: this.caches.filter(c => c.taken).length,
      clues: this.clues.filter(c => c.found).length, drops: Object.assign({}, this.drops), learned: this.learned.slice(), fusions: this.fusions.slice(), fuseTries: Object.assign({}, this.fuseTries), trial: this.trial, awaken: this.awakenTrial,
    };
    if (this.region) {
      const cl = this.camps.filter(c => c.cleared).map(c => c.id), tk = this.caches.filter(c => c.taken).map(c => c.id);
      let ex = 0, all = 0;
      for (let i = 0; i < this.explored.length; i++) if (this.map.tiles[i] !== T.WALL) { all++; if (this.explored[i]) ex++; }
      this.result.region = { key: this.region.key, explored: this.explored.slice(), cleared: cl, taken: tk,
        newCamps: cl.filter(id => !this.startCleared.includes(id)).length, lostIds: this.outposts.filter(o => o.lost).map(o => o.id), newCaches: tk.filter(id => !this.startTaken.includes(id)).length,
        pct: Math.round(ex / Math.max(1, all) * 100), camps: this.camps.length, caches: this.caches.length,
        outposts: this.outposts.filter(o => !o.lost).length, names: Object.fromEntries(this.outposts.map(o => [o.id, o.name])), lost: this.outposts.filter(o => o.lost).map(o => o.name), raidsWon: this.raidsWon, raidsLost: this.raidsLost };
    }
    this.emit(Object.assign({ type: 'end' }, this.result));
  };

  /** 最後まで一気に進める（テスト・シミュレーション用） */
  P.runToEnd = function (dt) {
    dt = dt || 0.1;
    let guard = 0;
    while (this.state === 'running' && guard++ < 40000) this.step(dt);   // 第40版: 時間制限なし（安全装置の1時間まで）
    return this.result;
  };

  /** 第96版: 動きの速さの段（1 = 今までどおり 〜 4 = 姿がほとんど見えない）。素早さと Lv で決まる。見た目だけに使い、勝ち負けには関わらない */
  const TEMPO = [135, 165, 195];
  const tempoOf = (u) => { const v = (u.spd || 90) + (u.lv || 1) * 0.7 + (u.boss ? 25 : 0); return 1 + TEMPO.filter(n => v >= n).length; };
  const api = { LEDGE, findLedge, makeCliffMap, tierOf, Expedition, COMBO, tempoOf, heroStats, reactStats, attrsOf, artOfWeapon, artRank, artName, artLevel, artMult, techLevel, techsFor, equipFx, weaponName, weaponRank, enemyStats, power, STANCE, disobeyChance, trustBonus, trustTier, traitVal, makeMap, makeRegionMap, areaAt, findPath, lineOfSight, TILE: T, groundH, stepOK, canMove, LV_H, rampDir, makeBossFloor, BOSS_PLAN, TIME_LIMIT, PACE, REGION_GEN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.BattleEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
