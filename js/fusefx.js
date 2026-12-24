/* 星喚の塔 — スキルの合成の演出（第94版）
   真っ黒な画面に、生まれる技の属性に合わせた絵を 2D のキャンバスで描く。絵は経過時間（ミリ秒）だけで決まるので、
   どの瞬間でも同じ絵になる（途中で止めて撮れる）。
   時間の区切り: 800〜2000 力が集まる / 2000 2つの技がぶつかる / 2050〜2950 砕けた技がまざる / 2950 新しい技が生まれる
   使い方: const fx = FuseFX.start(canvas, 技の id, { cy }); … fx.stop()   止めて撮るとき: fx.at(ミリ秒) */
(function (root) {
  'use strict';
  const HIT = 2000, BORN = 2950, TAU = Math.PI * 2;
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const out = (k) => 1 - Math.pow(1 - clamp(k), 3);
  /** 決まった並びの乱数 */
  const seeded = (s) => () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const list = (n, seed, f) => { const r = seeded(seed); return Array.from({ length: n }, (_, i) => f(r, i)); };
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const fade = (k, a, b) => clamp(k / a) * clamp((1 - k) / b);      // 0〜1 の間で、出てから消える

  // ---------- 形 ----------
  function glow(g, x, y, r, c, a) {
    if (a <= 0 || r <= 0) return;
    const q = g.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, rgba(c, a)); q.addColorStop(0.4, rgba(c, a * 0.35)); q.addColorStop(1, rgba(c, 0));
    g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  /** 両はしが細い、弓なりの斬撃 */
  function slash(g, x, y, ang, len, w, c, a, bend) {
    if (a <= 0) return;
    g.save(); g.translate(x, y); g.rotate(ang);
    const h = len / 2, b = bend * len;
    for (const [k, col, al] of [[2.6, c, a * 0.22], [1, c, a], [0.42, [255, 255, 255], a * 0.95]]) {
      g.fillStyle = rgba(col, al); g.beginPath(); g.moveTo(-h, 0);
      g.quadraticCurveTo(0, -b - w * k, h, 0); g.quadraticCurveTo(0, -b + w * k, -h, 0); g.fill();
    }
    g.restore();
  }
  function shard(g, x, y, ang, len, w, c, a) {
    if (a <= 0 || len <= 0) return;
    g.save(); g.translate(x, y); g.rotate(ang);
    g.fillStyle = rgba(c, a * 0.75); g.beginPath(); g.moveTo(0, -w); g.lineTo(len * 0.72, -w * 0.7); g.lineTo(len, 0); g.lineTo(0, 0); g.fill();
    g.fillStyle = rgba([c[0] * 0.45, c[1] * 0.62, c[2] * 0.85].map(Math.round), a * 0.8); g.beginPath(); g.moveTo(0, w); g.lineTo(len * 0.72, w * 0.7); g.lineTo(len, 0); g.lineTo(0, 0); g.fill();
    g.strokeStyle = rgba([255, 255, 255], a * 0.8); g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(len, 0); g.stroke();
    g.restore();
  }
  function flake(g, x, y, r, ang, c, a, lw, k2) {
    if (a <= 0) return;
    g.save(); g.translate(x, y); g.rotate(ang); g.strokeStyle = rgba(c, a); g.lineWidth = lw; g.lineCap = 'round'; g.beginPath();
    for (let i = 0; i < 6; i++) {
      g.rotate(TAU / 6); g.moveTo(0, 0); g.lineTo(0, -r);
      for (const q of k2 ? [0.42, 0.62, 0.82] : [0.6]) { const s = r * (k2 ? 0.34 * (1.15 - q) + 0.08 : 0.3); g.moveTo(-s, -r * q - s); g.lineTo(0, -r * q); g.lineTo(s, -r * q - s); }
    }
    g.stroke(); g.restore();
  }
  /** 稲妻（何度も同じ形になるように、種から作る） */
  function bolt(g, x0, y0, x1, y1, seed, w, c, a) {
    if (a <= 0) return;
    const r = seeded(seed), L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(4, Math.round(L / 22)), nx = -(y1 - y0) / L, ny = (x1 - x0) / L;
    const P = [[x0, y0]]; for (let i = 1; i < n; i++) { const k = i / n, o = (r() - 0.5) * 34 * Math.sin(Math.PI * Math.min(1, k + 0.15)); P.push([x0 + (x1 - x0) * k + nx * o, y0 + (y1 - y0) * k + ny * o]); } P.push([x1, y1]);
    const path = (Q) => { g.beginPath(); Q.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke(); };
    const forks = []; for (let i = 2; i < n - 1; i++) if (r() < 0.3) { const s = r() < 0.5 ? -1 : 1; let p = P[i]; const F = [p]; for (let j = 0; j < 4; j++) { p = [p[0] + (x1 - x0) / n * 0.7 + nx * s * (8 + r() * 14), p[1] + (y1 - y0) / n * 0.7 + ny * s * (8 + r() * 14)]; F.push(p); } forks.push(F); }
    g.lineJoin = 'round'; g.lineCap = 'round';
    for (const [k, col, al] of [[7, c, 0.16], [3, c, 0.6], [1, [255, 255, 255], 1]]) { g.strokeStyle = rgba(col, a * al); g.lineWidth = w * k; path(P); g.lineWidth = Math.max(0.6, w * k * 0.45); forks.forEach(path); }
  }
  function feather(g, x, y, ang, len, c, a, dark) {
    if (a <= 0) return;
    g.save(); g.translate(x, y); g.rotate(ang);
    const w = len * 0.17, q = g.createLinearGradient(0, 0, len, 0); q.addColorStop(0, rgba(dark, a)); q.addColorStop(0.55, rgba(c, a)); q.addColorStop(1, rgba([255, 120, 72], a));
    g.fillStyle = q; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(len * 0.25, -w * 1.2, len * 0.8, -w, len, 0); g.bezierCurveTo(len * 0.8, w * 0.7, len * 0.3, w * 0.9, 0, 0); g.fill();
    if (len > 45) { g.strokeStyle = rgba([70, 0, 6], a * 0.8); g.lineWidth = 1.2; g.stroke(); }
    g.strokeStyle = rgba([255, 225, 205], a * 0.7); g.lineWidth = Math.max(0.6, len * 0.012); g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.95, 0); g.stroke();
    g.restore();
  }
  /** 円にそった、しっぽの細い三日月 */
  function sweep(g, r, q, len, w, c, a) {
    const N = 26; g.fillStyle = rgba(c, a); g.beginPath();
    for (let j = 0; j <= N; j++) { const u = j / N, h = w * Math.sin(Math.PI * Math.pow(u, 1.8)) / 2; g.lineTo(Math.cos(q + u * len) * (r + h), Math.sin(q + u * len) * (r + h)); }
    for (let j = N; j >= 0; j--) { const u = j / N, h = w * Math.sin(Math.PI * Math.pow(u, 1.8)) / 2; g.lineTo(Math.cos(q + u * len) * (r - h), Math.sin(q + u * len) * (r - h)); }
    g.fill();
  }
  /** ゆらぐ炎の舌（ph で左右にうねる） */
  function flame(g, x, y, w, h, c, a, ph) {
    if (a <= 0 || h <= 0) return;
    const q = g.createLinearGradient(0, y, 0, y - h); q.addColorStop(0, rgba(c, 0)); q.addColorStop(0.3, rgba(c, a)); q.addColorStop(0.7, rgba(c, a * 0.6)); q.addColorStop(1, rgba(c, 0));
    const N = 14, sway = (u) => Math.sin(ph + u * 4.2) * w * 0.75 * u, half = (u) => w * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + u * 0.84)), 0.9) * (1 - u * 0.35);
    g.fillStyle = q; g.beginPath();
    for (let k = 0; k <= N; k++) { const u = k / N; g.lineTo(x + sway(u) - half(u), y - h * u); }
    for (let k = N; k >= 0; k--) { const u = k / N; g.lineTo(x + sway(u) + half(u), y - h * u); }
    g.fill();
  }

  // ---------- 属性ごと。c = { g, W, H, x, y, R, t } ----------
  const gather = list(70, 11, (r) => ({ a: r() * TAU, d: 750 + r() * 950, l: 420 + r() * 380, r: 0.75 + r() * 0.6, s: 0.5 + r(), v: r() }));
  const spray = list(90, 23, (r) => ({ a: r() * TAU, v: 0.35 + r() * 0.95, l: 700 + r() * 900, s: 0.4 + r(), w: r(), q: r() * TAU }));
  /** 力が集まる粒 */
  function inflow(c, draw) { for (const p of gather) { const k = (c.t - p.d) / p.l; if (k <= 0 || k >= 1) continue; const e = 1 - k * k, a = p.a + k * 1.3, R = c.R * 1.5 * p.r * e; draw(c.x + Math.cos(a) * R, c.y + Math.sin(a) * R, a, fade(k, 0.25, 0.15), p); } }
  /** はじける粒 */
  function burst(c, at, size, draw) { for (const p of spray) { const k = (c.t - at) / p.l; if (k <= 0 || k >= 1) continue; const R = c.R * size * p.v * out(k); draw(c.x + Math.cos(p.a) * R, c.y + Math.sin(p.a) * R, p.a, (1 - k) * (1 - k), p, k); } }

  const KIND = {
    // 影と風: 紫と緑の斬撃が次々に交わり、生まれたあとは風の輪が回る
    chikage(c) {
      const { g, x, y, R, t } = c, P = [138, 76, 255], G = [70, 230, 140];
      inflow(c, (px, py, a, al, p) => { const L = 26 + 40 * p.s; g.strokeStyle = rgba(p.v < 0.5 ? P : G, al * 0.8); g.lineWidth = 1 + p.s * 1.4; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a - 0.5) * L, py + Math.sin(a - 0.5) * L); g.stroke(); });
      glow(g, x, y, R * 1.7, [80, 30, 170], 0.75 * clamp((t - 900) / 1100) * (1 - 0.45 * clamp((t - 3300) / 900)));
      for (let i = 0; i < 7; i++) { const k = (t - HIT - i * 125) / 330; if (k > 0 && k < 1) slash(g, x + Math.cos(i * 2.4) * 26, y + Math.sin(i * 2.4) * 22, i * 2.2 + 0.5, R * 2.7 * out(k * 2.2), 9 * (1 - k), i % 2 ? G : P, 1 - k * k, i % 2 ? 0.1 : -0.1); }
      for (const [i, ang] of [[0, 0.72], [1, -0.72]]) { const k = (t - BORN - i * 70) / 620; if (k > 0 && k < 1) slash(g, x, y, ang, R * 3.8 * out(k * 3), 20 * (1 - k), i ? G : P, 1 - k * k, i ? 0.05 : -0.05); }
      burst(c, BORN, 2, (px, py, a, al, p) => slash(g, px, py, a + p.q * 0.2, 16 + 18 * p.s, 2.4, p.w < 0.5 ? P : G, al, 0.12));
      const k = clamp((t - BORN) / 500), sp = t / 1000;
      if (k > 0) for (let i = 0; i < 6; i++) { const q = sp * (i % 2 ? 2.1 : 1.6) + i * 1.05, r = R * (0.86 + 0.09 * i) * (0.6 + 0.4 * out(k)); g.save(); g.translate(x, y); g.rotate(-0.35); g.scale(1, 0.72); for (const [w, col, al] of [[17, i % 2 ? G : P, 0.22], [8, i % 2 ? G : P, 0.95], [3, [255, 255, 255], 0.9]]) sweep(g, r, q, 1.75, w, col, k * al); g.restore(); }
    },
    // 氷: 結晶が伸びて砕け、うしろに大きな雪の結晶が開く
    hyokajo(c) {
      const { g, x, y, R, t } = c, I = [130, 210, 255], B = [60, 140, 255];
      inflow(c, (px, py, a, al, p) => flake(g, px, py, 3 + 6 * p.s, a * 2, p.v < 0.5 ? I : [230, 246, 255], al, 1.1));
      glow(g, x, y, R * 1.7, B, 0.6 * clamp((t - 900) / 1100) * (1 - 0.4 * clamp((t - 3300) / 900)));
      spikes.forEach((p, i) => { const k = out((t - HIT - p.d) / 520), z = clamp((t - BORN) / 60); if (k > 0 && z < 1) shard(g, x + Math.cos(p.a) * R * 0.2, y + Math.sin(p.a) * R * 0.2, p.a, R * p.l * k, R * p.w, i % 3 ? I : [214, 242, 255], (1 - z) * 0.95); });
      burst(c, BORN, 2.6, (px, py, a, al, p) => shard(g, px, py, a + p.q, 12 + 26 * p.s, 3 + 4 * p.w, p.w < 0.5 ? I : [220, 244, 255], al));
      const w = (t - HIT) / 700; if (w > 0 && w < 1) { g.strokeStyle = rgba(I, (1 - w) * 0.9); g.lineWidth = 7 * (1 - w); g.beginPath(); g.arc(x, y, R * 1.7 * out(w), 0, TAU); g.stroke(); }
      const k = out((t - BORN) / 700); if (k > 0) { g.shadowColor = rgba(B, 1); g.shadowBlur = 14; flake(g, x, y, R * 1.32 * k, (t - BORN) * 0.00006, [170, 226, 255], 0.9 * k, 2.6, true); g.shadowBlur = 0; }
      const s = clamp((t - BORN) / 700); if (s > 0) for (const p of snow) { const yy = ((p.y + t * 0.00007 * p.s) % 1) * c.H, xx = p.x * c.W + Math.sin(t / 900 + p.q) * 14; flake(g, xx, yy, 2 + 4 * p.s, p.q + t / 1600, [200, 232, 255], 0.55 * s, 0.9); }
    },
    // 黒い雷と炎: 上から何度も落ち、足もとで黒紫の炎が燃える
    kokurai(c) {
      const { g, x, y, R, t } = c, V = [168, 90, 255], D = [90, 20, 160];
      inflow(c, (px, py, a, al, p) => { if (p.v < 0.35) bolt(g, px, py, px - Math.cos(a) * 34, py - Math.sin(a) * 34, Math.floor(p.a * 999) + Math.floor(c.t / 60), 0.8, V, al); else glow(g, px, py, 5 + 7 * p.s, V, al); });
      glow(g, x, y, R * 1.8, D, 0.8 * clamp((t - 900) / 1100) * (1 - 0.35 * clamp((t - 3300) / 900)));
      const f = clamp((t - HIT) / 500); if (f > 0) for (const p of tongues) { const e = 1 - p.x * p.x, h = R * p.h * f * (0.35 + 0.65 * e) * (0.8 + 0.2 * Math.sin(t / 130 + p.q)); flame(g, x + p.x * R * 1.55, y + R * (0.9 + 0.22 * e) + p.o * 16, R * p.w, h, p.c > 0.8 ? [236, 190, 255] : p.c > 0.45 ? V : D, p.c > 0.8 ? 0.4 : p.c > 0.45 ? 0.45 : 0.8, p.q - t / 190); }
      for (const [i, at, ox, w] of [[0, HIT, 0, 2.2], [1, HIT + 230, -0.9, 1.4], [2, HIT + 430, 0.8, 1.4], [3, HIT + 640, 0.1, 1.8], [4, BORN, 0, 4.4], [5, BORN + 50, -1.1, 2], [6, BORN + 90, 1.1, 2]]) {
        const k = (t - at) / (i > 3 ? 560 : 260); if (k <= 0 || k >= 1) continue;
        const tx = x + ox * R * 0.75, ty = ox && i > 3 ? y + R * 0.95 : y;
        bolt(g, x + ox * R * 1.3 + 20, -20, tx, ty, i * 77 + Math.floor(k * 3), w, V, 1 - k * k); glow(g, tx, ty, R * (i === 4 ? 1.8 : 0.8), [215, 170, 255], (1 - k) * 0.8);
      }
      burst(c, BORN, 2.2, (px, py, a, al, p) => { g.strokeStyle = rgba(p.w < 0.5 ? V : [240, 220, 255], al); g.lineWidth = 1 + p.s; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * 20 * p.s, py + Math.sin(a) * 20 * p.s); g.stroke(); });
      if (t > BORN + 300) { const n = Math.floor(t / 90), r = seeded(n); for (let i = 0; i < 3; i++) { const a = r() * TAU, b = a + 0.5 + r() * 0.7; bolt(g, x + Math.cos(a) * R * 0.74, y + Math.sin(a) * R * 0.74, x + Math.cos(b) * R * (0.95 + r() * 0.4), y + Math.sin(b) * R * (0.95 + r() * 0.4), n * 7 + i, 1.1, V, 0.85); } }
    },
    // 赤い翼: 羽根の矢が降りそそぎ、生まれた瞬間に翼が開く
    hiyoku(c) {
      const { g, x, y, R, t } = c, E = [255, 60, 46], K = [120, 8, 12];
      inflow(c, (px, py, a, al, p) => feather(g, px, py, a + 2.2, 14 + 16 * p.s, E, al, K));
      glow(g, x, y, R * 1.8, [190, 26, 20], 0.7 * clamp((t - 900) / 1100) * (1 - 0.4 * clamp((t - 3300) / 900)));
      for (const p of arrows) { const k = (t - HIT - p.d) / 260; if (k <= 0 || k >= 1) continue; const sx = x + p.x * R * 1.6, sy = -40, ex = x + p.x * R * 0.35, ey = y, e = k * k, px = sx + (ex - sx) * e, py = sy + (ey - sy) * e, a = Math.atan2(ey - sy, ex - sx); g.strokeStyle = rgba(E, 0.45); g.lineWidth = 5; g.beginPath(); g.moveTo(px - Math.cos(a) * 80, py - Math.sin(a) * 80); g.lineTo(px, py); g.stroke(); feather(g, px - Math.cos(a) * 40, py - Math.sin(a) * 40, a, 44, E, 1, K); glow(g, px, py, 14, [255, 170, 120], 0.8); }
      const b = (t - HIT) / 520; if (b > 0 && b < 1) glow(g, x, y, R * 1.6 * out(b), [255, 120, 60], (1 - b) * 0.85);
      const k = (t - BORN) / 620; if (k > 0) { const o = out(k), flap = Math.sin((t - BORN) / 420) * 0.05 * clamp(k);
        g.globalCompositeOperation = 'source-over';
        for (const s of [-1, 1]) for (let row = 0; row < 2; row++) for (let i = 0; i < 10; i++) { const u = i / 9, a = -1.32 + u * 1.75 + flap + (1 - o) * 0.9, L = R * (row ? 0.72 : 1.32) * (1 - 0.42 * u) * (0.35 + 0.65 * o), bx = R * (0.5 + 0.1 * (1 - u)), by = -R * 0.28 + u * R * 0.5; g.save(); g.translate(x, y); g.scale(s, 1); feather(g, bx, by, a, L, row ? [214, 34, 26] : [236, 40, 30], 0.98 * clamp(k * 2.5), K); g.restore(); }
        g.globalCompositeOperation = 'lighter'; }
      burst(c, BORN, 2.4, (px, py, a, al, p, q) => p.w < 0.45 ? feather(g, px, py + q * q * 60, a + q * 3 + p.q, 18 + 18 * p.s, E, al, K) : glow(g, px, py - q * 40, 4 + 5 * p.s, [255, 150, 70], al));
      const s = clamp((t - BORN) / 700); if (s > 0) for (const p of snow) { const yy = 1 - ((p.y + t * 0.00011 * p.s) % 1); glow(g, p.x * c.W + Math.sin(t / 500 + p.q) * 12, yy * c.H, 2.5 + 4 * p.s, [255, 120, 60], 0.7 * s); }
    },
  };
  const spikes = list(22, 5, (r, i) => ({ a: (i + r() * 0.7) / 22 * TAU, d: r() * 380, l: 0.75 + r() * 0.75, w: 0.05 + r() * 0.06 }));
  const snow = list(46, 9, (r) => ({ x: r(), y: r(), s: 0.4 + r(), q: r() * TAU }));
  const tongues = list(54, 17, (r, i) => ({ x: (i + r()) / 54 * 2 - 1, h: 0.6 + r() * 1.2, w: 0.07 + r() * 0.12, o: r(), q: r() * TAU, c: r() }));
  const arrows = list(16, 31, (r, i) => ({ d: i * 44, x: r() * 2 - 1 }));

  function start(cv, id, opt) {
    const g = cv.getContext('2d'), draw = KIND[id];
    let raf = 0, t0 = performance.now(), fixed = null;
    const paint = (t) => {
      const W = cv.clientWidth, H = cv.clientHeight, dpr = Math.min(2, root.devicePixelRatio || 1);
      if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, W, H); g.globalCompositeOperation = 'lighter';
      if (draw) draw({ g, W, H, x: W / 2, y: opt.y(), R: Math.min(W * 0.33, H * 0.3, 150), t });
    };
    const loop = () => { paint(fixed == null ? performance.now() - t0 : fixed); raf = opt.still != null ? 0 : requestAnimationFrame(loop); };
    if (opt.still != null) fixed = opt.still;
    loop();
    return { at(ms) { fixed = ms; paint(ms); }, stop() { cancelAnimationFrame(raf); raf = 0; } };
  }
  root.FuseFX = { start, has: (id) => !!KIND[id] };
})(window);
