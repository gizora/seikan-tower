/* 星喚の塔 — 第120版: 鍛冶のミニゲーム（文字なし・ダーク。画面いっぱい）
   ・工程は data.js の CRAFT_PHASES から難易度の数だけ選ばれ、ここで作る順（流す → 火入れ → 折り返し → 槌 → 焼き入れ → 研ぎ → 彫金 → 魔力 → 磨き）に並べて、続けて遊ぶ。
   ・鉄の温度で当たりの幅が変わる。会心が続くと紋がたまり、最後の一打が英雄との「合わせ打ち」になる。
   ・指の動き: 火入れ・流し込み・魔力 = 押したまま / 槌・折り返し・焼き入れ・磨き = 押す / 研ぎ = 左右になぞる / 彫金 = 紋章の線をなぞる。
   ・鉄は、打つたびに、作る物の形（装備の絵の輪郭）へ近づく（shapeCanvas）。
   使い方: ForgeHD.start(P, o) … o = { hero: 英雄の id, item: { kind, type, tier, mat }, onDone({ score, parts, awase }) }／ForgeHD.result(info) … 完成の画面
   英雄の動き・部屋の絵は、鍛冶場の中の画面（js/smithy.js）と同じもの */
(function (root) {
'use strict';
const D = root.GameData, SP = root.Sprites, W = 720, TAU = Math.PI * 2, K = 4.4, SERIF = '"Noto Serif JP","Yu Mincho","Hiragino Mincho ProN",serif';
let H = 1280, E = 0, SY = 480, X = null, st = null, cur = null, hero = '', item = null, T = null;      // E = 1280 より縦に長い分・SY = 部屋の絵の中心の高さ
const R = (a, b) => a + Math.random() * (b - a), rnd = Math.random;
const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k, ease = k => { k = cl(k); return k * k * (3 - 2 * k); }, out3 = k => 1 - Math.pow(1 - cl(k), 3);
const calm = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
const STOPS = [[0, [92, 96, 108]], [.22, [110, 44, 38]], [.4, [196, 44, 28]], [.58, [255, 106, 32]], [.78, [255, 190, 62]], [1, [255, 246, 206]]];
const heat = t => { t = cl(t); for (let i = 1; i < STOPS.length; i++) if (t <= STOPS[i][0]) { const a = STOPS[i - 1], b = STOPS[i], k = (t - a[0]) / (b[0] - a[0]); return a[1].map((v, j) => mix(v, b[1][j], k)); } return STOPS[5][1]; };
const rgba = (c, a = 1) => `rgba(${c.map(Math.round).join()},${a})`;
const snd = (n, v, rate, at) => { if (root.Sound && root.Sound.tone) root.Sound.tone(n, v, rate, at); };
const IMG = {};
const load = (k, src) => IMG[k] ? IMG[k].p : (IMG[k] = new Image(), IMG[k].p = new Promise(ok => { const im = IMG[k]; im.onload = () => { im.ok = true; ok(im); }; im.onerror = () => { delete IMG[k]; ok(null); }; im.src = src; }), IMG[k].p);
const pic = (k, ...a) => { if (IMG[k] && IMG[k].ok) X.drawImage(IMG[k], ...a); };

// ---------- 工程 ----------
const ORDER = ['pour', 'heat', 'fold', 'hammer', 'quench', 'grind', 'engrave', 'enchant', 'polish'];
const ICON = { pour: 'ladle', heat: 'wind', fold: 'fold', hammer: 'hammer', quench: 'drop', grind: 'stone', engrave: 'chisel', enchant: 'rune', polish: 'shine' };
const LABEL = { pour: '押したまま流し込み、光る枠で離す', heat: '押したまま風を送り、光る枠で離す', fold: '輪が重なったら打つ', hammer: '輪が重なったら打つ', quench: '光る枠に入ったら水に入れる', grind: '光を追って左右になぞる', engrave: '紋章の線をなぞる', enchant: '押すと広がり離すと縮む。光の輪に重ねる', polish: '光ったらすぐ押す' };
const BENCH = { pour: 1, grind: 1, engrave: 1, enchant: 1, polish: 1 };      // 作業台の上の、大きな絵で遊ぶ工程
/** 彫金の紋章（素材の系統ごと）。100 の目盛り */
const EMBLEM = {
  fang: ['M-60 -52 Q-52 40 -8 78 Q-20 8 -12 -52', 'M60 -52 Q52 40 8 78 Q20 8 12 -52'],
  bone: ['M0 -78 L0 70', 'M-46 -30 L46 -30', 'M-54 70 L54 70'],
  hide: ['M0 -74 Q36 -58 62 -54 Q62 32 0 78 Q-62 32 -62 -54 Q-36 -58 0 -74', 'M0 -40 L0 44'],
  scale: ['M0 -74 L64 -37 L64 37 L0 74 L-64 37 L-64 -37 Z', 'M-40 -10 L0 22 L40 -10'],
  spirit: ['M34 -70 Q-62 -62 -62 4 Q-60 74 36 68 Q-16 42 -16 0 Q-16 -44 34 -70', 'M36 -30 L36 30', 'M8 0 L64 0'],
  feather: ['M-66 58 Q-52 -50 66 -68 Q58 -6 22 14 Q8 46 -66 58', 'M-66 58 Q-12 8 40 -44'],
};
function emblem(fam) {
  const NS = 'http://www.w3.org/2000/svg';
  return (EMBLEM[fam] || EMBLEM.spirit).map(d => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); const L = p.getTotalLength(), S = 2.35, n = Math.ceil(L * S / 5), pts = []; for (let i = 0; i <= n; i++) { const q = p.getPointAtLength(L * i / n); pts.push([q.x * S, q.y * S]); } return { pts, len: L * S, step: L * S / n }; });
}
// ---------- 鉄の形: かたまり → 作る物の輪郭 ----------
const SN = 128;
/** 輪郭からの距離（外が正・内が負） */
function sdf(m) {
  const e = [], out = new Float32Array(SN * SN), at = (x, y) => x >= 0 && y >= 0 && x < SN && y < SN && m[y * SN + x];
  for (let y = 0; y < SN; y++) for (let x = 0; x < SN; x++) if (at(x, y) && !(at(x - 1, y) && at(x + 1, y) && at(x, y - 1) && at(x, y + 1))) e.push(x, y);
  for (let y = 0; y < SN; y++) for (let x = 0; x < SN; x++) { let b = 1e9; for (let i = 0; i < e.length; i += 2) { const dx = e[i] - x, dy = e[i + 1] - y, q = dx * dx + dy * dy; if (q < b) b = q; } b = Math.sqrt(b); out[y * SN + x] = at(x, y) ? -b - .5 : b - .5; }
  return out;
}
/** 装備の絵から、横に寝かせた絵（art）と、かたまりから近づける輪郭を作る */
async function prepShape(it) {
  const html = it.kind === 'armor' ? SP.armorImg(it.type, it.tier, 'big', it.mat) : SP.weaponImg(it, 'big'), src = (/src="([^"]+)/.exec(html) || [])[1];
  const cv = (n) => { const c = document.createElement('canvas'); c.width = c.height = n; return c; };
  const out = { art: null, icon: null, long: true, a: null, b: null, spots: [], cache: {}, mix: !!it.alloy }; let mask = new Uint8Array(SN * SN), area = 0;
  if (src) {
    const im = new Image(); im.src = src; try { await im.decode(); } catch (e) { return out; }
    out.icon = im; const n = im.naturalWidth, c0 = cv(n), x0 = c0.getContext('2d'); x0.drawImage(im, 0, 0); const d = x0.getImageData(0, 0, n, n).data;
    let s = 0, mx = 0, my = 0, xx = 0, yy = 0, xy = 0; const P = []; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (d[(y * n + x) * 4 + 3] > 90) { s++; mx += x; my += y; P.push(x, y); }
    if (!s) return out; mx /= s; my /= s; for (let i = 0; i < P.length; i += 2) { const u = P[i] - mx, v = P[i + 1] - my; xx += u * u; yy += v * v; xy += u * v; }
    const an = .5 * Math.atan2(2 * xy, xx - yy), q = Math.sqrt((xx - yy) ** 2 + 4 * xy * xy), ratio = Math.sqrt((xx + yy + q) / Math.max(1, xx + yy - q)); out.long = ratio > 1.7 && it.kind !== 'armor';
    const rot = out.long ? -an : 0; let x1 = 1e9, x2 = -1e9, y1 = 1e9, y2 = -1e9; for (let i = 0; i < P.length; i += 2) { const u = P[i] + .5 - mx, v = P[i + 1] + .5 - my, a = u * Math.cos(rot) - v * Math.sin(rot), b = u * Math.sin(rot) + v * Math.cos(rot); x1 = Math.min(x1, a); x2 = Math.max(x2, a); y1 = Math.min(y1, b); y2 = Math.max(y2, b); }
    const sc = 112 / Math.max(x2 - x1, y2 - y1), big = 4, A = out.art = cv(SN * big), g = A.getContext('2d'); g.imageSmoothingEnabled = false; g.scale(big, big); g.translate(SN / 2, SN / 2); g.scale(sc, sc); g.translate(-(x1 + x2) / 2, -(y1 + y2) / 2); g.rotate(rot); g.drawImage(im, -mx, -my);
    const c1 = cv(SN), g1 = c1.getContext('2d'); g1.filter = 'blur(1.1px)'; g1.drawImage(A, 0, 0, SN, SN); const m = g1.getImageData(0, 0, SN, SN).data; for (let i = 0; i < SN * SN; i++) if (m[i * 4 + 3] > 110) { mask[i] = 1; area++; }
    for (let i = 0; i < 400 && out.spots.length < 24; i++) { const x = (rnd() * SN) | 0, y = (rnd() * SN) | 0; if (mask[y * SN + x]) out.spots.push([x / SN - .5, y / SN - .5]); }
  }
  if (!area) { for (let y = 58; y < 70; y++) for (let x = 12; x < 116; x++) { mask[y * SN + x] = 1; area++; } }
  // かたまり: 同じくらいの量の、四角い鉄
  const w = Math.min(96, Math.max(46, Math.sqrt(area * (out.long ? 2.6 : 1.5)))), h = Math.max(20, Math.min(60, area / w)), bil = new Uint8Array(SN * SN); for (let y = 0; y < SN; y++) for (let x = 0; x < SN; x++) { const u = Math.max(0, Math.abs(x + .5 - 64) - w / 2 + 5), v = Math.max(0, Math.abs(y + .5 - 64) - h / 2 + 5); if (u * u + v * v < 25) bil[y * SN + x] = 1; }
  // 細長い物は、まず伸ばす（a → m）。それから形を出す（m → b）。遠い所を丸めておくと、細い刃や柄が早くから見える
  const near = f => { for (let i = 0; i < f.length; i++) f[i] = Math.min(f[i], 9); return f; }, soft = f => { const o = new Float32Array(f); for (let y = 1; y < SN - 1; y++) for (let x = 1; x < SN - 1; x++) { const i = y * SN + x; let s = 0; for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) s += f[i + v * SN + u]; o[i] = s / 9; } return o; };
  out.a = sdf(bil); out.b = near(soft(sdf(mask))); out.m = null;
  if (out.long) { const bar = new Uint8Array(SN * SN), hh = Math.max(7, h * .34); for (let y = 0; y < SN; y++) for (let x = 0; x < SN; x++) if (Math.abs(x + .5 - 64) < 50 && Math.abs(y + .5 - 64) < hh) bar[y * SN + x] = 1; out.m = sdf(bar); out.m2 = near(new Float32Array(out.m)); } else out.m2 = near(new Float32Array(out.a));
  return out;
}
/** 形の進みごとの凹凸（温度によらない所を先に計算しておく）。[場所, 濃さ, 明るさ, ざらつき, 芯の熱さ] の並び */
function relief(kq) {
  if (T.geo && T.geo.kq === kq) return T.geo.S; const kk = kq / 40, F = new Float32Array(SN * SN), S = [];
  const cut = T.m ? .4 : 0, u = T.m ? kk / cut : 0, v = cl((kk - cut) / (1 - cut)); for (let i = 0; i < F.length; i++) F[i] = T.m && u < 1 ? mix(T.a[i], T.m[i], u) : mix(T.m2[i], T.b[i], v);
  for (let y = 1; y < SN - 1; y++) for (let x = 1; x < SN - 1; x++) { const i = y * SN + x, d = F[i], a = cl(.6 - d); if (a <= 0) continue; const wood = T.mix ? .10 * Math.sin((y + 5 * Math.sin(x * .11) + 2 * Math.sin(x * .31)) * 1.05) : 0, nx = F[i + 1] - F[i - 1], ny = F[i + SN] - F[i - SN], edge = cl(1 + d / 6), n = ((x * 73 ^ y * 151) % 17) / 17 - .5; S.push(i, a * 255, .80 + wood - edge * .10 + edge * (-nx * .10 - ny * .20), n * .07, cl(-d / 9)); }
  T.geo = { kq, S }; return S;
}
/** k = 形の進み（0 かたまり〜1 できた形）・t = 温度 */
function shapeCanvas(k, t) {
  if (!T || !T.a) return null; const kq = Math.round(cl(k) * 40), tq = Math.round(cl(t) * 22), key = kq + '|' + tq; if (T.cache[key]) return T.cache[key];
  if (Object.keys(T.cache).length > 60) T.cache = {};
  const c = document.createElement('canvas'); c.width = c.height = SN; const g = c.getContext('2d'), I = g.createImageData(SN, SN), p = I.data, tt = tq / 22, base = heat(tt), hot = heat(Math.min(1, tt + .2)), S = relief(kq);
  for (let o = 0; o < S.length; o += 5) { const i = S[o] * 4, L = cl(S[o + 2] + S[o + 3] * (1 - tt * .6), .3, 1.15), q = S[o + 4] * tt; for (let j = 0; j < 3; j++) p[i + j] = Math.min(255, mix(base[j], hot[j], q) * L); p[i + 3] = S[o + 1]; }
  g.putImageData(I, 0, 0); return T.cache[key] = c;
}
// ---------- 決まり ----------
//  当たりの幅（輪の太さ）は鉄の温度と、難易度 × 英雄の腕（wide）で決まる
const RING0 = 170, RING1 = 36, COOL = .034, HITCOOL = .036, POST = { anvil: [229, 1045], bellow: [961, 700], tub: [228, 1407] }, TIP = [341, 902], FIRE = [540, 512], TUB = [347, 1297], PUMP = [2, 2, 1, 0, 0, 0, 1, 1, 2, 2];
const bandOf = t => mix(3.6, 13, ease((t - .3) / .5)) * cl(st.P.wide / 1.3, .5, 1.7), goodOf = b => b * 2.2 + 6;
/** ずれ（当たりの幅で割った値）→ 点。幅の中なら 60〜100 点、外は 3 倍で 0 点 */
const scoreN = e => e <= 1 ? 100 - 40 * e : Math.max(0, 60 * (1 - (e - 1) / 2));
const cam = (x, y, z, d = .7) => { st.cam0 = { ...st.cam }; st.cam1 = { x, y, z }; st.camT = 0; st.camD = d; };
const emo = k => { st.say = { k, t: 0, d: 1.5 }; };
function sparks(x, y, n, f, gold, cool) { for (let i = 0; i < n; i++) { const a = R(-3.0, -.14), v = R(180, 620) * f; st.parts.push({ k: 's', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * .85, t: 0, life: R(.3, .75) * (gold ? 1.4 : 1), floor: y + R(60, 150), gold, cool }); } if (st.parts.length > 320) st.parts.splice(0, st.parts.length - 320); }
function steam(x, y, n) { for (let i = 0; i < n; i++) st.parts.push({ k: 'w', x: x + R(-36, 36), y: y + R(-6, 6), vx: R(-20, 26), vy: R(-150, -60), r: R(14, 30), t: 0, life: R(1, 2.1) }); }
const star = (x, y, k, n = 0, scr) => st.stars.push({ t: 0, x, y, k, n, scr }), wave = (x, y, s, c = '255,214,120', t = 0) => st.waves.push({ x, y, t, c, s });
const CY = () => SY - 10, HOTBTN = () => 1098 + E;
const gain = v => { st.gauge = cl(st.gauge + v); };
/** 良し悪しの印と音。sc = 点 */
function mark(sc, x, y, scr) {
  const k = sc >= 90 ? 2 : sc >= 60 ? 1 : 0; if (k === 2) { st.comboN++; gain(1 / 6); st.flash = Math.max(st.flash, .2); } else { st.comboN = 0; if (k) gain(.06); }
  star(x, y, k, k === 2 ? st.comboN : 0, scr); return k;
}
// ---------- 入力 ----------
const inp = { down: false, tap: false, x: 360, y: 600, trail: [], fire: false, force: null, key: false };
const clearInp = () => { inp.tap = false; inp.fire = false; inp.trail = []; inp.force = null; };
const take = () => { const t = inp.tap; inp.tap = false; if (t) { st.press = st.t; st.touched = true; } return t; };
const force = () => { const f = inp.force; inp.force = null; return f; };
const AUTO = { perfect: 0, good: .6 };
const auto = () => root.CraftGame && root.CraftGame._auto && AUTO[root.CraftGame._auto] != null ? AUTO[root.CraftGame._auto] : null;
// ---------- 工程の進め方（yield 秒 で待つ。0 は次のコマ） ----------
let DT = 1 / 60;
function* go(kind, at, x, y, z) { cam(x, y, z, .7); st.hero.fadeTo = 0; yield .28; Object.assign(st.hero, { kind, at, strike: -9, t0: st.t, fadeTo: 1, hold: true, raise: false }); st.view = 'room'; st.parts = []; yield .45; }
function* bench() { st.benchTo = 1; st.parts = []; yield .45; st.view = 'bench'; st.hero.fade = 0; }
const forceIn = () => { const f = force(); if (f != null) return f; const a = auto(); return a != null && st.phT > .35 ? a : null; };
/** ふいご: 押したまま温め、枠の中で離す。戻り値は ずれ ÷ 当たりの幅 */
function* bellows(limit) {
  const h = cl(.05 * st.P.wide, .026, .085), c = .985 - h; st.zone = [c - h, Math.min(1, c + h)]; st.iron = 'fire'; st.btn = 'wind'; st.cool = false; let t = 0, sn = 0, used = false; clearInp(); st.phT = 0;
  while (true) {
    yield 0; t += DT; const f = forceIn(); if (f != null) { st.temp = c - h * f; return f; }
    st.hold = inp.down;
    if (inp.down) { used = true; st.touched = true; st.temp += .40 / Math.pow(st.P.slow, .8) * DT; sn -= DT; if (sn <= 0) { snd('forgeFire', .9, .95 + st.temp * .2); sn = .62; } if (st.temp >= 1.06) { st.hold = false; st.temp = .97; return 2.6; } }
    else { if (used && st.temp > .5) { st.hold = false; return Math.abs(st.temp - c) / h; } st.temp = Math.max(.12, st.temp - .02 * DT); }
    if (t > limit) { st.hold = false; return 9; }
  }
}
function* ph_heat() {
  yield* go('bellow', 'bellow', 720, 610 + E * .12, 1); emo('note'); const e = yield* bellows(12); const sc = scoreN(e); heatDone(sc); yield .8; st.zone = null; st.iron = null; return sc;
}
function heatDone(sc) { st.press = st.t; const k = mark(sc, FIRE[0], FIRE[1] - 160); snd('anvil', .6, 1.2); if (k) { snd('brewGood', .9); sparks(FIRE[0], FIRE[1] - 10, k === 2 ? 46 : 16, 1.2, k === 2); } else { snd('anvilMiss'); emo('sweat'); } if (st.temp < .5) st.temp = .5; }
/** 温め直し（2 回まで） */
function* reheat() {
  st.ring = null; st.press2 = st.t; st.reheat--; snd('clink', .8); yield .22; st.btn2 = false; const need = st.temp; yield* go('bellow', 'bellow', 720, 610 + E * .12, 1); const e = yield* bellows(8); heatDone(scoreN(e)); if (st.temp < need) st.temp = need; yield .6; st.zone = null; st.iron = null; yield* toAnvil();
}
function* toAnvil() { yield* go('hammer', 'anvil', 330, 895, 1.22); st.btn = 'hammer'; st.cool = true; st.btn2 = true; clearInp(); }
/** 1打。点を返す（'re' = 炉に戻した） */
function* one(px, wait, awase) {
  st.ring = { r: RING0, v: 135 / st.P.slow * (awase ? 1.25 : 1), x: TIP[0] + (px || 0), both: awase }; st.phT = 0; inp.tap = false; let sc = null; const b0 = () => bandOf(awase ? .75 : st.temp);
  while (sc == null) {
    yield 0; const r = st.ring.r, b = b0(), g = goodOf(b), off = Math.abs(r - RING1); st.ring.r -= st.ring.v * DT;
    const f = force(), a = auto(); if (f != null) sc = scoreN(f); else if (a != null && r <= RING1 + 2) sc = scoreN(a);
    else if (!awase && inp.fire && st.btn2 && st.reheat > 0) { inp.fire = false; if (st.temp < .8) { yield* reheat(); return 're'; } }
    else if (r > RING1 + g * 3 && r > 96) take();
    else if (take()) sc = off <= b ? 100 : off <= g ? mix(88, 60, (off - b) / (g - b)) : 10;
    else if (r < RING1 - g - 8 || r < 3) sc = 0;
  }
  st.ring = null; if (awase) return sc; st.press = st.t; st.ham.t = st.t; st.hits++; st.temp = Math.max(.1, st.temp - HITCOOL); st.flat = .12;
  const x = TIP[0] + (px || 0), k = mark(sc, TIP[0], TIP[1] - 130), n = st.comboN;
  if (k === 2) { sparks(x, TIP[1] - 8, 20 + Math.min(8, n) * 9, 1 + Math.min(8, n) * .07, n > 3); st.shake = .16 + Math.min(8, n) * .02; st.flash = Math.max(st.flash, .1 + Math.min(8, n) * .03); snd('anvil', 1, 1 + Math.min(9, n - 1) * .055); if (n > 2) snd('clink', .5, 1 + Math.min(7, n - 3) * .12, .05); wave(x, TIP[1], 90 + Math.min(8, n) * 12); }
  else if (k) { sparks(x, TIP[1] - 8, 10, .8); snd('anvilGood'); st.shake = .08; } else { sparks(x, TIP[1] - 8, 3, .4); snd('anvilMiss'); if (rnd() < .5) emo('sweat'); }
  if (k) { st.hero.strike = st.t + .34; snd('anvilGood', .42, 1.18, .34); st.after = .34; }      // 相槌: うまく打てたら、英雄が続けて打つ
  yield wait == null ? .74 : wait; return sc;
}
function* ph_hammer() {
  yield* toAnvil(); emo('bang'); yield .3; const n = st.need = (D.FORGE_HITS[item.type] || 6) + Math.floor((st.P.diff || 0) / 3), S = []; const k0 = st.k;
  while (S.length < n) { const s = yield* one([0, -34, 30][S.length % 3]); if (s === 're') continue; S.push(s); st.k = Math.max(st.k, mix(k0, .9, S.length / n)); if (S.length === 1 && s >= 60) st.touched = true; yield .05; }
  let extra = null; st.btn2 = false; st.cool = false;
  // 紋が満ちていれば、最後の一打は「合わせ打ち」
  if (st.gauge > .985) extra = yield* together(); else st.k = 1;
  if (extra != null) S.push(extra); yield .5; st.btn = ''; return S.reduce((a, b) => a + b, 0) / S.length;
}
function* together() {
  st.gauge = 1; st.ready = true; st.btn = 'both'; snd('reveal', 1); wave(TIP[0], TIP[1], 220); inp.tap = false; st.phT = 0; let w = 0; while (true) { yield 0; w += DT; if (force() != null || (auto() != null && w > .3) || take() || w > 8) break; }
  st.press = st.t; if (IMG.poster && IMG.poster.ok) { st.cut = { t: 0 }; snd('skill', 1.3); snd('summonCharge', .5); yield calm() ? .9 : 1.6; st.cut = null; }
  st.ham.both = true; st.ham.raise = st.t; st.hero.raise = true; cam(341, 880, 1.5, .5); st.dark = .55; yield .55; const sc = yield* one(0, 0, true), good = sc >= 60; st.ready = false; st.press = st.t;
  st.hero.strike = st.t + .10; st.hero.raise = false; st.ham.t = st.t + .05; st.ham.both = false; snd('miss', 1.2, .8); yield .1; st.gauge = 0; st.btn = ''; st.hits += 2; st.k = 1; st.awase = good ? 1 : 0;
  if (good) { st.comboN++; st.flash = 1; st.shake = .55; sparks(TIP[0], TIP[1] - 8, 150, 1.75, true); for (let i = 0; i < 3; i++) wave(TIP[0], TIP[1], 380 - i * 50, i ? '255,170,70' : '255,250,220', -i * .09); snd('anvil', 1.7, .82); snd('anvil', 1.2, 1.24, .02); snd('crit', 1.1, .9); snd('summonFlash', .35); st.slow = .45; star(341, 760, 3, st.comboN); }
  else { st.comboN = 0; st.shake = .12; sparks(TIP[0], TIP[1] - 8, 8, .6); snd('anvilMiss', 1.2); star(341, 780, 0); emo('sweat'); }
  st.dark = 0; yield 1.1; if (good) emo('note'); cam(330, 895, 1.22, .6); yield .7; return sc;
}
function* ph_fold() {
  yield* toAnvil(); st.fold = { n: 0, t: 9 }; const n = 4 + Math.floor((st.P.diff || 0) / 3), S = []; yield .2;
  while (S.length < n) { const s = yield* one(S.length % 2 ? -46 : 46, .3); if (s === 're') continue; S.push(s); if (s >= 60) { st.fold.n++; st.fold.t = 0; st.fold.side = S.length % 2; snd('chop', .7, .8, .1); } yield .5; }
  yield .3; st.btn2 = false; st.cool = false; st.btn = ''; if (!st.shaping) { st.flash = .6; snd('anvil', 1, .9); st.k = 1; } st.fold = null; yield .5; return S.reduce((a, b) => a + b, 0) / S.length;
}
function* ph_quench() {
  st.temp = Math.max(st.temp, .92); yield* go('quench', 'tub', 330, 1268 - E * .1, 1.22); st.btn = 'drop'; const h = cl(.042 * st.P.wide, .022, .075), c = .58; st.zone = [c - h, c + h]; st.cool = false; clearInp(); st.phT = 0; yield .15; let e = null;
  while (e == null) { yield 0; st.temp -= .27 / st.P.slow * DT; const f = force(), a = auto(); if (f != null) { st.temp = c; e = f; } else if (a != null && st.temp <= c) e = a; else if (take()) e = Math.abs(st.temp - c) / h; else if (st.temp < c - 3.2 * h) e = 9; }
  const sc = scoreN(e); st.press = st.t; st.hero.hold = false; st.hero.t0 = st.t; yield .56; snd('quench', 1.5); steam(TUB[0], TUB[1] - 6, 26); mark(sc, 347, 1140); if (sc < 60) { snd('anvilMiss', .7); emo('sweat'); }
  while (st.temp > .06) { st.temp -= 1.2 * DT; if (rnd() < DT * 30) steam(TUB[0], TUB[1] - 6, 1); yield 0; } st.zone = null; st.btn = ''; yield .7; return sc;
}
/** 研ぎ: 行き来する光に、砥石を重ねて左右になぞる */
function* ph_grind() {
  yield* bench(); st.temp = .05; st.btn = 'stone'; const A = 232, tol = cl(50 * st.P.wide, 34, 120), per = 2.7 * st.P.slow, dur = per * 3; st.g = { gx: -A, x: -A, on: false, A, tol, u: 0, shine: st.shine }; clearInp(); let t = 0, sum = 0, idle = 0, sn = 0;
  while (t < dur) {
    yield 0; const f = forceIn(); if (f != null) { st.g.shine = 1; sum = scoreN(f) * dur; break; }
    const on = inp.down, g = st.g; g.on = on; if (on) g.x = inp.key ? mix(g.x, g.gx, Math.min(1, DT * 7)) : cl(inp.x - 360, -290, 290);
    if (!t && !on) { idle += DT; if (idle < 6) continue; } if (on) st.touched = true;
    t += DT; g.u = t / dur; g.gx = -A * Math.cos(t / per * TAU); const s = on ? scoreN(Math.max(0, Math.abs(g.x - g.gx) / tol - .35)) : 0; g.near = s >= 60; sum += s * DT; if (s >= 60) { g.shine = Math.min(1, g.shine + DT / dur * 1.15); sparks(360 + g.x, CY() + 8, rnd() < DT * 60 ? 2 : 0, .7, false, true); }
    sn -= DT; if (on && sn <= 0 && g.near) { snd('chop', .45, 1.35 + .2 * Math.sin(t * 9)); sn = .16; }
  }
  const sc = sum / dur; st.shine = Math.max(st.shine, st.g.shine); mark(sc, 360, CY() - 120, true); snd(sc >= 60 ? 'clink' : 'anvilMiss', 1); st.g.on = false; st.btn = ''; yield .8; st.g = null; return sc;
}
/** 彫金: 紋章の線を、始まりの光からなぞる */
function* ph_engrave() {
  yield* bench(); const fam = (D.MATERIALS[item.mat] || {}).fam, L = emblem(fam), tol = cl(20 * st.P.wide, 13, 46), total = L.reduce((a, l) => a + l.len, 0), limit = (4 + total / 95) * Math.pow(st.P.slow, .8); st.e = { L, s: 0, i: 0, q: [], left: 1, tol, tip: null, a: 1 }; st.btn = 'chisel'; clearInp(); let t = 0, sum = 0, sn = 0, begun = false;
  while (st.e.s < L.length && t < limit) {
    yield 0; const e = st.e, f = forceIn(); if (f != null) { sum = scoreN(f) * total; e.s = L.length; break; } if (inp.down) begun = true; if (begun || st.phT > 6) t += DT; e.left = 1 - t / limit; sn -= DT;
    const pts = inp.key && inp.down ? null : inp.trail.splice(0); if (!inp.down && !(pts && pts.length)) { e.tip = null; continue; }
    if (!pts) { const l = L[e.s], m = Math.max(1, Math.round(150 * DT / l.step)); for (let j = 0; j < m && e.i < l.pts.length - 1; j++) { e.i++; e.q.push([e.s, e.i, 78]); sum += 78 * l.step; } e.tip = l.pts[e.i]; if (e.i >= l.pts.length - 1) { e.s++; e.i = 0; snd('clink', .8, 1 + e.s * .15); } continue; }
    if (inp.down) pts.push([inp.x, inp.y]);
    for (const [px, py] of pts) {
      const l = L[e.s]; if (!l) break; const x = px - 360, y = py - CY(); e.tip = [x, y]; if (e.i === 0 && Math.hypot(x - l.pts[0][0], y - l.pts[0][1]) > Math.max(46, tol * 1.6)) continue;
      let b = 1e9, bi = e.i; const far = Math.min(l.pts.length - 1, e.i + Math.ceil(70 / l.step)); for (let i = e.i; i <= far; i++) { const q = Math.hypot(x - l.pts[i][0], y - l.pts[i][1]) + (i - e.i) * l.step * .04; if (q < b) { b = q; bi = i; } }
      if (b > tol * 2.6 || bi <= e.i) continue; const s = scoreN(Math.max(0, b / tol - .3)); sum += s * (bi - e.i) * l.step; for (let i = e.i + 1; i <= bi; i++) e.q.push([e.s, i, s]); e.i = bi; st.touched = true; sparks(360 + l.pts[bi][0], CY() + l.pts[bi][1], 1, .45, s >= 90); if (sn <= 0) { snd('chop', .35, 1.7); sn = .11; }
      if (e.i >= l.pts.length - 2) { sum += s * (l.pts.length - 1 - e.i) * l.step; e.s++; e.i = 0; snd('clink', .9, 1 + e.s * .15); }
    }
  }
  const sc = Math.min(100, sum / total); st.engraved = sc >= 40; st.e.done = st.t; mark(sc, 360, CY() - 60, true); snd(sc >= 60 ? 'brewGood' : 'anvilMiss', 1); st.btn = ''; yield 1; st.e = null; return sc;
}
/** 魔力の付与: 押すと広がり、離すと縮む光の輪を、動く輪に重ねておく */
function* ph_enchant() {
  yield* bench(); st.btn = 'rune'; const m = st.m = { v: .1, vel: 0, zc: .5, half: .11 * st.P.wide, zs: R(0, 6), near: false }, dur = 4; clearInp(); st.phT = 0; let t = 0, sum = 0, cnt = 0, sc = null, sn = 0;
  while (t < dur) {
    yield 0; const f = forceIn(); if (f != null) { sc = scoreN(f); break; } t += DT; m.u = t / dur; m.zs += DT * 1.1 / st.P.slow; m.zc = .55 + .25 * Math.sin(m.zs) * Math.cos(m.zs * .37); if (inp.down) st.touched = true;
    m.vel = cl((m.vel + (inp.down ? 1.6 : -1.4) * DT) * (1 - 1.2 * DT), -.9, .9); m.v = cl(m.v + m.vel * DT); if (m.v <= 0 || m.v >= 1) m.vel = 0; const s = scoreN(Math.max(0, Math.abs(m.v - m.zc) / m.half - .25)); m.near = s >= 60; if (t > .8) { sum += s * DT; cnt += DT; } st.glow = Math.min(1, st.glow + (m.near ? DT * .35 : 0)); sn -= DT; if (m.near && sn <= 0) { snd('clink', .3, 1 + m.v); sn = .4; }
  }
  if (sc == null) sc = sum / Math.max(.01, cnt); st.glow = Math.max(.25, sc / 100); mark(sc, 360, CY() - 60, true); snd(sc >= 60 ? 'brewGood' : 'anvilMiss', 1.2); if (sc >= 60) wave(360, CY(), 330, '170,150,255'); st.m = null; st.btn = ''; yield .9; return sc;
}
function* ph_polish() {
  yield* bench(); st.btn = 'shine'; const n = 3 + Math.floor((st.P.diff || 0) / 4), win = .36 * st.P.wide + .1 * st.P.slow, S = [];
  while (S.length < n) {
    st.lit = null; clearInp(); let w = R(.7, 1.8), s = null; while (w > 0 && s == null) { yield 0; w -= DT; if (take()) s = 0; } 
    if (s == null) { const q = (T && T.spots.length && T.spots[(rnd() * T.spots.length) | 0]) || [0, 0]; st.lit = { x: 360 + q[0] * 520, y: CY() + q[1] * 520, t: 0 }; snd('clink', .9, 1.3); st.phT = 0; inp.tap = false; while (s == null) { yield 0; st.lit.t += DT; const r = st.lit.t, f = force(), a = auto(); if (f != null) s = scoreN(f); else if (a != null && r > .12) s = scoreN(a); else if (take()) s = scoreN(r <= win * .5 ? 0 : r <= win ? (r - .5 * win) / (.5 * win) : 1 + (r - win) / win * 2); else if (r > 3 * win) s = 0; } }
    const p = st.lit || { x: 360, y: CY() }; st.lit = null; S.push(s); mark(s, p.x, p.y, true); snd(s >= 60 ? 'anvilGood' : 'anvilMiss', .7, 1.4); if (s >= 60) { st.shine = Math.min(1, st.shine + .7 / n); sparks(p.x, p.y, 12, .6, true, true); } yield .55;
  }
  st.btn = ''; yield .3; return S.reduce((a, b) => a + b, 0) / n;
}
/** 流し込み: 押しているあいだ、溶けた鉄が型に満ちる。枠の中で離す */
function* ph_pour() {
  yield* bench(); st.btn = 'ladle'; st.temp = .93; const h = cl(.055 * st.P.wide, .03, .1), c = R(.62, .8); st.zone = [c - h, c + h]; st.pour = { v: 0, c, on: false, a: 1 }; clearInp(); st.phT = 0; let e = null, t = 0;
  while (e == null) { yield 0; t += DT; const p = st.pour, f = forceIn(); if (f != null) { p.v = c; e = f; break; } if (inp.down && !p.on) snd('pourL', 1.2); if (p.on && !inp.down && p.v > .04) { e = Math.abs(p.v - c) / h; break; } p.on = inp.down; if (p.on) { st.touched = true; p.v += .32 / st.P.slow * DT; if (rnd() < DT * 20) sparks(360 - 250 + 500 * Math.min(1, p.v), CY() + 10, 1, .5); if (p.v > 1.05) e = 9; } if (t > 10 * st.P.slow && !p.on) e = 9; }
  const sc = scoreN(e); st.pour.on = false; st.press = st.t; mark(sc, 360, CY() - 110, true); snd(sc >= 60 ? 'anvilGood' : 'anvilMiss'); yield .5; st.zone = null; let u = 0; while (u < .7) { yield 0; u += DT; st.pour.v = mix(st.pour.v, 1, Math.min(1, DT * 6)); } st.k = 1; st.kv = 1; st.pour.a = 0; st.btn = ''; yield .5; st.pour = null; return sc;
}
const PH = { heat: ph_heat, hammer: ph_hammer, fold: ph_fold, quench: ph_quench, grind: ph_grind, engrave: ph_engrave, enchant: ph_enchant, polish: ph_polish, pour: ph_pour };
function* play() {
  st.phase = 'ready'; const first = st.keys[0]; st.btn = BENCH[first] && first !== 'pour' ? 'hammer' : ICON[first]; clearInp(); while (!inp.tap && force() == null && auto() == null) yield 0; st.press = st.t; clearInp(); snd('tap', 1); yield .3;
  for (let i = 0; i < st.keys.length; i++) {
    const key = st.keys[i]; st.i = i; st.key = key; st.btn = ''; st.btn2 = false; st.phase = 'play'; st.phT = 0; st.touched = false; st.guide = !seen(key); cur.say(key);
    if (!BENCH[key] && st.benchTo) { st.benchTo = 0; st.view = 'room'; }
    const sc = cl(yield* PH[key](), 0, 100); st.parts2.push({ key, name: D.CRAFT_PHASES[key].name, score: Math.round(sc) }); if (sc >= 60) sawIt(key); cur.done(i, sc); st.phase = 'gap'; st.btn = ''; yield .1;
  }
  st.phase = 'fin'; st.gone = true; yield .25; cur.finish(); while (true) yield 9;
}
// 指の絵は、その工程で一度うまくいくまで出す
const SEEN = 'seikan-forge-seen'; const seenSet = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN) || '[]')); } catch (e) { return new Set(); } };
const seen = k => seenSet().has(k), sawIt = k => { try { const s = seenSet(); if (!s.has(k)) { s.add(k); localStorage.setItem(SEEN, JSON.stringify([...s])); } } catch (e) { /* 覚えられなくても遊べる */ } };
// ---------- 進める ----------
let G = null, wait = 0;
function step(dt) {
  st.real += dt; st.flash = Math.max(0, st.flash - dt * (st.flash > .4 ? 4.5 : 2.2)); if (st.slow) { st.slow -= dt; dt *= .35; if (st.slow <= 0) st.slow = 0; }
  st.t += dt; st.phT += dt; DT = dt; if (st.cool) st.temp = Math.max(.1, st.temp - COOL * dt);
  st.hx += ((st.ring ? st.ring.x - TIP[0] : st.hx) - st.hx) * Math.min(1, dt * 9);
  wait -= dt; if (wait <= 0) { const y = G.next(); wait = y.done ? 9 : y.value || 0; }
  st.kv += (st.k - st.kv) * Math.min(1, dt * 14); if (st.flat > 0) st.flat -= dt; if (st.fold) st.fold.t += dt; st.benchA = cl(st.benchA + (st.benchTo ? dt : -dt) * 3.2);
  if (st.camT < 1) { st.camT = Math.min(1, st.camT + dt / st.camD); const k = ease(st.camT); for (const q of ['x', 'y', 'z']) st.cam[q] = mix(st.cam0[q], st.cam1[q], k); }
  const h = st.hero; if (h.fadeTo != null) h.fade += cl(h.fadeTo - h.fade, -dt * 4.5, dt * 4.5);
  st.fire += ((st.hold ? 1.15 : .35) - st.fire) * Math.min(1, dt * 4); st.shake = Math.max(0, st.shake - dt); st.warm += (Math.min(1, st.comboN / 6) - st.warm) * Math.min(1, dt * 4); st.darkS += (st.dark - st.darkS) * Math.min(1, dt * 7);
  if (st.after != null) { st.after -= dt; if (st.after <= 0) { sparks(TIP[0], TIP[1] - 8, 8, .7); st.after = null; } }
  if (st.cut) st.cut.t += dt; if (st.say) { st.say.t += dt; if (st.say.t > st.say.d) st.say = null; }
  for (const p of st.stars) p.t += dt; st.stars = st.stars.filter(p => p.t < 1); for (const w of st.waves) w.t += dt; st.waves = st.waves.filter(w => w.t < .6);
  for (const q of st.parts) { q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; if (q.k === 's') { q.vy += 900 * dt; if (q.y > q.floor) { q.y = q.floor; q.vy *= -.35; q.vx *= .5; } } else q.vy *= 1 - dt * .5; } st.parts = st.parts.filter(q => q.t < q.life);
  if (st.hold && rnd() < dt * 30) st.parts.push({ k: 's', x: FIRE[0] + R(-60, 60), y: FIRE[1] - 20, vx: R(-60, 60), vy: R(-320, -140), t: 0, life: R(.4, .9), floor: 9999 });
}
// ---------- 部屋の絵 ----------
const glow = (x, y, r, c, a) => { if (a <= .003) return; const g = X.createRadialGradient(x, y, 2, x, y, r); g.addColorStop(0, `rgba(${c},${a.toFixed(3)})`); g.addColorStop(1, `rgba(${c},0)`); X.save(); X.globalCompositeOperation = 'lighter'; X.fillStyle = g; X.fillRect(x - r, y - r, r * 2, r * 2); X.restore(); };
function flames(x0, y0, S, hot) { const t = st.t, tongue = (k, dy) => { const w = 74 * k * S, y = y0 + dy; X.beginPath(); X.moveTo(x0 - w, y); const T = [[-.78, .48], [-.42, .78], [-.02, 1.08], [.36, .74], [.74, .52]]; T.forEach(([u, h], i) => { const x = x0 + u * w + Math.sin(t * 4.2 + i * 1.7) * 5 * k, tip = y - h * 92 * k * S * hot * (1 + .13 * Math.sin(t * 7.1 + i * 2.3) + .07 * Math.sin(t * 13 + i)), px = i ? x0 + (T[i - 1][0] + u) / 2 * w : x0 - w, nx = i < 4 ? x0 + (T[i + 1][0] + u) / 2 * w : x0 + w, v = y - h * 26 * k; X.bezierCurveTo(px + 2, v - 16 * k, x - 9 * k, tip + 30 * k, x + Math.sin(t * 5.3 + i) * 5 * k, tip); X.bezierCurveTo(x + 5 * k, tip + 26 * k, nx - 2, v - 20 * k, nx, i < 4 ? y - 30 * k : y); }); X.quadraticCurveTo(x0, y + 14 * k, x0 - w, y); X.closePath(); };
  X.lineJoin = 'round'; tongue(1, 0); X.strokeStyle = 'rgba(70,20,12,.75)'; X.lineWidth = 5; X.stroke(); X.fillStyle = '#d4531f'; X.fill(); tongue(.76, -2); X.fillStyle = '#ee8a2b'; X.fill(); tongue(.46, -4); X.fillStyle = '#ffd36b'; X.fill(); }
