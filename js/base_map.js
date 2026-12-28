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
  function phaseOf(h) { return h >= 5 && h < 10 ? { key: 'morning', name: '朝' } : h >= 10 && h < 16.5 ? { key: 'day', name: '昼' } : h >= 16.5 && h < 19 ? { key: 'evening', name: '夕方' } : { key: 'night', name: '夜' }; }
  function clockText() { const h = clockHour(), p = phaseOf(h), m = Math.floor(((h % 1) + 1) % 1 * 60 + 1e-6); return p.name + ' ' + Math.floor(h) + ':' + String(m).padStart(2, '0'); }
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
  let lastSky = null;
  function applyTime() {
    if (!container || !layers.night) return;
    const s = skyAt(clockHour());
    container.style.setProperty('--sky-top', s.top);
    container.style.setProperty('--sky-bottom', s.bottom);
    container.style.setProperty('--stars', s.stars.toFixed(2));
    const dark = s.dark > 0.01;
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
    const h = t && t.closest && t.closest('[data-hero]');
    if (h) return { hero: h.getAttribute('data-hero') };
    const k = t && t.closest && t.closest('[data-key]');
    if (k) return { key: k.getAttribute('data-key') };
    return null;
  }
  function onTap(hit) {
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
    makeLife();                                        // 第67版: 雲の影・滝・煙と火花・鳥と蛍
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
    if (!u) { u = { url: c.toDataURL(), w: c.width, h: c.height, fit: c.fit || 1, im: new Image() }; u.im.src = u.url; urlCache.set(c, u); }
    return u;
  }
  // 第105版: 訓練の 1 回（秒とコマ）。構えてため、すばやく振って戻る。slash のコマで斬撃を出す
  const TRAIN = [[.2, 'atk_0'], [.12, 'atk_1'], [.24, 'atk_2'], [.05, 'atk_3'], [.2, 'atk_4'], [.12, 'atk_5'], [.12, 'atk_6'], [.15, 'atk_7'], [.3, 'idle_0']];
  const TRAIN_T = TRAIN.reduce((a, q) => a + q[0], 0), TRAIN_HIT = 0.56;
  function trainPose(e) { for (const q of TRAIN) { if (e < q[0]) return q[1]; e -= q[0]; } return 'idle_0'; }
  function demoLine(id) { return ['……訓練の時間だ。', '魔力の流れが、きれい。', '風が気持ちいいね。', '今日もみんな無事でありますように。'][Number(id.slice(4)) % 4]; }
  function makeHero(id) {
    const e = mk('g', { class: 'bm-hero bm-obj', 'data-hero': id }, layers.objs);
    e.innerHTML = `<ellipse class="ch-shadow" cx="0" cy="0" rx="13" ry="4.5" fill="rgba(0,0,0,.3)"/><g class="ch-flip"><image class="ch-img" preserveAspectRatio="none"/></g><g class="ch-icon"></g><rect class="ch-hit" x="${-HERO_H / 2}" y="${-HERO_H}" width="${HERO_H}" height="${HERO_H}" fill="transparent"/>`;
    const n = plazaSpot({ id });
    const h = { id, el: e, x: n.x, y: n.y, node: 'P', route: [], act: 'wander', dest: null, wait: rnd(0, 2), face: 1, moving: false, arrived: null, iconKey: '', popT: rnd(3, 6), phase: Math.random() * 4 };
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
  // ---------- 第104版: 英雄同士が重ならないようにする ----------
  const ROOM_X = 32, ROOM_Y = 56;                      // 立っている 2 人のあいだ（横か縦のどちらかが、これだけ離れていればよい）
  // 第109版: 座る所。ベンチの正面を向き、腰が座面に来る位置（dir: f = 手前向き・r = 横向き、face = 左右の向き）。噴水のまわりの小さいベンチにも座る
  const SEATS = [[1455, 916, 'f', 1], [1586, 923, 'f', -1], [1313, 1003, 'r', 1], [1553, 1056, 'f', 1], [1471, 1066, 'f', -1]].map(([x, y, dir, face]) => ({ x, y, dir, face }));
  const clash = (ax, ay, bx, by) => Math.abs(ax - bx) < ROOM_X && Math.abs(ay - by) < ROOM_Y;
  const inside = (o) => o.bornT > 0 || o.inState === 'in' || o.inState === 'enter' || (!!ENTER_ACTS[o.dest] && !o.inState);
  /** (x, y) に、ほかの英雄がいない（向かってもいない）か */
  const isFree = (h, x, y) => !Object.values(heroes).some(o => o !== h && !inside(o) && clash(x, y, o.tx != null ? o.tx : o.x, o.ty != null ? o.ty : o.y));
  const seatFor = (h) => SEATS.find(s => Math.abs(s.x - h.x) < 2 && Math.abs(s.y - h.y) < 2 && isFree(h, s.x, s.y)) || SEATS.filter(s => isFree(h, s.x, s.y)).sort(() => Math.random() - 0.5)[0] || null;
  /** 座る・食べる所（ベンチが空いていなければ広場に立つ） */
  function seatSpot(h, act) { const b = seatFor(h); return b ? { x: b.x, y: b.y, act, node: 'P', seat: b } : Object.assign(plazaSpot(h), { act: 'plaza', node: 'P' }); }
  /** 宿舎の戸口（act: sleep 寝る・dorm-eat 食卓で食べる・dorm-rest くつろぐ・visit-dorm のぞく） */
  function dormSpot(act) { const d = dormDoor(); return { x: d.x + rnd(-3, 3), y: d.y, act, node: 'DM' }; }
  /** 第110版: 鍛冶場の入り口（act: smith 鍛冶をする・visit-armory 見学する） */
  function armorySpot(act) { const d = armoryDoor(); return { x: d.x + rnd(-3, 3), y: d.y, act, node: 'A' }; }
  /** 第111版: 錬金場・倉庫の入り口 */
  function roomSpot(key, act) { const d = roomDoor(key); return { x: d.x + rnd(-3, 3), y: d.y, act: act || 'visit-' + key, node: NODE_OF[key] }; }
  const DORM_TABLE = 4;      // 食卓の席の数
  /** 広場の空いている所（真ん中の噴水はよける） */
  function plazaSpot(h) {
    let p = null;
    for (let i = 0; i < 40; i++) { const a = rnd(0, Math.PI * 2), r = rnd(0.62, 1); p = { x: PLAZA.x + Math.cos(a) * 150 * r, y: PLAZA.y + 10 + Math.sin(a) * 80 * r }; if (isFree(h, p.x, p.y)) return p; }
    return p;
  }
  function spotFor(h, info) {
    let sp = spotOf(h, info);
    if (!sp || info.quarrel || ENTER_ACTS[sp.act]) return sp;
    for (let i = 0; i < 12 && !isFree(h, sp.x, sp.y); i++) sp = spotOf(h, info);
    if (ENTER_ACTS[sp.act] || isFree(h, sp.x, sp.y)) return sp;
    for (let i = 1; i <= 4; i++) for (const s of [1, -1]) if (isFree(h, sp.x + s * i * (ROOM_X + 2), sp.y)) return Object.assign(sp, { x: sp.x + s * i * (ROOM_X + 2) });
    return Object.assign(sp, plazaSpot(h), { node: 'P', act: sp.act === 'work' ? 'plaza' : sp.act });
  }
  /** 前を行く英雄（同じ向き・戸口の順番待ち）に近づきすぎたら、少し待つ。長くは待たない */
  function mustWait(h, ux, uy, dt) {
    const near = Object.values(heroes).some(o => {
      if (o === h || o.inState === 'in' || o.el.style.display === 'none') return false;
      const dx = o.x - h.x, dy = o.y - h.y;
      if (Math.abs(dx) >= ROOM_X || Math.abs(dy) >= ROOM_Y * 0.75) return false;
      if (o.inState) return dx * ux + dy * uy > 0;                                     // 戸口で入る・出る人
      if (!o.route.length || !(o.ux * ux + o.uy * uy > 0.3)) return false;               // すれ違いと、立っている人は、よけて通る
      const f = dx * ux + dy * uy; return f > 1 || (Math.abs(f) <= 1 && o.id < h.id);
    });
    if (!near) { h.hold = Math.max(0, (h.hold || 0) - dt * 2); return false; }
    h.hold = (h.hold || 0) + dt; if (h.hold > 6) h.hold = -3;
    return h.hold > 0;
  }
  /** 立っている 2 人が重なっていたら、片方が別の所へ移る */
  function keepApart() {
    const L = Object.values(heroes).filter(o => !o.moving && !o.route.length && !o.inState);
    for (let i = 0; i < L.length; i++) for (let k = i + 1; k < L.length; k++) {
      if (!clash(L[i].x, L[i].y, L[k].x, L[k].y)) continue;
      const m = [L[k], L[i]].find(o => !(o.info && o.info.quarrel)); if (m && m.wait > 0.2) m.wait = 0.1;
    }
  }
  function spotOf(h, info) {
    const ids = Object.keys(heroes);
    if (info.quarrel && heroes[info.quarrel]) { const o = heroes[info.quarrel]; return { x: (h.x + o.x) / 2 + (h.x < o.x || (h.x === o.x && h.id < o.id) ? -18 : 18), y: (h.y + o.y) / 2, act: 'quarrel', node: nearestNode(o.x, o.y) }; }
    const r = routine(h);
    const P = PLOTS;
    if (r === 'sleep' && !info.injured) return dormSpot('sleep');   // 第56版: 宿舎の戸口まで歩いて、中へ入って寝る（第58版: 絵の扉の前）
    if (info.injured) return built('dorm') ? dormSpot('dorm-heal') : Object.assign(plazaSpot(h), { act: 'plaza', node: 'P' });      // 第110版: けがのあいだは、宿舎のベッドで休む
    if (r === 'meal') {                                       // 第109版: 食事は、宿舎の食卓か広場のベンチ
      const n = Object.values(heroes).filter(o => o !== h && o.dest === 'dorm-eat').length;
      return built('dorm') && n < DORM_TABLE && (h.dest === 'dorm-eat' || chance(0.6) || !seatFor(h)) ? dormSpot('dorm-eat') : seatSpot(h, 'eat');
    }
    if (info.activity === 'social') {
      const mate = ids.find(id => id !== h.id && heroes[id].info && heroes[id].info.activity === 'social' && (!heroes[id].partner || heroes[id].partner === h.id));
      if (mate) { h.partner = mate; heroes[mate].partner = h.id; const o = heroes[mate]; const ox = o.tx != null ? o.tx : o.x, oy = o.ty != null ? o.ty : o.y; const sd = h.x < ox ? -1 : 1, s = isFree(h, ox + sd * 34, oy + 4) ? sd : -sd; return { x: ox + s * 34, y: oy + 4, act: 'talk', node: 'P' }; }
      return seatSpot(h, 'sit');
    }
    if (info.activity === 'work' && info.work && built(info.work)) {
      const w = P[info.work];
      if (info.work === 'farm') return { x: w.x + rnd(-170, 150), y: w.y + rnd(-90, 80), act: 'work', node: 'FA' };
      if (info.work === 'lumber') return { x: w.x + rnd(-90, 80), y: w.y + rnd(20, 70), act: 'work', node: 'L' };
      if (info.work === 'mine') return !h.id.startsWith('demo') ? roomSpot('mine', 'mine-work') : { x: w.x + rnd(-150, 120), y: w.y + rnd(20, 110), act: 'work', node: 'MI' };   // 第112版: 坑道の中で働く（中の画面 js/mine_room.js で見える）
      if (info.work === 'armory') return h.id.startsWith('demo') ? { x: w.x + rnd(-60, 60), y: w.y + rnd(84, 104), act: 'work', node: 'A' } : armorySpot('smith');   // 第110版: 鍛冶場の中で働く（中の画面 js/smithy.js で見える）
    }
    if (info.activity === 'train' && built('training')) return { x: P.training.x + rnd(-140, 140), y: P.training.y + rnd(-60, 60), act: 'train', node: 'TR' };
    if (info.activity === 'rest') { if (chance(0.5) || !built('dorm')) return seatSpot(h, 'sit'); return dormSpot('dorm-rest'); }
    // ふだん: 建っている施設をのぞいて回る
    if (hostKey && h.inState === 'in' && ENTER_ACTS[h.arrived || h.dest] === hostKey && chance(0.8)) return roomSpot(hostKey);      // 第111版: 中の画面を見ているあいだは、しばらく残る
    const opts2 = [['plaza', 3]];
    for (const k of ['armory', 'alchemy', 'storage', 'dock', 'gate', 'training', 'farm', 'lumber', 'mine', 'dorm']) if (built(k)) opts2.push([k, 1]);
    opts2.push(['rift', 1]);
    if (fallenShown) opts2.push(['memorial', 1]);
    const tot = opts2.reduce((a, b) => a + b[1], 0);
    let pick = Math.random() * tot, key = 'plaza';
    for (const [k, w] of opts2) { pick -= w; if (pick <= 0) { key = k; break; } }
    const nd = N[NODE_OF[key]];
    if (key === 'plaza') { return Object.assign(plazaSpot(h), { act: 'plaza', node: 'P' }); }
    if (key === 'memorial') return { x: MEMORIAL.x, y: MEMORIAL.y + 12, act: 'mourn', node: 'M' };
    if (key === 'gate') return { x: N.G[0] + rnd(-40, 30), y: N.G[1] + rnd(0, 20), act: 'visit-gate', node: 'G' };
    if (key === 'dock') return { x: N.DK[0] + rnd(-50, 40), y: N.DK[1] + rnd(-10, 10), act: 'visit-dock', node: 'DK' };
    if (key === 'training') return { x: PLOTS.training.x + rnd(-140, 140), y: PLOTS.training.y + rnd(-60, 60), act: 'train', node: 'TR' };
    if (key === 'farm' || key === 'lumber') return Object.assign(spotFor(h, { activity: 'work', work: key }), {});
    if (key === 'dorm') return dormSpot('visit-dorm');   // 第58版: 家に入る
    if (key === 'armory') return armorySpot('visit-armory');   // 第110版: 鍛冶場の中を見学する
    if (key === 'alchemy' || key === 'storage' || key === 'mine') return roomSpot(key);   // 第111版: 中へ入って手伝う
    return { x: nd[0] + rnd(-36, 36), y: nd[1] + rnd(-4, 8), act: 'visit-' + key, node: NODE_OF[key] };
  }
  function planRoute(h, sp) {
    const from = h.node && N[h.node] ? h.node : nearestNode(h.x, h.y);     // 第48版: 最後に通った点から歩き出す
    const nodes = routeTo(from, sp.node || nearestNode(sp.x, sp.y));
    h.route = nodes.map((k, i) => { const a = N[nodes[Math.max(0, i - 1)]], b = N[nodes[Math.min(nodes.length - 1, i + 1)]], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { x: N[k][0] - (b[1] - a[1]) / L * 13 + rnd(-3, 3), y: N[k][1] + (b[0] - a[0]) / L * 9 + rnd(-2, 2), k }; });      // 第104版: 右側を歩く（すれ違うときに重なりにくい）
    if (h.route.length && Math.hypot(h.route[0].x - h.x, h.route[0].y - h.y) < 30) h.route.shift();
    h.route.push({ x: sp.x, y: sp.y });
    h.dest = sp.act; h.tx = sp.x; h.ty = sp.y; h.seat = sp.seat || null;
  }

  const ICONS = { proposal: ['!', '#ffd040'], quarrel: ['怒', '#ff5a5a'], injured: ['傷', '#ff8a8a'], hungry: ['腹', '#ffb070'], sleep: ['Z', '#a8c8ff'], rest: ['…', '#ffffff'], plaza: ['♪', '#ffffff'], sit: ['♪', '#ffffff'], talk: ['…', '#ffffff'], eat: ['♪', '#ffe0a0'],
    'visit-armory': ['鍛', '#e8e8f0'], 'visit-alchemy': ['薬', '#8affc8'], 'visit-storage': ['荷', '#f0d8a8'], 'visit-mine': ['掘', '#a8dcff'], 'visit-dock': ['船', '#ffffff'], 'visit-gate': ['門', '#ffe08a'], 'visit-rift': ['？', '#d8b8ff'], 'visit-dorm': ['宿', '#ffffff'], mourn: ['…', '#c8d0e0'] };
  function setIcon(h, key) {
    if (h.iconKey === key) return;
    h.iconKey = key;
    const ic = h.el.querySelector('.ch-icon');
    const spec = ICONS[key];
    ic.innerHTML = spec ? `<g class="ch-pop"><ellipse cx="0" cy="-74" rx="11" ry="10" fill="rgba(20,22,30,.78)" stroke="#fff" stroke-width="1.2"/><path d="M-3,-65 L0,-60 L3,-65 Z" fill="rgba(20,22,30,.78)"/><text x="0" y="-70" text-anchor="middle" font-size="12" font-weight="800" fill="${spec[1]}">${spec[0]}</text></g>` : '';
  }
  const PROD_TEXT = { farm: '+食料', lumber: '+木材', mine: '+鉱石', armory: '鍛冶' };
  function popup(x, y, text, color) {
    const e = mk('text', { class: 'bm-popup', x: x.toFixed(0), y: (y - 70).toFixed(0), 'text-anchor': 'middle', fill: color || '#fff8d0' }, layers.fx);
    e.textContent = text;
    setTimeout(() => e.remove(), 1500);
  }
  function slash(x, y, face) {
    const e = mk('path', { class: 'bm-slash', d: `M${x + 10 * face},${y - 44} Q${x + 34 * face},${y - 30} ${x + 14 * face},${y - 6}`, fill: 'none', stroke: '#ffffff', 'stroke-width': 3.5, 'stroke-linecap': 'round' }, layers.fx);
    setTimeout(() => e.remove(), 400);
  }

  // ---------- 第67版: 待機室の動き（雲の影・滝・煙と火花・昼の鳥と夜の蛍）。島の絵は 1 枚の止まった絵なので、その上に重ねて動かす ----------
  // 滝: [中心 x, 落ち始めの y, 幅, 長さ]（island.webp の上で測った）
  const FALLS = [[213, 1045, 22, 320], [882, 1006, 20, 230], [938, 1019, 24, 450], [1840, 1019, 20, 380], [2077, 874, 40, 440], [2236, 811, 22, 380]];
  // 煙突: 施設の絵の左上からの位置（Lv1〜5）。鍛冶場の Lv1 はたき火
  const CHIMNEY = { armory: [[[70, 86]], [[82, 12]], [[74, 12]], [[87, 12], [113, 8]], [[109, 16], [150, 44]]], dorm: [[], [[66, 12]], [[69, 12]], [], [[103, 20], [211, 40]]] };
  // 蛍の集まる草むら・木立: [x, y, 半径]
  const GLADES = [[640, 610, 170], [470, 880, 190], [1120, 420, 230], [1560, 800, 140], [1020, 1010, 150], [1290, 1260, 190], [1760, 470, 150], [2060, 600, 120], [1500, 380, 150]];
  // 雲の影が流れるのは島の地面の上だけ（だいたいの形）
  const GROUND = '284,760 365,598 620,470 897,340 1187,205 1348,139 1719,139 1897,211 2050,400 2290,560 2348,727 2316,953 2290,1060 1800,1250 1500,1460 900,1380 300,1220';
  const WIND = 16;                                     // 風の速さ（マップの単位/秒・右へ）
  const calm = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let life = null;
  // 第73版: スマホ（指で触る画面）では 30 fps で描く（1 フレームおきに休む）。動きの速さは経過時間で決まるので変わらない。滝の筋も CSS ではなく、この 30 fps の中で動かす
  const SLOW = !!(root.matchMedia && root.matchMedia('(pointer: coarse)').matches);
  function makeLife() {
    life = null;
    if (calm) return;                                  // 動きを減らす設定のときは、何も足さない
    const defs = '<defs>'
      + '<radialGradient id="lfShade"><stop offset="0" stop-color="#14202e" stop-opacity=".42"/><stop offset=".55" stop-color="#14202e" stop-opacity=".3"/><stop offset="1" stop-color="#14202e" stop-opacity="0"/></radialGradient>'
      + '<radialGradient id="lfSmoke"><stop offset="0" stop-color="#e6e2da" stop-opacity=".85"/><stop offset="1" stop-color="#e6e2da" stop-opacity="0"/></radialGradient>'
      + '<radialGradient id="lfGlow"><stop offset="0" stop-color="#f4ffb0" stop-opacity=".9"/><stop offset=".35" stop-color="#c8ff6a" stop-opacity=".35"/><stop offset="1" stop-color="#c8ff6a" stop-opacity="0"/></radialGradient>'
      + '<linearGradient id="lfFallG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset=".7" stop-color="#fff" stop-opacity=".7"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>'
      + '<mask id="lfFallM" maskContentUnits="objectBoundingBox"><rect width="1" height="1" fill="url(#lfFallG)"/></mask>'
      + '<clipPath id="lfGround"><polygon points="' + GROUND + '"/></clipPath>'
      + '</defs>';
    // 滝（島の絵のすぐ上・夜の暗さの幕の下）
    const low = mk('g', { class: 'bm-life-low', 'pointer-events': 'none' });
    svg.insertBefore(low, svg.querySelector('.bm-areas'));
    let h = defs;
    for (const [cx, y0, w, len] of FALLS) {
      h += '<g mask="url(#lfFallM)">';
      const n = Math.max(3, Math.round(w / 8));   // 第73版: 筋を半分に（筋ごとの動きはスマホで重い）
      for (let i = 0; i < n; i++) {
        const x = (cx - w / 2 + (i + 0.5) * w / n + rnd(-1.5, 1.5)).toFixed(1), dash = rnd(10, 26);
        h += `<line class="bm-fall" x1="${x}" y1="${y0}" x2="${x}" y2="${y0 + len}" stroke="#fff" stroke-width="${rnd(1.4, 3.2).toFixed(1)}" stroke-opacity="${rnd(0.28, 0.6).toFixed(2)}" stroke-dasharray="${dash.toFixed(0)} ${(48 - dash).toFixed(0)}" style="animation-duration:${rnd(0.55, 0.95).toFixed(2)}s;animation-delay:-${rnd(0, 1).toFixed(2)}s"/>`;
      }
      h += '</g>';
    }
    low.innerHTML = h;
    const falls = [];
    if (SLOW) for (const e of low.querySelectorAll('.bm-fall')) { falls.push({ e, v: 96 / parseFloat(e.style.animationDuration), o: 96 * parseFloat(e.style.animationDelay) / parseFloat(e.style.animationDuration) }); e.style.animation = 'none'; }
    // 雲の影と煙（建物と英雄の上・夜の暗さの幕の下）
    const mid = mk('g', { class: 'bm-life-mid', 'pointer-events': 'none' });
    svg.insertBefore(mid, layers.grade);
    const shadeG = mk('g', { 'clip-path': 'url(#lfGround)' }, mid);
    const shades = [];
    for (let i = 0; i < 3; i++) {
      const e = mk('ellipse', { rx: rnd(360, 520).toFixed(0), ry: rnd(150, 220).toFixed(0), fill: 'url(#lfShade)' }, shadeG);
      shades.push({ e, x: rnd(-300, W), y: rnd(250, 1250), v: WIND * rnd(0.85, 1.25) });
    }
    const smokeG = mk('g', {}, mid);
    // 火花・鳥・蛍（いちばん上。夜は暗さの幕の上で光る）
    const top = mk('g', { class: 'bm-life-top', 'pointer-events': 'none' }, layers.fx);
    const sparkG = mk('g', {}, top), birdG = mk('g', {}, top), flyG = mk('g', {}, top);
    const flies = [];
    for (let i = 0; i < 28; i++) {
      const [gx, gy, r] = GLADES[i % GLADES.length];
      const e = mk('g', {}, flyG);
      e.innerHTML = '<circle r="18" fill="url(#lfGlow)"/><circle r="3" fill="#f6ffc4"/>';
      flies.push({ e, gx: gx + rnd(-r, r) * 0.6, gy: gy + rnd(-r, r) * 0.35, r: r * 0.5, ph: rnd(0, 6.3), sp: rnd(0.15, 0.35), bl: rnd(1.2, 2.6) });
    }
    life = { falls, shades, smokeG, smokes: [], smokeT: {}, sparkG, sparks: [], birdG, flocks: [], birdT: rnd(3, 8), flyG, flies, nightV: -1 };
  }
  /** 煙突の位置（マップの座標）。建っていなければ空 */
  function chimneys(key) {
    const lv = levels[key] || 0;
    if (!lv || !CHIMNEY[key]) return [];
    const F = foot(key, lv), p = PLOTS[key];
    return CHIMNEY[key][lv - 1].map(([cx, cy]) => ({ x: p.x - F.w / 2 + cx, y: p.y - F.dy + cy }));
  }
  function puff(x, y, big) {
    const L = life;
    if (L.smokes.length > 40) return;
    const e = mk('circle', { r: '6', fill: 'url(#lfSmoke)' }, L.smokeG);
    L.smokes.push({ e, x, y, t: 0, life: rnd(3, 4.2), r0: big ? 7 : 5, r1: big ? 30 : 22, rise: rnd(70, 110), sway: rnd(0, 6.3) });
  }
  function spark(x, y) {
    const L = life;
    if (L.sparks.length > 60) return;
    const e = mk('circle', { r: rnd(1, 1.9).toFixed(1), fill: chance(0.5) ? '#ffd36a' : '#ff9a3c' }, L.sparkG);
    L.sparks.push({ e, x, y, vx: rnd(-55, 55), vy: rnd(-120, -60), t: 0, life: rnd(0.35, 0.7) });
  }
  function stepLife(dt) {
    const L = life;
    if (!L) return;
    const night = nightLevel(), day = 1 - night;
    for (const f of L.falls) f.e.setAttribute('stroke-dashoffset', ((f.o - f.v * t) % 96).toFixed(1));   // 第73版: スマホの滝の筋
    // 雲の影（夜は消える）
    for (const c of L.shades) {
      c.x += c.v * dt;
      if (c.x > W + 600) { c.x = -600; c.y = rnd(250, 1250); }
      c.e.setAttribute('cx', c.x.toFixed(0)); c.e.setAttribute('cy', c.y.toFixed(0));
    }
    if (Math.abs(L.shadeV - day) > 0.01 || L.shadeV == null) { L.shadeV = day; for (const c of L.shades) c.e.setAttribute('opacity', day.toFixed(2)); }
    // 煙: 鍛冶場はいつも（鍛冶をしている英雄がいると多く）、宿舎は朝と夕方（ご飯の支度）
    const hr = clockHour();
    const smiths = Object.values(heroes).filter(x => x.inState === 'in' && x.arrived === 'smith');
    const src = [['armory', smiths.length ? 0.45 : 0.9, smiths.length > 0]];
    if ((hr >= 6 && hr < 9) || (hr >= 17 && hr < 20.5)) src.push(['dorm', 1.1, false]);
    for (const [key, every, big] of src) {
      L.smokeT[key] = (L.smokeT[key] || rnd(0, every)) - dt;
      if (L.smokeT[key] > 0) continue;
      L.smokeT[key] = every * rnd(0.8, 1.25);
      for (const c of chimneys(key)) puff(c.x + rnd(-2, 2), c.y, big);
    }
    for (const p of L.smokes.slice()) {
      p.t += dt;
      const u = p.t / p.life;
      if (u >= 1) { p.e.remove(); L.smokes.splice(L.smokes.indexOf(p), 1); continue; }
      const x = p.x + WIND * 0.9 * p.t + Math.sin(p.t * 1.3 + p.sway) * 4, y = p.y - p.rise * Math.sqrt(u) * p.life / 3.5;
      p.e.setAttribute('cx', x.toFixed(1)); p.e.setAttribute('cy', y.toFixed(1));
      p.e.setAttribute('r', (p.r0 + (p.r1 - p.r0) * u).toFixed(1));
      p.e.setAttribute('opacity', (Math.min(1, u * 6) * (1 - u) * 0.75).toFixed(2));
    }
    // 火花: 鍛冶をしている英雄がいると、入り口からときどき散る
    for (const hh of smiths) {
      hh.sparkT = (hh.sparkT || 0) - dt;
      if (hh.sparkT <= 0) { hh.sparkT = rnd(0.5, 1.1); const n = 3 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) spark(hh.x, hh.y - 22); }
      hh.popT -= dt; if (hh.popT <= 0) { hh.popT = rnd(4, 7); popup(hh.x, hh.y, PROD_TEXT.armory); }
    }
    for (const hh of Object.values(heroes)) if (hh.inState === 'in' && hh.arrived === 'mine-work') { hh.popT -= dt; if (hh.popT <= 0) { hh.popT = rnd(4, 7); popup(hh.x, hh.y, PROD_TEXT.mine); } }      // 第112版: 坑道の中で掘っている
    for (const p of L.sparks.slice()) {
      p.t += dt;
      if (p.t >= p.life) { p.e.remove(); L.sparks.splice(L.sparks.indexOf(p), 1); continue; }
      p.vy += 320 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      p.e.setAttribute('cx', p.x.toFixed(1)); p.e.setAttribute('cy', p.y.toFixed(1));
      p.e.setAttribute('opacity', (1 - p.t / p.life).toFixed(2));
    }
    // 昼の鳥: ときどき群れが横切る
    if (day > 0.6) {
      L.birdT -= dt;
      if (L.birdT <= 0 && L.flocks.length < 2) {
        L.birdT = rnd(12, 26);
        const dir = chance(0.5) ? 1 : -1, n = 3 + Math.floor(Math.random() * 4), y0 = rnd(140, 900), v = rnd(110, 150);
        const g = mk('g', {}, L.birdG), birds = [];
        for (let i = 0; i < n; i++) {
          const k = Math.ceil(i / 2) * (i % 2 ? 1 : -1);
          // 白い鳥（濃い縁どりで絵の線にまぎれない）と、地面に落ちる影
          const D = 'M-20 0 Q-9 -11 0 0 Q9 -11 20 0';
          const e = mk('g', {}, g);
          const sh = mk('path', { d: D, fill: 'none', stroke: '#16202c', 'stroke-opacity': '.28', 'stroke-width': '4', 'stroke-linecap': 'round' }, e);
          const w = mk('g', {}, e);
          mk('path', { d: D, fill: 'none', stroke: '#26303c', 'stroke-width': '6', 'stroke-linecap': 'round' }, w);
          mk('path', { d: D, fill: 'none', stroke: '#f6f2e8', 'stroke-width': '3', 'stroke-linecap': 'round' }, w);
          birds.push({ e, sh, w, dx: -Math.abs(k) * 44 * dir, dy: k * 26, ph: rnd(0, 6.3), fl: rnd(6, 8) });
        }
        L.flocks.push({ g, birds, x: dir > 0 ? -150 : W + 150, y: y0, dir, v, t: 0 });
      }
    }
    for (const fl of L.flocks.slice()) {
      fl.t += dt; fl.x += fl.dir * fl.v * dt;
      if (fl.x < -300 || fl.x > W + 300) { fl.g.remove(); L.flocks.splice(L.flocks.indexOf(fl), 1); continue; }
      for (const b of fl.birds) {
        const flap = Math.sin(fl.t * b.fl + b.ph);
        const s = `scale(${fl.dir},${flap.toFixed(2)})`;
        b.e.setAttribute('transform', `translate(${(fl.x + b.dx).toFixed(1)},${(fl.y + b.dy + Math.sin(fl.t * 1.7 + b.ph) * 6).toFixed(1)})`);
        b.w.setAttribute('transform', s);
        b.sh.setAttribute('transform', `translate(${(-40 * fl.dir).toFixed(0)},90) ${s}`);
      }
      fl.g.setAttribute('opacity', Math.min(1, day * 1.4).toFixed(2));
    }
    // 夜の蛍: ふわふわ漂い、明るくなったり暗くなったりする
    const nv = night > 0.35 ? Math.min(1, (night - 0.35) / 0.4) : 0;
    if (nv !== L.nightV) { L.nightV = nv; L.flyG.style.display = nv > 0 ? '' : 'none'; }
    if (nv > 0) {
      const tt = t;
      for (const fy of L.flies) {
        const x = fy.gx + Math.sin(tt * fy.sp + fy.ph) * fy.r + Math.sin(tt * fy.sp * 2.3 + fy.ph * 2) * fy.r * 0.3;
        const y = fy.gy + Math.cos(tt * fy.sp * 1.3 + fy.ph) * fy.r * 0.45 - 20;
        const b = Math.max(0, Math.sin(tt * fy.bl + fy.ph));
        fy.e.setAttribute('transform', `translate(${x.toFixed(1)},${y.toFixed(1)})`);
        fy.e.setAttribute('opacity', (nv * (0.15 + 0.85 * b * b)).toFixed(2));
      }
    }
  }

  // ---------- 吹き出し ----------
  function voiceLine(id, key) { const def = D.heroById[id]; const v = def && def.voice && def.voice[key]; return v && v.length ? v[Math.floor(Math.random() * v.length)] : null; }
  function say(id, key, force, text) {
    if (!bubbleLayer || !heroes[id]) return false;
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
      const h = heroes[b.id];
      if (!h || b.t > b.life) { b.el.remove(); bubbles.splice(bubbles.indexOf(b), 1); continue; }
      const p = toScreen(h.x, h.y - HERO_H - 4);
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
        if (sync.done && !info.demo) { const h = heroes[info.id]; h.x = N.G[0]; h.y = N.G[1]; h.node = 'G'; h.el.classList.add('bm-arrive'); h.el.addEventListener('animationend', (e) => { if (e.target === h.el) h.el.classList.remove('bm-arrive'); }); h.wait = 0.6; h.bornT = Object.values(heroes).filter(o => o !== h && o.bornT != null && o.bornT > -1).length * 1.1; if (h.bornT) h.el.style.display = 'none'; }   // 召喚所に現れる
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
  // 第110版: 鍛冶場の絵（Lv1〜5）の入り口。鍛冶場の中心からのずれ
  const ARMORY_DOORS = [[36, 4], [24, -4], [36, -10], [30, -14], [50, 0]];
  function armoryDoor() { const o = ARMORY_DOORS[Math.max(1, Math.min(5, levels.armory || 1)) - 1]; return { x: PLOTS.armory.x + o[0], y: PLOTS.armory.y + o[1] }; }
  // 第111版: 錬金場と倉庫の絵（Lv1〜5）の入り口。施設の中心からのずれ
  const ROOM_DOORS = { alchemy: [[0, 30], [-27, 23], [-12, 28], [-55, 38], [-77, 75]], storage: [[0, -6], [-37, -7], [40, -7], [-54, 12], [-5, 3]], mine: [[-7, 15], [-27, -21], [-11, -41], [-25, -27], [-20, -27]] };
  function roomDoor(key) { const o = ROOM_DOORS[key][Math.max(1, Math.min(5, levels[key] || 1)) - 1]; return { x: PLOTS[key].x + o[0], y: PLOTS[key].y + o[1] }; }
  let hostKey = null;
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
    if (SLOW && last && now - last < 30) return;
    const dt = Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    t += dt;
    if (!svg || !svg.isConnected) return;
    for (const h of Object.values(heroes)) stepHero(h, dt);
    stepLife(dt);
    // 奥から手前へ並べ直す（手前の物が上に重なる）
    frame.sortT = (frame.sortT || 0) - dt;
    if (frame.sortT <= 0) { frame.sortT = 0.2; sortObjs(); keepApart(); }
    updateBubbles(dt);
    frame.nightT = (frame.nightT || 0) - dt;
    frame.zT = (frame.zT || 0) - dt;
    if (frame.zT <= 0) { frame.zT = 1; updateZzz(); }
    if (frame.nightT <= 0) { frame.nightT = 1; applyTime(); }   // 第60版: 時間帯で空・暗さ・灯りを変える（第32版で弱めた幕は、灯りのまわりを明るく残して夜らしく暗く）
  }
  // 奥から手前へ並べる。第25版: 建物（<image>）を DOM の中で動かすとスマホで点滅するので、毎回動かすのは英雄だけにする
  function sortObjs() {
    const y = (e) => (e.__y != null ? e.__y : Number(e.getAttribute('data-y')) || 0);
    const isHero = (e) => e.hasAttribute('data-hero');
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
  const ENTER_ACTS = { sleep: 'dorm', 'visit-dorm': 'dorm', 'dorm-eat': 'dorm', 'dorm-rest': 'dorm', 'dorm-heal': 'dorm', smith: 'armory', 'visit-armory': 'armory', 'visit-alchemy': 'alchemy', 'visit-storage': 'storage', 'mine-work': 'mine', 'visit-mine': 'mine' };      // 中へ入ってすること → 建物
  const insideOf = (key) => Object.values(heroes).filter(h => h.inState === 'in' && !h.id.startsWith('demo') && ENTER_ACTS[h.arrived || h.dest] === key).map(h => ({ id: h.id, act: h.arrived || h.dest }));
  const DOOR_T = 0.8, DOOR_STEP = 12;   // 入る・出るのにかかる秒数と、そのあいだに奥へ進む距離
  function stepHero(h, dt) {
    const info = h.info || {};
    if (h.bornT > -1) { h.bornT -= dt; if (h.bornT > 0) return; }      // 第104版: 何人も一度に来たときは、1 人ずつ順に現れる
    if (h.wait > 0) h.wait -= dt;
    // 第60版: 寝る時刻になったら今の作業を切り上げて宿舎へ、起きる時刻になったら出てくる
    if (!info.injured && !info.quarrel && h.wait > 4 && !h.route.length) {
      const sleepy = routine(h) === 'sleep';
      if (sleepy !== (h.dest === 'sleep')) h.wait = rnd(0.5, 4);
    }
    if (!h.route.length && h.tx == null && h.wait <= 0) {
      const sp = spotFor(h, info);
      if (sp && h.inState === 'in' && ENTER_ACTS[sp.act] && ENTER_ACTS[sp.act] === ENTER_ACTS[h.arrived || h.dest]) { h.dest = h.arrived = sp.act; h.wait = rnd(14, 26); }          // 同じ建物にいるなら、中にいたまま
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
      else if ((h.ux = dx / d, h.uy = dy / d, mustWait(h, h.ux, h.uy, dt))) h.arrived = null;
      else { const s = Math.min(d, speed * dt); h.x += dx / d * s; h.y += dy / d * s; h.moving = true; h.arrived = null; if (Math.abs(dx) > 0.5) h.face = dx >= 0 ? 1 : -1; const th = Math.atan2(dy, Math.abs(dx)) * 180 / Math.PI; h.dir = th > 55 ? 'f' : th >= -12 ? '' : th >= -58 ? 'bd' : 'b'; }   // 第44版: 歩く向き
    }
    if (info.quarrel && heroes[info.quarrel]) h.face = heroes[info.quarrel].x >= h.x ? 1 : -1;
    // 生産のポップアップ・訓練の斬撃
    if (!h.moving && h.arrived === 'work') {
      h.popT -= dt;
      if (h.popT <= 0) { h.popT = rnd(4, 7); const w = info.work || (h.id.startsWith('demo') ? 'farm' : null); if (PROD_TEXT[w]) popup(h.x, h.y, PROD_TEXT[w]); }
    }
    const fine = !!(SP.isArt && SP.isArt(defId(h.id)) && SP.hasAnim(defId(h.id)));      // 第105版: 8 コマの絵がある英雄
    if (h.moving || h.arrived !== 'train') h.trainT = null;
    else if (fine) {                                                                          // 振った瞬間に斬撃を出す
      const a = h.trainT == null ? h.phase % 1 * 0.3 : h.trainT, b = a + dt;
      if (a < TRAIN_HIT && b >= TRAIN_HIT) slash(h.x, h.y, h.face);
      h.trainT = b % TRAIN_T;
    } else { h.slashT = (h.slashT || 0) - dt; if (h.slashT <= 0) { h.slashT = 0.8; slash(h.x, h.y, h.face); } }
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
    const step = Math.floor(t / 0.07 + ph * 2) % 8, turns = fine && SP.hasDirAnim(defId(h.id));      // 第105版: 歩きは 8 コマ（1 周 0.56 秒 = 歩幅と合う）
    let pose = fine ? 'rest_' + SP.restFrame(defId(h.id), t + ph) : 'idle' + (Math.floor(t * 1.6 + ph) % 2);
    if (h.moving && fine) pose = h.dir && turns ? h.dir + 'walk_' + step : 'stroll_' + step;
    else if (h.moving) { pose = 'walk' + (Math.floor(t * 8 + ph) % 4); if (art && h.dir && SP.artPoses(defId(h.id)).indexOf(h.dir + pose) >= 0) pose = h.dir + pose; }
    else if (h.gesture && h.gesture.t > 0 && !(h.seat && (h.arrived === 'eat' || h.arrived === 'sit'))) pose = h.gesture.kind === 'wave' ? ap('wave' + (Math.floor(t * 4) % 2), 'cast') : ap('cheer', 'cast');
    else if (info.quarrel) pose = Math.floor(t * 3) % 2 ? 'atk0' : 'hurt';
    else if (h.arrived === 'train') pose = fine ? trainPose(h.trainT || 0) : Math.floor(t * 2.5 + ph) % 2 ? 'atk1' : 'atk0';
    else if (h.arrived === 'work') pose = Math.floor(t * 1.8 + ph) % 2 ? 'atk0' : 'idle0';
    else if (h.arrived === 'sleep') pose = ap('sleep', 'idle1');
    else if ((h.arrived === 'eat' || h.arrived === 'sit') && h.seat && SP.hasRoomAnim(defId(h.id))) { pose = SP.roomPose(defId(h.id), h.arrived === 'eat' ? 'meal' : 'sit', h.seat.dir, (h.sitT = (h.sitT || 0) + dt)); if (!(h.gesture && h.gesture.t > 0)) h.face = h.seat.face; }
    else if (h.arrived === 'eat') pose = ap(Math.floor(t * 0.9 + ph) % 3 === 0 ? 'eat1' : 'eat0', 'idle0');
    else if (h.arrived === 'sit') pose = ap('sit', 'idle0');
    else if (h.arrived === 'mourn') pose = ap('kneel', 'hurt');
    else if (h.arrived === 'talk') pose = ap(Math.floor(t * 1.3 + ph) % 2 ? 'talk1' : 'talk0', 'idle0');
    if (h.inState === 'enter' || h.inState === 'out') {            // 第58版: 戸口で後ろを向いて入る／前を向いて出てくる
      const wk = 'walk' + (Math.floor(t * 8 + ph) % 4), want = (h.inState === 'enter' ? 'b' : 'f') + wk;
      pose = turns ? (h.inState === 'enter' ? 'b' : 'f') + 'walk_' + step : art && SP.artPoses(defId(h.id)).indexOf(want) >= 0 ? want : wk;
    }
    // 第106版: 立ち止まってくつろいでいるとき、15〜30 秒に 1 回ほど、その英雄らしいしぐさをする（一度に 1 人だけ。終わるまでは歩き出さない）
    if (h.gestT == null) h.gestT = rnd(6, 20);
    if (h.gest == null) h.gestT -= dt;
    if (/^rest_/.test(pose) && !h.inState && !h.selected && !info.injured) {
      const len = SP.gestTime(defId(h.id));
      if (h.gest == null && h.gestT <= 0 && len && !h.route.length && h.wait > 0 && !Object.values(heroes).some(o => o.gest != null)) { h.gest = 0; h.wait = Math.max(h.wait, len + 0.5); }
      if (h.gest != null) { if (h.gest < len) pose = SP.gestPose(defId(h.id), h.gest); else { h.gest = null; h.gestT = rnd(15, 30); } if (h.gest != null) h.gest += dt; }
    } else if (h.gest != null) { h.gest = null; h.gestT = rnd(15, 30); }
    const u = h.pose !== pose ? heroUrl(h.id, pose) : null;
    if (u && (u.im.complete || !h.pose)) {               // 第105版: 絵の準備ができるまでは前のコマのまま（ちらつかないように）
      h.pose = pose;
      const H = HERO_H * u.fit, w = H * u.w / u.h;       // 第104版: 枠の広い絵は、そのぶん大きく貼る（体の大きさと足もとは同じ）
      const img = h.el.querySelector('.ch-img');
      img.setAttribute('href', u.url);
      img.setAttribute('x', (-w / 2).toFixed(1)); img.setAttribute('y', (-H).toFixed(1)); img.setAttribute('width', w.toFixed(1)); img.setAttribute('height', H.toFixed(1));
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
    { const sh = h.el.querySelector('.ch-shadow'), sit = h.seat && !h.moving && (h.arrived === 'eat' || h.arrived === 'sit') ? 'none' : ''; if (sh.__d !== sit) { sh.style.display = sit; sh.__d = sit; } }      // 座っているときは、座面に影を落とさない
    const flip = h.el.querySelector('.ch-flip');
    const fs = h.face < 0 ? 'scale(-1,1)' : '';
    if (flip.__f !== fs) { flip.setAttribute('transform', fs); flip.__f = fs; }
    const ik = info.quarrel ? 'quarrel' : info.proposal ? 'proposal' : info.injured ? 'injured' : (!h.moving && h.arrived ? h.arrived : '');
    setIcon(h, ik === 'work' || ik === 'train' || bubbles.some(b => b.id === h.id) ? '' : ik);      // 第110版: 話しているあいだは、頭の上の印を出さない（吹き出しと重なる）
  }
  function arrive(h, info) {
    h.tx = null; h.sitT = heroJitter(h.id) * 9;
    h.arrived = h.dest;
    if (ENTER_ACTS[h.dest]) { h.inState = 'enter'; h.doorT = 0; }   // 第58版
    h.wait = info.quarrel ? 1 : rnd(6, 12);
    if (['sleep', 'eat', 'talk', 'sit', 'work', 'train', 'dorm-eat', 'dorm-rest', 'dorm-heal', 'smith', 'visit-alchemy', 'visit-storage', 'mine-work', 'visit-mine'].includes(h.dest)) h.wait = rnd(14, 26);
    const k = { eat: 'eat', train: 'train', work: 'work', smith: 'work', 'mine-work': 'work', sit: 'rest', sleep: 'night' }[h.dest];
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
    /** テスト用（第67版）: 待機室の動きの様子 */
    _life() { const L = life; return L ? { falls: svg.querySelectorAll('.bm-fall').length, shades: L.shades.map(c => Math.round(c.x)), smokes: L.smokes.length, sparks: L.sparks.length, flocks: L.flocks.length, flies: L.nightV, chimneys: { armory: chimneys('armory'), dorm: chimneys('dorm') } } : null; },
    _birdNow() { if (life) life.birdT = 0; },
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
    debug() { return Object.values(heroes).map(h => ({ id: h.id, pose: h.pose, x: Math.round(h.x), y: Math.round(h.y), act: h.act, moving: h.moving, arrived: h.arrived || null, dest: h.dest || null, inState: h.bornT > 0 ? 'in' : h.inState || null, pose: h.pose || null })); },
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
    /** 第109版: いま宿舎の中にいる英雄と、していること（sleep / dorm-eat / dorm-rest / dorm-heal / visit-dorm） */
    inDorm() { return insideOf('dorm'); },
    /** 第110版: いま鍛冶場の中にいる英雄と、していること（smith / visit-armory） */
    inSmithy() { return insideOf('armory'); },
    /** 第111版: いまその施設の中にいる英雄と、していること */
    inside(key) { return insideOf(key); },
    /** 第111版: 錬金場・倉庫の中の画面を開いた。決まった仕事がない施設なので、手の空いている英雄が 2 人になるまで先に中へ入れておく（閉じたら null） */
    host(key) {
      hostKey = key; if (!key) return;
      const enter = (h, s) => Object.assign(h, { x: s.x, y: s.y, node: s.node, route: [], tx: null, ty: null, seat: null, inState: 'in', doorT: 0, dest: s.act, arrived: s.act, moving: false, wait: rnd(25, 50) });
      if (key === 'mine') for (const h of Object.values(heroes)) if (h.dest === 'mine-work' && !h.inState && !(h.bornT > 0) && !h.partner) enter(h, roomSpot(key, 'mine-work'));      // 第112版: 採掘の仕事へ向かっている英雄は、もう着いていることにする
      const idle = Object.values(heroes).filter(h => { const i = h.info || {}; return !h.id.startsWith('demo') && !(h.bornT > 0) && !h.inState && !ENTER_ACTS[h.dest] && !i.injured && !i.quarrel && !h.partner && (i.activity === 'wander' || i.activity === 'rest') && !routine(h); });
      idle.sort((a, b) => ((a.info.activity === 'rest') - (b.info.activity === 'rest')) || Math.random() - 0.5);
      for (const h of idle.slice(0, Math.max(0, (key === 'mine' ? 1 : 2) - insideOf(key).length))) enter(h, roomSpot(key));
    },
    /** 施設の中の画面を出しているあいだ、下の待機室は描かない（動きは続ける） */
    cover(on) { if (svg) svg.style.visibility = on ? 'hidden' : ''; if (bubbleLayer) bubbleLayer.style.visibility = on ? 'hidden' : ''; },
    /** 第60版: 今の時間帯（表示用の文字・空の色など） */
    clockText() { return clockText(); },
    timeInfo() { const h = clockHour(); return Object.assign({ hour: h, phase: phaseOf(h).key, gameHourMs: GAME_HOUR_MS }, skyAt(h)); },
    /** 第60版: その英雄が今寝る時間か（テスト用） */
    sleepTime(id) { return routine({ id }) === 'sleep'; },
    PLOTS, N, EDGES, AREAS,
  };
  root.Room = Room;
})(window);
