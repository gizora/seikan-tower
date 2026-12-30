/* 第118版: 石板・石の扉・石像・近道の扉の見た目と、押す・かんぬきを外す動き。進み方は battle.js（gateStep / shortStep）が決め、ここはそれを映すだけ */
(function (root) {
  'use strict';
  const rn = (a, b) => { const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); };
  const smooth = (k) => k * k * (3 - 2 * k), clamp = (v) => Math.max(0, Math.min(1, v));
  // 紋章（16×16 の点の絵）
  const SIG = {
    moon: (X, Y) => { const a = Math.hypot(X - 7.5, Y - 7.5), b = Math.hypot(X - 10.6, Y - 6.2); return a < 6.4 && b > 5; },
    sun: (X, Y) => { const dx = X - 7.5, dy = Y - 7.5, a = Math.hypot(dx, dy); if (a < 3.4) return true; const n = (Math.atan2(dy, dx) / (Math.PI / 4) + 8.5) % 1; return a > 4.4 && a < 7.6 && Math.abs(n - 0.5) < 0.2; },
  };
  const COL = { moon: [0x2a86e8, '#2d5f86', '#7fd8ff'], sun: [0xe87a14, '#86521f', '#ffc566'] };
  const PLATE_UP = 0.2, PLATE_DOWN = 0.1;

  /** env = { ex, world, theme, toWorld, heightAt, S（絵）, W3 } */
  function build(env) {
    const TH = root.THREE, { ex, world, toWorld, heightAt, S } = env, map = ex.map, W = map.w, scene = world.scene, objs = [], rings = [], puffs = [];
    if (!map.gates && !ex.short) return null;
    let T = 0;
    const at = (x, y, h) => { const p = toWorld(x, y, map); p.y = heightAt(x, y) + (h || 0); return p; };
    const seen = (x, y) => ex.explored[Math.round(y) * W + Math.round(x)] === 1, snd = (n, gap) => { if (root.Sound) root.Sound.play(n, null, gap || 60); };
    // 石の色は、その区域の壁の色みに少し寄せる
    const STONE = (() => { const a = env.theme && env.theme.atlas, o = a && (a.wall.pal ? a.wall.pal[1] || a.wall.pal[0] : a.wall.base || a.wall.top), c = new TH.Color(o || '#6d687c'), q = [c.r, c.g, c.b], m = Math.max(0.04, (q[0] + q[1] + q[2]) / 3); return [84, 105, 127, 152].map(l => '#' + q.map(v => Math.max(0, Math.min(255, Math.round((v / m * 0.34 + 0.66) * l))).toString(16).padStart(2, '0')).join('')); })();
    const tex = (w, h, paint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h); const t = new TH.CanvasTexture(c); t.magFilter = t.minFilter = TH.NearestFilter; t.encoding = TH.sRGBEncoding; return t; };
    const slab = (g, w, h, s) => { for (let y = 0; y < h; y++) for (let X = 0; X < w; X++) { const e = Math.min(X, y, w - 1 - X, h - 1 - y), n = rn(X >> 1, (y >> 1) + s); g.fillStyle = e < 1 ? STONE[0] : e < 2 ? STONE[3] : STONE[n < 0.16 ? 0 : n > 0.86 ? 3 : n > 0.4 ? 2 : 1]; g.fillRect(X, y, 1, 1); } };
    const sigil = (g, k, ox, oy, c, z) => { g.fillStyle = c; for (let y = 0; y < 16; y++) for (let X = 0; X < 16; X++) if (SIG[k](X, y)) g.fillRect(ox + X * z, oy + y * z, z, z); };
    const lam = (t, em) => new TH.MeshLambertMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: em == null ? 0.32 : em });
    const box = (g, a, b, c, mt, X, Y, Z) => { const q = new TH.Mesh(new TH.BoxGeometry(a, b, c), mt); q.position.set(X, Y, Z); q.castShadow = q.receiveShadow = true; g.add(q); return q; };
    const glowMat = (t, c) => new TH.MeshBasicMaterial({ map: t, color: c, transparent: true, blending: TH.AdditiveBlending, depthWrite: false });
    let puffTex = null;
    const dust = (x, y, h) => { if (!seen(x, y) || puffs.length > 40) return; if (!puffTex) puffTex = tex(8, 8, (c) => { c.fillStyle = '#c8c0b4'; c.fillRect(2, 1, 4, 6); c.fillRect(1, 2, 6, 4); }); const q = new TH.Sprite(new TH.SpriteMaterial({ map: puffTex, transparent: true, depthWrite: false })); q.position.copy(at(x, y, h || 0.12)); q.scale.setScalar(0.22); scene.add(q); puffs.push({ q, t: 0, vx: (Math.random() - 0.5) * 0.8, vz: Math.random() * 0.5 }); };
    const ring = (x, y, c) => { const q = new TH.Mesh(new TH.RingGeometry(0.84, 0.95, 4, 1, Math.PI / 4), new TH.MeshBasicMaterial({ color: c, transparent: true, blending: TH.AdditiveBlending, depthWrite: false, side: TH.DoubleSide })); q.rotation.x = -Math.PI / 2; q.position.copy(at(x, y, 0.12)); scene.add(q); rings.push({ q, t: 0 }); };

    // ---- 石板（乗ると沈んで光る） ----
    const plates = [];
    function plate(p, k, on) {
      const g = new TH.Group(), top = tex(32, 32, (c) => { slab(c, 32, 32, 3); c.fillStyle = STONE[0]; c.fillRect(5, 5, 22, 22); c.fillStyle = STONE[1]; c.fillRect(6, 6, 20, 20); sigil(c, k, 8, 8, COL[k][1], 1); }), side = lam(tex(32, 6, (c) => slab(c, 32, 6, 9)));
      box(g, 1.72, 0.07, 1.72, new TH.MeshLambertMaterial({ color: 0x3a3644 }), 0, 0.035, 0);
      const up = new TH.Mesh(new TH.BoxGeometry(1.42, 0.2, 1.42), [side, side, lam(top), side, side, side]); up.receiveShadow = true; g.add(up);
      const lt = new TH.Mesh(new TH.PlaneGeometry(1.42, 1.42), glowMat(tex(32, 32, (c) => { sigil(c, k, 8, 8, '#fff', 1); c.strokeStyle = '#fff'; c.strokeRect(5.5, 5.5, 21, 21); }), COL[k][0])); lt.rotation.x = -Math.PI / 2; g.add(lt);
      g.position.copy(at(p.x, p.y)); scene.add(g);
      const me = { p, v: 0, h: PLATE_UP, hits: [up], on: false, step(dt) { const was = me.on; me.on = on(); if (me.on && !was && seen(p.x, p.y)) { ring(p.x, p.y, COL[k][0]); snd('clink'); } me.v += ((me.on ? 1 : 0) - me.v) * Math.min(1, dt * 9); up.position.y = 0.13 - 0.1 * me.v; lt.position.y = up.position.y + 0.108; lt.material.opacity = 0.15 + 0.05 * Math.sin(T * 3) + 0.6 * me.v; me.h = PLATE_UP - PLATE_DOWN * me.v; g.visible = seen(p.x, p.y); } };
      objs.push(me); plates.push(me); return me;
    }
    // ---- 床の光る線（折れ線） ----
    function line(pts, k, on) {
      const g = new TH.Group(), seg = [], base = new TH.MeshLambertMaterial({ color: 0x2c2836 }); let L = 0, r = 0;
      for (let i = 1; i < pts.length; i++) {
        const [a, b] = pts[i - 1], [c, d] = pts[i], n = Math.hypot(c - a, d - b), N = Math.max(1, Math.round(n / 0.25));
        for (let j = 0; j < N; j++) { const f = (j + 0.5) / N, x = a + (c - a) * f, y = b + (d - b) * f, hz = Math.abs(c - a) > Math.abs(d - b), q = new TH.Mesh(new TH.PlaneGeometry(hz ? n / N + 0.005 : 0.18, hz ? 0.18 : n / N + 0.005), base); q.rotation.x = -Math.PI / 2; q.position.copy(at(x, y, 0.024)); q.receiveShadow = true; g.add(q);
          const e = new TH.Mesh(new TH.PlaneGeometry(0.17, 0.17), new TH.MeshBasicMaterial({ color: COL[k][0], transparent: true, depthWrite: false })); e.rotation.x = -Math.PI / 2; e.position.copy(at(x, y, 0.036)); g.add(e); seg.push({ q, e, d: L + n * f, x, y }); }
        L += n;
      }
      scene.add(g);
      objs.push({ step(dt) { r = Math.max(0, Math.min(L + 1, r + (on() ? 14 : -20) * dt)); for (const s of seg) { s.q.visible = s.e.visible = seen(s.x, s.y); s.e.material.opacity = s.d < r ? 0.6 + 0.4 * Math.max(0, Math.sin((s.d - T * 4) * 1.6)) : 0.1; } } });
    }
    // ---- 石の扉（2 マスの幅。床へ沈んで開く） ----
    function door(G) {
      const k = G.k, g = new TH.Group(); g.position.copy(at(G.x, G.y)); g.position.y = heightAt(G.tiles[0] % W, G.y);
      const face = lam(tex(64, 64, (c) => { for (let j = 0; j < 4; j++) for (let i = 0; i < 2; i++) { c.save(); c.translate(i * 32, j * 16); slab(c, 32, 16, i * 7 + j * 13); c.restore(); } c.fillStyle = STONE[0]; c.fillRect(13, 13, 38, 38); c.fillStyle = '#3f3a4a'; c.fillRect(15, 15, 34, 34); sigil(c, k, 16, 16, COL[k][1], 2); })), sd = lam(tex(16, 64, (c) => slab(c, 16, 64, 5)));
      const leaf = new TH.Mesh(new TH.BoxGeometry(2, 2.1, 0.36), [sd, sd, sd, sd, face, face]); leaf.castShadow = true; g.add(leaf);
      const gl = [], gt = tex(64, 64, (c) => sigil(c, k, 16, 16, '#fff', 2)); for (const s of [1, -1]) { const q = new TH.Mesh(new TH.PlaneGeometry(2, 2.1), glowMat(gt, COL[k][0])); q.position.z = s * 0.19; if (s < 0) q.rotation.y = Math.PI; leaf.add(q); gl.push(q); }
      const pil = lam(tex(16, 48, (c) => { slab(c, 16, 48, 2); c.fillStyle = STONE[0]; for (const y of [8, 38]) c.fillRect(0, y, 16, 2); })), cry = [], base = new TH.Color(COL[k][0]);
      for (const s of [-1.27, 1.27]) { box(g, 0.54, 0.26, 0.8, pil, s, 0.13, 0); box(g, 0.44, 2.3, 0.62, pil, s, 1.2, 0); box(g, 0.56, 0.16, 0.74, pil, s, 2.4, 0); const c = new TH.Mesh(new TH.OctahedronGeometry(0.19), new TH.MeshBasicMaterial({ color: COL[k][0] })); c.position.set(s, 2.74, 0); g.add(c); cry.push(c); }
      box(g, 2.1, 0.03, 0.5, new TH.MeshLambertMaterial({ color: 0x15121c }), 0, 0.03, 0);
      scene.add(g); let o = G.o, shake = 0;
      objs.push({ hits: [leaf], step(dt) {
        const was = o; o += Math.max(-dt * 2.2, Math.min(dt * 1.5, G.o - o)); const mv = Math.abs(o - was) > 1e-4; g.visible = seen(G.tiles[0] % W, G.y) || seen(G.tiles[1] % W, G.y);
        if (mv && g.visible) { if (Math.random() < 0.4) dust(G.x + (Math.random() - 0.5) * 2, G.y + 0.3); if (was === 0 || (was === 1 && o < 1)) snd('thud'); }
        if (o <= 0.001 && was > 0.001) { shake = 0.25; if (g.visible) snd('thud'); for (let i = -1; i <= 1; i++) dust(G.x + i * 0.8, G.y + 0.35); }
        shake = Math.max(0, shake - dt); leaf.position.set(mv || shake ? Math.sin(T * 70) * 0.015 : 0, 1.05 - 2.13 * smooth(clamp(o)), 0);
        const hold = !G.on && o > 0.99, l = G.on ? 1 : 0.25 + (hold ? 0.5 * (Math.sin(T * 18) > 0) : 0); for (const q of gl) q.material.opacity = G.on ? 0.95 : 0.25; for (const c of cry) { c.material.color.copy(base).multiplyScalar(l); c.rotation.y = T; c.position.y = 2.74 + 0.04 * Math.sin(T * 2); }
      } });
    }
    // ---- 石像（1 人になったときに押す） ----
    function statue(G) {
      const g = new TH.Group(), a = lam(tex(16, 16, (c) => slab(c, 16, 16, 21))), b = lam(tex(16, 24, (c) => { for (let y = 0; y < 24; y++) for (let i = 0; i < 16; i++) { c.fillStyle = STONE[rn(i >> 1, (y >> 1) + 40) > 0.5 ? 2 : 1]; c.fillRect(i, y, 1, 1); } })), d = new TH.MeshLambertMaterial({ color: 0x35313f }), br = lam(tex(8, 8, (c) => slab(c, 8, 8, 33)));
      box(g, 1, 0.34, 1, a, 0, 0.17, 0); box(g, 0.8, 0.12, 0.8, a, 0, 0.4, 0);
      const k = new TH.Group(); k.position.y = 0.46; k.rotation.y = Math.PI / 4; g.add(k);      // 盾を立てた騎士
      const B = (w, h, e, mt, X, Y, Z) => box(k, w, h, e, mt, X, Y, Z);
      B(0.2, 0.5, 0.24, b, -0.14, 0.25, 0); B(0.2, 0.5, 0.24, b, 0.14, 0.25, 0); B(0.62, 0.2, 0.36, a, 0, 0.56, 0); B(0.5, 0.5, 0.32, b, 0, 0.88, 0); B(0.26, 0.22, 0.36, a, -0.36, 1.06, 0); B(0.26, 0.22, 0.36, a, 0.36, 1.06, 0); B(0.14, 0.4, 0.16, b, -0.36, 0.8, 0.08); B(0.14, 0.4, 0.16, b, 0.36, 0.8, 0.08); B(0.18, 0.12, 0.26, b, -0.2, 0.66, 0.2); B(0.18, 0.12, 0.26, b, 0.2, 0.66, 0.2);
      B(0.3, 0.32, 0.3, br, 0, 1.33, 0); B(0.32, 0.06, 0.02, d, 0, 1.34, 0.156); B(0.05, 0.16, 0.02, d, 0, 1.26, 0.157); B(0.07, 0.16, 0.34, a, 0, 1.54, -0.02);
      B(0.09, 0.62, 0.05, br, 0, 0.3, 0.32); B(0.32, 0.07, 0.08, a, 0, 0.64, 0.32); B(0.07, 0.2, 0.07, d, 0, 0.76, 0.32);
      scene.add(g); let y = G.statue.y, hd = 0; const home = { x: G.statue.x, y: G.statue.y };
      objs.push({ hits: g.children.filter(q => q.isMesh).concat(k.children), step(dt) {
        const d1 = G.statue.y - y; if (Math.abs(d1) > 0.002) { y += d1 * Math.min(1, dt * 12); if (Math.random() < dt * 9) dust(G.statue.x + (Math.random() - 0.5), y + 0.45); if ((hd -= dt) < 0) { hd = 0.42; snd('chop', 200); } } else y = G.statue.y;
        const near = clamp((1.25 - (y - G.plates[0].y)) / 0.5); g.position.copy(at(G.statue.x, y, near * plates.find(p => p.p === G.plates[0]).h)); g.visible = seen(home.x, home.y) || seen(G.statue.x, y);
      } });
    }
    // ---- 近道の扉（木の両開き。奥の側にかんぬき） ----
    function shortcut(L) {
      const g = new TH.Group(), D = 0.62 + (L.t - 1) * 0.5, back = (L.t - 1) * 0.5, lx = L.tiles[0] % W, ly = (L.tiles[0] / W) | 0; g.position.copy(at(L.x, L.y)); g.position.y = L.lv * ((root.BattleEngine && root.BattleEngine.LV_H) || 0.5); g.rotation.y = Math.atan2(L.nx, L.ny);
      const wood = (bar) => lam(tex(32, 64, (c) => { for (let y = 0; y < 64; y++) for (let i = 0; i < 32; i++) { const n = rn(i, y >> 3); c.fillStyle = i % 8 === 0 ? '#3a2416' : ['#6a4228', '#7a4e30', '#8a5c3a'][n < 0.3 ? 0 : n > 0.8 ? 2 : 1]; c.fillRect(i, y, 1, 1); } for (const y of [9, 47]) { c.fillStyle = '#3c3f4a'; c.fillRect(0, y, 32, 6); c.fillStyle = '#7c8292'; c.fillRect(0, y, 32, 1); for (let i = 3; i < 32; i += 8) c.fillRect(i, y + 2, 2, 2); } if (!bar) { c.fillStyle = '#c8a850'; c.fillRect(24, 28, 4, 8); } }), 0.3);
      const edge = new TH.MeshLambertMaterial({ color: 0x4a2e1c }), st = lam(tex(16, 48, (c) => { for (let j = 0; j < 6; j++) { c.save(); c.translate(0, j * 8); slab(c, 16, 8, j * 5); c.restore(); } })), lf = [], hits = [], f = wood(false), b = wood(true), iron = new TH.MeshLambertMaterial({ color: 0x5a6070 });
      for (const s of [-1, 1]) { const pv = new TH.Group(); pv.position.set(s, 0, -back); const q = new TH.Mesh(new TH.BoxGeometry(1, 2, 0.14), [edge, edge, edge, edge, f, b]); q.position.set(-s * 0.5, 1, 0); q.castShadow = true; pv.add(q); hits.push(q); box(pv, 0.16, 0.24, 0.16, iron, -s * 0.55, 0.98, -0.14); g.add(pv); lf.push([pv, s]); }
      for (const s of [-1.26, 1.26]) hits.push(box(g, 0.5, 2.3, D * 2, st, s, 1.15, 0));
      { const lt = lam(tex(96, 16, (c) => { for (let i = 0; i < 6; i++) { c.save(); c.translate(i * 16, 0); slab(c, 16, 16, i * 3 + 2); c.restore(); } })), tp = lam(tex(96, 40, (c) => { for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) { c.save(); c.translate(i * 16, j * 20); slab(c, 16, 20, i * 3 + j * 7); c.restore(); } if (map.shape === 'elde') { c.fillStyle = '#5c7a3a'; for (let i = 0; i < 260; i++) { const p = rn(i, 3) * 96, q = rn(i, 9) * 40; if (rn(p >> 4, (q >> 4) + 5) > 0.45) c.fillRect(p | 0, q | 0, 2, 2); } } })), q = new TH.Mesh(new TH.BoxGeometry(3.1, 0.42, D * 2 + 0.1), [st, st, tp, st, lt, lt]); q.position.set(0, 2.42, 0); q.castShadow = true; g.add(q); hits.push(q); }
      const bar = box(g, 1.9, 0.2, 0.16, lam(tex(32, 4, (c) => { c.fillStyle = '#a8743e'; c.fillRect(0, 0, 32, 4); c.fillStyle = '#c89454'; c.fillRect(0, 0, 32, 1); c.fillStyle = '#5a6070'; c.fillRect(2, 0, 3, 4); c.fillRect(27, 0, 3, 4); }), 0.5), 0, 1.02, -0.24 - back);
      scene.add(g); let rat = 0, lift = 0, o = L.open ? 1 : 0;
      const me = { hits, rattle() { rat = 0.5; snd('thud', 200); }, step(dt) {
        g.visible = seen(lx, ly) || seen(L.near.x, L.near.y) || seen(L.far.x, L.far.y);
        rat = Math.max(0, rat - dt); const goal = L.open ? 1 : clamp((L.job - 0.9) / 0.55); if (goal > lift && lift === 0 && g.visible) snd('grab'); lift = goal < lift ? goal : Math.min(goal, lift + dt * 2); if (L.open) { if (o === 0) { snd('chest', 200); for (let i = -1; i <= 1; i++) dust(L.x + L.ny * i * 0.7 - L.nx * 0.6, L.y + L.nx * i * 0.7 - L.ny * 0.6); } o = Math.min(1, o + dt / 0.7); }
        bar.position.set(1.8 * Math.max(0, lift - 0.45), 1.02 + 0.5 * Math.min(1, lift * 2.2) - 2.84 * Math.max(0, lift - 0.5), -0.24 - back - 0.75 * Math.max(0, lift - 0.4)); bar.rotation.z = -0.2 * lift; bar.rotation.x = 0.3 * lift; bar.visible = o < 1 || lift < 1 || true;
        const r = rat > 0 ? Math.sin(T * 60) * 0.05 * Math.min(1, rat * 4) : 0; for (const [pv, s] of lf) pv.rotation.y = s * smooth(o) * 1.5 + r;
      } };
      objs.push(me); return me;
    }

    for (const G of map.gates || []) {
      const [a, b] = G.plates, ax = a.x > G.x ? -0.9 : 0.9;
      plate(a, G.k, () => G.fixed || !!(G.by && G.by[0])); plate(b, G.k, () => !!(G.by && G.by[1])); door(G); statue(G);
      line([[a.x + ax, a.y], [G.x, a.y], [G.x, G.y + 0.4]], G.k, () => G.on); line([[b.x + ax, b.y], [G.x, b.y], [G.x, G.y - 0.4]], G.k, () => G.on);
    }
    const sc = ex.short ? shortcut(ex.short) : null;
    const hits = objs.flatMap(o => o.hits ? o.hits.map(m => (m.userData.gate = o === sc ? 'short' : 'gate', m)) : []);
    for (const h of ex.heroes) if (S.hasWork(h.heroId, 'gate')) S.workReady(h.heroId, 'gate');      // 押す・外す絵は、使う階だけ先に読んでおく

    const poseOf = (u) => {
      if (u.action === 'shove') return ['shove_' + Math.floor(T * 7) % 8, 0, -1];
      const L = ex.short; if (u.action !== 'unbar' || !L) return null; const j = L.open ? 9 : L.job;
      return ['unbar_' + (j < 0.12 ? 0 : j < 0.35 ? 1 : j < 0.65 ? 2 : j < 0.9 ? 3 : j < 1.12 ? 4 : j < 1.35 ? 5 : j < 1.52 ? 6 : j < 2 ? 7 : 8), L.nx, L.ny];
    };
    return {
      hits, near: (u) => plates.find(p => Math.max(Math.abs(p.p.x - u.x), Math.abs(p.p.y - u.y)) < 0.72),
      update(dt) {
        T += dt; for (const o of objs) o.step(dt);
        for (let i = puffs.length - 1; i >= 0; i--) { const p = puffs[i]; p.t += dt; p.q.position.x += p.vx * dt; p.q.position.z += p.vz * dt; p.q.position.y += dt * 0.5; p.q.material.opacity = Math.max(0, 0.75 - p.t * 1.3); p.q.scale.setScalar(0.22 + p.t * 0.4); if (p.t > 0.6) { scene.remove(p.q); p.q.material.dispose(); puffs.splice(i, 1); } }
        for (let i = rings.length - 1; i >= 0; i--) { const p = rings[i], k = (p.t += dt) / 0.5; p.q.scale.setScalar(1 + k * 0.9); p.q.material.opacity = Math.max(0, 1 - k); if (k >= 1) { scene.remove(p.q); p.q.geometry.dispose(); p.q.material.dispose(); rings.splice(i, 1); } }
      },
      event(e) { if (e.type === 'shortLocked' && sc) sc.rattle(); },
      /** 石板に乗った分だけ持ち上げる・押す絵とかんぬきの絵に替える */
      place(u, rec, az) {
        if (u.side !== 'hero' || !u.alive || rec.tr) return;
        const pl = this.near(u); if (pl) { rec.mesh.position.y += pl.h; rec.shadow.position.y += pl.h; }
        const p = poseOf(u); if (!p || !S.hasWork(u.heroId, 'gate')) { if (rec.gateOn) { rec.gateOn = false; rec.vx = null; } return; }
        rec.gateOn = true; const c = S.heroCanvasPack(u.heroId, p[0]);
        env.W3.setBillboardCanvas(rec.mesh, c, p[1] * Math.cos(az) - p[2] * Math.sin(az) < -0.01); rec.mesh.scale.set(c.fit || 1, c.fit || 1, 1); rec.mesh.rotation.set(0, az, 0); rec.mesh.material.color.setRGB(1, 1, 1);
        if (rec.mesh.userData.halo) rec.mesh.userData.halo.material.uniforms.map.value = rec.mesh.material.map;
      },
    };
  }
  /** 灯り・草・木を置かないマス（扉・石板・線・近道が隠れるので）。カメラ側（右下）は広めに空ける */
  function clearTiles(map, short) {
    const W = map.w, out = new Uint8Array(W * map.h), add = (x, y, r, f) => { for (let b = -Math.ceil(r); b <= r + f; b++) for (let a = -Math.ceil(r); a <= r + f; a++) { const X = Math.round(x) + a, Y = Math.round(y) + b; if (X >= 0 && Y >= 0 && X < W && Y < map.h) out[Y * W + X] = 1; } };
    for (const g of map.gates || []) { add(g.x, g.y, 2.6, 2); for (const p of g.plates) { add(p.x, p.y, 1.6, 1); for (let x = Math.min(p.x, g.x); x <= Math.max(p.x, g.x); x++) add(x, p.y, 1, 0); } add(g.statue.x, g.statue.y, 1.6, 1); for (let y = g.plates[1].y; y <= g.plates[0].y; y++) add(g.x, y, 1, 0); }
    if (short) add(short.x, short.y, 3, 1);
    return out;
  }
  root.GateFX = { build, clearTiles };
})(typeof window !== 'undefined' ? window : globalThis);
