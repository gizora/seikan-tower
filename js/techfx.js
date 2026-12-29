/* 星喚の塔 — 技ごとの見た目（第71版）
   技（js/data.js の TECHS）ひとつずつに、専用の演出を作る。絵のファイルは使わず、
   小さいキャンバスに描いた白い形（光の玉・線・三日月・輪・稲妻・羽根・槌など）を、色をつけて
   three.js のスプライトや地面の板として動かす（ドットの見た目に合わせて、拡大はぼかさない）。

   field.js からの使い方:
     TechFX.has(id)                        … その技の演出があるか
     TechFX.cast(id, c, e)                 … 技を出した瞬間の演出。続く当たりの届け方を返す
        → { mode: 'shot', shot: {...}, gap }   当たりごとに飛び道具を飛ばす（gap 秒ずつずらす）
          { mode: 'delay', t }                  当たりを t 秒遅らせる
          { mode: 'stagger', t, gap }           当たりを t 秒から gap 秒ずつずらす（連続の攻撃）
          { mode: 'now' }                       すぐ当たる
     TechFX.hit(id, c, e, i)               … i 番目の当たりの演出（数字は field.js が出す）
     TechFX.update(dt) / TechFX.clear()
   c は field.js が作る「場」: scene, A / Af（技を出した人の胸・足もと）, B / Bf（相手の胸・足もと）,
   ang(a, b)（画面の上での a→b の角度）, flash(), sheet(), launch(), later()。 */