function chain(x0, y0, x, y, bar) { const n = Math.max(2, Math.round((y - y0) / 15)); X.lineCap = 'round'; for (let i = 0; i < n; i++) { const u = (i + .5) / n; X.beginPath(); X.ellipse(x0 + (x - x0) * u, y0 + (y - y0) * u, i % 2 ? 2.5 : 6, 9, 0, 0, 7); X.strokeStyle = '#1d1a20'; X.lineWidth = 7; X.stroke(); X.strokeStyle = '#b4adab'; X.lineWidth = 3.2; X.stroke(); } if (bar) { X.beginPath(); X.moveTo(x - 46, y + 8); X.lineTo(x + 46, y + 8); X.strokeStyle = '#241611'; X.lineWidth = 17; X.stroke(); X.strokeStyle = '#8a5730'; X.lineWidth = 10; X.stroke(); } }
const QUE = [.25, .9, .1, .1, .22, .08, .28, .28, .28, .28, .18, .1, .8, .9, .1, .2], BEL = [.2, .1, .1, .1, .2, .25, .12, .12, .12, .15];
const NOGRIP = { tip: [73, 58], floor: [48, 91] }, grip = n => SP.forgeGrip(hero, n) || NOGRIP;
let FRAME = {};
/** 英雄のコマ。焼けた鉄の所だけ、いまの温度の色に塗り替える。絵が届くまでは立ち姿 */
function heroFrame(n, temp) {
  const ready = SP.forgeReady(hero), q = Math.round(cl(temp) * 24), key = (ready ? n : 'x') + '|' + (n[0] === 'b' ? 0 : q); if (FRAME[key]) return FRAME[key];
  const src = SP.heroCanvas(hero, ready ? n : 'idle0'), c = document.createElement('canvas'), g = grip(n); c.width = c.height = 192; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingEnabled = false; if (src && src.width) x.drawImage(src, 0, 0, 192, 192); if (!ready) return c;
  if (n[0] !== 'b') { const d = x.getImageData(0, 0, 192, 192), p = d.data, h = heat(q / 24), quench = n[0] === 'q';
    for (let i = 0; i < p.length; i += 4) { const px = i / 4 % 192, py = (i / 4 / 192) | 0; if (!p[i + 3]) continue; if (Math.abs(px - g.tip[0] * 2) > (quench ? 13 : 18) || Math.abs(py - g.tip[1] * 2) > (quench ? 26 : 12)) continue;
      const r = p[i], gg = p[i + 1], b = p[i + 2]; if (!(r > 190 && r - b > 90 && gg > 50)) continue; if (quench && T && T.a) { p[i + 3] = 0; continue; } const L = (r + gg + b) / 480; for (let j = 0; j < 3; j++) p[i + j] = cl(h[j] * (.55 + .5 * L), 0, 255); }
    x.putImageData(d, 0, 0); }
  return FRAME[key] = c;
}
function heroPose() {
  const h = st.hero, s = st.t - (h.t0 || 0);
  if (h.kind === 'bellow') { const T = st.hold ? BEL.map(v => v * .8) : BEL.map(v => v * 1.6), sum = T.reduce((a, b) => a + b); let u = s % sum, i = 0; while (u > T[i]) u -= T[i++]; return 'bellow_' + Math.min(9, i); }
  if (h.kind === 'quench') { if (h.hold) return 'quench_1'; let u = s, i = 2; while (i < 13 && u > QUE[i]) u -= QUE[i++]; return 'quench_' + i; }
  if (h.raise) return 'hammer_4'; const d = st.t - h.strike;      // 打つ瞬間 = コマ6
  if (d < -.24) return d < -.5 || h.strike < 0 ? 'hammer_0' : 'hammer_3'; if (d < -.05) return 'hammer_4'; if (d < 0) return 'hammer_5'; if (d < .08) return 'hammer_6'; if (d < .17) return 'hammer_7'; if (d < .26) return 'hammer_8'; return 'hammer_0';
}
const TN = document.createElement('canvas'); TN.width = TN.height = 192;
/** 英雄を暗くして、炉か鉄の側から火の色を当てる。焼けた鉄は暗くしない */
function shade(c, at) { const x = TN.getContext('2d'); x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, 192, 192); x.drawImage(c, 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(8,8,24,.34)'; x.fillRect(0, 0, 192, 192); const k = at === 'bellow' ? .30 + .25 * st.fire : .10 + .42 * st.temp, g = at === 'bellow' ? x.createLinearGradient(170, 0, 60, 0) : x.createRadialGradient(150, 118, 4, 150, 118, 110); g.addColorStop(0, `rgba(255,140,50,${k})`); g.addColorStop(1, 'rgba(255,120,40,0)'); x.fillStyle = g; x.globalCompositeOperation = 'overlay'; x.fillRect(0, 0, 192, 192); x.fillRect(0, 0, 192, 192); x.globalCompositeOperation = 'destination-in'; x.drawImage(c, 0, 0);
  if (at === 'anvil' || at === 'tub') { const tp = grip(LASTN).tip; x.save(); x.beginPath(); x.ellipse(tp[0] * 2, tp[1] * 2, at === 'tub' ? 14 : 18, at === 'tub' ? 26 : 12, 0, 0, 7); x.clip(); x.globalCompositeOperation = 'source-over'; x.drawImage(c, 0, 0); x.restore(); } x.globalCompositeOperation = 'source-over'; return TN; }
