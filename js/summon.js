/* 星喚の塔 — 召喚（第115版）。影の大狼を、小さいキャンバスに毎コマ描く。絵のファイルは使わない。
   Summon.wolf(g, o): g = 200×150 の 2D コンテキスト。o = { t 秒, open 口の開き 0〜1, up せり上がり 0〜1, glow 口の光 0〜1, gone 消える 0〜1 }。右向き */
(function (root) {
  'use strict';
  const W = 200, H = 150;
  const P = { deep: '#1a1336', body: '#281f50', mid: '#443682', lit: '#6f58c4', rim: '#a98cff', hi: '#e6dcff' };
  const poly = (g, pts, col) => { g.fillStyle = col; g.beginPath(); pts.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); g.closePath(); g.fill(); };
  /** ふくらみのある先細りの毛束。(x,y) から角度 a へ長さ l、根もとの幅 w、反り b */
  const lock = (g, x, y, a, l, w, b, col) => {
    const c = Math.cos(a), s = Math.sin(a), px = -s, py = c, ex = x + c * l + px * b, ey = y + s * l + py * b, mx = x + c * l * 0.5, my = y + s * l * 0.5;
    g.fillStyle = col; g.beginPath(); g.moveTo(x + px * w / 2, y + py * w / 2);
    g.quadraticCurveTo(mx + px * (w * 0.55 - b * 0.35), my + py * (w * 0.55 - b * 0.35), ex, ey);
    g.quadraticCurveTo(mx - px * (w * 0.45 + b * 0.35), my - py * (w * 0.45 + b * 0.35), x - px * w / 2, y - py * w / 2); g.closePath(); g.fill();
  };
  // たてがみ: [x, y, 角度, 長さ, 幅, 反り, 段]
  const MANE = [];
  for (let k = 0; k < 3; k++) for (let i = 0; i < 11; i++) { const q = i / 10; MANE.push([78 - k * 9 - q * 22 + (k ? 0 : 6), 40 + q * 74 + k * 3, Math.PI * (1.17 - q * 0.36) + (i % 2 ? 0.1 : -0.08), 50 - k * 10 + (i % 3) * 8, 22 - k * 3, (i % 2 ? 9 : -7), k]); }
  let tmp = null;
  function wolf(g, o) {
    if (!tmp) { tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H; }
    const c = tmp.getContext('2d', { willReadFrequently: true }), t = o.t || 0, open = o.open || 0, up = o.up == null ? 1 : o.up;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H);
    c.translate(0, (1 - up) * 140 + Math.sin(t * 5) * 1.2);
    const wav = (i) => Math.sin(t * 7 + i * 1.3) * 0.07;
    // うしろの毛（外側ほど明るいふち）
    MANE.forEach((m, i) => { if (m[6] === 0) lock(c, m[0], m[1], m[2] + wav(i), m[3] + 4, m[4] + 4, m[5], P.lit); });
    MANE.forEach((m, i) => { if (m[6] === 0) lock(c, m[0], m[1], m[2] + wav(i), m[3], m[4], m[5], P.body); });
    // 首と胸
    poly(c, [[60, 34], [92, 46], [104, 80], [118, 118], [122, 152], [30, 152], [34, 96]], P.body);
    MANE.forEach((m, i) => { if (m[6] === 1) lock(c, m[0], m[1], m[2] + wav(i), m[3], m[4], m[5], i % 2 ? P.mid : P.deep); });
    for (let i = 0; i < 6; i++) lock(c, 98 - i * 9, 92 + i * 7, 1.45 + i * 0.1 + wav(i) * 0.8, 30 + (i % 2) * 8, 15, i % 2 ? 5 : -4, i % 2 ? P.mid : P.deep);   // 胸の毛
    // 下あご（(100,78) を軸に開く）
    const ja = 0.1 + open * 0.62;
    c.save(); c.translate(98, 76); c.rotate(ja);
    poly(c, [[-14, -4], [8, -2], [28, -3], [34, 0], [31, 7], [20, 11], [4, 15], [-12, 17]], P.body);
    poly(c, [[-8, 11], [4, 13], [20, 9], [31, 5], [30, 8], [20, 12.5], [4, 17], [-10, 19]], P.lit);
    for (const [x, h] of [[27, 10], [19, 5], [12, 5]]) poly(c, [[x - 3, -2], [x + 3, -2], [x + 1, -2 - h]], P.hi);
    c.restore();
    // 口の中の光
    if (o.glow > 0) { const r = c.createRadialGradient(116, 80 + open * 8, 0, 116, 80 + open * 8, 22 * o.glow + 1); r.addColorStop(0, '#ffffff'); r.addColorStop(0.45, '#c9a8ff'); r.addColorStop(0.8, '#7a4cff'); r.addColorStop(1, 'rgba(122,76,255,0)'); c.fillStyle = r; c.beginPath(); c.arc(116, 80 + open * 8, 22 * o.glow + 1, 0, 7); c.fill(); }
    // 頭（上あごは口を開くと少し上がる）
    c.save(); c.translate(84, 66); c.rotate(-open * 0.2); c.translate(-84, -66);
    poly(c, [[52, 44], [40, 6], [64, 26]], P.lit); poly(c, [[55, 42], [44, 12], [66, 30]], P.deep);                      // 奥の耳
    poly(c, [[54, 52], [60, 30], [74, 24], [88, 27], [97, 38], [108, 43], [128, 47], [135, 53], [134, 64], [126, 71], [110, 74], [98, 80], [84, 88], [62, 86]], P.body);
    poly(c, [[64, 34], [66, 0], [87, 34]], P.lit); poly(c, [[67, 36], [69, 8], [84, 36]], P.body); poly(c, [[71, 34], [71, 16], [79, 35]], P.mid);   // 手前の耳
    poly(c, [[76, 25], [88, 27], [97, 38], [108, 43], [128, 47], [134, 52], [124, 53], [108, 49], [95, 45], [84, 35]], P.lit);    // 鼻すじの光
    poly(c, [[78, 24.5], [88, 27], [97, 38], [108, 43], [128, 47], [128, 49], [108, 45.5], [95, 40.5], [87, 30]], P.rim);
    poly(c, [[60, 60], [82, 62], [104, 68], [92, 78], [80, 88], [62, 86]], P.mid);                                      // ほお
    for (let i = 0; i < 4; i++) lock(c, 82 - i * 5, 66 + i * 6, 2.5 + i * 0.12 + wav(i + 3), 24 + i * 3, 11, -4, i % 2 ? P.mid : P.deep);
    poly(c, [[126, 46], [134, 49], [137, 54], [134, 59], [127, 55]], P.deep);                                                      // 鼻
    for (const [x, h] of [[127, 12], [119, 6], [112, 6], [105, 5]]) poly(c, [[x - 3.4, 69], [x + 3.4, 69], [x, 69 + h]], P.hi);
    poly(c, [[78, 42], [100, 51], [95, 58], [84, 55]], P.deep);                                                       // 目
    poly(c, [[82, 46], [98, 52], [91, 55], [85, 52]], '#ffffff'); poly(c, [[80, 43.5], [99, 51.5], [85, 48.5]], '#b48cff');
    c.strokeStyle = 'rgba(180,140,255,.9)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(83, 47); c.quadraticCurveTo(70, 41 + Math.sin(t * 9) * 2, 50, 42 + Math.sin(t * 6) * 3); c.stroke();   // 目の光の尾
    c.restore();
    // 額の三日月
    c.save(); c.translate(84, 66); c.rotate(-open * 0.2); c.translate(-84, -66); c.fillStyle = P.hi; c.beginPath(); c.arc(77, 34, 4.6, 0.6, 4.2); c.arc(79.4, 32.6, 4, 4.0, 0.9, true); c.fill(); c.restore();
    // ドットにそろえる: 半透明をなくし、下のはしは影に溶かす
    const im = c.getImageData(0, 0, W, H), d = im.data, gone = o.gone || 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, n = ((x * 7 + y * 13 + (x * y) % 11) % 17) / 17, low = y > 122 ? (y - 122) / 28 : 0;
      d[i + 3] = d[i + 3] > 120 && n >= Math.max(low, gone * 1.1) ? 255 : 0;
    }
    g.clearRect(0, 0, W, H); g.putImageData(im, 0, 0);
  }
  root.Summon = { W, H, wolf };
})(window);
