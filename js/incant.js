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
    kaijin: { lines: ['asha vael', 'neir loma toriel', 'oru kaeth solha asha nahem'], ja: ['灰よ、目ざめよ', '名もなき火を継ぎ', 'わが手に集え、すべては灰へ還る'], glow: '#9a4dff', lit: '#fff4ff', rim: 'rgba(70,16,140,.9)' },
    // 第113版。sirek 踊れ / tauren 雷 / sheth 裂け / kaeril 天 / luma 光 / haeli めぐれ / menir 傷 / oreth ふさげ / torvael 槌となれ / heth 闇 / karos 打て
    //          iseth 氷 / ruen 盾 / othar ひとつ / harth 友 / kelin 守れ / haeru 羽 / sirel 舞え / runa 赤い / vaeth 翼 / solin 覆え / nokt 影 / umra われ / selu 隠せ
    kaen: { lines: ['loma sirek', 'kaeth oru loma'], ja: ['火よ、踊れ', '集え、わが手の火'], glow: '#ff6a1e', lit: '#fff3d0', rim: 'rgba(140,34,6,.92)' },
    raigeki: { lines: ['tauren vael', 'kaeril sheth'], ja: ['雷よ、目ざめよ', '天を裂け'], glow: '#4aa8ff', lit: '#f4fbff', rim: 'rgba(16,52,140,.92)' },
    iyashi: { lines: ['luma haeli', 'solha menir oreth'], ja: ['光よ、めぐれ', 'すべての傷をふさげ'], glow: '#4be08a', lit: '#fdffe2', rim: 'rgba(16,92,58,.92)' },
    seiken: { lines: ['luma torvael', 'heth karos'], ja: ['光よ、槌となれ', '闇を打て'], glow: '#ffc83c', lit: '#fffdf0', rim: 'rgba(128,78,8,.92)' },
    kokurai: { lines: ['asha vael tauren', 'neir loma kaeril sheth', 'solha kaeth heth nahem'], ja: ['灰よ、雷を目ざめさせよ', '名もなき火よ、天を裂け', 'すべてを集め、闇へ還せ'], glow: '#b04dff', lit: '#f2ecff', rim: 'rgba(48,12,128,.94)' },
  };
  function line(g, x0, y0, x1, y1) { let dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, e = dx + dy; for (;;) { g.fillRect(x0, y0, 1, 1); if (x0 === x1 && y0 === y1) return; const q = 2 * e; if (q >= dy) { e += dy; x0 += sx; } if (q <= dx) { e += dx; y0 += sy; } } }
  /** 1 節の字の並び: [{ c, x }] と幅。単語の間は、まん中の点 */
  function layout(text) { let x = 0; const out = []; for (const c of text) { out.push({ c, x }); x += c === ' ' ? 4 : 6; } return { out, w: x - 1 }; }
  function make(tech, dur, fit) {
    const V = VERSE[tech] || VERSE.kaijin, L = V.lines.map(layout), n = V.lines.reduce((a, l) => a + l.length, 0), W = Math.max(...L.map(l => l.w)) + 12, H = 34, S = 3, Q = Math.max(1.25, Math.min(1.7, (fit || 1e9) / W));      // Q = 1 ドットの大きさ。第113版: 画面の幅に合わせて縮める
    const el = document.createElement('canvas'); el.width = W * S; el.height = H * S; el.style.width = W * Q + 'px'; el.style.height = H * Q + 'px';
    const g = el.getContext('2d'), T = []; let t0 = 0.06;
    for (const l of V.lines) { const d = (dur - 0.3) * (0.5 / V.lines.length + 0.5 * l.length / n); T.push([t0, d]); t0 += d; }       // 短い節も、読める長さだけ残す
    const glyph = (c, x, y, col) => { g.fillStyle = col; if (c === ' ') { g.fillRect(x + 1, y + 4, 1, 1); return; } for (const s of G[c] || []) line(g, x + s[0], y + s[1], x + s[2], y + s[3]); };
    return {
      el, text: V, w: W * Q, h: H * Q,
      draw(t) {
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, el.width, el.height);
        L.forEach((l, i) => {
          const [a, d] = T[i], u = (t - a) / ((d - 0.16) * 0.92), out = t - a - d + 0.16;       // u = 光が進んだ割合、out = 唱え終わってからの秒
          if (t < a || out > 0.16) return;
          const x0 = Math.round((W - l.w) / 2), up = out > 0 ? out / 0.16 : 0, y0 = 22 - Math.round(up * 8)      /* 第113版: 前の節は、次の節が出る前に消える */, ap = Math.min(1, (t - a) / 0.1);
          l.out.forEach((q, k) => {
            const p = k / l.out.length, lit = u > p, fresh = lit ? Math.max(0, 1 - (u - p) * 5) : 0, gone = up ? Math.max(0, Math.min(1, 1.5 - up * 1.6 - (1 - p) * 0.5)) : 1;
            if (gone <= 0) return;
            const y = y0 - Math.round(fresh);
            g.setTransform(S, 0, 0, S, 0, 0); g.globalAlpha = ap * gone; g.shadowBlur = 0;
            for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]) glyph(q.c, x0 + q.x + dx, y + dy, lit ? V.rim : 'rgba(16,10,26,.9)');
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