let LASTN = 'hammer_0';
function drawHero(n) { LASTN = n;
  const h = st.hero, [px, py] = POST[h.at], g = grip(n), flip = h.at === 'bellow' ? -1 : 1, w = 96 * K, c = heroFrame(n, st.temp), x = px - (flip < 0 ? 96 - g.floor[0] : g.floor[0]) * K, y = py - g.floor[1] * K;
  X.save(); X.globalAlpha = h.fade; X.fillStyle = 'rgba(0,0,0,.3)'; X.beginPath(); X.ellipse(px, py - 4, 62, 17, 0, 0, 7); X.fill(); X.imageSmoothingEnabled = false; X.translate(x + (flip < 0 ? w : 0), y); X.scale(flip, 1); X.drawImage(shade(c, h.at), 0, 0, w, w); X.restore();
  return [px + (g.tip[0] - g.floor[0]) * K * flip, py + (g.tip[1] - g.floor[1]) * K];
}
/** マスターの槌（右上から打ち下ろす） */
function hammer() {
  const d = st.t - st.ham.t; let a = 0; if (st.ham.raise != null && st.ham.both) a = 1.25 * out3((st.t - st.ham.raise) / .5); else if (d < 0) a = 1.25; else if (d < .5) a = 0;
  const up = .62; let ang = st.ham.both || d < 0 ? up + a * .06 : d < .06 ? mix(up, 0, d / .06) * 0 : d < .16 ? 0 : mix(0, up, ease((d - .16) / .3)); if (st.ring && st.ring.r < 60) ang = up + .1;
  const on = st.hero.at === 'anvil' ? st.hero.fade : 0; if (on < .05) return;
  X.save(); X.globalAlpha = on; X.translate(610 + st.hx, 858); X.rotate(ang); X.translate(-610, -858); X.lineJoin = 'round';                    // 柄の元（右）を軸に回す
  X.fillStyle = '#21140f'; X.fillRect(352, 846, 292, 25); X.fillStyle = '#4a3024'; X.fillRect(356, 850, 284, 17); X.fillStyle = '#6e4a35'; X.fillRect(356, 850, 284, 4); X.fillStyle = '#3a2a26'; for (let i = 0; i < 5; i++) X.fillRect(560 + i * 15, 848, 9, 21);
  X.fillStyle = '#15161c'; X.fillRect(309, 806, 66, 88); X.fillStyle = '#3d4352'; X.fillRect(314, 811, 56, 78); X.fillStyle = '#59617a'; X.fillRect(314, 811, 12, 78); X.fillStyle = '#272b38'; X.fillRect(356, 811, 14, 78); X.fillStyle = '#8089a0'; X.fillRect(314, 811, 56, 4); { const q = X.createLinearGradient(0, 889, 0, 830); q.addColorStop(0, `rgba(255,130,40,${.55 * st.temp})`); q.addColorStop(1, 'rgba(255,130,40,0)'); X.fillStyle = q; X.fillRect(314, 811, 56, 78); } X.fillStyle = '#353945'; X.fillRect(314, 880, 56, 9); X.fillStyle = '#9c7a3c'; X.fillRect(314, 842, 56, 3); X.fillRect(314, 862, 56, 3); X.save(); X.translate(342, 853.5); X.rotate(Math.PI / 4); X.fillRect(-7, -7, 14, 14); X.fillStyle = '#1c2030'; X.fillRect(-3.5, -3.5, 7, 7); X.restore(); X.restore();
}
/** 金床の上の鉄。打つたびに作る物の形へ（折り返しのときは、折り重なる鉄の板） */
function iron() {
  if (st.hero.at !== 'anvil' || st.hero.fade < .05) return; const c = rgba(heat(st.temp)), hi = rgba(heat(st.temp + .22)), dk = rgba(heat(st.temp).map(v => v * .5)), sq = st.flat > 0 ? 1 - .16 * st.flat / .12 : 1; X.save(); X.globalAlpha = st.hero.fade; X.translate(TIP[0] + 8, TIP[1] + 4);
  if (st.fold) { const f = st.fold, u = cl(f.t / .3), s = f.side ? 1 : -1, w = 190, h = 26, open = f.n && u < 1, ex = cl((f.t - .3) / .25), hw = open ? w / 2 : mix(w / 2, w, f.n ? ease(ex) : 1), hh = open ? h * .8 : mix(h * 1.5, h, f.n ? ease(ex) : 1), bx = open ? (s > 0 ? -w / 2 : 0) : mix(f.n ? (s > 0 ? -w / 2 : 0) : -w / 2, -w / 2, f.n ? ease(ex) : 1);
    const slab = (x, y, a, b) => { X.fillStyle = '#1a1116'; X.fillRect(x - 4, y - b / 2 - 4, a + 8, b + 8); X.fillStyle = c; X.fillRect(x, y - b / 2, a, b); X.fillStyle = hi; X.fillRect(x, y - b / 2, a, 5); X.fillStyle = dk; const n = Math.min(5, f.n + 1); for (let i = 1; i < n; i++) X.fillRect(x, y - b / 2 + b * i / n, a, 1.6); };
    slab(bx, 0, hw, hh); if (open) { X.save(); X.scale(1, 1); const an = Math.PI * ease(u), x = Math.cos(an) * w / 2 * s, y = -Math.sin(an) * 70; X.beginPath(); X.moveTo(0, -h / 2); X.lineTo(x, y - h / 2 - (u > .5 ? h * .5 : 0)); X.lineTo(x, y + h / 2 - (u > .5 ? h * .5 : 0)); X.lineTo(0, h / 2); X.closePath(); X.strokeStyle = '#1a1116'; X.lineWidth = 8; X.stroke(); X.fillStyle = hi; X.fill(); X.restore(); } }
  else { const s = shapeCanvas(st.kv, st.temp); if (s) { const w = T.long ? 262 : 190, h = T.long ? 170 : 128; X.scale(1 + (1 - sq) * .5, sq); X.imageSmoothingEnabled = true; X.save(); X.globalAlpha *= .5; X.filter = 'none'; X.drawImage(shadowOf(s), -w / 2 + 3, -h / 2 + 9, w, h); X.restore(); X.drawImage(s, -w / 2, -h / 2, w, h); } }
  X.restore();
}
const SH = document.createElement('canvas'); SH.width = SH.height = SN;
function shadowOf(s) { const g = SH.getContext('2d'); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, SN, SN); g.drawImage(s, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#05060c'; g.fillRect(0, 0, SN, SN); return SH; }
/** 火花・湯気・広がる輪 */
function drawFx() {
  for (const w of st.waves) { if (w.t < 0) continue; const u = w.t / .6; X.globalAlpha = 1 - u; X.strokeStyle = `rgb(${w.c})`; X.lineWidth = 12 * (1 - u) + 1; X.beginPath(); X.ellipse(w.x, w.y, w.s * out3(u), w.s * .62 * out3(u), 0, 0, TAU); X.stroke(); } X.globalAlpha = 1;
  for (const q of st.parts) { const u = q.t / q.life; if (q.k === 's') { X.globalAlpha = 1 - u * u; X.strokeStyle = q.cool ? (u < .4 ? '#f4f8ff' : '#a9c4ea') : u < .35 ? '#fff3c0' : u < .7 ? '#ffc24d' : '#ff7a2a'; X.lineWidth = q.gold ? 5.5 : 4.5; X.lineCap = 'round'; X.beginPath(); X.moveTo(q.x, q.y); X.lineTo(q.x - q.vx * (q.gold ? .034 : .022), q.y - q.vy * (q.gold ? .034 : .022)); X.stroke(); } else { const r = q.r * (1.3 + u * 1.9), g = X.createRadialGradient(q.x, q.y, 0, q.x, q.y, r); g.addColorStop(0, 'rgba(240,242,250,.75)'); g.addColorStop(.45, 'rgba(240,242,250,.4)'); g.addColorStop(1, 'rgba(240,242,250,0)'); X.globalAlpha = Math.min(1, u * 5) * (1 - u) * .85; X.fillStyle = g; X.fillRect(q.x - r, q.y - r, r * 2, r * 2); } } X.globalAlpha = 1;
}
function scene() {
  const c = st.cam, sh = st.shake > 0 && !calm() ? st.shake * 26 : 0; X.save(); X.translate(W / 2 + (sh ? R(-sh, sh) : 0), SY + (sh ? R(-sh, sh) : 0)); X.scale(c.z, c.z); X.translate(-c.x, -c.y); X.imageSmoothingEnabled = true;
  const L = k => pic(k, 0, 0, 1080, 1800), fl = .85 + .1 * Math.sin(st.t * 9) + .05 * Math.sin(st.t * 23), n = heroPose(), bel = st.hero.kind === 'bellow' && st.hero.at === 'bellow';
  L('day'); X.fillStyle = 'rgba(5,6,16,.34)'; X.fillRect(0, 0, 1080, 1800); glow(FIRE[0], FIRE[1] - 30, 330 + 130 * st.fire, '255,140,50', (.28 + .34 * st.fire) * fl);
  X.save(); X.beginPath(); X.moveTo(436, 545); X.lineTo(436, 470); X.quadraticCurveTo(540, 370, 644, 470); X.lineTo(644, 545); X.closePath(); X.clip(); flames(FIRE[0] - 34, FIRE[1], .62, .7 + .5 * st.fire); flames(FIRE[0] + 36, FIRE[1] + 4, .7, .8 + .55 * st.fire); X.restore();
  if (st.iron === 'fire') { const a = 1; const s = shapeCanvas(st.kv, st.temp); if (s) { X.save(); X.globalAlpha = a; X.translate(540, 516); X.rotate(-.08); X.drawImage(shadowOf(s), -88, -54, 180, 116); X.drawImage(s, -88, -58, 176, 116); X.restore(); } glow(540, 518, 150, heat(st.temp).map(Math.round).join(), .55 * st.temp); }
  const b = bel ? PUMP[+n.split('_')[1]] : 2, BO = [[853, 487], [860, 497], [862, 507]]; L('bell' + b); chain(852, 270, BO[b][0], BO[b][1]); let tip; const PH = bel ? (() => { const g = grip(n); return [POST.bellow[0] - (g.tip[0] - g.floor[0]) * K, POST.bellow[1] + (g.tip[1] - g.floor[1]) * K]; })() : [888, 435];
  chain(888, 270, PH[0], PH[1], !bel); X.beginPath(); X.arc(870, 270, 18, Math.PI, 0); X.strokeStyle = '#1d1a20'; X.lineWidth = 10; X.stroke(); X.strokeStyle = '#b4adab'; X.lineWidth = 4; X.stroke(); L('barrel');
  tip = drawHero(n);
  if (st.hero.at === 'tub') { const s = shapeCanvas(st.kv, st.temp); if (s) { const q = T.long ? 200 : 138; X.save(); X.globalAlpha = st.hero.fade; X.translate(tip[0], tip[1] + (T.long ? 26 : 12)); X.rotate(T.long ? Math.PI / 2 - .06 : 0); X.drawImage(shadowOf(s), -q / 2 - 3, -q / 2 - 3, q + 6, q + 6); X.drawImage(s, -q / 2, -q / 2, q, q); X.restore(); } }      // はさんだ鉄も、作った形で
  if (st.hero.at === 'tub' && IMG.barrel && IMG.barrel.ok) { X.drawImage(IMG.barrel, 0, TUB[1] / 1800 * IMG.barrel.naturalHeight, IMG.barrel.naturalWidth, 200 / 1800 * IMG.barrel.naturalHeight, 0, TUB[1], 1080, 200); }
  if (st.hero.at !== 'bellow') { const dipped = st.hero.at === 'tub' && !st.hero.hold && st.t - st.hero.t0 > .5; if (!dipped) glow(tip[0], tip[1], 60 + 120 * st.temp, heat(st.temp).map(Math.round).join(), .5 * st.temp * st.hero.fade); }
  iron(); hammer();
  if (st.darkS > .01) { X.fillStyle = `rgba(6,4,16,${st.darkS})`; X.fillRect(0, 0, 1080, 1800); glow(TIP[0], TIP[1], 240, '255,190,90', st.darkS * .9); X.globalAlpha = 1; drawHero(n); iron(); hammer(); }
  // 輪
  if (st.ring) { const bw = bandOf(st.ring.both ? .75 : st.temp), rr0 = Math.max(3, st.ring.r), C = (r, w, c) => { X.lineWidth = w; X.strokeStyle = c; X.beginPath(); X.arc(st.ring.x, TIP[1], Math.max(2, r), 0, TAU); X.stroke(); }; X.save(); C(RING1, bw * 2, 'rgba(255,150,50,.42)'); X.shadowColor = '#ff9a3a'; X.shadowBlur = 16; C(RING1 - bw, 2, '#ffcf87'); C(RING1 + bw, 2, '#ffcf87'); X.shadowBlur = 0; C(rr0, 8, 'rgba(4,6,14,.8)'); X.shadowColor = '#cfe2ff'; X.shadowBlur = 12; C(rr0, 3, '#e6eefb'); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + st.t * .6; dia(st.ring.x + Math.cos(a) * rr0, TIP[1] + Math.sin(a) * rr0, 7, '#f4f8ff', '#0a0e1a'); } X.restore(); }
  drawFx();
  X.restore();
  if (st.warm > .02) { const g = X.createRadialGradient(W / 2, SY, 220, W / 2, SY, 640 + E * .4); g.addColorStop(0, 'rgba(255,130,30,0)'); g.addColorStop(1, `rgba(255,120,30,${.42 * st.warm * (.85 + .15 * Math.sin(st.t * 8))})`); X.fillStyle = g; X.fillRect(0, 0, W, 900 + E); }
  const P = (x, y) => [W / 2 + (x - c.x) * c.z, SY + (y - c.y) * c.z]; overlayMarks(P);
}
/** 気持ちの吹き出しと、当たりの印 */
function overlayMarks(P) {
  if (st.say && st.view === 'room') { const s = st.say, h = st.hero, q = POST[h.at], [x, y] = P(q[0] + (h.at === 'bellow' ? -10 : 60), q[1] - 425), a = cl(Math.min(s.t * 7, (s.d - s.t) * 5)), b = 1 + .5 * (1 - out3(s.t * 4)); X.save(); X.globalAlpha = a; X.translate(x, Math.max(150, y) - 6 * Math.abs(Math.sin(s.t * 6))); X.scale(b, b); X.fillStyle = 'rgba(9,12,24,.9)'; X.strokeStyle = '#aebbd2'; X.lineWidth = 2; X.beginPath(); X.moveTo(0, -36); X.lineTo(36, 0); X.lineTo(6, 30); X.lineTo(-10, 48); X.lineTo(-9, 27); X.lineTo(-36, 0); X.closePath(); X.fill(); X.stroke(); icon(s.k, 0, 0, 34, s.k === 'sweat' ? '#8cc4e8' : s.k === 'bang' ? '#ff9a5a' : '#f0d9a0'); X.restore(); }
  // 当たりの印: 会心 = 金の星と連続の数・良し = 青い小さな星・外れ = 灰色の煙
  for (const p of st.stars) { const u = p.t, [x, y] = p.scr ? [p.x, p.y] : P(p.x, p.y), k = out3(u * 6), a = cl((1 - u) * 3); X.save(); X.globalAlpha = a; X.translate(x, y - 20 * u); if (p.k >= 2) { const r = (p.k === 3 ? 112 : 62 + Math.min(6, p.n) * 5) * (1.45 - .45 * k); X.save(); X.globalCompositeOperation = 'lighter'; const g = X.createRadialGradient(0, 0, 4, 0, 0, r * 1.9); g.addColorStop(0, 'rgba(255,170,60,.55)'); g.addColorStop(1, 'rgba(255,110,20,0)'); X.fillStyle = g; X.fillRect(-r * 2, -r * 2, r * 4, r * 4); X.fillStyle = 'rgba(255,214,140,.85)'; for (const [q, l, w] of [[0, 2.1, .07], [Math.PI / 2, 2.1, .07], [Math.PI / 4, 1.35, .05], [-Math.PI / 4, 1.35, .05]]) { X.save(); X.rotate(q); X.beginPath(); X.moveTo(-r * l * k, 0); X.lineTo(0, -r * w); X.lineTo(r * l * k, 0); X.lineTo(0, r * w); X.fill(); X.restore(); } X.restore();
      dia(0, 0, r, 'rgba(12,10,20,.92)', '#e9c37a', 4); dia(0, 0, r * .84, null, 'rgba(233,195,122,.55)', 2); for (const [i, j] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) dia(i * r, j * r, r * .12, '#ffe3a6', '#2a1a0a', 2); if (p.n > 1) txt(p.n, 0, r * .3, r * .92, gold(r), 'center', 700, SERIF); else spark(0, 0, r * .62, gold(r)); }
    else if (p.k === 1) { spark(0, 0, 46 * (1.4 - .4 * k), '#c9dcf5'); dia(0, 0, 30, null, 'rgba(201,220,245,.6)', 2); } else for (let i = 0; i < 6; i++) { const r = 24 * (1 + u), cx = Math.cos(i * 1.05) * 46 * k, cy = 40 + Math.sin(i * 1.05) * 22 * k - 20 * u, g = X.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, 'rgba(60,62,76,.8)'); g.addColorStop(1, 'rgba(60,62,76,0)'); X.fillStyle = g; X.fillRect(cx - r, cy - r, r * 2, r * 2); } X.restore(); }
}
// ---------- 印とボタン ----------
function txt(s, x, y, size, c, al = 'left', wt = 500, f = SERIF, ol = 0) { X.font = `${wt} ${size}px ${f}`; X.textAlign = al; if (ol) { X.lineJoin = 'round'; X.strokeStyle = 'rgba(20,8,4,.9)'; X.lineWidth = ol; X.strokeText(s, x, y); } X.fillStyle = c; X.fillText(s, x, y); X.textAlign = 'left'; }
function dia(x, y, r, f, o, w = 2) { X.beginPath(); X.moveTo(x, y - r); X.lineTo(x + r, y); X.lineTo(x, y + r); X.lineTo(x - r, y); X.closePath(); if (f) { X.fillStyle = f; X.fill(); } if (o) { X.strokeStyle = o; X.lineWidth = w; X.stroke(); } }
function spark(x, y, r, f) { X.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 - Math.PI / 2, q = i % 2 ? r * .2 : r; X.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } X.closePath(); X.fillStyle = f; X.fill(); }
const gold = r => { const g = X.createLinearGradient(0, -r * .5, 0, r * .5); g.addColorStop(0, '#fff3cf'); g.addColorStop(.5, '#f0c775'); g.addColorStop(1, '#a8702a'); return g; };
const metal = (s, on) => { const g = X.createLinearGradient(0, -s / 2, 0, s / 2); if (on) { g.addColorStop(0, '#fff0c8'); g.addColorStop(.55, '#f0b45a'); g.addColorStop(1, '#b8571e'); } else { g.addColorStop(0, '#eef3fb'); g.addColorStop(.5, '#aab6ca'); g.addColorStop(1, '#5f6c84'); } return g; };
/** 金属に彫ったような印 */
function etch(k, x, y, s, on, dim) { X.save(); X.translate(x, y); if (dim) X.globalAlpha *= .38; if (on) { X.shadowColor = '#ff8a2a'; X.shadowBlur = 18; } const g = metal(100, on); icon(k, 0, 0, s, g); X.restore(); }
/** 絵の印。s = 大きさ。c を渡すと1色で描く（まだの工程） */
function icon(k, x, y, s, c) {
  X.save(); X.translate(x, y); X.scale(s / 100, s / 100); X.lineJoin = X.lineCap = 'round'; const F = (f, o, w) => { if (o) { X.save(); if (c) X.shadowBlur = 0; X.strokeStyle = c ? '#080b15' : o; X.lineWidth = c ? 9 : w || 8; X.stroke(); X.restore(); } X.fillStyle = c || f; X.fill(); };
  const fl = (r) => { X.beginPath(); X.moveTo(0, -50 * r); X.bezierCurveTo(8 * r, -22 * r, 38 * r, -10 * r, 36 * r, 18 * r); X.bezierCurveTo(34 * r, 42 * r, 14 * r, 50 * r, 0, 50 * r); X.bezierCurveTo(-20 * r, 50 * r, -38 * r, 36 * r, -36 * r, 12 * r); X.bezierCurveTo(-35 * r, -2 * r, -24 * r, -8 * r, -20 * r, -22 * r); X.bezierCurveTo(-8 * r, -14 * r, 2 * r, -30 * r, 0, -50 * r); X.closePath(); };
  const ham = (d) => { X.save(); X.rotate(d); X.beginPath(); X.roundRect(-7, -22, 14, 76, 6); F('#b57a45', '#2b1a12'); X.beginPath(); X.roundRect(-36, -48, 72, 34, 6); F('#aeb6c4', '#1b1f2a'); if (!c) { X.fillStyle = '#e4e9f2'; X.fillRect(-31, -45, 62, 8); } X.restore(); };
  if (k === 'fire') { fl(1); F('#ff7a26', '#5a1d0c'); { X.shadowBlur = 0; X.translate(3, 17); fl(.5); X.fillStyle = c ? '#10131f' : '#ffd35c'; X.fill(); } }
  else if (k === 'hammer') ham(.7); else if (k === 'both') { ham(.72); ham(-.72); }
  else if (k === 'drop') { X.beginPath(); X.moveTo(0, -50); X.bezierCurveTo(12, -22, 36, -4, 36, 18); X.arc(0, 18, 36, 0, Math.PI); X.bezierCurveTo(-36, -4, -12, -22, 0, -50); X.closePath(); F('#5cc3f2', '#123a58'); if (!c) { X.strokeStyle = 'rgba(255,255,255,.85)'; X.lineWidth = 7; X.beginPath(); X.arc(0, 18, 22, 1.9, 2.8); X.stroke(); } }
  else if (k === 'wind') { X.strokeStyle = c || '#1d3552'; X.lineWidth = 11; for (const [yy, w, r] of [[-20, 30, 15], [4, 40, 17], [27, 14, 12]]) { X.beginPath(); X.moveTo(-46, yy); X.lineTo(w - r, yy); X.arc(w - r, yy + (yy > 0 ? r : -r), r, yy > 0 ? -Math.PI / 2 : Math.PI / 2, yy > 0 ? Math.PI * .8 : -Math.PI * .8, yy <= 0); X.stroke(); } }
  else if (k === 'snow') { X.strokeStyle = c || '#9fdcff'; X.lineWidth = 9; for (let i = 0; i < 6; i++) { X.rotate(TAU / 6); X.beginPath(); X.moveTo(0, 0); X.lineTo(0, -46); X.moveTo(-14, -40); X.lineTo(0, -26); X.lineTo(14, -40); X.stroke(); } }
  else if (k === 'note') { X.beginPath(); X.ellipse(-20, 30, 18, 13, -.3, 0, 7); F('#e8842a'); X.beginPath(); X.ellipse(26, 20, 18, 13, -.3, 0, 7); F('#e8842a'); X.strokeStyle = '#e8842a'; X.lineWidth = 9; X.beginPath(); X.moveTo(-5, 28); X.lineTo(-5, -34); X.lineTo(41, -44); X.lineTo(41, 18); X.stroke(); }
  else if (k === 'bang') { X.beginPath(); X.moveTo(-11, -46); X.lineTo(11, -46); X.lineTo(6, 14); X.lineTo(-6, 14); X.closePath(); F('#e0482a'); X.beginPath(); X.arc(0, 36, 10, 0, 7); F('#e0482a'); }
  else if (k === 'sweat') { for (const [a, b, r] of [[-14, 6, 1], [22, -14, .65]]) { X.save(); X.translate(a, b); X.scale(r, r); X.beginPath(); X.moveTo(0, -38); X.bezierCurveTo(8, -14, 24, 0, 24, 16); X.arc(0, 16, 24, 0, Math.PI); X.bezierCurveTo(-24, 0, -8, -14, 0, -38); F('#4db4ee', '#1b5b86', 6); X.restore(); } }
  else if (k === 'ladle') { X.beginPath(); X.moveTo(-44, -10); X.lineTo(20, -10); X.quadraticCurveTo(18, 30, -12, 30); X.quadraticCurveTo(-42, 30, -44, -10); X.closePath(); F('#aeb6c4', '#1b1f2a'); X.strokeStyle = c || '#b57a45'; X.lineWidth = 11; X.beginPath(); X.moveTo(18, -8); X.lineTo(46, -42); X.stroke(); X.beginPath(); X.moveTo(-34, 38); X.quadraticCurveTo(-24, 52, -34, 54); X.quadraticCurveTo(-44, 52, -34, 38); X.closePath(); X.fillStyle = c || '#ff9a3a'; X.fill(); }
  else if (k === 'fold') { X.strokeStyle = c || '#e8842a'; X.lineWidth = 13; X.beginPath(); X.moveTo(-42, 26); X.lineTo(30, 26); X.arc(30, 8, 18, Math.PI / 2, -Math.PI / 2, true); X.lineTo(-20, -10); X.stroke(); X.beginPath(); X.moveTo(-16, -34); X.lineTo(-44, -10); X.lineTo(-16, 12); X.closePath(); X.fillStyle = c || '#e8842a'; X.fill(); }
  else if (k === 'stone') { X.save(); X.rotate(-.5); X.beginPath(); X.roundRect(-46, -2, 92, 28, 6); F('#8f98a8', '#1b1f2a'); X.restore(); X.strokeStyle = c || '#e4e9f2'; X.lineWidth = 8; X.beginPath(); X.moveTo(-38, -22); X.lineTo(6, -46); X.moveTo(-20, -2); X.lineTo(-44, 10); X.stroke(); }
  else if (k === 'chisel') { X.save(); X.rotate(.6); X.beginPath(); X.roundRect(-9, -50, 18, 44, 5); F('#b57a45', '#2b1a12'); X.beginPath(); X.moveTo(-8, -4); X.lineTo(8, -4); X.lineTo(6, 34); X.lineTo(0, 50); X.lineTo(-6, 34); X.closePath(); F('#aeb6c4', '#1b1f2a'); X.restore(); }
  else if (k === 'rune') { X.strokeStyle = c || '#b9a2ff'; X.lineWidth = 7; X.beginPath(); X.arc(0, 0, 42, 0, TAU); X.stroke(); X.beginPath(); for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + i * TAU * 2 / 6; if (i === 3) { X.closePath(); X.moveTo(Math.cos(a + Math.PI / 3) * 38, Math.sin(a + Math.PI / 3) * 38); } else { const b = i > 3 ? a + Math.PI / 3 : a; X.lineTo(Math.cos(b) * 38, Math.sin(b) * 38); } } X.closePath(); X.lineWidth = 6; X.stroke(); }
  else if (k === 'shine') { spark(-6, 4, 44, c || '#ffe3a6'); spark(32, -32, 20, c || '#ffe3a6'); }
  else if (k === 'ok') { X.strokeStyle = c || '#8dffc0'; X.lineWidth = 16; X.beginPath(); X.moveTo(-34, 2); X.lineTo(-8, 28); X.lineTo(36, -26); X.stroke(); }
  X.restore();
}
/** 押す指（その工程が一度うまくいくまで出す） */
function finger(x, y, dn) { X.save(); X.translate(x, y + (dn ? 0 : 20)); if (dn) for (let i = 0; i < 2; i++) { const u = (st.t * 1.6 + i / 2) % 1; X.strokeStyle = `rgba(220,232,255,${.8 * (1 - u)})`; X.lineWidth = 2.5; X.beginPath(); X.arc(0, 0, 10 + 44 * u, 0, 7); X.stroke(); } X.rotate(-.35); X.globalAlpha = dn ? .95 : .7; X.beginPath(); X.moveTo(-11, 48); X.lineTo(-11, 2); X.arc(0, 2, 11, Math.PI, 0); X.lineTo(11, 40); X.quadraticCurveTo(24, 36, 27, 46); X.quadraticCurveTo(40, 42, 42, 53); X.quadraticCurveTo(55, 50, 56, 62); X.lineTo(54, 84); X.quadraticCurveTo(50, 104, 38, 112); X.lineTo(4, 112); X.quadraticCurveTo(-14, 96, -32, 72); X.quadraticCurveTo(-38, 58, -24, 56); X.quadraticCurveTo(-16, 58, -11, 66); X.closePath(); X.fillStyle = 'rgba(12,16,30,.88)'; X.fill(); X.strokeStyle = '#dbe5f6'; X.lineWidth = 3; X.lineJoin = 'round'; X.shadowColor = '#9fc0f0'; X.shadowBlur = 10; X.stroke(); X.restore(); }
/** 黒鉄の丸いボタン。lit = 0〜1 で、ふちの内側が火の色に光る */
function medal(x, y, r, dn, lit, col) { const yy = y + (dn ? 4 : 0); X.save(); if (lit > .01) { X.shadowColor = col || '#ff8a2a'; X.shadowBlur = 46 * lit; } X.beginPath(); X.arc(x, yy, r, 0, 7); X.fillStyle = '#05070e'; X.fill(); X.restore(); let g = X.createLinearGradient(0, yy - r, 0, yy + r); g.addColorStop(0, '#8d99b0'); g.addColorStop(.5, '#3a4359'); g.addColorStop(1, '#1b2132'); X.beginPath(); X.arc(x, yy, r - 1, 0, 7); X.fillStyle = g; X.fill(); X.beginPath(); X.arc(x, yy, r * .93, 0, 7); X.fillStyle = '#070a14'; X.fill();
  g = X.createRadialGradient(x, yy - r * .35, r * .1, x, yy, r * .9); g.addColorStop(0, dn ? '#161b2b' : '#2a3247'); g.addColorStop(1, '#0c101c'); X.beginPath(); X.arc(x, yy, r * .87, 0, 7); X.fillStyle = g; X.fill(); if (lit > .01) { g = X.createRadialGradient(x, yy, r * .3, x, yy, r * .87); g.addColorStop(0, 'rgba(255,120,30,0)'); g.addColorStop(1, `rgba(255,130,40,${.6 * lit})`); X.fillStyle = g; X.fill(); }
  X.strokeStyle = lit > .3 ? 'rgba(255,205,130,.9)' : 'rgba(160,178,208,.45)'; X.lineWidth = 1.6; X.beginPath(); X.arc(x, yy, r * .78, 0, 7); X.stroke(); if (r > 80) for (let i = 0; i < 48; i++) { const a = i * TAU / 48, l = i % 12 ? .82 : .80; X.beginPath(); X.moveTo(x + Math.cos(a) * r * l, yy + Math.sin(a) * r * l); X.lineTo(x + Math.cos(a) * r * .85, yy + Math.sin(a) * r * .85); X.stroke(); }
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; dia(x + Math.cos(a) * r * .97, yy + Math.sin(a) * r * .97, r * .085, lit > .3 ? '#ffe3a6' : '#cdd8ea', '#080b15', 2); } return yy; }
/** 銀の細い枠（四すみを切り、上下の中央にひし形） */
function hud() {
  let g = X.createLinearGradient(0, 0, 0, 170); g.addColorStop(0, 'rgba(4,6,14,.95)'); g.addColorStop(1, 'rgba(4,6,14,0)'); X.fillStyle = g; X.fillRect(0, 0, W, 170);
  // 工程: 火 → 槌 → 水（ひし形の印を細い線でつなぐ）
  const N = st.keys.length, gap = Math.min(120, 612 / Math.max(1, N - 1)), rs = Math.min(1, gap / 92), X0 = 360 - gap * (N - 1) / 2; X.lineWidth = 2;
  for (let i = 0; i < N - 1; i++) { const a = X0 + i * gap, dn = i < st.i; X.strokeStyle = dn ? '#e0a552' : '#46536c'; X.beginPath(); X.moveTo(a + 40 * rs, 66); X.lineTo(a + gap - 40 * rs, 66); X.stroke(); if (gap > 90) dia(a + gap / 2, 66, 4, dn ? '#ffd998' : '#46536c'); }
  st.keys.forEach((k, i) => { const x = X0 + i * gap, on = i === st.i, dn = i < st.i; X.save(); if (on) { X.shadowColor = '#ff8a2a'; X.shadowBlur = 22 + 6 * Math.sin(st.t * 4); } dia(x, 66, (on ? 46 : 36) * rs, 'rgba(10,13,25,.95)', on ? '#f0c98a' : dn ? '#a88045' : '#55627b', on ? 2.5 : 1.8); X.restore(); if (on) dia(x, 66, 38 * rs, null, 'rgba(240,201,138,.45)', 1.2); etch(k === 'heat' ? 'fire' : ICON[k], x, 66, (on ? 40 : 28) * rs, on || dn, !on); });
  X.save(); X.translate(0, E);
  g = X.createLinearGradient(0, 800, 0, 900); g.addColorStop(0, 'rgba(5,7,14,0)'); g.addColorStop(1, 'rgba(5,7,14,.97)'); X.fillStyle = g; X.fillRect(0, 800, W, 100); X.fillStyle = 'rgba(5,7,14,.97)'; X.fillRect(0, 900, W, 380);
  g = X.createRadialGradient(360, 1280, 20, 360, 1280, 420); g.addColorStop(0, `rgba(150,60,20,${.10 + .22 * st.temp})`); g.addColorStop(1, 'rgba(150,60,20,0)'); X.fillStyle = g; X.fillRect(0, 860, W, 420);
  // 温度: 黒鉄のみぞに、溶けた鉄が満ちる
  const bx = 100, bw = 520, y0 = 902, bh = 22, V = st.pour ? cl(st.pour.v) : cl(st.temp), lo = st.temp < .45 && st.btn2, hi = V > .8, bar = !st.key || !BENCH[st.key] || st.key === 'pour';
  if (bar) { X.save(); if (lo) X.translate(R(-2, 2), 0); if (lo) { X.shadowColor = '#7fc4ff'; X.shadowBlur = 20; } icon('snow', 58, y0 + 11, lo ? 46 + 5 * Math.sin(st.t * 9) : 34, lo ? '#bfe2ff' : '#4a5a74'); X.restore(); etch('fire', 662, y0 + 9, hi ? 50 + 3 * Math.sin(st.t * 8) : 38, hi, !hi);
  g = X.createLinearGradient(0, y0 - 5, 0, y0 + bh + 5); g.addColorStop(0, '#76829a'); g.addColorStop(1, '#232a3c'); X.beginPath(); X.moveTo(bx - 16, y0 + bh / 2); X.lineTo(bx - 2, y0 - 4); X.lineTo(bx + bw + 2, y0 - 4); X.lineTo(bx + bw + 16, y0 + bh / 2); X.lineTo(bx + bw + 2, y0 + bh + 4); X.lineTo(bx - 2, y0 + bh + 4); X.closePath(); X.fillStyle = g; X.fill(); X.fillStyle = '#05070e'; X.fillRect(bx, y0, bw, bh);
  g = X.createLinearGradient(bx, 0, bx + bw, 0); for (const [t, c] of STOPS) g.addColorStop(t, rgba(c.map(v => v * (.55 + .45 * t)))); const fw = Math.max(8, bw * V), hc = heat(st.pour ? .85 : st.temp); X.save(); X.shadowColor = rgba(hc, .9); X.shadowBlur = 22 * st.temp; X.fillStyle = g; X.fillRect(bx, y0 + 2, fw, bh - 4); X.restore(); X.fillStyle = 'rgba(255,255,255,.18)'; X.fillRect(bx, y0 + 3, fw, 4); X.fillStyle = rgba(heat((st.pour ? .85 : st.temp) + .25)); X.fillRect(bx + fw - 3, y0, 4, bh); X.fillStyle = 'rgba(5,7,14,.55)'; for (let i = 1; i < 10; i++) X.fillRect(bx + bw * i / 10, y0 + bh - 6, 2, 6);
  if (st.zone) { const a = .5 + .5 * Math.sin(st.t * 7), x0 = bx + bw * st.zone[0], x1 = bx + bw * st.zone[1], m = (x0 + x1) / 2; X.save(); X.fillStyle = `rgba(255,220,150,${.14 + .2 * a})`; X.fillRect(x0, y0, x1 - x0, bh); X.shadowColor = '#ffb84a'; X.shadowBlur = 10 + 14 * a; X.strokeStyle = '#ffe0a0'; X.lineWidth = 2.5; for (const [q, d] of [[x0, 1], [x1, -1]]) { X.beginPath(); X.moveTo(q + 8 * d, y0 - 11); X.lineTo(q, y0 - 11); X.lineTo(q, y0 + bh + 11); X.lineTo(q + 8 * d, y0 + bh + 11); X.stroke(); } spark(m, y0 - 36, 22 + 4 * a, '#ffe3a6'); X.restore(); }
  } else { const u = st.g ? st.g.u : st.e ? 1 - st.e.left : st.m ? st.m.u || 0 : 0; if (st.g || st.e || st.m) { X.fillStyle = '#05070e'; X.fillRect(bx, y0 + 8, bw, 6); X.fillStyle = '#c79a55'; X.fillRect(bx, y0 + 8, bw * cl(u), 6); dia(bx + bw * cl(u), y0 + 11, 11, '#0a0e1a', '#ffe0a0', 2); } }
  // 合わせ打ち: 顔のまわりの紋がたまる
  const fx = 122, fy = 1098, full = st.gauge > .99, pr = st.t - st.press < .14 && st.t >= st.press || st.press > 1e8; X.save(); if (full) { X.shadowColor = '#ff9a2a'; X.shadowBlur = 34 + 14 * Math.sin(st.t * 8); } X.beginPath(); X.arc(fx, fy, 56, 0, 7); X.fillStyle = '#0a0e1a'; X.fill(); X.restore(); g = X.createRadialGradient(fx, fy - 20, 6, fx, fy, 56); g.addColorStop(0, full ? '#6a4320' : '#2b3450'); g.addColorStop(1, '#0a0e1a'); X.beginPath(); X.arc(fx, fy, 52, 0, 7); X.fillStyle = g; X.fill(); X.save(); X.clip(); const po = IMG.poster && IMG.poster.ok, fo = hero === "karina" ? [672, 828] : FOCUS[hero]; if (po || FACE) { if (po) { const k = IMG.poster.naturalWidth / 1200, q = (hero === "karina" ? 190 : 235) * k; X.drawImage(IMG.poster, fo[0] * k - q, fo[1] * k - q, q * 2, q * 2, fx - 54, fy - 54, 108, 108); } else { X.imageSmoothingEnabled = false; X.drawImage(FACE, fx - 46, fy - 44, 96, 96); X.imageSmoothingEnabled = true; } X.fillStyle = full ? 'rgba(255,150,50,.10)' : 'rgba(8,10,26,.30)'; X.fillRect(fx - 60, fy - 60, 120, 120); } X.restore(); X.strokeStyle = full ? '#ffe0a0' : '#8593ad'; X.lineWidth = 2; X.beginPath(); X.arc(fx, fy, 53, 0, 7); X.stroke();
  X.strokeStyle = 'rgba(133,147,173,.4)'; X.lineWidth = 1.3; X.beginPath(); X.arc(fx, fy, 72, 0, 7); X.stroke(); for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + i * TAU / 6, f = cl(st.gauge * 6 - i), x = fx + Math.cos(a) * 72, y = fy + Math.sin(a) * 72; dia(x, y, 13, '#0a0e1a', f > .98 ? '#f0c98a' : '#5b6881', 1.8); if (f > .02) { X.save(); X.shadowColor = '#ff9a2a'; X.shadowBlur = 14; dia(x, y, 9 * Math.sqrt(f), full ? (Math.sin(st.t * 9 - i) > 0 ? '#fff0c4' : '#ffc062') : '#f2a040'); X.restore(); } }
  // 主のボタン
  if (st.btn === 'stone') track(pr); else if (st.btn && st.btn !== 'chisel') { const hot = st.ready || (st.phase === 'ready'), x = 360, y = 1098, r = 108; if (hot) { for (let i = 0; i < 2; i++) { const u = (st.t * .9 + i / 2) % 1; X.strokeStyle = `rgba(255,190,100,${.7 * (1 - u)})`; X.lineWidth = 2.5; X.beginPath(); X.arc(x, y, r + 50 * u, 0, 7); X.stroke(); } }
    const held = inp.down && (st.btn === 'wind' || st.btn === 'ladle' || st.btn === 'rune'), dn = pr || held, lit = hot ? .8 + .2 * Math.sin(st.t * 8) : st.lit ? 1 : dn ? .75 : 0, yy = medal(x, y, r, dn, lit, st.btn === 'rune' ? '#9a7bff' : null); etch(st.btn, x, yy, st.btn === 'both' ? 112 : 100, hot || dn || !!st.lit);
    const near = st.ring && st.ring.r < 54, hold = st.btn === 'wind' ? st.temp < (st.zone ? (st.zone[0] + st.zone[1]) / 2 : .9) : st.btn === 'ladle' ? st.pour && st.pour.v < st.pour.c : st.btn === 'rune' ? st.m && st.m.v < st.m.zc : false; if (!st.cut && (hot || (st.guide && !(st.touched && st.phT > 3 && st.btn !== 'wind' && st.btn !== 'ladle' && st.btn !== 'rune')))) finger(x + 60, y + 44, hot ? Math.sin(st.t * 5) > 0 : st.btn === 'drop' ? st.zone && st.temp < st.zone[1] : st.btn === 'shine' ? !!st.lit : near || hold); }
  // 炉に戻す（残りは、下のひし形の数）
  if (st.btn2 || st.btn === 'both' || st.t - st.press2 < .3) { const on = st.btn2 && lo, a = on ? .5 + .5 * Math.sin(st.t * 8) : 0, d2 = st.t - st.press2 < .25, x = 598; X.globalAlpha = st.btn2 || d2 ? 1 : .35; const yy = medal(x, fy, 62, d2, d2 ? 1 : on ? .45 + .5 * a : 0); etch('fire', x, yy, 62, on || d2, !on && !d2); for (let i = 0; i < 2; i++) dia(x - 14 + i * 28, fy + 88, 8, i < st.reheat ? '#f2a040' : '#0a0e1a', i < st.reheat ? '#ffdf9f' : '#4a566e', 1.5); X.globalAlpha = 1; if (on || d2) finger(x + 34, fy + 24, d2); }
  X.restore();
}
const FOCUS = { shiel: [640, 640, 1.45], iris: [600, 640, 1.45], valen: [640, 570, 1.45], karina: [560, 850, 1.3] };
let FACE = null;
function cutin() {
  const t = st.cut.t, a = ease(t / .18) * (1 - ease((t - 1.5) / .22)); X.fillStyle = `rgba(4,4,14,${.72 * a})`; X.fillRect(0, 0, W, H);
  X.save(); X.beginPath(); const h = 210 * a, y = SY - 10; X.save(); X.moveTo(0, y - h + 50); X.lineTo(W, y - h - 50); X.lineTo(W, y + h - 50); X.lineTo(0, y + h + 50); X.closePath(); X.save(); X.clip(); X.fillStyle = '#26123c'; X.fillRect(0, 0, W, H);
  const im = IMG.poster, F = FOCUS[hero] || [600, 640, 1.45], w = 1000 * F[2] / 1.45 + 60 * t, hh = w * im.naturalHeight / im.naturalWidth; X.drawImage(im, W / 2 - w * F[0] / 1200 - 30 * t + 20, y - w * F[1] / 1200, w, hh); X.globalCompositeOperation = 'multiply'; { const q = X.createLinearGradient(0, y - 210, 0, y + 220); q.addColorStop(0, '#4a4568'); q.addColorStop(.5, '#a59ab8'); q.addColorStop(1, '#7a4030'); X.fillStyle = q; X.fillRect(0, 0, W, H); } X.globalCompositeOperation = 'source-over'; for (let i = 0; i < 16; i++) { const yy = y - 220 + (i * 83) % 440, xx = ((i * 211 - st.t * 2600) % 1100 + 1100) % 1100 - 200; X.fillStyle = 'rgba(255,240,200,.35)'; X.fillRect(xx, yy, 190, 3); } X.restore(); X.strokeStyle = '#0a0c16'; X.lineWidth = 12; X.stroke(); X.strokeStyle = '#e9c37a'; X.lineWidth = 2.5; X.stroke(); X.restore(); X.restore();
}
// 評価: 出来の点で4段。色も変える
// ---------- 完成の画面 ----------
// 評価ごとの色: 明・中・暗・光・光の強さ
const EVAL = { Excellent: ['#fff3cf', '#f0c775', '#a8702a', '255,170,70', 1], Great: ['#f4f8ff', '#b9cdec', '#5f7aa8', '120,170,240', .7], Good: ['#f3e6da', '#c79a78', '#7a4e36', '210,140,90', .4], Poor: ['#c9ccd6', '#8a8f9e', '#4c505e', '120,124,140', .12] };
/** 研ぎのみぞ。親指でなぞれるよう、下にも同じ動きの取っ手を置く */
function track(pr) {
  const g = st.g; if (!g) return; const y = 1098, k = 196 / g.A; X.fillStyle = '#05070e'; X.strokeStyle = '#76829a'; X.lineWidth = 2; X.beginPath(); X.roundRect(212, y - 16, 456, 32, 16); X.fill(); X.stroke(); const gx = 440 + g.gx * k, x = 440 + cl(g.x, -g.A * 1.1, g.A * 1.1) * k;
  X.save(); X.shadowColor = '#ffb84a'; X.shadowBlur = 24; X.strokeStyle = g.near ? '#fff0c4' : '#ffc062'; X.lineWidth = 4; X.beginPath(); X.arc(gx, y, 48, 0, 7); X.stroke(); X.restore(); const yy = medal(x, y, 38, g.on, g.near ? .9 : 0); etch('stone', x, yy, 38, g.near); if (st.guide && !(st.touched && g.u > .34)) finger(gx + 14, y + 20, true);
}
// ---------- 作業台 ----------
let TABLE = null;
function table() {
  const h = 900 + E; if (TABLE && TABLE.height === h) return TABLE; const c = TABLE = document.createElement('canvas'); c.width = W; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#141014'; g.fillRect(0, 0, W, h); let s = 11; const q = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let y = 0, i = 0; y < h; y += 118, i++) { const v = q() * 9; g.fillStyle = `rgb(${33 + v},${25 + v * .8},${24 + v * .7})`; g.fillRect(0, y + 2, W, 115); for (let j = 0; j < 26; j++) { g.fillStyle = `rgba(${j % 2 ? '8,5,6' : '92,66,50'},${.10 + q() * .10})`; g.fillRect(q() * W - 80, y + 6 + q() * 106, 120 + q() * 360, 1 + q() * 2); } g.fillStyle = '#070507'; g.fillRect(0, y, W, 3); g.fillStyle = 'rgba(120,90,66,.22)'; g.fillRect(0, y + 3, W, 1.5); for (const x of [34, W - 34]) { g.fillStyle = '#08070a'; g.beginPath(); g.arc(x, y + 60, 8, 0, 7); g.fill(); g.fillStyle = '#5d6474'; g.beginPath(); g.arc(x - 1, y + 58, 5, 0, 7); g.fill(); } }
  let r = g.createRadialGradient(60, 60, 10, 60, 60, 760); r.addColorStop(0, 'rgba(255,130,40,.30)'); r.addColorStop(1, 'rgba(255,120,30,0)'); g.fillStyle = r; g.fillRect(0, 0, W, h); r = g.createRadialGradient(360, SY, 200, 360, SY, 640 + E * .3); r.addColorStop(0, 'rgba(3,4,10,0)'); r.addColorStop(1, 'rgba(3,4,10,.86)'); g.fillStyle = r; g.fillRect(0, 0, W, h); return c;
}
const BIG = 540;
function piece(alpha, k, t, polish) {
  const x = 360 - BIG / 2, y = CY() - BIG / 2, s = shapeCanvas(k, t); if (!s) return; X.save(); X.imageSmoothingEnabled = true; X.globalAlpha = alpha * .6; X.drawImage(shadowOf(s), x + 8, y + 20, BIG, BIG); X.globalAlpha = alpha; X.drawImage(s, x, y, BIG, BIG); if (polish > 0 && T.art) { X.globalAlpha = alpha * polish; X.imageSmoothingEnabled = false; X.drawImage(T.art, x, y, BIG, BIG); } X.restore();
}
function drawBench() {
  X.drawImage(table(), 0, 0); const cy = CY(), cold = st.key === 'pour' ? .9 : Math.min(st.temp, .1);
  if (st.pour) { const p = st.pour, s = shapeCanvas(1, .9); X.save(); X.fillStyle = '#0b0a0e'; X.strokeStyle = '#4a4148'; X.lineWidth = 3; X.beginPath(); X.roundRect(56, cy - (T.long ? 150 : 270), 608, T.long ? 300 : 540, 18); X.fillStyle = '#2b2528'; X.fill(); X.stroke(); X.restore(); if (s) { const x = 360 - BIG / 2, y = cy - BIG / 2; X.drawImage(shadowOf(s), x - 4, y - 5, BIG + 8, BIG + 8); X.save(); X.globalAlpha = .5; X.drawImage(shadowOf(s), x, y, BIG, BIG); X.restore(); X.save(); X.beginPath(); const ed = x + 34 + (BIG - 68) * Math.min(1, p.v); X.moveTo(0, 0); for (let i = 0; i <= 12; i++) X.lineTo(ed + 7 * Math.sin(st.t * 6 + i * 1.3), cy - BIG / 2 + BIG * i / 12); X.lineTo(0, cy + BIG / 2); X.lineTo(0, 0); X.clip(); X.drawImage(s, x, y, BIG, BIG); X.restore(); glow(x + 34 + (BIG - 68) * p.v / 2, cy, 260, '255,150,50', .5 * Math.min(1, p.v * 2)); 
      if (p.a) { const lx = 110, ly = cy - (T.long ? 214 : 300); X.save(); X.translate(lx, ly); X.rotate(p.on ? .5 : 0); X.fillStyle = '#15161c'; X.beginPath(); X.moveTo(-58, -46); X.lineTo(58, -46); X.lineTo(42, 42); X.lineTo(-42, 42); X.closePath(); X.fill(); X.strokeStyle = '#6a7388'; X.lineWidth = 4; X.stroke(); X.fillStyle = rgba(heat(.9)); X.fillRect(-52, -46, 104, 12); X.restore(); if (p.on) { X.strokeStyle = rgba(heat(.92)); X.lineWidth = 13 + 2 * Math.sin(st.t * 20); X.lineCap = 'round'; X.beginPath(); X.moveTo(lx + 60, ly + 4); X.quadraticCurveTo(lx + 74, ly + 60, lx + 72, cy); X.stroke(); glow(lx + 72, cy, 90, '255,190,90', .7); } } } }
  else piece(1, st.kv, cold, .22 + .78 * st.shine);
  if (st.glow > .02 || st.m) { const g = Math.max(st.glow, st.m ? .2 : 0); glow(360, cy, 330, '140,110,255', .34 * g); if (T && T.art) { X.save(); X.globalCompositeOperation = 'lighter'; X.globalAlpha = .22 * g * (1 + .3 * Math.sin(st.t * 3)); X.drawImage(T.art, 360 - BIG / 2, cy - BIG / 2, BIG, BIG); X.restore(); } }
  if (st.g) { const g = st.g, gx = 360 + g.gx, x = 360 + g.x; X.save(); X.strokeStyle = 'rgba(240,201,138,.35)'; X.lineWidth = 2; X.beginPath(); X.moveTo(360 - g.A, cy); X.lineTo(360 + g.A, cy); X.stroke(); for (const s of [-1, 1]) dia(360 + s * g.A, cy, 12, '#0a0e1a', '#e0a552', 2); X.shadowColor = '#ffb84a'; X.shadowBlur = 26; X.strokeStyle = g.near ? '#fff0c4' : '#ffc062'; X.lineWidth = 4; X.beginPath(); X.arc(gx, cy, Math.min(74, g.tol + 12), 0, 7); X.stroke(); X.restore(); if (g.near) glow(x, cy, 120, '190,215,255', .35);
    X.save(); X.translate(x, cy + 4); X.rotate(-.22); X.fillStyle = '#0d0f15'; X.fillRect(-62, -25, 124, 50); X.fillStyle = '#5f6878'; X.fillRect(-57, -20, 114, 40); X.fillStyle = '#8f9aae'; X.fillRect(-57, -20, 114, 8); X.fillStyle = '#454d5c'; X.fillRect(-57, 10, 114, 10); X.restore(); }
  if (st.e) { const e = st.e; X.save(); X.fillStyle = 'rgba(6,7,14,.62)'; X.beginPath(); X.arc(360, cy, 226, 0, 7); X.fill(); X.strokeStyle = 'rgba(185,198,219,.6)'; X.lineWidth = 2; X.stroke(); X.strokeStyle = 'rgba(185,198,219,.25)'; X.beginPath(); X.arc(360, cy, 214, 0, 7); X.stroke(); X.translate(360, cy); X.lineJoin = X.lineCap = 'round';
    const line = (p, a, b) => { X.beginPath(); for (let i = a; i <= b; i++) i === a ? X.moveTo(p[i][0], p[i][1]) : X.lineTo(p[i][0], p[i][1]); X.stroke(); }; for (let i = 0; i < e.L.length; i++) { const p = e.L[i].pts, on = i === e.s; X.strokeStyle = on ? `rgba(255,214,140,${.16 + .06 * Math.sin(st.t * 5)})` : 'rgba(150,170,205,.10)'; X.lineWidth = e.tol * 2; line(p, 0, p.length - 1); X.strokeStyle = on ? 'rgba(255,226,170,.85)' : 'rgba(150,170,205,.45)'; X.lineWidth = 3; X.setLineDash([4, 12]); line(p, 0, p.length - 1); X.setLineDash([]); }
    const done = e.done ? out3((st.t - e.done) * 2) : 0; X.shadowColor = '#ff9a2a'; X.shadowBlur = 16 + 26 * done; for (let i = 0; i < e.L.length; i++) { const n = i < e.s ? e.L[i].pts.length - 1 : i === e.s ? e.i : 0; if (n > 0) { X.strokeStyle = '#ffc062'; X.lineWidth = 9; line(e.L[i].pts, 0, n); } } X.shadowBlur = 0; for (let i = 0; i < e.L.length; i++) { const n = i < e.s ? e.L[i].pts.length - 1 : i === e.s ? e.i : 0; if (n > 0) { X.strokeStyle = '#fff0c8'; X.lineWidth = 3.5; line(e.L[i].pts, 0, n); } }
    if (e.s < e.L.length) { const p = e.L[e.s].pts, q = p[e.i], b = .5 + .5 * Math.sin(st.t * 7); X.shadowColor = '#ffb84a'; X.shadowBlur = 24; dia(q[0], q[1], 15 + 5 * b, '#fff0c4', '#0a0e1a', 2); X.shadowBlur = 0; if (e.tip) { X.save(); X.translate(q[0], q[1]); X.rotate(.62); X.fillStyle = '#0d0f15'; X.fillRect(-9, -112, 18, 100); X.fillStyle = '#aeb6c4'; X.fillRect(-6, -60, 12, 46); X.beginPath(); X.moveTo(-6, -14); X.lineTo(6, -14); X.lineTo(0, 0); X.fill(); X.fillStyle = '#7a5434'; X.fillRect(-7, -110, 14, 50); X.restore(); } else if (st.guide) { const j = Math.min(p.length - 1, e.i + Math.floor((st.t * .45 % 1) * (p.length - 1 - e.i))); finger(p[j][0] + 14, p[j][1] + 20, true); } } X.restore(); }
  if (st.m) { const m = st.m, rad = v => 84 + 176 * v, C = (r, w, c, b) => { X.save(); X.shadowColor = c; X.shadowBlur = b; X.strokeStyle = c; X.lineWidth = w; X.beginPath(); X.arc(360, cy, r, 0, 7); X.stroke(); X.restore(); }, hw = Math.min(70, m.half * 176); C(rad(m.zc), hw * 2, m.near ? 'rgba(255,205,120,.34)' : 'rgba(255,205,120,.18)', 0); C(rad(m.zc) - hw, 2, '#ffd998', 8); C(rad(m.zc) + hw, 2, '#ffd998', 8); C(rad(m.v), 9, 'rgba(6,6,16,.85)', 0); C(rad(m.v), 4, m.near ? '#f0e6ff' : '#a98cff', 22); for (let i = 0; i < 8; i++) { const a = i * TAU / 8 + st.t * .8; dia(360 + Math.cos(a) * rad(m.v), cy + Math.sin(a) * rad(m.v), 9, '#e9deff', '#1a1230', 2); } }
  if (st.lit) { const l = st.lit, k = out3(l.t / .12); X.save(); X.globalCompositeOperation = 'lighter'; X.restore(); glow(l.x, l.y, 130 * k, '255,240,200', .8); spark(l.x, l.y, 74 * k, '#fffbe8'); X.save(); X.translate(l.x, l.y); X.rotate(Math.PI / 4); spark(0, 0, 40 * k, '#ffe3a6'); X.restore(); }
  drawFx(); overlayMarks((x, y) => [x, y]);
}
function draw() {
  X.setTransform(1, 0, 0, 1, 0, 0); X.globalAlpha = 1; X.globalCompositeOperation = 'source-over'; X.fillStyle = '#0a0d18'; X.fillRect(0, 0, W, H); const b = ease(st.benchA);
  if (st.view === 'bench') drawBench(); else { scene(); const g = X.createRadialGradient(W / 2, SY - 10, 230, W / 2, SY - 10, 640 + E * .4); g.addColorStop(0, 'rgba(3,4,12,0)'); g.addColorStop(1, 'rgba(3,4,12,.72)'); X.fillStyle = g; X.fillRect(0, 0, W, 900 + E); }
  const fade = st.view === 'bench' ? 1 - ease((st.benchA - .55) / .45) : b; if (st.benchTo && fade > .01) { X.fillStyle = `rgba(5,6,12,${fade})`; X.fillRect(0, 0, W, 900 + E); }
  hud(); if (st.cut) cutin(); if (st.flash > .01 && !calm()) { const q = Math.min(1, st.flash), g = X.createRadialGradient(W / 2, SY + 40, 20, W / 2, SY + 40, 200 + 700 * q); g.addColorStop(0, `rgba(255,232,170,${q * .95})`); g.addColorStop(.4, `rgba(255,170,70,${q * .5})`); g.addColorStop(1, 'rgba(255,120,30,0)'); X.save(); X.globalCompositeOperation = 'lighter'; X.fillStyle = g; X.fillRect(0, 0, W, 900 + E); X.restore(); }
  if (st.gone) { X.fillStyle = 'rgba(3,4,10,.9)'; X.fillRect(0, 0, W, H); }
}
/** 1 行に収まらない文を「、」で折る */
function lines(s, w) { let l = ''; const out = []; for (const p of s.split(/(?<=、)/)) { if (l && X.measureText(l + p).width > w) { out.push(l); l = ''; } l += p; } if (l) out.push(l); return out; }
/** 完成の画面: 絵 → 等級 → 評価 → 名前 → 説明。S級は、特別な名前を1文字ずつ刻む */
function drawResult(I, t) {
  const V = EVAL[I.eval] || EVAL.Good, sc = Math.min(1, (H - 170) / 1190), lift = Math.max(0, (H - 170 - 1190 * sc) / 2), cy = 325, G = (r) => { const g = X.createLinearGradient(0, -r * .5, 0, r * .5); g.addColorStop(0, V[0]); g.addColorStop(.5, V[1]); g.addColorStop(1, V[2]); return g; };
  X.setTransform(1, 0, 0, 1, 0, 0); X.globalAlpha = 1; X.fillStyle = '#03040a'; X.fillRect(0, 0, W, H); X.translate(360 * (1 - sc), lift); X.scale(sc, sc); const a = ease(t / .7);
  X.save(); X.globalCompositeOperation = 'lighter'; { const g = X.createRadialGradient(360, cy, 4, 360, cy, 430); g.addColorStop(0, `rgba(${V[3]},${(.16 + .3 * V[4]) * a})`); g.addColorStop(1, `rgba(${V[3]},0)`); X.fillStyle = g; X.fillRect(-70, cy - 430, 860, 860); } X.translate(360, cy); for (let i = 0; i < 14; i++) { X.save(); X.rotate(i * TAU / 14 + (calm() ? 0 : t * .05) + (i % 2) * .08); const L = (300 + 70 * Math.sin(i * 2.3)) * a, g = X.createLinearGradient(0, 0, 0, -L - .1); g.addColorStop(0, `rgba(${V[3]},${.22 * V[4]})`); g.addColorStop(1, `rgba(${V[3]},0)`); X.fillStyle = g; X.beginPath(); X.moveTo(-5, 0); X.lineTo(-24, -L); X.lineTo(24, -L); X.lineTo(5, 0); X.fill(); X.restore(); } X.restore();
  for (let i = 0; i < 26 * V[4]; i++) { const u = (t * (.13 + .05 * (i % 4)) + i * .137) % 1; X.globalAlpha = a * Math.sin(u * Math.PI) * .8; dia(130 + (i * 197) % 460 + 12 * Math.sin(t + i), cy + 250 - 520 * u, 1.6 + (i % 3), V[0]); } X.globalAlpha = 1;
  const im = T && T.icon; if (im) { const q = 400, y = cy + 46 * (1 - out3(t / .8)) + (calm() ? 0 : 7 * Math.sin(t * 2)); X.imageSmoothingEnabled = false; X.globalAlpha = ease(t / .35); X.drawImage(im, 360 - q / 2, y - q / 2, q, q); const h = 1 - ease((t - .35) / .7); if (h > .01) { if (!T.hot) { const c = T.hot = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext('2d'); x.drawImage(im, 0, 0); x.globalCompositeOperation = 'source-atop'; x.fillStyle = '#ffb347'; x.fillRect(0, 0, c.width, c.height); } X.globalAlpha *= h; X.shadowColor = '#ff8a2a'; X.shadowBlur = 40; X.drawImage(T.hot, 360 - q / 2, y - q / 2, q, q); X.shadowBlur = 0; } X.imageSmoothingEnabled = true; X.globalAlpha = 1; }
  const k = cl((t - .95) / .16); if (k > 0) { X.save(); X.translate(360, 598); const z = mix(2.2, .8, k); X.scale(z, z); X.globalAlpha = k; X.save(); X.shadowColor = `rgb(${V[3]})`; X.shadowBlur = 30 * V[4]; dia(0, 0, 84, 'rgba(8,9,18,.97)', V[1], 3); X.restore(); dia(0, 0, 71, null, `rgba(${V[3]},.5)`, 1.4); for (const [i, j] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) dia(i * 84, j * 84, 8, V[0], '#0a0c16', 2); txt(I.grade, 0, 30, I.grade.length > 1 ? 70 : 86, G(86), 'center', 700); X.restore(); }
  const e = ease((t - 1.35) / .5); if (e > 0) { X.save(); X.globalAlpha = e; X.translate(360, 742); X.font = `600 56px ${SERIF}`; X.textAlign = 'center'; if ('letterSpacing' in X) X.letterSpacing = mix(22, 5, e) + 'px'; X.shadowColor = `rgba(${V[3]},.9)`; X.shadowBlur = 26 * V[4]; X.fillStyle = G(80); X.fillText(I.eval, 3, 0); if ('letterSpacing' in X) X.letterSpacing = '0px'; X.shadowBlur = 0; const w = 270 * e, g = X.createLinearGradient(-w, 0, w, 0); g.addColorStop(0, `rgba(${V[3]},0)`); g.addColorStop(.5, V[1]); g.addColorStop(1, `rgba(${V[3]},0)`); X.fillStyle = g; X.fillRect(-w, 38, w * 2, 2); dia(0, 39, 7, V[0], '#0a0c16', 2); X.restore(); }
  const ep = I.ep, fade = (q, b) => ease((t - q) / b); let y = 892, t1 = 2.5;
  if (ep) {
    const C = [...ep.name], S = Math.min(118, 520 / C.length), GP = S * 1.12; X.save(); X.globalAlpha = fade(1.95, .4); if (ep.title) txt(ep.title, 360, 822, 26, V[1], 'center', 500); txt([...ep.rank].join(' '), 360, ep.title ? 858 : 838, ep.title ? 30 : 34, V[1], 'center', 600); X.restore(); const by = ep.title ? 972 : 958;
    C.forEach((c, i) => { const u = (t - 2.3 - i * I.gap) / .16; if (u <= 0) return; const k2 = cl(u), z = mix(1.9, 1, k2), hot = 1 - ease((u - 1) / 5), x = 360 + (i - (C.length - 1) / 2) * GP; X.save(); X.translate(x, by); X.scale(z, z); X.globalAlpha = k2; X.shadowColor = `rgba(255,${Math.round(mix(180, 90, hot))},40,.95)`; X.shadowBlur = 24 + 50 * hot; txt(c, 0, 0, S, G(S), 'center', 700); if (hot > .01) { X.globalAlpha = hot; txt(c, 0, 0, S, '#ffb045', 'center', 700); } X.restore();
      if (hot > .01) { X.save(); X.globalCompositeOperation = 'lighter'; const g = X.createRadialGradient(x, by - 40, 4, x, by - 40, 190); g.addColorStop(0, `rgba(255,170,70,${.5 * hot})`); g.addColorStop(1, 'rgba(255,120,30,0)'); X.fillStyle = g; X.fillRect(x - 190, by - 230, 380, 380); for (let j = 0; j < 14; j++) { const an = j * 2.4 + i, d = (1 - hot) * (90 + j % 5 * 34); X.globalAlpha = hot; dia(x + Math.cos(an) * d, by - 40 + Math.sin(an) * d * .7 + (1 - hot) * 40, 3.4, '#ffd48a'); } X.restore(); } });
    X.save(); X.globalAlpha = fade(I.t0 - 1, .5); if (ep.read) txt([...ep.read].join(' '), 360, by + 46, 23, '#d9bd86', 'center', 500); txt(I.plain, 360, by + (ep.read ? 88 : 62), 24, '#8e93ab', 'center', 500); X.restore(); y = by + 150; t1 = I.t0 - .5;
  } else { X.save(); X.globalAlpha = fade(1.95, .5); X.shadowColor = `rgba(${V[3]},.6)`; X.shadowBlur = 16; let q = 50; X.font = `600 50px ${SERIF}`; const w = X.measureText(I.name).width; if (w > 640) q = 50 * 640 / w; txt(I.name, 360, y, q, '#f2ead8', 'center', 600); X.restore(); y = 962; }
  I.desc.forEach((s, i) => { X.save(); X.globalAlpha = fade(t1 + i * .45, .6); X.font = `500 25px ${SERIF}`; for (const l of lines(s, 620)) { txt(l, 360, y, 25, i || !ep ? '#c9cbd9' : '#ffe6b4', 'center', 500); y += 42; } X.restore(); });
}
// ---------- 画面いっぱいの枠・入力 ----------
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function overlay(label) {
  const el = document.createElement('div'); el.className = 'fgx'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', label); el.innerHTML = '<canvas aria-hidden="true"></canvas>'; document.body.appendChild(el);
  const cv = el.querySelector('canvas'); const fit = () => { const w = innerWidth, h = innerHeight; H = Math.round(cl(W * h / w, 1280, 1620)); E = H - 1280; SY = 480 + E * .46; if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } const s = Math.min(w / W, h / H); cv.style.width = W * s + 'px'; cv.style.height = H * s + 'px'; el.style.setProperty('--w', W * s + 'px'); el.style.setProperty('--u', s); el.style.setProperty('--top', (h - H * s) / 2 + 'px'); };
  X = cv.getContext('2d'); fit(); root.addEventListener('resize', fit); return { el, cv, off() { root.removeEventListener('resize', fit); el.remove(); } };
}
let ROOM = null;
function assets(id) {
  for (const k of ['day', 'barrel', 'bell0', 'bell1', 'bell2']) load(k, `img/smithy/${k === 'day' ? 'day' : k + '_night'}.webp`); if (ROOM !== id) { delete IMG.poster; ROOM = id; } const d = D.heroById[id]; if (d && FOCUS[d.art || id]) load('poster', `img/poster/${id}.webp`); SP.forgeReady(id);
}
let lastRes = null;      // 続けて出す完成の画面のために、作った物の絵を取っておく
const ForgeHD = {
  ORDER, EMBLEM, prepShape, shapeCanvas,
  /** 始める。P = Game.forgeGameParams の結果 */
  start(P, o) {
    if (root.CraftGame.current) root.CraftGame.current.stop(); if (ForgeHD.closeResult) ForgeHD.closeResult();
    const keys = ORDER.filter(k => P.phases.includes(k)), V = overlay('鍛冶のミニゲーム'), NAME = D.CRAFT_PHASES; hero = o.hero; item = Object.assign({ kind: 'weapon', type: 'sword', tier: 1, mat: null }, o.item); T = null; FRAME = {}; FACE = null; let stopped = false, raf = 0, last = performance.now();
    const shaping = keys.includes('hammer') || keys.includes('pour'), k0 = shaping || keys.includes('fold') ? 0 : 1;
    st = { P, keys, key: null, i: -1, phase: 'load', parts2: [], awase: null, t: 0, real: 0, phT: 0, temp: keys[0] === 'heat' ? .16 : .95, cool: false, fire: .35, hold: false, comboN: 0, gauge: 0, hits: 0, need: 6, k: k0, kv: k0, shaping, shine: 0, glow: 0, reheat: 2, ring: null, hero: { kind: 'hammer', at: 'anvil', strike: -9, hold: true, fade: 1, t0: 0 }, ham: { t: -9, both: false }, hx: 0, cam: { x: 330, y: 895, z: 1.22 }, camT: 1, camD: 1, stars: [], waves: [], parts: [], shake: 0, flash: 0, warm: 0, dark: 0, darkS: 0, say: null, cut: null, press: -9, press2: -9, btn: '', btn2: false, zone: null, iron: null, view: 'room', benchTo: 0, benchA: 0, guide: false, touched: false, after: null, slow: 0, flat: 0 };
    V.el.insertAdjacentHTML('beforeend', `<div class="fg-sr"><span class="fg-steps">${keys.map((k, i) => `<i data-s="${i}">${'①②③④⑤⑥⑦⑧'[i]}${esc(NAME[k].name)}</i>`).join('')}</span><p class="fg-hint" aria-live="polite">${esc(D.heroById[hero] ? D.heroById[hero].name : '')}と一緒に作る。押すと始まる</p></div><button type="button" class="fg-act" aria-label="始める"></button><button type="button" class="fg-fire" aria-label="炉に戻す" tabindex="-1"></button>`);
    const btn = V.el.querySelector('.fg-act'), hint = V.el.querySelector('.fg-hint'), pos = e => { const r = V.cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; };
    let pid = null; const down = e => { if (e.button > 0) return; V.el.classList.remove('kb'); e.preventDefault(); if (pid != null && e.isTrusted) return; pid = e.pointerId; const [x, y] = pos(e); if (st.btn2 && Math.hypot(x - 598, y - HOTBTN()) < 84) { inp.fire = true; return; } Object.assign(inp, { down: true, tap: true, x, y, key: false, trail: [[x, y]] }); try { V.el.setPointerCapture(e.pointerId); } catch (err) { /* 作ったイベント */ } };
    const move = e => { if (e.pointerId !== pid || !inp.down) return; for (const q of (e.getCoalescedEvents && e.getCoalescedEvents().length ? e.getCoalescedEvents() : [e])) { const [x, y] = pos(q); inp.x = x; inp.y = y; if (inp.trail.length < 400) inp.trail.push([x, y]); } };
    const up = e => { if (e.pointerId !== pid) return; pid = null; inp.down = false; };
    V.el.addEventListener('pointerdown', down); V.el.addEventListener('pointermove', move); V.el.addEventListener('pointerup', up); V.el.addEventListener('pointercancel', up); V.el.addEventListener('contextmenu', e => e.preventDefault());
    const kd = e => { V.el.classList.add('kb'); if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) Object.assign(inp, { down: true, tap: true, key: true }); } else if (e.key === 'f' || e.key === 'ArrowUp') { if (st.btn2) inp.fire = true; } else if (e.key === 'Escape') e.stopPropagation(); else if (e.key === 'Tab') e.preventDefault(); }, ku = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); inp.down = false; } }, blur = () => { inp.down = false; pid = null; };
    root.addEventListener('keydown', kd, true); root.addEventListener('keyup', ku, true); root.addEventListener('blur', blur); Object.assign(inp, { down: false }); clearInp(); btn.focus({ preventScroll: true });
    cur = {
      say(key) { hint.textContent = NAME[key].name + '。' + LABEL[key]; btn.setAttribute('aria-label', NAME[key].name); V.el.querySelectorAll('.fg-steps i').forEach((e, i) => e.classList.toggle('now', i === st.i)); },
      done(i, sc) { const e = V.el.querySelector(`.fg-steps i[data-s="${i}"]`); if (e) { e.classList.add('done'); e.dataset.sc = Math.round(sc); } },
      finish() { const parts = st.parts2, res = { score: Math.round(parts.reduce((a, b) => a + b.score, 0) / Math.max(1, parts.length)), parts, awase: st.awase === 1 }; root.CraftGame.last = res; lastRes = { T, item }; ctrl.stop(); if (o.onDone) o.onDone(res); },
    };
    const ctrl = {
      stop() { if (stopped) return; stopped = true; cancelAnimationFrame(raf); root.removeEventListener('keydown', kd, true); root.removeEventListener('keyup', ku, true); root.removeEventListener('blur', blur); V.off(); if (root.CraftGame.current === ctrl) root.CraftGame.current = null; if (playing === ctrl) playing = null; },
      act(f) { if (f == null) inp.tap = true; else if (st.phase === 'play' || st.phase === 'ready') inp.force = f; }, release() { inp.down = false; },
      state: () => ({ phase: st.phase, step: st.i, key: st.key, mech: st.key, parts: st.parts2.slice(), steps: keys.length, v: st.pour ? st.pour.v : st.m ? st.m.v : st.temp, c: st.pour ? st.pour.c : st.zone ? (st.zone[0] + st.zone[1]) / 2 : null, zone: st.zone, ring: st.ring ? st.ring.r : null, band: bandOf(st.temp), hits: st.hits, need: st.need, k: st.k, gauge: st.gauge, ready: !!st.ready, awase: st.awase, reheat: st.reheat, canFire: st.btn2, lit: st.lit ? { x: st.lit.x, y: st.lit.y } : null, g: st.g ? { gx: 360 + st.g.gx, x: 360 + st.g.x } : null, e: st.e ? { s: st.e.s, i: st.e.i, pts: st.e.s < st.e.L.length ? st.e.L[st.e.s].pts.map(p => [p[0] + 360, p[1] + CY()]) : [] } : null, H, cy: CY() }),
    };
    root.CraftGame.current = playing = ctrl; G = play(); wait = 0;
    const loop = now => { if (stopped) return; const dt = Math.min(.05, Math.max(0, now - last) / 1000) * (root.CraftGame.timeScale == null ? 1 : root.CraftGame.timeScale); last = now; const n = Math.max(1, Math.round(dt * 120)); for (let i = 0; i < n && !stopped; i++) if (dt > 0) step(dt / n); if (!stopped) { draw(); raf = requestAnimationFrame(loop); } };
    X.fillStyle = '#0a0d18'; X.fillRect(0, 0, W, H); const d = D.heroById[hero]; assets(hero);
    Promise.all([prepShape(item), IMG.day && IMG.day.p, Promise.race([new Promise(ok => { const c = () => stopped || SP.forgeReady(hero) ? ok() : setTimeout(c, 60); c(); }), new Promise(ok => setTimeout(ok, 4000))])]).then(([s]) => { if (stopped) return; T = s; try { FACE = d ? SP.faceCanvas(hero) : null; } catch (e) { FACE = null; } last = performance.now(); raf = requestAnimationFrame(loop); });
    return ctrl;
  },
  /** 完成の画面。I = { item, grade, eval, name, ep, plain, desc: [文], html: 読み上げ用の中身, buttons: ボタンの HTML } */
  async result(I) {
    if (ForgeHD.closeResult) ForgeHD.closeResult(); const V = overlay('完成'); T = lastRes && lastRes.item.type === I.item.type && lastRes.item.tier === I.item.tier && lastRes.item.mat === (I.item.mat || null) ? lastRes.T : null; lastRes = null; let raf = 0, stopped = false; I.gap = I.ep ? Math.min(.38, 1.5 / [...I.ep.name].length) : 0; I.t0 = 4.1 + (I.ep ? Math.max(0, ([...I.ep.name].length - 1) * I.gap - .38) : 0);      // 長い名前ほど、速く刻む
    V.el.classList.add('done'); V.el.insertAdjacentHTML('beforeend', `<div class="fg-sr">${I.html}</div><div class="fgx-btns">${I.buttons}</div>`); X.fillStyle = '#03040a'; X.fillRect(0, 0, W, H);
    const off = ForgeHD.closeResult = () => { if (stopped) return; stopped = true; cancelAnimationFrame(raf); V.off(); root.removeEventListener('keydown', key, true); ForgeHD.closeResult = null; }, key = e => { if (e.key === 'Escape') { e.stopPropagation(); off(); if (I.onClose) I.onClose(); } else if (e.key === 'Tab') { const b = [...V.el.querySelectorAll('button')], i = b.indexOf(document.activeElement); e.preventDefault(); b[(i + (e.shiftKey ? b.length - 1 : 1)) % b.length].focus(); } }; root.addEventListener('keydown', key, true);
    if (!T || !T.icon) T = await prepShape(I.item); if (stopped) return; const tEnd = I.ep ? I.t0 + .5 : 3.3; let t = 0, last = performance.now(), shown = false; V.el.addEventListener('pointerdown', e => { if (!e.target.closest('button')) t = Math.max(t, tEnd); });
    V.el.addEventListener('click', e => { if (e.target.closest('[data-action]')) setTimeout(off, 0); });
    snd('promote', 1); snd('anvil', .5, .8, .95); snd('reveal', 1, 1, 1.35); if (I.ep) { [...I.ep.name].forEach((c, i) => snd('anvil', .9, Math.max(.55, 1 - i * .09), 2.36 + i * I.gap)); snd('crit', .5, .8, 2.38 + ([...I.ep.name].length - 1) * I.gap); }
    const show = () => { shown = true; V.el.classList.add('on'); const b = V.el.querySelector('.fgx-btns button'); if (b) b.focus({ preventScroll: true }); };
    const loop = now => { if (stopped) return; t += Math.min(.05, (now - last) / 1000) * (root.CraftGame.timeScale == null ? 1 : root.CraftGame.timeScale); last = now; drawResult(I, t); if (!shown && t >= tEnd - .6) show(); raf = requestAnimationFrame(loop); }; raf = requestAnimationFrame(loop);
  },
  closeResult: null,
  /** ミニゲームも完成の画面も、途中でたたむ */
  abort() { if (playing) playing.stop(); if (ForgeHD.closeResult) ForgeHD.closeResult(); },
};
let playing = null;
root.ForgeHD = ForgeHD;
})(window);
