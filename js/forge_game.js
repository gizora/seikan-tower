/* 星喚の塔 — 第74版: 作るときのミニゲーム（鍛冶とポーション作り）
   第72版の鍛冶のミニゲーム（火入れ・槌打ち・焼き入れ）を、工程を並べて遊ぶ形に広げた。
   ・工程（17 種類）は data.js の CRAFT_PHASES。遊び方（mech）は 9 種類:
       needle 針が枠に入ったら押す / ring 縮む輪が印に重なったら押す / color 色が見本と同じになったら押す
       sweep 行き来する印が枠に入ったら押す / rhythm 音符が線に重なったら押す / circle 回る光が弧に入ったら押す
       balance 押すと上がり離すと下がる印を枠の中に保つ / react 光ったらすぐ押す / pour 押して注ぎ、線の間で離す
   ・遊ぶ工程の数は難易度の段の数（最下級 1 〜 超地獄級 8）。順は鍛冶の方法・ポーションで決まる（Game.craftParams）。
   ・点（0〜100）= 工程の点の平均。等級は Game.craftRaise が点・難易度・作る英雄の腕から決める。
   ・P.wide（当たりの幅の倍率）と P.slow（動きのゆっくりさ）は、難易度 × 作る英雄の腕。
   絵はキャンバスに 200×120 のドットで描き、CSS で拡大する（image-rendering: pixelated）。 */
