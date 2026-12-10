/* 星喚の塔 — 空に浮かぶ待機所（第19版。第25版で作者が Gemini で作った絵に）。SVG の2Dマップ。
   土台は一枚絵（img/base/island.webp・2752×1536。マップの単位 = 絵の 1 ドット）。施設は Lv1〜5 の絵（img/base/fac_<施設>_<Lv>.webp）。
   畑・製材所・採掘場・時空の隙間・広場・城壁は土台に描かれているので、その範囲をタップできるようにしている。
   前の立体の待機室（room.js）と同じ使い方（Room.mount / refresh / start / stop / say …）。
   英雄は石畳の道をたどって歩き、建っている施設で作業・訓練・休憩をする。 */
(function (root) {
  'use strict';
  const A = root.BaseArt;
  const D = root.GameData;
  const NS = 'http://www.w3.org/2000/svg';

  const W = 2752, H = 1536;
  const IMG = 'img/base/';
  // 施設の絵の大きさ（Lv1〜5 の [幅, 高さ]。tests/cut_facilities.py が作った tests/base_meta.json から）
  // [幅, 高さ, 土台の円の中心の高さ（絵の上から）]。Lv5 の幅を空き地に合わせて縮めた大きさ（tests/base_meta.json から）
  const FAC = {"mine":[[254,159,85],[270,197,116],[293,235,146],[310,292,192],[340,325,212]],"dorm":[[187,164,106],[193,187,129],[240,262,188],[255,272,196],[300,321,232]],"gate":[[93,59,29],[183,152,80],[195,217,144],[199,278,167],[250,368,246]],"storage":[[169,143,96],[172,153,106],[217,195,134],[231,232,170],[290,284,204]],"armory":[[189,146,92],[208,168,113],[228,186,128],[260,221,154],[300,268,192]],"training":[[155,109,60],[196,134,74],[261,179,96],[287,236,142],[400,302,179]],"dock":[[131,121,65],[171,190,144],[219,231,158],[234,339,235],[300,409,236]],"alchemy":[[130,135,88],[150,173,120],[180,252,178],[230,282,188],[270,385,271]]};   // 錬金場は Lv ごとの幅で、表示する大きさのまま切り出している（引き伸ばさない）
  // 平らな施設（英雄が中に入って歩く）。重なりの順番では地面として扱う
  const FLAT = { training: 1 };
  // ---------- 施設の位置（第25版の修正: 建物の土台の円の中心 = 土台の絵の空き地の中心。どの Lv でも空き地の真ん中に建つ） ----------
  const PLOTS = {
    dorm: { x: 1090, y: 488 }, storage: { x: 1565, y: 560 }, armory: { x: 1330, y: 722 }, alchemy: { x: 1062, y: 852 },
    training: { x: 1150, y: 1252 }, gate: { x: 1816, y: 868 }, dock: { x: 1728, y: 1398 },       // 召喚所は土台の魔法陣の台の上。発着場は下の門から伸びる石の桟橋の先
    farm: { x: 459, y: 854 }, lumber: { x: 694, y: 641 }, mine: { x: 2083, y: 598 },
  };
  const DISK = 0.25;                       // （測った値がないとき）土台の円の中心は、絵の下から幅のこの割合だけ上
  const foot = (key, lv) => { const n = Math.max(1, Math.min(5, lv || 5)); const [w, h, cy] = FAC[key][n - 1]; return { w, h, dy: cy != null ? cy : h - w * DISK }; };
  // 土台に描かれている物（タップできる範囲: 中心 x, y, 横の半径, 縦の半径）
  const AREAS = { farm: [459, 854, 245, 170], lumber: [694, 641, 150, 85], mine: [2083, 598, 245, 160], rift: [1485, 246, 160, 130], plaza: [1495, 1004, 170, 95] };
  const TOWERS = [[555, 502], [320, 598], [897, 577], [1324, 139], [1773, 267], [2307, 598], [1816, 598], [886, 822], [1600, 1110]];
  const PLAZA = { x: 1495, y: 1004 };
  const BENCHES = [{ x: 1446, y: 897 }, { x: 1591, y: 897 }, { x: 1308, y: 983 }, { x: 1698, y: 1100 }];
  const MEMORIAL = { x: 1346, y: 1140 };
  // 道の分かれ目（英雄はここをつないで歩く）。第48版: 建物の土台と、絵の後ろに体が隠れる所を通らないように引き直した
  //  （錬金場と武器屋のすき間の小道 C2-GP-GS、武器屋の右を回る道 K1〜K4、召喚所の前のふち G-G2）
  const N = {
    R: [1452, 372], C1: [1378, 449], K1: [1395, 535], K2: [1440, 615], K3: [1482, 700], K4: [1468, 790], F: [1560, 668], A: [1345, 845],
    C2: [1185, 598], DM: [1135, 588], W1: [960, 668], GP: [1190, 720], GS: [1212, 830], AL: [1196, 938], P: [1495, 1060],
    WG: [876, 748], FA: [555, 860], L: [726, 720], G: [1690, 960], G2: [1890, 992], ME: [1975, 900], MI: [2050, 760], M: [1346, 1160],
    TR: [1282, 1228], S: [1581, 1228], DK: [1590, 1290],
  };
  const EDGES = [['R', 'C1'], ['C1', 'K1'], ['K1', 'C2'], ['K1', 'K2'], ['K2', 'K3'], ['K3', 'F'], ['K3', 'K4'], ['K4', 'A'], ['C2', 'DM'], ['DM', 'W1'], ['W1', 'WG'], ['C2', 'GP'], ['GP', 'GS'], ['GS', 'A'], ['GS', 'AL'], ['WG', 'FA'], ['WG', 'L'], ['A', 'P'], ['P', 'G'], ['G', 'G2'], ['G2', 'ME'], ['ME', 'MI'], ['P', 'M'], ['M', 'TR'], ['P', 'S'], ['S', 'DK']];
  const ADJ = {};
  for (const [a, b] of EDGES) { (ADJ[a] = ADJ[a] || []).push(b); (ADJ[b] = ADJ[b] || []).push(a); }
  const NODE_OF = { storage: 'F', mine: 'MI', alchemy: 'AL', lumber: 'L', dorm: 'DM', armory: 'A', farm: 'FA', gate: 'G', training: 'TR', dock: 'DK', plaza: 'P', rift: 'R', memorial: 'M' };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const chance = (p) => Math.random() < p;

  let svg = null, container = null, opts = null, layers = {}, plotEls = {}, levels = {}, heroes = {}, running = false, raf = 0, last = 0, t = 0;
  let fallenShown = false, previewLv = null, demo = false;
  let bubbleLayer = null;
  const bubbles = [], lastSay = {};
  let hourOverride = null;

  // ---------- 時間 ----------
  // 第60版: 待機室はゲームの中の時間で動く。現実の 1 分 = ゲームの 1 時間（1 日 = 24 分）。現実の時刻から計算するので、開き直しても続きから
  const GAME_HOUR_MS = 60 * 1000;
  function clockHour() { if (hourOverride != null) return hourOverride; return (Date.now() / GAME_HOUR_MS) % 24; }
  // 英雄ごとに少しずつずらす（0〜1。id から決まる）
  function heroJitter(id) { let x = 0; for (const c of String(id)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return (x % 1000) / 1000; }
  // 夜は寝る（寝る時刻は 20時半〜21時半、起きる時刻は 5時〜6時。英雄ごとに違う）。食事は 7・12・18時半から 1 時間
  function routine(h) {
    const hr = clockHour(), j = h ? heroJitter(h.id) : 0.5;
    if (hr >= 20.5 + j || hr < 5 + j) return 'sleep';
    if ((hr >= 7 && hr < 8) || (hr >= 12 && hr < 13) || (hr >= 18.5 && hr < 19.5)) return 'meal';
    return null;
  }
  function nightLevel() { const h = clockHour(); if (h >= 20 || h < 4.5) return 1; if (h >= 18) return (h - 18) / 2; if (h < 6.5) return 1 - (h - 4.5) / 2; return 0; }
  // 第60版: 時間帯（朝・昼・夕方・夜）。時刻ごとの空の色・景色にかける色（乗算）・灯りの強さ・星の見え方を決めて、そのあいだは混ぜる
  //  [時, 空の上, 空の下, 暗さの色, 暗さ 0〜1, 灯り 0〜1, 星 0〜1, 光の色（日の差す側）, 光の色（反対側）]
  //  第61版: 朝日・夕日は「光の色」を景色に掛け合わせる（乗算）。前は明るい色を上からかぶせていたので霧のように見えた。暗さの色はいつも暗い色にする
  const W_ = '#ffffff';
  const SKY_KEYS = [
    [0, '#060a1c', '#1b2550', '#050a2c', 0.64, 1, 1, W_, W_],
    [4.5, '#060a1c', '#1b2550', '#050a2c', 0.64, 1, 1, W_, W_],
    [5.3, '#24326e', '#e8909a', '#140f3c', 0.42, 0.7, 0.3, '#ffb4c4', '#c4b4f0'],    // 夜明け: 桃色と藤色
    [6.2, '#5aa8ec', '#ffd9a6', '#141c44', 0.1, 0.15, 0, '#ffd89c', '#fff0d4'],     // 朝日: 金色
    [7.2, '#4fb2f4', '#eefaff', '#141c44', 0, 0, 0, '#fff4dc', '#eaf4ff'],          // さわやかな朝: ほんのり金色と澄んだ青
    [8.5, '#5fa8e8', '#eef6fc', '#141c44', 0, 0, 0, W_, W_],
    [16, '#5fa8e8', '#eef6fc', '#141c44', 0, 0, 0, W_, W_],
    [17, '#78a6de', '#ffdcae', '#1a1030', 0, 0, 0, '#ffecd0', '#ffe5cd'],          // 第63版: 夕方の光は前の半分ほどの強さ（明るすぎた）
    [17.8, '#5a68b0', '#f8a868', '#1a1030', 0.04, 0.12, 0, '#ffd0a2', '#f7c0a5'],   // 夕日: 橙色
    [18.5, '#3a3a80', '#de7650', '#160c30', 0.24, 0.5, 0.1, '#ffbf9a', '#daaeac'],
    [19.2, '#141a44', '#6a3a6a', '#0a0a30', 0.5, 0.85, 0.6, '#c08494', '#8a80b4'],
    [19.8, '#060a1c', '#1b2550', '#050a2c', 0.64, 1, 1, W_, W_],
    [24, '#060a1c', '#1b2550', '#050a2c', 0.64, 1, 1, W_, W_],
  ];
  const hex2 = (c) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const mixC = (a, b, f) => { const x = hex2(a), y = hex2(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * f).toString(16).padStart(2, '0')).join(''); };
  function skyAt(h) {
    h = ((h % 24) + 24) % 24;
    let i = 0; while (i < SKY_KEYS.length - 2 && SKY_KEYS[i + 1][0] <= h) i++;
    const a = SKY_KEYS[i], b = SKY_KEYS[i + 1], f = b[0] > a[0] ? Math.min(1, (h - a[0]) / (b[0] - a[0])) : 0;
    const L = (j) => a[j] + (b[j] - a[j]) * f;
    return { top: mixC(a[1], b[1], f), bottom: mixC(a[2], b[2], f), tint: mixC(a[3], b[3], f), dark: L(4), lights: L(5), stars: L(6), sun: mixC(a[7], b[7], f), sunFar: mixC(a[8], b[8], f) };
  }
  function phaseOf(h) { return h >= 5 && h < 10 ? { key: 'morning', name: '朝', icon: '🌅' } : h >= 10 && h < 16.5 ? { key: 'day', name: '昼', icon: '☀️' } : h >= 16.5 && h < 19 ? { key: 'evening', name: '夕方', icon: '🌇' } : { key: 'night', name: '夜', icon: '🌙' }; }
  function clockText() { const h = clockHour(), p = phaseOf(h), m = Math.floor(((h % 1) + 1) % 1 * 60 + 1e-6); return p.icon + ' ' + p.name + ' ' + Math.floor(h) + ':' + String(m).padStart(2, '0'); }
  // 夜の灯り（マップの座標・半径・色）。建っている施設の窓・見張り塔のかがり火・広場の噴水・時空の隙間
  const LIGHT_COL = { warm: '#ffc463', cyan: '#7fe8ff', violet: '#c48cff', forge: '#ff8a3c' };
  const FAC_LIGHT = { gate: 'cyan', armory: 'forge', alchemy: 'violet', mine: 'forge' };
  function lightList() {
    const out = [];
    for (const key of Object.keys(PLOTS)) {
      const lv = levels[key] || 0;
      if (!lv || !FAC[key]) continue;
      const p = PLOTS[key], F = foot(key, lv), w = FAC[key][lv - 1][0];
      out.push({ x: p.x, y: p.y - F.dy * 0.45, r: Math.max(150, w * 0.85), c: FAC_LIGHT[key] || 'warm' });
    }
    for (const [x, y] of TOWERS) out.push({ x, y: y - 70, r: 120, c: 'warm' });
    out.push({ x: PLAZA.x, y: PLAZA.y - 20, r: 230, c: 'warm' });
    out.push({ x: AREAS.rift[0], y: AREAS.rift[1], r: 230, c: 'violet' });
    for (const b of BENCHES) out.push({ x: b.x, y: b.y - 30, r: 90, c: 'warm' });
    return out;
  }
  // 暗さと灯りを 1 枚の絵（半分の大きさ）に描いて、景色の上に重ねる。島の外（空）は塗らない。
  //  第60版の試し: SVG のマスクと乗算は、夜に 1 コマの時間が昼の 1.5 倍になったので、時刻か施設が変わったときだけ描き直す 1 枚の絵にした
  const NS_K = 0.5;
  let islandImg = null, bakeSig = '', bakeUrl = null, baking = false;
  function bakeNight(s) {
    const sig = Object.keys(PLOTS).map(k => levels[k] || 0).join(',') + '|' + s.tint + '|' + s.dark.toFixed(2) + '|' + s.lights.toFixed(2);
    if (!islandImg) { islandImg = new Image(); islandImg.src = IMG + 'island.webp'; }
    if (sig === bakeSig || baking) return;
    if (!islandImg.complete || !islandImg.naturalWidth) { islandImg.onload = () => { bakeSig = ''; applyTime(); }; return; }
    bakeSig = sig;
    const cw = Math.round(W * NS_K), ch = Math.round(H * NS_K);
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const g = cv.getContext('2d');
    const [tr, tg, tb] = hex2(s.tint);
    g.fillStyle = `rgba(${tr},${tg},${tb},${s.dark.toFixed(3)})`;
    g.fillRect(0, 0, cw, ch);
    const ls = s.lights > 0.02 ? lightList() : [];
    // 灯りのまわりは暗さを抜く
    g.globalCompositeOperation = 'destination-out';
    for (const l of ls) {
      const x = l.x * NS_K, y = l.y * NS_K, r = l.r * NS_K;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(0,0,0,${(0.85 * s.lights).toFixed(3)})`); gr.addColorStop(0.5, `rgba(0,0,0,${(0.4 * s.lights).toFixed(3)})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    // 灯りの色を足す
    g.globalCompositeOperation = 'lighter';
    for (const l of ls) {
      const x = l.x * NS_K, y = l.y * NS_K, r = l.r * NS_K * 0.8, [cr, cg, cb] = hex2(LIGHT_COL[l.c]);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(${cr},${cg},${cb},${(0.32 * s.lights).toFixed(3)})`); gr.addColorStop(0.45, `rgba(${cr},${cg},${cb},${(0.13 * s.lights).toFixed(3)})`); gr.addColorStop(1, `rgba(${cr},${cg},${cb},0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    // 島の形で切り抜く（空には星が見える）
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(islandImg, 0, 0, cw, ch);
    baking = true;
    cv.toBlob((blob) => {
      baking = false;
      if (!blob || !layers.night) return;
      const url = URL.createObjectURL(blob);
      layers.night.setAttribute('href', url);
      if (bakeUrl) URL.revokeObjectURL(bakeUrl);
      bakeUrl = url;
      layers.night.dataset.sig = sig;
    }, 'image/png');
  }
  // 第61版: 朝日・夕日の光の色（景色に乗算する 1 枚の絵。左上が日の差す側）。島の形で切り抜く
  let gradeSig = '', gradeUrl = null, grading = false;
  function bakeGrade(s) {
    const sig = s.sun + '|' + s.sunFar;
    if (sig === gradeSig || grading) return;
    if (!islandImg || !islandImg.complete || !islandImg.naturalWidth) return;
    gradeSig = sig;
    const cw = Math.round(W / 4), ch = Math.round(H / 4);
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const g = cv.getContext('2d');
    const gr = g.createLinearGradient(0, 0, cw, ch);
    gr.addColorStop(0, s.sun); gr.addColorStop(1, s.sunFar);
    g.fillStyle = gr; g.fillRect(0, 0, cw, ch);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(islandImg, 0, 0, cw, ch);
    grading = true;
    cv.toBlob((blob) => {
      grading = false;
      if (!blob || !layers.grade) return;
      const url = URL.createObjectURL(blob);
      layers.grade.setAttribute('href', url);
      if (gradeUrl) URL.revokeObjectURL(gradeUrl);
      gradeUrl = url;
      layers.grade.dataset.sig = sig;
    }, 'image/png');
  }
  let lastSky = null, lastDark = 0;      // 第64版: lastDark はミラのランタンの光に使う
  function applyTime() {
    if (!container || !layers.night) return;
    const s = skyAt(clockHour());
    container.style.setProperty('--sky-top', s.top);
    container.style.setProperty('--sky-bottom', s.bottom);
    container.style.setProperty('--stars', s.stars.toFixed(2));
    const dark = s.dark > 0.01;
    lastDark = s.dark;
    layers.night.style.display = dark ? '' : 'none';
    const q = skyAt(Math.round(clockHour() * 10) / 10);
    if (dark) bakeNight(q);
    const lit = s.sun !== '#ffffff' || s.sunFar !== '#ffffff';
    if (lit) { if (!islandImg) bakeNight(q); bakeGrade(q); }
    layers.grade.style.display = lit ? '' : 'none';
    container.classList.toggle('bm-is-night', nightLevel() > 0.5);
    container.dataset.phase = phaseOf(clockHour()).key;
    const ck = document.getElementById('bi-clock');
    if (ck) ck.textContent = clockText();
    lastSky = s;
  }

  // ---------- 視点（viewBox） ----------
  const cam = { x: 1450, y: H / 2, z: 1, zGoal: 1 };
  const MAXZ = 4;
  function viewSize() {
    const r = container.getBoundingClientRect();
    const a = Math.max(0.2, r.width / Math.max(1, r.height));
    const fitW = 2300, fitH = H;                           // 第25版: 横長の絵。縦長の画面では高さいっぱいに映し、横はドラッグで動かす
    let w, h;
    if (a < fitW / fitH) { h = fitH; w = fitH * a; } else { w = fitW; h = fitW / a; }
    return { w: w / cam.z, h: h / cam.z, a };
  }
  /** 上の表示（物資など）と下のタブにかくれる分（マップの単位） */
  function pads(v) {
    const r = container.getBoundingClientRect();
    const hud = document.querySelector('#base-info') || document.querySelector('.wallet');
    const top = hud && !document.body.classList.contains('in-tower') ? Math.max(0, hud.getBoundingClientRect().bottom - r.top + 8) : 0;
    const dock = document.querySelector('.dock');
    const bot = dock ? Math.max(0, r.bottom - dock.getBoundingClientRect().top + 4) : 0;
    return { top: top / Math.max(1, r.height) * v.h, bot: bot / Math.max(1, r.height) * v.h };
  }
  function clampCam() {
    const v = viewSize(), pd = pads(v);
    const minX = v.w / 2, maxX = W - v.w / 2, minY = -pd.top + v.h / 2, maxY = H - v.h / 2;   // 下は土台の絵の端まで（その先の空白を見せない）
    cam.x = minX > maxX ? W / 2 : Math.max(minX, Math.min(maxX, cam.x));
    cam.y = minY > maxY ? (H + pd.bot - pd.top) / 2 : Math.max(minY, Math.min(maxY, cam.y));
  }
  function applyCam() {
    if (!svg) return;
    clampCam();
    const v = viewSize();
    svg.setAttribute('viewBox', `${(cam.x - v.w / 2).toFixed(1)} ${(cam.y - v.h / 2).toFixed(1)} ${v.w.toFixed(1)} ${v.h.toFixed(1)}`);
  }
  function toMap(cx, cy) {
    const r = container.getBoundingClientRect(), v = viewSize();
    return { x: cam.x - v.w / 2 + (cx - r.left) / r.width * v.w, y: cam.y - v.h / 2 + (cy - r.top) / r.height * v.h };
  }
  function toScreen(x, y) {
    const r = container.getBoundingClientRect(), v = viewSize();
    return { x: r.left + (x - (cam.x - v.w / 2)) / v.w * r.width, y: r.top + (y - (cam.y - v.h / 2)) / v.h * r.height };
  }
  function zoomAt(f, cx, cy) {
    const before = cx != null ? toMap(cx, cy) : null;
    cam.z = Math.max(1, Math.min(MAXZ, cam.z * f));
    if (before) { const after = toMap(cx, cy); cam.x += before.x - after.x; cam.y += before.y - after.y; }
    applyCam();
  }

  // ---------- 操作（ドラッグで動かす・ピンチで拡大・タップで選ぶ） ----------
  function bindInput() {
    const pts = new Map();
    let start = null, pinch = null, lastTap = 0;
    svg.addEventListener('pointerdown', (e) => {
      try { svg.setPointerCapture(e.pointerId); } catch (err) { /* 作られたイベントでは捕まえられない */ }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) start = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false, target: e.target, time: performance.now() };
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: cam.z }; if (start) start.moved = true; }
    });
    svg.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        zoomAt((pinch.z * d / pinch.d) / cam.z, mx, my);
      } else if (start && pts.size === 1) {
        const dx = e.clientX - start.x, dy = e.clientY - start.y;
        if (Math.hypot(dx, dy) > 8) start.moved = true;
        if (start.moved) {
          const r = container.getBoundingClientRect(), v = viewSize();
          cam.x = start.cx - dx / r.width * v.w; cam.y = start.cy - dy / r.height * v.h;
          applyCam();
        }
      }
    });
    const up = (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (pts.size === 0 && start) {
        if (!start.moved) {
          const now = performance.now();
          const hit = tapTarget(start.target);
          if (!hit && now - lastTap < 320) { zoomAt(cam.z < 2 ? 2 : 1 / cam.z, e.clientX, e.clientY); lastTap = 0; }    // 何もない所を2回タップで寄る・戻る
          else { lastTap = now; if (hit) onTap(hit); }
        }
        start = null;
      }
    };
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    svg.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY); }, { passive: false });
  }
  function tapTarget(t) {
    if (t && t.closest && t.closest('[data-mira]')) return { mira: true };
    const h = t && t.closest && t.closest('[data-hero]');
    if (h) return { hero: h.getAttribute('data-hero') };
    const k = t && t.closest && t.closest('[data-key]');
    if (k) return { key: k.getAttribute('data-key') };
    return null;
  }
  function onTap(hit) {
    if (hit.mira) { say('mira', null, true, MIRA_LINES[Math.floor(Math.random() * MIRA_LINES.length)]); if (opts.onMira) opts.onMira(); return; }
    if (hit.hero) {
      if (hit.hero.startsWith('demo')) { say(hit.hero, null, true, demoLine(hit.hero)); return; }
      for (const h of Object.values(heroes)) h.selected = h.id === hit.hero;
      const h = heroes[hit.hero];
      if (h) { say(h.id, 'idle', true); }
      opts.onHero(hit.hero);
      return;
    }
    const key = hit.key;
    const el = plotEls[key];
    if (el) { el.classList.remove('bm-tapped'); void el.getBBox(); el.classList.add('bm-tapped'); }
    if (key === 'memorial') opts.onMemorial && opts.onMemorial();
    else opts.onBuilding(key);
  }

  // ---------- 描く ----------
  function mk(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); if (parent) parent.appendChild(e); return e; }
  function build() {
    container.innerHTML = '';
    svg = mk('svg', { class: 'bm-svg', role: 'img', 'aria-label': '空に浮かぶ待機所。施設や英雄をタップできる', preserveAspectRatio: 'none' }, container);
    let html = `<image class="bm-island" href="${IMG}island.webp" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none"/>`;
    // 土台に描かれている物をタップできるように（見えない範囲）
    html += '<g class="bm-areas">' + Object.entries(AREAS).map(([k, [x, y, rx, ry]]) => `<ellipse class="bm-area" data-key="${k}" cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="transparent"><title>${k === 'rift' ? '時空の隙間' : k === 'plaza' ? '広場' : (D.BUILDINGS[k] || {}).name || ''}</title></ellipse>`).join('')
      + TOWERS.map(([x, y]) => `<ellipse class="bm-area" data-key="fort" cx="${x}" cy="${y}" rx="48" ry="80" fill="transparent"><title>城壁と見張り塔</title></ellipse>`).join('') + '</g>';
    html += '<g class="bm-objs"></g>';
    // 第60版: 時間帯の暗さと灯り（bakeNight が描く 1 枚の絵）
    html += `<image class="bm-grade" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none" pointer-events="none" style="display:none"/>`;
    html += `<image class="bm-night" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none" pointer-events="none" style="display:none"/>`;
    html += '<g class="bm-fx"></g>';
    svg.innerHTML = html;
    layers = { objs: svg.querySelector('.bm-objs'), fx: svg.querySelector('.bm-fx'), night: svg.querySelector('.bm-night'), grade: svg.querySelector('.bm-grade') };
    bakeSig = ''; gradeSig = '';
    makeMira();
    const stars = document.createElement('div'); stars.className = 'bm-sky'; stars.setAttribute('aria-hidden', 'true'); stars.innerHTML = '<i class="bm-stars"></i><i class="bm-moon"></i>'; container.insertBefore(stars, svg);
    plotEls = {};
    for (const key of Object.keys(PLOTS)) {
      const p = PLOTS[key];
      const front = FAC[key] ? Math.min(FAC[key][4][1] - FAC[key][4][2], FAC[key][4][0] * 0.25) : 0;   // 土台の円の前のふち（ここより手前の英雄が建物の前に出る。第48版: 絵の一番下ではなく円のふち）
      const e = mk('g', { class: 'bm-plot bm-obj', 'data-key': key, transform: `translate(${p.x},${p.y})`, 'data-y': FLAT[key] ? p.y - 400 : p.y + front }, layers.objs);
      plotEls[key] = e;
    }
    plotEls.plaza = svg.querySelector('.bm-area[data-key=plaza]');
    plotEls.rift = svg.querySelector('.bm-area[data-key=rift]');
    bubbleLayer = document.createElement('div');
    bubbleLayer.className = 'bubble-layer';
    container.appendChild(bubbleLayer);
    bindInput();
    applyCam();
  }
  /** まだ建てていない場所の印（点線の輪と立て札） */
  function lotArt(key) {
    const big = key === 'farm' || key === 'mine' || key === 'training';
    const rx = big ? 150 : 105, ry = big ? 70 : 48;
    return `<ellipse cx="0" cy="0" rx="${rx}" ry="${ry}" fill="rgba(255,250,230,.16)" stroke="#fff6d8" stroke-width="4" stroke-dasharray="16 10" class="bm-pulse"/>`
      + `<g transform="translate(0,0)"><rect x="-5" y="-62" width="10" height="62" fill="#6a4626"/><rect x="-66" y="-100" width="132" height="42" rx="6" fill="#e2c084" stroke="#5a3c1c" stroke-width="4"/>`
      + `<text x="0" y="-70" text-anchor="middle" font-size="25" font-weight="700" fill="#3a2410">建設予定地</text></g>`;
  }
  function drawPlot(key, lv, fx) {
    const e = plotEls[key];
    if (!e) return;
    const name = (D.BUILDINGS[key] || {}).name || '';
    let art = '';
    if (lv > 0 && FAC[key]) {
      const n = Math.min(5, lv), F = foot(key, n);
      art = `<image class="bm-fac" href="${IMG}fac_${key}_${n}.webp" x="${-F.w / 2}" y="${(-F.dy).toFixed(1)}" width="${F.w}" height="${F.h}"/>`;
    } else if (lv === 0) art = lotArt(key);
    e.innerHTML = art + `<title>${name} ${lv ? 'Lv' + lv : '未建設'}</title>`;
    e.classList.toggle('lv0', lv === 0);
    if (fx) buildFx(key, lv);
  }
  function buildFx(key, lv) {
    const p = PLOTS[key];
    const F = FAC[key] ? foot(key, lv) : { dy: 60 };
    const gfx = mk('g', { class: 'bm-build', transform: `translate(${p.x},${p.y - F.dy * 0.35}) scale(1.6)` }, layers.fx);
    let s = '<ellipse class="bm-ring1" cx="0" cy="0" rx="90" ry="45" fill="none" stroke="#fff3c0" stroke-width="5"/>';
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; s += `<circle class="bm-dust" cx="${Math.cos(a) * 60}" cy="${Math.sin(a) * 26}" r="${10 + (i % 3) * 3}" fill="rgba(230,220,200,.85)" style="--dx:${Math.cos(a) * 30}px;--dy:${Math.sin(a) * 14 - 10}px"/>`; }
    for (let i = 0; i < 10; i++) s += `<g transform="translate(${rnd(-80, 80).toFixed(0)},${rnd(-110, 0).toFixed(0)})"><path class="bm-spark" d="M0,-6 L2,0 L0,6 L-2,0 Z" fill="#ffe27a" style="animation-delay:${(i * 0.06).toFixed(2)}s"/></g>`;
    s += `<text class="bm-lvtext" x="0" y="-80" text-anchor="middle">${lv === 1 ? '建設！' : 'Lv.' + lv}</text>`;
    gfx.innerHTML = s;
    setTimeout(() => gfx.remove(), 1800);
    if (root.Sound) root.Sound.play('levelup');
  }

  // ---------- 英雄 ----------
  // 第20版: 英雄の絵は前のモデル（シエルは VRoid の絵、ほかはドット絵）。塔の中と同じ絵
  const SP = root.Sprites;
  const HERO_H = 74;                                  // マップでの英雄の高さ（第25版: 絵の大きさに合わせて）
  const DEMO_IDS = ['gard', 'verna', 'riina', 'seres'];   // 確認用の見本の英雄（戦士・魔導士・弓使い・剣士）
  const defId = (id) => (id.startsWith('demo') ? DEMO_IDS[Number(id.slice(4)) % DEMO_IDS.length] : id);
  const urlCache = new WeakMap();
  function heroUrl(id, pose) {
    const c = SP.heroCanvasWide(defId(id), pose);
    let u = urlCache.get(c);
    if (!u) { u = { url: c.toDataURL(), w: c.width, h: c.height }; urlCache.set(c, u); }
    return u;
  }
  // ---------- 第64版: 案内役「灯守のミラ」。時空の隙間（塔の入口）の前で、ゆっくり歩いたり立ち止まったりする。タップすると話しかけてくる ----------
  const MIRA_H = 60, MIRA_FW = 160, MIRA_FH = 200;          // マップでの高さ・ちびキャラの絵の 1 コマ（img/guide/mira_chibi.webp: 正面・右へ歩く A・B・後ろ）
  const MIRA_AREA = { x0: 1395, x1: 1590, y0: 360, y1: 420 };   // 時空の隙間の前の、ミラが歩く範囲
  let mira = null;
  function makeMira() {
    const e = mk('g', { class: 'bm-mira bm-obj', 'data-mira': '1' }, layers.objs);
    const w = MIRA_H * MIRA_FW / MIRA_FH;
    e.innerHTML = `<ellipse cx="0" cy="0" rx="11" ry="4" fill="rgba(0,0,0,.3)"/><g class="mira-flip"><svg class="mira-img" x="${(-w / 2).toFixed(1)}" y="${-MIRA_H}" width="${w.toFixed(1)}" height="${MIRA_H}" viewBox="0 0 ${MIRA_FW} ${MIRA_FH}" overflow="hidden"><image href="img/guide/mira_chibi.webp" width="${MIRA_FW * 4}" height="${MIRA_FH}"/></svg></g><rect x="-14" y="${-MIRA_H}" width="28" height="${MIRA_H + 4}" fill="transparent"><title>灯守のミラ</title></rect>`;
    const glow = mk('circle', { class: 'mira-glow', r: '16', fill: 'url(#miraGlow)', 'pointer-events': 'none' }, layers.fx);
    if (!svg.querySelector('#miraGlow')) svg.insertAdjacentHTML('afterbegin', '<defs><radialGradient id="miraGlow"><stop offset="0" stop-color="#cfe8ff" stop-opacity=".95"/><stop offset=".4" stop-color="#9cc8ff" stop-opacity=".45"/><stop offset="1" stop-color="#9cc8ff" stop-opacity="0"/></radialGradient></defs>');
    mira = { el: e, img: e.querySelector('.mira-img'), flip: e.querySelector('.mira-flip'), glow, x: 1500, y: 392, tx: null, ty: null, wait: rnd(2, 5), face: 1, frame: -1, walkT: 0 };
    placeMira();
  }
  function placeMira() {
    const m = mira;
    m.el.setAttribute('transform', `translate(${m.x.toFixed(1)},${m.y.toFixed(1)})`);
    m.el.__y = m.y;
    m.flip.setAttribute('transform', m.face < 0 ? 'scale(-1,1)' : '');
    // 夜は、手に持つランタンの星のかけらが光る（暗さの幕より上に描く）
    const dark = (lastDark || 0);
    m.glow.setAttribute('cx', (m.x + m.face * 9).toFixed(1)); m.glow.setAttribute('cy', (m.y - MIRA_H * 0.36).toFixed(1));
    m.glow.setAttribute('opacity', Math.min(1, dark * 1.6).toFixed(2));
  }
  function setMiraFrame(k) { if (mira.frame === k) return; mira.frame = k; mira.img.setAttribute('viewBox', `${k * MIRA_FW} 0 ${MIRA_FW} ${MIRA_FH}`); }
  function stepMira(dt) {
    const m = mira;
    if (!m) return;
    if (m.tx == null) {
      m.wait -= dt;
      setMiraFrame(m.back ? 3 : 0);
      if (m.wait <= 0) {
        if (Math.random() < 0.25) { m.back = !m.back; m.wait = rnd(2, 4); }            // ときどき、時空の隙間のほうをふり返る
        else { m.back = false; m.tx = rnd(MIRA_AREA.x0, MIRA_AREA.x1); m.ty = rnd(MIRA_AREA.y0, MIRA_AREA.y1); }
      }
    } else {
      const dx = m.tx - m.x, dy = m.ty - m.y, d = Math.hypot(dx, dy), sp = 26 * dt;
      if (d <= sp) { m.x = m.tx; m.y = m.ty; m.tx = null; m.wait = rnd(4, 9); }
      else { m.x += dx / d * sp; m.y += dy / d * sp; if (Math.abs(dx) > 2) m.face = dx < 0 ? -1 : 1; }
      m.walkT += dt;
      setMiraFrame(m.tx == null ? 0 : (Math.floor(m.walkT * 3.2) % 2 ? 2 : 1));
    }
    placeMira();
  }
  const MIRA_LINES = ['塔の入口は、ここだよ', '灯は、まだ消えてない', 'みんな、がんばってるね', '困ったら、わたしに聞いて', '星の光、きれいだね'];
  function demoLine(id) { return ['……訓練の時間だ。', '魔力の流れが、きれい。', '風が気持ちいいね。', '今日もみんな無事でありますように。'][Number(id.slice(4)) % 4]; }
  function makeHero(id) {
    const e = mk('g', { class: 'bm-hero bm-obj', 'data-hero': id }, layers.objs);
    e.innerHTML = `<ellipse class="ch-shadow" cx="0" cy="0" rx="13" ry="4.5" fill="rgba(0,0,0,.3)"/><g class="ch-flip"><image class="ch-img" preserveAspectRatio="none"/></g><g class="ch-icon"></g><rect class="ch-hit" x="-16" y="${-HERO_H + 6}" width="32" height="${HERO_H - 6}" fill="transparent"/>`;
    const n = N.P;
    const h = { id, el: e, x: n[0] + rnd(-60, 60), y: n[1] + rnd(-30, 30), node: 'P', route: [], act: 'wander', dest: null, wait: rnd(0, 2), face: 1, moving: false, arrived: null, iconKey: '', popT: rnd(3, 6), phase: Math.random() * 4 };
    return h;
  }
  function nearestNode(x, y) { let best = 'P', bd = 1e9; for (const [k, v] of Object.entries(N)) { const d = Math.hypot(v[0] - x, v[1] - y); if (d < bd) { bd = d; best = k; } } return best; }
  function routeTo(from, to) {
    const prev = { [from]: null }, q = [from];
    while (q.length) { const c = q.shift(); if (c === to) break; for (const n of ADJ[c] || []) if (!(n in prev)) { prev[n] = c; q.push(n); } }
    const out = [];
    let c = to;
    while (c != null) { out.unshift(c); c = prev[c]; }
    return out[0] === from ? out : [to];
  }
  const built = (k) => (levels[k] || 0) > 0;
  function spotFor(h, info) {
    const ids = Object.keys(heroes);
    const me = Math.max(0, ids.indexOf(h.id));
    if (info.quarrel && heroes[info.quarrel]) { const o = heroes[info.quarrel]; return { x: (h.x + o.x) / 2 + (h.x < o.x ? -16 : 16), y: (h.y + o.y) / 2, act: 'quarrel', node: nearestNode(o.x, o.y) }; }
    const r = routine(h);
    const P = PLOTS;
    if (r === 'sleep' && !info.injured) { const d = dormDoor(); return { x: d.x + rnd(-3, 3), y: d.y, act: 'sleep', node: 'DM' }; }   // 第56版: 宿舎の戸口まで歩いて、中へ入って寝る（第58版: 絵の扉の前）
    if (info.injured) return { x: N.DM[0] + rnd(-30, 30), y: N.DM[1] - 4, act: 'sit', node: 'DM' };
    if (r === 'meal') { const b = BENCHES[me % BENCHES.length]; return { x: b.x + (me >= 4 ? 10 : 0), y: b.y - 2, act: 'eat', node: 'P' }; }
    if (info.activity === 'social') {
      const mate = ids.find(id => id !== h.id && heroes[id].info && heroes[id].info.activity === 'social' && (!heroes[id].partner || heroes[id].partner === h.id));
      if (mate) { h.partner = mate; heroes[mate].partner = h.id; const o = heroes[mate]; const ox = o.tx != null ? o.tx : o.x, oy = o.ty != null ? o.ty : o.y; return { x: ox + 26, y: oy + 4, act: 'talk', node: 'P' }; }
      const b = BENCHES[(me + 1) % BENCHES.length];
      return { x: b.x, y: b.y - 2, act: 'sit', node: 'P' };
    }
    if (info.activity === 'work' && info.work && built(info.work)) {
      const w = P[info.work];
      if (info.work === 'farm') return { x: w.x + rnd(-170, 150), y: w.y + rnd(-90, 80), act: 'work', node: 'FA' };
      if (info.work === 'lumber') return { x: w.x + rnd(-90, 80), y: w.y + rnd(20, 70), act: 'work', node: 'L' };
      if (info.work === 'mine') return { x: w.x + rnd(-150, 120), y: w.y + rnd(20, 110), act: 'work', node: 'MI' };
    }
    if (info.activity === 'train' && built('training')) return { x: P.training.x + rnd(-140, 140), y: P.training.y + rnd(-60, 60), act: 'train', node: 'TR' };
    if (info.activity === 'rest') { if (chance(0.5)) { const b = BENCHES[(me + 2) % BENCHES.length]; return { x: b.x, y: b.y - 2, act: 'sit', node: 'P' }; } return { x: N.DM[0] + rnd(-40, 40), y: N.DM[1] + rnd(0, 12), act: 'rest', node: 'DM' }; }
    // ふだん: 建っている施設をのぞいて回る
    const opts2 = [['plaza', 3]];
    for (const k of ['armory', 'alchemy', 'storage', 'dock', 'gate', 'training', 'farm', 'lumber', 'mine', 'dorm']) if (built(k)) opts2.push([k, 1]);
    opts2.push(['rift', 1]);
    if (fallenShown) opts2.push(['memorial', 1]);
    const tot = opts2.reduce((a, b) => a + b[1], 0);
    let pick = Math.random() * tot, key = 'plaza';
    for (const [k, w] of opts2) { pick -= w; if (pick <= 0) { key = k; break; } }
    const nd = N[NODE_OF[key]];
    if (key === 'plaza') { const a = rnd(0, Math.PI * 2); return { x: PLAZA.x + Math.cos(a) * rnd(90, 150), y: PLAZA.y + 10 + Math.sin(a) * rnd(50, 80), act: 'plaza', node: 'P' }; }
    if (key === 'memorial') return { x: MEMORIAL.x, y: MEMORIAL.y + 12, act: 'mourn', node: 'M' };
    if (key === 'gate') return { x: N.G[0] + rnd(-40, 30), y: N.G[1] + rnd(0, 20), act: 'visit-gate', node: 'G' };
    if (key === 'dock') return { x: N.DK[0] + rnd(-50, 40), y: N.DK[1] + rnd(-10, 10), act: 'visit-dock', node: 'DK' };
    if (key === 'training') return { x: PLOTS.training.x + rnd(-140, 140), y: PLOTS.training.y + rnd(-60, 60), act: 'train', node: 'TR' };
    if (key === 'farm' || key === 'lumber' || key === 'mine') return Object.assign(spotFor(h, { activity: 'work', work: key }), {});
    if (key === 'dorm') { const d = dormDoor(); return { x: d.x + rnd(-3, 3), y: d.y, act: 'visit-dorm', node: 'DM' }; }   // 第58版: 家に入る
    return { x: nd[0] + rnd(-36, 36), y: nd[1] + rnd(-4, 8), act: 'visit-' + key, node: NODE_OF[key] };
  }
  function planRoute(h, sp) {
    const from = h.node && N[h.node] ? h.node : nearestNode(h.x, h.y);     // 第48版: 最後に通った点から歩き出す
    const nodes = routeTo(from, sp.node || nearestNode(sp.x, sp.y));
    h.route = nodes.map(k => ({ x: N[k][0] + rnd(-6, 6), y: N[k][1] + rnd(-4, 4), k }));
    if (h.route.length && Math.hypot(h.route[0].x - h.x, h.route[0].y - h.y) < 30) h.route.shift();
    h.route.push({ x: sp.x, y: sp.y });
    h.dest = sp.act; h.tx = sp.x; h.ty = sp.y;
  }

  const ICONS = { proposal: ['!', '#ffd040'], quarrel: ['怒', '#ff5a5a'], injured: ['✚', '#ff8a8a'], hungry: ['腹', '#ffb070'], sleep: ['Z', '#a8c8ff'], rest: ['…', '#ffffff'], plaza: ['♪', '#ffffff'], sit: ['♪', '#ffffff'], talk: ['…', '#ffffff'], eat: ['♪', '#ffe0a0'],
    'visit-armory': ['⚒', '#e8e8f0'], 'visit-alchemy': ['⚗', '#8affc8'], 'visit-storage': ['📦', '#f0d8a8'], 'visit-dock': ['☁', '#ffffff'], 'visit-gate': ['✧', '#ffe08a'], 'visit-rift': ['？', '#d8b8ff'], 'visit-dorm': ['⌂', '#ffffff'], mourn: ['…', '#c8d0e0'] };
  function setIcon(h, key) {
    if (h.iconKey === key) return;
    h.iconKey = key;
    const ic = h.el.querySelector('.ch-icon');
    const spec = ICONS[key];
    ic.innerHTML = spec ? `<g class="ch-pop"><ellipse cx="0" cy="-74" rx="11" ry="10" fill="rgba(20,22,30,.78)" stroke="#fff" stroke-width="1.2"/><path d="M-3,-65 L0,-60 L3,-65 Z" fill="rgba(20,22,30,.78)"/><text x="0" y="-70" text-anchor="middle" font-size="12" font-weight="800" fill="${spec[1]}">${spec[0]}</text></g>` : '';
  }
  const PROD_TEXT = { farm: '+食料', lumber: '+木材', mine: '+鉱石', armory: '⚒鍛冶' };
  function popup(x, y, text, color) {
    const e = mk('text', { class: 'bm-popup', x: x.toFixed(0), y: (y - 70).toFixed(0), 'text-anchor': 'middle', fill: color || '#fff8d0' }, layers.fx);
    e.textContent = text;
    setTimeout(() => e.remove(), 1500);
  }
  function slash(x, y, face) {
    const e = mk('path', { class: 'bm-slash', d: `M${x + 10 * face},${y - 44} Q${x + 34 * face},${y - 30} ${x + 14 * face},${y - 6}`, fill: 'none', stroke: '#ffffff', 'stroke-width': 3.5, 'stroke-linecap': 'round' }, layers.fx);
    setTimeout(() => e.remove(), 400);
  }

  // ---------- 吹き出し ----------
  function voiceLine(id, key) { const def = D.heroById[id]; const v = def && def.voice && def.voice[key]; return v && v.length ? v[Math.floor(Math.random() * v.length)] : null; }
  function say(id, key, force, text) {
    if (!bubbleLayer || (!heroes[id] && !(id === 'mira' && mira))) return false;
    const now = performance.now();
    if (!force && lastSay[id] && now - lastSay[id] < 7000) return false;
    text = text || voiceLine(id, key);
    if (!text) return false;
    lastSay[id] = now;
    for (const b of bubbles.filter(b => b.id === id)) { b.el.remove(); bubbles.splice(bubbles.indexOf(b), 1); }
    const el = document.createElement('div');
    el.className = 'bubble';
    el.textContent = text;
    bubbleLayer.appendChild(el);
    bubbles.push({ el, id, t: 0, life: 2.6 + text.length * 0.12 });
    while (bubbles.length > 4) { const b = bubbles.shift(); b.el.remove(); }
    return true;
  }
  function updateBubbles(dt) {
    const rect = container.getBoundingClientRect();
    for (const b of bubbles.slice()) {
      b.t += dt;
      const h = b.id === 'mira' ? mira : heroes[b.id];
      if (!h || b.t > b.life) { b.el.remove(); bubbles.splice(bubbles.indexOf(b), 1); continue; }
      const p = toScreen(h.x, h.y - (b.id === 'mira' ? MIRA_H : HERO_H) - 4);
      b.el.style.transform = `translate(${(p.x - rect.left).toFixed(1)}px, ${(p.y - rect.top).toFixed(1)}px) translate(-50%, -100%)`;
      b.el.style.opacity = String(Math.min(1, b.t * 4, (b.life - b.t) * 2));
      b.el.hidden = p.x < rect.left - 40 || p.x > rect.right + 40 || p.y < rect.top || p.y > rect.bottom;
    }
    updateBubbles.idle = (updateBubbles.idle || rnd(8, 16)) - dt;
    if (updateBubbles.idle <= 0) {
      updateBubbles.idle = rnd(22, 40);
      const awake = Object.values(heroes).filter(h => h.arrived !== 'sleep' && !h.inState && !h.id.startsWith('demo'));   // 第58版: 建物の中の英雄はしゃべらない
      if (awake.length) { const h = awake[Math.floor(Math.random() * awake.length)]; const hr = clockHour(); say(h.id, hr >= 6 && hr < 9 ? 'morning' : 'idle'); }
    }
  }

  // ---------- 状態を合わせる ----------
  function sync() {
    const lv = {};
    for (const b of opts.getBuildings()) lv[b.key] = previewLv != null ? Math.max(b.key === 'plaza' ? 1 : 0, previewLv) : b.lv;
    const first = !sync.done;
    for (const key of Object.keys(PLOTS)) {
      const v = lv[key] || 0;
      if (levels[key] !== v) { drawPlot(key, v, !first && levels[key] != null && v > levels[key] && previewLv == null); levels[key] = v; }
    }
    levels.plaza = lv.plaza || 1;
    if (lastSky && lastSky.dark > 0.01) bakeNight(skyAt(Math.round(clockHour() * 10) / 10));
    const fallen = opts.fallenCount() > 0;
    if (fallen !== fallenShown || first) {
      fallenShown = fallen;
      const old = layers.objs.querySelector('.memorial-obj');
      if (old) old.remove();
      if (fallen) { const e = mk('g', { class: 'bm-obj memorial-obj', 'data-y': MEMORIAL.y + 8 }, layers.objs); e.innerHTML = `<g transform="translate(${MEMORIAL.x},${MEMORIAL.y}) scale(1.3) translate(${-MEMORIAL.x},${-MEMORIAL.y})">${A.memorialArt(MEMORIAL.x, MEMORIAL.y)}</g>`; plotEls.memorial = e; }
    }
    const list = opts.getHeroes().slice();
    if (demo) DEMO_IDS.forEach((d, i) => list.push({ id: 'demo' + i, activity: ['train', 'work', 'social', 'wander'][i], work: i === 1 ? 'farm' : null, demo: true }));
    const ids = new Set(list.map(x => x.id));
    for (const id of Object.keys(heroes)) if (!ids.has(id)) { heroes[id].el.remove(); delete heroes[id]; }
    for (const info of list) {
      if (!heroes[info.id]) {
        heroes[info.id] = makeHero(info.id);
        if (sync.done && !info.demo) { const h = heroes[info.id]; h.x = N.G[0]; h.y = N.G[1]; h.node = 'G'; h.el.classList.add('bm-arrive'); h.wait = 1.2; }   // 召喚所に現れる
      }
      const h = heroes[info.id];
      h.info = info;
      if (info.activity !== h.act || (info.quarrel && h.act !== 'quarrel')) {
        if (info.quarrel && h.act !== 'quarrel') setTimeout(() => say(info.id, 'quarrel', true), 300);
        h.act = info.quarrel ? 'quarrel' : info.activity; h.wait = 0; h.route = []; h.tx = null;
      }
    }
    sync.done = true;
  }

  // ---------- 毎フレーム ----------
  // 第58版: 宿舎の絵（Lv1〜5）の扉の前。宿舎の中心からのずれ（マップの単位 = 絵の 1 ドット）。英雄はここまで歩き、後ろを向いて中へ入る
  const DORM_DOORS = [[24, 26], [33, 23], [-2, 4], [22, 9], [22, 12]];
  function dormDoor() { const n = Math.max(1, Math.min(5, levels.dorm || 1)), o = DORM_DOORS[n - 1]; return { x: PLOTS.dorm.x + o[0], y: PLOTS.dorm.y + o[1] }; }
  let zzzEl = null;
  /** 第56版: 宿舎の中で誰かが寝ていれば、屋根の上に Zzz */
  function updateZzz() {
    const n = Object.values(heroes).filter(h => h.arrived === 'sleep' && !h.moving).length;
    if (!n) { if (zzzEl) { zzzEl.remove(); zzzEl = null; } return; }
    if (!zzzEl && layers && layers.fx) {
      const p = PLOTS.dorm;
      zzzEl = mk('g', { class: 'bm-zzz', transform: `translate(${p.x + 40},${p.y - 190})` }, layers.fx);
      zzzEl.innerHTML = '<text class="z1" x="0" y="0">Z</text><text class="z2" x="22" y="-26">z</text><text class="z3" x="40" y="-48">z</text>';
    }
  }
  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    t += dt;
    if (!svg || !svg.isConnected) return;
    for (const h of Object.values(heroes)) stepHero(h, dt);
    stepMira(dt);
    // 奥から手前へ並べ直す（手前の物が上に重なる）
    frame.sortT = (frame.sortT || 0) - dt;
    if (frame.sortT <= 0) { frame.sortT = 0.2; sortObjs(); }
    updateBubbles(dt);
    frame.nightT = (frame.nightT || 0) - dt;
    frame.zT = (frame.zT || 0) - dt;
    if (frame.zT <= 0) { frame.zT = 1; updateZzz(); }
    if (frame.nightT <= 0) { frame.nightT = 1; applyTime(); }   // 第60版: 時間帯で空・暗さ・灯りを変える（第32版で弱めた幕は、灯りのまわりを明るく残して夜らしく暗く）
  }
  // 奥から手前へ並べる。第25版: 建物（<image>）を DOM の中で動かすとスマホで点滅するので、毎回動かすのは英雄だけにする
  function sortObjs() {
    const y = (e) => (e.__y != null ? e.__y : Number(e.getAttribute('data-y')) || 0);
    const isHero = (e) => e.hasAttribute('data-hero') || e.hasAttribute('data-mira');
    const kids = [...layers.objs.children];
    const cur = kids.filter(e => !isHero(e));
    const statics = cur.slice().sort((a, b) => y(a) - y(b));
    if (statics.some((e, i) => e !== cur[i])) for (const e of statics) layers.objs.appendChild(e);   // 建物どうしは、ずれたときだけ（作ったとき・慰霊碑が増えたとき）
    for (const h of kids.filter(isHero)) {
      const idx = statics.findIndex(st => y(st) > y(h));
      const before = idx < 0 ? null : statics[idx];
      const want = idx < 0 ? statics[statics.length - 1] || null : idx > 0 ? statics[idx - 1] : null;
      let n = h.nextElementSibling; while (n && isHero(n)) n = n.nextElementSibling;
      let p = h.previousElementSibling; while (p && isHero(p)) p = p.previousElementSibling;
      if (n !== before || p !== want) layers.objs.insertBefore(h, before);
    }
  }
  // 第58版: 宿舎（家）には、扉の前で後ろを向いて中へ入る。中にいるあいだは見えず、タップもできない。出るときは前を向いて出てくる
  const ENTER_ACTS = { sleep: 1, 'visit-dorm': 1 };
  const DOOR_T = 0.8, DOOR_STEP = 12;   // 入る・出るのにかかる秒数と、そのあいだに奥へ進む距離
  function stepHero(h, dt) {
    const info = h.info || {};
    if (h.wait > 0) h.wait -= dt;
    // 第60版: 寝る時刻になったら今の作業を切り上げて宿舎へ、起きる時刻になったら出てくる
    if (!info.injured && !info.quarrel && h.wait > 4 && !h.route.length) {
      const sleepy = routine(h) === 'sleep';
      if (sleepy !== (h.dest === 'sleep')) h.wait = rnd(0.5, 4);
    }
    if (!h.route.length && h.tx == null && h.wait <= 0) {
      const sp = spotFor(h, info);
      if (sp && h.inState === 'in' && sp.act === h.dest) h.wait = rnd(14, 26);          // 同じ建物にいるなら、中にいたまま
      else if (sp) { planRoute(h, sp); if (h.inState === 'in') { h.inState = 'out'; h.doorT = 0; } }
      else h.wait = rnd(2, 4);
    }
    if (h.inState === 'enter' || h.inState === 'out') {
      h.doorT += dt;
      if (h.doorT >= DOOR_T) { if (h.inState === 'enter') { h.inState = h.route.length ? 'out' : 'in'; h.doorT = 0; } else h.inState = null; }
    }
    h.moving = false;
    if (h.route.length && !h.inState) {
      const p = h.route[0];
      const dx = p.x - h.x, dy = p.y - h.y, d = Math.hypot(dx, dy);
      const speed = 80;
      if (d < 2) { const done = h.route.shift(); if (done.k) h.node = done.k; if (!h.route.length) arrive(h, info); }
      else { const s = Math.min(d, speed * dt); h.x += dx / d * s; h.y += dy / d * s; h.moving = true; h.arrived = null; if (Math.abs(dx) > 0.5) h.face = dx >= 0 ? 1 : -1; const th = Math.atan2(dy, Math.abs(dx)) * 180 / Math.PI; h.dir = th > 55 ? 'f' : th >= -12 ? '' : th >= -58 ? 'bd' : 'b'; }   // 第44版: 歩く向き
    }
    if (info.quarrel && heroes[info.quarrel]) h.face = heroes[info.quarrel].x >= h.x ? 1 : -1;
    // 生産のポップアップ・訓練の斬撃
    if (!h.moving && h.arrived === 'work') {
      h.popT -= dt;
      if (h.popT <= 0) { h.popT = rnd(4, 7); const w = info.work || (h.id.startsWith('demo') ? 'farm' : null); if (PROD_TEXT[w]) popup(h.x, h.y, PROD_TEXT[w]); }
    }
    if (!h.moving && h.arrived === 'train') { h.slashT = (h.slashT || 0) - dt; if (h.slashT <= 0) { h.slashT = 0.8; slash(h.x, h.y, h.face); } }
    // 手を振る
    if (!h.moving && !info.quarrel && h.arrived !== 'sleep' && (!h.gesture || h.gesture.t <= 0) && chance(dt * 0.12)) {
      const o = Object.values(heroes).find(x => x !== h && x.moving && Math.hypot(x.x - h.x, x.y - h.y) < 70);
      if (o) { h.gesture = { kind: 'wave', t: 2 }; h.face = o.x >= h.x ? 1 : -1; }
    }
    if (h.gesture && h.gesture.t > 0) h.gesture.t -= dt;
    if (h.arrived === 'talk') { h.talkT = (h.talkT || 0) - dt; if (h.talkT <= 0) { h.talkT = rnd(4, 7); say(h.id, 'talk'); } }
    // 見た目（ポーズは前の立体の待機室と同じ）
    const art = SP.isArt && SP.isArt(defId(h.id));
    const ap = (name, fallback) => (art ? name : fallback);
    const ph = h.phase;
    let pose = 'idle' + (Math.floor(t * 1.6 + ph) % 2);
    if (h.moving) { pose = 'walk' + (Math.floor(t * 8 + ph) % 4); if (art && h.dir && SP.artPoses(defId(h.id)).indexOf(h.dir + pose) >= 0) pose = h.dir + pose; }
    else if (h.gesture && h.gesture.t > 0) pose = h.gesture.kind === 'wave' ? ap('wave' + (Math.floor(t * 4) % 2), 'cast') : ap('cheer', 'cast');
    else if (info.quarrel) pose = Math.floor(t * 3) % 2 ? 'atk0' : 'hurt';
    else if (h.arrived === 'train') pose = Math.floor(t * 2.5 + ph) % 2 ? 'atk1' : 'atk0';
    else if (h.arrived === 'work') pose = Math.floor(t * 1.8 + ph) % 2 ? 'atk0' : 'idle0';
    else if (h.arrived === 'sleep') pose = ap('sleep', 'idle1');
    else if (h.arrived === 'eat') pose = ap(Math.floor(t * 0.9 + ph) % 3 === 0 ? 'eat1' : 'eat0', 'idle0');
    else if (h.arrived === 'sit') pose = ap('sit', 'idle0');
    else if (h.arrived === 'mourn') pose = ap('kneel', 'hurt');
    else if (h.arrived === 'talk') pose = ap(Math.floor(t * 1.3 + ph) % 2 ? 'talk1' : 'talk0', 'idle0');
    if (h.inState === 'enter' || h.inState === 'out') {            // 第58版: 戸口で後ろを向いて入る／前を向いて出てくる
      const wk = 'walk' + (Math.floor(t * 8 + ph) % 4), want = (h.inState === 'enter' ? 'b' : 'f') + wk;
      pose = art && SP.artPoses(defId(h.id)).indexOf(want) >= 0 ? want : wk;
    }
    if (h.pose !== pose) {
      h.pose = pose;
      const u = heroUrl(h.id, pose);
      const w = HERO_H * u.w / u.h;
      const img = h.el.querySelector('.ch-img');
      img.setAttribute('href', u.url);
      img.setAttribute('x', (-w / 2).toFixed(1)); img.setAttribute('y', -HERO_H); img.setAttribute('width', w.toFixed(1)); img.setAttribute('height', HERO_H);
    }
    h.el.classList.toggle('sel', !!h.selected);
    // 第58版: 建物の中にいるあいだは見えず、タップもできない（入る・出るときは薄くなりながら奥へ／手前へ）
    const fin = h.inState === 'enter' ? Math.min(1, h.doorT / DOOR_T) : h.inState === 'out' ? 1 - Math.min(1, h.doorT / DOOR_T) : h.inState === 'in' ? 1 : 0;
    h.el.style.display = h.inState === 'in' ? 'none' : '';
    h.el.style.opacity = fin > 0 && fin < 1 ? (1 - fin).toFixed(2) : '';
    h.el.style.pointerEvents = h.inState ? 'none' : '';
    if (h.inState && h.selected) h.selected = false;
    const shake = info.quarrel ? Math.sin(t * 30) * 1.2 : 0;
    h.el.setAttribute('transform', `translate(${(h.x + shake).toFixed(1)},${(h.y - DOOR_STEP * fin).toFixed(1)})`);
    h.el.__y = h.inState ? h.y + 100 : h.y;   // 第58版: 戸口で入る・出るあいだは、建物の絵より手前に描く（戸口は絵の中にあるので、ふつうに並べると建物に隠れる）
    const flip = h.el.querySelector('.ch-flip');
    const fs = h.face < 0 ? 'scale(-1,1)' : '';
    if (flip.__f !== fs) { flip.setAttribute('transform', fs); flip.__f = fs; }
    const ik = info.quarrel ? 'quarrel' : info.proposal ? 'proposal' : info.injured ? 'injured' : (!h.moving && h.arrived ? h.arrived : '');
    setIcon(h, ik === 'work' || ik === 'train' ? '' : ik);
  }
  function arrive(h, info) {
    h.tx = null;
    h.arrived = h.dest;
    if (ENTER_ACTS[h.dest]) { h.inState = 'enter'; h.doorT = 0; }   // 第58版
    h.wait = info.quarrel ? 1 : rnd(6, 12);
    if (['sleep', 'eat', 'talk', 'sit', 'work', 'train'].includes(h.dest)) h.wait = rnd(14, 26);
    const k = { eat: 'eat', train: 'train', work: 'work', sit: 'rest', sleep: 'night' }[h.dest];
    if (k && chance(h.dest === 'sleep' ? 0.35 : 0.3)) say(h.id, k);
    if (h.dest === 'talk') h.talkT = rnd(1, 3);
    if (h.dest === 'talk' && h.partner && heroes[h.partner]) h.face = heroes[h.partner].x >= h.x ? 1 : -1;
    if (h.dest === 'visit-dock' || h.dest === 'visit-gate') h.face = 1;
  }

  // ---------- 外から使う ----------
  const Room = {
    mount(el, options) {
      opts = options;
      if (svg && container === el && svg.isConnected) { sync(); applyCam(); this.start(); return; }
      container = el;
      container.classList.add('bm-wrap');
      heroes = {}; levels = {}; sync.done = false; fallenShown = false;
      build();
      Room.resetView();
      sync();
      this.start();
      if (!Room._resizeBound) { Room._resizeBound = true; root.addEventListener('resize', () => applyCam()); }
    },
    start() {
      if (running) return;
      running = true; last = 0;
      raf = requestAnimationFrame(frame);
      if (root.Sound) root.Sound.ambient('room', () => nightLevel());
    },
    stop() { running = false; cancelAnimationFrame(raf); if (root.Sound) root.Sound.ambient(null); },
    refresh() { if (opts && svg) sync(); },
    resize() { applyCam(); },
    is2D() { return true; },
    setView2D() { /* 第19版: 待機所はいつも2Dのマップ */ },
    setTime(hour, keep) { hourOverride = hour; for (const h of Object.values(heroes)) { if (keep) { h.wait = 0; continue; } h.route = []; h.tx = null; h.wait = 0; h.arrived = null; h.inState = null; h.doorT = 0; }   // 第58版: keep なら、今いる場所から次へ（建物の中の英雄は出てくる）
      frame.nightT = 0; },
    /** 塔から帰ってきた: 編成の英雄は時空の隙間の前に現れ（勝てば喜ぶ）、ほかの英雄は手を振って迎える */
    welcomeBack(partyIds, win) {
      Object.values(heroes).forEach((h, i) => {
        if (partyIds.includes(h.id)) {
          h.x = N.R[0] + (i % 3 - 1) * 30; h.y = N.R[1] + 20 + Math.floor(i / 3) * 18; h.node = 'R'; h.route = []; h.tx = null; h.arrived = null; h.wait = 3;
          h.inState = null; h.doorT = 0; h.dest = null; h.moving = false;   // 第62版: 宿舎の中にいたまま塔へ行った英雄は、戻っても「中」のままで見えなかった
          h.gesture = win ? { kind: 'cheer', t: 2.5 } : null;
          setTimeout(() => say(h.id, win ? 'victory' : 'defeat', true), 400 + i * 500);
        } else { h.gesture = { kind: 'wave', t: 2.5 }; }
      });
    },
    say(id, key) { return say(id, key, true); },
    bubbleCount() { return bubbles.length; },
    clearSelection() { for (const h of Object.values(heroes)) h.selected = false; },
    zoom(f) { zoomAt(1 / f); },          // f < 1 で寄る（前の立体の画面と同じ向き）
    rotate() { /* 回さない */ },
    resetView() { cam.z = 1; const v = viewSize(); cam.x = v.w > 1600 ? 1240 : 1450; cam.y = -pads(v).top + v.h / 2; applyCam(); },
    follow(id) { const h = heroes[id]; if (h) { cam.z = Math.max(cam.z, 2.2); cam.x = h.x; cam.y = h.y - 20; applyCam(); } },
    focus(key) { const p = PLOTS[key]; if (p) { cam.z = Math.max(cam.z, 2); cam.x = p.x; cam.y = p.y - 30; applyCam(); } },
    /** 確認用: 全施設を同じレベルで見る（保存はしない。null で元に戻す） */
    previewLevels(lv) { previewLv = lv; sync(); },
    /** 確認用: 見本の英雄（戦士・魔導士・弓使い・僧侶）を歩かせる（保存はしない） */
    setDemo(on) { demo = !!on; sync(); },
    // テスト用
    camInfo() { return { x: cam.x, y: cam.y, z: cam.z }; },
    debug() { return Object.values(heroes).map(h => ({ id: h.id, x: Math.round(h.x), y: Math.round(h.y), act: h.act, moving: h.moving, arrived: h.arrived || null, dest: h.dest || null, inState: h.inState || null, pose: h.pose || null })); },
    /** テスト用: 英雄の画面の位置（隠れていれば、寄ってそこを真ん中に） */
    screenPos(id) {
      const h = heroes[id];
      if (!h) return null;
      const q = { x: h.x, y: h.y - HERO_H * 0.45 };
      const sp = toScreen(q.x, q.y), hit = document.elementFromPoint(sp.x, sp.y);
      if (!hit || !hit.closest || hit.closest('[data-hero]') !== h.el) { cam.z = Math.max(cam.z, 2); cam.x = q.x; cam.y = q.y; applyCam(); }
      return toScreen(q.x, q.y);
    },
    /** テスト用: 施設の画面の位置（見えていなければ、そこへ視点を動かす） */
    plotPos(key) {
      const ar = AREAS[key];
      const p = key === 'memorial' ? MEMORIAL : ar && (key === 'rift' || key === 'plaza' || (levels[key] || 0) > 0) ? { x: ar[0], y: ar[1] } : PLOTS[key];
      if (!p) return null;
      const F = FAC[key] && (levels[key] || 0) > 0 ? foot(key, levels[key]) : null;
      const q = { x: p.x, y: p.y - (key === 'memorial' ? 30 : F ? F.dy * 0.4 : ar ? 0 : 20) };
      const r = container.getBoundingClientRect(), sp = toScreen(q.x, q.y);
      const hit = document.elementFromPoint(sp.x, sp.y);
      if (!hit || !svg.contains(hit) || sp.y > r.bottom - r.height * 0.2 || sp.x < r.left + 20 || sp.x > r.right - 60) { cam.z = Math.max(cam.z, 2); cam.x = q.x; cam.y = q.y; applyCam(); }   // 上の表示などに隠れていれば、寄ってそこを真ん中に
      return toScreen(q.x, q.y);
    },
    levels() { return Object.assign({}, levels); },
    /** 第60版: 今の時間帯（表示用の文字・空の色など） */
    clockText() { return clockText(); },
    timeInfo() { const h = clockHour(); return Object.assign({ hour: h, phase: phaseOf(h).key, gameHourMs: GAME_HOUR_MS }, skyAt(h)); },
    /** 第60版: その英雄が今寝る時間か（テスト用） */
    sleepTime(id) { return routine({ id }) === 'sleep'; },
    PLOTS, N, EDGES, AREAS,
  };
  root.Room = Room;
})(window);
