// 星喚の塔 — 詠唱の文字。独自の文字（1 字 = 5×9 ドットの線）と、独自の言葉で、頭の上に 1 節ずつ光らせる
(function (root) {
  'use strict';
  // 文字: [x1,y1,x2,y2] の線の集まり。縦の柱に、枝・ひし形・点が付く形
  const G = {
    a: [[2, 0, 2, 8], [0, 4, 2, 2], [2, 2, 4, 4]],
    e: [[3, 0, 3, 8], [3, 2, 0, 4], [3, 5, 0, 7]],
    i: [[2, 2, 4, 4], [4, 4, 2, 6], [2, 6, 0, 4], [0, 4, 2, 2], [2, 0, 2, 0], [2, 8, 2, 8]],
    o: [[0, 0, 4, 8], [4, 0, 0, 8], [0, 0, 0, 3], [4, 5, 4, 8]],
    u: [[0, 8, 2, 0], [2, 0, 4, 8], [2, 4, 2, 8]],
    v: [[0, 1, 2, 3], [2, 3, 4, 1], [0, 4, 2, 6], [2, 6, 4, 4], [2, 6, 2, 8]],
    l: [[2, 0, 2, 8], [2, 3, 4, 1], [2, 8, 0, 6]],
    n: [[0, 2, 4, 0], [2, 1, 2, 8], [0, 6, 4, 4]],
    r: [[1, 8, 1, 0], [1, 0, 4, 3], [4, 3, 4, 8], [1, 5, 2, 5]],
    s: [[4, 0, 1, 2], [1, 2, 3, 4], [3, 4, 0, 6], [0, 6, 0, 8], [4, 7, 4, 8]],
    t: [[0, 0, 2, 2], [4, 0, 2, 2], [2, 2, 2, 8], [0, 8, 4, 8]],
    k: [[0, 0, 0, 8], [0, 4, 4, 1], [4, 1, 4, 8]],
    h: [[2, 0, 0, 2], [0, 2, 2, 4], [2, 4, 4, 6], [4, 6, 2, 8], [4, 0, 4, 3], [0, 5, 0, 8]],
    m: [[0, 0, 4, 3], [4, 3, 0, 6], [0, 0, 0, 8], [4, 6, 4, 8]],
  };
  // 灰の古語: asha 灰 / vael 目ざめよ / neir 名のない / loma 火 / toriel 継ぐ / oru わが手 / kaeth 集え / solha すべて / nahem 還る
  const VERSE = {
    kaijin: { lines: ['asha vael', 'neir loma toriel', 'oru kaeth solha asha nahem'], ja: ['灰よ、目ざめよ', '名もなき火を継ぎ', 'わが手に集え、すべては灰へ還る'], glow: '#9a4dff', lit: '#fff4ff' },
  };
  function line(g, x0, y0, x1, y1) { let dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, e = dx + dy; for (;;) { g.fillRect(x0, y0, 1, 1); if (x0 === x1 && y0 === y1) return; const q = 2 * e; if (q >= dy) { e += dy; x0 += sx; } if (q <= dx) { e += dx; y0 += sy; } } }
  /** 1 節の字の並び: [{ c, x }] と幅。単語の間は、まん中の点 */
  function layout(text) { let x = 0; const out = []; for (const c of text) { out.push({ c, x }); x += c === ' ' ? 4 : 6; } return { out, w: x - 1 }; }
  function make(tech, dur) {
    const V = VERSE[tech] || VERSE.kaijin, L = V.lines.map(layout), n = V.lines.reduce((a, l) => a + l.length, 0), W = Math.max(...L.map(l => l.w)) + 12, H = 34, S = 3;
    const el = document.createElement('canvas'); el.width = W * S; el.height = H * S; el.style.width = W * 1.7 + 'px'; el.style.height = H * 1.7 + 'px';
    const g = el.getContext('2d'), T = []; let t0 = 0.06;
    for (const l of V.lines) { const d = (dur - 0.3) * (0.5 / V.lines.length + 0.5 * l.length / n); T.push([t0, d]); t0 += d; }       // 短い節も、読める長さだけ残す
    const glyph = (c, x, y, col) => { g.fillStyle = col; if (c === ' ') { g.fillRect(x + 1, y + 4, 1, 1); return; } for (const s of G[c] || []) line(g, x + s[0], y + s[1], x + s[2], y + s[3]); };
    return {
      el, text: V,
      draw(t) {
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, el.width, el.height);
        L.forEach((l, i) => {
          const [a, d] = T[i], u = (t - a) / (d * 0.86), out = t - a - d;       // u = 光が進んだ割合、out = 唱え終わってからの秒
          if (t < a || out > 0.45) return;
          const x0 = Math.round((W - l.w) / 2), up = out > 0 ? out / 0.45 : 0, y0 = 22 - Math.round(up * 12), ap = Math.min(1, (t - a) / 0.12);
          l.out.forEach((q, k) => {
            const p = k / l.out.length, lit = u > p, fresh = lit ? Math.max(0, 1 - (u - p) * 5) : 0, gone = up ? Math.max(0, Math.min(1, 1.5 - up * 1.6 - (1 - p) * 0.5)) : 1;
            if (gone <= 0) return;
            const y = y0 - Math.round(fresh);
            g.setTransform(S, 0, 0, S, 0, 0); g.globalAlpha = ap * gone; g.shadowBlur = 0;
            for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) glyph(q.c, x0 + q.x + dx, y + dy, lit ? 'rgba(70,16,140,.9)' : 'rgba(24,14,40,.75)');
            if (lit) { g.shadowColor = V.glow; g.shadowBlur = 9 + fresh * 12; }
            glyph(q.c, x0 + q.x, y, lit ? V.lit : 'rgba(214,206,226,.8)');
          });
        });
        g.globalAlpha = 1; g.shadowBlur = 0;
      },
    };
  }
  root.Incant = { make, VERSE, GLYPHS: G };
})(window);