(function (root) {
  'use strict';
  const W = 200, H = 120;
  const TAU = Math.PI * 2;
  const lerpStops = (S, t) => {
    t = Math.max(0, Math.min(1, t));
    for (let i = 1; i < S.length; i++) {
      if (t <= S[i][0]) { const a = S[i - 1], b = S[i], k = (t - a[0]) / (b[0] - a[0]); return a[1].map((v, j) => Math.round(v + (b[1][j] - v) * k)); }
    }
    return S[S.length - 1][1];
  };
  // 温度（0 冷たい〜1 白熱）→ 色。鉄の色の変わり方（灰 → 暗い赤 → 桜色 → 橙 → 黄 → 白）
  const STOPS = [[0, [70, 72, 80]], [0.22, [96, 28, 18]], [0.42, [190, 40, 26]], [0.6, [255, 110, 30]], [0.78, [255, 196, 64]], [1, [255, 248, 220]]];
  const heatRGB = (t) => lerpStops(STOPS, t);
  const HEAT_NAME = (t) => t < 0.18 ? '灰色' : t < 0.34 ? '暗い赤' : t < 0.5 ? '桜色' : t < 0.68 ? '橙色' : t < 0.86 ? '黄色' : '白';
  // 薬の色（0〜1 で色が移っていく）
  const POT = [[0, [70, 170, 80]], [0.2, [60, 190, 170]], [0.4, [70, 120, 225]], [0.6, [150, 80, 220]], [0.8, [225, 70, 150]], [1, [240, 130, 60]]];
  const potRGB = (t) => lerpStops(POT, t);
  const POT_NAME = (t) => t < 0.1 ? '緑' : t < 0.3 ? '青緑' : t < 0.5 ? '青' : t < 0.7 ? '紫' : t < 0.9 ? '桃色' : '橙色';
  const rgb = (c, a) => a == null ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  /** ずれ（当たりの幅で割った値）→ 点。幅の中なら 60〜100 点、外は 3 倍で 0 点 */
  const scoreN = (e) => e <= 1 ? 100 - 40 * e : Math.max(0, 60 * (1 - (e - 1) / 2));
  const judge = (sc) => sc >= 90 ? ['会心！', 'pf'] : sc >= 60 ? ['良し', 'gd'] : sc >= 30 ? ['まあまあ', 'ok'] : ['外れ…', 'ms'];
  const CIRC = '①②③④⑤⑥⑦⑧';
  const BTN = {
    heat: '炉から出す！', hammer: '打つ！', quench: '水に入れる！', grind: '研ぐ！', fold: '折る！', engrave: '彫る！', enchant: '押して魔力を込める',
    polish: '磨く！', pour: '押して流し込む', stir: '混ぜる！', simmer: '押して火を強める', chop: '刻む！', measure: '押して注ぐ', color: 'いま！',
    infuse: '注ぐ！', strain: '漉す！', bottle: '詰める！',
  };
  const HINT = {
    needle: () => '針が金色の枠に入ったら押す',
    ring: (n) => `縮む輪が印と重なった瞬間に押す（${n}回）`,
    color: () => '色が見本と同じになったら押す',
    sweep: (n) => `行き来する印が光る枠に入ったら押す（${n}回）`,
    rhythm: (n) => `音符が線に重なったら押す（${n}回）`,
    circle: (n) => `回る光が金色の弧に入ったら押す（${n}回）`,
    balance: () => '押すと上がり、離すと下がる。印を枠の中に保つ',
    react: (n) => `光ったらすぐ押す。早すぎると失敗（${n}回）`,
    pour: () => '押しているあいだ注ぐ。2 本の線の間で離す',
  };
  const HOLD = { balance: true, pour: true };

  // ---------- 背景（一度だけ描く） ----------
  const bgCache = {};
  function bricks(g, base, h) {
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let y = 0; y < h; y += 8) {
      const off = (y / 8) % 2 ? 0 : 9;
      for (let x = -off; x < W; x += 18) {
        const v = Math.round(rnd() * 12);
        g.fillStyle = rgb([base[0] + v, base[1] + v, base[2] + v]); g.fillRect(x + 1, y + 1, 16, 6);
        g.fillStyle = rgb([base[0] + v + 10, base[1] + v + 8, base[2] + v + 6]); g.fillRect(x + 1, y + 1, 16, 1);
      }
    }
  }
  function bgForge() {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#1a1210'; g.fillRect(0, 0, W, H);
    bricks(g, [36, 26, 22], 96);
    g.fillStyle = '#2a1d17'; g.fillRect(0, 96, W, 24);
    g.fillStyle = '#3a291f'; g.fillRect(0, 96, W, 2);
    for (let x = 0; x < W; x += 23) { g.fillStyle = '#21160f'; g.fillRect(x, 100, 1, 20); }
    // 炉（左）
    g.fillStyle = '#4a3b33'; g.fillRect(4, 34, 58, 62);
    g.fillStyle = '#5c4a40'; g.fillRect(4, 34, 58, 3);
    g.fillStyle = '#382c26'; for (let y = 40; y < 96; y += 7) g.fillRect(4, y, 58, 1);
    g.fillStyle = '#0d0706'; g.fillRect(14, 54, 38, 30); g.fillRect(18, 50, 30, 4); g.fillRect(23, 47, 20, 3);
    g.fillStyle = '#3a2d27'; g.fillRect(10, 18, 46, 16);
    g.fillStyle = '#4c3c34'; g.fillRect(10, 18, 46, 2); g.fillRect(20, 0, 26, 18);
    // 金床（まん中）
    g.fillStyle = '#25272d'; g.fillRect(96, 104, 36, 6); g.fillRect(100, 92, 28, 12);
    g.fillStyle = '#3e424b'; g.fillRect(84, 80, 58, 12); g.fillRect(76, 82, 8, 6); g.fillRect(72, 83, 4, 3);
    g.fillStyle = '#7c828f'; g.fillRect(84, 80, 58, 2); g.fillRect(76, 82, 8, 1);
    g.fillStyle = '#2c2f36'; g.fillRect(84, 90, 58, 2); g.fillRect(104, 92, 20, 2);
    // 水桶（右）
    g.fillStyle = '#5a3a22'; g.fillRect(160, 88, 32, 22);
    g.fillStyle = '#6e4a2c'; for (let x = 162; x < 192; x += 6) g.fillRect(x, 88, 3, 22);
    g.fillStyle = '#2a2d33'; g.fillRect(159, 92, 34, 2); g.fillRect(159, 104, 34, 2);
    g.fillStyle = '#2b5b8c'; g.fillRect(161, 86, 30, 3);
    g.fillStyle = '#5d9ad0'; g.fillRect(163, 86, 10, 1); g.fillRect(178, 87, 8, 1);
    return c;
  }
  function bgAlch() {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#14101a'; g.fillRect(0, 0, W, H);
    bricks(g, [30, 26, 38], 98);
    // 棚と瓶
    const shelf = (x, y, w) => {
      g.fillStyle = '#4a3222'; g.fillRect(x, y, w, 3); g.fillStyle = '#6a4a30'; g.fillRect(x, y, w, 1);
      const cols = [[90, 200, 110], [90, 150, 230], [210, 90, 170], [230, 170, 70], [150, 110, 230]];
      for (let i = 0, bx = x + 2; bx < x + w - 5; i++, bx += 7) {
        const col = cols[(i * 3 + x) % cols.length], h = 6 + (i * 5 + x) % 4;
        g.fillStyle = 'rgba(200,220,240,.35)'; g.fillRect(bx, y - h, 5, h);
        g.fillStyle = rgb(col); g.fillRect(bx + 1, y - Math.round(h * 0.6), 3, Math.round(h * 0.6) - 1);
        g.fillStyle = '#8a6a48'; g.fillRect(bx + 1, y - h - 2, 3, 2);
      }
    };
    shelf(6, 26, 46); shelf(6, 46, 40);
    // 窓（右上の月明かり）
    g.fillStyle = '#0d1424'; g.fillRect(146, 28, 30, 24);
    g.fillStyle = '#26365a'; g.fillRect(148, 30, 26, 20);
    g.fillStyle = '#e8e6c8'; g.fillRect(166, 33, 4, 4);
    g.fillStyle = '#3a2a1e'; g.fillRect(160, 28, 2, 24); g.fillRect(146, 39, 30, 2);
    // 床
    g.fillStyle = '#231a20'; g.fillRect(0, 98, W, 22);
    g.fillStyle = '#33252c'; g.fillRect(0, 98, W, 2);
    // かまど（大釜の下）
    g.fillStyle = '#3c3236'; g.fillRect(56, 92, 64, 14);
    g.fillStyle = '#4c4044'; g.fillRect(56, 92, 64, 2);
    g.fillStyle = '#0c0808'; g.fillRect(70, 96, 36, 10);
    // 大釜
    g.fillStyle = '#1e1e24'; g.fillRect(62, 74, 52, 20); g.fillRect(66, 92, 44, 3);
    g.fillStyle = '#34343e'; g.fillRect(62, 74, 52, 2); g.fillRect(60, 72, 56, 3);
    g.fillStyle = '#4a4a56'; g.fillRect(60, 72, 56, 1);
    g.fillStyle = '#26262e'; g.fillRect(56, 76, 4, 6); g.fillRect(116, 76, 4, 6);
    // 机（右）とまな板
    g.fillStyle = '#5a3a24'; g.fillRect(130, 84, 68, 4);
    g.fillStyle = '#6e4a2e'; g.fillRect(130, 84, 68, 1);
    g.fillStyle = '#3e2818'; g.fillRect(134, 88, 3, 18); g.fillRect(192, 88, 3, 18);
    g.fillStyle = '#8a6a44'; g.fillRect(136, 80, 26, 4);
    g.fillStyle = '#a4825a'; g.fillRect(136, 80, 26, 1);
    return c;
  }
  const bg = (scene) => bgCache[scene] || (bgCache[scene] = scene === 'alchemy' ? bgAlch() : bgForge());

  /** ドットの輪。rx, ry は半径、dash で点線 */
  function ring(g, cx, cy, rx, ry, color, dash) {
    g.fillStyle = color;
    const n = Math.max(16, Math.round(Math.max(rx, ry) * 6.3));
    for (let i = 0; i < n; i++) {
      if (dash && (i % 4) > 1) continue;
      const a = i / n * TAU;
      g.fillRect(Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry), 1, 1);
    }
  }
  const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return Math.abs(d); };
  const hitColor = (sc) => sc >= 90 ? '#ffe27a' : sc > 0 ? '#9fe8ff' : '#ff6b6b';

  const CraftGame = {
    current: null,
    _auto: null,          // テスト用: 'perfect' | 'good' | 'miss'（その出来で自動で遊ぶ）
    timeScale: 1,         // テスト用: 0 で止める（写真を撮るあいだ）
    heatRGB, HEAT_NAME, potRGB, POT_NAME,
    /**
     * 始める。host に絵と操作のボタンを作る。
     * P = Game.craftParams の結果 { name, wide, slow, phases: [工程], diff }
     * o = { scene: 'forge' | 'alchemy', kind: 'weapon' | 'armor' | ポーションの種類, tint: 薬のもとの色（0〜1）, helper: 手伝う英雄の HTML, onDone({ score, parts }) }
     */
    start(host, P, o) {
      if (this.current) this.current.stop();
      const PH = root.GameData.CRAFT_PHASES;
      const keys = P.phases.filter(k => PH[k]);
      const auto = this._auto;
      const alch = o.scene === 'alchemy';
      host.innerHTML = `<div class="fg${alch ? ' fg-alch' : ''}">
        <div class="fg-head"><span class="fg-steps" aria-hidden="true">${keys.map((k, i) => `<i data-s="${i}">${CIRC[i]}${PH[k].name}</i>`).join('')}</span>
          <span class="fg-diff">${P.name}</span></div>
        <div class="fg-stage"><canvas width="${W}" height="${H}" aria-label="${alch ? '錬金場の大釜' : '鍛冶場の金床'}"></canvas><div class="fg-pop" aria-live="polite"></div>
          <div class="fg-swatch" hidden><span>見本の色</span><b></b></div></div>
        <p class="fg-hint" aria-live="polite"></p>
        <button type="button" class="btn btn-gold big fg-act">始める</button>
        ${o.helper ? `<p class="fg-helper">${o.helper}</p>` : ''}
      </div>`;
      const cv = host.querySelector('canvas'), g = cv.getContext('2d');
      g.imageSmoothingEnabled = false;
      const btn = host.querySelector('.fg-act'), hint = host.querySelector('.fg-hint'), pop = host.querySelector('.fg-pop');
      const sw = host.querySelector('.fg-swatch'), swB = sw.querySelector('b');
      const play = (n) => { if (root.Sound) root.Sound.play(n); };
      const rand = (a, b) => a + Math.random() * (b - a);
      const goodSnd = alch ? 'brewGood' : 'anvilGood', missSnd = alch ? 'brewMiss' : 'anvilMiss';

      const st = {
        phase: 'ready', i: -1, t: 0, intro: 0, gap: 0, fin: 0, parts: [], m: null, holding: false,
        metalT: 0.15, glow: 0, shine: 0, liquid: o.tint == null ? 0.05 : o.tint, fire: 0.4, level: 0, dipT: 0,
        sparks: [], steam: [], embers: [], bubbles: [], swing: 0, shake: 0,
        obj: alch ? [88, 74] : [33, 70], from: null, to: null, moveT: 1,
      };
      const prog = () => Math.min(1, st.parts.length / Math.max(1, keys.length));
      const setHint = (s) => { hint.textContent = s; };
      // 押せないときも disabled にはしない（フォーカスが消えて、キーボードで続けられなくなる）。見た目だけ薄くする
      const setBtn = (s, dis) => { btn.textContent = s; btn.classList.toggle('wait', !!dis); btn.setAttribute('aria-disabled', dis ? 'true' : 'false'); };
      const showPop = (text, cls) => { pop.textContent = text; pop.className = 'fg-pop ' + cls; void pop.offsetWidth; pop.classList.add('on'); };
      const stepMark = (i, sc) => { const el = host.querySelector(`.fg-steps i[data-s="${i}"]`); if (el) { el.classList.add('done'); el.dataset.sc = Math.round(sc); } };
      const nowStep = (i) => host.querySelectorAll('.fg-steps i').forEach(el => el.classList.toggle('now', Number(el.dataset.s) === i));
      function burstAt(x, y, n, cols, up) {
        for (let k = 0; k < n; k++) {
          const a = -Math.PI / 2 + rand(-1.3, 1.3), v = rand(25, up ? 90 : 55);
          st.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.25, 0.6), c: cols[k % cols.length], grav: alch ? 40 : 160 });
        }
      }
      const SPARK = [[255, 250, 210], [255, 200, 90], [255, 160, 60]];
      const MAGIC = [[200, 170, 255], [140, 220, 255], [255, 255, 255]];
      // 工程ごとの鉄の置き場所（鍛冶）
      const placeOf = (key) => key === 'heat' ? [33, 70] : key === 'quench' ? [168, 62] : [112, 77];
      const circlePos = (a) => alch ? [88 + Math.cos(a) * 20, 74 + Math.sin(a) * 6] : [112 + Math.cos(a) * 16, 72 + Math.sin(a) * 10];

      // ---------- 工程を用意する ----------
      function initMech(key) {
        const mech = PH[key].mech, w = P.wide, sl = P.slow, d = P.diff || 0;
        switch (mech) {
          case 'needle': return { mech, key, n: 1, c: rand(0.62, 0.8), w: 0.07 * w, period: 1.5 * sl, v: 0.08 };
          case 'ring': {
            const n = 3 + Math.floor(d / 3), pos = [];
            for (let k = 0; k < n; k++) pos.push(alch ? [76 + Math.round(k * (24 / Math.max(1, n - 1))), 73] : [98 + Math.round(k * (30 / Math.max(1, n - 1))), 77]);
            return { mech, key, n, i: 0, hits: [], pos, perfect: 0.05 * w, good: 0.14 * w, time: 0.95 * sl, p: 0, wait: 0 };
          }
          case 'color': return { mech, key, n: 1, c: rand(0.35, 0.5), w: 0.06 * w, speed: 0.16 / sl, v: 0.95 };
          case 'sweep': return { mech, key, n: 3, i: 0, hits: [], zone: rand(0.2, 0.8), w: 0.07 * w, speed: 1 / (1.1 * sl), x: 0, dir: 1, wait: 0, tt: 0 };
          case 'rhythm': {
            const n = 4 + Math.floor(d / 3), iv = 0.62 * sl, notes = [];
            for (let k = 0; k < n; k++) notes.push(1.1 + k * iv);
            return { mech, key, n, i: 0, hits: [], notes, w: 0.09 * w, travel: 1.1 };
          }
          case 'circle': return { mech, key, n: 3, i: 0, hits: [], a: 0, arc: rand(1, TAU - 1), half: 0.32 * w, speed: TAU / (1.5 * sl), wait: 0, laps: 0 };
          case 'balance': return { mech, key, n: 1, v: 0.1, vel: 0, zc: 0.55, half: 0.11 * w, dur: 3.2, sum: 0, cnt: 0, zs: rand(0, 6), zsp: 1.1 / sl };
          case 'react': return { mech, key, n: 3, i: 0, hits: [], wait: rand(0.8, 2), on: -1, win: 0.36 * w + 0.1 * sl };
          case 'pour': return { mech, key, n: 1, v: 0, c: rand(0.55, 0.78), w: 0.06 * w, speed: 0.32 / sl };
        }
        return null;
      }
      function enter(i) {
        st.phase = 'intro'; st.i = i; st.intro = 0.8; nowStep(i);
        const key = keys[i];
        st.m = initMech(key);
        showPop(CIRC[i] + ' ' + PH[key].name, 'step');
        setBtn(BTN[key] || '押す！', true);
        setHint(HINT[st.m.mech](st.m.n));
        if (!alch) { st.from = st.obj.slice(); st.to = placeOf(key); st.moveT = 0; }
        sw.hidden = true;
      }
      function begin() {
        const m = st.m;
        st.phase = 'play'; st.t = 0;
        setBtn(btn.textContent, false);
        if (m.key === 'heat') play('forgeFire');
        if (alch && (m.key === 'stir' || m.key === 'simmer' || m.key === 'color')) play('bubble');
        if (m.mech === 'color') {
          if (!alch) m.v = Math.max(0.85, st.metalT);
          sw.hidden = false;
          swB.style.background = rgb(alch ? potRGB(m.c) : heatRGB(m.c));
          swB.textContent = alch ? POT_NAME(m.c) : HEAT_NAME(m.c);
        }
      }
      // ---------- 判定 ----------
      function hitPoint() {
        const m = st.m;
        if (m.mech === 'ring') return m.pos[Math.min(m.i, m.pos.length - 1)];
        if (m.mech === 'circle') return circlePos(m.a);
        if (m.mech === 'sweep') return alch ? [138 + m.x * 22, 78] : [94 + m.x * 36, 77];
        if (alch) return [88, 72];
        return [Math.round(st.obj[0]), Math.round(st.obj[1])];
      }
      /** 複数回の工程で 1 回ぶん進める。終わったら工程を締める */
      function nextTry(sc) {
        const m = st.m;
        m.hits.push(sc); m.i++;
        if (m.i >= m.n) return phaseDone(m.hits.reduce((a, b) => a + b, 0) / m.hits.length);
        if (m.mech === 'ring') { m.p = 0; m.wait = 0.32; }
        if (m.mech === 'sweep') { m.zone = rand(0.2, 0.8); m.wait = 0.25; m.tt = 0; }
        if (m.mech === 'circle') { m.arc = (m.a + rand(1.6, 4.6)) % TAU; m.wait = 0.2; m.laps = 0; }
        if (m.mech === 'react') { m.wait = rand(0.7, 1.8); m.on = -1; }
      }
      /** e = ずれ ÷ 当たりの幅（数）・'timeout'（間に合わない）・'early'（早すぎ） */
      function hit(e) {
        const m = st.m;
        if (e === 'early') { showPop('早すぎ！', 'ms'); play(missSnd); return m.n > 1 ? nextTry(0) : phaseDone(0); }
        const sc = e === 'timeout' ? 0 : scoreN(e);
        const [jt, jc] = e === 'timeout' ? ['間に合わなかった…', 'ms'] : judge(sc);
        showPop(jt, jc);
        const good = sc >= 60, k = m.key;
        if (k === 'hammer' || k === 'fold') { play(sc >= 90 ? 'anvil' : good ? 'anvilGood' : 'anvilMiss'); st.swing = 0.16; }
        else if (k === 'chop') play(good ? 'chop' : 'brewMiss');
        else if (k === 'bottle' || k === 'strain') play(good ? 'clink' : 'brewMiss');
        else if (k !== 'quench') play(good ? goodSnd : missSnd);
        const fx = alch ? (k === 'infuse' ? MAGIC : [[200, 255, 210], potRGB(st.liquid), [255, 255, 255]]) : (k === 'enchant' || k === 'engrave' ? MAGIC : SPARK);
        const [hx, hy] = hitPoint();
        if (sc > 0) burstAt(hx, hy, sc >= 90 ? 22 : 10, fx, sc >= 90);
        if (sc >= 90 && !alch) st.shake = 0.12;
        return m.n > 1 ? nextTry(sc) : phaseDone(sc);
      }
      function phaseDone(sc) {
        const m = st.m;
        sc = Math.max(0, Math.min(100, sc));
        st.parts.push({ key: m.key, name: PH[m.key].name, score: Math.round(sc) });
        stepMark(st.i, sc);
        if (m.key === 'quench') { play('quench'); for (let k = 0; k < 26; k++) st.steam.push({ x: 172 + rand(-10, 10), y: 84, vx: rand(-8, 8), vy: rand(-26, -12), r: rand(2, 4), life: rand(0.8, 1.6), max: 1.6 }); st.dipT = 0.9; }
        if (m.key === 'heat') st.metalT = Math.max(0.5, m.v);
        if (m.key === 'color' && alch) st.liquid = Math.max(0, m.v);
        if (m.key === 'enchant' || m.key === 'infuse') st.glow = Math.max(0.2, sc / 100);
        if (m.key === 'polish' || m.key === 'grind') st.shine = Math.max(st.shine, sc / 100);
        if (m.key === 'simmer') st.fire = 0.4;
        st.holding = false;
        sw.hidden = true;
        st.phase = 'gap'; st.gap = 0.6;
        setBtn('…', true);
      }
      // ---------- 操作 ----------
      function press(force) {
        if (st.phase === 'ready') { play('tap'); enter(0); return; }
        if (st.phase !== 'play') return;
        const m = st.m;
        if (force != null) {   // テストや自動: ずれを直接わたす（0 で会心）
          if ((m.mech === 'ring' || m.mech === 'sweep' || m.mech === 'circle') && m.wait > 0) return;
          if (m.mech === 'react' && m.on < 0) m.on = st.t;
          return hit(force);
        }
        switch (m.mech) {
          case 'needle': return hit(Math.abs(m.v - m.c) / m.w);
          case 'color': return hit(Math.abs(m.v - m.c) / m.w);
          case 'ring': {
            if (m.wait > 0) return;
            const err = Math.abs(m.p - 1);
            return hit(err <= m.perfect ? 0 : err <= m.good ? (err - m.perfect) / Math.max(1e-6, m.good - m.perfect) : 3);
          }
          case 'sweep': if (m.wait > 0) return; return hit(Math.abs(m.x - m.zone) / m.w);
          case 'circle': if (m.wait > 0) return; return hit(angDiff(m.a, m.arc) / m.half);
          case 'rhythm': {
            const dt = Math.abs(st.t - m.notes[m.i]);
            if (dt > 2.5 * m.w) return;   // 音符が遠いときは何もしない
            return hit(dt / m.w);
          }
          case 'react': {
            if (m.on < 0) return hit('early');
            const rt = st.t - m.on;
            return hit(rt <= m.win * 0.4 ? 0 : rt <= m.win ? (rt - 0.4 * m.win) / (0.6 * m.win) : 1 + (rt - m.win) / m.win * 2);
          }
          case 'balance': st.holding = true; return;
          case 'pour': if (!st.holding) { st.holding = true; play('pourL'); } return;
        }
      }
      function release() {
        if (st.phase !== 'play' || !st.holding) { st.holding = false; return; }
        const m = st.m;
        st.holding = false;
        if (m.mech === 'pour' && m.v > 0.02) hit(Math.abs(m.v - m.c) / m.w);
      }
      const onDown = (e) => { e.preventDefault(); press(); };
      const onUp = () => release();
      btn.addEventListener('pointerdown', onDown);
      btn.addEventListener('pointerup', onUp);
      btn.addEventListener('pointercancel', onUp);
      btn.addEventListener('pointerleave', onUp);
      cv.addEventListener('pointerdown', onDown);
      cv.addEventListener('pointerup', onUp);
      cv.addEventListener('pointerleave', onUp);
      const live = () => host.isConnected && !host.closest('[hidden]');
      const onKey = (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && live()) { e.preventDefault(); press(); } };
      const onKeyUp = (e) => { if ((e.key === ' ' || e.key === 'Enter') && live()) { e.preventDefault(); release(); } };
      root.addEventListener('keydown', onKey);
      root.addEventListener('keyup', onKeyUp);
      btn.addEventListener('click', (e) => { if (e.detail === 0) return; e.preventDefault(); });

      // ---------- 毎フレーム ----------
      let last = performance.now(), raf = 0, stopped = false;
      function frame(now) {
        if (stopped) return;
        const dt = Math.min(0.05, (now - last) / 1000) * (CraftGame.timeScale == null ? 1 : CraftGame.timeScale); last = now;
        update(dt); draw(now / 1000);
        raf = root.requestAnimationFrame(frame);
      }
      function autoPlay(m) {
        if (!auto || auto === 'miss' || st.t < 0.35) return;
        if (m.mech === 'ring' && (m.wait > 0 || m.p < 0.5)) return;
        if ((m.mech === 'sweep' || m.mech === 'circle') && m.wait > 0) return;
        if (m.mech === 'react' && m.on < 0) return;
        if (m.mech === 'rhythm' && st.t < m.notes[m.i]) return;
        if (m.mech === 'balance' && st.t < 0.8) return;
        press(auto === 'perfect' ? 0 : 0.6);
      }
      const still = (m) => st.phase === 'play' && st.m === m;
      function update(dt) {
        st.t += dt;
        if (st.swing > 0) st.swing -= dt;
        if (st.shake > 0) st.shake -= dt;
        if (st.dipT > 0) st.dipT -= dt;
        if (st.moveT < 1 && st.from) {
          st.moveT = Math.min(1, st.moveT + dt / 0.45);
          const k = st.moveT, e = k * k * (3 - 2 * k);
          st.obj = [st.from[0] + (st.to[0] - st.from[0]) * e, st.from[1] + (st.to[1] - st.from[1]) * e - Math.sin(k * Math.PI) * 10];
        }
        if (st.phase === 'intro') { st.intro -= dt; if (st.intro <= 0) begin(); }
        else if (st.phase === 'gap') {
          st.gap -= dt;
          if (st.gap <= 0) {
            if (st.i + 1 < keys.length) enter(st.i + 1);
            else { st.phase = 'fin'; st.fin = 0; setBtn('仕上げ中…', true); setHint(''); nowStep(-1); }
          }
        } else if (st.phase === 'fin') {
          st.fin += dt;
          if (st.fin > 0.9 && !st.finished) finish();
        } else if (st.phase === 'play') {
          const m = st.m;
          switch (m.mech) {
            case 'needle': {
              const u = (st.t / m.period) % 1;
              m.v = u < 0.5 ? 0.08 + 0.92 * u * 2 : 1 - 0.92 * (u - 0.5) * 2;
              if (!alch) st.metalT = m.v;
              autoPlay(m);
              if (still(m) && st.t > m.period * 3) hit('timeout');
              break;
            }
            case 'ring':
              if (m.wait > 0) m.wait -= dt;
              else { m.p += dt / m.time; autoPlay(m); if (still(m) && m.wait <= 0 && m.p > 1 + m.good) hit('timeout'); }
              break;
            case 'color':
              m.v -= m.speed * dt;
              if (!alch) st.metalT = m.v; else st.liquid = Math.max(0, m.v);
              autoPlay(m);
              if (still(m) && (m.v < m.c - 3 * m.w || m.v < 0.02)) hit('timeout');
              break;
            case 'sweep':
              if (m.wait > 0) { m.wait -= dt; break; }
              m.x += m.dir * m.speed * dt;
              if (m.x > 1) { m.x = 2 - m.x; m.dir = -1; }
              if (m.x < 0) { m.x = -m.x; m.dir = 1; }
              m.tt += dt;
              autoPlay(m);
              if (still(m) && m.tt > 6 / m.speed) hit('timeout');
              break;
            case 'rhythm':
              autoPlay(m);
              if (still(m) && st.t > m.notes[m.i] + 2.5 * m.w) hit('timeout');
              break;
            case 'circle': {
              if (m.wait > 0) { m.wait -= dt; break; }
              const a0 = m.a;
              m.a = (m.a + m.speed * dt) % TAU;
              if (m.a < a0) m.laps++;
              autoPlay(m);
              if (still(m) && m.laps >= 3) hit('timeout');
              break;
            }
            case 'balance': {
              m.zs += dt * m.zsp;
              m.zc = 0.55 + 0.25 * Math.sin(m.zs) * Math.cos(m.zs * 0.37);
              m.vel += (st.holding ? 1.6 : -1.4) * dt;
              m.vel = Math.max(-0.9, Math.min(0.9, m.vel * (1 - 1.2 * dt)));
              m.v = Math.max(0, Math.min(1, m.v + m.vel * dt));
              if (m.v <= 0 || m.v >= 1) m.vel = 0;
              if (st.t > 0.4) { m.sum += scoreN(Math.abs(m.v - m.zc) / m.half) * dt; m.cnt += dt; }
              if (alch) st.fire = m.v; else st.glow = m.v * 0.8;
              autoPlay(m);
              if (still(m) && st.t >= m.dur) hit(Math.max(0, (100 - m.sum / Math.max(1e-6, m.cnt)) / 40));
              break;
            }
            case 'react':
              if (m.on < 0) { m.wait -= dt; if (m.wait <= 0) { m.on = st.t; play('clink'); } }
              else { autoPlay(m); if (still(m) && m.on >= 0 && st.t - m.on > 3 * m.win) hit('timeout'); }
              break;
            case 'pour':
              if (st.holding) { m.v = Math.min(1.05, m.v + m.speed * dt); if (m.v >= 1.05) { st.holding = false; hit(9); break; } }
              if (alch) st.level = m.v;
              autoPlay(m);
              if (still(m) && !st.holding && st.t > 6 * P.slow) hit('timeout');
              break;
          }
        }
        // 飛び散るもの・湯気・火の粉・泡
        for (const s of st.sparks) { s.life -= dt; s.vy += s.grav * dt; s.x += s.vx * dt; s.y += s.vy * dt; }
        st.sparks = st.sparks.filter(s => s.life > 0 && s.y < 118);
        for (const s of st.steam) { s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt; s.r += dt * 4; }
        st.steam = st.steam.filter(s => s.life > 0);
        if (!alch) {
          if (Math.random() < dt * 10) st.embers.push({ x: rand(20, 46), y: 82, vy: rand(-22, -10), life: rand(0.6, 1.2) });
        } else {
          if (Math.random() < dt * (4 + st.fire * 14)) st.bubbles.push({ x: rand(68, 108), y: 74, r: rand(1, 2.5), life: rand(0.3, 0.7) });
          if (Math.random() < dt * (3 + st.fire * 8)) st.embers.push({ x: rand(74, 102), y: 100, vy: rand(-18, -8), life: rand(0.4, 0.9) });
          if (Math.random() < dt * 2) st.steam.push({ x: rand(72, 104), y: 70, vx: rand(-3, 3), vy: rand(-14, -8), r: rand(2, 3), life: rand(1, 1.8), max: 1.8 });
        }
        for (const s of st.embers) { s.life -= dt; s.y += s.vy * dt; s.x += Math.sin(s.y * 0.3) * 0.2; }
        st.embers = st.embers.filter(s => s.life > 0);
        for (const b of st.bubbles) { b.life -= dt; b.y -= dt * 4; }
        st.bubbles = st.bubbles.filter(b => b.life > 0);
        if (!alch && st.phase !== 'fin' && st.dipT <= 0 && !(st.m && st.phase === 'play' && (st.m.mech === 'needle' || st.m.mech === 'color'))) st.metalT = Math.max(0.15, st.metalT - 0.04 * dt);
      }
      function finish() {
        st.finished = true;
        const score = Math.round(st.parts.reduce((a, b) => a + b.score, 0) / Math.max(1, st.parts.length));
        const res = { score, parts: st.parts.slice() };
        CraftGame.last = res;
        stop();
        if (o.onDone) o.onDone(res);
      }
      // ---------- 描く ----------
      function drawBlank(x, y, T) {
        const c = heatRGB(T), hiC = heatRGB(Math.min(1, T + 0.18));
        const pr = prog();
        x = Math.round(x); y = Math.round(y);
        if (T > 0.3) {
          g.save(); g.globalCompositeOperation = 'lighter';
          g.translate(x, y); g.scale(2.4, 1);
          const gr = g.createRadialGradient(0, 0, 0, 0, 0, 13);
          gr.addColorStop(0, rgb(c, 0.2 + 0.35 * (T - 0.3))); gr.addColorStop(1, rgb(c, 0));
          g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 13, 0, TAU); g.fill();
          g.restore();
        }
        if (o.kind === 'armor') {
          const w = Math.round(16 + 10 * pr), h = Math.round(6 + 2 * pr);
          g.fillStyle = rgb(c); g.fillRect(x - (w >> 1), y - (h >> 1), w, h);
          g.fillStyle = rgb(hiC); g.fillRect(x - (w >> 1), y - (h >> 1), w, 1);
          if (pr > 0.5) { g.fillStyle = rgb(heatRGB(T * 0.8)); g.fillRect(x - 1, y - (h >> 1) + 1, 2, h - 1); }
          if (st.shine > 0.3 && T < 0.3) { g.fillStyle = `rgba(255,255,255,${0.5 * st.shine})`; g.fillRect(x - (w >> 1) + 2, y - (h >> 1), Math.round(w * 0.4), 1); }
        } else {
          const len = Math.round(24 + 16 * pr), h = pr > 0.4 ? 3 : 4;
          const x0 = x - (len >> 1);
          g.fillStyle = rgb(c); g.fillRect(x0, y - 2, len, h);
          g.fillStyle = rgb(hiC); g.fillRect(x0, y - 2, len, 1);
          if (pr > 0.4) { g.fillStyle = rgb(c); g.fillRect(x0 + len, y - 1, 2, 2); g.fillRect(x0 + len + 2, y - 1, 1, 1); }
          if (st.shine > 0.3 && T < 0.3) { g.fillStyle = `rgba(255,255,255,${0.55 * st.shine})`; g.fillRect(x0 + 2, y - 2, Math.round(len * 0.5), 1); }
          g.fillStyle = '#4a3020'; g.fillRect(x0 - 6, y - 1, 6, 2);
        }
        if (st.glow > 0.05) {   // 魔力の光
          g.save(); g.globalCompositeOperation = 'lighter';
          g.fillStyle = `rgba(150,120,255,${0.35 * st.glow})`; g.fillRect(x - 22, y - 5, 44, 10);
          g.fillStyle = `rgba(200,180,255,${0.4 * st.glow})`; g.fillRect(x - 16, y - 2, 32, 4);
          g.restore();
        }
      }
      function drawForge(time) {
        const fl = 0.75 + 0.25 * Math.sin(time * 9) * Math.sin(time * 5.3 + 1);
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = `rgba(255,120,30,${0.28 * fl})`; g.fillRect(10, 40, 46, 50);
        g.fillStyle = `rgba(255,160,50,${0.45 * fl})`; g.fillRect(16, 60, 34, 24);
        g.fillStyle = `rgba(255,220,120,${0.5 * fl})`; g.fillRect(22, 72, 22, 12);
        g.fillStyle = `rgba(255,140,40,${0.08 * fl})`; g.fillRect(0, 30, 80, 70);
        g.globalCompositeOperation = 'source-over';
        for (let i = 0; i < 9; i++) { const v = (Math.sin(time * 6 + i * 1.7) + 1) / 2; g.fillStyle = rgb(heatRGB(0.45 + 0.4 * v)); g.fillRect(16 + i * 4, 82 + (i % 2), 3, 2); }
        for (const s of st.embers) { g.fillStyle = `rgba(255,${150 + Math.round(s.life * 80)},60,${Math.min(1, s.life)})`; g.fillRect(Math.round(s.x), Math.round(s.y), 1, 1); }
        const m = st.m, key = m && st.phase !== 'fin' ? m.key : null;
        // 鋳造の型（流し込み）
        if (key === 'pour' && (st.phase === 'play' || st.phase === 'intro')) {
          g.fillStyle = '#4a4036'; g.fillRect(92, 74, 40, 6); g.fillStyle = '#2a241e'; g.fillRect(95, 75, 34, 3);
          const lv = Math.min(1, m.v);
          if (lv > 0) { g.fillStyle = rgb(heatRGB(0.8)); g.fillRect(95, 75, Math.round(34 * lv), 3); }
          g.fillStyle = '#3a3a42'; g.fillRect(122, 56, 12, 7); g.fillStyle = '#6a4a2e'; g.fillRect(134, 57, 22, 2);
          if (st.holding) { g.fillStyle = rgb(heatRGB(0.85)); g.fillRect(124, 63, 2, 12); }
          return;
        }
        const bx = st.obj[0];
        let by = st.obj[1];
        const dip = st.dipT > 0 ? Math.min(1, (0.9 - st.dipT) / 0.5) : 0;
        if (dip > 0) by = 62 + dip * 26;
        if (!(dip > 0.6)) {
          g.fillStyle = '#2e2a28';
          if (key !== 'hammer' && key !== 'fold') { g.fillRect(Math.round(bx) - 34, Math.round(by) - 1, 14, 2); g.fillRect(Math.round(bx) - 34, Math.round(by) + 1, 10, 1); }
          drawBlank(bx, by, st.metalT);
        }
        // 道具
        if (key === 'hammer' || key === 'fold') {
          const hx = m.mech === 'ring' ? m.pos[Math.min(m.i, m.pos.length - 1)][0] : 112;
          g.save(); g.translate(hx + 24, 72); g.rotate(st.swing > 0 ? 0.08 : 0.95);
          g.fillStyle = '#6b4a2e'; g.fillRect(-26, -2, 24, 3); g.fillStyle = '#8a6440'; g.fillRect(-26, -2, 24, 1);
          g.fillStyle = '#50545e'; g.fillRect(-32, -6, 8, 11); g.fillStyle = '#9aa0ac'; g.fillRect(-32, -6, 8, 2);
          g.restore();
        }
        if (key === 'grind' && m.mech === 'sweep') { const x = Math.round(94 + m.x * 36); g.fillStyle = '#6a6e78'; g.fillRect(x - 5, 70, 10, 4); g.fillStyle = '#9aa0ac'; g.fillRect(x - 5, 70, 10, 1); }
        if (key === 'engrave' && m.mech === 'circle') { const [x, y] = circlePos(m.a); g.fillStyle = '#c8ccd6'; g.fillRect(Math.round(x), Math.round(y) - 6, 1, 6); g.fillStyle = '#6b4a2e'; g.fillRect(Math.round(x) - 1, Math.round(y) - 10, 3, 4); }
        if (key === 'polish') { const x = 112 + Math.sin(time * 6) * 12; g.fillStyle = '#d8d0b8'; g.fillRect(Math.round(x) - 4, 71, 8, 3); }
      }
      function drawAlch(time) {
        const m = st.m, key = m && st.phase !== 'fin' ? m.key : null;
        // かまどの火（煮込むときは強さが変わる）
        const fl = (0.7 + 0.3 * Math.sin(time * 9) * Math.sin(time * 5.3 + 1)) * (0.5 + st.fire);
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = `rgba(255,120,30,${Math.min(1, 0.3 * fl)})`; g.fillRect(70, 94, 36, 12);
        g.fillStyle = `rgba(255,190,80,${Math.min(1, 0.45 * fl)})`; g.fillRect(76, 98 - Math.round(st.fire * 3), 24, 8);
        g.fillStyle = `rgba(255,140,40,${Math.min(1, 0.06 * fl)})`; g.fillRect(50, 80, 76, 30);
        g.globalCompositeOperation = 'source-over';
        for (const s of st.embers) { g.fillStyle = `rgba(255,${150 + Math.round(s.life * 80)},60,${Math.min(1, s.life)})`; g.fillRect(Math.round(s.x), Math.round(s.y), 1, 1); }
        // 薬の表面
        const col = potRGB(st.liquid), hi = potRGB(Math.min(1, st.liquid + 0.08));
        g.fillStyle = rgb(col); g.fillRect(64, 73, 48, 3);
        g.fillStyle = rgb(hi, 0.9); g.fillRect(66 + Math.round(Math.sin(time * 2) * 3), 73, 14, 1); g.fillRect(90 + Math.round(Math.cos(time * 1.7) * 3), 74, 10, 1);
        g.save(); g.globalCompositeOperation = 'lighter';
        g.fillStyle = rgb(col, 0.12 + 0.25 * st.glow); g.fillRect(58, 56, 60, 18);
        g.restore();
        for (const b of st.bubbles) { g.fillStyle = rgb(hi, Math.min(1, b.life * 2)); g.fillRect(Math.round(b.x), Math.round(b.y) - 1, Math.round(b.r), Math.round(b.r)); }
        // 木べら
        if (key === 'stir' && m.mech === 'circle') { const [x, y] = circlePos(m.a); g.fillStyle = '#8a6440'; g.fillRect(Math.round(x), Math.round(y) - 22, 2, 22); g.fillStyle = '#a47a50'; g.fillRect(Math.round(x), Math.round(y) - 22, 1, 22); }
        else { g.fillStyle = '#8a6440'; g.fillRect(104, 54, 2, 20); }
        // まな板の薬草（刻むたびに細かく）
        const cut = key === 'chop' ? m.i : st.parts.some(p => p.key === 'chop') ? 3 : 0;
        for (let k = 0; k < 5; k++) { g.fillStyle = k % 2 ? '#5cbf6a' : '#3f9a4e'; const pw = cut ? Math.max(1, 5 - cut) : 6; g.fillRect(139 + k * 4, 78, pw, 2); }
        if (key === 'chop' && m.mech === 'sweep') { const x = Math.round(138 + m.x * 22); g.fillStyle = '#c8ccd6'; g.fillRect(x, 70, 2, 8); g.fillStyle = '#4a3020'; g.fillRect(x, 66, 2, 4); }
        // 計りの瓶
        g.fillStyle = 'rgba(200,220,240,.35)'; g.fillRect(170, 60, 10, 24); g.fillStyle = 'rgba(220,235,250,.6)'; g.fillRect(170, 60, 1, 24);
        const lv = key === 'measure' ? Math.min(1, m.v) : st.level;
        if (lv > 0) { g.fillStyle = rgb(col); g.fillRect(171, 84 - Math.round(23 * lv), 8, Math.round(23 * lv)); }
        if (key === 'measure' && st.holding) { g.fillStyle = rgb(col); g.fillRect(175, 50, 1, 10); g.fillStyle = '#c8c0a8'; g.fillRect(172, 44, 8, 6); }
        // 漉す布と落ちるしずく
        if (key === 'strain') {
          g.fillStyle = '#d8d0b8'; g.fillRect(150, 62, 14, 3); g.fillStyle = 'rgba(200,220,240,.35)'; g.fillRect(152, 68, 10, 16);
          if (m.on >= 0 && st.phase === 'play') { const dy = Math.min(14, (st.t - m.on) * 40); g.fillStyle = rgb(hi); g.fillRect(156, 66 + Math.round(dy), 2, 3); g.fillStyle = '#ffffff'; g.fillRect(156, 66 + Math.round(dy), 1, 1); }
        }
        // 瓶詰め（詰めた数だけ並ぶ）
        const nb = key === 'bottle' ? m.i : st.parts.some(p => p.key === 'bottle') ? 4 : 0;
        for (let k = 0; k < Math.min(6, nb); k++) { g.fillStyle = 'rgba(200,220,240,.45)'; g.fillRect(182 + (k % 3) * 5, 74 - Math.floor(k / 3) * 9, 4, 8); g.fillStyle = rgb(col); g.fillRect(183 + (k % 3) * 5, 77 - Math.floor(k / 3) * 9, 2, 4); }
      }
      function drawHud(time) {
        const m = st.m;
        if (!m || (st.phase !== 'play' && st.phase !== 'intro')) return;
        const live = st.phase === 'play';
        switch (m.mech) {
          case 'needle': {
            const gx = alch ? 122 : 66, gy0 = 16, gh = 70;
            for (let i = 0; i < gh; i++) { g.fillStyle = rgb(heatRGB(1 - i / gh)); g.fillRect(gx, gy0 + i, 6, 1); }
            g.fillStyle = '#000'; g.fillRect(gx - 1, gy0 - 1, 8, 1); g.fillRect(gx - 1, gy0 + gh, 8, 1); g.fillRect(gx - 1, gy0, 1, gh); g.fillRect(gx + 6, gy0, 1, gh);
            const zy0 = gy0 + Math.round((1 - m.c - m.w) * gh), zy1 = gy0 + Math.round((1 - m.c + m.w) * gh);
            g.fillStyle = '#ffd76a'; g.fillRect(gx - 3, zy0, 12, 1); g.fillRect(gx - 3, zy1, 12, 1); g.fillRect(gx - 3, zy0, 1, zy1 - zy0); g.fillRect(gx + 8, zy0, 1, zy1 - zy0);
            const ny = gy0 + Math.round((1 - m.v) * gh);
            g.fillStyle = '#ffffff'; g.fillRect(gx + 9, ny - 2, 1, 5); g.fillRect(gx + 10, ny - 1, 1, 3); g.fillRect(gx + 11, ny, 1, 1); g.fillRect(gx - 2, ny, 10, 1);
            break;
          }
          case 'ring': {
            for (let i = 0; i < m.pos.length; i++) {
              g.fillStyle = i < m.hits.length ? hitColor(m.hits[i]) : i === m.i ? '#ffffff' : 'rgba(255,255,255,.35)';
              g.fillRect(m.pos[i][0], m.pos[i][1] - 6, 1, 2);
            }
            if (live && m.wait <= 0 && m.i < m.n) {
              const [x, y] = m.pos[m.i], r0 = 4;
              const inGood = Math.abs(m.p - 1) <= m.good;
              ring(g, x, y, r0, r0, '#ffffff', true);
              const r = Math.max(1, r0 + 32 * Math.max(0, 1 - m.p));
              ring(g, x, y, r, r, inGood ? '#ffe27a' : alch ? '#c8a8ff' : '#7fe2ff');
            }
            break;
          }
          case 'color': {
            const bx0 = 40, bw = 120, by = 8, f = alch ? potRGB : heatRGB;
            g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(bx0 - 4, by - 4, bw + 8, 18);
            for (let i = 0; i < bw; i++) { g.fillStyle = rgb(f(i / bw)); g.fillRect(bx0 + i, by, 1, 6); }
            const z0 = bx0 + Math.round((m.c - m.w) * bw), z1 = bx0 + Math.round((m.c + m.w) * bw);
            g.fillStyle = '#ffffff'; g.fillRect(z0, by - 2, z1 - z0 + 1, 1); g.fillRect(z0, by + 7, z1 - z0 + 1, 1); g.fillRect(z0, by - 2, 1, 10); g.fillRect(z1, by - 2, 1, 10);
            const mx = bx0 + Math.round(Math.max(0, m.v) * bw);
            g.fillStyle = '#ffffff'; g.fillRect(mx, by - 1, 1, 8); g.fillRect(mx - 1, by + 9, 3, 1); g.fillRect(mx - 2, by + 10, 5, 1);
            break;
          }
          case 'sweep': {
            const bx0 = 40, bw = 120, by = 10;
            g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(bx0 - 4, by - 5, bw + 16, 14);
            g.fillStyle = '#3a3a48'; g.fillRect(bx0, by, bw, 4);
            const z0 = bx0 + Math.round((m.zone - m.w) * bw), z1 = bx0 + Math.round((m.zone + m.w) * bw);
            g.fillStyle = `rgba(255,215,106,${0.6 + 0.3 * Math.sin(time * 10)})`; g.fillRect(z0, by - 1, z1 - z0 + 1, 6);
            g.fillStyle = '#ffffff'; g.fillRect(bx0 + Math.round(m.x * bw) - 1, by - 3, 3, 10);
            for (let i = 0; i < m.n; i++) { g.fillStyle = i < m.hits.length ? hitColor(m.hits[i]) : 'rgba(255,255,255,.35)'; g.fillRect(bx0 + bw + 5, by - 3 + i * 4, 3, 3); }
            break;
          }
          case 'rhythm': {
            const bx0 = 40, bw = 130, by = 10, lineX = bx0 + 12;
            g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(bx0 - 4, by - 6, bw + 8, 16);
            const pxs = (bw - 12) / m.travel;
            const wpx = Math.max(1, Math.round(m.w * pxs));
            g.fillStyle = 'rgba(255,215,106,.25)'; g.fillRect(lineX - wpx, by - 1, wpx * 2 + 1, 6);
            g.fillStyle = '#ffd76a'; g.fillRect(lineX, by - 4, 1, 12);
            for (let k = m.i; k < m.n; k++) {
              const t = live ? st.t : 0, dx = (m.notes[k] - t) * pxs;
              if (dx > bw - 12) continue;
              const x = Math.round(lineX + dx);
              g.fillStyle = k === m.i ? '#ffffff' : 'rgba(255,255,255,.6)';
              g.fillRect(x - 2, by, 5, 4); g.fillRect(x + 2, by - 4, 1, 5);
            }
            break;
          }
          case 'circle': {
            const cx = alch ? 88 : 112, cy = alch ? 74 : 72, rx = alch ? 20 : 16, ry = alch ? 6 : 10;
            ring(g, cx, cy, rx, ry, 'rgba(255,255,255,.35)', true);
            if (live) {
              g.fillStyle = '#ffd76a';
              for (let a = m.arc - m.half; a <= m.arc + m.half; a += 0.05) g.fillRect(Math.round(cx + Math.cos(a) * rx), Math.round(cy + Math.sin(a) * ry), 2, 2);
              if (m.wait <= 0) { const [x, y] = circlePos(m.a); g.fillStyle = '#ffffff'; g.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3); }
            }
            break;
          }
          case 'balance':
          case 'pour': {
            const gx = 186, gy0 = 30, gh = 52;
            g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(gx - 4, gy0 - 4, 14, gh + 8);
            g.fillStyle = '#2a2a36'; g.fillRect(gx, gy0, 6, gh);
            const c = m.mech === 'balance' ? m.zc : m.c, w = m.mech === 'balance' ? m.half : m.w;
            const zy0 = gy0 + Math.round((1 - c - w) * gh), zy1 = gy0 + Math.round((1 - c + w) * gh);
            if (m.mech === 'balance') { g.fillStyle = 'rgba(255,215,106,.45)'; g.fillRect(gx, zy0, 6, zy1 - zy0); }
            g.fillStyle = '#ffd76a'; g.fillRect(gx - 2, zy0, 10, 1); g.fillRect(gx - 2, zy1, 10, 1);
            const vy = gy0 + Math.round((1 - Math.min(1, m.v)) * gh);
            if (m.mech === 'pour') { g.fillStyle = rgb(alch ? potRGB(st.liquid) : heatRGB(0.8)); g.fillRect(gx, vy, 6, gy0 + gh - vy); }
            else { g.fillStyle = '#ffffff'; g.fillRect(gx - 1, vy - 1, 8, 3); }
            break;
          }
          case 'react': {
            if (!live) break;
            const x = alch ? 157 : 112 + ((m.i * 37) % 24) - 12, y = alch ? 72 : 74;
            if (m.on >= 0) {
              const r = Math.round(2 + 4 * Math.min(1, (st.t - m.on) / 0.12));
              g.fillStyle = '#ffffff';
              g.fillRect(x - r, y, r * 2 + 1, 1); g.fillRect(x, y - r, 1, r * 2 + 1); g.fillRect(x - 1, y - 1, 3, 3);
            } else { g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(x, y, 1, 1); }
            break;
          }
        }
      }
      function draw(time) {
        const sh = st.shake > 0 ? Math.round((Math.random() - 0.5) * 3) : 0;
        g.setTransform(1, 0, 0, 1, sh, sh * 0.5);
        g.drawImage(bg(alch ? 'alchemy' : 'forge'), 0, 0);
        if (alch) drawAlch(time); else drawForge(time);
        drawHud(time);
        for (const s of st.sparks) { g.fillStyle = rgb(s.c, Math.min(1, s.life / 0.3)); g.fillRect(Math.round(s.x), Math.round(s.y), 1, 1); }
        for (const s of st.steam) { g.fillStyle = `rgba(220,226,235,${0.28 * Math.min(1, s.life / s.max * 1.5)})`; g.beginPath(); g.arc(s.x, s.y, s.r, 0, TAU); g.fill(); }
        if (st.phase === 'fin') {   // 仕上がりの光
          const k = Math.min(1, st.fin / 0.5);
          const x = alch ? 88 : Math.round(st.obj[0]), y = alch ? 70 : Math.round(st.obj[1]);
          g.save(); g.globalCompositeOperation = 'lighter';
          g.fillStyle = `rgba(255,240,200,${0.35 * (1 - Math.abs(k - 0.5) * 2)})`; g.fillRect(x - 30, y - 10, 60, 20);
          g.restore();
        }
        g.setTransform(1, 0, 0, 1, 0, 0);
      }
      function stop() {
        stopped = true;
        root.removeEventListener('keydown', onKey); root.removeEventListener('keyup', onKeyUp);
        if (raf) root.cancelAnimationFrame(raf);
        if (CraftGame.current === ctrl) CraftGame.current = null;
      }
      setHint(alch ? '大釜の前に立つ。準備ができたら「始める」' : 'マスターが槌を振るう。準備ができたら「始める」');
      const ctrl = {
        stop,
        /** force = ずれ（0 で会心。テストと自動で使う）。なければふつうに押す */
        act: (force) => press(force),
        release,
        state: () => ({ phase: st.phase, step: st.i, key: st.m ? st.m.key : null, mech: st.m ? st.m.mech : null, parts: st.parts.slice(), hits: st.m && st.m.hits ? st.m.hits.slice() : [], steps: keys.length, sparks: st.sparks.length, v: st.m ? st.m.v : null, c: st.m ? st.m.c : null, lit: !!(st.m && st.m.mech === 'react' && st.m.on >= 0) }),
      };
      this.current = ctrl;
      raf = root.requestAnimationFrame(frame);
      if (auto) setTimeout(() => { if (st.phase === 'ready') press(); }, 200);
      return ctrl;
    },
  };
  root.CraftGame = CraftGame;
  root.ForgeGame = CraftGame;   // 第72版の名前でも呼べる
})(typeof window !== 'undefined' ? window : globalThis);
