/* 星喚の塔 — ドット絵（コードで描く。画像ファイルは使わない） */
(function (root) {
  'use strict';
  const D = root.GameData;
  const OUTLINE = '#1a1226';
  const HW = 32, HH = 64;                     // 英雄の絵の大きさ（ドット）。斜め前から見た、人の頭身の姿

  // ---------- 色の道具 ----------
  function hex(c) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function toHex(r, g, b) { return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join(''); }
  function shade(c, k) { if (!c || c[0] !== '#') return c; const [r, g, b] = hex(c); return toHex(r * k, g * k, b * k); }

  function makeGrid(w, h) { return Array.from({ length: h }, () => Array(w).fill(null)); }

  /** rows（文字列の配列）を grid に塗る。'.' は塗らない。pal で文字 → 色 */
  function paint(grid, rows, top, pal, left) {
    left = left || 0;
    rows.forEach((row, dy) => {
      const y = top + dy;
      if (y < 0 || y >= grid.length) return;
      for (let dx = 0; dx < row.length; dx++) {
        const ch = row[dx];
        if (ch === '.' || ch === ' ') continue;
        const x = left + dx;
        if (x < 0 || x >= grid[0].length) continue;
        const col = pal[ch];
        if (col) grid[y][x] = col;
      }
    });
  }

  /** 塗った部分のまわりに縁取りをつける */
  function outline(grid) {
    const h = grid.length, w = grid[0].length;
    const out = grid.map(r => r.slice());
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (grid[y][x]) continue;
      if ((y > 0 && grid[y - 1][x]) || (y < h - 1 && grid[y + 1][x]) || (x > 0 && grid[y][x - 1]) || (x < w - 1 && grid[y][x + 1])) {
        out[y][x] = OUTLINE;
      }
    }
    return out;
  }

  /** 右側（光の当たらない側）のふちを少し暗くして立体感を出す */
  function sideShade(grid, keep) {
    const h = grid.length, w = grid[0].length;
    const out = grid.map(r => r.slice());
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const c = grid[y][x];
      if (!c || keep.has(c)) continue;
      if (x === w - 1 || !grid[y][x + 1]) out[y][x] = shade(c, 0.76);
      else if (y > 0 && !grid[y - 1][x]) out[y][x] = shade(c, 1.12);
    }
    return out;
  }

  function toCanvas(grid) {
    const c = document.createElement('canvas');
    c.width = grid[0].length;
    c.height = grid.length;
    const ctx = c.getContext('2d');
    grid.forEach((row, y) => row.forEach((col, x) => { if (col) { ctx.fillStyle = col; ctx.fillRect(x, y, 1, 1); } }));
    return c;
  }


  // ---------- 英雄（32×64 ドット・斜め前から見た姿。骨組みに肉付けして、ポーズを変えられる） ----------
  const LIGHT = [-0.6, -0.8];                  // 光は左上から
  const WOOD = '#7a4e2a', METAL = '#d4dae6', GOLD = '#f0c850', CLOTH_W = '#f4f0e8';

  /** 描くための画用紙。色と、陰影のための「明るさ」を持つ */
  function Canvas2(w, h) {
    this.w = w; this.h = h;
    this.col = new Array(w * h).fill(null);
    this.lit = new Float32Array(w * h);
  }
  Canvas2.prototype.set = function (x, y, c, l) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h || !c) return;
    this.col[y * this.w + x] = c; this.lit[y * this.w + x] = l || 0;
  };
  /** 太さのある線（腕・脚・武器）。光の向きで3段階の陰をつける */
  Canvas2.prototype.capsule = function (x1, y1, x2, y2, r, c) {
    const minx = Math.floor(Math.min(x1, x2) - r - 1), maxx = Math.ceil(Math.max(x1, x2) + r + 1);
    const miny = Math.floor(Math.min(y1, y2) - r - 1), maxy = Math.ceil(Math.max(y1, y2) + r + 1);
    const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy || 1;
    for (let y = miny; y <= maxy; y++) for (let x = minx; x <= maxx; x++) {
      const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / len2));
      const px = x - (x1 + dx * t), py = y - (y1 + dy * t);
      const d = Math.hypot(px, py);
      if (d <= r + 0.15) this.set(x, y, c, (px * LIGHT[0] + py * LIGHT[1]) / Math.max(0.8, r));
    }
  };
  Canvas2.prototype.ellipse = function (cx, cy, rx, ry, c, flat) {
    for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++) for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
      const nx = (x - cx) / Math.max(0.5, rx), ny = (y - cy) / Math.max(0.5, ry);
      if (nx * nx + ny * ny <= 1.05) this.set(x, y, c, flat ? 0 : (nx * LIGHT[0] + ny * LIGHT[1]));
    }
  };
  /** 多角形（胴・すそ・マント・帽子） */
  Canvas2.prototype.poly = function (pts, c, shadeX) {
    const ys = pts.map(p => p[1]);
    const miny = Math.floor(Math.min(...ys)), maxy = Math.ceil(Math.max(...ys));
    const xs = pts.map(p => p[0]);
    const minx = Math.min(...xs), maxx = Math.max(...xs);
    for (let y = miny; y <= maxy; y++) {
      const cross = [];
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
        if ((ay <= y + 0.5 && by > y + 0.5) || (by <= y + 0.5 && ay > y + 0.5)) cross.push(ax + (y + 0.5 - ay) / (by - ay) * (bx - ax));
      }
      cross.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cross.length; i += 2) {
        for (let x = Math.ceil(cross[i] - 0.5); x <= Math.floor(cross[i + 1] - 0.5); x++) {
          const l = shadeX === false ? 0 : ((x - (minx + maxx) / 2) / Math.max(1, (maxx - minx) / 2)) * -0.7;
          this.set(x, y, c, l);
        }
      }
    }
  };
  /** 3段階の陰をつけ、まわりに色つきの縁取りをする */
  Canvas2.prototype.finish = function (keep) {
    const { w, h } = this;
    const out = makeGrid(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const c = this.col[y * w + x];
      if (!c) continue;
      if (keep.has(c)) { out[y][x] = c; continue; }
      const l = this.lit[y * w + x];
      out[y][x] = l > 0.42 ? shade(c, 1.18) : l < -0.38 ? shade(c, 0.72) : c;
    }
    const res = out.map(r => r.slice());
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (out[y][x]) continue;
      let n = null;
      for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < h && xx >= 0 && xx < w && out[yy][xx]) { n = out[yy][xx]; break; } }
      if (n) res[y][x] = shade(n, 0.28);
    }
    return res;
  };

  const BUILDS = { slim: 3.4, normal: 4.0, broad: 4.9 };

  // ポーズ: 角度は度（0 = 右、90 = 下）。front は手前（右）、back は奥（左）
  const POSES = {
    idle0: { fa: [78, 12], ba: [100, 10], fl: [96, 0], bl: [86, 0], lean: 0, bob: 0 },
    idle1: { fa: [80, 14], ba: [98, 12], fl: [96, 0], bl: [86, 0], lean: 0, bob: 1 },
    walk0: { fa: [62, 18], ba: [118, 8], fl: [112, -14], bl: [68, 16], lean: 1, bob: 0 },
    walk1: { fa: [80, 12], ba: [100, 10], fl: [94, 4], bl: [88, 6], lean: 1, bob: 1 },
    walk2: { fa: [112, 8], ba: [66, 18], fl: [68, 16], bl: [112, -14], lean: 1, bob: 0 },
    walk3: { fa: [80, 12], ba: [100, 10], fl: [88, 6], bl: [94, 4], lean: 1, bob: 1 },
    atk0:  { fa: [-70, 40], ba: [120, 20], fl: [100, 0], bl: [78, 6], lean: -1, bob: 0 },
    atk1:  { fa: [20, 6], ba: [130, 10], fl: [70, 14], bl: [108, -6], lean: 2, bob: 0 },
    cast:  { fa: [-30, 30], ba: [-40, 34], fl: [96, 0], bl: [84, 0], lean: 0, bob: 0 },
    hurt:  { fa: [140, -20], ba: [60, 20], fl: [104, -6], bl: [80, 6], lean: -2, bob: 1 },
  };
  const rad = (d) => d * Math.PI / 180;

  /** look とポーズから 32×64 の絵を作る */
  function heroGrid(look, pose, opts) {
    const P = POSES[pose] || POSES.idle0;
    const noW = !!(opts && opts.noWeapon);      // 武器は描かない（あとから Blender の武器の絵を重ねる）
    const cv = new Canvas2(HW, HH);
    const gear = look.gear || [];
    const has = (k) => gear.includes(k);
    const S = look.skin, H = look.hair, C1 = look.c1, C2 = look.c2;
    const PANTS = look.pants, BOOT = look.boots, EYE = look.eye || '#2a1d3a';
    const M = look.metal || METAL, GEM = look.gem || '#ffe27a', HAT = look.hat || C1;
    const top = look.top || 'tunic';
    const robe = top === 'robe', dress = top === 'dress';
    const sw = BUILDS[look.build] || BUILDS.normal;
    const hgt = 54 - (look.h || 0) * 2.2;                 // 背の高さ
    const feet = 62;
    const headTop = feet - hgt + P.bob;
    const cx = 15 + P.lean * 0.5;
    const headR = 4.1;
    const hc = { x: cx + 1 + P.lean * 0.6, y: headTop + 4.6 };
    const neckY = headTop + 9.4;
    const shY = headTop + 11.2;
    const waistY = headTop + 23;
    const hipY = headTop + 27.5;
    const legLen = feet - hipY;
    const upperArm = hgt * 0.17, foreArm = hgt * 0.15;
    const sF = { x: cx + sw * 0.95 + P.lean, y: shY + 0.6 }, sB = { x: cx - sw * 0.75 + P.lean, y: shY - 0.4 };
    const hF = { x: cx + 1.8, y: hipY }, hB = { x: cx - 1.6, y: hipY };
    const limb = (s, a1, bend, l1, l2) => {
      const e = { x: s.x + Math.cos(rad(a1)) * l1, y: s.y + Math.sin(rad(a1)) * l1 };
      const a2 = a1 + bend;
      const h = { x: e.x + Math.cos(rad(a2)) * l2, y: e.y + Math.sin(rad(a2)) * l2 };
      return { s, e, h, a2 };
    };
    const armF = limb(sF, P.fa[0], P.fa[1], upperArm, foreArm);
    const armB = limb(sB, P.ba[0], P.ba[1], upperArm * 0.95, foreArm * 0.95);
    const legF = limb(hF, P.fl[0], P.fl[1], legLen * 0.5, legLen * 0.52);
    const legB = limb(hB, P.bl[0], P.bl[1], legLen * 0.5, legLen * 0.52);
    // 足は地面より下に行かない
    for (const L of [legF, legB]) { const over = L.h.y - feet; if (over > 0) { L.h.y = feet; L.e.y -= over / 2; } }

    const sleeveC = top === 'armor' ? M : top === 'vest' ? S : C1;
    const foreC = top === 'armor' ? shade(M, 0.85) : (top === 'leather' || top === 'vest' || top === 'dress' || top === 'tunic') ? S : C1;
    const armR = Math.max(1.3, sw * 0.36), legR = Math.max(1.5, sw * 0.42);

    // ===== 1. いちばん奥: マント・羽・後ろ髪・矢筒 =====
    if (has('cape')) {
      const X = look.cape || '#7a2a34';
      const sway = pose.startsWith('walk') ? (pose === 'walk0' ? -2 : pose === 'walk2' ? 1 : -0.5) : 0;
      cv.poly([[sB.x - 1.5, shY - 1], [sF.x + 0.5, shY - 1], [cx + 3 + sway, feet - 3], [cx - 7 + sway * 1.5, feet - 1], [cx - 5, waistY]], X);
    }
    if (has('wings')) {
      const Wc = '#d8fbff';
      cv.poly([[cx - 2, shY + 2], [cx - 14, shY - 8], [cx - 15, shY + 4], [cx - 8, shY + 12]], Wc, false);
      cv.poly([[cx + 1, shY + 2], [cx + 9, shY - 10], [cx + 11, shY + 2], [cx + 5, shY + 10]], shade(Wc, 0.9), false);
    }
    const longHair = look.style === 'long' || look.style === 'ponytail' || look.style === 'twin';
    if (look.style === 'long' && !has('helmet')) cv.poly([[hc.x - 4.5, hc.y - 1], [hc.x + 2, hc.y - 1], [hc.x + 1, hc.y + 13], [hc.x - 6, hc.y + 14]], shade(H, 0.85));
    if (look.style === 'ponytail' && !has('helmet')) { cv.capsule(hc.x - 3.5, hc.y - 1.5, hc.x - 6.5, hc.y + 4, 1.6, H); cv.capsule(hc.x - 6.5, hc.y + 4, hc.x - 6, hc.y + 11, 1.3, shade(H, 0.9)); }
    if (!noW && look.weapon === 'bow') { cv.capsule(sB.x + 0.5, shY - 3, sB.x - 2.5, shY + 9, 1.4, '#6a4026'); cv.capsule(sB.x + 1, shY - 5, sB.x + 0.5, shY - 3, 0.8, CLOTH_W); }

    // ===== 2. 奥の腕と脚 =====
    const drawLeg = (L, back) => {
      const pc = back ? shade(PANTS, 0.85) : PANTS;
      cv.capsule(L.s.x, L.s.y, L.e.x, L.e.y, legR, pc);
      const bootStart = { x: L.e.x + (L.h.x - L.e.x) * 0.35, y: L.e.y + (L.h.y - L.e.y) * 0.35 };
      cv.capsule(L.e.x, L.e.y, bootStart.x, bootStart.y, legR * 0.92, pc);
      cv.capsule(bootStart.x, bootStart.y, L.h.x, L.h.y - 0.5, legR * 0.95, back ? shade(BOOT, 0.85) : BOOT);
      cv.capsule(L.h.x - 0.5, L.h.y, L.h.x + 2.2, L.h.y, 1.1, back ? shade(BOOT, 0.85) : BOOT);   // つま先
    };
    const drawArm = (A, back) => {
      const k = back ? 0.82 : 1;
      cv.capsule(A.s.x, A.s.y, A.e.x, A.e.y, armR, shade(sleeveC, k));
      cv.capsule(A.e.x, A.e.y, A.h.x, A.h.y, armR * 0.9, shade(foreC, k));
      if (top === 'robe' && !back) cv.capsule(A.e.x, A.e.y, A.e.x + Math.cos(rad(A.a2)) * 2.5, A.e.y + Math.sin(rad(A.a2)) * 2.5, armR * 1.35, shade(C1, k));
      cv.ellipse(A.h.x, A.h.y, 1.3, 1.3, top === 'armor' ? shade(M, 0.8 * k) : shade(S, k));
    };
    drawArm(armB, true);
    if (!robe) drawLeg(legB, true);

    // ===== 3. 胴と服 =====
    const tw = sw * 0.85;           // 腰の太さ
    const torso = [[sB.x - 0.8, shY], [sF.x + 0.8, shY + 0.4], [cx + tw + P.lean * 0.5, waistY], [cx + tw * 0.95, hipY + 1], [cx - tw * 0.95, hipY + 1], [cx - tw + P.lean * 0.3, waistY]];
    if (robe || dress) {
      const len = robe ? feet - 0.5 : feet - 8;
      const flare = robe ? 5.5 : 4.5;
      const sway = pose.startsWith('walk') ? (pose === 'walk0' ? 1.5 : pose === 'walk2' ? -1.5 : 0) : 0;
      cv.poly([[cx - tw, waistY], [cx + tw, waistY], [cx + tw + flare + sway, len], [cx - tw - flare + sway, len]], C1);
      cv.poly([[cx + 0.5, waistY + 1], [cx + 2, waistY + 1], [cx + 3 + flare * 0.4 + sway, len], [cx + 1 + flare * 0.2 + sway, len]], C2, false);   // 前の縁
      if (dress) { drawLeg(legB, true); drawLeg(legF, false); cv.poly([[cx - tw, waistY], [cx + tw, waistY], [cx + tw + flare + sway, len], [cx - tw - flare + sway, len]], C1); }
      cv.poly(torso, C1);
      cv.capsule(cx - tw, waistY, cx + tw, waistY, 0.9, C2);
      if (robe) { cv.capsule(legF.h.x, feet - 0.5, legF.h.x + 2, feet - 0.5, 1, BOOT); }
    } else {
      cv.poly(torso, top === 'armor' ? M : top === 'vest' ? S : C1);
      if (top === 'coat') {
        const tail = Math.min(feet - 6, hipY + 13);
        const sway = pose.startsWith('walk') ? (pose === 'walk0' ? -1.5 : pose === 'walk2' ? 1.5 : 0) : 0;
        drawLeg(legF, false);
        cv.poly([[cx - tw, hipY - 1], [cx - 0.5, hipY], [cx - 1 + sway, tail], [cx - tw - 3 + sway, tail - 1]], shade(C1, 0.9));
        cv.poly([[cx + 1.5, hipY], [cx + tw + 0.5, hipY - 1], [cx + tw + 3 + sway, tail - 1], [cx + 2.5 + sway, tail]], C1);
        cv.capsule(cx + 1, shY + 2, cx + 1.5, hipY, 0.5, C2);
        for (let y = shY + 4; y < waistY; y += 3) cv.set(cx + 1.5, y, GOLD);
        cv.capsule(cx - tw, waistY, cx + tw, waistY, 0.8, shade(C1, 0.5));
        cv.set(cx + 1, waistY, C2);
      } else if (top === 'armor') {
        cv.poly([[cx - 1.5, shY + 3], [cx + 3, shY + 3], [cx + 2.5, hipY + 6], [cx - 1, hipY + 6]], C1, false);       // 胸当ての上の布
        cv.capsule(cx - tw, waistY, cx + tw, waistY, 0.9, '#4a3424');
        cv.capsule(cx - tw + 0.5, shY + 5.5, cx + tw, shY + 5.5, 0.5, shade(M, 0.75));
        drawLeg(legF, false);
      } else if (top === 'vest') {
        cv.poly([[sB.x - 0.5, shY], [cx - 1, shY + 1], [cx - 1.2, waistY], [cx - tw, waistY]], C1);
        cv.poly([[cx + 1.8, shY + 1], [sF.x + 0.5, shY + 0.4], [cx + tw, waistY], [cx + 2, waistY]], C1);
        cv.set(cx, shY + 6, shade(S, 0.8)); cv.set(cx + 1, shY + 6, shade(S, 0.8)); cv.set(cx, shY + 9, shade(S, 0.8));
        cv.capsule(cx - tw, waistY + 1, cx + tw, waistY + 1, 0.9, C2);
        drawLeg(legF, false);
      } else if (top === 'leather') {
        cv.capsule(sF.x - 0.5, shY + 0.5, cx - tw + 0.5, waistY - 1, 0.6, C2);
        cv.capsule(cx - tw, waistY, cx + tw, waistY, 0.9, C2);
        cv.set(cx + 1, waistY, GOLD);
        drawLeg(legF, false);
      } else if (top === 'overalls') {
        cv.poly([[cx - tw + 0.5, shY + 4], [cx + tw - 0.5, shY + 4], [cx + tw, hipY + 1], [cx - tw, hipY + 1]], C1);
        cv.capsule(cx - tw + 1.2, shY, cx - tw + 1.2, shY + 4, 0.6, C1); cv.capsule(cx + tw - 1, shY, cx + tw - 1, shY + 4, 0.6, C1);
        drawLeg(legF, false);
      } else {
        cv.capsule(cx - tw, waistY, cx + tw, waistY, 0.9, C2);
        cv.set(cx + 1, waistY, GOLD);
        cv.poly([[cx - tw, waistY + 1], [cx + tw, waistY + 1], [cx + tw + 1, hipY + 3], [cx - tw - 1, hipY + 3]], C1);   // チュニックのすそ
        drawLeg(legF, false);
      }
    }
    if (top === 'armor') {   // 肩当て
      cv.ellipse(sF.x, sF.y + 0.4, sw * 0.62, 2.1, M);
      cv.ellipse(sB.x, sB.y + 0.4, sw * 0.5, 1.8, shade(M, 0.85));
    }

    // ===== 4. 首と頭 =====
    cv.capsule(hc.x - 0.3, hc.y + 3, cx + 0.6, neckY + 1.2, 1.25, shade(S, 0.9));
    if (has('scarf')) {
      const Q = look.scarf || '#b03a3a';
      cv.capsule(cx - 2.5, neckY + 1, cx + 3, neckY + 1.4, 1.4, Q);
      cv.capsule(cx - 2, neckY + 1.5, cx - 6, neckY + 6 + (pose.startsWith('walk') ? 1 : 0), 1, shade(Q, 0.85));
    }
    cv.ellipse(hc.x, hc.y, headR - 0.3, headR + 0.3, S);
    cv.ellipse(hc.x + 1.2, hc.y + 2.2, 2.4, 1.8, S);                          // あご（斜め前を向く）
    cv.set(hc.x - 3.4, hc.y + 0.6, shade(S, 0.85));                           // 耳
    if (has('elfEars')) { cv.capsule(hc.x - 3.4, hc.y + 0.4, hc.x - 6, hc.y - 2.2, 0.6, S); }
    // 目（手前の目は大きく、奥の目は小さく）
    const eyeY = Math.round(hc.y + 0.6);
    cv.set(hc.x + 2, eyeY, EYE); cv.set(hc.x + 2, eyeY - 1, EYE); cv.set(hc.x + 3, eyeY, '#f4f0f0'); cv.set(hc.x + 3, eyeY - 1, shade(S, 0.8));
    cv.set(hc.x - 0.6, eyeY, EYE);
    cv.set(hc.x + 2, eyeY - 1, shade(EYE, 1.4));
    cv.set(hc.x + 3.6, eyeY + 1.6, shade(S, 0.82));                           // 鼻の陰
    cv.set(hc.x + 2.2, eyeY + 3, shade(S, 0.7));                              // 口
    if (has('scar')) { cv.set(hc.x + 1, eyeY - 2, '#a8584a'); cv.set(hc.x + 1.6, eyeY - 1, '#a8584a'); cv.set(hc.x + 2.4, eyeY + 1.4, '#a8584a'); }

    // ===== 5. 髪 =====
    if (!has('helmet')) {
      const Hd = shade(H, 0.8);
      switch (look.style) {
        case 'bald':
          cv.capsule(hc.x - 3.6, hc.y + 0.5, hc.x - 3.2, hc.y + 2.5, 0.8, H);
          break;
        default: {
          // 頭のてっぺん
          cv.ellipse(hc.x - 0.4, hc.y - 2.5, headR + 0.5, 2.7, H);
          cv.poly([[hc.x - headR - 0.4, hc.y - 1.5], [hc.x - headR + 0.4, hc.y + 3.2], [hc.x - 1.8, hc.y + 1], [hc.x - 1, hc.y - 1.2]], Hd);   // 後ろ側
          // 前髪
          if (look.style === 'swept') cv.poly([[hc.x - 1, hc.y - 3.5], [hc.x + headR + 0.6, hc.y - 2.5], [hc.x + headR + 0.4, hc.y + 0.9], [hc.x + 3.2, hc.y - 0.2], [hc.x + 1.4, hc.y - 1]], H);
          else if (look.style === 'spiky') {
            cv.poly([[hc.x - 4, hc.y - 3], [hc.x - 2.5, hc.y - 7.5], [hc.x - 1, hc.y - 3.5], [hc.x + 0.5, hc.y - 8], [hc.x + 1.5, hc.y - 3.6], [hc.x + 3.5, hc.y - 6.5], [hc.x + 4.4, hc.y - 1.8]], H);
            cv.poly([[hc.x + 1, hc.y - 2.6], [hc.x + 4.6, hc.y - 1.6], [hc.x + 3.6, hc.y - 0.6]], H);
          } else if (look.style === 'messy') {
            cv.poly([[hc.x - 3, hc.y - 4], [hc.x - 1.5, hc.y - 6], [hc.x, hc.y - 4.4], [hc.x + 2, hc.y - 6], [hc.x + 4.2, hc.y - 2]], H);
            cv.poly([[hc.x + 0.5, hc.y - 3], [hc.x + 4.4, hc.y - 2], [hc.x + 4, hc.y - 0.6], [hc.x + 2.4, hc.y - 1.4]], H);
          } else cv.poly([[hc.x - 0.5, hc.y - 3.6], [hc.x + headR + 0.4, hc.y - 2.4], [hc.x + headR, hc.y - 0.4], [hc.x + 2.5, hc.y - 1.4], [hc.x + 1.2, hc.y - 0.4]], H);
          if (look.style === 'long') { cv.capsule(hc.x + 3.4, hc.y - 1, hc.x + 3.8, hc.y + 7, 0.9, H); }
          if (look.style === 'bob') { cv.poly([[hc.x - 4.6, hc.y - 1], [hc.x - 3.6, hc.y + 4.5], [hc.x - 1, hc.y + 4], [hc.x - 1.5, hc.y]], H); cv.capsule(hc.x + 3.6, hc.y - 1, hc.x + 3.8, hc.y + 3.5, 0.9, H); }
          if (look.style === 'twin') { cv.capsule(hc.x - 4.5, hc.y, hc.x - 6.5, hc.y + 9, 1.3, H); cv.capsule(hc.x + 4, hc.y, hc.x + 5, hc.y + 8, 1.1, Hd); cv.set(hc.x - 4.6, hc.y, C2); }
        }
      }
    }
    void longHair;

    // ===== 6. 頭の飾り =====
    if (has('beard')) { const Z = look.beard || H; cv.poly([[hc.x - 2, hc.y + 1.5], [hc.x + 4, hc.y + 2], [hc.x + 3.4, hc.y + 5.2], [hc.x, hc.y + 5]], Z); cv.set(hc.x + 2.2, eyeY + 2, shade(Z, 0.7)); }
    if (has('longBeard')) { const Z = look.beard || '#eeeef4'; cv.poly([[hc.x - 2, hc.y + 1.5], [hc.x + 4, hc.y + 2], [hc.x + 3, hc.y + 10], [hc.x + 0.5, hc.y + 13], [hc.x - 1, hc.y + 7]], Z); }
    if (has('mask')) { const K = look.mask || HAT; cv.poly([[hc.x - 1.5, hc.y + 1.6], [hc.x + 4.4, hc.y + 1.4], [hc.x + 3.6, hc.y + 4.6], [hc.x - 0.5, hc.y + 4.4]], K); }
    if (has('hood')) {
      cv.poly([[hc.x - 5.2, hc.y + 1], [hc.x - 3.8, hc.y - 4.8], [hc.x + 0.5, hc.y - 6], [hc.x + 4.4, hc.y - 3.8], [hc.x + 4.8, hc.y - 1.6], [hc.x + 1.6, hc.y - 2.6], [hc.x - 0.6, hc.y + 2], [hc.x - 1.8, hc.y + 6], [hc.x - 5, hc.y + 7]], HAT);
      cv.poly([[sB.x - 1.5, shY - 1], [sF.x + 1, shY - 0.4], [sF.x + 0.5, shY + 2.5], [sB.x - 2, shY + 3]], shade(HAT, 0.9));
      cv.set(hc.x + 2, eyeY - 1, shade(EYE, 1.4));   // フードの中で目が光る
    }
    if (has('helmet')) {
      cv.ellipse(hc.x - 0.2, hc.y - 1, headR + 0.7, headR + 0.2, M);
      cv.poly([[hc.x - headR - 0.6, hc.y - 0.5], [hc.x - headR, hc.y + 4], [hc.x - 1, hc.y + 4.4], [hc.x - 1.4, hc.y]], shade(M, 0.8));
      cv.capsule(hc.x + 0.5, eyeY - 0.2, hc.x + 4.4, eyeY - 0.2, 0.6, '#120c18');
      cv.set(hc.x + 2.4, eyeY - 0.2, EYE); cv.set(hc.x + 3.4, eyeY - 0.2, EYE);
      cv.capsule(hc.x - 1, hc.y - 5.6, hc.x - 3.5, hc.y - 8.5, 1.1, C2);       // 飾りの羽根
    }
    if (has('wizardHat')) {
      cv.ellipse(hc.x - 0.2, hc.y - 3, headR + 3.4, 1.4, HAT);
      cv.poly([[hc.x - 3.6, hc.y - 3.4], [hc.x + 3.4, hc.y - 3.4], [hc.x - 2, hc.y - 10], [hc.x - 5.5, hc.y - 12.5]], HAT);
      cv.capsule(hc.x - 3.4, hc.y - 4, hc.x + 3.2, hc.y - 4, 0.7, C2);
      cv.set(hc.x + 0.5, hc.y - 4, GEM);
    }
    if (has('strawHat')) { cv.ellipse(hc.x, hc.y - 3, headR + 4.4, 1.5, '#dcbc64'); cv.ellipse(hc.x - 0.3, hc.y - 4.5, headR - 0.3, 2.3, '#c8a050'); cv.capsule(hc.x - 3.4, hc.y - 3.6, hc.x + 3.4, hc.y - 3.6, 0.5, '#a83a2a'); }
    if (has('halo')) { for (let a = 0; a < 360; a += 20) cv.set(hc.x - 0.5 + Math.cos(rad(a)) * 4.2, hc.y - 7 + Math.sin(rad(a)) * 1.3, GOLD); }
    if (has('crown')) { const Cc = look.crown || GOLD; cv.poly([[hc.x - 3.4, hc.y - 3], [hc.x + 3.6, hc.y - 3], [hc.x + 3.8, hc.y - 6], [hc.x + 2, hc.y - 4.4], [hc.x + 0.2, hc.y - 6.6], [hc.x - 1.6, hc.y - 4.4], [hc.x - 3.6, hc.y - 6]], Cc); cv.set(hc.x + 0.2, hc.y - 4, GEM); }
    if (has('circlet')) { cv.capsule(hc.x - 3.8, hc.y - 2.2, hc.x + 4.2, hc.y - 2.6, 0.5, GOLD); cv.set(hc.x + 2.6, hc.y - 2.6, GEM); }
    if (has('headband')) { cv.capsule(hc.x - 4, hc.y - 2, hc.x + 4.2, hc.y - 2.4, 0.6, C2); cv.capsule(hc.x - 4, hc.y - 2, hc.x - 7, hc.y + 1.5, 0.6, C2); }
    if (has('mouseEars')) { cv.ellipse(hc.x - 3, hc.y - 5.4, 2.2, 2.2, H); cv.ellipse(hc.x + 2.6, hc.y - 5.8, 2.2, 2.2, H); cv.set(hc.x + 2.6, hc.y - 5.8, '#f0a8b0'); cv.set(hc.x - 3, hc.y - 5.4, '#f0a8b0'); }

    // ===== 7. 体の前の飾り =====
    if (has('satchel')) { cv.capsule(sF.x, shY, cx - tw, waistY, 0.5, '#5a3a1e'); cv.poly([[cx - tw - 3, waistY], [cx - tw + 1, waistY], [cx - tw + 1, waistY + 4], [cx - tw - 3, waistY + 4]], '#9a6a3a'); }
    if (has('cape')) { cv.set(sB.x + 1, shY, GOLD); cv.set(sF.x - 1, shY + 0.5, GOLD); }

    // ===== 8. 手前の腕と武器 =====
    const wdir = { x: Math.cos(rad(armF.a2)), y: Math.sin(rad(armF.a2)) };
    const hx = armF.h.x, hy = armF.h.y;
    const weaponBehind = !noW && (look.weapon === 'staff' || look.weapon === 'orb' || look.weapon === 'fork');
    const staffTopY = Math.min(headTop - 3, hy - 22);
    const upS = pose === 'atk1' ? { x: hx + 14, y: hy - 8 } : pose === 'cast' || pose === 'atk0' ? { x: hx + 3, y: hy - 22 } : { x: hx + 1.5, y: staffTopY };
    if (weaponBehind) {
      const grip = { x: hx, y: hy };
      const up = upS;
      const down = { x: grip.x - (up.x - grip.x) * 0.45, y: grip.y + (grip.y - up.y) * 0.45 };
      cv.capsule(down.x, down.y, up.x, up.y, 0.75, WOOD);
      if (look.weapon === 'staff') { cv.ellipse(up.x, up.y - 1.5, 1.6, 1.6, GEM, true); cv.capsule(up.x - 2, up.y, up.x - 1.5, up.y - 3, 0.5, WOOD); cv.capsule(up.x + 2, up.y, up.x + 1.5, up.y - 3, 0.5, WOOD); }
      if (look.weapon === 'orb') cv.ellipse(up.x, up.y - 2, 2.4, 2.4, GEM);
      if (look.weapon === 'fork') { cv.capsule(up.x - 1.6, up.y, up.x + 1.6, up.y, 0.5, METAL); for (const dx of [-1.6, 0, 1.6]) cv.capsule(up.x + dx, up.y, up.x + dx, up.y - 3.5, 0.45, METAL); }
    }
    if (!noW && look.weapon === 'shield') {
      const s0 = { x: armB.h.x + 4, y: armB.h.y - 4 };
      cv.poly([[s0.x - 4, s0.y - 5], [s0.x + 4, s0.y - 5], [s0.x + 4, s0.y + 3], [s0.x, s0.y + 8], [s0.x - 4, s0.y + 3]], M);
      cv.poly([[s0.x - 2.8, s0.y - 3.8], [s0.x + 2.8, s0.y - 3.8], [s0.x + 2.8, s0.y + 2.4], [s0.x, s0.y + 6], [s0.x - 2.8, s0.y + 2.4]], C1);
      cv.capsule(s0.x, s0.y - 3, s0.x, s0.y + 4, 0.5, C2); cv.capsule(s0.x - 2, s0.y - 0.5, s0.x + 2, s0.y - 0.5, 0.5, C2);
    }
    drawArm(armF, false);
    const blade = (len, width, col) => {
      const tip = { x: hx + wdir.x * len, y: hy + wdir.y * len };
      cv.capsule(hx + wdir.x * 1.5, hy + wdir.y * 1.5, tip.x, tip.y, width, col);
      cv.capsule(hx + wdir.x * 2, hy + wdir.y * 2, tip.x - wdir.x * 1.5, tip.y - wdir.y * 1.5, Math.max(0.3, width - 0.8), shade(col, 1.25));
      const px2 = -wdir.y, py2 = wdir.x;
      cv.capsule(hx + px2 * 2.2 + wdir.x, hy + py2 * 2.2 + wdir.y, hx - px2 * 2.2 + wdir.x, hy - py2 * 2.2 + wdir.y, 0.6, GOLD);   // つば
      cv.capsule(hx - wdir.x * 2, hy - wdir.y * 2, hx, hy, 0.6, '#3a2418');
    };
    switch (noW ? '' : look.weapon) {
      case 'sword': blade(14, 1.0, M); break;
      case 'greatsword': blade(20, 1.6, M); break;
      case 'shield': blade(11, 0.9, METAL); break;
      case 'axe': {
        const tip = { x: hx + wdir.x * 13, y: hy + wdir.y * 13 };
        cv.capsule(hx - wdir.x * 3, hy - wdir.y * 3, tip.x, tip.y, 0.7, WOOD);
        const px2 = -wdir.y, py2 = wdir.x;
        cv.poly([[tip.x - wdir.x * 5, tip.y - wdir.y * 5], [tip.x + px2 * 5 - wdir.x * 6, tip.y + py2 * 5 - wdir.y * 6], [tip.x + px2 * 5.5, tip.y + py2 * 5.5], [tip.x, tip.y]], M);
        break;
      }
      case 'daggers': {
        cv.capsule(hx + wdir.x, hy + wdir.y, hx + wdir.x * 6, hy + wdir.y * 6, 0.6, METAL);
        cv.capsule(armB.h.x, armB.h.y, armB.h.x + 1, armB.h.y + 5, 0.6, METAL);
        break;
      }
      case 'wand': { const tip = { x: hx + wdir.x * 6 + 1, y: hy - 5 }; cv.capsule(hx, hy, tip.x, tip.y, 0.5, WOOD); cv.ellipse(tip.x, tip.y - 1, 1.4, 1.4, GEM, true); cv.set(tip.x, tip.y - 3, shade(GEM, 1.3)); break; }
      case 'bow': {
        const bx = hx + 2, by = hy - 1;
        for (let a = -70; a <= 70; a += 7) cv.set(bx + Math.cos(rad(a)) * 3, by + Math.sin(rad(a)) * 10, WOOD);
        for (let a = -70; a <= 70; a += 7) cv.set(bx + Math.cos(rad(a)) * 3 + 0.7, by + Math.sin(rad(a)) * 10, shade(WOOD, 0.7));
        cv.capsule(bx + 1, by - 9.5, bx + (pose === 'atk0' ? -3 : 1), by, 0.3, CLOTH_W);
        cv.capsule(bx + (pose === 'atk0' ? -3 : 1), by, bx + 1, by + 9.5, 0.3, CLOTH_W);
        if (pose === 'atk0') cv.capsule(bx - 3, by, bx + 7, by, 0.4, '#c8a878');
        break;
      }
      default: break;
    }
    const grid = cv.finish(new Set([EYE, GEM, GOLD, shade(EYE, 1.4), '#f4f0f0']));
    // 武器を持たせる位置（手前の手・奥の手・向き。角度は 0 = 右・時計回り）
    grid.grip = { x: hx, y: hy, a: armF.a2, staffA: Math.atan2(upS.y - hy, upS.x - hx) * 180 / Math.PI, bx: armB.h.x, by: armB.h.y, ba: armB.a2 };
    return grid;
  }

  // ---------- Blender で作った武器の絵（js/weapon_art.js）を重ねる ----------
  const ART = root.WEAPON_ART || null;
  const HART = root.HERO_ART || {};          // 第9版: VRoid で作った英雄の絵（js/hero_art.js）
  const EART = root.ENEMY_ART3D || {};       // 第24版: 立体のモデルから書き出した敵の絵（js/enemy_art.js）
  const artImg = {}, bigImg = {}, heroImg = {}, enemyImg3 = {};
  let artReady = false, iconImg = null, weaponSource = null;
  function loadArt(onReady) {
    if (typeof Image === 'undefined') return;
    const jobs = [];
    const img = (src, store, key) => { const im = new Image(); jobs.push(im); im.src = src; if (store) store[key] = im; return im; };
    if (ART) {
      for (const [t, src] of Object.entries(ART.img)) img(src, artImg, t);
      if (ART.big) for (const [t, src] of Object.entries(ART.big.img)) img(src, bigImg, t);
      iconImg = img(ART.icons);
    }
    for (const [id, a] of Object.entries(HART)) {
      heroImg[id] = { id, sheet: img(a.sheet), face: img(a.face), anim: a.anim ? img(a.anim.sheet) : null, hand: a.anim ? img(a.anim.hand) : null, sets: {} };
      if (a.anim) heroImg[id].sets.blade = { sheet: heroImg[id].anim, hand: heroImg[id].hand };
      for (const [k, m] of Object.entries(a.anims || {})) if (!heroImg[id].sets[k]) heroImg[id].sets[k] = { sheet: img(m.sheet), hand: img(m.hand) };   // 第53版: 武器の種類ごとの組
    }
    for (const [id, a] of Object.entries(EART)) enemyImg3[id] = img(a.sheet);
    let n = jobs.length;
    if (!n) return;
    const done = () => { if (--n === 0) { artReady = true; onReady(); } };
    for (const im of jobs) { if (im.complete && im.naturalWidth) done(); else { im.onload = done; im.onerror = done; } }
  }
  // 手作りの英雄: くつろいでいるポーズでは武器を持たない
  const NO_WEAPON_POSES = new Set(['sit', 'eat0', 'eat1', 'sleep', 'wave0', 'wave1', 'cheer', 'talk0', 'talk1', 'fallen']);
  // 第51版: なめらかな動き（待機・歩き・攻撃 8 コマずつ。Blender作業用/06_星喚の塔の英雄/scripts/export_anim.py）。
  //   剣をこぶしで握り、剣の上に手（指）を重ねる。剣は背中のさやに収める（歩くときは剣ごと、構えているときは空のさや）
  const ANIM_POSE = /^(idle|walk|atk|run|rest|stroll|gest|guard|parry|dodge|charge|t[a-z]+)_[0-9]+$/;     // 第102版: t＋技の id = 技ごとの動き（6 コマ）。 第75版: run = 小走り（8 コマ）。第93版: 受けの動きと突撃（4 コマずつ）
  const OLD_POSE = { guard: 'atk_1', parry: 'atk_4', dodge: 'run_2', charge: 'run_' };   // 第93版の絵がないとき
  // 第105版: 待機室のくつろいだ動き（rest = 武器を下ろした待機・stroll = 武器を下げて歩く）。絵がない組（弓・杖）は、もともと下げた形なので、いつもの待機と歩き
  const calmOld = (pose) => pose.replace(/^rest_/, 'idle_').replace(/^stroll_/, 'walk_');
  // 第105版: コマの長さ（秒）。吸いきった所と吐ききった所を長くする。敵は、重いものほどゆっくり（ガーゴイルは羽ばたきなので、打ち下ろしを速く）
  const IDLE_BEAT = [.16, .2, .34, .2, .16, .2, .4, .2];
  // 第106版: 英雄ごとの待機の速さと、しぐさ（gest・10 コマ）の長さ。シエル = 刃を確かめる・アイリス = 騎士の礼・ヴァレン = 火をともす・カリナ = 伸び
  const REST_BEAT = { shiel: IDLE_BEAT.map(v => v * 1.25), valen: IDLE_BEAT.map(v => v * 1.15), karina: [.1, .12, .24, .12, .1, .12, .26, .12] };
  const GEST_BEAT = { shiel: [.1, .1, .35, .15, .5, .5, .07, .28, .15, .15], iris: [.1, .1, .3, .14, .5, .45, .16, .35, .14, .14],
    valen: [.14, .25, .3, .2, .45, .4, .2, .35, .16, .16], karina: [.16, .1, .25, .5, .35, .35, .08, .3, .15, .15] };
  const ENEMY_BEAT = { skeleton: [.36, .14, .34, .2], deathKnight: [.5, .2, .5, .26], golem: [.62, .24, .6, .3], orc: [.46, .2, .46, .24], goblin: [.26, .12, .26, .14], shaman: [.4, .16, .4, .2],
    imp: [.24, .12, .26, .12], ghost: [.34, .26, .42, .26], wolf: [.24, .12, .28, .14], gargoyle: [.2, .1, .14, .2] }, FLAT_BEAT = [.3125, .3125, .3125, .3125];
  const total = (B) => B.reduce((a, b) => a + b, 0);
  function beatAt(B, t) { const s = total(B); t = ((t % s) + s) % s; for (let i = 0; i < B.length; i++) { if (t < B[i]) return i; t -= B[i]; } return B.length - 1; }
  const DIR_POSE = /^(f|b|bd)(idle|walk|run)_[0-9]$/;      // 第53版: 正面・後ろ・斜め後ろの 8 コマ
  // 第53版: 武器の種類 → 動きの組（素手は dual）
  const WEAPON_SET = { sword: 'blade', katana: 'blade', greatsword: 'blade', axe: 'blade', mace: 'blade', shield: 'shield', spear: 'polearm', fork: 'polearm',
    bow: 'bow', crossbow: 'bow', staff: 'magic', wand: 'magic', orb: 'magic', tome: 'magic', daggers: 'dual', knuckle: 'dual' };
  const SHEATHED = { sword: true, katana: true };      // 背中のさやに収める（ほかの重い武器は、歩くときは背負う）
  // 第108版: 縦横 2 倍の細かい絵（js/hd/<英雄>_<組>.js）。使う英雄と武器の分だけ、そのとき読みこむ。届くまでは今までの絵で出す
  //   1 枚の絵に、余白を切ったコマを詰めてある: at[ポーズ] = [x, y, 幅, 高さ, 置く x, 置く y]（192 の目盛り）・hand = 武器の上に重ねる手
  const HD = root.HERO_HD = root.HERO_HD || {}, hdJob = {};
  function hdOf(art, set) {
    const k = art + '_' + set, J = hdJob[k];
    if (J) return J.ok ? J : null;
    if (typeof document === 'undefined' || !(HART[art] && HART[art].hd && HART[art].hd.includes(set))) return null;
    const j = hdJob[k] = { ok: false }, s = document.createElement('script');
    s.src = 'js/hd/' + k + '.js';
    s.onerror = () => { s.remove(); setTimeout(() => { delete hdJob[k]; }, 15000); };       // つながらないときは、少し待ってもう一度
    s.onload = () => {
      const M = HD[k]; if (!M) return s.onerror();
      const im = new Image(); im.onload = () => {
        Object.assign(j, { ok: true, im, at: M.at, hand: M.hand || {}, grips: M.grips }); M.sheet = null; s.remove();
        for (const q of Object.keys(cache)) if (/^hw?:/.test(q)) { const d = D.heroById[q.split(':')[1]]; if (d && d.art === art) delete cache[q]; }
        Sprites.version++;
        document.querySelectorAll('img[data-body]').forEach(e => { const d = D.heroById[e.dataset.body]; if (d && d.art === art) e.src = Sprites.url(Sprites.heroCanvas(e.dataset.body, 'idle0'), 2); });
      };
      im.src = M.sheet;
    };
    document.head.appendChild(s); return null;
  }
  const hdDraw = (ctx, J, b) => { if (b) ctx.drawImage(J.im, b[0], b[1], b[2], b[3], b[4] / 2, b[5] / 2, b[2] / 2, b[3] / 2); };
  const setOf = (w) => (w ? WEAPON_SET[w.type] : 'dual') || null;
  /** その英雄のその組の動き（{ frame, poses, grips }）。なければ null */
  function animData(A, set) { if (!A || !set) return null; const m = set === 'blade' ? A.anim : A.anims && A.anims[set]; return m ? Object.assign({ frame: A.frame }, m) : null; }
  const animSetFor = (def, w) => { const A = def && def.art && HART[def.art], set = setOf(w); return A && animData(A, set) ? set : null; };
  const animOk = (def, w) => !!animSetFor(def, w);
  const dirOk = (def) => !!(def && def.art && HART[def.art] && animData(HART[def.art], 'dir'));
  const SHEATH = { dark: '#1a1226', grip: '#4d3321', gold: '#e0b040', sc: '#5c3829', scHi: '#805438' };
  /** 背中のさや（体の後ろに描く。先に描いてから体を上に重ねる）。mode: sheathed = 剣が入っている / empty = 空 */
  function drawSheath(ctx, g, mode) {
    const a = g.sa * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    const dot = (x, y, col) => { ctx.fillStyle = col; ctx.fillRect(Math.round(x), Math.round(y), 1, 1); };
    const t0 = mode === 'empty' ? 2.5 : -6;          // 空のさやは柄も鍔もない
    for (let pass = 0; pass < 2; pass++) {
      for (let t10 = Math.round(t0 * 10); t10 < 300; t10++) {
        const t = t10 / 10, cx = g.sx + ca * t, cy = g.sy + sa * t, wide = t >= 2.5;
        const ws = pass === 0 ? (wide ? [-2.2, -1.4, -0.7, 0, 0.7, 1.4, 2.2] : [-1.6, -0.8, 0, 0.8, 1.6]) : (wide ? [-1, 0, 1] : [-0.5, 0.5]);
        for (const w of ws) {
          const qx = cx - sa * w, qy = cy + ca * w;
          if (pass === 0) { if (t < 29 || Math.abs(w) < 1) dot(qx, qy, SHEATH.dark); }
          else if (t < 0.5) dot(qx, qy, SHEATH.grip);
          else if (t < 2.5) dot(qx, qy, SHEATH.gold);
          else dot(qx, qy, t < 4 || t > 25.5 ? SHEATH.gold : w > 0 ? SHEATH.scHi : SHEATH.sc);   // 口金と先の金具
        }
      }
      if (pass === 1 && mode !== 'empty') for (const w of [-3, -2, -1, 1, 2, 3]) dot(g.sx + ca * 1.5 - sa * w, g.sy + sa * 1.5 + ca * w, SHEATH.gold);   // 鍔
    }
  }
  /** 第51版〜: なめらかな動きの 1 コマ。体 → 武器 → 手（武器の柄を指で包む）の順に重ねる。第53版: 組ごとに持ち方を変える */
  function animCanvas(A, I, pose, w, set) {
    const M = animData(A, set), J = I && I.sets && I.sets[set];
    const c = document.createElement('canvas');
    c.width = c.height = M ? M.frame : 96;
    // 第104版: 絵の枠の余白（ドット）。武器の先が切れない広さを、武器と動きで決める（調べ方は tests/clip-audit.js）
    const wt = w ? w.type : '', long = wt === 'spear' || wt === 'fork', pad = set === 'dir' ? 0 : /^ttsuranuki_/.test(pose) ? 112 : /^t(tsuranuki|senpu)_/.test(pose) ? 96 : /^(idle|walk|run|rest|stroll)_/.test(pose) ? (long ? 48 : wt === 'staff' ? 8 : 0) : 64, wideReact = pad > 0;
    if (!M || !J || !J.sheet || !artReady) return c;
    { const m = /^(guard|parry|dodge|charge)_([0-9])$/.exec(pose); if (m && M.poses.indexOf(pose) < 0) pose = m[1] === 'charge' ? 'run_' + m[2] * 2 : OLD_POSE[m[1]]; }
    if (/run_/.test(pose) && M.poses.indexOf(pose) < 0) pose = pose.replace('run_', 'walk_');   // 第75版: 小走りの絵がない組は歩きの絵
    const hd = hdOf(I.id, set);
    if (/^tchant_/.test(pose) && !(hd && hd.at[pose])) pose = pose === 'tchant_10' || pose === 'tchant_11' ? 'atk_2' : 'atk_1';      // 詠唱の絵は細かい絵だけにある
    if (M.poses.indexOf(pose) < 0 && !(hd && hd.at[pose])) pose = calmOld(pose);
    const F = M.frame, k = M.poses.indexOf(pose), hq = hd && hd.at[pose], g = (hq && hd.grips && hd.grips[pose]) || M.grips[pose], calm = /^(rest|stroll|gest)_/.test(pose);
    if ((k < 0 && !hq) || !g) return c;
    if (wideReact) { c.width = c.height = F + pad; c.fit = (F + pad) / F; }        // 第93版: 掲げた武器の先が切れないよう、受けの動きは枠を広くする（足もとの位置は同じ。field.js が fit 倍の板に貼る）
    if (hq) { c.width *= 2; c.height *= 2; c.hd = true; }      // 細かい絵: キャンバスも 2 倍。置く場所の計算は 96 の目盛りのまま
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false; if (hq) ctx.scale(2, 2);
    if (wideReact) ctx.translate(pad / 2, pad);
    const big = ART && ART.big, has = w && big;
    const body = () => hq ? hdDraw(ctx, hd, hq) : ctx.drawImage(J.sheet, k * F, 0, F, F, 0, 0, F, F);
    const hand = () => { if (hq) hdDraw(ctx, hd, hd.hand[pose]); else if (J.hand) ctx.drawImage(J.hand, k * F, 0, F, F, 0, 0, F, F); };
    const put = (type, x, y, deg) => putWeapon(ctx, w, type, x, y, deg, big, bigImg), plate = (type, x, y, m, thick) => putPlated(ctx, w, type, x, y, m, thick, big, bigImg);
    if (set === 'dir') {                     // 向きの絵: 武器は下げて持つ（第44版と同じ）
      if (has && w.type === 'shield' && g.away) plate('shieldBody', g.bx, g.by - 1, g.sh, 2);      // 第103版: 裏が見える盾は、腕と体の向こう側
      body();
      if (has) drawWeapon(c, Object.assign({}, g, { a: 86, ba: 94, staffA: -84 }), w, pose, big, bigImg);
      return c;
    }
    if (set === 'blade') {
      const back = has && SHEATHED[w.type] && g.front, sheath = has && SHEATHED[w.type] && !calm;      // 第105版: 待機室では、さやは描かない（正面と後ろの絵にもないので、曲がるときに変わらない）
                         // 第102版: 背中が見えるコマは、さやを体の手前に描く
      if (sheath && !back) drawSheath(ctx, g, g.drawn ? 'empty' : 'sheathed');
      else if (has && !g.drawn) { const r = g.sa * Math.PI / 180; put(w.type, g.sx - Math.cos(r) * 3, g.sy - Math.sin(r) * 3, g.sa); }   // 大剣・斧・鎚矛は背負う
      body(); if (back) drawSheath(ctx, g, 'empty');
      if (has && g.drawn) { put(w.type, g.x, g.y, g.a); hand(); }
      return c;
    }
    if (has && w.type === 'shield' && g.away) plate('shieldBody', g.bx, g.by - 1, g.sh, 2);
    body();
    if (!has) { hand(); return c; }
    switch (w.type) {
      case 'shield': put('sword', g.x, g.y, g.a); hand(); if (!g.away) plate('shieldBody', g.bx, g.by - 1, g.sh, 2); break;      // 盾は左のこぶしが裏の持ち手を握る
      case 'spear': case 'fork': if (calm) { put(w.type, g.x, g.y, g.wa); hand(); break; }      // 第105版: 片手で立てて持つ
        put(w.type, (g.x + g.bx) / 2, (g.y + g.by) / 2, g.wa != null ? g.wa : g.a); hand(); break;              // 両手で柄を持つ
      case 'bow': case 'crossbow': plate(w.type, g.bx, g.by, tiltOf(g.bowa), 0); hand(); break;                             // 左手で持つ（第102版: 空へ向けるときは傾ける）
      case 'staff': case 'wand': {       // 手が高いときは柄の上のほうを握る（杖の先が絵の上で切れないように）
        const wa = g.wa != null ? g.wa : -90, r = wa * Math.PI / 180, lie = /^gest_/.test(pose) ? Math.max(0, Math.min(1, (Math.abs(Math.sin(r)) - 0.4) / 0.5)) : 1,      // しぐさで横に寝かせて持つときは、握る所をずらさない
          k = w.type === 'staff' ? Math.max(0, Math.min(26, 40 - g.y)) * lie : 0;
        put(w.type, g.x - Math.cos(r) * k, g.y - Math.sin(r) * k, wa); hand(); break;
      }
      case 'orb': hand(); put('orb', g.x + 7, g.y + 1, 0); break;
      case 'tome': hand(); plate('tome', g.x + 6, g.y + 1, g.tm, 2); break;
      case 'daggers': put('daggers', g.bx, g.by, g.ba); put('daggers', g.x, g.y, g.a); hand(); break;
      case 'knuckle': hand(); plate('knuckle', g.bx, g.by, g.kl, 0); plate('knuckle', g.x, g.y, g.kr, 0); break;
      default: put(w.type, g.x, g.y, g.a); hand(); break;
    }
    return c;
  }
  // 第109版: 待機室と宿舎のくつろいだ動き。絵は細かい絵の「room」の組だけにある（sit 座る・sitg 座ったしぐさ・meal 食べる・nap 寝る。f = 正面・r = 横向き）
  const ROOM_POSE = /^(sit|sitg|meal)(f|r)_[0-9]+$|^nap_[0-9]$/;
  // 第110版: 鍛冶場の動き（細かい絵の「forge」の組）。hammer 槌を打つ・bellow ふいごを引く・quench 焼き入れ。道具は絵の中に描いてある
  const FORGE_POSE = /^(hammer|bellow|quench)_[0-9]+$/, FORGE_PACE = { shiel: 1.1, iris: 1, valen: 1.16, karina: .86 };
  const FORGE_BEAT = { hammer: [.12, .1, .1, .1, .14, .05, .07, .1, .1, .12, .09, .11], bellow: [.2, .1, .1, .1, .2, .25, .12, .12, .12, .15], quench: [.25, .9, .15, .13, .35, .08, .28, .28, .28, .28, .18, .1, .8, .6, .1, .2] };
  // 第111版: 錬金場（alch）と倉庫（stor）の動き。stir 釜を混ぜる・grind すりつぶす・check びんを見る・lift 持ち上げる・haul 運ぶ・shelf 棚に置く・write 帳面
  const PACK_LEAN = { help_1: 34, help_2: 86, help_3: 86, help_4: 86, help_5: 86, help_6: 60, help_7: 32, help_8: 18, hang_0: 22, hang_9: 22, scale_8: 22, unbar_2: 14, unbar_3: 10, unbar_7: 22, shove_0: 14, shove_1: 14, shove_2: 13, shove_3: 12, shove_4: 15, shove_5: 15, shove_6: 14, shove_7: 13, boost_2: 12, boost_4: 14 };      // 第116版: 体の傾き（背負った武器も傾ける）
  const WORK_POSE = /^(?:(stir|grind|check)|(lift|haul|shelf|write)|(pick|load|push)|(boost|scale|hang|help)|(shove|unbar))_[0-9]+$/, WORK_PACE = { shiel: 1.12, iris: 1, valen: 1.08, karina: .88 };
  const WORK_BEAT = { pick: [.18, .10, .10, .12, .24, .05, .05, .16, .16, .12, .12], load: [.16, .12, .26, .14, .13, .13, .08, .22, .16, .14, .14], stir: Array(12).fill(.14), grind: [.12, .12, .12, .12, .12, .12, .12, .12, .2, .1, .18, .14], check: [.4, .3, .13, .13, .4, .24, .24, .24, .24, 1.1, .7, .15, .3, 1.1], write: [.16, .14, .14, .2, .16, .14, .14, .14, .2, .5, 1.1, .9, .8, .2] };
  const SITG_BEAT = { shiel: [.3, .35, .7, .3, .8, .3, .3, .5, .2, .2], iris: [.12, .12, .3, .5, .12, .25, .3, .3, .2, .2], valen: [.15, .3, .2, .5, .5, .4, .2, .3, .2, .15], karina: [.15, .2, .1, .3, .3, .3, .3, .12, .3, .2] };
  const MEAL_BEAT = [.4, .3, .12, .2, .25, .16, .24, .24, .24, .24, .3, .2], SIT_CYCLE = 15;
  // 手に持つ食べ物（細かい絵の 1 ドットずつ）。シエル = パン（両手）・アイリス = サンドイッチ・ヴァレン = りんご・カリナ = 骨つき肉
  const FOOD_COL = { k: '#2a1712', a: '#8a5226', b: '#c98d4c', c: '#e9bd78', w: '#f4ead2', g: '#6f9a3c', r: '#b8322c', R: '#e2604e', d: '#7a1c20', m: '#8d4424', M: '#b9683a', s: '#5a3a1e' };
  const FOOD = {
    shiel: ['..kkkkkkk..', '.kccbbbbbk.', 'kcwcbcbbcbk', 'kcbbbbbbbak', '.kbaaaaaak.', '..kkkkkkk..'],
    iris: ['.kkkkkkkkk', 'kwwcccccck', 'kbbbbbbbbk', 'kggwggwggk', 'krrRrrRrrk', 'kbbbbbbbak', '.kkkkkkkk.'],
    valen: ['....ks..', '..kkskk.', '.krRrrrk', 'krRRrrrk', 'krRrrrdk', 'krrrrrdk', '.krrrdk.', '..kkkk..'],
    karina: ['.kk.......', 'kwwk......', 'kwwwkkkkk.', '.kkwMMmmmk', '..kMMmmmmk', '..kMmmmmak', '...kmmaak.', '....kkkk..'],
  };
  function roomCanvas(A, I, art, pose, set) {
    const hd = hdOf(art, set || 'room'), at = hd && hd.at[pose]; if (!at || !artReady) return null;
    const c = document.createElement('canvas'), g = hd.grips[pose], ctx = (c.width = c.height = A.frame * 2, c.hd = true, c.getContext('2d'));
    ctx.imageSmoothingEnabled = false;
    const put = (b) => ctx.drawImage(hd.im, b[0], b[1], b[2], b[3], b[4], b[5], b[2], b[3]);
    put(at);
    const F = pose[0] === 'm' && FOOD[art];
    if (F) {
      const both = art === 'shiel', x = Math.round((both ? g.x + g.bx : g.x * 2) - F[0].length / 2), y = Math.round((both ? g.y + g.by : g.y * 2) - F.length / 2 - 2);
      F.forEach((row, j) => [...row].forEach((ch, i) => { if (ch !== '.') { ctx.fillStyle = FOOD_COL[ch]; ctx.fillRect(x + i, y + j, 1, 1); } }));
      if (hd.hand[pose] && !both) { ctx.save(); ctx.beginPath(); ctx.rect(0, y + Math.ceil(F.length * .6), c.width, c.height); ctx.clip(); put(hd.hand[pose]); ctx.restore(); }      // 指は、食べ物の下半分にかける
    }
    return c;
  }
  /** 手作りの英雄の1枚（F×F）。武器は手の位置に大きい武器の絵を重ねる */
  function artCanvas(def, pose, w) {
    const A = HART[def.art], I = heroImg[def.art];
    if (FORGE_POSE.test(pose)) { const c = roomCanvas(A, I, def.art, pose, 'forge'); if (c) return c; pose = 'idle0'; }
    { const m = WORK_POSE.exec(pose); if (m) { const c = roomCanvas(A, I, def.art, pose, m[1] ? 'alch' : m[2] ? 'stor' : m[3] ? 'mine' : m[4] ? 'climb' : 'gate'); if (c) return c; pose = 'idle0'; } }
    if (ROOM_POSE.test(pose)) { const c = roomCanvas(A, I, def.art, pose); if (c) return c; pose = pose[0] === 'n' ? 'sleep' : pose[0] === 'm' ? (/_(3|4)$/.test(pose) ? 'eat1' : 'eat0') : 'sit'; }      // 届くまでは今までの絵
    if (ANIM_POSE.test(pose) && animOk(def, w)) return animCanvas(A, I, pose, w, animSetFor(def, w));
    if (DIR_POSE.test(pose) && dirOk(def)) return animCanvas(A, I, pose, w, 'dir');
    { const m = /^(guard|parry|dodge|charge)_([0-9])$/.exec(pose); if (m) pose = m[1] === 'charge' ? 'run_' + m[2] : OLD_POSE[m[1]]; }
    if (/run_/.test(pose)) pose = pose.replace('run_', 'walk_');
    pose = calmOld(pose);
    if (DIR_POSE.test(pose)) pose = pose.replace(/_([0-9])$/, (m, n) => /walk/.test(pose) ? String(+n % 4) : '');   // 向きの 8 コマがない英雄
    if (ANIM_POSE.test(pose)) pose = pose[0] === 'w' ? 'walk' + (+pose.slice(-1) % 4) : pose[0] === 'a' ? (+pose.slice(-1) >= 4 ? 'atk1' : 'atk0') : 'idle' + (+pose.slice(-1) % 2);   // なめらかな動きがない英雄・武器
    const F = A.frame;
    const c = document.createElement('canvas');
    c.width = c.height = F;
    if (!I || !artReady) return c;
    const i = Math.max(0, A.poses.indexOf(pose) >= 0 ? A.poses.indexOf(pose) : A.poses.indexOf(pose.replace(/\d$/, '0')));
    const name = A.poses[i], pad = !w ? 0 : /^(atk|cast|hurt)/.test(name) ? 64 : /^(spear|fork|staff|greatsword)$/.test(w.type) && !NO_WEAPON_POSES.has(name) ? 24 : 0;       // 第104版: 待機室の訓練なども、武器の先が切れない広さに
    if (pad) { c.width = c.height = F + pad; c.fit = (F + pad) / F; }
    const hd = hdOf(def.art, 'base'), hq = hd && hd.at[name]; if (hq) { c.width *= 2; c.height *= 2; c.hd = true; }
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false; if (hq) g.scale(2, 2); if (pad) g.translate(pad / 2, pad);
    let gp = A.grips[name];
    if (gp && gp.away && w && w.type === 'shield' && ART && ART.big && !NO_WEAPON_POSES.has(name)) putPlated(g, w, 'shieldBody', gp.bx, gp.by - 1, gp.sh, 2, ART.big, bigImg);
    if (hq) hdDraw(g, hd, hq); else g.drawImage(I.sheet, i * F, 0, F, F, 0, 0, F, F);
    // 第44版: 正面・後ろ・斜め後ろの絵では、腕の向きが画面で読みにくいので、武器は下げて持つ形にそろえる
    if (gp && /^(f|b|bd)(walk|idle)/.test(name)) gp = Object.assign({}, gp, { a: 86, ba: 94, staffA: -84 });
    if (w && ART && ART.big && !NO_WEAPON_POSES.has(name)) drawWeapon(c, gp, w, name, ART.big, bigImg);
    return c;
  }
  /** 武器の絵を 1 つ、(x, y) を柄の中心にして deg の向きで描く */
  // 第91版: 魔物の素材で作った装備は、絵の一部を素材の色に染める（刃先・ふちほど濃く、根元と真ん中は元の金属の色のまま）
  const MAT_TINT = { goblinClaw: '#c98a3a', wolfFang: '#d8623a', cursedCharm: '#8a5ac8', oldBone: '#cfc09a', orcHide: '#8a5230', ghostMist: '#a99ae0', snowPelt: '#ffffff', golemCore: '#5f9440', gargoyleWing: '#3f62a4',
    cursedBone: '#b7c44a', impHorn: '#e8552a', lavaCore: '#ff4a1c', seaScale: '#128084', harpyFeather: '#3fa8f2', skyCrystal: '#5a7cff', starSand: '#f0cf5a', ruinShard: '#c22a5a', ruinCrystal: '#7a2ab8',
    kingTusk: '#ff8a2a', dragonBone: '#f4e2a8', witchTear: '#7fe6ff', ogreHide: '#a8281e', shadowGem: '#5a28c8', giantHeart: '#ff5a3c', serpentScale: '#0fb8a0', angelFeather: '#fff3c4', heroBlade: '#ffc93a', eaterEye: '#e03ad0' };
  // 色が消えるところ（刃先 0 〜 柄の端 1 の割合）。剣は素材ごとにつばの位置が違う
  const TINT_END = { sword: [.70, .71, .71, .60, .66, .55, .55], greatsword: .68, katana: .68, daggers: [.6, .6, .6, .52, .55, .5, .5], axe: .5, spear: .42, mace: .48, staff: .46, wand: .48, fork: .4 };
  const smooth = (a, b, x) => { x = Math.max(0, Math.min(1, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  /** c（武器・防具 1 つだけの絵）を素材の色に染める。deg = 刃先の向き・held = 手に持つ絵（塔の光で薄まるので濃くする） */
  function tintGear(c, type, tier, mat, deg, held) {
    const C = [1, 3, 5].map(i => parseInt(MAT_TINT[mat].substr(i, 2), 16)), M = D.MATERIALS[mat], W = c.width, H = c.height;
    const ctx = c.getContext('2d'), d = ctx.getImageData(0, 0, W, H), p = d.data;
    const ex = Math.cos(deg * Math.PI / 180), ey = Math.sin(deg * Math.PI / 180);
    let x0 = W, x1 = 0, y0 = H, y1 = 0, a0 = 1e9, a1 = -1e9;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (p[(y * W + x) * 4 + 3] > 128) { const a = x * ex + y * ey; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (a < a0) a0 = a; if (a > a1) a1 = a; }
    if (x1 < x0) return c;
    let end = TINT_END[type]; if (Array.isArray(end)) end = end[Math.min(end.length - 1, tier)];
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = Math.max(1, (x1 - x0) / 2), ry = Math.max(1, (y1 - y0) / 2), al = Math.max(1, a1 - a0);
    const LC = C[0] * .3 + C[1] * .59 + C[2] * .11, amt = held ? .92 : .62 + M.grade * .06, white = LC > 235;
    const weight = (x, y) => {
      if (end) return 1 - smooth(end * .42, end * .97, (a1 - x * ex - y * ey) / al);
      if (type === 'bow') return smooth(.25, .8, Math.abs(x * ex + y * ey - (a0 + a1) / 2) / al * 2);         // 弓は両はし
      if (type === 'crossbow' || type === 'knuckle') return smooth(.35, .8, (x - x0) / (rx * 2));              // 弩は前・籠手はこぶし
      const u = (x - cx) / rx, v = (y - cy) / ry;
      if (type === 'orb') return 1 - smooth(.55, .95, Math.hypot(u, v));                                         // 宝玉は中の石
      if (type === 'armor_robe') return smooth(.1, .95, v * .5 + .5);                                            // ローブはすそ
      if (type.slice(0, 5) === 'armor') return Math.max(smooth(.3, .85, Math.abs(u)), smooth(.55, 1, Math.abs(v)) * .8);   // 鎧は肩とふち
      return smooth(type === 'tome' ? .62 : .38, type === 'tome' ? .98 : .9, Math.max(Math.abs(u), Math.abs(v)));                                                // 盾・本はふち
    };
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = (y * W + x) * 4; if (!p[i + 3]) continue;
      if (held && p[i] === 23 && p[i + 1] === 20 && p[i + 2] === 31) { if (M.boss) for (let k = 0; k < 3; k++) p[i + k] += (C[k] - p[i + k]) * .9; continue; }   // 手に持つ絵のふち
      const w = weight(x, y) * amt; if (w <= 0) continue;
      const L = p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11, l2 = Math.min(255, white ? L * .8 + 90 : L * .8 + (L > 60 ? 38 : L * .4)), g = l2 / Math.max(60, LC), over = Math.max(0, l2 - LC) / 255, e = .42 + L / 255 * .52;
      for (let k = 0; k < 3; k++) { const v = held ? Math.min(232, C[k] * e) : g <= 1 ? C[k] * g : C[k] + (255 - C[k]) * Math.min(1, over * 1.25); p[i + k] += (v - p[i + k]) * w; }
    }
    if (M.boss && !held) for (const a of [217, 90]) {      // ボスの素材: アイコンのふちを淡く光らせる
      const s = new Uint8ClampedArray(p); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const j = (y * W + x) * 4; if (s[j + 3]) continue; if ((x && s[j - 1]) || (x < W - 1 && s[j + 7]) || (y && s[j - W * 4 + 3]) || (y < H - 1 && s[j + W * 4 + 3])) { p[j] = C[0]; p[j + 1] = C[1]; p[j + 2] = C[2]; p[j + 3] = a; } }
    }
    ctx.putImageData(d, 0, 0); return c;
  }
  const tierRow = (set, tier) => Math.max(0, Math.min((set.meta.tiers || []).length - 1, tier || 0));
  function putWeapon(ctx, w, type, x, y, deg, set, imgs) {
    const T = set.meta.types[type], CELL = set.meta.cell;
    if (!T || !imgs[type]) return;
    const n = T.angles;
    const ai = n > 1 ? Math.round((((deg % 360) + 360) % 360) / (360 / n)) % n : 0;
    const row = tierRow(set, w.tier), X = Math.round(x - CELL / 2), Y = Math.round(y - CELL / 2);
    if (w.mat && MAT_TINT[w.mat]) {
      const k = 'wt:' + type + ':' + row + ':' + w.mat + ':' + ai + ':' + CELL;
      if (!cache[k]) { const c = document.createElement('canvas'); c.width = c.height = CELL; c.getContext('2d').drawImage(imgs[type], ai * CELL, row * CELL, CELL, CELL, 0, 0, CELL, CELL); cache[k] = tintGear(c, type, row, w.mat, n > 1 ? ai * 360 / n : -90, true); }
      ctx.drawImage(cache[k], X, Y); return;
    }
    ctx.drawImage(imgs[type], ai * CELL, row * CELL, CELL, CELL, X, Y, CELL, CELL);
  }
  // 第103版: 盾・聖典・籠手・弓を、腕の向きに合わせて傾ける。m = [右 x, 右 y, 上 x, 上 y, 表の向き x, y, 表が見える度合い]（Blender の scripts/weapon_dirs.py）
  //   thick = 厚み（ドット。0 = 板の横腹を描かない）。裏が見えるときは、暗い裏側と持ち手を描く
  function platedCanvas(w, type, m, thick, set, imgs) {
    const CELL = set.meta.cell, row = tierRow(set, w.tier), k = 'pl:' + type + ':' + row + ':' + (w.mat || '') + ':' + m.join(',') + ':' + CELL;
    if (cache[k]) return cache[k];
    const flat = document.createElement('canvas'); flat.width = flat.height = CELL; putWeapon(flat.getContext('2d'), w, type, CELL / 2, CELL / 2, 0, set, imgs);
    const src = flat.getContext('2d').getImageData(0, 0, CELL, CELL).data, out = document.createElement('canvas'); out.width = out.height = CELL;
    const ctx = out.getContext('2d'), im = ctx.createImageData(CELL, CELL), d = im.data, H = CELL / 2, back = m[6] < 0;
    let [a, b, e, f] = m; { const s = Math.abs(a * f - b * e); if (s < 0.2) { a += m[4] * (0.2 - s); b += m[5] * (0.2 - s); } }      // ほとんど真横のときも、線より少し太く残す
    const det = a * f - b * e || 0.01, edge = thick ? [44, 34, 40] : null;
    const at = (x, y) => { const p = (x * f - y * e) / det, q = (y * a - x * b) / det, X = Math.floor(H + p), Y = Math.floor(H - q); if (X < 0 || Y < 0 || X >= CELL || Y >= CELL) return null; const i = (Y * CELL + X) * 4; return src[i + 3] > 128 ? [src[i], src[i + 1], src[i + 2], p, q] : null; };
    const put = (x, y, c) => { const i = (y * CELL + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255; };
    const lit = thick ? 0.8 + 0.24 * Math.max(0, m[6]) : 1, dir = back ? 1 : -1;
    for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) {
      const X = x + 0.5 - H, Y = y + 0.5 - H; let c = at(X, Y);
      if (c) {
        if (back && thick) { const g = (c[0] + c[1] + c[2]) / 3; c = [g * 0.42 + 26, g * 0.38 + 14, g * 0.36 + 8]; }
        else c = [c[0] * lit, c[1] * lit, c[2] * lit];
        put(x, y, c); continue;
      }
      for (let t = 1; t <= thick; t++) { const r = at(X - dir * m[4] * t, Y - dir * m[5] * t); if (r) { put(x, y, [r[0] * 0.5, r[1] * 0.48, r[2] * 0.5]); break; } }
    }
    if (edge) { const solid = (x, y) => x >= 0 && y >= 0 && x < CELL && y < CELL && d[(y * CELL + x) * 4 + 3] > 0, rim = [];                    // 縮めると切れるふちを、描き直す
      for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) if (solid(x, y) && !(solid(x - 1, y) && solid(x + 1, y) && solid(x, y - 1) && solid(x, y + 1))) rim.push([x, y]);
      for (const [x, y] of rim) put(x, y, edge); }
    ctx.putImageData(im, 0, 0); return (cache[k] = out);
  }
  // 盾は、まん中がふくらんだ厚い板として描く（奥行きを比べて、手前の点だけ残す）。(0, 0) = 裏の持ち手を握るこぶし
  function shieldCanvas(w, m, set, imgs) {
    const CELL = set.meta.cell, row = tierRow(set, w.tier), k = 'sh3:' + row + ':' + (w.mat || '') + ':' + m.join(',') + ':' + CELL;
    if (cache[k]) return cache[k];
    const flat = document.createElement('canvas'); flat.width = flat.height = CELL; putWeapon(flat.getContext('2d'), w, 'shieldBody', CELL / 2, CELL / 2, 0, set, imgs);
    const src = flat.getContext('2d').getImageData(0, 0, CELL, CELL).data, out = document.createElement('canvas'); out.width = out.height = CELL;
    const ctx = out.getContext('2d'), im = ctx.createImageData(CELL, CELL), d = im.data, H = CELL / 2, zb = new Float32Array(CELL * CELL).fill(-1e9);
    const has = (X, Y) => X >= 0 && Y >= 0 && X < CELL && Y < CELL && src[(Y * CELL + X) * 4 + 3] > 128, solid = (X, Y) => has(X, Y) && has(X - 1, Y) && has(X + 1, Y) && has(X, Y - 1) && has(X, Y + 1);      // 絵の輪郭線は外す（最後に描き直す）
    let x0 = CELL, x1 = 0, y0 = CELL, y1 = 0;
    for (let Y = 0; Y < CELL; Y++) for (let X = 0; X < CELL; X++) if (solid(X, Y)) { x0 = Math.min(x0, X); x1 = Math.max(x1, X + 1); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y + 1); }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = Math.max(1, (x1 - x0) / 2);
    const [a, b, e, f, nx, ny, nz] = m, rz = -e * ny + f * nx, uz = -nx * b + ny * a;               // 右と上の向きの奥行き（手前が +）
    const dot = (p, q, h, c) => { const x = Math.floor(H + p * a + q * e + h * nx), y = Math.floor(H + p * b + q * f + h * ny), z = p * rz + q * uz + h * nz;
      if (x < 0 || y < 0 || x >= CELL || y >= CELL || z <= zb[y * CELL + x]) return; const i = y * CELL + x; zb[i] = z; d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255; };
    const lit = 0.8 + 0.24 * Math.max(0, nz);
    for (let Y = y0; Y < y1; Y++) for (let X = x0; X < x1; X++) {
      if (!solid(X, Y)) continue;
      const i = (Y * CELL + X) * 4, c = [src[i] * lit, src[i + 1] * lit, src[i + 2] * lit], rim = !(solid(X - 2, Y) && solid(X + 2, Y) && solid(X, Y - 2) && solid(X, Y + 2)), L = Math.max(96, (c[0] + c[1] + c[2]) / 3), iron = [L * 0.58, L * 0.58, L * 0.64], lip = !(solid(X - 1, Y) && solid(X + 1, Y) && solid(X, Y - 1) && solid(X, Y + 1)), mid = Math.abs(X + 0.5 - cx) < 1, g = lip ? 0.62 : mid ? 1.2 : X + 0.5 < cx ? 1.04 : 0.88, face = c.map((v) => Math.min(255, v * g));
      const wood = rim ? iron : (X - x0) % 5 === 0 ? [74, 50, 34] : [108, 76, 50];
      for (let s = 0; s < 9; s++) {
        const p = X + (s % 3) / 3 + 0.17 - cx, q = cy - (Y + Math.floor(s / 3) / 3 + 0.17), h = 1 + 3.4 * (1 - Math.min(1, p * p / (R * R)));
        dot(p, q, h, wood); dot(p, q, h + 0.7, rim ? iron : wood); dot(p, q, h + 1.4, iron); dot(p, q, h + 2, face);
      }
    }
    for (let q = -5; q <= 5; q += 0.4) for (let p = -1.2; p <= 1.2; p += 0.4) dot(p, q, Math.abs(q) > 4 ? 3 : 0.5, [172, 118, 70]);      // 持ち手の革
    const on = (x, y) => x >= 0 && y >= 0 && x < CELL && y < CELL && zb[y * CELL + x] > -1e8, edge = [];
    for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) if (!on(x, y) && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) edge.push((y * CELL + x) * 4);
    for (const i of edge) { d[i] = 44; d[i + 1] = 34; d[i + 2] = 40; d[i + 3] = 255; }
    ctx.putImageData(im, 0, 0); return (cache[k] = out);
  }
  /** m の向きで、(x, y) を中心に描く。向きがない絵は前のまま */
  function putPlated(ctx, w, type, x, y, m, thick, set, imgs) {
    if (!m || !imgs[type]) return putWeapon(ctx, w, type, x, y, 0, set, imgs);
    if (type === 'shieldBody') { const s = shieldCanvas(w, m, set, imgs); ctx.drawImage(s, Math.round(x - s.width / 2), Math.round(y - s.height / 2)); return; }
    const c = platedCanvas(w, type, m, thick, set, imgs), H = c.width / 2; ctx.drawImage(c, Math.round(x + (thick ? m[4] * 2 : 0) - H), Math.round(y + (thick ? m[5] * 2 : 0) - H));
  }
  // 第106版: しぐさの光（ヴァレンの手の火と、消したあとの煙・シエルの刃先の光）。v = 火のゆらぎ 0〜2。絵の上に描き足す
  const FLAMES = [['...r...', '...ro..', '..roo..', '..oyor.', '.royyo.', '.oywyo.', '..oyo..'], ['....r..', '..r.o..', '..oor..', '.royo..', '.oyyor.', '.oywyo.', '..oyo..'], ['..r....', '..or...', '.roo.r.', '..oyoo.', '.royyo.', '.oywyo.', '..oyo..']];
  const FX_PAL = { r: '#c8321e', o: '#ff8a2a', y: '#ffd34a', w: '#fff6d0', s: '#b9b9c6', W: '#ffffff' };
  const FIRE_FRAME = /^gest_[2-6]$/;
  function gestFx(ctx, art, g, w, n, v) {
    const paint = (x, y, rows) => rows.forEach((r, j) => [...r].forEach((q, i) => { if (FX_PAL[q]) { ctx.fillStyle = FX_PAL[q]; ctx.fillRect(Math.round(x) + i - (r.length >> 1), Math.round(y) + j - rows.length + 1, 1, 1); } }));
    const type = w ? w.type : '', edge = (d) => { const a = Math.round(g.a / 22.5) * 22.5 * Math.PI / 180;      // 武器の絵は 22.5° 刻み
      return [g.x + Math.cos(a) * d, g.y + Math.sin(a) * d]; };
    if (art === 'valen') {
      const right = type === 'bow' || type === 'crossbow', p = type === 'shield' ? edge(26) : right ? [g.x + 1, g.y - 2] : [g.bx + 2, g.by - 2];      // 弓は右手・剣と盾は立てた刃・ほかは左手
      if (n >= 2 && n <= 6) {
        ctx.fillStyle = 'rgba(255,150,50,.18)'; ctx.beginPath(); ctx.arc(p[0], p[1] - 3, n === 2 || n === 6 ? 6 : 9 + v, 0, 7); ctx.fill();
        paint(p[0], p[1], n === 2 || n === 6 ? FLAMES[v].slice(3) : FLAMES[v]);
      } else if (n === 7) paint(p[0], p[1] - 2, ['..s..', '.s.s.', '..s..', '.s...']);
    } else if (art === 'shiel' && n === 5 && /^(sword|katana|greatsword|shield|daggers)$/.test(type)) {
      const p = edge(type === 'daggers' ? 12 : 23); paint(p[0], p[1] + 3, ['...W...', '...W...', '..WWW..', 'WWWWWWW', '..WWW..', '...W...', '...W...']);
    }
  }
  const tiltOf = (deg) => { if (!deg || Math.abs(deg) < 4) return null; const r = deg * Math.PI / 180, c = +Math.cos(r).toFixed(2), s = +Math.sin(r).toFixed(2); return [c, s, s, -c, 0, 0, 1]; };
  /** 武器の絵を、英雄の絵（canvas）の手の位置に重ねる */
  function drawWeapon(c, g, w, pose, set, imgs) {
    set = set || ART; imgs = imgs || artImg;
    const meta = set.meta, CELL = meta.cell;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const put = (type, x, y, deg) => putWeapon(ctx, w, type, x, y, deg, set, imgs), plate = (type, x, y, m, thick) => putPlated(ctx, w, type, x, y, m, thick, set, imgs);
    switch (w.type) {
      case 'sword': case 'greatsword': case 'axe': case 'katana': case 'mace': put(w.type, g.x, g.y, g.a); break;
      case 'spear': put('spear', g.x, g.y, g.staffA); break;                                   // 第52版: 槍は杖と同じ持ち方
      case 'knuckle': plate('knuckle', g.bx, g.by, g.kl, 0); plate('knuckle', g.x, g.y, g.kr, 0); break;         // 籠手は両手
      case 'tome': plate('tome', g.x + 1, g.y - 4, g.tm, 2); break;
      case 'crossbow': plate('crossbow', g.x + 1, g.y - 1, tiltOf(g.bowa), 0); break;
      case 'daggers': put('daggers', g.bx, g.by, g.ba); put('daggers', g.x, g.y, g.a); break;
      case 'shield': if (!g.away) plate('shieldBody', g.bx, g.by - 1, g.sh, 2); put('sword', g.x, g.y, g.a); break;                       // away のときは artCanvas が体より先に描く
      case 'staff': case 'fork': put(w.type, g.x, g.y, g.staffA); break;
      case 'wand': put('wand', g.x, g.y, pose === 'atk1' ? g.a : -60); break;
      case 'orb': put('orb', g.x + 1, g.y - 5, 0); break;
      case 'bow': plate('bow', g.x + 1, g.y - 1, tiltOf(g.bowa), 0); break;
      default: break;
    }
  }

  /** 顔のまわり（20×20）を切り出す */
  function faceGrid(look) {
    const full = heroGrid(look, 'idle0');
    const hgt = 54 - (look.h || 0) * 2.2;
    const top = Math.max(0, Math.round(62 - hgt - 4));
    const out = makeGrid(20, 20);
    for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) { const sy = top + y, sx = 6 + x; if (sy < HH) out[y][x] = full[sy][sx]; }
    return out;
  }

  // ---------- 敵（1体ずつ手で描いた絵） ----------
  const ENEMY_ART = {
    goblin: { pal: { G: '#7ab84a', E: '#ffe040', W: '#f4f0e0', L: '#8a6a3a', A: '#5a3a1a', w: '#7a4a22' }, rows: [
      '................', '................', '................', '......GGGG......', '.....GGGGGG.....',
      'GG..GGGGGGGG..GG', '.GGGGEGGGGEGGGG.', '..GGGEGGGGEGGG..', '....GGGGGGGG..ww', '.....GWGGWG...ww',
      '....LLLLLLLL..w.', '...GLLLLLLLLGw..', '...GLLLLLLLLG...', '....AAAAAAAA....', '....GGG..GGG....', '................'] },
    bat: { pal: { B: '#5a3a7a', E: '#ff4a4a', W: '#f4f0e0' }, rows: [
      '................', '................', '................', '................', '................',
      '.B............B.', 'BBB....BB....BBB', 'BBBB..BBBB..BBBB', 'BBBBBBEBBEBBBBBB', '.BBBBBBBBBBBBBB.',
      '..B.BBBWWBBB.B..', '......BBBB......', '................', '................', '................', '................'] },
    wolf: { pal: { B: '#7a7a8a', b: '#4a4a5a', E: '#ffd040', W: '#f4f0e0' }, rows: [
      '................', '................', '................', '................',
      '...B.........b..', '..BBB.......bb..', '.BBBBB......b...', 'BBEBBBB.....B...', 'WBBBBBBBBBBBB...',
      '..WBBBBBBBBBBB..', '....bBBBBBBBBB..', '....BB.BB..BB.B.', '....BB.B...B..B.', '...bb.bb..bb.bb.', '................', '................'] },
    shaman: { pal: { R: '#6a3a9a', r: '#4a2a6a', G: '#7ab84a', E: '#ffe040', W: '#f4f0e0', w: '#7a4a22' }, rows: [
      '................', '......RRRR......', '.....RRRRRR.....', '....RRRRRRRR..GG', '...RRGGGGGGRR.GG',
      '...RGEGGGGEGR..w', '...RGGGGGGGGR..w', '....RGWGGWGR...w', '...RRRRRRRRRR..w', '..RRRRRRRRRRRRGw',
      '..RRRRRRRRRRRR.w', '..rRRRRRRRRRRr.w', '..rrRRRRRRRRrr.w', '....GG....GG....', '................', '................'] },
    skeleton: { pal: { W: '#e8e2cf', E: '#ff4a4a', M: '#c8d0dc' }, rows: [
      '................', '.....WWWWWW.....', '....WWWWWWWW....', '....WEEWWEEW....', '....WEEWWEEW....',
      '.....WWWWWW.....', '......W.W.W.....', '.......WW......M', '...WWWWWWWWWW.M.', '...W.WWWWWW.WM..',
      '..W..WWWWWW..W..', '.....W.WW.W.....', '......WWWW......', '.....WW..WW.....', '.....W....W.....', '....WW....WW....'] },
    orc: { pal: { O: '#6a9a5a', o: '#4a6a3a', E: '#ff4a4a', W: '#f4f0e0', L: '#7a5a3a', A: '#4a3020' }, rows: [
      '................', '....OOOOOOOO....', '...OOOOOOOOOO...', '..OOOEOOOOEOOO..', '..OOOOOOOOOOOO..',
      '..OOWOOOOOOWOO..', '...OOWOOOOWOO...', '..LLLLLLLLLLLL..', '.OLLLLLLLLLLLLO.', 'OO.LLLLAALLLL.OO',
      'OO.LLLLAALLLL.OO', '...AAAAAAAAAA...', '...OOOO..OOOO...', '...OOOO..OOOO...', '..oooo....oooo..', '................'] },
    ghost: { pal: { W: 'rgba(220,230,255,0.85)', E: '#2a2a5a' }, rows: [
      '................', '................', '......WWWW......', '....WWWWWWWW....', '...WWWWWWWWWW...',
      '...WWEEWWEEWW...', '...WWEEWWEEWW...', '..WWWWWWWWWWWW..', '..WWWWWEEWWWWW..', '..WWWWWWWWWWWW..',
      '.WWWWWWWWWWWWWW.', '.WWWWWWWWWWWWWW.', '.WW.WWW.WWW.WWW.', '.W...W...W...W..', '................', '................'] },
    golem: { pal: { S: '#9a9080', s: '#6a6258', G: '#60e0ff' }, rows: [
      '................', '....SSSSSSSS....', '...SSSSSSSSSS...', '...SSGSSSSGSS...', '...SSSSSSSSSS...',
      '.ssSSSSSSSSSSss.', 'SSSSSSSSSSSSSSSS', 'SSS.SSSGGSSS.SSS', 'SSS.SSSGGSSS.SSS', 'SS..SSSSSSSS..SS',
      'SS..sSSSSSSs..SS', '....SSSS.SSSS...', '....SSSS.SSSS...', '...sssss.sssss..', '................', '................'] },
    dragon: { pal: { B: '#e8e2cf', b: '#a89e88', W: '#7a5a9a', E: '#ff3a3a', T: '#ffffff' }, rows: [
      '........b.....b.', '.......bb....bb.', '......bWb...bWb.', '.BBB..bWWb.bWWb.', 'BBEBB.bWWWbWWWb.',
      'TBBBBB.bWWWWWb..', '.T.BBBBBBWWWb...', 'T.T.BBBBBBBBB...', '.....BBBBBBBBB..', '.....B.BBBBBBBB.',
      '.....B.B..BBBBBB', '....bb.bb..b.BBB', '..............BB', '................', '................', '................'] },
    eye: { pal: { P: '#5a2a8a', W: '#f4f0f8', E: '#d03a6a', Y: '#ffe040', T: '#ffffff' }, rows: [
      '................', '....P......P....', '.P..PP....PP..P.', '..PPPPPPPPPPPP..', '.PPPPPPPPPPPPPP.',
      'PPPPWWWWWWWWPPPP', 'PPPWWWWWWWWWWPPP', 'PPPWWWEEEEWWWPPP', 'PPPWWWEYYEWWWPPP', 'PPPWWWEEEEWWWPPP',
      'PPPPWWWWWWWWPPPP', '.PPPPPPPPPPPPPP.', '..PPPTTTTTTPPP..', '.P..PPPPPPPP..P.', 'P....P.PP.P....P', '................'] },
  };

  // 第16版: 滅びの生命体（欠片・結晶）。色は TINTS の chaos / despair / grudge
  ENEMY_ART.shard = { pal: { H: '#f0d8ff', C: '#8a3ad0', c: '#3a1060', E: '#ff4af0', Y: '#ffffff', k: '#c070ff' }, rows: ["................",".......H........","......HC....k...",".....HHCc.......","..k..HCCCc......","....HHCCCc......","....HCCCCCc.....","...HCCEECCc.....","...HCCEYCCcc....","....CCEECcc.....",".....CCCcc...k..","......Ccc.......","..k....c........","................",".....k.....k....","................"] };
  ENEMY_ART.crystal = { pal: { H: '#f0d8ff', C: '#8a3ad0', c: '#3a1060', E: '#ff4af0', Y: '#ffffff', k: '#c070ff' }, rows: [".......H........","......HCc.......","..H...HCc...H...",".HCc..HCc..HCc..",".HCc.HCCCc.HCc..",".HCcHCCCCCcHCc..","..HCHCEEECcCc...","..HCCCEYECCCc...","...CCCEEECCc....","..cCCCCCCCCCc...",".ccCCCCCCCCCcc..","..cccCCCCCccc...","....k.cccc.k....","..k..........k..","................","................"] };

  // 色違い
  const TINTS = {
    chaos:   { H: '#f4d4ff', C: '#9a3ae0', c: '#3a0c62', E: '#3affe0', Y: '#ffffff', k: '#d07aff' },
    despair: { H: '#b8d0ff', C: '#2c3e78', c: '#0c1024', E: '#cfe8ff', Y: '#ffffff', k: '#5a80e0' },
    grudge:  { H: '#ffb0a8', C: '#9a1428', c: '#30060c', E: '#ffd040', Y: '#fff4d0', k: '#ff3a3a' },
    ice:   { B: '#a8e0ff', b: '#6aaad8', W: '#f0faff', G: '#a8e0ff' },
    stone: { B: '#8a8a92', E: '#ffb040' },
    dark:  { W: '#8a7aa8', E: '#ff4a8a', M: '#6a5a8a' },
    fire:  { R: '#c83a2a', r: '#8a2a1a', G: '#e08a3a' },
    king:  { G: '#5a9a3a', L: '#a02a2a', A: '#e0b040' },
    ogre:  { O: '#b05a3a', o: '#7a3a22', L: '#4a3a5a', A: '#2a2030' },
    lava:  { B: '#e8642a', b: '#a8381a', W: '#ffd27a', S: '#8a4a34', s: '#5a2a1e', G: '#ffb030', E: '#ffe040' },
    lavaBoss: { S: '#6a2a1e', s: '#3a140e', G: '#ff6a1a' },
    sea:   { B: '#3a8ab8', b: '#1e5a7a', W: '#a8e8ff', E: '#ffe060', M: '#6a9a9a' },
    sky:   { B: '#e0e4f0', E: '#3a6ad8', W: '#ffffff', S: '#d8dce8', s: '#9aa2b8', G: '#ffe060' },
    small: { P: '#2a3a8a', E: '#5ad0ff', Y: '#ffffff' },
  };

  function enemyGrid(key) {
    const tpl = D.ENEMIES[key];
    if (tpl.sprite === 'human') return heroGrid(tpl.look, 'idle0');
    const art = ENEMY_ART[tpl.sprite];
    const pal = Object.assign({}, art.pal, tpl.tint ? TINTS[tpl.tint] : {});
    const g = makeGrid(16, 16);
    paint(g, art.rows, 0, pal);
    if (tpl.tint === 'king') paint(g, ['.....Y.YY.Y.....', '.....YYYYYY.....'], 1, { Y: '#ffd040' });
    return outline(g);
  }

  // ---------- 第24版: 立体のモデルから書き出した敵の絵 ----------
  // 色違い: 明るさに合わせて、暗い色〜明るい色の間の色に塗りかえる（k は塗りかえの強さ）
  const TINT3 = {
    dark: { lo: '#140c22', hi: '#c0b0ec', k: 0.85 },     // 死霊騎士
    sea: { lo: '#06222a', hi: '#9ae4d4', k: 0.8 },       // 溺れた兵士
    king: { lo: '#4a2c0c', hi: '#ffd878', k: 0.35 },     // ゴブリンキング
    // 第69版: 色違いの魔物の元の絵が Gemini の絵になったもの（今まではこの色がなく、元の絵の色のままだった）
    ice: { lo: '#0c2a44', hi: '#e0f6ff', k: 0.7 },       // 雪狼（オオカミ）
    fire: { lo: '#3a0606', hi: '#ff6a48', k: 0.65 },      // インプ（呪術師）
    lava: { lo: '#260604', hi: '#ff7426', k: 0.75 },      // 溶岩ゴーレム
    lavaBoss: { lo: '#2e0402', hi: '#ff5a1e', k: 0.8 }, // 炎の巨人（ゴーレム）
    sky: { lo: '#10264a', hi: '#d8ecff', k: 0.6 },       // 天空の番兵（ゴーレム）
    ogre: { lo: '#1c0a10', hi: '#e09a70', k: 0.7 },       // 第98版: 双頭のオーガ（オークの絵から。赤茶の体）
  };
  function tint3(c, t) {
    const T = TINT3[t];
    if (!T) return c;
    const g = c.getContext('2d'), im = g.getImageData(0, 0, c.width, c.height), d = im.data;
    const lo = hex(T.lo), hi = hex(T.hi);
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      const L = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255;
      if (L < 0.12) continue;                                  // 縁取りはそのまま
      const u = Math.min(1, L * 1.25);
      for (let j = 0; j < 3; j++) d[i + j] = Math.round(d[i + j] * (1 - T.k) + (lo[j] + (hi[j] - lo[j]) * u) * T.k);
    }
    g.putImageData(im, 0, 0);
    return c;
  }
  // 第48版: 自分の絵（tpl.art）があればそれを使い、色は変えない。なければ元の絵（tpl.sprite）を色違い（tpl.tint）で使う
  function artKeyOf(tpl) { return tpl.art && EART[tpl.art] ? tpl.art : tpl.sprite; }
  function art3(key) { const tpl = D.ENEMIES[key]; return tpl && EART[artKeyOf(tpl)] ? EART[artKeyOf(tpl)] : null; }
  // 第57版: 動きが 4 コマずつの魔物（idle_0〜3 など）は、前のポーズ名を 4 コマの代表のコマで引く
  const NEWOF = { idle0: 'idle_0', idle1: 'idle_2', walk0: 'walk_0', walk1: 'walk_1', walk2: 'walk_2', walk3: 'walk_3', atk0: 'atk_1', atk1: 'atk_2',
    cast: 'cast_1', taunt: 'taunt_1', flee: 'flee_0', leap: 'leap_1', rush: 'rush_0', howl: 'howl_1' };
  for (const d of ['f', 'b', 'bd']) { NEWOF[d + 'idle'] = d + 'walk_0'; for (let i = 0; i < 4; i++) NEWOF[d + 'walk' + i] = d + 'walk_' + i; }
  function poseIndex(A, pose) { let i = A.poses.indexOf(pose); if (i < 0 && NEWOF[pose]) i = A.poses.indexOf(NEWOF[pose]); return i; }
  /** 1 枚（frame×frame）。絵がまだ読めていなければ null */
  function enemyArtCanvas(key, pose) {
    const A = art3(key), tpl = D.ENEMIES[key];
    const ak = A && artKeyOf(tpl);
    if (!A || !artReady || !enemyImg3[ak]) return null;
    const ck = 'e3:' + key + ':' + pose;
    if (cache[ck]) return cache[ck];
    let i = poseIndex(A, pose);
    if (i < 0) i = poseIndex(A, String(pose).replace(/\d$/, '0'));
    if (i < 0) i = 0;
    const F = A.frame, c = document.createElement('canvas');
    c.width = c.height = F;
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(enemyImg3[ak], i * F, 0, F, F, 0, 0, F, F);
    cache[ck] = ak === tpl.sprite ? tint3(c, tpl.tint) : c;
    return cache[ck];
  }
  /** 一覧のアイコン用: 待機の姿を、絵のある範囲だけに切り抜いたもの */
  function enemyArtIcon(key) {
    const ck = 'e3i:' + key;
    if (cache[ck]) return cache[ck];
    const c = enemyArtCanvas(key, 'idle0');
    if (!c) return null;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const o = document.createElement('canvas');
    o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
    o.getContext('2d').drawImage(c, -x0, -y0);
    cache[ck] = o;
    return o;
  }

  // ---------- 外に見せる道具 ----------
  const cache = {};
  const Sprites = {
    /** 英雄の全身（32×64）。pose: idle0 idle1 walk0〜3 atk0 atk1 cast hurt */
    heroCanvas(id, pose) {
      pose = pose || 'idle0';
      if (typeof pose === 'number') pose = pose ? 'walk0' : 'idle0';
      if (D.heroById[id] && D.heroById[id].art && HART[D.heroById[id].art]) {
        const c = this.heroCanvasWide(id, pose); if (!c.fit) return c;
        if (!c.small) { const n = Math.round(c.width / c.fit), o = c.small = document.createElement('canvas'); o.width = o.height = n; o.getContext('2d').drawImage(c, (n - c.width) / 2, n - c.height); }      // 第104版: 一覧などの絵は、元の枠の大きさで出す
        return c.small;
      }
      if (!weaponSource) {                         // 武器の持ち主がわからないときは、見た目の武器をコードで描く
        const k0 = 'h:' + id + ':' + pose;
        if (!cache[k0]) cache[k0] = toCanvas(heroGrid(D.heroById[id].look, pose));
        return cache[k0];
      }
      const w = weaponSource(id);
      const k = 'h:' + id + ':' + pose + ':' + (w ? w.type + w.tier + (w.mat || '') : '-') + (artReady ? '' : '?');
      if (!cache[k]) {
        const grid = heroGrid(D.heroById[id].look, pose, { noWeapon: true });
        const c = toCanvas(grid);
        if (w && artReady) drawWeapon(c, grid.grip, w, pose);
        cache[k] = c;
      }
      return cache[k];
    },
    /** 立体の画面用: 横 64 ドット（真ん中に英雄・武器が枠からはみ出さない） */
    heroCanvasWide(id, pose) {
      pose = pose || 'idle0';
      const w = weaponSource ? weaponSource(id) : null;
      const k = 'hw:' + id + ':' + pose + ':' + (w ? w.type + w.tier + (w.mat || '') : '-') + (artReady ? '' : '?');
      const def = D.heroById[id];
      const fx = /^(gest_([0-9]))\.([0-2])$/.exec(pose);      // 第106版: 'gest_3.1' = しぐさの 3 コマめ・火のゆらぎ 1
      if (fx) {
        const b = this.heroCanvasWide(id, fx[1]), M = def && animData(HART[def.art], animSetFor(def, w)), g = M && (this.gripOf(id, fx[1]) || M.grips[fx[1]]);
        if (!g || !artReady) return b;
        if (!cache[k]) {
          const o = cache[k] = document.createElement('canvas'), n = b.hd ? 2 : 1, pad = b.width / n - M.frame, x = (o.width = o.height = b.width, o.getContext('2d'));
          if (b.fit) o.fit = b.fit;
          x.drawImage(b, 0, 0); o.hd = b.hd; x.scale(n, n); x.translate(pad / 2, pad); gestFx(x, def.art, g, w, +fx[2], +fx[3]);
        }
        return cache[k];
      }
      if (def && def.art && HART[def.art]) { if (!cache[k]) cache[k] = artCanvas(def, pose, w); return cache[k]; }
      if (!cache[k]) {
        const grid = heroGrid(D.heroById[id].look, pose, { noWeapon: !!weaponSource });
        const c = document.createElement('canvas');
        c.width = HW * 2; c.height = HH;
        const g = c.getContext('2d');
        g.drawImage(toCanvas(grid), HW / 2, 0);
        if (w && artReady) { const gp = Object.assign({}, grid.grip); gp.x += HW / 2; gp.bx += HW / 2; drawWeapon(c, gp, w, pose); }
        cache[k] = c;
      }
      return cache[k];
    },
    /** 第109版: 宿舎の中の絵（武器を持たない） */
    heroCanvasBare(id, pose) {
      const def = D.heroById[id]; if (!(def && def.art && HART[def.art])) return this.heroCanvasWide(id, pose);
      const k = 'hw:' + id + ':' + pose + ':bare' + (artReady ? '' : '?'); if (!cache[k]) cache[k] = artCanvas(def, pose, null); return cache[k];
    },
    /** 第116版: 武器を背負った絵（崖を登るとき）。小さい武器（短い杖・宝珠・聖典・短剣・籠手）はしまう */
    heroCanvasPack(id, pose) {
      const def = D.heroById[id], w = weaponSource ? weaponSource(id) : null, b = this.heroCanvasBare(id, pose);
      if (!w || !artReady || !ART || !ART.big || !(def && def.art && HART[def.art]) || !b.width) return b;
      const k = 'hp:' + id + ':' + pose + ':' + w.type + w.tier + (w.mat || '') + ':' + (b.hd ? 1 : 0); if (cache[k]) return cache[k];
      const n = b.hd ? 2 : 1, F = b.width / n, pad = 48, c = document.createElement('canvas'), x = (c.width = c.height = (F + pad) * n, c.getContext('2d')); c.hd = b.hd; c.fit = (F + pad) / F; x.imageSmoothingEnabled = false; x.scale(n, n); x.translate(pad / 2, pad);
      const g = this.workGrip(id, /^(shove|unbar)/.test(pose) ? 'gate' : 'climb', pose), h = (g && g.hip) || [48, 47], a = PACK_LEAN[pose] || 0, r = a * Math.PI / 180, at = (dx, dy) => [h[0] + dx * Math.cos(r) - dy * Math.sin(r), h[1] + dx * Math.sin(r) + dy * Math.cos(r)], put = (type, p, deg) => putWeapon(x, w, type, p[0], p[1], deg + a, ART.big, bigImg);
      switch (w.type) {
        case 'sword': case 'katana': { const p = at(-8, -25); drawSheath(x, { sx: p[0], sy: p[1], sa: 98 + a }, 'sheathed'); break; }
        case 'shield': { const p = at(-7, -26), q = at(-8, -11), s = Math.sin(r), m = Math.cos(r); drawSheath(x, { sx: p[0], sy: p[1], sa: 98 + a }, 'sheathed'); putPlated(x, w, 'shieldBody', q[0], q[1], [.42 * m, .42 * s, s, -m, -.9 * m, -.9 * s, .43], 2, ART.big, bigImg); break; }
        case 'greatsword': case 'axe': case 'mace': put(w.type, at(-7, -26), 104); break;
        case 'spear': case 'fork': case 'staff': put(w.type, at(-8, -12), -98); break;
        case 'bow': case 'crossbow': { const p = at(-7, -12); putPlated(x, w, w.type, p[0], p[1], tiltOf(170 + a), 0, ART.big, bigImg); break; }
        default: break;
      }
      x.drawImage(b, 0, 0, F, F); return (cache[k] = c);
    },
    /** くつろぎの絵がある英雄か・もう届いているか */
    hasRoomAnim(id) { const def = D.heroById[id], A = def && HART[def.art]; return !!(A && A.hd && A.hd.includes('room')); },
    roomReady(id) { return this.hasRoomAnim(id) && !!hdOf(D.heroById[id].art, 'room'); },
    /** くつろぎのポーズ名。kind = sit / meal / nap、dir = f / r、t = 秒。座っているときは、ときどきしぐさをする */
    roomPose(id, kind, dir, t) {
      const art = D.heroById[id].art; t = Math.max(0, t);
      if (kind === 'nap') return 'nap_' + Math.floor(t / .55) % 8;
      if (kind === 'meal') return 'meal' + dir + '_' + beatAt(MEAL_BEAT, t);
      const G = SITG_BEAT[art] || SITG_BEAT.shiel, u = t % SIT_CYCLE - (SIT_CYCLE - total(G));
      return u >= 0 ? 'sitg' + dir + '_' + beatAt(G, Math.min(u, total(G) - .001)) : 'sit' + dir + '_' + this.restFrame(id, t);
    },
    /** 第110版: 鍛冶場の動き。kind = hammer / bellow / quench、t = 秒 */
    hasForgeAnim(id) { const def = D.heroById[id], A = def && HART[def.art]; return !!(A && A.hd && A.hd.includes('forge')); },
    forgeReady(id) { return this.hasForgeAnim(id) && !!hdOf(D.heroById[id].art, 'forge'); },
    forgePose(id, kind, t) { return kind + '_' + beatAt(FORGE_BEAT[kind], Math.max(0, t) / (FORGE_PACE[D.heroById[id].art] || 1)); },
    /** 鍛冶場の絵の、道具の先（tip）と足もと（floor）の位置（96 の目盛り）。まだ届いていなければ null */
    forgeGrip(id, pose) { const J = this.hasForgeAnim(id) && hdOf(D.heroById[id].art, 'forge'); return (J && J.grips && J.grips[pose]) || null; },
    /** 第111版: 錬金場・倉庫の動き。set = alch / stor */
    hasWork(id, set) { const def = D.heroById[id], A = def && HART[def.art]; return !!(A && A.hd && A.hd.includes(set)); },
    workReady(id, set) { return this.hasWork(id, set) && !!hdOf(D.heroById[id].art, set); },
    workPose(id, kind, t) { return kind + '_' + beatAt(WORK_BEAT[kind], Math.max(0, t) / (WORK_PACE[D.heroById[id].art] || 1)); },
    workGrip(id, set, pose) { const J = this.hasWork(id, set) && hdOf(D.heroById[id].art, set); return (J && J.grips && J.grips[pose]) || null; },
    /** くつろぎの絵の、手と腰の位置（96 の目盛り） */
    roomGrip(id, pose) { const J = hdJob[D.heroById[id].art + '_room']; return (J && J.ok && J.grips && J.grips[pose]) || null; },
    /** 英雄が持っている武器を返す関数（id → { type, tier } か null）を決める */
    setWeaponSource(fn) { weaponSource = fn; },
    /** 第51版: なめらかな動き（待機・歩き・攻撃 8 コマ）を使えるか（その英雄の絵があり、剣を持っているとき） */
    hasAnim(id) { const def = D.heroById[id]; return animOk(def, weaponSource ? weaponSource(id) : null); },
    /** 第53版: 今の武器での動きの組（blade / shield / polearm / bow / magic / dual）。なければ null */
    /** 第102版: いまの武器の組に、この技の動きがあるか */
    hasMove(id, tech) { const def = D.heroById[id], w = weaponSource ? weaponSource(id) : null, set = def && animSetFor(def, w), M = set && animData(HART[def.art], set); return !!M && M.poses.indexOf('t' + tech + '_5') >= 0; },
    /** いま出している絵の、手の位置（96 の目盛り） */
    gripOf(id, pose) { const def = D.heroById[id], set = def && this.animSet(id); if (!set) return null; const J = hdJob[def.art + '_' + set], M = animData(HART[def.art], set); return (J && J.ok && J.grips && J.grips[pose]) || (M && M.grips[pose]) || null; },
    animSet(id) { const def = D.heroById[id]; return animSetFor(def, weaponSource ? weaponSource(id) : null); },
    /** 第105版: 待機の呼吸の、時刻 t（秒）のコマ（0〜7）。敵は種類ごとの長さ（ph = 1 周のうちのずれ 0〜1） */
    idleFrame(t) { return beatAt(IDLE_BEAT, t); },
    /** 第106版: 待機室の待機のコマ（英雄ごとの速さ） */
    restFrame(id, t) { const def = D.heroById[id]; return beatAt((def && REST_BEAT[def.art]) || IDLE_BEAT, t); },
    /** 第106版: しぐさの長さ（秒）。いまの武器の組にしぐさの絵がなければ 0 */
    gestTime(id) { const def = D.heroById[id], M = def && GEST_BEAT[def.art] && animData(HART[def.art], animSetFor(def, weaponSource ? weaponSource(id) : null)); return M && M.poses.indexOf('gest_9') >= 0 ? total(GEST_BEAT[def.art]) : 0; },
    /** 第106版: しぐさの、始めから e 秒のポーズ名 */
    gestPose(id, e) { const art = D.heroById[id].art, p = 'gest_' + beatAt(GEST_BEAT[art], Math.min(e, total(GEST_BEAT[art]) - 0.001)); return p + (art === 'valen' && FIRE_FRAME.test(p) ? '.' + Math.floor(e * 9) % 3 : '.0'); },
    enemyIdleFrame(key, t, ph) { const tpl = D.ENEMIES[key], B = (tpl && ENEMY_BEAT[artKeyOf(tpl)]) || FLAT_BEAT; return beatAt(B, t + (ph || 0) * total(B)); },
    /** 第53版: 正面・後ろ・斜め後ろの 8 コマがあるか */
    hasDirAnim(id) { return dirOk(D.heroById[id]); },
    get weaponArtReady() { return artReady; },
    /** 武器・防具のアイコン（96×96 の data URL）。mat = 魔物の素材（色が変わる）。絵がまだなら null */
    weaponIconUrl(type, tier, mat) {
      if (!artReady || !iconImg) return null;
      const T = ART.meta.types[type === 'shield' ? 'shieldBody' : type];
      if (!T) return null;
      const row = tierRow(ART, tier), k = 'wi:' + type + ':' + row + ':' + (mat || '');
      if (!cache[k]) {
        const I = ART.meta.icon;
        const c = document.createElement('canvas');
        c.width = c.height = I;
        c.getContext('2d').drawImage(iconImg, row * I, T.row * I, I, I, 0, 0, I, I);
        if (mat && MAT_TINT[mat]) tintGear(c, type === 'shield' ? 'shieldBody' : type, row, mat, type === 'bow' ? -50 : -45, false);
        cache[k] = c.toDataURL();
      }
      return cache[k];
    },
    /** 第52版: 防具のアイコン（Blender で作った胴の絵。素材で色が変わる）。絵がまだなら絵文字 */
    armorImg(type, tier, cls, mat) {
      const u = this.weaponIconUrl('armor_' + (type || 'mail'), Math.max(1, tier || 1), mat);
      return u ? `<img class="wicon aimg ${cls || ''}" src="${u}" alt="" width="32" height="32">` : `<span class="wicon" aria-hidden="true">${(D.ARMORS[type] || D.ARMORS.mail).icon}</span>`;
    },
    weaponImg(w, cls) {
      if (!w) return '<span class="wicon none" aria-hidden="true"></span>';
      const u = this.weaponIconUrl(w.type, w.tier, w.mat);
      return u ? `<img class="wicon ${cls || ''}" src="${u}" alt="" width="32" height="32">` : '<span class="wicon" aria-hidden="true"></span>';
    },
    /** look から直接（人型の敵など） */
    lookCanvas(key, look, pose) {
      const k = 'l:' + key + ':' + (pose || 'idle0');
      if (!cache[k]) cache[k] = toCanvas(heroGrid(look, pose || 'idle0'));
      return cache[k];
    },
    faceCanvas(id) {
      const k = 'f:' + id;
      const def = D.heroById[id];
      if (def && def.art && HART[def.art]) {
        const kk = k + (artReady ? '' : '?');
        if (!cache[kk]) {
          const A = HART[def.art];
          const c = document.createElement('canvas');
          c.width = c.height = A.faceSize || 40;
          if (artReady && heroImg[def.art]) { const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(heroImg[def.art].face, 0, 0); }
          cache[kk] = c;
        }
        return cache[kk];
      }
      if (!cache[k]) cache[k] = toCanvas(faceGrid(D.heroById[id].look));
      return cache[k];
    },
    enemyCanvas(key) {
      const k = 'e:' + key;
      if (!cache[k]) cache[k] = toCanvas(enemyGrid(key));
      return cache[k];
    },
    /** 拡大した画像の URL（<img> に使う） */
    url(canvas, scale) {
      const k = 'u:' + scale + ':' + (canvas.__id || (canvas.__id = Math.random().toString(36).slice(2)));
      if (cache[k]) return cache[k];
      const c = document.createElement('canvas');
      c.width = canvas.width * scale;
      c.height = canvas.height * scale;
      const ctx = c.getContext('2d');
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(canvas, 0, 0, c.width, c.height);
      cache[k] = c.toDataURL('image/png');
      return cache[k];
    },
    heroUrl(id, scale) { return this.url(this.heroCanvas(id), scale || 3); },
    faceUrl(id, scale) { return this.url(this.faceCanvas(id), scale || 3); },
    enemyUrl(key, scale) { return this.url(this.enemyCanvas(key), scale || 4); },
    /** 全身の <img>。alt は空（名前は別に書くため） */
    heroImg(id, cls) {
      const def = D.heroById[id];
      if (def && def.art && HART[def.art]) return `<img class="px body art ${cls || ''}" src="${this.url(this.heroCanvas(id, 'idle0'), 2)}" data-body="${id}" alt="" width="${HH * 2}" height="${HH * 2}">`;
      return `<img class="px body ${cls || ''}" src="${this.heroUrl(id)}" alt="" width="${HW * 2}" height="${HH * 2}">`;
    },
    /** 手に入れたときのカードのイラスト（data URL）。なければ null */
    cardUrl(id) { const def = D.heroById[id], a = def && def.art && HART[def.art]; return a ? (a.illust || a.card || null) : null; },
    /** 第15版: カードの絵が背景つきの一枚絵か */
    isIllust(id) { const def = D.heroById[id], a = def && def.art && HART[def.art]; return !!(a && a.illust); },
    /** 勝ったときの絵（data URL）。なければ null */
    victoryUrl(id) { const def = D.heroById[id]; return def && def.art && HART[def.art] && HART[def.art].victory ? HART[def.art].victory : null; },
    /** 手作りの英雄（VRoid の絵）か */
    isArt(id) { const def = D.heroById[id]; return !!(def && def.art && HART[def.art]); },
    artPoses(id) { const def = D.heroById[id]; return def && HART[def.art] ? HART[def.art].poses : []; },
    faceImg(id, cls) { return `<img class="px facei ${cls || ''}" src="${this.faceUrl(id)}" data-face="${id}" alt="" width="40" height="40">`; },
    /** 第24版: 立体のモデルから書き出した絵がある敵か（ゴブリン・骸骨の姿） */
    hasEnemyArt(key) { return !!art3(key); },
    /** 第44版: 敵の絵にそのポーズがあるか（向きの歩きの絵がある敵だけ向きを変える） */
    enemyHasPose(key, pose) { const A = art3(key); return !!(A && poseIndex(A, pose) >= 0); },
    /** その敵の pose の絵（絵がまだなら null）。絵の大きさ（塔の中の単位）は enemyArtWorld */
    enemyArtCanvas,
    enemyArtWorld(key) { const A = art3(key); return A ? A.world : 0; },
    enemyImg(key, cls) {
      const ic = art3(key) && enemyArtIcon(key);
      if (ic) { const k = 40 / Math.max(ic.width, ic.height); return `<img class="px mon mon3 ${cls || ''}" src="${this.url(ic, 2)}" alt="" width="${Math.round(ic.width * k)}" height="${Math.round(ic.height * k)}">`; }
      const human = D.ENEMIES[key].sprite === 'human';
      return `<img class="px ${human ? 'body' : 'mon'} ${cls || ''}" src="${this.enemyUrl(key)}" alt="" width="${(human ? HW : 16) * 2}" height="${(human ? HH : 16) * 2}">`;
    },
    version: 0,
    POSES: Object.keys(POSES),
    HW, HH,
  };

  root.Sprites = Sprites;
  // 武器の絵を読み込んだら、英雄の絵を描き直す（待機室と塔の中は毎回 heroCanvas を呼ぶので、すぐ反映される）
  loadArt(() => { for (const k of Object.keys(cache)) if (k.startsWith('h:') || k.startsWith('hw:') || k.startsWith('wi:') || k.startsWith('f:') || k.startsWith('u:') || k.startsWith('e3')) delete cache[k]; Sprites.version++;
    // 第25版: 絵を読み込む前に開いた画面（「留守のあいだに」など）の顔と全身も、描き直す
    if (typeof document !== 'undefined') {
      document.querySelectorAll('img[data-face]').forEach(im => { im.src = Sprites.faceUrl(im.dataset.face); });
      document.querySelectorAll('img[data-body]').forEach(im => { im.src = Sprites.url(Sprites.heroCanvas(im.dataset.body, 'idle0'), 2); });
    } });
})(window);
