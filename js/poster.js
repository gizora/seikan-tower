// 第114版: 紋章ポスター（手作りの英雄の一枚絵）を使った 2 つの演出
//   Poster.cut(…)    … 合成技のカットイン。斜めの帯に英雄の顔と技の名前（約 1.1 秒）。時間を止めるのは ui.js
//   Poster.awaken(…) … 覚醒の試練を突破したときの全画面の演出
// ポスターのない英雄は has(id) が false になり、どちらも出ない（今までの表示のまま）
(function (root) {
  'use strict';
  const SRC = (id) => `img/poster/${id}.webp`;
  const BASE = 1200;                       // fx・fy は、絵の幅を 1200 としたときの、帯の中心に合わせる点
  const HERO = {
    shiel:  { c1: '#4b3fa8', c2: '#11131f', glow: '#9f95ff', fx: 640, fy: 640, zoom: 1.45, ax: -0.04, dir: 1 },
    iris:   { c1: '#5b3a9c', c2: '#8cc8f0', glow: '#8cc8f0', fx: 600, fy: 640, zoom: 1.45, ax: 0.02,  dir: -1 },
    valen:  { c1: '#c81e28', c2: '#d9a032', glow: '#ffb03a', fx: 640, fy: 570, zoom: 1.45, ax: -0.05, dir: 1 },
    karina: { c1: '#cf2436', c2: '#6aa2de', glow: '#ff8f9b', fx: 560, fy: 850, zoom: 1.12, ax: 0,     dir: -1 },
  };
  const CUT_MS = 1100, SAFE_MS = 5000, AWAKE_END = 3.5;
  const cl = (x) => Math.max(0, Math.min(1, x)), out = (x) => 1 - Math.pow(1 - cl(x), 3), inn = (x) => Math.pow(cl(x), 3);
  const io = (x) => { x = cl(x); return x * x * (3 - 2 * x); };
  const calmed = () => !!(root.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const make = (cls, html) => { const e = document.createElement('div'); e.className = cls; if (html) e.innerHTML = html; return e; };
  const imgs = {};
  /** 絵を読んでおく。読めたら img.ready が true */
  function load(id) {
    if (!HERO[id]) return Promise.resolve(null);
    if (!imgs[id]) {
      const im = new Image(); im.alt = ''; im.src = SRC(id);
      imgs[id] = { im, ready: false, p: im.decode().then(() => { imgs[id].ready = true; return im; }).catch(() => { delete imgs[id]; return null; }) };
    }
    return imgs[id].p;
  }

  /** カットイン。戻り値は途中で止める関数（絵がまだ読めていなければ null）。終わると done を 1 回だけ呼ぶ */
  function cut(box, id, who, name, done) {
    const o = HERO[id], rec = imgs[id];
    if (!o || !rec || !rec.ready) return null;
    const calm = calmed(), el = make('pcut'), L = o.dir, side = L > 0 ? 'left' : 'right';
    el.style.setProperty('--c1', o.c1); el.style.setProperty('--c2', o.c2);
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<div class="pc-dim"></div><div class="pc-e two"></div><div class="pc-e"></div><div class="pc-band"></div><div class="pc-lines"></div><div class="pc-who"></div><div class="pc-name"></div><div class="pc-flash"></div>';
    const q = (s) => el.querySelector(s), img = rec.im.cloneNode(), nm = q('.pc-name'), wh = q('.pc-who');
    q('.pc-band').appendChild(img); wh.textContent = who; nm.textContent = name;
    box.appendChild(el);
    const W = box.clientWidth || innerWidth, H = box.clientHeight || innerHeight;
    const hh = Math.min(158, H * 0.36), w0 = Math.min(W, 480) * hh / 158, cy = H * (H < 500 ? 0.47 : 0.43), sk = Math.min(34, W * 0.087), rot = -Math.atan(2 * sk / W);
    nm.style.fontSize = Math.min(54, (Math.min(W, 480) - 40) / (name.length * 1.08)) + 'px';
    const poly = (k, x0, x1) => { const h = hh * k, y = (x) => cy - (x / W - 0.5) * 2 * sk; return `polygon(${x0}px ${y(x0) - h}px,${x1}px ${y(x1) - h}px,${x1}px ${y(x1) + h}px,${x0}px ${y(x0) + h}px)`; };
    const lines = calm ? [] : Array.from({ length: 6 }, (_, i) => { const e = document.createElement('i'); q('.pc-lines').appendChild(e); return { e, y: (i * 0.618 + 0.1) % 1, v: 1.2 + (i * 0.37 % 1) * 1.6, w: 60 + (i * 0.71 % 1) * 150, p: i * 0.29 % 1 }; });
    const draw = (t) => {
      const a = out(t / 0.16), z = inn((t - 0.88) / 0.2), th = (0.06 + 0.94 * out((t - 0.05) / 0.16)) * (1 - z), up = side === 'left' ? 1 : -1;
      const x0 = L > 0 ? -10 : W + 10 - (W + 20) * a, x1 = L > 0 ? -10 + (W + 20) * a : W + 10;
      q('.pc-dim').style.opacity = 0.62 * out(t / 0.1) * (1 - z);
      q('.pc-band').style.clipPath = poly(th, x0, x1);
      q('.pc-e:not(.two)').style.clipPath = poly(th * 1.06, x0, x1);
      q('.pc-e.two').style.clipPath = poly(th * 1.13, x0, x1);
      const s = o.zoom * (w0 / BASE) * (1 + 0.05 * (1 - out(t / 0.3))), dr = L * (t * 16 - 70 * (1 - out(t / 0.28)));
      img.style.transform = `translate(${W / 2 + w0 * o.ax + dr - o.fx * s}px,${cy - 10 - o.fy * s}px) scale(${s})`;
      for (const l of lines) {
        const p = (t * l.v + l.p) % 1, x = L > 0 ? -l.w + (W + l.w * 2) * p : W - (W + l.w * 2) * p, top = l.y < 0.5 ? cy - hh - sk - 16 - l.y * 120 : cy + hh + sk + 16 + (l.y - 0.5) * 120;
        l.e.style.cssText = `top:${top}px;width:${l.w}px;opacity:${0.8 * a * (1 - z)};transform:translateX(${x}px) rotate(${rot}rad)`;
      }
      const n = out((t - 0.2) / 0.14), w = out((t - 0.14) / 0.14);
      nm.style.opacity = n * (1 - z); wh.style.opacity = w * (1 - z);
      nm.style[side] = '18px'; wh.style[side] = '20px';
      nm.style.transformOrigin = wh.style.transformOrigin = side + ' center';
      nm.style.top = cy + hh - 26 + up * sk * 0.75 + 'px'; wh.style.top = cy + hh - 62 + up * sk * 0.8 + 'px';
      nm.style.transform = `rotate(${rot}rad) scale(${1 + 0.7 * (1 - n)})`;
      wh.style.transform = `rotate(${rot}rad) translateX(${-up * 60 * (1 - w)}px)`;
      q('.pc-flash').style.opacity = calm ? 0 : Math.max(0, 0.55 * (1 - Math.abs(t - 1.05) / 0.05));
    };
    let raf = 0, over = false;
    const end = () => { if (over) return; over = true; cancelAnimationFrame(raf); clearTimeout(timer); el.remove(); if (done) done(); };
    const timer = setTimeout(end, calm ? CUT_MS + 60 : SAFE_MS);         // 画面の更新が止まっていても、必ず終わる
    if (calm) { draw(0.6); el.classList.add('calm'); }
    else {
      // 処理が詰まっても見えないまま終わらないように、1 コマで進む時間は 0.1 秒まで
      let t = 0, last = performance.now();
      const step = () => { const n = performance.now(); t += Math.min(100, n - last); last = n; if (t >= CUT_MS) { end(); return; } draw(t / 1000); raf = requestAnimationFrame(step); };
      draw(0); raf = requestAnimationFrame(step);
    }
    el.addEventListener('click', end);                  // タップで飛ばす
    end.draw = draw; end.el = el;
    return end;
  }

  /** 覚醒。o = { title, name, power, desc }。1 回目のタップで最後の絵まで進み、2 回目で閉じて done を呼ぶ */
  function awaken(id, o, done) {
    const C = HERO[id], calm = calmed(), el = document.createElement('button');
    let over = false, raf = 0, t0 = 0, jump = 0, im = null;
    const back = document.activeElement;
    el.type = 'button'; el.className = 'pawk'; el.style.setProperty('--c1', C.c1); el.style.setProperty('--glow', C.glow);
    el.setAttribute('aria-label', `${o.title} ${o.name}は覚醒した。${o.power}（${o.desc}）。押すと進む`);
    el.innerHTML = '<span class="pa-ghost"></span><span class="pa-paper"></span><span class="pa-slit"></span><canvas></canvas><span class="pa-txt"><span class="pa-who"></span><b>覚醒</b><span class="pa-pow"><i></i></span><small>タップで進む</small></span><span class="pa-flash"></span>';
    const q = (s) => el.querySelector(s);
    q('.pa-who').textContent = `${o.title}　${o.name}`; q('.pa-pow i').textContent = `${o.power}　${o.desc}`;
    document.body.appendChild(el); el.focus({ preventScroll: true });
    const end = () => {
      if (over) return;
      over = true; cancelAnimationFrame(raf); removeEventListener('resize', fit); el.classList.add('out'); setTimeout(() => el.remove(), 260);
      if (back && back.isConnected) back.focus({ preventScroll: true });
      if (done) done();
    };
    let W = 0, H = 0;
    const cv = q('canvas'), g = cv.getContext('2d'), ghost = q('.pa-ghost'), paper = q('.pa-paper'), slit = q('.pa-slit'), txt = q('.pa-txt'), big = txt.querySelector('b');
    const dots = Array.from({ length: 70 }, (_, i) => ({ x: i * 0.618 % 1, y: i * 0.377 % 1, v: 0.12 + (i * 0.23 % 1) * 0.3, s: 1 + (i * 0.71 % 1) * 2.4, p: i }));
    function fit() {
      W = el.clientWidth; H = el.clientHeight;
      const wide = W > H * 1.1, w = wide ? H * 9 / 16 : Math.min(W, (H - 140) * 9 / 16), h = w * 16 / 9;
      el.classList.toggle('wide', wide);
      const x = wide ? W * 0.32 - w / 2 : (W - w) / 2, y = wide ? 0 : -h * 0.032;
      for (const e of [im, ghost]) if (e) Object.assign(e.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
      const k = Math.min(2, devicePixelRatio || 1); cv.width = W * k; cv.height = H * k; g.setTransform(k, 0, 0, k, 0, 0);
    }
    const draw = (t) => {
      const r = io(t / 1.25), open = out((t - 1.45) / 0.42), half = open * (W / 2 + 4), n = out((t - 2.05) / 0.35), k = out((t - 2.3) / 0.2), p = out((t - 2.65) / 0.35);
      ghost.style.opacity = 0.9 * io(t / 0.9) * (0.8 + 0.2 * Math.sin(t * 9)); ghost.style.clipPath = `inset(${100 - r * 100}% 0 0 0)`;
      ghost.style.visibility = t > 2 ? 'hidden' : 'visible';
      ghost.style.filter = `drop-shadow(0 0 9px ${C.glow}) brightness(${1 + 0.9 * io((t - 1) / 0.45)})`;
      paper.style.visibility = t < 1.45 ? 'hidden' : 'visible'; paper.style.clipPath = `inset(0 ${W / 2 - half}px 0 ${W / 2 - half}px)`;
      im.style.transform = `scale(${1 + 0.09 * (1 - out((t - 1.45) / 1.1))})`;
      slit.style.opacity = t < 1.2 ? 0 : 1 - out((t - 1.5) / 0.35); slit.style.transform = `translateX(-50%) scaleY(${out((t - 1.2) / 0.22)})`; slit.style.width = 3 + half * 0.12 + 'px';
      q('.pa-flash').style.opacity = calm ? 0 : Math.max(0, 0.75 * (1 - Math.abs(t - 1.55) / 0.14));
      q('.pa-who').style.opacity = n; q('.pa-who').style.transform = `translateY(${10 * (1 - n)}px)`;
      big.style.opacity = k; big.style.transform = `scale(${1 + 0.8 * (1 - k)})`;
      q('.pa-pow').style.opacity = p; q('.pa-pow i').style.clipPath = `inset(0 ${50 - 50 * p}%)`;
      txt.querySelector('small').style.opacity = io((t - 3.1) / 0.4);
      g.clearRect(0, 0, W, H);
      if (calm) return;
      const light = t > 1.5;
      for (const d of dots) {
        if (light && (d.p % 3 || (d.x > 0.2 && d.x < 0.8))) continue;
        let y = d.y - t * d.v; y -= Math.floor(y);
        const s = d.s * (light ? 1.5 : 1);
        g.globalAlpha = io(t / 0.7) * Math.sin(y * Math.PI) * (light ? 0.7 : 1); g.fillStyle = light ? C.c1 : C.glow;
        g.save(); g.translate(d.x * W + Math.sin(t * 1.4 + d.p) * 9, y * H); g.rotate(d.p + t);
        g.beginPath(); g.moveTo(0, -s * 1.8); g.lineTo(s, 0); g.lineTo(0, s * 1.8); g.lineTo(-s, 0); g.fill(); g.restore();
      }
    };
    const now = () => (performance.now() - t0) / 1000 + jump;
    const snd = (name) => { if (root.Sound) root.Sound.play(name); };
    let rang = false;
    const step = () => { const t = now(); if (!rang && t >= 1.4) { rang = true; snd('promote'); } draw(t); raf = requestAnimationFrame(step); };
    el.addEventListener('click', () => { if (!im) return; if (now() < 3.1) jump += AWAKE_END - now(); else end(); });
    Promise.race([load(id), new Promise(r => setTimeout(r, 4000))]).then((src) => {
      if (over) return;
      if (!src) { snd('promote'); end(); return; }       // 絵が読めなければ、結果の画面だけ
      im = src.cloneNode(); paper.appendChild(im);
      try {                                              // 紙の色を抜いて、影絵の型を作る
        const c = document.createElement('canvas'); c.width = 540; c.height = 960;
        const q2 = c.getContext('2d'); q2.drawImage(src, 0, 0, 540, 960);
        const d = q2.getImageData(0, 0, 540, 960), a = d.data;
        for (let i = 0; i < a.length; i += 4) a[i + 3] = Math.max(0, Math.min(255, (Math.hypot(a[i] - 247, a[i + 1] - 241, a[i + 2] - 230) - 28) * 5));
        q2.putImageData(d, 0, 0);
        const u = `url(${c.toDataURL()})`; ghost.style.webkitMaskImage = u; ghost.style.maskImage = u;
      } catch (err) { ghost.hidden = true; }
      fit(); addEventListener('resize', fit);
      if (calm) jump = AWAKE_END; else snd('summonCharge');
      t0 = performance.now(); step();
    });
    end.el = el; end.time = () => (im ? now() : -1);
    return end;
  }

  root.Poster = { has: (id) => !!HERO[id], load, cut, awaken, SAFE_MS };
})(window);
