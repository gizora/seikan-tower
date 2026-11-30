/* 星喚の塔 — 空に浮かぶ待機所の絵（第19版）。
   すべて SVG の文字列で描く（拡大しても劣化しない）。斜め上から見下ろした見え方（クォータービュー風）。
   地面の座標がそのまま画面の座標で、高さ z は上にずらして描く（画面の y = 地面の y - z）。
   施設は Lv0（更地）〜 Lv5 の6段階。plot(key, lv) が、その施設の足もと中心を (0,0) とした絵を返す。 */
(function (root) {
  'use strict';
  const OL = '#2b231d';                       // 輪郭線の色
  const C = {
    st1: '#c9c3b6', st2: '#aaa497', st3: '#8a857a', st4: '#6c675e',      // 石（明るい→暗い）
    wd1: '#a8723f', wd2: '#8a5a32', wd3: '#6a4224',                      // 木
    red: '#b5482f', red2: '#8e3522', brn: '#8a5a3a', brn2: '#6a4229', sla: '#5f6d80', sla2: '#4a5668',
    gr1: '#8fb35a', gr2: '#76994a', gr3: '#5f7f3c', dirt: '#b89363', dirt2: '#9c7a4f',
    wall: '#e8dcc4', beam: '#5a3a22', glass: 'rgba(150,215,240,.55)', gold: '#e8c45a', gold2: '#b8902e',
    blue: '#5ec8ff', blue2: '#2f8fd8', white: '#f4f1ea',
  };
  const f = (n) => Math.round(n * 10) / 10;
  const attrs = (a) => Object.entries(a).filter(([, v]) => v !== undefined && v !== null && v !== false).map(([k, v]) => `${k}="${v}"`).join(' ');
  const el = (tag, a, inner) => inner === undefined ? `<${tag} ${attrs(a)}/>` : `<${tag} ${attrs(a)}>${inner}</${tag}>`;
  const poly = (pts, fill, extra) => el('polygon', Object.assign({ points: pts.map(p => f(p[0]) + ',' + f(p[1])).join(' '), fill, stroke: OL, 'stroke-width': 1.6, 'stroke-linejoin': 'round' }, extra || {}));
  const rect = (x, y, w, h, fill, extra) => el('rect', Object.assign({ x: f(x), y: f(y), width: f(w), height: f(h), fill, stroke: OL, 'stroke-width': 1.6, 'stroke-linejoin': 'round' }, extra || {}));
  const ell = (cx, cy, rx, ry, fill, extra) => el('ellipse', Object.assign({ cx: f(cx), cy: f(cy), rx: f(rx), ry: f(ry), fill, stroke: OL, 'stroke-width': 1.6 }, extra || {}));
  const path = (d, fill, extra) => el('path', Object.assign({ d, fill, stroke: OL, 'stroke-width': 1.6, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, extra || {}));
  const line = (x1, y1, x2, y2, w, color) => el('line', { x1: f(x1), y1: f(y1), x2: f(x2), y2: f(y2), stroke: color || OL, 'stroke-width': w || 1.6, 'stroke-linecap': 'round' });
  const g = (inner, extra) => el('g', extra || {}, inner);
  const glow = (cx, cy, r, color, cls) => el('ellipse', { cx: f(cx), cy: f(cy), rx: f(r), ry: f(r * 0.6), fill: color, opacity: 0.55, filter: 'url(#bm-blur)', class: cls || 'bm-glow' });

  // ---------- 基本の形 ----------
  /** 箱: 足もとの中心 (x,y)、幅 w、奥行き d、高さ h。見えるのは前の面と上の面 */
  function box(x, y, w, d, h, front, top, extra) {
    const yf = y + d / 2, yb = y - d / 2;
    return rect(x - w / 2, yb - h, w, d, top || front) + rect(x - w / 2, yf - h, w, h, front, extra);
  }
  /** 円柱: 中心 (x,y)、半径 r、高さ h */
  function cyl(x, y, r, h, side, top, ry) {
    ry = ry || r * 0.5;
    return path(`M${f(x - r)},${f(y - h)} L${f(x - r)},${f(y)} A${f(r)},${f(ry)} 0 0 0 ${f(x + r)},${f(y)} L${f(x + r)},${f(y - h)} Z`, side) + ell(x, y - h, r, ry, top || side);
  }
  /** 屋根が手前に向いた家（妻側が正面）。w 幅・d 奥行き・h 壁の高さ・rh 屋根の高さ */
  function house(x, y, w, d, h, rh, roof, wallc, opt) {
    opt = opt || {};
    const yf = y + d / 2, yb = y - d / 2, o = 5;
    let s = '';
    // 屋根の左右の斜面（奥へのびる）
    s += poly([[x - w / 2 - o, yf - h + 2], [x, yf - h - rh], [x, yb - h - rh], [x - w / 2 - o, yb - h + 2]], roof, { class: 'roof' });
    s += poly([[x + w / 2 + o, yf - h + 2], [x, yf - h - rh], [x, yb - h - rh], [x + w / 2 + o, yb - h + 2]], shade(roof), { class: 'roof' });
    // 正面の壁（五角形）
    s += poly([[x - w / 2, yf], [x - w / 2, yf - h], [x, yf - h - rh + 4], [x + w / 2, yf - h], [x + w / 2, yf]], wallc || C.wall);
    if (opt.timber !== false) {   // 木骨
      s += line(x - w / 2, yf - h * 0.55, x + w / 2, yf - h * 0.55, 2.2, C.beam) + line(x - w / 4, yf, x - w / 4, yf - h, 2, C.beam) + line(x + w / 4, yf, x + w / 4, yf - h, 2, C.beam);
      s += line(x - w / 2, yf - h, x, yf - h - rh + 4, 2.4, C.beam) + line(x + w / 2, yf - h, x, yf - h - rh + 4, 2.4, C.beam);
    }
    // 屋根の縁
    s += line(x - w / 2 - o, yf - h + 2, x, yf - h - rh, 2.4, OL) + line(x + w / 2 + o, yf - h + 2, x, yf - h - rh, 2.4, OL);
    // 戸と窓
    s += rect(x - 6, yf - 17, 12, 17, C.wd3, { rx: 3, class: 'door' });
    s += win(x - w / 4 - 1, yf - h * 0.82) + win(x + w / 4 + 1, yf - h * 0.82) + win(x, yf - h - rh * 0.42);
    if (opt.chimney) s += box(x + w * 0.28, yb + 6, 9, 7, h + rh * 0.7, C.st3, C.st2);
    return s;
  }
  function win(x, y) { return rect(x - 4, y - 5, 8, 10, '#3a3226', { class: 'win', rx: 1.5 }); }
  /** 棟が横に通る屋根の建物（長い倉庫など） */
  function hall(x, y, w, d, h, rh, roof, wallc, opt) {
    opt = opt || {};
    const yf = y + d / 2, yb = y - d / 2, o = 6;
    const ry = y - h - rh;                         // 棟（奥行きのまん中・屋根のいちばん高い所）
    let s = poly([[x - w / 2 - o, yb - h - 2], [x + w / 2 + o, yb - h - 2], [x + w / 2 + o, ry], [x - w / 2 - o, ry]], shade(roof), { class: 'roof' });   // 奥の斜面
    s += rect(x - w / 2, yf - h, w, h, wallc || C.wall);
    if (opt.open) { s += rect(x - w / 2 + 8, yf - h + 6, w - 16, h - 6, '#3a2e22'); }
    else for (let i = 0; i < Math.floor(w / 26); i++) s += win(x - w / 2 + 16 + i * 26, yf - h * 0.55);
    s += poly([[x - w / 2 - o, yf - h + 3], [x + w / 2 + o, yf - h + 3], [x + w / 2 + o, ry], [x - w / 2 - o, ry]], roof, { class: 'roof' });   // 手前の斜面
    s += line(x - w / 2 - o, ry, x + w / 2 + o, ry, 3, OL);
    const sl = (yf - h + 3) - ry;
    for (let i = 1; i < 5; i++) s += line(x - w / 2 - o + 2, ry + sl * i / 5, x + w / 2 + o - 2, ry + sl * i / 5, 1, 'rgba(0,0,0,.25)');
    return s;
  }
  /** ドーム（円筒の胴に半球） */
  function dome(x, y, r, h, dh, body, cap, opt) {
    opt = opt || {};
    let s = cyl(x, y, r, h, body, body);
    for (let i = -2; i <= 2; i++) s += rect(x + i * r * 0.36 - 4, y - h + 8, 8, h - 14, '#3a352e', { rx: 4 });
    s += path(`M${f(x - r)},${f(y - h)} A${f(r)},${f(dh)} 0 0 1 ${f(x + r)},${f(y - h)} A${f(r)},${f(r * 0.5)} 0 0 1 ${f(x - r)},${f(y - h)} Z`, cap);
    for (let i = -2; i <= 2; i++) s += path(`M${f(x + i * r * 0.32)},${f(y - h + r * 0.46 * Math.cos(i * 0.5))} Q${f(x + i * r * 0.2)},${f(y - h - dh * 0.7)} ${f(x)},${f(y - h - dh)}`, 'none', { 'stroke-width': 1.1, stroke: 'rgba(43,35,29,.55)' });
    s += cyl(x, y - h - dh + 4, r * 0.16, 12, cap, cap);
    s += path(`M${f(x)},${f(y - h - dh - 30)} L${f(x - 5)},${f(y - h - dh - 8)} L${f(x + 5)},${f(y - h - dh - 8)} Z`, opt.spire || C.st3);
    return s;
  }
  function shade(hex) {
    const n = parseInt(hex.slice(1), 16);
    const k = 0.78, r = Math.round((n >> 16) * k), gg = Math.round(((n >> 8) & 255) * k), b = Math.round((n & 255) * k);
    return '#' + ((1 << 24) + (r << 16) + (gg << 8) + b).toString(16).slice(1);
  }
  function tree(x, y, s, c) {
    s = s || 1; c = c || C.gr2;
    return g(rect(x - 3 * s, y - 16 * s, 6 * s, 16 * s, C.wd3) + ell(x, y - 26 * s, 17 * s, 13 * s, shade(c)) + ell(x - 7 * s, y - 32 * s, 12 * s, 10 * s, c) + ell(x + 7 * s, y - 30 * s, 12 * s, 10 * s, c) + ell(x, y - 40 * s, 11 * s, 9 * s, '#9cc566'), { class: 'tree' });
  }
  const pine = (x, y, s) => { s = s || 1; return g(rect(x - 2.5 * s, y - 10 * s, 5 * s, 10 * s, C.wd3) + poly([[x - 14 * s, y - 8 * s], [x + 14 * s, y - 8 * s], [x, y - 34 * s]], C.gr3) + poly([[x - 11 * s, y - 22 * s], [x + 11 * s, y - 22 * s], [x, y - 44 * s]], '#6f9446')); };
  const crate = (x, y, s) => { s = s || 1; return box(x, y, 14 * s, 10 * s, 12 * s, C.wd2, C.wd1) + line(x - 7 * s, y + 5 * s - 12 * s, x + 7 * s, y + 5 * s, 1, OL); };
  const barrel = (x, y) => cyl(x, y, 7, 15, C.wd2, C.wd1, 3) + line(x - 7, y - 5, x + 7, y - 5, 1.2) + line(x - 7, y - 11, x + 7, y - 11, 1.2);
  const fence = (x1, y1, x2, y2) => { let s = line(x1, y1 - 8, x2, y2 - 8, 2.4, C.wd3) + line(x1, y1 - 4, x2, y2 - 4, 2.2, C.wd2); const n = Math.max(2, Math.round(Math.hypot(x2 - x1, y2 - y1) / 16)); for (let i = 0; i <= n; i++) { const t = i / n; s += line(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t - 12, 2.6, C.wd3); } return s; };
  const dummy = (x, y) => g(line(x, y, x, y - 26, 3, C.wd3) + line(x - 10, y - 20, x + 10, y - 20, 3, C.wd3) + ell(x, y - 18, 6, 8, '#c9a66b') + ell(x, y - 30, 5.5, 5.5, '#d8b77a'), { class: 'dummy' });
  const rack = (x, y, n) => { let s = rect(x - 18, y - 22, 36, 4, C.wd2) + rect(x - 18, y - 4, 36, 4, C.wd2) + line(x - 18, y, x - 18, y - 24, 2.4, C.wd3) + line(x + 18, y, x + 18, y - 24, 2.4, C.wd3); for (let i = 0; i < (n || 4); i++) s += line(x - 13 + i * 8, y - 2, x - 13 + i * 8, y - 34, 1.8, '#c8ced8') + line(x - 15 + i * 8, y - 26, x - 11 + i * 8, y - 26, 2, C.wd3); return s; };
  const pillar = (x, y, h, c) => cyl(x, y, 6, h, c || C.white, c || C.white, 3) + rect(x - 8, y - h - 5, 16, 5, c || C.white);
  const crystal = (x, y, s, c, c2) => {
    s = s || 1; c = c || C.blue; c2 = c2 || C.blue2;
    return glow(x, y - 22 * s, 22 * s, c, 'bm-glow bm-pulse') + poly([[x, y - 46 * s], [x + 9 * s, y - 30 * s], [x + 7 * s, y - 6 * s], [x, y], [x - 7 * s, y - 6 * s], [x - 9 * s, y - 30 * s]], c, { class: 'crystal' }) + poly([[x, y - 46 * s], [x + 9 * s, y - 30 * s], [x + 7 * s, y - 6 * s], [x, y]], c2, { 'stroke-width': 1 }) + line(x - 3 * s, y - 36 * s, x - 3 * s, y - 14 * s, 1.5, '#e8f8ff');
  };
  const sign = (x, y, text) => g(line(x, y, x, y - 22, 2.6, C.wd3) + rect(x - 20, y - 34, 40, 14, '#d8bf8a', { rx: 2 }) + el('text', { x: f(x), y: f(y - 24), 'text-anchor': 'middle', 'font-size': 8, fill: '#4a3222', 'font-weight': 700 }, text || '建設予定'));
  const stake = (w, d) => {
    let s = el('rect', { x: f(-w / 2), y: f(-d / 2), width: f(w), height: f(d), fill: 'rgba(184,147,99,.35)', stroke: '#7a5a32', 'stroke-width': 1.4, 'stroke-dasharray': '6 4', rx: 6 });
    for (const [px, py] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) s += line(px, py, px, py - 9, 2.4, C.wd3);
    return s + sign(w / 2 - 22, d / 2 - 6);
  };
  const ground = (w, d, fill, extra) => el('ellipse', Object.assign({ cx: 0, cy: 0, rx: f(w / 2), ry: f(d / 2), fill, stroke: 'rgba(43,35,29,.45)', 'stroke-width': 1.2 }, extra || {}));
  const pad = (w, d, fill) => el('rect', { x: f(-w / 2), y: f(-d / 2), width: f(w), height: f(d), rx: 10, fill, stroke: 'rgba(43,35,29,.45)', 'stroke-width': 1.2 });
  const smoke = (x, y) => g(ell(x, y, 6, 5, 'rgba(235,235,235,.8)', { stroke: 'none' }) + ell(x + 4, y - 9, 8, 6, 'rgba(235,235,235,.6)', { stroke: 'none' }), { class: 'bm-smoke' });
  const flag = (x, y, c) => line(x, y, x, y - 26, 2, OL) + path(`M${x},${y - 26} l14,4 l-14,5 Z`, c || C.red, { class: 'bm-flag' });

  // ---------- 施設（Lv0 更地 〜 Lv5） ----------
  // 足もとの大きさ（更地の縄張り）
  const SIZE = { gate: [170, 90], training: [250, 140], dorm: [230, 120], armory: [190, 100], alchemy: [210, 120], fusion: [200, 130], dock: [190, 110], farm: [170, 120], lumber: [160, 110], mine: [170, 110], strategy: [0, 0], plaza: [0, 0] };

  const ART = {
    // 召喚所: 外壁の外へ張り出した円いテラス
    gate(lv) {
      let s = cyl(0, 10, 88, 26, C.st3, C.st1, 44);
      s += el('ellipse', { cx: 0, cy: -16, rx: 70, ry: 34, fill: 'url(#bm-cobble)', opacity: 0.7 });
      if (lv === 0) return s + sign(40, -6, '建設予定');
      const gold = lv >= 3;
      s += g(el('ellipse', { cx: 0, cy: -16, rx: 50, ry: 24, fill: 'none', stroke: gold ? C.gold : '#9fd8ff', 'stroke-width': 2.4 }) +
        el('ellipse', { cx: 0, cy: -16, rx: 36, ry: 17, fill: 'none', stroke: gold ? C.gold : '#9fd8ff', 'stroke-width': 1.4 }) +
        el('path', { d: 'M0,-38 L28,-4 L-28,-4 Z M0,6 L28,-28 L-28,-28 Z', fill: 'none', stroke: gold ? C.gold : '#9fd8ff', 'stroke-width': 1.3, transform: 'translate(0,-0) scale(1,0.7) translate(0,-6)' }) +
        (lv >= 4 ? el('ellipse', { cx: 0, cy: -16, rx: 62, ry: 30, fill: 'none', stroke: '#8fe0ff', 'stroke-width': 1.6, 'stroke-dasharray': '4 3', class: 'bm-spin' }) : ''), { class: 'bm-circle' + (gold ? ' gold' : '') });
      s += glow(0, -16, lv >= 3 ? 52 : 36, gold ? '#ffe08a' : '#9fd8ff', 'bm-glow bm-pulse');
      const cols = lv >= 3 ? [[-74, -26], [-52, -44], [0, -52], [52, -44], [74, -26]] : lv >= 2 ? [[-60, -34], [60, -34]] : [];
      const front = lv >= 3 ? [[-60, 4], [60, 4]] : [];
      let back = '';
      for (const [x, y] of cols) back += pillar(x, y, lv >= 3 ? 62 : 46, C.white) + (lv >= 4 ? glow(x, y - 66, 8, '#7fd8ff', 'bm-glow bm-pulse') + ell(x, y - 66, 3.5, 3.5, '#bff0ff') : '');
      let fr = '';
      for (const [x, y] of front) fr += pillar(x, y, 62, C.white) + (lv >= 4 ? glow(x, y - 66, 8, '#7fd8ff', 'bm-glow bm-pulse') + ell(x, y - 66, 3.5, 3.5, '#bff0ff') : '');
      if (lv >= 3) back = path('M-74,-88 Q-60,-112 -38,-104 M38,-104 Q60,-112 74,-88', 'none', { stroke: C.white, 'stroke-width': 7 }) + back;
      if (lv >= 5) {
        back += path('M-48,-50 L-48,-118 Q0,-160 48,-118 L48,-50', 'none', { stroke: C.gold, 'stroke-width': 9 }) + path('M-48,-50 L-48,-118 Q0,-160 48,-118 L48,-50', 'none', { stroke: '#fff3c0', 'stroke-width': 2.5 });
        fr += el('rect', { x: -22, y: -210, width: 44, height: 194, fill: 'url(#bm-beam)', class: 'bm-beam', opacity: 0.85 });
      }
      return s + back + fr;
    },
    // 訓練所
    training(lv) {
      let s = lv >= 4 ? pad(250, 140, 'url(#bm-cobble)') : ground(250, 140, C.dirt);
      if (lv === 0) return ground(250, 140, 'rgba(184,147,99,.35)') + stake(200, 100);
      if (lv >= 5) { s += el('ellipse', { cx: 0, cy: 0, rx: 132, ry: 76, fill: 'none', stroke: C.st3, 'stroke-width': 10 }) + el('ellipse', { cx: 0, cy: -4, rx: 132, ry: 76, fill: 'none', stroke: C.st1, 'stroke-width': 4 }); }
      const pos = [[-60, -20], [-20, -30], [20, -24], [-75, 18], [-35, 12], [5, 20], [45, 12]];
      const n = lv >= 3 ? 7 : lv >= 2 ? 4 : 2;
      const items = [];
      for (let i = 0; i < n; i++) items.push([pos[i][1], dummy(pos[i][0], pos[i][1])]);
      if (lv >= 2) items.push([-40, rack(85, -40, 4)]);
      if (lv >= 3) items.push([30, rack(90, 30, 5)]), items.push([-50, fence(-120, -52, -40, -62)]);
      if (lv >= 4) { items.push([-40, g(rect(60, -78, 6, 30, C.wd3) + ell(63, -84, 15, 15, '#f0e6d0') + ell(63, -84, 10, 10, C.red) + ell(63, -84, 5, 5, '#f0e6d0'), { class: 'target' })]); }
      if (lv >= 5) { items.push([-55, g(box(-95, -55, 26, 18, 34, C.st3, C.st2) + ell(-95, -96, 13, 11, C.st2) + ell(-99, -98, 2.5, 2.5, '#8fe8ff') + ell(-91, -98, 2.5, 2.5, '#8fe8ff') + glow(-95, -97, 10, '#8fe8ff'), { class: 'golem' })]); items.push([-70, flag(-130, -10, C.red) + flag(130, -10, C.red)]); }
      items.sort((a, b) => a[0] - b[0]);
      return s + items.map(x => x[1]).join('');
    },
    // 宿舎
    dorm(lv) {
      if (lv === 0) return stake(200, 100);
      let s = pad(230, 120, C.gr2);
      if (lv === 1) return s + house(0, 0, 64, 50, 34, 30, C.red, C.wall, { chimney: true });
      if (lv === 2) return s + house(-48, -6, 62, 48, 34, 30, C.red, C.wall, { chimney: true }) + house(44, 4, 60, 48, 32, 28, C.brn, C.wall);
      if (lv === 3) return s + house(-70, -18, 56, 44, 32, 28, C.brn, C.wall) + house(0, -24, 64, 48, 38, 32, C.red, C.wall, { chimney: true }) + house(66, -12, 56, 44, 32, 28, C.red, C.wall) + house(-30, 30, 58, 44, 30, 26, C.red2, C.wall) + tree(52, 44, 0.8);
      if (lv === 4) return s + box(-62, -38, 12, 10, 112, C.st3, C.st2) + box(62, -38, 12, 10, 112, C.st3, C.st2) + hall(0, -10, 170, 70, 60, 34, C.red, C.st2) + rect(-64, 4, 128, 6, C.wd2) + line(-60, 10, -60, 25, 2) + line(60, 10, 60, 25, 2) + line(0, 10, 0, 25, 2) + rect(-8, 0, 16, 25, C.wd3, { rx: 3, class: 'door' }) + smoke(62, -160) + tree(-100, 40, 0.8) + tree(100, 44, 0.8);
      // Lv5: 鐘楼と庭のある大ギルドハウス
      return s + el('ellipse', { cx: 0, cy: 44, rx: 100, ry: 16, fill: '#7fb34a', stroke: 'rgba(43,35,29,.4)' }) + hall(0, -14, 190, 74, 70, 38, C.sla, C.st2) +
        cyl(0, -100, 20, 70, C.st2, C.st1) + rect(-9, -150, 18, 22, '#2a2420', { rx: 8 }) + ell(0, -138, 7, 7, C.gold) + path('M-25,-170 L0,-214 L25,-170 Z', C.sla) + rect(-8, 0, 16, 23, C.wd3, { rx: 3, class: 'door' }) +
        tree(-80, 52, 0.7) + tree(80, 52, 0.7) + ell(-30, 48, 6, 4, '#ff8ab0') + ell(30, 48, 6, 4, '#ffd04a') + ell(0, 52, 6, 4, '#ff8ab0') + flag(-95, -84, C.sla) + flag(95, -84, C.sla);
    },
    // 武器倉庫
    armory(lv) {
      if (lv === 0) return stake(170, 90);
      let s = pad(190, 100, '#a9a294');
      if (lv === 1) return s + rack(-20, 4, 4) + rack(30, 10, 3) + barrel(-60, 20);
      if (lv === 2) return s + rect(-70, -64, 140, 50, 'rgba(0,0,0,.08)', { stroke: 'none' }) + line(-64, 10, -64, -40, 3, C.wd3) + line(64, 10, 64, -40, 3, C.wd3) + poly([[-76, -38], [76, -38], [68, -66], [-68, -66]], C.sla) + rack(-30, 0, 4) + rack(28, 0, 4) + crate(72, 26);
      if (lv === 3) return s + hall(0, -6, 160, 70, 46, 30, C.sla, C.wd1, { open: true }) + rack(-40, 26, 5) + rack(8, 26, 5) + rack(54, 26, 4) + crate(-82, 40) + crate(-70, 46) + barrel(84, 42);
      const forge = box(-92, 6, 34, 26, 26, C.st3, C.st2) + glow(-92, -6, 14, '#ff9a3a', 'bm-glow bm-flicker') + rect(-100, -6, 16, 10, '#ff8a2a', { class: 'bm-flicker' }) + box(-96, -16, 9, 7, 30, C.st4);
      const manne = (x, y) => line(x, y, x, y - 12, 2) + rect(x - 8, y - 32, 16, 20, '#9aa4b4', { rx: 4 }) + ell(x, y - 37, 5, 5, '#9aa4b4');
      if (lv === 4) return s + hall(10, -6, 150, 70, 48, 30, C.sla, C.wd1, { open: true }) + forge + rack(-20, 26, 5) + rack(30, 26, 5) + manne(76, 40) + manne(96, 34) + crate(-60, 44);
      // Lv5: 石造りの重厚な武器庫と、伝説の武具
      return s + hall(0, -10, 180, 72, 62, 32, C.sla2, C.st3) + rect(-24, -10, 48, 37, '#2a2420') + glow(0, 6, 22, '#ffe08a', 'bm-glow bm-pulse') +
        line(0, 22, 0, -22, 3.2, '#f0f4ff') + line(-8, 12, 8, 12, 3, C.gold) + rect(-12, 20, 24, 6, C.gold) + box(-70, 30, 20, 12, 10, C.st2) + box(70, 30, 20, 12, 10, C.st2) + flag(-90, -40, C.red) + flag(90, -40, C.red) + forge.replace(/-92/g, '-118').replace(/-100/g, '-126').replace(/-96/g, '-122') + manne(110, 44);
    },
    // 錬金場
    alchemy(lv) {
      if (lv === 0) return stake(180, 100);
      let s = pad(210, 120, '#b0aa9c');
      const cauldron = (x, y) => cyl(x, y, 14, 14, '#3a3a44', '#2a2a30', 6) + el('ellipse', { cx: x, cy: y - 14, rx: 10, ry: 4, fill: '#7affb0', class: 'bm-bubble' }) + glow(x, y - 16, 10, '#7affb0');
      const pipe = (d) => path(d, 'none', { stroke: '#4a5262', 'stroke-width': 7 }) + path(d, 'none', { stroke: '#8a94a8', 'stroke-width': 3 });
      if (lv === 1) return s + crystal(-30, -4, 0.7) + cauldron(30, 10) + barrel(70, 20);
      if (lv === 2) return s + box(-20, -10, 90, 56, 44, C.glass, 'rgba(190,230,250,.7)') + line(-65, -38, -65, 18, 2) + line(25, -38, 25, 18, 2) + crystal(-20, 0, 0.6) + pipe('M25,0 L60,0 L60,-30') + cauldron(70, 18) + crate(-80, 36);
      const glassDome = (x, y, r) => cyl(x, y, r, 24, C.st2, C.st1) + path(`M${x - r},${y - 24} A${r},${r * 1.05} 0 0 1 ${x + r},${y - 24} A${r},${r * 0.5} 0 0 1 ${x - r},${y - 24} Z`, 'rgba(120,200,230,.6)') + path(`M${x - r * 0.5},${y - 24 - r * 0.8} Q${x},${y - 24 - r * 1.1} ${x + r * 0.4},${y - 24 - r * 0.85}`, 'none', { stroke: '#e8fbff', 'stroke-width': 2.5 });
      s += box(-10, -6, 170, 70, 22, C.st2, C.st1);
      s += pipe('M-60,-30 L-60,-60 L40,-60 L40,-36') + pipe('M-90,0 L-110,0 L-110,30');
      if (lv === 3) return s + crystal(-55, -30, 1.25) + glassDome(35, -20, 42) + cauldron(-90, 40) + barrel(90, 34);
      if (lv === 4) return s + crystal(-70, -30, 1.15) + crystal(-30, -36, 1.3, '#8a7aff', '#5a4ad8') + glassDome(45, -20, 40) + box(95, 28, 30, 22, 30, C.st3, C.st2) + glow(95, 20, 10, '#ff9a3a', 'bm-glow bm-flicker') + cauldron(-95, 42);
      // Lv5: 大錬金塔と光のパイプライン
      return s + glassDome(55, -14, 36) + cyl(-40, -20, 30, 120, C.st2, C.st1) + cyl(-40, -140, 22, 10, C.st3, C.st2) + crystal(-40, -146, 1.9) +
        path('M-10,-60 L60,-60 L60,-50 M-70,-40 L-110,-40 L-110,30', 'none', { stroke: '#8fe8ff', 'stroke-width': 4, class: 'bm-flow' }) + win(-48, -60) + win(-32, -90) + cauldron(-95, 44) + crystal(100, 36, 0.6, '#8a7aff', '#5a4ad8');
    },
    // 合成所
    fusion(lv) {
      if (lv === 0) return stake(170, 100);
      let s = pad(200, 130, '#b8b2a4');
      const altar = (x, y, sc) => { sc = sc || 1; return box(x, y, 30 * sc, 20 * sc, 16 * sc, C.st2, C.st1) + glow(x, y - 20 * sc, 10 * sc, '#c8a8ff') + ell(x, y - 18 * sc, 5 * sc, 4 * sc, '#d8c0ff'); };
      if (lv === 1) return s + altar(0, 0) + pillar(-40, -10, 40, C.st1) + pillar(40, -10, 40, C.st1);
      if (lv === 2) return s + hall(0, -10, 110, 70, 46, 28, C.st3, C.st2) + pillar(-44, 30, 52, C.st1) + pillar(44, 30, 52, C.st1) + rect(-12, 6, 24, 20, '#3a3226', { rx: 10 }) + altar(0, 48, 0.7);
      s += cyl(0, 30, 92, 12, C.st3, C.st2, 40);
      const big = dome(0, 20, 74, 70, 70, C.st1, C.st2, { spire: lv >= 4 ? C.gold : C.st3 }) + rect(-14, -8, 28, 38, C.wd3, { rx: 12, class: 'door' });
      if (lv === 3) return s + big;
      const trim = path('M-74,-50 A74,37 0 0 0 74,-50', 'none', { stroke: C.gold, 'stroke-width': 4 });
      if (lv === 4) return s + altar(-100, 10, 0.8) + altar(100, 10, 0.8) + big + trim;
      // Lv5: 浮かぶ魔導リング
      return s + altar(-100, 10, 0.8) + altar(100, 10, 0.8) + big + trim + glow(0, -150, 40, '#c8a8ff', 'bm-glow bm-pulse') +
        g(el('ellipse', { cx: 0, cy: -170, rx: 60, ry: 16, fill: 'none', stroke: C.gold, 'stroke-width': 4 }) + el('ellipse', { cx: 0, cy: -170, rx: 60, ry: 16, fill: 'none', stroke: '#fff3c0', 'stroke-width': 1.2, 'stroke-dasharray': '3 6' }), { class: 'bm-ring' }) +
        g(el('ellipse', { cx: 0, cy: -190, rx: 40, ry: 10, fill: 'none', stroke: '#c8a8ff', 'stroke-width': 3 }), { class: 'bm-ring2' });
    },
    // 飛行船発着場（城門の外の桟橋）
    dock(lv) {
      let s = box(0, 0, 170, 60, 22, C.st3, C.st2) + rect(-85, -52, 170, 22, 'url(#bm-planks)', { stroke: 'none' });
      if (lv === 0) return s + sign(50, -30, '建設予定');
      const crane = (x, y) => line(x, y - 22, x, y - 96, 5, C.wd3) + line(x, y - 92, x + 50, y - 92, 4.5, C.wd3) + line(x, y - 70, x + 22, y - 92, 3, C.wd3) + line(x + 46, y - 92, x + 46, y - 58, 1.2) + rect(x + 40, y - 58, 12, 10, C.wd2);
      const ship = (x, y, sc, magic) => {
        sc = sc || 1;
        return g(ell(x, y - 70 * sc, 70 * sc, 24 * sc, magic ? '#e8e0f8' : '#efe6d2') + path(`M${x - 64 * sc},${y - 70 * sc} Q${x},${y - 56 * sc} ${x + 64 * sc},${y - 70 * sc}`, 'none', { 'stroke-width': 1.2 }) + line(x, y - 94 * sc, x, y - 46 * sc, 1.2) +
          line(x - 30 * sc, y - 50 * sc, x - 26 * sc, y - 30 * sc, 1.4) + line(x + 30 * sc, y - 50 * sc, x + 26 * sc, y - 30 * sc, 1.4) +
          path(`M${x - 46 * sc},${y - 30 * sc} L${x + 50 * sc},${y - 30 * sc} L${x + 34 * sc},${y - 10 * sc} L${x - 36 * sc},${y - 10 * sc} Z`, C.wd2) + line(x - 40 * sc, y - 22 * sc, x + 42 * sc, y - 22 * sc, 1.2) +
          (magic ? glow(x, y - 70 * sc, 50 * sc, '#c8a8ff', 'bm-glow bm-pulse') + el('ellipse', { cx: x, cy: y - 70 * sc, rx: 40 * sc, ry: 12 * sc, fill: 'none', stroke: C.gold, 'stroke-width': 2 }) : '') +
          path(`M${x + 48 * sc},${y - 24 * sc} l18,-6 l-4,10 Z`, magic ? C.gold : C.red), { class: 'bm-ship' });
      };
      if (lv >= 2) s += crane(-60, -10) + crate(-20, -36) + crate(-8, -40) + barrel(20, -36);
      if (lv === 3) s += ship(70, -40, 0.75);
      if (lv >= 4) s += box(-70, -40, 26, 20, 70, C.st2, C.st1) + rect(-80, -122, 20, 12, C.glass) + glow(-70, -118, 10, '#ffe08a');
      if (lv === 4) s += ship(80, -40, 0.95);
      if (lv >= 5) s += box(110, 50, 80, 40, 18, C.st3, C.st2) + ship(120, 30, 0.7) + ship(40, -44, 1.15, true);
      return s;
    },
    // 畑
    farm(lv) {
      if (lv === 0) return stake(160, 100);
      let s = pad(170, 120, '#8a6a42');
      const rows = lv >= 3 ? 6 : lv >= 2 ? 5 : 3;
      for (let i = 0; i < rows; i++) {
        const y = -44 + i * 17;
        s += el('rect', { x: -72, y: f(y), width: 144, height: 9, rx: 4, fill: '#6e5232', stroke: 'none' });
        for (let k = 0; k < 9; k++) {
          const x = -64 + k * 16;
          if (lv >= 4) s += path(`M${x},${y + 7} l-3,-16 M${x},${y + 7} l3,-16 M${x},${y + 7} l0,-18`, 'none', { stroke: '#e0b848', 'stroke-width': 2.4, class: 'bm-sway' });
          else s += path(`M${x},${y + 6} q-5,-6 -2,-10 M${x},${y + 6} q5,-6 2,-10`, 'none', { stroke: lv >= 2 ? '#5aa03a' : '#7ac04a', 'stroke-width': 2, class: 'bm-sway' });
        }
      }
      if (lv >= 2) s += fence(-86, -60, 86, -60) + fence(-86, -60, -86, 58) + fence(86, -60, 86, 58);
      if (lv >= 3) { s += el('rect', { x: -86, y: 56, width: 172, height: 8, fill: '#6fc6e8', stroke: OL, 'stroke-width': 1.2, class: 'bm-water' }); s += line(60, -20, 60, -54, 2.4, C.wd3) + line(48, -46, 72, -46, 2.4, C.wd3) + ell(60, -58, 6, 6, '#e0c080') + path('M52,-62 l8,-8 l8,8 Z', '#a8743a'); }
      if (lv >= 4) s += path('M-80,-60 L-80,-96 Q-40,-120 0,-96 L0,-60', 'none', { stroke: '#d8e4ea', 'stroke-width': 3 }) + path('M-80,-96 L0,-96', 'none', { stroke: '#d8e4ea', 'stroke-width': 2 }) + el('rect', { x: -80, y: -96, width: 80, height: 36, fill: 'rgba(200,235,250,.35)', stroke: 'none' });
      if (lv >= 5) s += crystal(-100, 40, 0.8, '#7affd0', '#3ab890') + crystal(100, -10, 0.7, '#7affd0', '#3ab890') + el('path', { d: 'M-100,40 Q0,0 100,-10', fill: 'none', stroke: '#9affe0', 'stroke-width': 2, 'stroke-dasharray': '4 6', class: 'bm-flow' });
      return s;
    },
    // 製材所（樹林）
    lumber(lv) {
      let s = '';
      const trees = [[-70, -50], [-30, -64], [60, -56], [86, -24], [-96, -10]];
      for (const [x, y] of trees) s += pine(x, y, 1.1);
      if (lv === 0) return s + stake(140, 90);
      const stump = (x, y) => cyl(x, y, 8, 7, C.wd2, '#d8b07a', 4);
      const logs = (x, y) => { let t = ''; for (let i = 0; i < 3; i++) t += path(`M${x - 22},${y - i * 7} L${x + 22},${y - i * 7}`, 'none', { stroke: C.wd2, 'stroke-width': 7, 'stroke-linecap': 'round' }) + ell(x + 22, y - i * 7, 3.5, 3.5, '#d8b07a', { 'stroke-width': 1 }); return t; };
      s += stump(-40, 10) + stump(-10, 24) + logs(40, 30);
      if (lv >= 2) s += line(-60, 10, -60, -26, 2.6, C.wd3) + line(0, 10, 0, -26, 2.6, C.wd3) + poly([[-68, -24], [8, -24], [4, -38], [-64, -38]], C.brn) + rect(-50, -4, 40, 10, C.wd1) + path('M-46,-4 l4,-6 l4,6 l4,-6 l4,6 l4,-6 l4,6', 'none', { stroke: '#c8ced8', 'stroke-width': 1.5 });
      if (lv >= 3) { s += house(60, -4, 54, 44, 30, 24, C.brn, C.wd1, { timber: false }); s += g(el('circle', { cx: 96, cy: -22, r: 20, fill: 'none', stroke: C.wd3, 'stroke-width': 4 }) + line(76, -22, 116, -22, 3, C.wd3) + line(96, -42, 96, -2, 3, C.wd3), { class: 'bm-wheel', style: 'transform-origin:96px -22px' }); }
      if (lv >= 4) s += hall(-40, 50, 90, 40, 30, 18, C.brn2, C.wd1, { open: true }) + line(10, 40, 10, -40, 4, C.wd3) + line(10, -36, 46, -36, 3.5, C.wd3) + line(40, -36, 40, -10, 1.2) + logs(-40, 80);
      if (lv >= 5) s += box(-80, -34, 40, 30, 50, C.st2, C.st1) + box(-90, -48, 12, 10, 90, C.st4, C.st3) + smoke(-90, -144) + glow(-70, -60, 10, '#8fe8ff', 'bm-glow bm-pulse');
      return s;
    },
    // 採掘場（城壁の岩盤）
    mine(lv) {
      let s = path('M-90,10 L-80,-60 L-40,-96 L20,-104 L70,-80 L92,-30 L90,10 Z', '#8a847a') + path('M-80,-60 L-40,-96 L20,-104 L70,-80 L40,-64 L-20,-70 Z', '#a8a294') + path('M-60,-20 l20,-10 M10,-50 l30,8 M40,-20 l20,6', 'none', { stroke: 'rgba(43,35,29,.5)', 'stroke-width': 1.5 });
      if (lv === 0) return s + sign(0, 20, '建設予定');
      const pick = (x, y) => line(x, y, x + 12, y - 18, 2.4, C.wd3) + path(`M${x + 4},${y - 20} Q${x + 12},${y - 24} ${x + 20},${y - 14}`, 'none', { stroke: '#9aa0a8', 'stroke-width': 3 });
      s += pick(-30, 16) + ell(20, 18, 14, 7, C.st2) + ell(34, 20, 9, 5, C.st3);
      if (lv >= 2) s += line(-70, 30, 80, 30, 2, C.wd3) + line(-70, 36, 80, 36, 2, C.wd3) + box(40, 28, 26, 16, 14, '#6a5a4a', '#5a4a3a') + line(-60, -20, -60, 20, 3, C.wd3) + line(-40, -24, -40, 20, 3, C.wd3) + line(-64, -14, -36, -14, 3, C.wd3);
      if (lv >= 3) s += path('M-22,6 L-22,-36 Q-2,-56 18,-36 L18,6 Z', '#2a2420') + line(-24, 6, -24, -36, 4, C.wd2) + line(20, 6, 20, -36, 4, C.wd2) + line(-26, -38, 22, -38, 4, C.wd2) + box(-80, 40, 30, 18, 12, C.st1, C.st1);
      if (lv >= 4) s += line(60, 10, 60, -110, 4, C.wd3) + line(90, 10, 60, -110, 3.5, C.wd3) + cyl(60, -110, 12, 4, C.wd2) + box(-40, 46, 30, 18, 18, C.st1) + box(-10, 50, 30, 18, 12, C.st2);
      if (lv >= 5) s += path('M-70,-40 l20,-14 l14,10 l24,-18 M30,-80 l16,10 l20,-6', 'none', { stroke: '#5ec8ff', 'stroke-width': 4, class: 'bm-vein' }) + glow(-30, -50, 30, '#5ec8ff', 'bm-glow bm-pulse') + box(-100, 0, 34, 24, 34, C.st3, C.st2) + box(-100, -20, 10, 8, 60, C.st4) + smoke(-100, -86);
      return s;
    },
  };

  // ---------- 島の土台・城壁・門・広場 ----------
  const W = 1000, H = 1760;
  // 島の上の地面の形（時計回り）
  const ISLAND = [[180, 300], [330, 235], [500, 215], [670, 228], [820, 270], [890, 360], [905, 600], [890, 860], [900, 1140], [870, 1300], [780, 1420], [640, 1485], [460, 1500], [300, 1480], [180, 1420], [110, 1290], [95, 1040], [98, 760], [112, 520]];
  // 城壁の上に置く見張り塔
  const TOWERS = [[180, 300, 34, 120, true], [820, 270, 38, 110, false], [905, 600, 30, 96, true], [900, 1140, 32, 100, false], [780, 1420, 36, 110, true], [180, 1420, 36, 104, false], [98, 760, 30, 96, true], [330, 235, 26, 80, true]];
  const RIFT = { x: 500, y: 232 };
  const PLAZA = { x: 610, y: 1110, r: 118 };
  const GATEHOUSE = { x: 640, y: 1485 };         // 南の城門（発着場へ）
  const EAST_OPEN = { x: 902, y: 1010 };         // 東の城壁の切れ目（召喚所へ）

  function wallSeg(a, b, h, front) {
    const nx = b[1] - a[1], ny = -(b[0] - a[0]);     // 外向き（時計回りなので右手が外）
    const len = Math.hypot(nx, ny) || 1;
    const t = 14;                                     // 壁の厚み（上の通路）
    const ox = -nx / len * t, oy = -ny / len * t;      // 内側へ
    let s = '';
    // 壁の面
    s += poly([[a[0], a[1]], [b[0], b[1]], [b[0], b[1] - h], [a[0], a[1] - h]], 'url(#bm-bricks)', { class: 'wall-face' });
    s += poly([[a[0], a[1]], [b[0], b[1]], [b[0], b[1] - h], [a[0], a[1] - h]], front ? 'rgba(0,0,0,.08)' : 'rgba(255,255,255,.05)', { 'stroke-width': 1.2 });
    // 上の通路
    s += poly([[a[0], a[1] - h], [b[0], b[1] - h], [b[0] + ox, b[1] + oy - h], [a[0] + ox, a[1] + oy - h]], C.st1, { 'stroke-width': 1.2 });
    // 胸壁
    const n = Math.max(1, Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / 18));
    for (let i = 0; i < n; i++) {
      const t0 = (i + 0.2) / n, t1 = (i + 0.7) / n;
      const x0 = a[0] + (b[0] - a[0]) * t0, y0 = a[1] + (b[1] - a[1]) * t0, x1 = a[0] + (b[0] - a[0]) * t1, y1 = a[1] + (b[1] - a[1]) * t1;
      s += poly([[x0, y0 - h], [x1, y1 - h], [x1, y1 - h - 10], [x0, y0 - h - 10]], C.st2, { 'stroke-width': 1.2 });
    }
    return s;
  }
  function towerArt(x, y, r, h, cone) {
    let s = cyl(x, y, r, h, 'url(#bm-bricks)', C.st1);
    s += el('path', { d: `M${f(x - r)},${f(y - h)} L${f(x - r)},${f(y)} A${f(r)},${f(r * 0.5)} 0 0 0 ${f(x + r)},${f(y)} L${f(x + r)},${f(y - h)}`, fill: 'rgba(0,0,0,.12)', stroke: 'none' });
    for (let i = 0; i < 6; i++) { const a = Math.PI * (i / 5); const cx = x - Math.cos(a) * r * 0.9, cy = y - h + Math.sin(a) * r * 0.45; s += rect(cx - 5, cy - 10, 10, 10, C.st2, { 'stroke-width': 1.1 }); }
    s += rect(x - 4, y - h * 0.55, 8, 14, '#2a2420', { rx: 4 });
    if (cone) s += path(`M${f(x - r - 4)},${f(y - h - 4)} L${f(x)},${f(y - h - r * 2.2)} L${f(x + r + 4)},${f(y - h - 4)} A${f(r + 4)},${f((r + 4) * 0.5)} 0 0 1 ${f(x - r - 4)},${f(y - h - 4)} Z`, C.sla) + flag(x, y - h - r * 2.2 + 2, C.red);
    return g(s, { class: 'tower', 'data-key': 'fort' });
  }
  /** 双子の天使の石像（向かい合う） */
  function angel(x, y, flip) {
    const k = flip ? -1 : 1;
    const P = (pts) => pts.map(([px, py]) => [x + px * k, y + py]);
    let s = poly(P([[-16, 0], [16, 0], [12, -60], [8, -88], [-6, -88], [-12, -60]]), C.st2);
    s += poly(P([[2, -86], [30, -120], [40, -90], [24, -70], [10, -64]]), C.st1);           // 翼
    s += poly(P([[8, -78], [22, -112], [-2, -96]]), C.st2);                                   // 上げた腕
    s += ell(x + 1 * k, y - 96, 9, 10, C.st1);
    s += path(`M${x - 8 * k},${y - 100} q${8 * k},-8 ${16 * k},0`, 'none', { 'stroke-width': 2 });
    s += path(`M${x - 10 * k},${y - 40} q${10 * k},6 ${20 * k},-2 M${x - 12 * k},${y - 20} q${12 * k},6 ${24 * k},-2`, 'none', { 'stroke-width': 1, stroke: 'rgba(43,35,29,.5)' });
    return box(x, y + 6, 40, 20, 14, C.st3, C.st2) + g(s, { transform: '' });
  }
  function riftArt() {
    const { x, y } = RIFT;
    let s = box(x, y + 6, 170, 30, 120, 'url(#bm-bricks)', C.st1);
    s += path(`M${x - 42},${y + 21} L${x - 42},${y - 60} Q${x},${y - 112} ${x + 42},${y - 60} L${x + 42},${y + 21} Z`, '#120c22');
    s += g(el('ellipse', { cx: x, cy: y - 24, rx: 34, ry: 52, fill: 'url(#bm-rift)', stroke: 'none' }) + el('ellipse', { cx: x, cy: y - 24, rx: 22, ry: 36, fill: 'none', stroke: '#e0c8ff', 'stroke-width': 1.4, 'stroke-dasharray': '6 8' }), { class: 'bm-rift' });
    s += glow(x, y - 24, 46, '#a87aff', 'bm-glow bm-pulse');
    s += path(`M${x - 50},${y + 21} L${x - 50},${y - 62} Q${x},${y - 122} ${x + 50},${y - 62} L${x + 50},${y + 21}`, 'none', { stroke: C.st3, 'stroke-width': 9 });
    s += path(`M${x - 50},${y - 62} Q${x},${y - 122} ${x + 50},${y - 62}`, 'none', { stroke: C.st1, 'stroke-width': 3 });
    s += angel(x - 78, y + 36, false) + angel(x + 78, y + 36, true);
    return g(s, { class: 'rift', 'data-key': 'rift' });
  }
  function plazaArt() {
    const { x, y, r } = PLAZA;
    let s = el('ellipse', { cx: x, cy: y, rx: r, ry: r * 0.62, fill: 'url(#bm-cobble)', stroke: OL, 'stroke-width': 1.6 });
    for (let i = 1; i <= 3; i++) s += el('ellipse', { cx: x, cy: y, rx: r * i / 4, ry: r * 0.62 * i / 4, fill: 'none', stroke: 'rgba(43,35,29,.25)', 'stroke-width': 1.2 });
    return g(s, { class: 'plaza', 'data-key': 'plaza' });
  }
  function fountainArt() {
    const { x, y } = PLAZA;
    let s = cyl(x, y + 8, 40, 12, C.st2, C.st1, 20) + el('ellipse', { cx: x, cy: y - 4, rx: 33, ry: 15, fill: '#6fc6e8', stroke: 'none', class: 'bm-water' });
    s += glow(x, y - 10, 34, '#7fd8ff', 'bm-glow bm-pulse');
    s += cyl(x, y - 2, 9, 26, C.st2, C.st1, 4) + cyl(x, y - 28, 18, 5, C.st2, C.st1, 8);
    s += g(path(`M${x},${y - 34} q-10,-22 -22,8 M${x},${y - 34} q10,-22 22,8 M${x},${y - 34} l0,-18`, 'none', { stroke: '#bff0ff', 'stroke-width': 2.4 }), { class: 'bm-spray' });
    return g(s, { 'data-key': 'plaza' });
  }
  function bench(x, y) { return rect(x - 16, y - 10, 32, 5, C.wd1) + rect(x - 16, y - 18, 32, 5, C.wd1) + line(x - 13, y - 5, x - 13, y + 2, 2.4, C.wd3) + line(x + 13, y - 5, x + 13, y + 2, 2.4, C.wd3); }
  const BENCHES = [[-78, -40], [78, -40], [-84, 40], [84, 40]].map(([dx, dy]) => ({ x: PLAZA.x + dx, y: PLAZA.y + dy }));
  function memorialArt(x, y) { return g(box(x, y, 26, 16, 8, C.st2, C.st1) + poly([[x - 7, y - 8], [x + 7, y - 8], [x + 4, y - 50], [x, y - 56], [x - 4, y - 50]], C.st1) + ell(x - 10, y + 6, 4, 3, '#ffd0e0') + ell(x + 10, y + 7, 4, 3, '#fff'), { class: 'memorial', 'data-key': 'memorial' }); }
  function gatehouseArt() {
    const { x, y } = GATEHOUSE;
    let s = box(x, y, 110, 34, 96, 'url(#bm-bricks)', C.st1) + path(`M${x - 24},${y + 17} L${x - 24},${y - 40} Q${x},${y - 64} ${x + 24},${y - 40} L${x + 24},${y + 17} Z`, '#2a2420');
    for (let i = 0; i < 5; i++) s += rect(x - 52 + i * 24, y - 17 - 96 - 12, 12, 12, C.st2, { 'stroke-width': 1.1 });
    return g(s, { class: 'gatehouse', 'data-key': 'dock' });
  }
  /** 雲（ゆっくり流れる） */
  function cloud(x, y, s, cls) {
    return g(ell(x, y, 60 * s, 22 * s, '#fff', { stroke: '#c8d8ea', 'stroke-width': 1.5 }) + ell(x - 34 * s, y + 4 * s, 34 * s, 16 * s, '#fff', { stroke: 'none' }) + ell(x + 32 * s, y - 6 * s, 40 * s, 20 * s, '#fff', { stroke: 'none' }) + ell(x - 6 * s, y - 16 * s, 34 * s, 18 * s, '#fff', { stroke: 'none' }), { class: cls || 'bm-cloud' });
  }
  function rock(x, y, s) {
    return g(path(`M${x - 18 * s},${y} L${x + 20 * s},${y - 2 * s} L${x + 8 * s},${y + 30 * s} L${x - 2 * s},${y + 40 * s} L${x - 10 * s},${y + 22 * s} Z`, '#8a7a6a') + path(`M${x - 18 * s},${y} L${x + 20 * s},${y - 2 * s} L${x + 14 * s},${y - 9 * s} L${x - 12 * s},${y - 8 * s} Z`, C.gr1), { class: 'bm-rock' });
  }

  function defs() {
    return `<defs>
      <filter id="bm-blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6"/></filter>
      <pattern id="bm-bricks" width="24" height="14" patternUnits="userSpaceOnUse"><rect width="24" height="14" fill="${C.st2}"/><path d="M0 0H24M0 7H24M8 0V7M20 7V14" stroke="${C.st3}" stroke-width="1.2"/><rect x="1" y="1" width="6" height="5" fill="${C.st1}" opacity=".35"/></pattern>
      <pattern id="bm-cobble" width="22" height="14" patternUnits="userSpaceOnUse"><rect width="22" height="14" fill="#b4ae9f"/><ellipse cx="5" cy="4" rx="5" ry="3.4" fill="#c4bfb2" stroke="#8a857a" stroke-width=".9"/><ellipse cx="16" cy="4" rx="5" ry="3.4" fill="#bdb7a9" stroke="#8a857a" stroke-width=".9"/><ellipse cx="11" cy="11" rx="5" ry="3.4" fill="#c9c3b6" stroke="#8a857a" stroke-width=".9"/><ellipse cx="0" cy="11" rx="5" ry="3.4" fill="#b8b2a4" stroke="#8a857a" stroke-width=".9"/><ellipse cx="22" cy="11" rx="5" ry="3.4" fill="#b8b2a4" stroke="#8a857a" stroke-width=".9"/></pattern>
      <pattern id="bm-planks" width="40" height="8" patternUnits="userSpaceOnUse"><rect width="40" height="8" fill="${C.wd1}"/><path d="M0 0H40M14 0V8M32 0V8" stroke="${C.wd3}" stroke-width="1"/></pattern>
      <pattern id="bm-grass" width="60" height="40" patternUnits="userSpaceOnUse"><rect width="60" height="40" fill="${C.gr1}"/><path d="M8 10l2-5 2 5M38 26l2-5 2 5M24 34l2-4 2 4M50 8l2-4 2 4" stroke="${C.gr3}" stroke-width="1.2" fill="none"/><ellipse cx="30" cy="16" rx="10" ry="4" fill="${C.gr2}" opacity=".5"/></pattern>
      <linearGradient id="bm-cliff" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a7a66"/><stop offset=".6" stop-color="#6a5a4a"/><stop offset="1" stop-color="#4a3e34"/></linearGradient>
      <radialGradient id="bm-rift"><stop offset="0" stop-color="#ffffff"/><stop offset=".25" stop-color="#d8b8ff"/><stop offset=".6" stop-color="#7a4ad8"/><stop offset="1" stop-color="#1a0c3a"/></radialGradient>
      <linearGradient id="bm-beam" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff3c0" stop-opacity="0"/><stop offset=".5" stop-color="#fff8dc" stop-opacity=".95"/><stop offset="1" stop-color="#fff3c0" stop-opacity="0"/></linearGradient>
    </defs>`;
  }

  /** 島の土台（雲・岩・崖・地面・道） */
  function baseArt(paths) {
    const pts = ISLAND.map(p => p.join(',')).join(' ');
    let s = '';
    // 遠くの雲と浮かぶ岩
    s += cloud(120, 160, 1.2) + cloud(880, 120, 1.0, 'bm-cloud slow') + cloud(60, 900, 0.9, 'bm-cloud slow') + cloud(960, 820, 1.1) + cloud(940, 1300, 0.9, 'bm-cloud slow');
    s += rock(110, 380, 1.1) + rock(940, 470, 0.8) + rock(60, 1180, 0.9) + rock(960, 1640, 1.0) + rock(230, 1700, 0.8) + rock(860, 210, 0.6);
    // 崖（島の下）
    s += el('polygon', { points: ISLAND.map(([x, y]) => `${x},${y}`).join(' ') + ` 860,1560 720,1660 560,1740 430,1730 300,1660 170,1540 110,1400`, fill: 'url(#bm-cliff)', stroke: OL, 'stroke-width': 2 });
    s += path('M200,1500 l30,90 M350,1560 l10,120 M520,1580 l-6,130 M690,1560 l-20,90 M800,1500 l-30,70', 'none', { stroke: 'rgba(43,35,29,.45)', 'stroke-width': 2 });
    s += path('M150,1470 q40,30 90,10 M640,1520 q50,20 110,-10', 'none', { stroke: C.gr3, 'stroke-width': 6 });
    // 地面
    s += el('polygon', { points: pts, fill: 'url(#bm-grass)', stroke: OL, 'stroke-width': 2 });
    // 道（石畳）
    for (const d of paths) s += path(d, 'none', { stroke: '#8f897d', 'stroke-width': 30, opacity: 0.9 }) + path(d, 'none', { stroke: 'url(#bm-cobble)', 'stroke-width': 24 });
    // 木立
    for (const [x, y, sc] of [[150, 600, 0.9], [410, 680, 0.8], [760, 840, 0.9], [840, 1220, 0.8], [140, 1180, 0.85], [470, 1320, 0.9], [420, 470, 0.7], [690, 1300, 0.7]]) s += tree(x, y, sc);
    return s;
  }
  /** 前の雲（島の下に流れる雲海） */
  function seaArt() { return cloud(160, 1660, 1.6, 'bm-cloud') + cloud(520, 1730, 2.0, 'bm-cloud slow') + cloud(860, 1700, 1.5, 'bm-cloud') + cloud(-20, 1500, 1.3, 'bm-cloud slow') + cloud(1040, 1480, 1.2, 'bm-cloud'); }

  // ---------- ちびキャラ（英雄） ----------
  const HAIR = {
    short: (c) => path('M-12,-30 Q-13,-46 0,-47 Q13,-46 12,-30 Q8,-38 0,-37 Q-8,-38 -12,-30 Z', c),
    bob: (c) => path('M-13,-24 Q-15,-47 0,-48 Q15,-47 13,-24 L9,-24 Q10,-34 4,-38 Q-2,-33 -9,-36 Q-10,-30 -9,-24 Z', c),
    long: (c) => path('M-13,-14 Q-16,-47 0,-48 Q16,-47 13,-14 L8,-16 Q10,-34 0,-38 Q-10,-34 -8,-16 Z', c),
    ponytail: (c) => path('M-12,-30 Q-13,-47 0,-48 Q13,-47 12,-30 Q8,-38 0,-37 Q-8,-38 -12,-30 Z', c) + path('M10,-42 Q24,-36 18,-18 Q14,-30 8,-34 Z', c),
    twin: (c) => path('M-12,-30 Q-13,-47 0,-48 Q13,-47 12,-30 Q8,-38 0,-37 Q-8,-38 -12,-30 Z', c) + path('M-12,-38 Q-24,-30 -18,-16 Q-14,-28 -11,-32 Z M12,-38 Q24,-30 18,-16 Q14,-28 11,-32 Z', c),
    swept: (c) => path('M-12,-30 Q-14,-48 4,-48 Q16,-45 12,-30 Q4,-42 -12,-30 Z', c),
    messy: (c) => path('M-13,-29 L-15,-40 L-9,-38 L-8,-48 L-2,-42 L3,-49 L6,-41 L12,-45 L11,-36 L15,-33 L12,-29 Q6,-37 0,-36 Q-7,-37 -13,-29 Z', c),
    spiky: (c) => path('M-12,-30 L-16,-44 L-8,-40 L-6,-52 L0,-42 L6,-52 L8,-40 L16,-44 L12,-30 Q6,-36 0,-35 Q-6,-36 -12,-30 Z', c),
    bald: () => '',
  };
  /** 英雄のちびキャラ。look は英雄の見た目（髪・服の色など） */
  function chibi(look, cls) {
    look = look || {};
    const skin = look.skin || '#f2d6c4', hair = look.hair || '#5a3a22', c1 = look.c1 || '#4a5a8a', c2 = look.c2 || '#c8a040', pants = look.pants || '#3a3a44', boots = look.boots || '#2a2a32', eye = look.eye || '#3a2a22';
    const top = look.top || 'leather';
    const gear = look.gear || [];
    let s = el('ellipse', { cx: 0, cy: 0, rx: 11, ry: 4, fill: 'rgba(0,0,0,.28)', class: 'ch-shadow' });
    // 脚（歩くと交互に動く）
    s += g(rect(-6, -11, 5, 11, pants, { 'stroke-width': 1.2 }) + rect(-6.5, -3, 6, 3.5, boots, { 'stroke-width': 1 }), { class: 'ch-leg l' });
    s += g(rect(1, -11, 5, 11, pants, { 'stroke-width': 1.2 }) + rect(0.5, -3, 6, 3.5, boots, { 'stroke-width': 1 }), { class: 'ch-leg r' });
    // 体と服
    if (top === 'coat' || top === 'robe' || top === 'dress') s += path('M-9,-22 L9,-22 L12,-4 L-12,-4 Z', c1, { 'stroke-width': 1.3 }) + line(0, -22, 0, -5, 1, c2);
    else if (top === 'armor') s += rect(-9, -22, 18, 13, c1, { rx: 3, 'stroke-width': 1.3 }) + rect(-10, -24, 20, 4, look.metal || '#a8b0bc', { rx: 2, 'stroke-width': 1 });
    else s += rect(-8, -22, 16, 13, c1, { rx: 3, 'stroke-width': 1.3 }) + line(-8, -12, 8, -12, 2, c2);
    if (gear.includes('cape')) s = path('M-10,-22 L10,-22 L13,-2 L-13,-2 Z', look.cape || '#6a2a3a', { 'stroke-width': 1.2 }) + s;
    // 腕（作業・素振りで動く）。武器を持つ
    const wcol = '#d8dde6';
    const weap = look.weapon === 'staff' || look.weapon === 'wand' ? line(4, -2, 4, -24, 2.2, '#7a5a32') + el('circle', { cx: 4, cy: -26, r: 3, fill: look.gem || '#7af', stroke: OL, 'stroke-width': 1 })
      : look.weapon === 'bow' ? path('M4,-24 Q12,-12 4,0', 'none', { stroke: '#7a5a32', 'stroke-width': 2 }) + line(4, -24, 4, 0, 0.8, '#eee')
      : look.weapon === 'axe' || look.weapon === 'hammer' ? line(4, -2, 4, -22, 2.4, '#7a5a32') + rect(1, -26, 9, 7, '#a8b0bc', { 'stroke-width': 1 })
      : look.weapon === 'dagger' ? line(4, -4, 4, -14, 2.2, wcol) : line(4, -2, 4, -26, 2.6, wcol) + line(1, -6, 7, -6, 2, '#7a5a32');
    s += g(rect(-12, -21, 4.5, 10, c1, { rx: 2, 'stroke-width': 1.1 }) + ell(-9.8, -10.5, 2.6, 2.6, skin, { 'stroke-width': 1 }), { class: 'ch-arm l' });
    s += g(g(weap, { class: 'ch-weapon' }) + rect(7.5, -21, 4.5, 10, c1, { rx: 2, 'stroke-width': 1.1 }) + ell(9.8, -10.5, 2.6, 2.6, skin, { 'stroke-width': 1 }), { class: 'ch-arm r' });
    // 頭（大きめ）
    let head = '';
    if (look.style === 'long' || look.style === 'bob') head += (HAIR[look.style] || HAIR.short)(hair).replace(/^<path/, '<path class="ch-back"');
    head += el('circle', { cx: 0, cy: -33, r: 13, fill: skin, stroke: OL, 'stroke-width': 1.5 });
    head += ell(-4.5, -31, 2, 2.8, eye, { stroke: 'none', class: 'ch-eye' }) + ell(4.5, -31, 2, 2.8, eye, { stroke: 'none', class: 'ch-eye' }) + ell(-3.8, -32.3, 0.7, 0.9, '#fff', { stroke: 'none' }) + ell(5.2, -32.3, 0.7, 0.9, '#fff', { stroke: 'none' });
    head += ell(-8, -27, 2.2, 1.2, 'rgba(255,120,120,.35)', { stroke: 'none' }) + ell(8, -27, 2.2, 1.2, 'rgba(255,120,120,.35)', { stroke: 'none' });
    if (gear.includes('helmet')) head += path('M-14,-32 Q-14,-49 0,-49 Q14,-49 14,-32 Z', look.metal || '#a8b0bc');
    else if (gear.includes('hood')) head += path('M-15,-26 Q-16,-50 0,-50 Q16,-50 15,-26 Q12,-40 0,-40 Q-12,-40 -15,-26 Z', look.c1 || '#3a4a3a');
    else if (gear.includes('wizardHat')) head += (HAIR[look.style] || HAIR.short)(hair) + path('M-17,-40 L17,-40 L4,-46 L-2,-66 L-6,-46 Z', look.hat || '#3a2a5a');
    else head += (HAIR[look.style] || HAIR.short)(hair);
    s += g(head, { class: 'ch-head' });
    return g(s, { class: 'ch-body' });
  }
  // 見本の英雄（確認用・保存はしない）
  const DEMO_LOOKS = [
    { name: '戦士', cls: 'warrior', look: { skin: '#e8c4a8', hair: '#6a3a22', style: 'spiky', c1: '#8a2a2a', c2: '#e0b040', top: 'armor', metal: '#b8c0cc', weapon: 'axe', gear: ['cape'], cape: '#5a1a1a' } },
    { name: '魔導士', cls: 'mage', look: { skin: '#f4dccc', hair: '#3a2a6a', style: 'long', c1: '#4a3a8a', c2: '#d8b0ff', top: 'robe', weapon: 'staff', gem: '#c8a0ff', gear: ['wizardHat'], hat: '#2a1e4a', eye: '#6a4ad8' } },
    { name: '弓使い', cls: 'archer', look: { skin: '#f0d0b8', hair: '#c88a3a', style: 'ponytail', c1: '#3a6a3a', c2: '#d8c070', top: 'leather', weapon: 'bow', gear: ['hood'], eye: '#3a6a3a' } },
    { name: '僧侶', cls: 'priest', look: { skin: '#f6e0d0', hair: '#f0d890', style: 'twin', c1: '#f0ece0', c2: '#d8a830', top: 'robe', weapon: 'staff', gem: '#ffe08a', gear: [] } },
  ];

  root.BaseArt = { W, H, C, ISLAND, TOWERS, RIFT, PLAZA, GATEHOUSE, EAST_OPEN, BENCHES, SIZE, ART, defs, baseArt, seaArt, wallSeg, towerArt, riftArt, plazaArt, fountainArt, bench, memorialArt, gatehouseArt, chibi, DEMO_LOOKS, el, g, glow };
})(typeof window !== 'undefined' ? window : globalThis);