(function (root) {
  'use strict';
  const THREE = root.THREE;
  let scene = null, CRISP = 1;
  let parts = [];
  const MAX_PARTS = 760;      // 第113版: 何人かが同時に唱えても、技の光が欠けない数

  // ---------- 形（白で描いて、色は材質でつける） ----------
  const texCache = {};
  function canvasTex(key, w, h, draw, smooth) {
    if (texCache[key]) return texCache[key];
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    draw(g, w, h);
    const t = new THREE.CanvasTexture(c);
    if (!smooth) { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; }
    texCache[key] = t;
    return t;
  }
  const W = 'rgba(255,255,255,';
  const TEX = {
    // やわらかい光の玉
    glow: () => canvasTex('glow', 32, 32, (g) => { const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, W + '1)'); r.addColorStop(0.3, W + '0.8)'); r.addColorStop(0.65, W + '0.2)'); r.addColorStop(1, W + '0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); }, true),
    // 光線（根もとが丸く、先が少しほどける）
    beam: () => canvasTex('beam', 192, 24, (g) => { for (let x = 0; x < 192; x++) { const r = x < 14 ? Math.sqrt(1 - Math.pow((14 - x) / 14, 2)) : x > 120 ? 1 - Math.pow((x - 120) / 72, 1.6) : 1, hh = Math.max(1, Math.round(24 * r * (0.88 + 0.08 * Math.sin(x * 0.23) + 0.04 * Math.sin(x * 0.61)))); g.fillStyle = W + '1)'; g.fillRect(x, Math.floor((24 - hh) / 2), 1, hh); } }),
    // ドットの火花（ひし形）
    spark: () => canvasTex('spark', 7, 7, (g) => { g.fillStyle = W + '1)'; g.fillRect(3, 0, 1, 7); g.fillRect(0, 3, 7, 1); g.fillRect(2, 2, 3, 3); }),
    // 四角いドット
    px: () => canvasTex('px', 2, 2, (g) => { g.fillStyle = W + '1)'; g.fillRect(0, 0, 2, 2); }),
    // 光の線（両はしが細い）
    streak: () => canvasTex('streak', 48, 6, (g) => { for (let x = 0; x < 48; x++) { const k = Math.sin(Math.PI * x / 47); const a = Math.pow(k, 0.7); g.fillStyle = W + a + ')'; const hh = Math.max(1, Math.round(k * 3)); g.fillRect(x, 3 - Math.ceil(hh / 2), 1, hh); g.fillStyle = W + Math.min(1, a * 1.4) + ')'; g.fillRect(x, 2, 1, 2); } }),
    // 斬撃の三日月（右へ開く）
    crescent: () => canvasTex('crescent', 40, 40, (g) => {
      for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) {
        const d1 = Math.hypot(x - 18, y - 20), d2 = Math.hypot(x - 23, y - 20);
        if (d1 < 18 && d2 > 16) { const edge = Math.min(1, (d2 - 16) / 2.2); const tip = Math.sin(Math.PI * Math.max(0, Math.min(1, (y - 2) / 36))); g.fillStyle = W + Math.max(0, Math.min(1, tip * (0.45 + 0.55 * edge))) + ')'; g.fillRect(x, y, 1, 1); }
      }
    }),
    // 輪（地面の衝撃・結界）
    ring: () => canvasTex('ring', 48, 48, (g) => { for (let y = 0; y < 48; y++) for (let x = 0; x < 48; x++) { const d = Math.hypot(x - 23.5, y - 23.5); const a = Math.max(0, 1 - Math.abs(d - 20) / 3.2); if (a > 0.05) { g.fillStyle = W + a + ')'; g.fillRect(x, y, 1, 1); } } }),
    // 塗りの円（地面の光）
    disc: () => canvasTex('disc', 32, 32, (g) => { const r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, W + '0.9)'); r.addColorStop(0.7, W + '0.35)'); r.addColorStop(1, W + '0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); }, true),
    // 六角形（盾の結界）
    hex: () => canvasTex('hex', 48, 48, (g) => { g.strokeStyle = W + '1)'; g.lineWidth = 2; g.beginPath(); for (let i = 0; i <= 6; i++) { const a = Math.PI / 6 + i * Math.PI / 3; const x = 24 + Math.cos(a) * 20, y = 24 + Math.sin(a) * 20; if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); g.fillStyle = W + '0.18)'; g.fill(); }),
    // 稲妻（縦長）
    bolt: (n) => canvasTex('bolt' + n, 16, 72, (g) => {
      let x = 8; g.fillStyle = W + '1)';
      const rnd = mulberry(7 + n * 13);
      for (let y = 0; y < 72; y += 3) { const nx = Math.max(2, Math.min(13, x + Math.round((rnd() - 0.5) * 6))); const x0 = Math.min(x, nx), x1 = Math.max(x, nx); g.fillRect(x0, y, x1 - x0 + 2, 3); x = nx; if (rnd() < 0.15) { g.fillStyle = W + '0.6)'; g.fillRect(x + 2, y + 1, 3, 1); g.fillStyle = W + '1)'; } }
    }),
    // 羽根
    feather: () => canvasTex('feather', 12, 6, (g) => { g.fillStyle = W + '0.95)'; g.fillRect(2, 2, 9, 2); g.fillRect(4, 1, 6, 4); g.fillRect(6, 0, 3, 6); g.fillStyle = W + '0.5)'; g.fillRect(0, 3, 3, 1); }),
    // 氷のかけら（とがったひし形）
    shard: () => canvasTex('shard', 6, 14, (g) => { for (let y = 0; y < 14; y++) { const k = 1 - Math.abs(y - 6) / (y < 6 ? 6 : 8); const w = Math.max(1, Math.round(k * 3)); g.fillStyle = W + (0.6 + 0.4 * k) + ')'; g.fillRect(3 - Math.floor(w / 2), y, w, 1); } }),
    // 若葉
    leaf: () => canvasTex('leaf', 9, 7, (g) => { ['......##.', '...#####.', '.#######.', '.######..', '#.####...', '##.......', '#........'].forEach((l, y) => [...l].forEach((c, x) => { if (c === '#') { const v = x + y > 8 ? 190 : 255; g.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; g.fillRect(x, y, 1, 1); } })); }),
    // 雪の結晶
    flake: () => canvasTex('flake', 15, 15, (g) => { g.fillStyle = W + '1)'; for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; for (let r = -6; r <= 6; r++) g.fillRect(Math.round(7 + Math.cos(a) * r), Math.round(7 + Math.sin(a) * r), 1, 1); } g.fillRect(6, 6, 3, 3); }),
    // 光の十字（聖なる光）
    cross: () => canvasTex('cross', 32, 32, (g) => { for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const dx = Math.abs(x - 15.5), dy = Math.abs(y - 15.5); const a = Math.max(Math.max(0, 1 - dx / 2.5) * Math.max(0, 1 - dy / 16), Math.max(0, 1 - dy / 2.5) * Math.max(0, 1 - dx / 11)); if (a > 0.04) { g.fillStyle = W + a + ')'; g.fillRect(x, y, 1, 1); } } }),
    // 光の槌
    hammer: () => canvasTex('hammer', 24, 28, (g) => {
      // 陰影のある槌（白〜灰で描き、色は材質でつける）
      const px = (x, y, w, h, v) => { g.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; g.fillRect(x, y, w, h); };
      px(1, 1, 22, 11, 70);                       // 頭のふち
      px(2, 2, 20, 9, 205);                       // 頭
      px(2, 2, 20, 2, 255);                       // 上の光
      px(2, 9, 20, 2, 140);                       // 下の影
      px(2, 2, 3, 9, 165); px(19, 2, 3, 9, 165);  // 両はしの帯
      px(2, 2, 1, 9, 120); px(21, 2, 1, 9, 120);
      px(11, 3, 2, 7, 255); px(9, 5, 6, 2, 255);  // まん中の十字
      px(10, 12, 4, 15, 70);                      // 柄のふち
      px(11, 12, 2, 14, 175);
      px(11, 12, 1, 14, 225);
      for (let y = 15; y < 25; y += 3) px(11, y, 2, 1, 110);   // 握りの巻き
      px(9, 25, 6, 3, 70); px(10, 25, 4, 2, 200);              // 柄じり
    }),
    // 地面のひび（濃い線）
    crack: () => canvasTex('crack', 48, 8, (g) => { let y = 4; const rnd = mulberry(31); for (let x = 0; x < 48; x++) { y = Math.max(1, Math.min(6, y + Math.round((rnd() - 0.5) * 2.2))); const k = 1 - x / 52; g.fillStyle = 'rgba(255,255,255,' + k + ')'; g.fillRect(x, y, 1, x < 30 ? 2 : 1); } }),
    // 煙（もやもや）
    smoke: () => canvasTex('smoke', 24, 24, (g) => { const rnd = mulberry(5); for (let i = 0; i < 9; i++) { const x = 6 + rnd() * 12, y = 6 + rnd() * 12, r = 4 + rnd() * 5; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, W + '0.7)'); gr.addColorStop(1, W + '0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); } }, true),
    // 小石
    rock: () => canvasTex('rock', 5, 5, (g) => { g.fillStyle = W + '1)'; g.fillRect(1, 0, 3, 5); g.fillRect(0, 1, 5, 3); g.fillStyle = 'rgba(160,160,160,1)'; g.fillRect(2, 3, 3, 2); }),
    // 魔法陣（二重の輪・六芒星・文字の目盛り）。inner = 内側の小さい陣
    circle: (inner, kind) => canvasTex('circle' + (inner ? 1 : 0) + (kind || ''), 128, 128, (g) => {
      const R = (r, w, a) => { g.strokeStyle = W + a + ')'; g.lineWidth = w; g.beginPath(); g.arc(64, 64, r, 0, 7); g.stroke(); };
      const star = (r, n, k, o, w) => { g.strokeStyle = W + '0.95)'; g.lineWidth = w; for (let s = 0; s < k; s++) { g.beginPath(); for (let i = 0; i <= n; i++) { const a = o + (i / n + s / (n * k)) * Math.PI * 2; g[i ? 'lineTo' : 'moveTo'](64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } g.stroke(); } };
      const ray = (n, fn) => { for (let i = 0; i < n; i++) { g.save(); g.translate(64, 64); g.rotate(i * Math.PI * 2 / n); g.strokeStyle = g.fillStyle = W + '1)'; g.lineWidth = 1.8; fn(i); g.restore(); } };
      const path = (L, shut) => { g.beginPath(); L.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p[0], p[1])); if (shut) g.closePath(); g.stroke(); };
      if (kind) {
        // 第113版: fire 炎の舌・bolt 稲妻・holy 十字と花びら・ice 雪の結晶・wing 羽根・moon 三日月
        const r1 = inner ? 40 : 61, r2 = inner ? 20 : 48; R(r1, inner ? 2 : 2.5, 1); R(r2, inner ? 2 : 1.5, 0.95);
        if (kind === 'fire') { if (inner) star(40, 3, 1, Math.PI / 2, 1.8); else { star(48, 3, 1, -Math.PI / 2, 1.8); ray(12, () => { g.beginPath(); g.moveTo(-5, -49); g.quadraticCurveTo(-5, -56, 2, -60); g.quadraticCurveTo(0, -55, 5, -49); g.fill(); }); } }
        if (kind === 'bolt') { if (inner) star(40, 4, 1, 0, 1.8); else { star(48, 4, 2, 0, 1.6); ray(8, () => path([[-2, -48], [3, -52], [-3, -55], [2, -61]])); } ray(4, () => path([[0, -20], [4, -27], [-4, -32], [0, -40]])); }
        if (kind === 'cross') { for (let i = 0; i < 4; i++) { g.save(); g.translate(64, 64); g.rotate(i * Math.PI / 2); g.strokeStyle = g.fillStyle = W + '1)'; g.lineWidth = 2; if (inner) path([[-7, -9], [-7, -28], [-14, -28], [-14, -38], [14, -38], [14, -28], [7, -28], [7, -9]]); else { path([[-6, 0], [-6, -48]]); path([[6, 0], [6, -48]]); g.fillRect(-9, -59, 18, 9); g.fillRect(-2, -50, 4, 4); } g.restore(); } if (!inner) ray(4, () => { g.rotate(Math.PI / 4); g.fillRect(-1.5, -60, 3, 10); }); }
        if (kind === 'holy') { ray(inner ? 4 : 8, () => { g.beginPath(); g.moveTo(0, inner ? 0 : -20); g.quadraticCurveTo(inner ? 9 : 14, inner ? -20 : -34, 0, inner ? -40 : -48); g.quadraticCurveTo(inner ? -9 : -14, inner ? -20 : -34, 0, inner ? 0 : -20); g.stroke(); }); if (!inner) ray(12, () => { g.fillRect(-1, -59, 2, 9); g.fillRect(-3, -56, 6, 2); }); }
        return;
      }
      if (inner) { R(40, 2, 1); R(20, 2, 0.9); star(40, 4, 2, 0, 1.5); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.fillStyle = W + '1)'; g.fillRect(Math.round(64 + Math.cos(a) * 30) - 1, Math.round(64 + Math.sin(a) * 30) - 1, 3, 3); } return; }
      R(61, 2.5, 1); R(48, 1.5, 0.95); star(48, 3, 2, -Math.PI / 2, 1.8);
      const rnd = mulberry(77);
      for (let i = 0; i < 24; i++) { g.save(); g.translate(64, 64); g.rotate(i * Math.PI / 12); g.fillStyle = W + '1)'; for (let k = 0; k < 4; k++) g.fillRect(-3 + Math.floor(rnd() * 6), -58 + k * 2, 1 + Math.floor(rnd() * 4), 1.4); g.restore(); }
    }, true),
    // ドットの炎（下がふくらみ、先がとがる）
    flame: () => canvasTex('flame', 9, 14, (g) => { g.fillStyle = W + '1)'; ['....#....', '....#....', '...##....', '...##.#..', '...####..', '..#####..', '..######.', '.#######.', '.########', '#########', '#########', '#########', '.#######.', '..#####..'].forEach((l, y) => [...l].forEach((c, x) => { if (c === '#') g.fillRect(x, y, 1, 1); })); }),
    // 渦（風）
    swirl: () => canvasTex('swirl', 40, 40, (g) => { for (let i = 0; i < 260; i++) { const a = i / 260 * Math.PI * 3.2, r = 4 + i / 260 * 15; const x = Math.round(20 + Math.cos(a) * r), y = Math.round(20 + Math.sin(a) * r * 0.9); g.fillStyle = W + (0.25 + 0.75 * i / 260) + ')'; g.fillRect(x, y, 2, 2); } }),
  };
  function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const rand = (a, b) => a + Math.random() * (b - a);

  // ---------- 動く部品 ----------
  /** スプライト（いつもこちらを向く）。o: tex, pos, color, size [w,h] or s0/s1, life, delay, vel, grav, drag, a0/a1, rot, rotV, add, ease, fn */
  function spr(o) {
    if (!scene || parts.length >= MAX_PARTS) return null;
    const m = new THREE.SpriteMaterial({ map: o.tex, color: o.color != null ? o.color : 0xffffff, transparent: true, depthWrite: false, depthTest: o.depthTest !== false, blending: o.add === false ? THREE.NormalBlending : THREE.AdditiveBlending, rotation: o.rot || 0 });
    const s = new THREE.Sprite(m);
    s.renderOrder = o.order || 7;
    s.layers.set(CRISP);
    if (o.center) s.center.set(o.center[0], o.center[1]);
    return add(s, m, o);
  }
  /** 地面に寝かせた板（輪・ひび・地面の光） */
  function flat(o) {
    if (!scene || parts.length >= MAX_PARTS) return null;
    const m = new THREE.MeshBasicMaterial({ map: o.tex, color: o.color != null ? o.color : 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: o.add === false ? THREE.NormalBlending : THREE.AdditiveBlending });
    const g = flat.geo || (flat.geo = new THREE.PlaneGeometry(1, 1));
    const mesh = new THREE.Mesh(g, m);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = o.yaw || 0;
    mesh.renderOrder = o.order || 4;
    mesh.layers.set(CRISP);
    if (o.anchor) { const g2 = new THREE.PlaneGeometry(1, 1); g2.translate(0.5, 0, 0); mesh.geometry = g2; mesh.userData.ownGeo = g2; }
    o.flat = true;
    return add(mesh, m, o);
  }
  function add(obj, mat, o) {
    const s0 = o.s0 || o.size || [1, 1], s1 = o.s1 || s0;
    const p = { obj, mat, age: 0, delay: o.delay || 0, life: o.life || 0.5, vel: o.vel ? o.vel.clone() : null, grav: o.grav || 0, drag: o.drag || 0,
      s0, s1, a0: o.a0 != null ? o.a0 : 1, a1: o.a1 != null ? o.a1 : 0, rotV: o.rotV || 0, ease: o.ease || 'out', fn: o.fn || null, flat: !!o.flat, fadeIn: o.fadeIn || 0, follow: o.follow || null };
    obj.position.copy(o.pos);
    obj.visible = p.delay <= 0;
    setScale(p, 0);
    mat.opacity = p.a0;
    scene.add(obj);
    parts.push(p);
    return p;
  }
  function easeK(e, k) { return e === 'in' ? k * k : e === 'lin' ? k : 1 - (1 - k) * (1 - k); }
  function setScale(p, k) {
    const e = easeK(p.ease, k);
    const x = p.s0[0] + (p.s1[0] - p.s0[0]) * e, y = p.s0[1] + (p.s1[1] - p.s0[1]) * e;
    p.obj.scale.set(Math.max(0.001, x), Math.max(0.001, y), 1);
  }
  function update(dt) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      if (p.delay > 0) { p.delay -= dt; if (p.delay > 0) continue; p.obj.visible = true; }
      p.age += dt;
      const k = Math.min(1, p.age / p.life);
      if (p.vel) {
        if (p.drag) p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt));
        p.vel.y -= p.grav * dt;
        p.obj.position.addScaledVector(p.vel, dt);
      }
      if (p.follow) p.obj.position.copy(p.follow());
      setScale(p, k);
      const fi = p.fadeIn > 0 ? Math.min(1, p.age / p.fadeIn) : 1;
      p.mat.opacity = Math.max(0, (p.a0 + (p.a1 - p.a0) * k) * fi);
      if (p.rotV) { if (p.flat) p.obj.rotation.z += p.rotV * dt; else p.mat.rotation += p.rotV * dt; }
      if (p.fn) p.fn(p, k, dt);
      if (k >= 1) { kill(p); parts.splice(i, 1); }
    }
  }
  function kill(p) { scene && scene.remove(p.obj); if (p.drop) p.drop.dispose(); p.mat.dispose(); if (p.obj.userData.ownGeo) p.obj.userData.ownGeo.dispose(); }
  function clear() { for (const p of parts) kill(p); parts = []; }
  function setScene(s, crisp) { if (scene !== s) { clear(); scene = s; } if (crisp != null) CRISP = crisp; }

  // ---------- よく使う組み合わせ ----------
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  /** まわりに飛び散る粒 */
  function burst(pos, n, o) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, up = o.up != null ? o.up : 0.5;
      const sp = rand(o.speed * 0.5, o.speed);
      const v = V(Math.cos(a) * sp, rand(up * 0.3, 1) * sp * (o.upK || 1) + (o.lift || 0), Math.sin(a) * sp);
      const sz = o.size * rand(0.6, 1.2);
      spr({ tex: (o.tex || TEX.spark)(), pos: pos.clone().add(V(rand(-0.1, 0.1), rand(-0.1, 0.1), rand(-0.1, 0.1)).multiplyScalar(o.spread || 1)), color: Array.isArray(o.color) ? o.color[i % o.color.length] : o.color,
        s0: [sz, sz], s1: [sz * (o.shrink != null ? o.shrink : 0.3), sz * (o.shrink != null ? o.shrink : 0.3)], life: rand(o.life * 0.6, o.life), vel: v, grav: o.grav || 0, drag: o.drag || 1.5, delay: (o.delay || 0) + rand(0, o.jitter || 0), add: o.add, rot: rand(0, 6.28), rotV: o.spin ? rand(-o.spin, o.spin) : 0 });
    }
  }
  function glow(pos, color, size, life, o) {
    o = o || {};
    return spr({ tex: TEX.glow(), pos, color, s0: [size * (o.from || 0.4), size * (o.from || 0.4)], s1: [size, size], life, a0: o.a0 != null ? o.a0 : 1, delay: o.delay, ease: 'out' });
  }
  function ring(pos, color, r, life, o) {
    o = o || {};
    return flat({ tex: (o.tex || TEX.ring)(), pos: pos.clone().add(V(0, 0.04, 0)), color, s0: [r * (o.from || 0.2), r * (o.from || 0.2)], s1: [r * 2, r * 2], life, delay: o.delay, a0: o.a0 != null ? o.a0 : 1, rotV: o.rotV, add: o.add });
  }
  /** 斬撃の三日月。ang は画面の上での向き（ラジアン）、flip で反対の振り */
  function slash(pos, color, size, ang, o) {
    o = o || {};
    const flip = o.flip ? -1 : 1;
    const p = spr({ tex: TEX.crescent(), pos, color, s0: [size * 0.55 * flip, size * 0.85], s1: [size * 1.15 * flip, size], life: o.life || 0.28, rot: ang, delay: o.delay, a0: o.a0 != null ? o.a0 : 1 });
    if (o.core !== false) spr({ tex: TEX.crescent(), pos, color: 0xffffff, s0: [size * 0.45 * flip, size * 0.7], s1: [size * 0.95 * flip, size * 0.85], life: (o.life || 0.28) * 0.7, rot: ang, delay: o.delay, a0: 0.8 });
    return p;
  }
  /** 線（a から b へ。画面の角度 ang） */
  function line(a, b, color, width, life, ang, o) {
    o = o || {};
    const mid = a.clone().lerp(b, 0.5), len = a.distanceTo(b);
    return spr({ tex: TEX.streak(), pos: mid, color, s0: [len * (o.from || 1), width], s1: [len * (o.to || 1), width * (o.thin != null ? o.thin : 0.2)], life, rot: ang, delay: o.delay, a0: o.a0 });
  }

  // ---------- 技ごとの演出 ----------
  // 色
  const C = {
    shadow: 0x8a4cff, shadowDeep: 0x3a1066, wind: 0x9affc8, windW: 0xe8fff4, steel: 0xcfe6ff, steelB: 0x6aa8ff,
    earth: 0xffa448, rockC: 0xa88a6a, gold: 0xffd86a, goldW: 0xfff2c0, ice: 0x9ae8ff, iceW: 0xe8fbff,
    ash: 0xb06aff, ashDark: 0x2a0a3a, ember: 0xff8a3a, fire: 0xffb050, bolt: 0xbfe0ff, boltY: 0xfff27a,
    red: 0xff4a4a, redW: 0xffb0a0, holy: 0xfff0a0, heal: 0x8cffb0, violet: 0xd0a0ff, orange: 0xffa040,
  };
  const R = {};

  // 影縫い（シエル）: 影から踏み込み、紫黒の十字の斬撃。相手の足もとに影の針が刺さる
  R.kagenui = {
    cast(c) {
      ring(c.Af, C.shadowDeep, 1.1, 0.45, { add: false, a0: 0.7 });
      burst(c.Af.clone().add(V(0, 0.5, 0)), 10, { tex: TEX.smoke, color: C.shadowDeep, size: 0.7, speed: 1.6, life: 0.6, add: false, up: 0.8, shrink: 1.4 });
      line(c.A, c.B, C.shadow, 0.5, 0.25, c.ang(c.A, c.B), { thin: 0 });
      return { mode: 'delay', t: 0.12 };
    },
    hit(c) {
      const a = c.ang(c.A, c.B);
      slash(c.B, C.shadow, 2.3, a + 0.6, { life: 0.32 });
      slash(c.B, C.shadow, 2.3, a - 0.6, { life: 0.32, flip: true, delay: 0.07 });
      for (let i = 0; i < 6; i++) {
        const r = rand(0.35, 0.8), q = (i / 6) * Math.PI * 2;
        const base = c.Bf.clone().add(V(Math.cos(q) * r, 0, Math.sin(q) * r));
        spr({ tex: TEX.shard(), pos: base.clone().add(V(0, 0.35, 0)), color: C.shadow, s0: [0.22, 0.9], s1: [0.18, 0.7], life: 0.7, delay: 0.1 + i * 0.03, a0: 1, rot: Math.PI + rand(-0.4, 0.4) });
      }
      flat({ tex: TEX.disc(), pos: c.Bf.clone().add(V(0, 0.03, 0)), color: C.shadowDeep, s0: [1.8, 1.8], s1: [2.2, 2.2], life: 0.8, add: false, a0: 0.55 });
      glow(c.B, C.shadow, 2.2, 0.35);
      c.flash(c.B, C.shadow, 3.4, 0.4);
    },
  };
  // 疾風斬り: 緑の風の線とともに踏み込み、風の三日月
  R.shippu = {
    cast(c) {
      const a = c.ang(c.A, c.B);
      for (let i = 0; i < 5; i++) {
        const off = V(rand(-0.25, 0.25), rand(-0.35, 0.35), rand(-0.2, 0.2));
        line(c.A.clone().add(off), c.B.clone().add(off), i % 2 ? C.wind : C.windW, 0.12, 0.3, a, { delay: i * 0.02, from: 0.4, to: 1.2 });
      }
      return { mode: 'delay', t: 0.1 };
    },
    hit(c) {
      const a = c.ang(c.A, c.B);
      slash(c.B, C.wind, 2.1, a, { life: 0.22, a0: 0.7 });
      burst(c.B, 10, { tex: TEX.feather, color: [C.wind, C.windW], size: 0.32, speed: 3.2, life: 0.6, up: 0.4, spin: 8, shrink: 0.6 });
      spr({ tex: TEX.swirl(), pos: c.B, color: C.wind, s0: [0.8, 0.8], s1: [2, 2], life: 0.4, rotV: 9, a0: 0.8 });
      c.flash(c.B, C.wind, 1.5, 0.25);
    },
  };
  // 回転斬り: 技を出した人のまわりを、青白い三日月がぐるりと回る
  R.kaiten = {
    cast(c) {
      const ctr = c.Af.clone().add(V(0, 0.7, 0));
      ring(c.Af, C.steelB, 1.7, 0.45);
      ring(c.Af, C.steel, 1.2, 0.35, { delay: 0.08 });
      for (let i = 0; i < 6; i++) {
        const q0 = (i / 6) * Math.PI * 2;
        spr({ tex: TEX.crescent(), pos: ctr.clone(), color: i % 2 ? C.steel : C.steelB, size: [1.4, 1.6], life: 0.42, delay: i * 0.035,
          fn: (p, k) => { const q = q0 + k * Math.PI * 2.2; p.obj.position.set(ctr.x + Math.cos(q) * 1.5, ctr.y + Math.sin(q) * 0.15, ctr.z + Math.sin(q) * 1.5); p.mat.rotation = -q + Math.PI / 2; } });
      }
      return { mode: 'delay', t: 0.16 };
    },
    hit(c) { burst(c.B, 6, { color: C.steel, size: 0.3, speed: 3, life: 0.35 }); glow(c.B, C.steelB, 1.2, 0.25); },
  };
  // 大地割り: 地面を叩き、ひびと岩が飛び、土の波が広がる
  R.daichi = {
    cast(c) {
      const at = c.Bf;
      for (let i = 0; i < 7; i++) flat({ tex: TEX.crack(), pos: at.clone().add(V(0, 0.05, 0)), color: 0x1a0c04, add: false, anchor: true, yaw: (i / 7) * Math.PI * 2 + rand(-0.2, 0.2), s0: [0.2, 0.35], s1: [rand(1.8, 2.8), 0.4], life: 1.1, a0: 0.9, ease: 'out', fn: (p, k) => { p.mat.opacity = k < 0.7 ? 0.9 : 0.9 * (1 - (k - 0.7) / 0.3); } });
      ring(at, C.earth, 2.8, 0.55);
      ring(at, 0xffe0a0, 1.8, 0.4, { delay: 0.06 });
      burst(at.clone().add(V(0, 0.2, 0)), 16, { tex: TEX.rock, color: [C.rockC, 0x6a5240, 0xc8a880], size: 0.26, speed: 4.5, upK: 1.6, up: 0.7, grav: 14, drag: 0.4, life: 0.9, add: false, shrink: 1 });
      burst(at.clone().add(V(0, 0.3, 0)), 8, { tex: TEX.smoke, color: 0xb89a7a, size: 0.9, speed: 1.8, life: 0.8, add: false, up: 0.4, shrink: 1.6 });
      glow(at.clone().add(V(0, 0.4, 0)), C.earth, 3.2, 0.35);
      c.flash(at.clone().add(V(0, 0.8, 0)), C.earth, 6, 0.5, 9);
      c.shake && c.shake(0.25);
      return { mode: 'now' };
    },
    hit(c) { burst(c.B, 5, { tex: TEX.rock, color: C.rockC, size: 0.2, speed: 2.5, grav: 10, life: 0.5, add: false, shrink: 1 }); },
  };
  // 鉄壁: 金の六角形の結界が立ち上がり、輪が広がる
  R.teppeki = {
    cast(c) {
      const ctr = c.Af.clone().add(V(0, 0.9, 0));
      spr({ tex: TEX.hex(), pos: ctr, color: C.gold, s0: [0.6, 0.6], s1: [2.4, 2.4], life: 0.9, a0: 0.95, ease: 'out' });
      spr({ tex: TEX.hex(), pos: ctr, color: C.goldW, s0: [0.4, 0.4], s1: [1.9, 1.9], life: 0.7, a0: 0.7, delay: 0.08 });
      ring(c.Af, C.gold, 2.6, 0.7);
      ring(c.Af, C.gold, 1.6, 0.6, { delay: 0.15, tex: TEX.hex, rotV: 1.5 });
      burst(ctr, 14, { color: C.goldW, size: 0.22, speed: 2.4, life: 0.7, up: 1 });
      for (const q of c.allies || []) { spr({ tex: TEX.hex(), pos: q.clone().add(V(0, 0.9, 0)), color: C.gold, s0: [0.3, 0.3], s1: [1.3, 1.3], life: 0.6, delay: 0.2, a0: 0.7 }); }
      c.flash(ctr, C.gold, 3.5, 0.6, 8);
      return { mode: 'now' };
    },
    hit() { },
  };
  // 氷華の一閃（アイリス）: 冷たい三日月の一閃のあと、相手の足もとに氷の花が咲く。仲間は赤い光で奮い立つ
  R.hyouka = {
    cast(c) {
      burst(c.A, 8, { tex: TEX.flake, color: C.iceW, size: 0.25, speed: 1.4, life: 0.6, spin: 4 });
      return { mode: 'delay', t: 0.1 };
    },
    hit(c) {
      const a = c.ang(c.A, c.B);
      slash(c.B, C.ice, 2.6, a, { life: 0.34 });
      for (let i = 0; i < 6; i++) {
        const q = (i / 6) * Math.PI * 2;
        spr({ tex: TEX.shard(), pos: c.B.clone(), color: i % 2 ? C.ice : C.iceW, center: [0.5, 0], s0: [0.2, 0.2], s1: [0.38, 1.25], life: 0.75, delay: 0.08, rot: q, a0: 1, ease: 'out', fn: (p, k) => { p.mat.opacity = k < 0.6 ? 1 : (1 - k) / 0.4; } });
      }
      spr({ tex: TEX.flake(), pos: c.B, color: C.iceW, s0: [0.4, 0.4], s1: [1.1, 1.1], life: 0.7, rotV: 2, delay: 0.08 });
      flat({ tex: TEX.disc(), pos: c.Bf.clone().add(V(0, 0.03, 0)), color: C.ice, s0: [0.5, 0.5], s1: [2.2, 2.2], life: 0.9, a0: 0.6 });
      burst(c.B, 12, { tex: TEX.flake, color: [C.ice, C.iceW], size: 0.2, speed: 2, life: 1, up: 0.9, grav: -0.5, spin: 3, delay: 0.1 });
      for (const q of c.allies || []) burst(q.clone().add(V(0, 0.8, 0)), 5, { color: [0xff7a5a, C.goldW], size: 0.2, speed: 1.2, life: 0.7, lift: 1.2, up: 1, delay: 0.3 });
      c.flash(c.B, C.ice, 3.8, 0.45);
    },
  };
  /** 第103版: 投げる前に、手もとで炎がふくらむ（c.toss = 手を離れる時刻） */
  function gather(c, col, core, size) {
    if (!c.toss) return;
    const d = c.Bf.clone().sub(c.Af).setY(0).normalize(), p = c.A.clone().add(d.multiplyScalar(0.55)).add(V(0, 0.42, 0)), T = c.toss;
    spr({ tex: TEX.glow(), pos: p, color: col, s0: [0.15, 0.15], s1: [size, size], life: T, a0: 0.95, fn: (q, k) => { q.mat.opacity = 0.95 * Math.min(1, k * 5) * (0.85 + 0.15 * Math.sin(k * 40)); } });
    spr({ tex: TEX.glow(), pos: p.clone(), color: core, add: core !== C.ashDark, s0: [0.08, 0.08], s1: [size * 0.5, size * 0.5], life: T, a0: 1, fn: (q) => { q.mat.opacity = 1; } });
    for (let i = 0; i < 8; i++) { const a = rand(0, 6.28), f = V(Math.cos(a) * 0.7, Math.sin(a) * 0.7, 0); spr({ tex: TEX.spark(), pos: p.clone().add(f), color: col, size: [0.2, 0.2], life: T * 0.5, delay: i * T * 0.06, vel: f.multiplyScalar(-1.8 / T), a0: 0.9 }); }
  }
  // 第113版: 詠唱の見た目。ring 陣の光・dark 陣の下の濃い色・col 手もとの光・core 手もとの芯・mote 立ちのぼる粒・size 陣の大きさ・rim 陣のふち（s = 何節目か 0〜2・hh = 高さ）・palm 手もと
  const lay = (tex, v, col, w, h, add, o, life) => spr({ tex, pos: v, center: [0.5, 0], color: col, add, s0: [w * 0.7, h * 0.35], s1: [w, h], life: life || 0.42, a0: 1, order: o, fn: (q, u) => { q.mat.opacity = u < 0.6 ? 1 : (1 - u) / 0.4; } });
  const flames = (c0, c1, c2) => (v, hh) => { lay(TEX.flame(), v, c0, 0.34, hh, false, 6); lay(TEX.flame(), v, c1, 0.24, hh * 0.72, false, 7); lay(TEX.flame(), v, c2, 0.13, hh * 0.4, false, 8); };
  const tongues = (col, pale, ink) => (h, b) => {
    const w = rand(0.16, 0.3) * b, v = Math.random();
    spr({ tex: TEX.shard(), pos: h.clone().add(V(rand(-0.16, 0.16) * b, 0.02, 0)), center: [0.5, 0.1], color: v < 0.55 ? col : v < 0.75 ? pale : ink, add: v < 0.75, s0: [w * 1.5, 0.35 * b], s1: [w * 0.3, rand(0.7, 1.25) * b], life: rand(0.22, 0.38), vel: V(rand(-0.25, 0.25), rand(0.5, 1.1), 0), order: 9, a0: 1 });
  };
  const arcs = (col) => (h, b) => { if (Math.random() < 0.5) spr({ tex: TEX.bolt(Math.floor(rand(0, 3))), pos: h.clone(), center: [0.5, 0], color: Math.random() < 0.4 ? 0xffffff : col, s0: [0.16, rand(0.5, 1) * b], s1: [0.1, rand(0.6, 1.1) * b], rot: rand(0, 6.28), life: rand(0.06, 0.14), order: 9, a0: 1 }); };
  const drift = (tex, cols, size, spin) => (h, b) => { if (Math.random() < 0.7) { const a = rand(0, 6.28), r = rand(0.5, 1) * b, d = V(Math.cos(a) * r, Math.sin(a) * r, 0); spr({ tex: tex(), pos: h.clone().add(d), color: cols[Math.floor(rand(0, cols.length))], add: false, s0: [size[0] || size, size[1] || size], s1: [(size[0] || size) * 0.6, (size[1] || size) * 0.6], rot: a, rotV: spin, life: 0.42, vel: V(-d.x * 2 - d.y * 1.4, -d.y * 2 + d.x * 1.4, 0), order: 9, a0: 1, a1: 0.5 }); } };
  const TH = {
    kaijin: { ring: 0x7a2cff, dark: C.ashDark, col: C.ash, core: C.ashDark, mote: [C.ash, 0x9a9aa4, 0xd8b8ff], size: 1, rim: flames(0x3a0f78, 0x8a3cff, 0xe9d2ff), palm: tongues(C.ash, 0xe8c8ff, 0x12001e) },
    kaen: { kind: 'fire', orb: 0.75, ring: 0xff4a12, dark: 0x3a0c02, col: C.fire, core: 0xfff0b8, mote: [C.ember, C.fire, 0xffe080], size: 0.82, rim: flames(0x9a2006, 0xff7a1e, 0xffe49a), palm: tongues(C.ember, 0xffe080, 0xd83a08) },
    raigeki: { kind: 'bolt', orb: 0.42, ring: 0x3a9cff, dark: 0x08183e, col: 0x6ab8ff, core: 0xffffff, mote: [C.bolt, C.boltY, 0xffffff], size: 0.86, palm: arcs(0x8ccbff),
      rim: (v, hh, s) => { if (Math.random() < 0.45) spr({ tex: TEX.bolt(Math.floor(rand(0, 3))), pos: v, center: [0.5, 0], color: Math.random() < 0.3 ? C.boltY : 0x9ad4ff, s0: [0.3, hh * 2.6], s1: [0.2, hh * (2.4 + s)], life: rand(0.08, 0.16), order: 7, a0: 1 }); } },
    iyashi: { kind: 'holy', ring: 0x3cc878, dark: 0x0c3a22, col: C.heal, core: 0xfffbd0, mote: [C.heal, C.holy, 0xffffff], size: 0.95, palm: drift(TEX.leaf, [0x6fe08a, 0xffd860, 0xb8f07a], 0.26, 2), orb: 0.5, ring2: 0xffc23c,
      rim: (v, hh, s) => { const g = Math.random(); if (g < 0.4) spr({ tex: TEX.leaf(), pos: v.clone().add(V(0, 0.1, 0)), color: g < 0.25 ? 0x5fd67c : 0xb4ec70, add: false, s0: [0.27, 0.21], s1: [0.22, 0.17], rot: rand(0, 6.28), rotV: rand(-2.5, 2.5), life: rand(0.9, 1.3), vel: V(rand(-0.35, 0.35), 0.9 + s * 0.35, 0), order: 7, a0: 1 }); else if (g < 0.8) spr({ tex: TEX.spark(), pos: v.clone().add(V(0, 0.1, 0)), color: 0xffcf4a, s0: [0.24, 0.24], s1: [0.12, 0.12], life: rand(0.8, 1.2), vel: V(0, 1 + hh + s * 0.3, 0), order: 7, a0: 1 }); } },
    seiken: { kind: 'cross', rate: 0.42, ring: 0xffb428, dark: 0x4a2a04, col: C.gold, core: 0xffffff, mote: [C.gold, C.goldW, 0xffffff], size: 0.86, palm: drift(TEX.cross, [0xffd860, 0xfff6cc], 0.42, 0), orb: 0.5,
      rim: (v, hh, s) => { if (Math.random() < 0.5) spr({ tex: TEX.streak(), pos: v.clone().add(V(0, hh * 1.2, 0)), color: Math.random() < 0.6 ? 0xffc23c : 0xfff4c8, s0: [hh * 2, 0.3], s1: [hh * 4.4, 0.42], rot: Math.PI / 2, life: 0.55, fadeIn: 0.06, order: 7, a0: 1 }); void s; } },
    kokurai: { kind: 'bolt', orb: 0.62, ring: 0x8a2cff, dark: 0x120020, col: C.ash, core: C.ashDark, mote: [C.ash, 0xf4e8ff, 0x7a5cff], size: 1.2, palm: (h, b) => { tongues(C.ash, 0xf4e8ff, 0x12001e)(h, b); arcs(0xd8b0ff)(h, b * 1.2); },
      rim: (v, hh, s) => { flames(0x2a0a5c, 0x7a34f0, 0xe4d0ff)(v, hh); if (s && Math.random() < 0.1 * s) spr({ tex: TEX.bolt(Math.floor(rand(0, 3))), pos: v, center: [0.5, 0], color: 0xe8d4ff, s0: [0.45, 2.4 + s], s1: [0.25, 2.4 + s], life: 0.14, order: 8, a0: 1 }); } },
  };
  const themeOf = (tech) => TH[tech] || TH.kaijin;
  /** 詠唱: 足もとに魔法陣、手もとに育つ光、まわりから吸いこまれる粒。hand() = いまの手の場所、on() = まだ唱えているか */
  function chant(tech, c, dur, hand, on) {
    const M = themeOf(tech), Z = M.size, at = c.Af.clone().add(V(0, 0.05, 0)), life = dur + 0.35, in0 = Math.min(0.35, dur * 0.22);
    // 出る → 回る → 唱え終わりに光って広がり、消える
    const wheel = (tex, size, rot, add, a, dl, col) => flat({ tex, pos: at, color: col || (add ? M.ring : M.dark), add, size: [size, size], life, rotV: rot, order: add ? 5 : 4, fn: (p) => {
      if (!on() && p.age < dur - 0.15) p.age = dur;
      const t = p.age - dl, i = Math.max(0, Math.min(1, t / in0)), o = Math.max(0, Math.min(1, (p.age - dur) / 0.35)), e = 1 - Math.pow(1 - i, 3);
      const z = size * e * (1 + o * 0.45); p.obj.scale.set(z || 0.001, z || 0.001, 1); p.mat.opacity = a * i * (1 - o) * (0.82 + 0.18 * Math.sin(p.age * 9)) * (1 + 0.5 * Math.max(0, 1 - Math.abs(p.age - dur) / 0.12));
    } });
    wheel(TEX.disc(), 3.6 * Z, 0, false, 0.75, 0);
    wheel(TEX.circle(false, M.kind), 3.5 * Z, 0.9, true, 1, 0); wheel(TEX.circle(true, M.kind), 2.4 * Z, -1.5, true, 0.85, 0.1, M.ring2);
    // 手もとの光（芯とふち）
    const big = (p) => 0.25 + 0.75 * Math.min(1, p.age / dur), quit = (p) => { if (!on() && p.age < p.life - 0.02) p.age = p.life; };
    const orb = (color, k, add, up) => spr({ tex: TEX.glow(), pos: hand(), color, add, life: dur + 0.05, order: add ? 8 : 9, fn: (p) => { const z = k * (M.orb || 1) * big(p) * (1 + 0.08 * Math.sin(p.age * 31)); p.obj.position.copy(hand()).add(V(0, up * big(p), 0)); p.obj.scale.set(z, z, 1); p.mat.opacity = Math.min(1, p.age * 6); quit(p); } });
    orb(M.kind ? M.ring : M.col, 1.5 * Z, true, 0.2); const core = orb(M.core, (M.core === M.dark ? 0.7 : 0.26) * Z, false, 0.2); let n = 0, m = 0;
    if (core) { const f0 = core.fn; core.fn = (p, k, dt) => {
      f0(p); if (!on()) return; const b = big(p), h = hand();
      for (n += dt * (16 + 22 * b); n > 1; n--) M.palm(h, b);
      for (m += dt * 26; m > 1; m--) {                                         // 陣のふちから立ちのぼる粒と、手へ吸いこまれる光
        const a = rand(0, 6.28), e = V(Math.cos(a) * 1.65 * Z, 0.05, Math.sin(a) * 1.65 * Z);
        spr({ tex: TEX.px(), pos: at.clone().add(e), color: M.mote[Math.floor(rand(0, 3))], size: [0.085, 0.085], life: rand(0.8, 1.3), vel: V(-e.z * 0.5, rand(1.2, 2.4), e.x * 0.5), a0: 1 });
        if (Math.random() < 0.55) { const from = h.clone().add(V(rand(-1.3, 1.3), rand(-0.7, 1.1), 0)); spr({ tex: TEX.spark(), pos: from, color: M.col, s0: [0.2, 0.2], s1: [0.07, 0.07], life: 0.36, vel: h.clone().sub(from).multiplyScalar(2.5), drag: 0.01, a0: 0.9, a1: 0.7 }); }
      }
    }; }
    const puffs = Math.max(2, Math.round(dur * 2.1));
    for (let i = 0; i < puffs; i++) c.later(i * dur / puffs, () => { if (on()) ring(at, M.col, 1.7 * Z, 0.7, { a0: 0.45, from: 0.9 }); });
    // 陣のふち: 一節ごとに、外の輪へ広がる
    let fl = 0; flat({ tex: TEX.disc(), pos: at, color: M.dark, add: false, size: [0.01, 0.01], life: dur, order: 1, fn: (p, k) => {
      p.mat.opacity = 0; if (!on() && p.age < dur - 0.15) { p.age = p.life; return; }
      const stage = Math.min(2, Math.floor(k * 3)), dt = Math.min(0.05, p.age - (p.last || 0)); p.last = p.age;
      for (fl += dt * (26 + stage * 22) * (M.rate || 1); fl > 1; fl--) {
        const a = rand(0, 6.28), r0 = [0.95, 1.35, 1.75][Math.random() < 0.65 ? stage : Math.floor(rand(0, stage + 0.99))] * Z, hh = rand(0.32, 0.55) * (1 + stage * 0.35);
        M.rim(at.clone().add(V(Math.cos(a) * r0, 0, Math.sin(a) * r0)), hh, stage);
      }
    } });
    for (let i = 0; i < Math.floor(dur / 0.4); i++) c.later(i * 0.4, () => { if (on()) c.flash(hand(), M.kind ? M.ring : M.col, (1.2 + i * 0.5) * (M.kind ? 0.7 : 1), 0.5, 7); });
  }
  // 灰燼（ヴァレン）: 黒い炎の玉が飛び、着いた所で紫黒の炎が噴き上がり、灰が舞い上がる
  R.kaijin = {
    cast(c) {
      burst(c.A, 8, { tex: TEX.smoke, color: C.ashDark, size: 0.5, speed: 1, life: 0.5, add: false, shrink: 1.4 });
      gather(c, C.ash, C.ashDark, 1.1);
      const s = c.launch({ kind: 'orb', color: C.ash, core: C.ashDark, size: 0.85, speed: 7, trail: 6 }, () => R.kaijin.boom(c));
      return { mode: 'delay', t: s ? s.dur : 0 };
    },
    boom(c) {
      const at = c.Bf;
      // 黒い炎の舌（紫に光る炎と、黒いもや）。オレンジの炎の絵に色をかけると赤くなるので、形から描く
      for (let i = 0; i < 14; i++) {
        const q = rand(0, 6.28), r = rand(0, 1.3);
        const base = at.clone().add(V(Math.cos(q) * r, 0.1, Math.sin(q) * r));
        const hgt = rand(1.2, 2.6) * (1 - r / 2.2);
        spr({ tex: TEX.shard(), pos: base, center: [0.5, 0], color: i % 3 ? C.ash : 0xe0b0ff, s0: [0.35, 0.3], s1: [0.6, hgt], life: rand(0.5, 0.8), delay: i * 0.025, ease: 'out', a0: 1, fn: (p, k) => { p.mat.opacity = k < 0.5 ? 1 : (1 - k) * 2; } });
      }
      for (let i = 0; i < 6; i++) spr({ tex: TEX.shard(), pos: at.clone().add(V(rand(-0.8, 0.8), 0.1, rand(-0.8, 0.8))), center: [0.5, 0], color: 0x12001e, add: false, s0: [0.5, 0.4], s1: [0.9, rand(1.4, 2.2)], life: 0.7, delay: 0.05 + i * 0.03, a0: 0.8 });
      flat({ tex: TEX.disc(), pos: at.clone().add(V(0, 0.03, 0)), color: C.ashDark, s0: [1.2, 1.2], s1: [3.6, 3.6], life: 1.2, add: false, a0: 0.75 });
      ring(at, 0x7a2cff, 2.8, 0.6, { a0: 0.55 });
      for (let i = 0; i < 7; i++) spr({ tex: TEX.smoke(), pos: at.clone().add(V(rand(-1.2, 1.2), 0.3, rand(-1.2, 1.2))), color: i % 2 ? C.ashDark : 0x4a1a6a, add: false, s0: [0.5, 0.7], s1: [1.1, 2.2], life: 0.9, vel: V(0, 2.2, 0), delay: i * 0.04, a0: 0.85 });
      burst(at.clone().add(V(0, 0.4, 0)), 24, { tex: TEX.px, color: [0x8a8a92, 0x5a5a62, C.ash, 0xd0d0d8], size: 0.1, speed: 2.2, lift: 1.4, up: 0.6, grav: -0.6, drag: 1, life: 1.6, shrink: 1, jitter: 0.4 });
      glow(at.clone().add(V(0, 0.6, 0)), 0x7a2cff, 3, 0.4);
      c.flash(at.clone().add(V(0, 1, 0)), C.ash, 2.6, 0.9, 9);
      // 詠唱つき: 黒い火柱が立ちのぼり、遅れて灰が降る
      for (let i = 0; i < 16; i++) { const x = rand(-0.55, 0.55), v = i % 4; spr({ tex: TEX.shard(), pos: at.clone().add(V(x, 0.05, rand(-0.3, 0.3))), center: [0.5, 0], color: v === 0 ? 0x12001e : v === 1 ? 0x9a58ff : v === 2 ? 0x5a1cc8 : 0x3a0a78, add: v === 1, s0: [0.7, 0.6], s1: [0.35, rand(3.4, 5) * (1 - Math.abs(x) * 0.7)], life: rand(0.55, 0.85), delay: i * 0.022, a0: 1, fn: (p, k) => { p.mat.opacity = k < 0.55 ? 1 : (1 - k) / 0.45; } }); }
      
      for (let i = 0; i < 40; i++) spr({ tex: TEX.px(), pos: at.clone().add(V(rand(-2.6, 2.6), rand(2.2, 4), rand(-1.6, 1.6))), color: [0x8a8a92, 0x6a6a72, 0xc8b0e0][i % 3], add: false, size: [0.09, 0.09], life: rand(1, 1.8), delay: 0.35 + rand(0, 0.6), vel: V(rand(-0.3, 0.3), rand(-1.6, -0.9), 0), drag: 0.01, a0: 0.95 });
    },
    hit(c) { burst(c.B, 6, { tex: TEX.px, color: [0x8a8a92, C.ash], size: 0.12, speed: 1.5, lift: 1, life: 0.8, shrink: 1 }); },
  };
  // 火球: 燃える球が飛んで、オレンジの爆発と火の粉
  R.kaen = {
    cast(c) {
      gather(c, C.fire, 0xffe080, 1);
      const s = c.launch({ kind: 'fire', big: true }, () => R.kaen.boom(c));
      return { mode: 'delay', t: s ? s.dur : 0 };
    },
    boom(c) {
      const at = c.Bf;
      c.sheet('magic_blast', at, false);
      ring(at, C.ember, 2.8, 0.5);
      flat({ tex: TEX.disc(), pos: at.clone().add(V(0, 0.03, 0)), color: 0x1a0800, add: false, s0: [1.6, 1.6], s1: [2.4, 2.4], life: 1.4, a0: 0.5 });
      burst(at.clone().add(V(0, 0.5, 0)), 22, { tex: TEX.spark, color: [C.ember, C.fire, 0xffe080], size: 0.22, speed: 5, up: 0.7, grav: 6, drag: 1, life: 0.9 });
      glow(at.clone().add(V(0, 0.6, 0)), C.fire, 4.4, 0.45);
      c.flash(at.clone().add(V(0, 1.2, 0)), 0xffb070, 8, 0.75, 11);
    },
    hit(c) { burst(c.B, 5, { color: C.ember, size: 0.2, speed: 2.4, life: 0.4 }); },
  };
  // 雷撃: 手に電気がたまり、空から稲妻が落ちる
  R.raigeki = {
    cast(c) {
      const hand = c.A.clone().add(V(0, 0.95, 0));   // 第103版: 上げた手
      burst(hand, 10, { tex: TEX.spark, color: [C.bolt, C.boltY], size: 0.2, speed: 1.6, life: 0.3 });
      glow(hand, C.bolt, 1, 0.3);
      return { mode: 'delay', t: 0.2 };
    },
    hit(c) {
      const top = c.Bf.clone().add(V(0, 7, 0)), mid = c.Bf.clone().add(V(0, 3.5, 0));
      for (let i = 0; i < 3; i++) spr({ tex: TEX.bolt(i), pos: mid.clone().add(V(rand(-0.08, 0.08), 0, 0)), color: i ? C.bolt : 0xffffff, s0: [i ? 0.55 : 0.4, 7], s1: [i ? 0.35 : 0.25, 7], life: 0.32, delay: i * 0.05, a0: 1, ease: 'lin', fn: (p, k) => { p.mat.opacity = (Math.floor(k * 10) % 2 ? 0.45 : 1) * (1 - k); } });
      void top;
      c.sheet('magic_thunder', c.Bf, false);
      ring(c.Bf, C.bolt, 1.8, 0.4);
      burst(c.B, 14, { tex: TEX.spark, color: [C.bolt, C.boltY, 0xffffff], size: 0.24, speed: 4.5, life: 0.4, up: 0.6 });
      glow(c.B, C.boltY, 3, 0.3);
      c.flash(c.B.clone().add(V(0, 1, 0)), 0xd8ecff, 7, 0.4, 9);
    },
  };
  // 狙い撃ち: 弓に金の光がたまり、金の光の尾を引く矢。相手に照準の輪
  R.nerai = {
    cast(c) {
      glow(c.A, C.gold, 0.9, 0.3, { from: 1.4 });
      spr({ tex: TEX.ring(), pos: c.B, color: C.gold, s0: [2.2, 2.2], s1: [0.8, 0.8], life: 0.35, a0: 0.9, ease: 'out' });
      spr({ tex: TEX.cross(), pos: c.B, color: C.gold, s0: [1.6, 1.6], s1: [0.9, 0.9], life: 0.35, a0: 0.8 });
      return { mode: 'shot', shot: { kind: 'arrow', tint: C.gold, speed: 26, trail: { color: C.gold, w: 0.18 } }, gap: 0, delay: 0.14 };
    },
    hit(c) {
      line(c.B.clone().lerp(c.A, 0.4), c.B.clone().lerp(c.A, -0.35), C.goldW, 0.28, 0.3, c.ang(c.A, c.B), { thin: 0 });
      burst(c.B, 10, { color: [C.gold, C.goldW], size: 0.24, speed: 3.6, life: 0.4 });
      glow(c.B, C.gold, 1.8, 0.3);
      c.flash(c.B, C.gold, 3, 0.35);
    },
  };
  // 雨矢: 空へ矢を放ち、敵の上から矢が雨のように降る
  R.ame = {
    cast(c) {
      for (let i = 0; i < 4; i++) spr({ tex: TEX.streak(), pos: c.A.clone().add(V(rand(-0.2, 0.2), 1 + i * 0.4, 0)), color: C.steel, s0: [0.15, 0.5], s1: [0.1, 1.2], life: 0.3, vel: V(0, 12, 0), delay: i * 0.04, rot: Math.PI / 2 });
      return { mode: 'shot', shot: { kind: 'arrow', fromSky: true, speed: 16, tint: 0xd8f0ff, streak: { color: C.steelB, w: 0.12 } }, gap: 0.09, delay: 0.25 };
    },
    hit(c) { burst(c.Bf.clone().add(V(0, 0.2, 0)), 5, { tex: TEX.px, color: 0xcfc0a0, size: 0.1, speed: 1.6, up: 0.9, grav: 6, life: 0.4, shrink: 1, add: false }); glow(c.B, C.steel, 0.9, 0.2); },
  };
  // 赤羽の連射（カリナ）: 赤い光をまとった矢が続けざまに飛び、赤い羽根が散る
  R.akabane = {
    cast(c) {
      burst(c.A, 6, { tex: TEX.feather, color: C.red, size: 0.3, speed: 1.4, life: 0.6, spin: 6, shrink: 0.8 });
      return { mode: 'shot', shot: { kind: 'arrow', tint: 0xff6a5a, speed: 20, trail: { color: C.red, w: 0.14 } }, gap: 0.11 };
    },
    hit(c) {
      burst(c.B, 6, { tex: TEX.feather, color: [C.red, C.redW, 0xc02020], size: 0.32, speed: 2.4, life: 0.8, grav: 1.5, spin: 8, shrink: 0.7 });
      glow(c.B, C.red, 1.4, 0.25);
      c.flash(c.B, C.red, 2.2, 0.25);
    },
  };
  // 聖なる槌: 光の槌が空から振り下ろされ、金の十字の光
  R.seiken = {
    cast(c) {
      const top = c.B.clone().add(V(0, 3.2, 0));
      spr({ tex: TEX.glow(), pos: top, color: C.gold, size: [2.4, 2.4], life: 0.28, a0: 0.6, fn: (p, k) => { p.obj.position.y = top.y - (top.y - c.B.y - 0.9) * k * k; } });
      spr({ tex: TEX.hammer(), pos: top, color: 0xffc23a, add: false, center: [0.5, 0.15], s0: [1.4, 1.6], s1: [1.6, 1.85], life: 0.28, a0: 0.95, ease: 'in', fadeIn: 0.06,
        fn: (p, k) => { p.obj.position.y = top.y - (top.y - c.B.y - 0.5) * k * k; p.mat.rotation = 0.9 * (1 - k); p.mat.opacity = 0.95; } });
      glow(top, C.holy, 1.6, 0.3);
      return { mode: 'delay', t: 0.27 };
    },
    hit(c) {
      spr({ tex: TEX.cross(), pos: c.B, color: C.holy, s0: [1, 1], s1: [3.2, 3.2], life: 0.5, a0: 1 });
      spr({ tex: TEX.hammer(), pos: c.B.clone().add(V(0, 0.5, 0)), color: 0xffc23a, add: false, center: [0.5, 0.15], size: [1.6, 1.85], life: 0.3, a0: 0.95 });
      ring(c.Bf, C.gold, 2.2, 0.5);
      burst(c.B, 12, { color: [C.holy, 0xffffff], size: 0.24, speed: 3.4, life: 0.5, up: 0.8 });
      c.flash(c.B, C.holy, 5, 0.5, 8);
      c.shake && c.shake(0.15);
    },
  };
  // 癒しの光: 地面に緑の輪が広がり、光の粒が仲間から立ちのぼる
  R.iyashi = {
    cast(c) {
      ring(c.Af, 0x35b868, 3, 0.9);
      ring(c.Af, 0xc89a30, 2, 0.8, { delay: 0.12 });
      flat({ tex: TEX.disc(), pos: c.Af.clone().add(V(0, 0.03, 0)), color: 0x1c7a42, s0: [1, 1], s1: [5, 5], life: 1, a0: 0.16 });
      for (const q of c.allies || []) {
        // 仲間ひとりずつに、緑の光の柱が立つ
        spr({ tex: TEX.streak(), pos: q.clone().add(V(0, 1, 0)), color: 0x2c9a56, center: [0.5, 0.5], s0: [2.2, 0.16], s1: [2.4, 0.34], rot: Math.PI / 2, life: 0.9, delay: 0.05, fadeIn: 0.15, a0: 0.3, order: 3 });
        flat({ tex: TEX.ring(), pos: q.clone().add(V(0, 0.04, 0)), color: C.heal, s0: [0.4, 0.4], s1: [1.3, 1.3], life: 0.7, delay: 0.05 });
        for (let i = 0; i < 5; i++) spr({ tex: i % 2 ? TEX.cross() : TEX.spark(), pos: q.clone().add(V(rand(-0.4, 0.4), rand(0, 0.6), rand(-0.2, 0.2))), color: i % 2 ? C.holy : C.heal, size: [0.35, 0.35], life: 0.9, vel: V(0, 1.6, 0), delay: 0.1 + i * 0.08, a0: 1 });
      }
      c.flash(c.Af.clone().add(V(0, 1.6, 0)), 0x6fe098, 1.3, 0.8, 9);
      return { mode: 'now' };
    },
    hit() { },
  };
  // 乱れ突き: すばやい突きの線が、いろいろな角度で何本も走る
  R.midare = {
    cast(c) { glow(c.A, C.violet, 0.8, 0.2); return { mode: 'stagger', t: 0.05, gap: 0.09 }; },
    hit(c, e, i) {
      const a = c.ang(c.A, c.B) + rand(-0.7, 0.7);
      const dir = V(Math.cos(a), Math.sin(a), 0);
      const p = c.B.clone().add(V(rand(-0.25, 0.25), rand(-0.3, 0.3), 0));
      spr({ tex: TEX.streak(), pos: p, color: i % 2 ? C.violet : 0xffffff, s0: [0.3, 0.16], s1: [1.7, 0.05], life: 0.16, rot: a });
      void dir;
      burst(p, 4, { color: C.violet, size: 0.18, speed: 2.4, life: 0.25 });
    },
  };
  // 捨て身: 体ごとぶつかる。大きな衝撃の星と、放射の線
  R.sutemi = {
    cast(c) {
      burst(c.Af.clone().add(V(0, 0.2, 0)), 8, { tex: TEX.smoke, color: 0xc8b090, size: 0.6, speed: 2, life: 0.5, add: false, up: 0.3, shrink: 1.5 });
      return { mode: 'delay', t: 0.1 };
    },
    hit(c) {
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + rand(-0.15, 0.15); spr({ tex: TEX.streak(), pos: c.B.clone(), color: i % 2 ? C.orange : 0xffffff, center: [0, 0.5], s0: [0.4, 0.18], s1: [1.9, 0.06], life: 0.3, rot: a }); }
      spr({ tex: TEX.cross(), pos: c.B, color: C.orange, s0: [0.8, 0.8], s1: [2.6, 2.6], life: 0.3, rot: Math.PI / 4 });
      spr({ tex: TEX.ring(), pos: c.B, color: 0xffe0a0, s0: [0.4, 0.4], s1: [2.4, 2.4], life: 0.35 });
      glow(c.B, C.orange, 1.1, 0.2);
      c.flash(c.B, C.orange, 2, 0.3);
      c.shake && c.shake(0.18);
    },
  };
  // 連打: 小さな衝撃の星が、あちこちに続けて弾ける
  R.renda = {
    cast() { return { mode: 'stagger', t: 0.04, gap: 0.1 }; },
    hit(c, e, i) {
      const p = c.B.clone().add(V(rand(-0.35, 0.35), rand(-0.35, 0.35), 0.05));
      spr({ tex: TEX.cross(), pos: p, color: i % 2 ? 0xffe070 : C.orange, s0: [0.4, 0.4], s1: [1.3, 1.3], life: 0.2, rot: rand(0, 1.5) });
      spr({ tex: TEX.ring(), pos: p, color: 0xffffff, s0: [0.2, 0.2], s1: [1, 1], life: 0.2 });
      burst(p, 3, { color: 0xffe070, size: 0.16, speed: 2.4, life: 0.2 });
    },
  };
  // 貫き: 槍の光が相手を突き抜けて、うしろまで走る
  R.tsuranuki = {
    cast(c) { glow(c.A, C.goldW, 0.9, 0.2); return { mode: 'delay', t: 0.08 }; },
    hit(c) {
      const a = c.ang(c.A, c.B);
      const far = c.B.clone().add(c.B.clone().sub(c.A).setY(0).normalize().multiplyScalar(2.2));
      line(c.A, far, 0xffffff, 0.34, 0.28, c.ang(c.A, far), { thin: 0 });
      line(c.A, far, C.steelB, 0.7, 0.36, c.ang(c.A, far), { thin: 0.1, a0: 0.8 });
      for (let i = 0; i < 3; i++) spr({ tex: TEX.ring(), pos: c.B.clone().lerp(far, i * 0.3), color: C.steel, s0: [0.3, 0.6], s1: [0.6, 1.4], life: 0.3, delay: i * 0.04, rot: a });
      burst(far, 6, { color: C.steel, size: 0.2, speed: 2.5, life: 0.3 });
      c.flash(c.B, C.steel, 3, 0.3);
    },
  };
  // 旋風槍: 槍を振り回して、土ぼこりの竜巻が立つ
  R.senpu = {
    cast(c) {
      const base = c.Af;
      for (let i = 0; i < 4; i++) spr({ tex: TEX.swirl(), pos: base.clone().add(V(0, 0.3 + i * 0.45, 0)), color: i % 2 ? C.wind : 0xe8f0e0, s0: [1.2 + i * 0.5, 0.5 + i * 0.2], s1: [2 + i * 0.7, 0.8 + i * 0.25], life: 0.7, rotV: 14, delay: i * 0.04, a0: 0.85 });
      ring(base, 0xd8c8a8, 2.6, 0.6);
      burst(base.clone().add(V(0, 0.3, 0)), 12, { tex: TEX.smoke, color: 0xc8b8a0, size: 0.6, speed: 3, life: 0.6, add: false, up: 0.2, shrink: 1.5 });
      burst(base.clone().add(V(0, 0.8, 0)), 10, { tex: TEX.feather, color: C.wind, size: 0.26, speed: 3.6, life: 0.6, spin: 10, up: 0.5 });
      return { mode: 'delay', t: 0.15 };
    },
    hit(c) { burst(c.B, 5, { color: C.wind, size: 0.2, speed: 2.4, life: 0.3 }); },
  };

  // ---------- 第94版: 合成で生まれた上位スキル ----------
  // 影疾風・千影（シエル）: 影が敵から敵へ走り、紫と緑の斬撃が続けて交わる
  R.chikage = {
    cast(c) {
      ring(c.Af, C.shadowDeep, 1.8, 0.6, { add: false, a0: 0.8 });
      ring(c.Af, C.wind, 1.4, 0.4);
      burst(c.Af.clone().add(V(0, 0.5, 0)), 14, { tex: TEX.smoke, color: C.shadowDeep, size: 0.8, speed: 2.2, life: 0.7, add: false, up: 0.8, shrink: 1.4 });
      return { mode: 'stagger', t: 0.1, gap: 0.13 };
    },
    hit(c, e, i) {
      const a = c.ang(c.A, c.B) + (i % 2 ? 0.9 : -0.7) + rand(-0.2, 0.2);
      const d = V(Math.cos(i * 2.4), 0, Math.sin(i * 2.4)).multiplyScalar(1.7);
      const p = c.B.clone().add(d), q = c.B.clone().sub(d);
      line(p, q, i % 2 ? 0x2fae74 : 0x6a2ce0, 0.26, 0.3, c.ang(p, q), { thin: 0 });
      spr({ tex: TEX.smoke(), pos: p, color: C.shadowDeep, add: false, s0: [0.6, 1.2], s1: [0.9, 1.6], life: 0.35, a0: 0.8 });
      slash(c.B, 0x6a2ce0, 2.5, a, { life: 0.34, flip: i % 2 === 1 });
      slash(c.B, 0x3cc489, 1.5, a + 0.25, { life: 0.24, flip: i % 2 === 1, delay: 0.03 });
      burst(c.B, 6, { tex: TEX.feather, color: [C.shadow, C.wind], size: 0.26, speed: 3, life: 0.5, spin: 8, shrink: 0.6 });
      glow(c.B, C.shadowDeep, 1.5, 0.22);
      if (i === 4) c.flash(c.B, C.shadow, 2, 0.3);
    },
  };
  // 氷華城（アイリス）: 氷の柱が輪になって立ち上がり、しばらくして砕け散る
  R.hyokajo = {
    cast(c, e) {
      if (e.pulse) {
        const at = c.Bf;
        for (let i = 0; i < 18; i++) {
          const q = (i / 18) * Math.PI * 2, d = V(Math.cos(q), 0, Math.sin(q));
          spr({ tex: TEX.shard(), pos: at.clone().add(d.clone().multiplyScalar(1.5)).add(V(0, rand(0.4, 1.4), 0)), color: i % 2 ? 0x2f9cff : 0xa8e0ff, add: false, s0: [0.5, 1.3], s1: [0.2, 0.5], vel: d.multiplyScalar(rand(4, 6)), life: 0.55, rot: rand(0, 6), rotV: rand(-9, 9), a0: 1 });
        }
        ring(at, C.ice, 4, 0.6); ring(at, C.iceW, 3, 0.45, { delay: 0.06 });
        flat({ tex: TEX.disc(), pos: at.clone().add(V(0, 0.03, 0)), color: 0x2a78b8, s0: [2, 2], s1: [8, 8], life: 1.1, a0: 0.5 });
        burst(at.clone().add(V(0, 0.8, 0)), 26, { tex: TEX.flake, color: [C.ice, C.iceW], size: 0.26, speed: 5, life: 1, up: 0.5, spin: 5, drag: 1 });
        c.flash(at.clone().add(V(0, 1, 0)), 0x5ab4ff, 3, 0.5, 10);
        c.shake && c.shake(0.2);
        return { mode: 'delay', t: 0.12 };
      }
      const at = c.Af;
      for (let i = 0; i < 12; i++) {
        const q = (i / 12) * Math.PI * 2, h = i % 2 ? 1.5 : 2.2;
        spr({ tex: TEX.shard(), pos: at.clone().add(V(Math.cos(q) * 1.6, 0, Math.sin(q) * 1.6)), center: [0.5, 0], color: i % 2 ? 0x2f9cff : 0x9adcff, add: false, s0: [0.4, 0.1], s1: [0.6, h], life: 2.4, delay: i * 0.03, ease: 'out', a0: 0.85, fn: (p, k) => { p.obj.scale.y = h * Math.min(1, k * 8); p.mat.opacity = k < 0.85 ? 0.85 : 0.85 * (1 - k) / 0.15; } });
      }
      spr({ tex: TEX.hex(), pos: at.clone().add(V(0, 1, 0)), color: C.ice, s0: [0.8, 0.8], s1: [3.6, 3.6], life: 1, a0: 0.9, ease: 'out' });
      ring(at, C.ice, 3, 0.8);
      flat({ tex: TEX.disc(), pos: at.clone().add(V(0, 0.03, 0)), color: 0x2a78b8, s0: [1, 1], s1: [4.2, 4.2], life: 2.4, a0: 0.45 });
      for (const q of c.allies || []) spr({ tex: TEX.hex(), pos: q.clone().add(V(0, 0.9, 0)), color: C.iceW, s0: [0.3, 0.3], s1: [1.4, 1.4], life: 0.8, delay: 0.2, a0: 0.8 });
      c.flash(at.clone().add(V(0, 1, 0)), 0x5ab4ff, 2, 0.8, 8);
      return { mode: 'now' };
    },
    hit(c) { burst(c.B, 7, { tex: TEX.flake, color: [C.ice, C.iceW], size: 0.24, speed: 1.6, life: 0.9, up: 0.7, spin: 3 }); glow(c.B, C.ice, 1.6, 0.4); },
  };
  // 黒雷葬（ヴァレン）: 黒い炎が残り、その中へ紫の雷が落ち続ける
  R.kokurai = {
    cast(c, e) {
      if (!e.pulse) {
        burst(c.A, 10, { tex: TEX.smoke, color: C.ashDark, size: 0.6, speed: 1.2, life: 0.5, add: false, shrink: 1.4 });
        gather(c, C.ash, C.ashDark, 1.4);
        const s = c.launch({ kind: 'orb', color: C.ash, core: C.ashDark, size: 1.1, speed: 8, trail: 7 }, () => {
          R.kaijin.boom(c);
          flat({ tex: TEX.disc(), pos: c.Bf.clone().add(V(0, 0.03, 0)), color: C.ashDark, s0: [4, 4], s1: [5.4, 5.4], life: 3.6, add: false, a0: 0.8 });
          flat({ tex: TEX.ring(), pos: c.Bf.clone().add(V(0, 0.05, 0)), color: C.ash, s0: [5, 5], s1: [5.6, 5.6], life: 3.6, a0: 0.7, rotV: 0.8 });
        });
        return { mode: 'delay', t: s ? s.dur : 0 };
      }
      const at = c.Bf;
      for (let j = 0; j < 3; j++) {
        const q = rand(0, 6.28), r = j ? rand(0.6, 2) : 0, b = at.clone().add(V(Math.cos(q) * r, 0, Math.sin(q) * r));
        for (let i = 0; i < 2; i++) spr({ tex: TEX.bolt((i + j) % 3), pos: b.clone().add(V(0, 3.2, 0)), color: i ? C.ash : 0xf4e8ff, s0: [i ? 0.8 : 0.45, 6.4], s1: [i ? 0.5 : 0.25, 6.4], life: 0.34, delay: j * 0.09 + i * 0.03, a0: 1, ease: 'lin', fn: (p, k) => { p.mat.opacity = (Math.floor(k * 10) % 2 ? 0.45 : 1) * (1 - k); } });
        ring(b, C.ash, 1.3, 0.35, { delay: j * 0.09 });
        for (let i = 0; i < 3; i++) spr({ tex: TEX.shard(), pos: b.clone().add(V(rand(-0.5, 0.5), 0.1, rand(-0.5, 0.5))), center: [0.5, 0], color: i ? C.ash : C.ashDark, add: !!i, s0: [0.35, 0.3], s1: [0.55, rand(1, 1.8)], life: 0.5, delay: j * 0.09, a0: 0.95 });
      }
      c.flash(at.clone().add(V(0, 1, 0)), C.ash, 3, 0.35, 9);
      return { mode: 'delay', t: 0.06 };
    },
    hit(c) { burst(c.B, 7, { tex: TEX.spark, color: [C.ash, 0xf4e8ff], size: 0.22, speed: 3.4, life: 0.4, up: 0.5 }); glow(c.B, C.ash, 1.6, 0.25); },
  };
  // 緋翼の天穿（カリナ）: 赤い翼が開き、空から赤い羽根の矢が降りそそぐ
  R.hiyoku = {
    cast(c) {
      for (const s of [-1, 1]) for (let i = 0; i < 5; i++) spr({ tex: TEX.feather(), pos: c.A.clone().add(V(s * (0.3 + i * 0.26), 0.35 + i * 0.16, 0)), color: i % 2 ? 0xe02828 : 0xff6a5a, add: false, s0: [0.5, 0.5], s1: [0.95, 0.95], life: 0.6, delay: i * 0.03, rot: s * (0.5 + i * 0.22), vel: V(s * 0.6, 0.7, 0), a0: 1 });
      for (let i = 0; i < 6; i++) spr({ tex: TEX.streak(), pos: c.A.clone().add(V(rand(-0.3, 0.3), 1 + i * 0.4, 0)), color: C.red, s0: [0.7, 0.16], s1: [1.5, 0.1], life: 0.3, vel: V(0, 13, 0), delay: 0.08 + i * 0.03, rot: Math.PI / 2 });
      glow(c.A, 0xa01818, 1.8, 0.4);
      c.flash(c.A, C.red, 2, 0.4, 8);
      return { mode: 'shot', shot: { kind: 'arrow', fromSky: true, speed: 18, tint: 0xff6a5a, streak: { color: C.red, w: 0.18 } }, gap: 0.08, delay: 0.32 };
    },
    hit(c) {
      burst(c.B, 6, { tex: TEX.feather, color: [C.red, C.redW, 0xc02020], size: 0.34, speed: 2.8, life: 0.8, grav: 1.5, spin: 8, shrink: 0.7 });
      ring(c.Bf, C.red, 1.2, 0.35);
      glow(c.B, C.red, 1.7, 0.25);
    },
  };

  // ---------- 第115版: 打ち上げ・駆け抜け斬り・影の大狼 ----------
  //   白い光で人物を隠さないよう、色の濃い形をふつうに重ね、白は細い芯だけにする
  const INK = 0x3a16a8, VIO = 0x8a5cff, PALE = 0xe9deff;
  const ink = (o) => spr(Object.assign({ add: false }, o));
  /** 構え: 足もとに影が集まる */
  function airStart(p) { flat({ tex: TEX.disc(), pos: p.clone().add(V(0, 0.05, 0)), color: 0x0b0418, add: false, s0: [4, 4], s1: [1.2, 1.2], life: 0.42, a0: 0.5, a1: 1 }); ring(p, C.shadow, 0.5, 0.35, { from: 4 }); for (let i = 0; i < 8; i++) { const q = i / 8 * 6.28, v = V(Math.cos(q), 0.1, Math.sin(q)); ink({ tex: TEX.streak(), pos: p.clone().add(v.clone().multiplyScalar(1.7)), color: VIO, s0: [0.6, 0.1], s1: [0.2, 0.05], life: 0.3, vel: v.multiplyScalar(-5), rot: -q }); } }
  /** 打ち上げ: 下から上への大きな三日月と、上へ走る筋 */
  function lift(foot, chest, main, D) {
    if (main) { const a = D < 0 ? 2.3 : 0.85; for (const [c, k, w] of [[INK, 3.9, 0.42], [VIO, 3.5, 0.36], [0xffffff, 3.1, 0.2]]) ink({ tex: TEX.crescent(), pos: chest.clone().add(V(0, 0.55, 0)), color: c, s0: [k * 0.45, k * 0.7], s1: [k, k], life: w, rot: a, a0: 1, a1: 0.2 }); burst(foot.clone().add(V(0, 0.1, 0)), 14, { tex: TEX.rock, color: 0x6a5a48, size: 0.2, speed: 4, life: 0.7, add: false, up: 1.4, grav: 12, spin: 9, shrink: 0.8 }); }
    for (let i = 0; i < 7; i++) ink({ tex: TEX.streak(), pos: foot.clone().add(V(rand(-0.4, 0.4), rand(0.1, 0.9), rand(-0.2, 0.2))), color: i % 3 ? VIO : 0xffffff, s0: [0.6, 0.09], s1: [2.2, 0.03], life: rand(0.25, 0.4), vel: V(0, rand(7, 12), 0), drag: 3, rot: Math.PI / 2 });
    flat({ tex: TEX.ring(), pos: foot.clone().add(V(0, 0.05, 0)), color: VIO, s0: [0.4, 0.4], s1: [2.8, 2.8], life: 0.35 });
  }
  /** 駆け抜けた道すじ: 細くとがった一本の斬り跡。しばらく残って消える */
  function ribbon(a, b, ang, big) {
    const d = b.clone().sub(a), p = a.clone().add(d.clone().multiplyScalar(-0.12)), q = b.clone().add(d.clone().multiplyScalar(0.12)), r = ang(p, q), L = p.distanceTo(q), mid = p.clone().lerp(q, 0.5), W0 = big ? 0.95 : 0.62;
    for (const [c, w, l, o] of [[INK, W0, 0.42, 7], [VIO, W0 * 0.62, 0.36, 8], [0xffffff, W0 * 0.26, 0.3, 9]]) ink({ tex: TEX.streak(), pos: mid, color: c, s0: [L, w], s1: [L * 1.06, 0.02], life: l, rot: r, a0: 1, a1: 0.7, order: o, ease: 'in' });
    for (let i = 0; i < 9; i++) ink({ tex: TEX.px(), pos: p.clone().lerp(q, rand(0.1, 0.95)), color: i % 2 ? VIO : PALE, s0: [0.12, 0.12], s1: [0.04, 0.04], life: rand(0.25, 0.5), vel: d.clone().normalize().multiplyScalar(rand(1, 4)).add(V(0, rand(-0.5, 1.5), 0)), grav: 5 });
  }
  /** 当たった印: 敵の真ん中に、短い星と破片 */
  function mark(p, i, col) {
    ink({ tex: TEX.cross(), pos: p, color: col || PALE, s0: [1.7, 1.7], s1: [0.3, 0.3], life: 0.2, rot: 0.5 + i * 0.7, a0: 1, a1: 1, order: 12, ease: 'in' }); ink({ tex: TEX.ring(), pos: p, color: col || VIO, s0: [0.3, 0.3], s1: [1.1, 1.1], life: 0.18, order: 11 });
    burst(p, 6, { tex: TEX.shard, color: [INK, VIO, PALE], size: 0.24, speed: 4.5, life: 0.4, spin: 9, shrink: 0.4, grav: 7, add: false });
  }
  /** 急降下が床に届いたとき */
  function slamFx(p) {
    for (let i = 0; i < 7; i++) flat({ tex: TEX.crack(), pos: p.clone().add(V(0, 0.05, 0)), color: i % 2 ? 0x1a0a30 : VIO, add: false, anchor: true, yaw: i / 7 * 6.28 + 0.3, s0: [0.6, 0.3], s1: [2.2, 0.4], life: 0.9 });
    flat({ tex: TEX.ring(), pos: p.clone().add(V(0, 0.06, 0)), color: PALE, s0: [0.5, 0.5], s1: [5, 5], life: 0.4 }); burst(p.clone().add(V(0, 0.1, 0)), 12, { tex: TEX.rock, color: 0x6a5a48, size: 0.22, speed: 4.5, life: 0.6, add: false, up: 1, grav: 12, spin: 9, shrink: 0.8 }); land(p);
  }
  function land(p) { burst(p.clone().add(V(0, 0.1, 0)), 8, { tex: TEX.smoke, color: 0x4a3f34, size: 0.55, speed: 2.6, life: 0.45, add: false, up: 0.2, shrink: 1.5 }); }
  function hopFx(p) { land(p); for (let i = 0; i < 4; i++) ink({ tex: TEX.streak(), pos: p.clone().add(V(rand(-0.3, 0.3), 0.5, 0)), color: 0xffd98a, s0: [0.5, 0.09], s1: [1.6, 0.03], life: 0.28, vel: V(0, 7, 0), rot: Math.PI / 2 }); }
  /** 仲間の一太刀（金色で、シエルの紫と見分ける） */
  function helpCut(p, r) { for (const [c, k, l] of [[0x9a5a10, 2.9, 0.34], [0xffb83a, 2.6, 0.3], [0xffffff, 2.2, 0.18]]) ink({ tex: TEX.crescent(), pos: p, color: c, s0: [k * 0.6, k * 0.8], s1: [k, k], life: l, rot: r - 0.5, a0: 1, a1: 0.2 }); mark(p, 1, 0xffe2a0); }
  /** 影の大狼: 床の影から跳び出し（dur 秒）、のけぞって溜め、首を突き出して光線を吐き、影にもどる（end 秒） */
  function wolf(o) {
    const cv = document.createElement('canvas'); cv.width = root.Summon.W; cv.height = root.Summon.H; const g = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv);
    tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace; else tex.encoding = THREE.sRGBEncoding; if (o.dir < 0) { tex.wrapS = THREE.RepeatWrapping; tex.repeat.x = -1; tex.offset.x = 1; }
    const w = 5.4, h = w * 0.75, D = o.dur, all = D + o.end + 0.35, cl = (x) => Math.max(0, Math.min(1, x)), io = (x) => { x = cl(x); return x * x * (3 - 2 * x); }; let last = -1, shot = false;
    const cx = Math.cos(o.az) * o.dir, cz = -Math.sin(o.az) * o.dir, at = (px, py) => V(o.foot.x + cx * (px / 200 - 0.5) * w, o.foot.y + (1 - py / 150) * h, o.foot.z + cz * (px / 200 - 0.5) * w);
    flat({ tex: TEX.disc(), pos: o.foot.clone().add(V(0, 0.05, 0)), color: 0x05030c, add: false, s0: [1, 0.8], s1: [7, 4], life: all, a0: 1, a1: 0.2, yaw: o.az }); flat({ tex: TEX.circle(false), pos: o.foot.clone().add(V(0, 0.07, 0)), color: VIO, s0: [0.6, 0.6], s1: [5.6, 5.6], life: all, a0: 1, a1: 0, rotV: 1.2 });
    glow(o.foot.clone().add(V(0, 1.8, 0)), INK, 7, all, { a0: 0.8, from: 0.3 }).obj.renderOrder = 3;
    burst(o.foot.clone().add(V(0, 0.3, 0)), 18, { tex: TEX.shard, color: [0x140a2c, INK, VIO], size: 0.42, speed: 5.5, life: 0.7, add: false, up: 1.6, spin: 7, grav: 11, spread: 7, delay: D * 0.12, jitter: 0.1 }); o.rumble();
    ink({ tex, pos: o.foot, center: [0.5, 0], order: 5, size: [w, h], life: all, a0: 1, a1: 1, fn: (p) => {
      const t = p.age, n = Math.floor(t * 20), k = t / D, rise = k < 0.3 ? 1.12 * Math.sin(k / 0.3 * Math.PI / 2) : 1 + 0.12 * Math.max(0, 1 - (k - 0.3) / 0.15), fire = t >= D, ft = t - D;
      const back = io((k - 0.5) / 0.4) * (fire ? Math.max(0, 1 - ft / 0.06) : 1), push = fire ? io(ft / 0.07) * (1 - 0.5 * io(ft / o.end)) + Math.sin(t * 80) * 0.03 : 0, s = -0.6 * back + 0.75 * push;       // のけぞる → 突き出す
      p.obj.position.set(o.foot.x + cx * s, o.foot.y - 0.1 * back, o.foot.z + cz * s); p.obj.scale.set(w * (1 + 0.07 * push - 0.05 * back), h * (1 + 0.07 * back - 0.03 * push), 1); p.mat.rotation = o.dir * (0.13 * back - 0.05 * push);
      if (n !== last) { last = n; root.Summon.wolf(g, { t: n / 20 * 1.6, up: Math.min(1, rise), open: fire ? 1 - 0.7 * io((ft - o.end * 0.75) / 0.25) : io((k - 0.55) / 0.3), glow: fire ? 0.55 * (1 - io((ft - o.end * 0.6) / 0.2)) : 0.85 * io((k - 0.6) / 0.4), gone: io((ft - o.end * 0.7) / 0.5) }); tex.needsUpdate = true; }
      if (k > 0.5 && !p.sucked) { p.sucked = true; const m = at(112, 88); for (let i = 0; i < 18; i++) { const q = rand(0, 6.28), v = V(cx * Math.cos(q), Math.sin(q), cz * Math.cos(q)).multiplyScalar(rand(1.2, 2.4)); ink({ tex: TEX.streak(), pos: m.clone().add(v), color: i % 2 ? PALE : VIO, s0: [0.8, 0.12], s1: [0.1, 0.05], life: D * 0.4, vel: v.multiplyScalar(-1 / (D * 0.42)), rot: Math.atan2(v.y, v.x * 1) , delay: rand(0, D * 0.12), order: 9 }); } }
      if (!shot && fire) { shot = true; beam(o, at(136, 90)); }
    } }).drop = tex;
  }
  /** 太い光線: 口から相手を抜けて、画面の外まで */
  function beam(o, m) {
    const q = o.target(), d = q.clone().sub(m), far = q.clone().add(d.clone().normalize().multiplyScalar(5)), a = o.ang(m, far), L = m.distanceTo(far), life = o.end * 0.9;
    const wide = (col, w, order) => ink({ tex: TEX.beam(), pos: m, center: [0, 0.5], color: col, order, s0: [L, w], s1: [L, w], life, a0: 1, a1: 1, rot: a, fn: (p, k) => { const on = Math.min(1, p.age / 0.05), pop = 1 + 0.5 * Math.max(0, 1 - p.age / 0.14), off = 1 - Math.max(0, (k - 0.6) / 0.4), j = 1 + Math.sin(p.age * 75) * 0.1; p.obj.scale.set(L * (0.2 + 0.8 * on), Math.max(0.001, w * on * pop * off * off * j), 1); } });
    wide(0x14062e, 2.0, 8); wide(0x4a1fc0, 1.5, 9); wide(VIO, 1.0, 10); wide(0xf2eaff, 0.42, 11); const u = d.clone().normalize();
    for (let i = 0; i < 5; i++) ink({ tex: TEX.ring(), pos: m.clone().lerp(far, 0.08 + i * 0.13), color: i % 2 ? VIO : PALE, s0: [0.3, 1.2], s1: [0.9, 3.4], life: 0.32, delay: i * 0.05, rot: a, order: 12 });       // 光線を囲んで走る輪
    for (let i = 0; i < 34; i++) ink({ tex: i % 3 ? TEX.streak() : TEX.px(), pos: m.clone().lerp(far, rand(0, 0.8)).add(V(0, rand(-0.9, 0.9), 0)), color: i % 2 ? VIO : PALE, s0: i % 3 ? [0.9, 0.08] : [0.16, 0.16], s1: i % 3 ? [1.6, 0.03] : [0.05, 0.05], life: rand(0.2, 0.4), vel: u.clone().multiplyScalar(rand(8, 15)), delay: rand(0, life * 0.65), rot: a, order: 12 });
    mark(q, 2); o.flash(q, C.shadow, 3, 0.6, 9); o.flash(m, C.shadow, 2, 0.6, 7); o.boom(q);
  }

  const api = {
    lift, ribbon, mark, slamFx, hopFx, helpCut, airStart, land, wolf,
    TEX, R,
    has: (id) => !!(id && R[id]),
    cast(id, c, e) { const r = R[id]; return r ? (r.cast(c, e) || { mode: 'now' }) : null; },
    hit(id, c, e, i) { const r = R[id]; if (r && r.hit) r.hit(c, e, i || 0); },
    chant, chants: () => Object.keys(TH), update, clear, setScene,
    count: () => parts.length,
    // 確かめる用: 技の演出を出す
    _spr: spr, _flat: flat,
  };
  root.TechFX = api;
})(window);
