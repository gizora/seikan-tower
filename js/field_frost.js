/* 星喚の塔 — 塔の中のフィールド: 氷の国フロスベル（21〜30階）（第45版）
   夜の氷の洞窟。暗いステージを、光る氷の結晶・氷の灯籠・英雄のまわりの明かりで見せる。
   ・地面と崖はドットで描いた絵（このファイルでキャンバスに描く。素材ファイルなし）。段差は骨の帝国と同じ FieldNecro.buildBlocks
   ・氷の結晶のかたまり（半透明・内側が光る・ふちが光る・足もとに光だまり）
   ・氷の灯籠（石の柱の上で青白く光る）・つらら石・岩・凍った草
   ・降る雪と漂う光の粒・凍った湖のつや
   field.js から FieldFrost.build(api) で呼ぶ。返り値: { terrainMesh, terrainCols, tileIndex, ambient } */
(function (root) {
  'use strict';
  const FN = () => root.FieldNecro;
  let atlas = null, poolTex = null, glowTex = null;

  // ---------- 決まった乱数（場所ごと） ----------
  const h2 = (x, y, k) => { let n = (x * 374761393 + y * 668265263 + (k || 0) * 2147483647) | 0; n = (n ^ (n >>> 13)) * 1274126177 | 0; return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

  // ---------- 地面の絵（3×3 の素材・1 つ 128 ドット = 4×4 マス） ----------
  const CELL = { floor: 0, frost: 1, path: 2, snow: 3, rock: 4, cliff: 5, icewall: 6, lake: 7, slab: 8 };
  function paintAtlas() {
    const S = 128, WW = S * 3;
    const data = new Uint8ClampedArray(WW * WW * 4);
    const put = (x, y, c) => { const i = (y * WW + x) * 4; data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255; };
    const add = (c, k) => [c[0] + k, c[1] + k, c[2] + k];
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    let seed = 1;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const cells = [];
    for (let k = 0; k < 9; k++) cells.push(new Array(S * S));
    const C = (k) => ({ set: (x, y, c) => { cells[k][((y + S) % S) * S + ((x + S) % S)] = c; }, get: (x, y) => cells[k][((y + S) % S) * S + ((x + S) % S)] });

    // 石の床（1 マス = 32 ドット。大きい石 1 枚か、小さい石 4 枚）
    function stones(k, pal, mortar, opt) {
      const cc = C(k);
      for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 4; tx++) {
        const ox = tx * 32, oy = ty * 32;
        const rects = rnd() < (opt.split || 0.35) ? [[0, 0, 16, 16], [16, 0, 16, 16], [0, 16, 16, 16], [16, 16, 16, 16]] : rnd() < 0.3 ? [[0, 0, 32, 16], [0, 16, 32, 16]] : [[0, 0, 32, 32]];
        for (const [rx, ry, rw, rh] of rects) {
          const base = pal[Math.floor(rnd() * pal.length)];
          for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
            const px = ox + rx + x, py = oy + ry + y;
            if (x === rw - 1 || y === rh - 1) { cc.set(px, py, mortar); continue; }
            let c = add(base, (rnd() - 0.5) * 9);
            if (x === 0 || y === 0) c = add(c, 13);
            else if (x === rw - 2 || y === rh - 2) c = add(c, -12);
            cc.set(px, py, c);
          }
          if (rnd() < (opt.crack || 0.25)) {           // ひび
            let x = rx + 3 + Math.floor(rnd() * (rw - 6)), y = ry + 3 + Math.floor(rnd() * (rh - 6));
            const len = 5 + Math.floor(rnd() * 10);
            for (let i = 0; i < len; i++) { cc.set(ox + x, oy + y, add(base, -24)); x += Math.round(rnd() * 2 - 1); y += rnd() < 0.6 ? 1 : 0; if (x < rx + 1 || x > rx + rw - 3 || y > ry + rh - 3) break; }
          }
        }
      }
      // 霜（点と、うすいかたまり）
      const fr = hex('#8fb6da');
      for (let i = 0; i < S * S * (opt.speck || 0.012); i++) { const x = Math.floor(rnd() * S), y = Math.floor(rnd() * S); cc.set(x, y, mix(cc.get(x, y), fr, 0.7)); }
      for (let i = 0; i < (opt.patches || 0); i++) {
        const cx = rnd() * S, cy = rnd() * S, R = 4 + rnd() * 9;
        for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
          const d = Math.hypot(x, y) / R; if (d > 1 || rnd() < d * 0.8) continue;
          const px = Math.round(cx + x), py = Math.round(cy + y);
          cc.set(px, py, mix(cc.get(px, py), fr, 0.35 * (1 - d) + 0.12));
        }
      }
    }
    // 雪・岩の上（むらのある積もり方。128 ドットでくり返しても継ぎ目が出ないノイズ）
    const pn = (x, y, P, k) => {
      const hh = (i, j) => h2(((i % P) + P) % P, ((j % P) + P) % P, k);
      const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
      const a = hh(xi, yi), b = hh(xi + 1, yi), c = hh(xi, yi + 1), dd = hh(xi + 1, yi + 1);
      return a + (b - a) * su + (c - a) * sv + (a - b - c + dd) * su * sv;
    };
    function snowy(k, base, hi, thr) {
      const cc = C(k), sp = hex('#cfe0f4');
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const n = pn(x / 16, y / 16, 8, k) * 0.62 + pn(x / 8, y / 8, 16, k + 5) * 0.28 + pn(x / 4, y / 4, 32, k + 9) * 0.1;
        let c = add(base, (rnd() - 0.5) * 10);
        if (n > thr) { c = add(hi, (n - thr) * 60 + (rnd() - 0.5) * 6); if (n < thr + 0.03) c = add(c, -10); if (rnd() < 0.006) c = sp; }
        cc.set(x, y, c);
      }
    }
    // 崖（横の地層・縦のひび・氷の筋）
    function cliff(k) {
      const cc = C(k), pal = ['#1b2230', '#212a3a', '#182030', '#262f40'].map(hex);
      let band = pal[0];
      for (let y = 0; y < S; y++) {
        if (y % 6 === 0) band = pal[Math.floor(rnd() * pal.length)];
        for (let x = 0; x < S; x++) cc.set(x, y, add(band, (rnd() - 0.5) * 10 + (y % 6 === 0 ? 9 : 0)));
      }
      for (let i = 0; i < 9; i++) {                     // ひび
        let x = Math.floor(rnd() * S); const y0 = Math.floor(rnd() * S), len = 8 + Math.floor(rnd() * 22);
        for (let y = y0; y < y0 + len; y++) { cc.set(x, y, hex('#0b0f18')); if (rnd() < 0.3) x += rnd() < 0.5 ? -1 : 1; }
      }
      for (let i = 0; i < 4; i++) {                     // 氷の筋（ほんのり光る青）
        let x = Math.floor(rnd() * S), y = Math.floor(rnd() * S);
        for (let j = 0; j < 40; j++) { cc.set(x, y, hex('#3d8cc0')); cc.set(x + 1, y, hex('#2a5e86')); if (rnd() < 0.18) cc.set(x, y, hex('#86d4fa')); x += Math.round(rnd() * 2 - 1); y += 1; }
      }
    }
    // 氷のれんが
    function icewall(k) {
      const cc = C(k);
      for (let row = 0; row < 8; row++) {
        const off = row % 2 ? 16 : 0;
        for (let bx = -1; bx < 4; bx++) {
          const top = hex('#3a6286'), bot = hex('#22405c'), shift = (rnd() - 0.5) * 14;
          for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) {
            const px = bx * 32 + x + off, py = row * 16 + y;
            if (x === 31 || y === 15) { cc.set(px, py, hex('#0d1726')); continue; }
            let c = add(mix(top, bot, y / 15), shift + (rnd() - 0.5) * 7);
            if (y === 0) c = hex('#7cc0e6'); else if (y === 1 && rnd() < 0.5) c = add(c, 18);
            if (x === 0) c = add(c, 10);
            cc.set(px, py, c);
          }
          if (rnd() < 0.5) { const sx = bx * 32 + off + 6 + Math.floor(rnd() * 18), sy = row * 16 + 4 + Math.floor(rnd() * 6); for (let i = 0; i < 5; i++) cc.set(sx + i, sy - Math.floor(i / 2), hex('#9ad6f4')); }
        }
      }
    }
    // 凍った湖
    function lake(k) {
      const cc = C(k), base = hex('#113246'), lt = hex('#1d4a62');
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) cc.set(x, y, add(base, (rnd() - 0.5) * 8));
      for (let i = 0; i < 18; i++) { const cx = rnd() * S, cy = rnd() * S, R = 5 + rnd() * 12; for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const d = Math.hypot(x, y) / R; if (d > 1) continue; const px = Math.round(cx + x), py = Math.round(cy + y); cc.set(px, py, mix(cc.get(px, py), lt, 0.5 * (1 - d))); } }
      for (let i = 0; i < 10; i++) {                    // 白いひび
        let x = rnd() * S, y = rnd() * S; const a = rnd() * 6.3, len = 10 + rnd() * 26;
        for (let j = 0; j < len; j++) { cc.set(Math.round(x), Math.round(y), hex('#9fd2ee')); x += Math.cos(a + (rnd() - 0.5) * 0.8); y += Math.sin(a + (rnd() - 0.5) * 0.8); }
      }
      for (let i = 0; i < 40; i++) cc.set(Math.floor(rnd() * S), Math.floor(rnd() * S), hex('#e6f6ff'));
    }

    stones(CELL.floor, ['#262d3b', '#2a3241', '#2e3747', '#232a37'].map(hex), hex('#11151e'), { split: 0.3, crack: 0.22, speck: 0.003 });
    stones(CELL.frost, ['#2a3343', '#2e3849', '#333d4f'].map(hex), hex('#131923'), { split: 0.4, crack: 0.3, speck: 0.01, patches: 9 });
    stones(CELL.path, ['#343e52', '#394459', '#3e4a60'].map(hex), hex('#181e2b'), { split: 0.15, crack: 0.12, speck: 0.004 });
    snowy(CELL.snow, hex('#3a4660'), hex('#64758f'), 0.36);
    snowy(CELL.rock, hex('#20283a'), hex('#566580'), 0.58);
    cliff(CELL.cliff);
    icewall(CELL.icewall);
    lake(CELL.lake);
    stones(CELL.slab, ['#40607e', '#46668a', '#3a5878'].map(hex), hex('#1a2a3e'), { split: 0.1, crack: 0.35, speck: 0.03 });

    for (let k = 0; k < 9; k++) {
      const ox = (k % 3) * S, oy = Math.floor(k / 3) * S;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) put(ox + x, oy + y, cells[k][y * S + x] || [0, 0, 0]);
    }
    // 明るさを高さとみなして凹凸（法線）を作る
    const lum = new Float32Array(WW * WW);
    for (let i = 0; i < WW * WW; i++) lum[i] = (data[i * 4] * 0.3 + data[i * 4 + 1] * 0.55 + data[i * 4 + 2] * 0.15) / 255;
    const nd = new Uint8ClampedArray(WW * WW * 4);
    const L = (x, y) => lum[Math.min(WW - 1, Math.max(0, y)) * WW + Math.min(WW - 1, Math.max(0, x))];
    for (let y = 0; y < WW; y++) for (let x = 0; x < WW; x++) {
      const dx = (L(x + 1, y) - L(x - 1, y)) * 3.2, dy = (L(x, y + 1) - L(x, y - 1)) * 3.2;
      const n = [-dx, dy, 1], l = Math.hypot(n[0], n[1], n[2]);
      const i = (y * WW + x) * 4;
      nd[i] = (n[0] / l * 0.5 + 0.5) * 255; nd[i + 1] = (n[1] / l * 0.5 + 0.5) * 255; nd[i + 2] = (n[2] / l * 0.5 + 0.5) * 255; nd[i + 3] = 255;
    }
    const mk = (arr, srgb) => {
      const c = document.createElement('canvas'); c.width = c.height = WW;
      c.getContext('2d').putImageData(new ImageData(arr, WW, WW), 0, 0);
      const t = new THREE.CanvasTexture(c);
      t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
      if (srgb) { if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace; else t.encoding = THREE.sRGBEncoding; }
      return t;
    };
    return { map: mk(data, true), normal: mk(nd, false) };
  }
  function atlasMaterial() {
    if (!atlas) atlas = paintAtlas();
    return new THREE.MeshPhongMaterial({ map: atlas.map, normalMap: atlas.normal, normalScale: new THREE.Vector2(0.6, 0.6), vertexColors: true, shininess: 26, specular: 0x1c2638 });
  }

  // ---------- 光のにじみの絵 ----------
  function radial(stops, size) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (const [p, col] of stops) gr.addColorStop(p, col);
    g.fillStyle = gr; g.fillRect(0, 0, size, size);
    return new THREE.CanvasTexture(c);
  }

  // ---------- 氷の結晶のかたまり（とがった六角の柱を 4〜6 本） ----------
  function clusterGeo(seed) {
    const r = root.Scenery.rng(seed);
    const parts = [];
    const n = 4 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const main = i === 0;
      const rad = main ? 0.13 : 0.06 + r() * 0.06, h = main ? 0.85 : 0.25 + r() * 0.45, tip = rad * 2.4;
      const body = new THREE.CylinderGeometry(rad * 0.82, rad, h, 6); body.translate(0, h / 2, 0);
      const cone = new THREE.ConeGeometry(rad * 0.82, tip, 6); cone.translate(0, h + tip / 2, 0);
      const m = new THREE.Matrix4().makeRotationY(r() * 6.3);
      const tilt = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(main ? (r() - 0.5) * 0.2 : (r() - 0.5) * 1.1, 0, main ? (r() - 0.5) * 0.2 : (r() - 0.5) * 1.1));
      const off = new THREE.Matrix4().makeTranslation(main ? 0 : (r() - 0.5) * 0.36, 0, main ? 0 : (r() - 0.5) * 0.36);
      const M = off.multiply(tilt).multiply(m);
      for (const g of [body, cone]) { g.applyMatrix4(M); parts.push(g); }
    }
    const g = FN().concatGeo(parts);
    g.computeVertexNormals();
    return g;
  }

  function build(api) {
    const { world, map, T, toWorld, SC, trailPaths } = api;
    const W = map.w, Hh = map.h, M = 4, TW = W + M * 2, TH = Hh + M * 2;
    const tileAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= Hh) ? T.WALL : map.tiles[y * W + x];
    const passable = (t) => t !== T.WALL && t !== T.WATER;
    const seed = map.tiles.reduce((a, v, i) => (a + v * (i % 89)) % 100000, 23);
    const r = SC.rng(seed);
    const trails = trailPaths(map);
    const onPath = new Set();
    for (const tr of trails) for (const p of tr) onPath.add(p.y * W + p.x);
    const isPath = (tx, ty) => tx >= 0 && ty >= 0 && tx < W && ty < Hh && onPath.has(ty * W + tx);
    // 壁の深さ（通れる場所からの距離）→ 段々の崖
    const depth = new Uint8Array(TW * TH).fill(255);
    {
      const q = [];
      for (let ty = -M; ty < Hh + M; ty++) for (let tx = -M; tx < W + M; tx++) if (tileAt(tx, ty) !== T.WALL) { const i = (ty + M) * TW + tx + M; depth[i] = 0; q.push(i); }
      for (let k = 0; k < q.length; k++) {
        const i = q[k], x = i % TW, y = (i / TW) | 0;
        if (depth[i] >= 6) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= TW || ny >= TH) continue; const j = ny * TW + nx; if (depth[j] === 255) { depth[j] = depth[i] + 1; q.push(j); } }
      }
    }
    const depthAt = (tx, ty) => (tx < -M || ty < -M || tx >= W + M || ty >= Hh + M) ? 9 : depth[(ty + M) * TW + tx + M];
    const H_WALL = [0, 1.0, 1.7, 2.3];
    const heightOf = (tx, ty) => {
      const t = tileAt(tx, ty);
      if (t === T.WALL) return H_WALL[Math.min(3, depthAt(tx, ty))];
      if (t === T.HIGH) return 0.5;
      if (t === T.WATER) return -0.18;
      return 0;
    };
    const nearWall = (tx, ty) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => tileAt(tx + dx, ty + dy) === T.WALL);
    const topCell = (tx, ty, t) => {
      if (t === T.WALL) return depthAt(tx, ty) <= 1 ? (h2(tx, ty, 1) < 0.55 ? CELL.rock : CELL.snow) : CELL.snow;
      if (t === T.WATER) return CELL.lake;
      if (t === T.HIGH) return CELL.slab;
      if (isPath(tx, ty)) return CELL.path;
      return nearWall(tx, ty) && h2(tx, ty, 2) < 0.55 ? CELL.frost : h2(tx, ty, 3) < 0.15 ? CELL.frost : CELL.floor;
    };
    const sideCell = (tx, ty, t, dx, dy, nt) => {
      if (t === T.WALL) return depthAt(tx, ty) >= 2 ? CELL.cliff : (h2(tx, ty, 4) < 0.45 ? CELL.icewall : CELL.cliff);
      if (t === T.HIGH) return CELL.icewall;
      return CELL.cliff;
    };
    const blocks = FN().buildBlocks({ W, Hh, M, TW, TH, T, tileAt, heightOf, depthAt, isPath, map, toWorld, r, topCell, sideCell, material: atlasMaterial() });
    const terrainMesh = blocks.mesh, terrainCols = blocks.cols;
    world.scene.add(terrainMesh);

    // ---------- 置くもの ----------
    const L = { crystal: [], bigCrystal: [], pillar: [], spike: [], rock: [], frost: [], lake: [] };
    const lights = [];
    let startLit = false;
    const add = (k, tx, ty, it) => { it.tile = (tx >= 0 && ty >= 0 && tx < W && ty < Hh) ? ty * W + tx : -1; L[k].push(it); return it; };
    const SIDE = [[0, 1], [0, -1], [1, 0], [-1, 0]];
    for (let ty = -M; ty < Hh + M; ty++) for (let tx = -M; tx < W + M; tx++) {
      const t = tileAt(tx, ty), p = toWorld(tx, ty, map);
      const jx = (r() - 0.5) * 0.45, jz = (r() - 0.5) * 0.45;
      if (t === T.WALL) {
        const wy = heightOf(tx, ty), dep = depthAt(tx, ty);
        const open = SIDE.filter(([dx, dy]) => passable(tileAt(tx + dx, ty + dy)));
        const k = r();
        if (open.length) {
          // 通路に面した崖のふち: 結晶・つらら石・岩
          if (k < 0.13) add('crystal', tx, ty, { x: p.x - open[0][0] * 0.18 + jx * 0.4, z: p.z - open[0][1] * 0.18 + jz * 0.4, y: wy, s: 0.9 + r() * 0.5, ry: r() * 6.3, v: Math.floor(r() * 3) });
          else if (k < 0.3) add('spike', tx, ty, { x: p.x + jx, z: p.z + jz, y: wy, s: 0.8 + r() * 0.5, ry: r() * 6.3 });
          else if (k < 0.4) add('rock', tx, ty, { x: p.x + jx, z: p.z + jz, y: wy, s: 0.7 + r() * 0.5, ry: r() * 6.3 });
        } else if (dep <= 3) {
          if (k < 0.09) { const it = add('bigCrystal', tx, ty, { x: p.x + jx, z: p.z + jz, y: wy, s: 1.7 + r() * 0.9, ry: r() * 6.3, v: Math.floor(r() * 3) }); lights.push({ x: it.x, y: wy + 1.0, z: it.z, tile: it.tile, power: 1.5, kind: 'crystal' }); }
          else if (k < 0.24) add('spike', tx, ty, { x: p.x + jx, z: p.z + jz, y: wy, s: 1.0 + r() * 0.8, ry: r() * 6.3 });
          else if (k < 0.32) add('rock', tx, ty, { x: p.x + jx, z: p.z + jz, y: wy, s: 0.9 + r() * 0.6, ry: r() * 6.3 });
        } else if (k < 0.06) add('spike', tx, ty, { x: p.x + jx, z: p.z + jz, y: wy, s: 1.2 + r() * 0.8, ry: r() * 6.3 });
        continue;
      }
      if (t === T.WATER) { add('lake', tx, ty, { x: p.x, z: p.z, y: -0.05 }); continue; }
      const y = t === T.HIGH ? 0.5 : 0;
      if (t === T.BUSH) { for (let i = 0; i < 3; i++) add('frost', tx, ty, { x: p.x + (r() - 0.5) * 0.7, z: p.z + (r() - 0.5) * 0.7, y, s: 1.0 + r() * 0.4, ry: r() * 6.3, tint: 1.0 + r() * 0.2 }); continue; }
      if (isPath(tx, ty)) continue;
      const nW = SIDE.filter(([dx, dy]) => tileAt(tx + dx, ty + dy) === T.WALL).length;
      // 氷の灯籠（壁ぎわ・ほどよく離して。スタートのそばには必ず 1 つ）
      const nearStart = !startLit && Math.hypot(tx - map.start.x, ty - map.start.y) < 4.5;
      if (nW >= 1 && lights.filter(l => l.kind === 'pillar').length < 12 && (nearStart || r() < 0.14) && lights.every(l => l.kind !== 'pillar' || Math.hypot(l.tx - tx, l.ty - ty) > 5.5)) {
        if (nearStart) startLit = true;
        const it = add('pillar', tx, ty, { x: p.x + jx * 0.4, z: p.z + jz * 0.4, y, s: 1, ry: Math.floor(r() * 4) * Math.PI / 2 });
        lights.push({ tx, ty, x: it.x, y: y + 1.42, z: it.z, tile: it.tile, power: 2.4, kind: 'pillar' });
        continue;
      }
      const k = r();
      if (nW >= 1 && k < 0.05) add('crystal', tx, ty, { x: p.x + jx, z: p.z + jz, y, s: 0.6 + r() * 0.35, ry: r() * 6.3, v: Math.floor(r() * 3) });
      else if (nW >= 1 && k < 0.1) add('spike', tx, ty, { x: p.x + jx, z: p.z + jz, y, s: 0.55 + r() * 0.3, ry: r() * 6.3 });
      else if (k < 0.13) add('rock', tx, ty, { x: p.x + jx, z: p.z + jz, y, s: 0.45 + r() * 0.3, ry: r() * 6.3 });
      if (r() < 0.12) add('frost', tx, ty, { x: p.x + (r() - 0.5) * 0.9, z: p.z + (r() - 0.5) * 0.9, y, s: 0.7 + r() * 0.3, ry: r() * 6.3, tint: 0.95 + r() * 0.2 });
    }

    // ---------- 形ごとにまとめて描く（まだ見ていない場所は field.js の updateFog が暗くする） ----------
    const tileIndex = new Array(W * Hh);
    const DARK = new THREE.Color(0.3, 0.32, 0.4);
    const objs = [];
    const register = (mesh, list) => {
      mesh.frustumCulled = false;
      list.forEach((it, i) => { const b = it.tint == null ? 1 : it.tint; if (it.tile >= 0) (tileIndex[it.tile] = tileIndex[it.tile] || []).push({ mesh, index: i, base: b }); else mesh.setColorAt(i, DARK.clone().multiplyScalar(b)); });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      world.scene.add(mesh); objs.push(mesh);
    };
    const d = new THREE.Object3D();
    const instanced = (geo, mat, list, place) => {
      const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
      m.count = list.length;
      list.forEach((it, i) => { d.position.set(it.x, it.y, it.z); d.rotation.set(0, it.ry || 0, 0); d.scale.setScalar(it.s || 1); if (place) place(d, it); d.updateMatrix(); m.setMatrixAt(i, d.matrix); m.setColorAt(i, new THREE.Color(1, 1, 1)); });
      m.instanceMatrix.needsUpdate = true;
      return m;
    };
    // 結晶（3 種類の形 × 小・大）。中が光る半透明 + 裏返しの殻でふちを光らせる
    const crystalMat = new THREE.MeshPhongMaterial({ color: 0x8ccff2, emissive: 0x2a86c8, emissiveIntensity: 1.0, specular: 0xffffff, shininess: 110, transparent: true, opacity: 0.86, flatShading: true });
    const rimMat = new THREE.MeshBasicMaterial({ color: 0x7fd8ff, side: THREE.BackSide, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
    const geos = [clusterGeo(11), clusterGeo(29), clusterGeo(47)];
    const crystalsAll = L.crystal.concat(L.bigCrystal);
    for (let v = 0; v < 3; v++) {
      const list = crystalsAll.filter(it => it.v === v);
      if (!list.length) continue;
      const core = instanced(geos[v], crystalMat, list);
      core.castShadow = true;
      register(core, list);
      const rim = instanced(geos[v], rimMat, list, (o, it) => o.scale.setScalar((it.s || 1) * 1.07));
      rim.renderOrder = 2;
      register(rim, list);
    }
    // 足もとの光だまり（足し算で重ねる）
    if (!poolTex) poolTex = radial([[0, 'rgba(120,200,255,0.55)'], [0.35, 'rgba(70,150,230,0.22)'], [1, 'rgba(40,90,180,0)']], 64);
    const poolGeo = new THREE.PlaneGeometry(1, 1); poolGeo.rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const pools = crystalsAll.map(it => ({ x: it.x, z: it.z, y: it.y + 0.02, s: it.s * 2.3, tile: it.tile }))
      .concat(L.pillar.map(it => ({ x: it.x, z: it.z, y: it.y + 0.02, s: 3.4, tile: it.tile })));
    if (pools.length) { const pm = instanced(poolGeo, poolMat, pools); pm.renderOrder = 1; register(pm, pools); }
    // 根もとの影
    const aos = crystalsAll.map(it => ({ x: it.x, z: it.z, y: it.y + 0.015, s: it.s * 0.5, tile: it.tile }))
      .concat(L.pillar.map(it => ({ x: it.x, z: it.z, y: it.y + 0.015, s: 0.5, tile: it.tile })), L.rock.map(it => ({ x: it.x, z: it.z, y: it.y + 0.015, s: it.s * 0.55, tile: it.tile })));
    if (aos.length) register(FN().aoDecals(aos), aos);
    // 氷の灯籠: 石の柱 + 上の光る石
    if (L.pillar.length) {
      const box = (w, h, dd, y) => { const g = new THREE.BoxGeometry(w, h, dd); g.translate(0, y, 0); return g; };
      const pg = FN().concatGeo([box(0.5, 0.18, 0.5, 0.09), box(0.3, 1.0, 0.3, 0.68), box(0.44, 0.12, 0.44, 1.24), box(0.12, 0.1, 0.12, 1.33)]);
      pg.computeVertexNormals();
      const pillar = instanced(pg, new THREE.MeshLambertMaterial({ color: 0x4a556e, flatShading: true }), L.pillar);
      pillar.castShadow = true;
      register(pillar, L.pillar);
      const og = new THREE.OctahedronGeometry(0.13); og.scale(1, 1.5, 1); og.translate(0, 1.55, 0);
      const lamp = instanced(og, new THREE.MeshBasicMaterial({ color: 0xc8f2ff }), L.pillar);
      register(lamp, L.pillar);
    }
    // つらら石（とがった氷の柱を 2〜3 本）
    if (L.spike.length) {
      const sg = (() => { const parts = []; for (const [x, z, h, rr] of [[0, 0, 0.75, 0.15], [0.17, 0.08, 0.45, 0.1], [-0.1, 0.15, 0.35, 0.08]]) { const c = new THREE.ConeGeometry(rr, h, 5); c.translate(x, h / 2, z); parts.push(c); } const g = FN().concatGeo(parts); g.computeVertexNormals(); return g; })();
      const spike = instanced(sg, new THREE.MeshPhongMaterial({ color: 0x5e8cb4, emissive: 0x0c2a44, specular: 0xaad8ff, shininess: 60, flatShading: true }), L.spike);
      spike.castShadow = true;
      register(spike, L.spike);
    }
    if (L.rock.length) {
      const rg = new THREE.DodecahedronGeometry(0.32, 0); rg.scale(1, 0.7, 1); rg.translate(0, 0.16, 0);
      const rock = instanced(rg, new THREE.MeshLambertMaterial({ color: 0x323b4f, flatShading: true }), L.rock);
      rock.castShadow = true;
      register(rock, L.rock);
    }
    if (L.frost.length) register(SC.tuft('frost', L.frost), L.frost);
    // 凍った湖のつや（半透明の板を重ねて、光を強く返す）
    if (L.lake.length) {
      const lg = new THREE.PlaneGeometry(1, 1); lg.rotateX(-Math.PI / 2);
      const lake = instanced(lg, new THREE.MeshPhongMaterial({ color: 0x3a7aa0, transparent: true, opacity: 0.32, shininess: 150, specular: 0xffffff, depthWrite: false }), L.lake);
      lake.receiveShadow = true;
      register(lake, L.lake);
    }

    // ---------- 明かり ----------
    const ambient = [];
    const explored = (tile) => tile < 0 || !api.ex.explored || api.ex.explored[tile] === 1 || api.ex.explored[tile] === true;
    const cam = () => world.cam.target;
    const nearCam = (x, z, R) => { const c = cam(); return Math.abs(x - c.x) < R && Math.abs(z - c.z) < R; };
    if (!glowTex) glowTex = radial([[0, 'rgba(200,240,255,0.9)'], [0.25, 'rgba(110,200,255,0.4)'], [1, 'rgba(60,140,255,0)']], 64);
    const glows = lights.map((l, i) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      const gs = l.kind === 'pillar' ? 1.1 : 1.6;
      sp.scale.set(gs, gs, 1); sp.position.set(l.x, l.y + (l.kind === 'pillar' ? 0.12 : -0.2), l.z); sp.renderOrder = 5;
      world.scene.add(sp);
      return { l, i, sp, gs, on: false };
    });
    // 点光源は数を固定（数を変えると描き方の作り直しで止まるため）。見えている近くの明かりに割り当てる
    const pls = [];
    for (let k = 0; k < Math.min(5, lights.length); k++) { const pl = new THREE.PointLight(0x7cc8ff, 0, 8, 2); world.scene.add(pl); pls.push(pl); }
    // 英雄たちのまわりの明かり（暗い洞窟でも姿が見えるように）
    const heroLight = new THREE.PointLight(0xdce8ff, 1.7, 10, 1.2);
    world.scene.add(heroLight);
    let lt = 0, assigned = [];
    ambient.push({
      update(dt, tt) {
        lt -= dt;
        if (lt <= 0) {
          lt = 0.4;
          for (const g of glows) { g.on = explored(g.l.tile) && nearCam(g.l.x, g.l.z, 30); g.sp.visible = g.on; }
          const c = cam();
          assigned = glows.filter(g => g.on).sort((p, q) => Math.hypot(p.l.x - c.x, p.l.z - c.z) / p.l.power - Math.hypot(q.l.x - c.x, q.l.z - c.z) / q.l.power).slice(0, pls.length);
          pls.forEach((pl, k) => { const g = assigned[k]; if (g) pl.position.set(g.l.x, g.l.y + 0.3, g.l.z); });
        }
        for (const g of glows) if (g.on) { const k = g.gs * (1 + Math.sin(tt * 1.7 + g.i * 1.3) * 0.08); g.sp.scale.set(k, k, 1); }
        pls.forEach((pl, k) => { const g = assigned[k]; pl.intensity = g ? g.l.power * (1 + Math.sin(tt * 1.7 + g.i * 1.3) * 0.06) : 0; });
        if (api.center) { const p = api.center(), c = world.cam; heroLight.position.set(p.x + Math.sin(c.az) * 2.6, 2.6, p.z + Math.cos(c.az) * 2.6); }   // カメラ側の少し上から（板の英雄の正面に光が当たる）
        crystalMat.emissiveIntensity = 0.92 + Math.sin(tt * 1.1) * 0.1;
      },
      dispose() { for (const g of glows) { world.scene.remove(g.sp); g.sp.material.dispose(); } for (const pl of pls) world.scene.remove(pl); world.scene.remove(heroLight); for (const o of objs) world.scene.remove(o); },
    });
    // 降る雪（ゆっくり・横に揺れる）と、立ちのぼる光の粒
    const flakes = (N, color, size, opacity, rise) => {
      const pos = new Float32Array(N * 3), seeds = [];
      for (let i = 0; i < N; i++) seeds.push({ x: (r() - 0.5) * 36, z: (r() - 0.5) * 36, y0: r() * 5, sp: (rise ? 0.1 : 0.35) + r() * (rise ? 0.15 : 0.3), ph: r() * 6.3, amp: 0.2 + r() * 0.4 });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const m = new THREE.PointsMaterial({ color, size, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
      const pts = new THREE.Points(g, m); pts.frustumCulled = false; world.scene.add(pts);
      ambient.push({
        update(dt, tt) {
          const c = cam();
          const wrap = (v, o) => o + ((((v - o + 18) % 36) + 36) % 36) - 18;
          for (let i = 0; i < N; i++) {
            const s = seeds[i];
            const y = rise ? (s.y0 + tt * s.sp) % 3 : 5 - ((s.y0 + tt * s.sp) % 5);
            pos[i * 3] = wrap(s.x + Math.sin(tt * 0.6 + s.ph) * s.amp + (rise ? 0 : tt * 0.12), c.x);
            pos[i * 3 + 1] = 0.1 + y;
            pos[i * 3 + 2] = wrap(s.z + Math.cos(tt * 0.45 + s.ph) * s.amp, c.z);
          }
          g.attributes.position.needsUpdate = true;
        },
        dispose() { world.scene.remove(pts); g.dispose(); m.dispose(); },
      });
    };
    flakes(130, 0xdbe8ff, 0.07, 0.75, false);
    flakes(45, 0x8fdcff, 0.06, 0.8, true);

    // ---------- 夜の光と霧（暗く、明かりのまわりだけ明るい） ----------
    world.setTimeOfDay(22);
    const fog = new THREE.Color(0x0a1120);
    world.scene.background = fog;
    world.scene.fog = new THREE.Fog(fog, 17, 46);
    world.sun.color.set(0x8ea8ff); world.sun.intensity = 0.6;
    world.hemi.color.set(0x56649a); world.hemi.groundColor.set(0x0c1018); world.hemi.intensity = 0.45;
    return { terrainMesh, terrainCols, tileIndex, ambient };
  }

  root.FieldFrost = { build };
})(window);
