/* 星喚の塔 — 第72版: 鍛冶のミニゲーム（マスターが槌を振るい、鍛冶の英雄が手伝う）
   ① 火入れ: 温度の針が上下する。枠の中に来たら炉から出す
   ② 槌打ち: 輪が縮んで、打つ場所の印と重なった瞬間に打つ（難易度で 4〜7 回）
   ③ 焼き入れ: 赤く光る鉄が冷めていく。見本の色になったら水に入れる
   点（0〜100）= 火入れ 20% ＋ 槌打ち 60% ＋ 焼き入れ 20%。ランクは Game.forgeRank が点と鍛冶の腕から決める。
   難しさ（当たりの幅・速さ）は Game.forgeGameParams（選んだ難易度 × 作る英雄の鍛冶の腕）。
   絵はキャンバスに 200×120 のドットで描き、CSS で拡大する（image-rendering: pixelated）。 */
(function (root) {
  'use strict';
  const W = 200, H = 120;
  // 温度（0 冷たい〜1 白熱）→ 色。鉄の色の変わり方（灰 → 暗い赤 → 桜色 → 橙 → 黄 → 白）
  const STOPS = [[0, [70, 72, 80]], [0.22, [96, 28, 18]], [0.42, [190, 40, 26]], [0.6, [255, 110, 30]], [0.78, [255, 196, 64]], [1, [255, 248, 220]]];
  function heatRGB(t) {
    t = Math.max(0, Math.min(1, t));
    for (let i = 1; i < STOPS.length; i++) {
      if (t <= STOPS[i][0]) {
        const a = STOPS[i - 1], b = STOPS[i], k = (t - a[0]) / (b[0] - a[0]);
        return a[1].map((v, j) => Math.round(v + (b[1][j] - v) * k));
      }
    }
    return STOPS[STOPS.length - 1][1];
  }
  const rgb = (c, a) => a == null ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const HEAT_NAME = (t) => t < 0.18 ? '灰色' : t < 0.34 ? '暗い赤' : t < 0.5 ? '桜色' : t < 0.68 ? '橙色' : t < 0.86 ? '黄色' : '白';
  /** 当たりの幅 w の中なら 60〜100 点、外は 3w で 0 点 */
  const scoreOf = (err, w) => err <= w ? 100 - 40 * err / w : Math.max(0, 60 * (1 - (err - w) / (2 * w)));
  const judge = (sc) => sc >= 90 ? ['会心！', 'pf'] : sc >= 60 ? ['良し', 'gd'] : sc >= 30 ? ['まあまあ', 'ok'] : ['外れ…', 'ms'];

  // ---------- 背景（一度だけ描く）: 石の壁・炉・金床・水桶 ----------
  let bgCache = null;
  function bg() {
    if (bgCache) return bgCache;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.fillStyle = '#1a1210'; g.fillRect(0, 0, W, H);
    // 石の壁（段ごとにずらしたレンガ）
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let y = 0; y < 96; y += 8) {
      const off = (y / 8) % 2 ? 0 : 9;
      for (let x = -off; x < W; x += 18) {
        const v = 30 + Math.round(rnd() * 12);
        g.fillStyle = `rgb(${v + 6},${v - 4},${v - 8})`; g.fillRect(x + 1, y + 1, 16, 6);
        g.fillStyle = `rgb(${v + 16},${v + 4},${v - 2})`; g.fillRect(x + 1, y + 1, 16, 1);
      }
    }
    // 床
    g.fillStyle = '#2a1d17'; g.fillRect(0, 96, W, 24);
    g.fillStyle = '#3a291f'; g.fillRect(0, 96, W, 2);
    for (let x = 0; x < W; x += 23) { g.fillStyle = '#21160f'; g.fillRect(x, 100, 1, 20); }
    // 炉（左）: 石の台と、アーチの口
    g.fillStyle = '#4a3b33'; g.fillRect(4, 34, 58, 62);
    g.fillStyle = '#5c4a40'; g.fillRect(4, 34, 58, 3);
    g.fillStyle = '#382c26'; for (let y = 40; y < 96; y += 7) g.fillRect(4, y, 58, 1);
    g.fillStyle = '#0d0706'; g.fillRect(14, 54, 38, 30); g.fillRect(18, 50, 30, 4); g.fillRect(23, 47, 20, 3);
    g.fillStyle = '#3a2d27'; g.fillRect(10, 18, 46, 16);   // 煙突のフード
    g.fillStyle = '#4c3c34'; g.fillRect(10, 18, 46, 2); g.fillRect(20, 0, 26, 18);
    // 金床（まん中）
    g.fillStyle = '#25272d'; g.fillRect(96, 104, 36, 6); g.fillRect(100, 92, 28, 12);   // 足と台
    g.fillStyle = '#3e424b'; g.fillRect(84, 80, 58, 12); g.fillRect(76, 82, 8, 6); g.fillRect(72, 83, 4, 3);   // 本体と角
    g.fillStyle = '#7c828f'; g.fillRect(84, 80, 58, 2); g.fillRect(76, 82, 8, 1);   // 上の光
    g.fillStyle = '#2c2f36'; g.fillRect(84, 90, 58, 2); g.fillRect(104, 92, 20, 2);
    // 水桶（右）
    g.fillStyle = '#5a3a22'; g.fillRect(160, 88, 32, 22);
    g.fillStyle = '#6e4a2c'; for (let x = 162; x < 192; x += 6) g.fillRect(x, 88, 3, 22);
    g.fillStyle = '#2a2d33'; g.fillRect(159, 92, 34, 2); g.fillRect(159, 104, 34, 2);   // たが
    g.fillStyle = '#2b5b8c'; g.fillRect(161, 86, 30, 3);
    g.fillStyle = '#5d9ad0'; g.fillRect(163, 86, 10, 1); g.fillRect(178, 87, 8, 1);
    bgCache = c;
    return c;
  }

  /** ドットの円（輪）。r は半径、dash で点線 */
  function ring(g, cx, cy, r, color, dash) {
    g.fillStyle = color;
    const n = Math.max(16, Math.round(r * 6.3));
    for (let i = 0; i < n; i++) {
      if (dash && (i % 4) > 1) continue;
      const a = i / n * Math.PI * 2;
      g.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1);
    }
  }

  const ForgeGame = {
    current: null,
    _auto: null,
    timeScale: 1,         // テスト用: 0 で止める（写真を撮るあいだ）          // テスト用: 'perfect' | 'good' | 'miss'（その出来で自動で遊ぶ）
    heatRGB, HEAT_NAME,
    /**
     * 始める。host に絵と操作のボタンを作る。
     * P = Game.forgeGameParams の結果、o = { kind: 'weapon' | 'armor', helper: 手伝う英雄の HTML, onDone({ score, heat, hammer, quench }) }
     */
    start(host, P, o) {
      if (this.current) this.current.stop();
      const auto = this._auto;
      host.innerHTML = `<div class="fg">
        <div class="fg-head"><span class="fg-steps" aria-hidden="true"><i data-s="heat">①火入れ</i><i data-s="hammer">②槌打ち</i><i data-s="quench">③焼き入れ</i></span>
          <span class="fg-diff">${P.name}</span></div>
        <div class="fg-stage"><canvas width="${W}" height="${H}" aria-label="鍛冶場の金床"></canvas><div class="fg-pop" aria-live="polite"></div>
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

      // 状態
      const st = {
        phase: 'ready', t: 0, intro: 0, wait: 0,
        heatC: rand(0.66, 0.78), heatV: 0.08, heat: null, metalT: 0.15,
        strike: 0, p: 0, hits: [], marks: [], swing: 0, shake: 0,
        quenchC: rand(0.4, 0.5), qv: 0.92, quench: null, dip: 0,
        sparks: [], steam: [], embers: [], blankX: 33, blankY: 70, moveFrom: null,
      };
      // 槌打ちの場所（金床の上、刃の左から右へ）
      for (let i = 0; i < P.hammer.n; i++) st.marks.push(98 + Math.round(i * (30 / Math.max(1, P.hammer.n - 1))));

      const setHint = (s) => { hint.textContent = s; };
      // 押せないときも disabled にはしない（フォーカスが消えて、キーボードで続けられなくなる）。見た目だけ薄くする
      const setBtn = (s, dis) => { btn.textContent = s; btn.classList.toggle('wait', !!dis); btn.setAttribute('aria-disabled', dis ? 'true' : 'false'); };
      const showPop = (text, cls) => {
        pop.textContent = text; pop.className = 'fg-pop ' + cls;
        void pop.offsetWidth; pop.classList.add('on');
      };
      const stepMark = (name, sc) => {
        const el = host.querySelector(`.fg-steps i[data-s="${name}"]`);
        if (!el) return;
        el.classList.add('done');
        if (sc != null) el.dataset.sc = Math.round(sc);
      };
      const nowStep = (name) => host.querySelectorAll('.fg-steps i').forEach(el => el.classList.toggle('now', el.dataset.s === name));
      function sparkBurst(x, y, n, hot) {
        for (let i = 0; i < n; i++) {
          const a = -Math.PI / 2 + rand(-1.3, 1.3), v = rand(30, hot ? 95 : 60);
          st.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.25, 0.6), max: 0.6, c: Math.random() < 0.3 ? [255, 250, 210] : [255, 170 + Math.round(rand(0, 60)), 60] });
        }
      }
      function enter(phase) {
        st.phase = 'intro'; st.next = phase; st.intro = 0.9; nowStep(phase);
        const names = { heat: '① 火入れ', hammer: '② 槌打ち', quench: '③ 焼き入れ' };
        showPop(names[phase], 'step');
        setBtn(phase === 'heat' ? '炉から出す！' : phase === 'hammer' ? '打つ！' : '水に入れる！', true);
        setHint(phase === 'heat' ? '温度の針が金色の枠に入ったら、炉から出す'
          : phase === 'hammer' ? `縮む輪が、打つ場所の印と重なった瞬間に打つ（${P.hammer.n}回）`
            : '鉄が冷めていく。見本と同じ色になったら水に入れる');
      }
      function begin(phase) {
        st.phase = phase; st.t = 0;
        setBtn(btn.textContent, false);
        if (phase === 'heat') play('forgeFire');
        if (phase === 'hammer') { st.strike = 0; st.p = 0; }
        if (phase === 'quench') { st.qv = Math.max(0.85, st.metalT); sw.hidden = false; swB.style.background = rgb(heatRGB(st.quenchC)); swB.textContent = HEAT_NAME(st.quenchC); }
      }
      // ---------- 操作 ----------
      function act(force) {
        if (st.phase === 'ready') { play('tap'); enter('heat'); return; }
        if (st.phase === 'heat') {
          const err = force != null ? force : Math.abs(st.heatV - st.heatC);
          const sc = force === 'timeout' ? 0 : scoreOf(err, P.heat.w);
          st.heat = sc; st.metalT = force === 'timeout' ? 0.3 : (force != null ? st.heatC : st.heatV);
          const [jt, jc] = force === 'timeout' ? ['冷めてしまった…', 'ms'] : judge(sc);
          showPop(jt, jc); play(sc >= 60 ? 'anvilGood' : 'anvilMiss');
          stepMark('heat', sc);
          st.phase = 'move'; st.moveT = 0; st.moveFrom = [33, 70]; st.moveTo = [112, 77];
          setBtn('打つ！', true);
          return;
        }
        if (st.phase === 'hammer') {
          if (st.wait > 0) return;
          const err = force != null ? force : Math.abs(st.p - 1);
          let sc;
          if (force === 'timeout') sc = 0;
          else if (err <= P.hammer.perfect) sc = 100;
          else if (err <= P.hammer.good) sc = 85 - 45 * (err - P.hammer.perfect) / Math.max(1e-6, P.hammer.good - P.hammer.perfect);
          else sc = 0;
          st.hits.push(sc);
          const x = st.marks[st.strike];
          st.swing = 0.16;
          if (force === 'timeout') { showPop('打ちそこねた', 'ms'); }
          else if (sc >= 100) { showPop('会心！', 'pf'); play('anvil'); sparkBurst(x, 77, 26, true); st.shake = 0.12; }
          else if (sc > 0) { showPop('良し', 'gd'); play('anvilGood'); sparkBurst(x, 77, 12); }
          else { showPop('外れ…', 'ms'); play('anvilMiss'); sparkBurst(x, 79, 3); }
          st.strike++;
          st.metalT = Math.max(0.3, st.metalT - 0.02);
          if (st.strike >= P.hammer.n) {
            const avg = st.hits.reduce((a, b) => a + b, 0) / st.hits.length;
            stepMark('hammer', avg);
            st.phase = 'move'; st.moveT = 0; st.moveFrom = [112, 77]; st.moveTo = [168, 62]; st.after = 'quench';
            setBtn('水に入れる！', true);
          } else { st.p = 0; st.wait = 0.32; }
          return;
        }
        if (st.phase === 'quench') {
          const err = force != null && force !== 'timeout' ? force : Math.abs(st.qv - st.quenchC);
          const sc = force === 'timeout' ? 0 : scoreOf(err, P.quench.w);
          st.quench = sc;
          const [jt, jc] = force === 'timeout' ? ['冷めすぎた…', 'ms'] : judge(sc);
          showPop(jt, jc); play('quench');
          stepMark('quench', sc);
          st.phase = 'dip'; st.dip = 0; sw.hidden = true;
          setBtn('仕上げ中…', true); setHint('');
          for (let i = 0; i < 26; i++) st.steam.push({ x: 172 + rand(-10, 10), y: 84, vx: rand(-8, 8), vy: rand(-26, -12), r: rand(2, 4), life: rand(0.8, 1.6), max: 1.6 });
        }
      }
      const onDown = (e) => { e.preventDefault(); act(); };
      btn.addEventListener('pointerdown', onDown);
      const onKey = (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && host.isConnected && !host.closest('[hidden]')) { e.preventDefault(); act(); } };
      root.addEventListener('keydown', onKey);
      btn.addEventListener('click', (e) => { if (e.detail === 0) return; e.preventDefault(); });
      cv.addEventListener('pointerdown', onDown);

      // ---------- 毎フレーム ----------
      let last = performance.now(), raf = 0, stopped = false;
      function frame(now) {
        if (stopped) return;
        const dt = Math.min(0.05, (now - last) / 1000) * (ForgeGame.timeScale == null ? 1 : ForgeGame.timeScale); last = now;
        update(dt); draw(now / 1000);
        raf = root.requestAnimationFrame(frame);
      }
      function update(dt) {
        st.t += dt;
        if (st.swing > 0) st.swing -= dt;
        if (st.shake > 0) st.shake -= dt;
        if (st.phase === 'intro') { st.intro -= dt; if (st.intro <= 0) begin(st.next); }
        else if (st.phase === 'heat') {
          const u = (st.t / P.heat.period) % 1, lo = 0.08, hi = 1;
          st.heatV = u < 0.5 ? lo + (hi - lo) * u * 2 : hi - (hi - lo) * (u - 0.5) * 2;
          st.metalT = st.heatV;
          if (auto && st.t > 0.4) { if (auto === 'perfect') act(0); else if (auto === 'good') act(P.heat.w * 0.6); }
          if (st.phase === 'heat' && st.t > P.heat.period * 3) act('timeout');
        } else if (st.phase === 'move') {
          st.moveT += dt / 0.45;
          const k = Math.min(1, st.moveT), e = k * k * (3 - 2 * k);
          st.blankX = st.moveFrom[0] + (st.moveTo[0] - st.moveFrom[0]) * e;
          st.blankY = st.moveFrom[1] + (st.moveTo[1] - st.moveFrom[1]) * e - Math.sin(k * Math.PI) * 10;
          if (k >= 1) enter(st.after || 'hammer'), st.after = null;
        } else if (st.phase === 'hammer') {
          if (st.wait > 0) { st.wait -= dt; } else {
            st.p += dt / P.hammer.time;
            if (auto && st.p > 0.5) { if (auto === 'perfect') act(0); else if (auto === 'good') act((P.hammer.perfect + P.hammer.good) / 2); }
            if (st.phase === 'hammer' && st.wait <= 0 && st.p > 1 + P.hammer.good) act('timeout');
          }
        } else if (st.phase === 'quench') {
          st.qv -= P.quench.speed * dt;
          st.metalT = st.qv;
          if (auto && st.t > 0.3) { if (auto === 'perfect') act(0); else if (auto === 'good') act(P.quench.w * 0.6); }
          if (st.phase === 'quench' && (st.qv < st.quenchC - 3 * P.quench.w || st.qv < 0.03)) act('timeout');
        } else if (st.phase === 'dip') {
          st.dip += dt;
          st.metalT = Math.max(0, st.metalT - dt * 1.6);
          if (st.dip > 1.1 && !st.finished) finish();
        }
        for (const s of st.sparks) { s.life -= dt; s.vy += 160 * dt; s.x += s.vx * dt; s.y += s.vy * dt; }
        st.sparks = st.sparks.filter(s => s.life > 0 && s.y < 118);
        for (const s of st.steam) { s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt; s.r += dt * 4; }
        st.steam = st.steam.filter(s => s.life > 0);
        if (Math.random() < dt * 10) st.embers.push({ x: rand(20, 46), y: 82, vy: rand(-22, -10), life: rand(0.6, 1.2) });
        for (const s of st.embers) { s.life -= dt; s.y += s.vy * dt; s.x += Math.sin(s.y * 0.3) * 0.2; }
        st.embers = st.embers.filter(s => s.life > 0);
      }
      function finish() {
        st.finished = true;
        const hm = st.hits.length ? st.hits.reduce((a, b) => a + b, 0) / st.hits.length : 0;
        const score = Math.round(0.2 * (st.heat || 0) + 0.6 * hm + 0.2 * (st.quench || 0));
        const res = { score, heat: Math.round(st.heat || 0), hammer: st.hits.map(Math.round), quench: Math.round(st.quench || 0) };
        ForgeGame.last = res;
        stop();
        if (o.onDone) o.onDone(res);
      }
      // ---------- 描く ----------
      function drawBlank(x, y, T) {
        const c = heatRGB(T), hiC = heatRGB(Math.min(1, T + 0.18));
        const prog = st.phase === 'ready' || st.phase === 'heat' || (st.phase === 'move' && !st.after) ? 0 : Math.min(1, (st.hits.length) / P.hammer.n);
        x = Math.round(x); y = Math.round(y);
        if (T > 0.3) {   // 熱い鉄のまわりの光（横長のぼんやりした光）
          g.save();
          g.globalCompositeOperation = 'lighter';
          g.translate(x, y); g.scale(2.4, 1);
          const gr = g.createRadialGradient(0, 0, 0, 0, 0, 13);
          gr.addColorStop(0, rgb(c, 0.2 + 0.35 * (T - 0.3)));
          gr.addColorStop(1, rgb(c, 0));
          g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 13, 0, Math.PI * 2); g.fill();
          g.restore();
        }
        if (o.kind === 'armor') {   // 防具: 板が広がって丸みのある胸当てに
          const w = Math.round(16 + 10 * prog), h = Math.round(6 + 2 * prog);
          g.fillStyle = rgb(c); g.fillRect(x - (w >> 1), y - (h >> 1), w, h);
          g.fillStyle = rgb(hiC); g.fillRect(x - (w >> 1), y - (h >> 1), w, 1);
          if (prog > 0.5) { g.fillStyle = rgb(heatRGB(T * 0.8)); g.fillRect(x - 1, y - (h >> 1) + 1, 2, h - 1); }
        } else {         // 武器: 棒が伸びて、先がとがった刃に
          const len = Math.round(24 + 16 * prog), h = prog > 0.4 ? 3 : 4;
          const x0 = x - (len >> 1);
          g.fillStyle = rgb(c); g.fillRect(x0, y - 2, len, h);
          g.fillStyle = rgb(hiC); g.fillRect(x0, y - 2, len, 1);
          if (prog > 0.4) { g.fillStyle = rgb(c); g.fillRect(x0 + len, y - 1, 2, 2); g.fillRect(x0 + len + 2, y - 1, 1, 1); }
          g.fillStyle = '#4a3020'; g.fillRect(x0 - 6, y - 1, 6, 2);   // 中子（握り）
        }
      }
      function draw(time) {
        const sh = st.shake > 0 ? Math.round((Math.random() - 0.5) * 3) : 0;
        g.setTransform(1, 0, 0, 1, sh, sh * 0.5);
        g.drawImage(bg(), 0, 0);
        // 炉の火（ゆらぐ）
        const fl = 0.75 + 0.25 * Math.sin(time * 9) * Math.sin(time * 5.3 + 1);
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = `rgba(255,120,30,${0.28 * fl})`; g.fillRect(10, 40, 46, 50);
        g.fillStyle = `rgba(255,160,50,${0.45 * fl})`; g.fillRect(16, 60, 34, 24);
        g.fillStyle = `rgba(255,220,120,${0.5 * fl})`; g.fillRect(22, 72, 22, 12);
        g.fillStyle = `rgba(255,140,40,${0.08 * fl})`; g.fillRect(0, 30, 80, 70);
        g.globalCompositeOperation = 'source-over';
        for (let i = 0; i < 9; i++) { const v = (Math.sin(time * 6 + i * 1.7) + 1) / 2; g.fillStyle = rgb(heatRGB(0.45 + 0.4 * v)); g.fillRect(16 + i * 4, 82 + (i % 2), 3, 2); }
        for (const s of st.embers) { g.fillStyle = `rgba(255,${150 + Math.round(s.life * 80)},60,${Math.min(1, s.life)})`; g.fillRect(Math.round(s.x), Math.round(s.y), 1, 1); }
        // 鉄
        if (st.phase === 'ready' || st.phase === 'heat' || (st.phase === 'intro' && st.next === 'heat')) { st.blankX = 33; st.blankY = 70; }
        if (st.phase === 'dip') { st.blankX = 168; st.blankY = 62 + Math.min(26, st.dip * 60); }
        if (!(st.phase === 'dip' && st.dip > 0.45)) {
          // やっとこ（はさむ道具）
          g.fillStyle = '#2e2a28';
          const bx = Math.round(st.blankX), by = Math.round(st.blankY);
          if (st.phase !== 'hammer' && !(st.phase === 'intro' && st.next === 'hammer')) { g.fillRect(bx - 34, by - 1, 14, 2); g.fillRect(bx - 34, by + 1, 10, 1); }
          drawBlank(st.blankX, st.blankY, st.metalT);
        }
        // ① 温度の針
        if (st.phase === 'heat' || (st.phase === 'intro' && st.next === 'heat') || st.phase === 'ready') {
          const gx = 66, gy0 = 16, gh = 76;
          for (let i = 0; i < gh; i++) { g.fillStyle = rgb(heatRGB(1 - i / gh)); g.fillRect(gx, gy0 + i, 6, 1); }
          g.fillStyle = '#000'; g.fillRect(gx - 1, gy0 - 1, 8, 1); g.fillRect(gx - 1, gy0 + gh, 8, 1); g.fillRect(gx - 1, gy0, 1, gh); g.fillRect(gx + 6, gy0, 1, gh);
          const zy0 = gy0 + Math.round((1 - st.heatC - P.heat.w) * gh), zy1 = gy0 + Math.round((1 - st.heatC + P.heat.w) * gh);
          g.fillStyle = '#ffd76a'; g.fillRect(gx - 3, zy0, 12, 1); g.fillRect(gx - 3, zy1, 12, 1); g.fillRect(gx - 3, zy0, 1, zy1 - zy0); g.fillRect(gx + 8, zy0, 1, zy1 - zy0);
          const ny = gy0 + Math.round((1 - st.heatV) * gh);
          g.fillStyle = '#ffffff'; g.fillRect(gx + 9, ny - 2, 1, 5); g.fillRect(gx + 10, ny - 1, 1, 3); g.fillRect(gx + 11, ny, 1, 1); g.fillRect(gx - 2, ny, 10, 1);
        }
        // ② 槌打ち: 打つ場所の印と、縮む輪・槌
        if (st.phase === 'hammer' || (st.phase === 'intro' && st.next === 'hammer')) {
          for (let i = 0; i < st.marks.length; i++) {
            const done = i < st.hits.length;
            g.fillStyle = done ? (st.hits[i] >= 100 ? '#ffe27a' : st.hits[i] > 0 ? '#9fe8ff' : '#ff6b6b') : i === st.strike ? '#ffffff' : 'rgba(255,255,255,.35)';
            g.fillRect(st.marks[i], 71, 1, 2);
          }
          if (st.phase === 'hammer' && st.wait <= 0 && st.strike < st.marks.length) {
            const x = st.marks[st.strike], y = 77, r0 = 4;
            const inGood = Math.abs(st.p - 1) <= P.hammer.good;
            ring(g, x, y, r0, '#ffffff', true);
            const r = r0 + 32 * Math.max(0, 1 - st.p);
            ring(g, x, y, Math.max(1, r), inGood ? '#ffe27a' : '#7fe2ff');
            if (r > r0 + 1) ring(g, x, y, r + 1, inGood ? 'rgba(255,226,122,.4)' : 'rgba(127,226,255,.35)');
          }
          // 槌（振り上げ → 振り下ろし）
          const hx = st.strike < st.marks.length ? st.marks[Math.min(st.strike, st.marks.length - 1)] : st.marks[st.marks.length - 1];
          const down = st.swing > 0 ? 1 : 0;
          g.save();
          g.translate(hx + 24, 72);
          g.rotate(down ? 0.08 : 0.95);   // 振り上げ（頭が左上）→ 振り下ろし（頭が鉄の上）
          g.fillStyle = '#6b4a2e'; g.fillRect(-26, -2, 24, 3);          // 柄
          g.fillStyle = '#8a6440'; g.fillRect(-26, -2, 24, 1);
          g.fillStyle = '#50545e'; g.fillRect(-32, -6, 8, 11);          // 頭
          g.fillStyle = '#9aa0ac'; g.fillRect(-32, -6, 8, 2);
          g.restore();
        }
        // ③ 焼き入れ: 色の帯（左が冷たい・右が熱い）と見本の枠・いまの色
        if (st.phase === 'quench' || (st.phase === 'intro' && st.next === 'quench')) {
          const bx0 = 64, bw = 120, by = 8;
          g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(bx0 - 4, by - 4, bw + 8, 18);
          for (let i = 0; i < bw; i++) { g.fillStyle = rgb(heatRGB(i / bw)); g.fillRect(bx0 + i, by, 1, 6); }
          const z0 = bx0 + Math.round((st.quenchC - P.quench.w) * bw), z1 = bx0 + Math.round((st.quenchC + P.quench.w) * bw);
          g.fillStyle = '#ffffff'; g.fillRect(z0, by - 2, z1 - z0 + 1, 1); g.fillRect(z0, by + 7, z1 - z0 + 1, 1); g.fillRect(z0, by - 2, 1, 10); g.fillRect(z1, by - 2, 1, 10);
          const mx = bx0 + Math.round(Math.max(0, st.qv) * bw);
          g.fillStyle = '#ffffff'; g.fillRect(mx, by - 1, 1, 8); g.fillRect(mx, by + 8, 1, 1); g.fillRect(mx - 1, by + 9, 3, 1); g.fillRect(mx - 2, by + 10, 5, 1);
        }
        // 火花・湯気
        for (const s of st.sparks) { g.fillStyle = rgb(s.c, Math.min(1, s.life / 0.3)); g.fillRect(Math.round(s.x), Math.round(s.y), 1, 1); if (s.life > 0.35) g.fillRect(Math.round(s.x - s.vx * 0.012), Math.round(s.y - s.vy * 0.012), 1, 1); }
        for (const s of st.steam) { g.fillStyle = `rgba(220,226,235,${0.28 * Math.min(1, s.life / s.max * 1.5)})`; g.beginPath(); g.arc(s.x, s.y, s.r, 0, Math.PI * 2); g.fill(); }
        g.setTransform(1, 0, 0, 1, 0, 0);
      }
      function stop() { stopped = true; root.removeEventListener('keydown', onKey); if (raf) root.cancelAnimationFrame(raf); if (ForgeGame.current === ctrl) ForgeGame.current = null; }
      setHint('マスターが槌を振るう。準備ができたら「始める」');
      const ctrl = { stop, act, state: () => ({ phase: st.phase, strike: st.strike, hits: st.hits.slice(), heat: st.heat, quench: st.quench, sparks: st.sparks.length }) };
      this.current = ctrl;
      raf = root.requestAnimationFrame(frame);
      if (auto) setTimeout(() => { if (st.phase === 'ready') act(); }, 200);
      return ctrl;
    },
  };
  root.ForgeGame = ForgeGame;
})(typeof window !== 'undefined' ? window : globalThis);
