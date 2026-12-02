/* 星喚の塔 — 塔の中のフィールド: 骨の帝国ネクロア（11〜20階）（第33版の試作）。
   ・地面はドットで描く（道は古い石畳、それ以外は枯れ草と黒い土、骨のかけら、濁った水）
   ・壁は Kenney の Graveyard Kit（CC0。js/kenney_graveyard.js）の石壁・鉄の柵・柱。壁の奥は墓地の外（枯れ木・岩・十字架・納骨堂）
   ・明かりは かがり火・街灯 + KanaWorks SAKUGA VFX の炎（VFX: KanaWorks_AI (@KanaWorks_AI)）。墓の上に闇の瘴気
   ・月明かり・霧・漂う光の粒（粒ごとに決まった乱数・まとめて描く）
   field.js から FieldNecro.build(api) で呼ぶ。返り値: { terrainMesh, terrainCols, tileIndex, ambient } */
(function (root) {
  'use strict';
  const K = () => root.KENNEY_GRAVE;
  const geoCache = {};
  let kMat = null, flameTex = null, auraTex = null, glowTex = null;

  // ---------- Kenney の部品 ----------
  function dec(b64, Ctor) {
    const bin = atob(b64);
    const buf = new ArrayBuffer(bin.length);
    const u8 = new Uint8Array(buf);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new Ctor(buf);
  }
  function kgeo(name) {
    if (geoCache[name]) return geoCache[name];
    const m = K().models[name];
    const p = dec(m.p, Int16Array), n = dec(m.n, Int8Array), u = dec(m.u, Uint16Array), idx = dec(m.i, Uint16Array);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(p, (v) => v / 1000), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(n, (v) => v / 127), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(u, (v) => v / 65535), 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    geoCache[name] = g;
    return g;
  }
  function material() {
    if (kMat) return kMat;
    const tex = new THREE.TextureLoader().load(K().tex);
    tex.flipY = false;                                    // glTF の UV は上が 0
    tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
    if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace; else tex.encoding = THREE.sRGBEncoding;
    kMat = new THREE.MeshLambertMaterial({ map: tex });
    return kMat;
  }
  // 色見本のままだと明るすぎる部品は、くすんだ色をかけて夜の墓地になじませる
  const MUTE = {
    'pine-crooked': 0x56626a, 'pine-fall-crooked': 0x5e4a56, 'brick-wall': 0x8a7c84,
    'grave': 0x5a4a44, 'grave-border': 0x5e504c, 'coffin-old': 0x6a5a5a, 'trunk': 0x7a6a66,
  };
  const mutedMats = {};
  function matFor(name) {
    if (!MUTE[name]) return material();
    if (!mutedMats[name]) { mutedMats[name] = material().clone(); mutedMats[name].color.set(MUTE[name]); }
    return mutedMats[name];
  }
  /** 同じ部品をたくさん置く（items: { x, y, z, ry, s, sx, sy, sz, tint }） */
  function kscatter(name, items) {
    const mesh = new THREE.InstancedMesh(kgeo(name), matFor(name), Math.max(1, items.length));
    mesh.count = items.length;
    const d = new THREE.Object3D(), c = new THREE.Color();
    items.forEach((it, i) => {
      d.position.set(it.x, it.y || 0, it.z);
      d.rotation.set(0, it.ry || 0, 0);
      const s = it.s || 1;
      d.scale.set(s * (it.sx || 1), s * (it.sy || 1), s * (it.sz || 1));
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
      const k = it.tint == null ? 1 : it.tint;
      mesh.setColorAt(i, c.setRGB(k, k, k));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true; mesh.receiveShadow = true;
    return mesh;
  }

  // ---------- KanaWorks の炎・瘴気（連番の絵を板に貼って、くり返し再生） ----------
  function sheetTex(file) {
    const tex = new THREE.TextureLoader().load(file);
    tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
    if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace; else tex.encoding = THREE.sRGBEncoding;
    return tex;
  }
  const SHEET = { cols: 8, rows: 5, frames: 40, fps: 30, pivotY: 0.935, aspect: 112 / 200 };
  function loopBillboard(tex, h, opts) {
    opts = opts || {};
    const w = h * SHEET.aspect;
    const geo = new THREE.PlaneGeometry(w, h);
    geo.translate(0, h * (SHEET.pivotY - 0.5), 0);       // 根もと（pivot）を原点に
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: opts.opacity == null ? 1 : opts.opacity,
      blending: opts.add ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide, fog: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 4;
    const uv = geo.attributes.uv;
    let f = Math.floor((opts.phase || 0) * SHEET.frames), acc = 0;
    const setFrame = (k) => {
      const c = k % SHEET.cols, r = Math.floor(k / SHEET.cols);
      const u0 = c / SHEET.cols, u1 = (c + 1) / SHEET.cols, v1 = 1 - r / SHEET.rows, v0 = 1 - (r + 1) / SHEET.rows;
      uv.setXY(0, u0, v1); uv.setXY(1, u1, v1); uv.setXY(2, u0, v0); uv.setXY(3, u1, v0); uv.needsUpdate = true;
    };
    setFrame(f);
    return {
      mesh,
      step(dt, speed) { acc += dt * SHEET.fps * (speed || 1); if (acc >= 1) { f = (f + Math.floor(acc)) % SHEET.frames; acc %= 1; setFrame(f); } },
      dispose() { geo.dispose(); mat.dispose(); },
    };
  }

  // ---------- 地面の色 ----------
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const P = {
    flag: ['#5c5864', '#66626e', '#706c78', '#7a7682'].map(hex),
    mortar: hex('#2c2a32'),
    worn: ['#4a4438', '#544c3e', '#5c5444'].map(hex),
    dead: ['#3f3c2e', '#474434', '#504c3a', '#59553f'].map(hex),
    soil: ['#2e2a26', '#35302a', '#3c362e'].map(hex),
    dark: ['#1f1d24', '#25222a', '#2b2830'].map(hex),
    moss: ['#33402c', '#3b4a32'].map(hex),
    water: ['#1b2a28', '#20302c', '#243632'].map(hex),
    bone: hex('#cfc6ae'),
  };

  function build(api) {
    const { world, map, T, toWorld, SC, trailPaths } = api;
    const W = map.w, Hh = map.h;
    const M = 4;
    const TW = W + M * 2, TH = Hh + M * 2;
    const PPT = TW * 8 > 1024 ? Math.max(5, Math.floor(1024 / TW)) : 8;     // 地面の絵は 1024 ドットまで
    // 第34版: 大地図は、かたまり（CH×CH マス）ごとに分けて、カメラの近くだけ描く
    const big = W * Hh > 2500, CH = 20;
    const tileAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= Hh) ? T.WALL : map.tiles[y * W + x];
    const passable = (t) => t !== T.WALL && t !== T.WATER;
    const seed = map.tiles.reduce((a, v, i) => (a + v * (i % 97)) % 100000, 11);
    const r = SC.rng(seed);
    const nz = SC.noise2(7 + W), nz2 = SC.noise2(31 + Hh);
    // 道（スタートから出口・巣へ）
    const trails = trailPaths(map);
    const pathMask = SC.maskFrom(TW * PPT, TH * PPT, (g) => {
      g.lineWidth = PPT * 1.3;
      for (const tr of trails) {
        g.beginPath();
        tr.forEach((p, i) => { const x = (p.x + M + 0.5) * PPT, y = (p.y + M + 0.5) * PPT; if (i === 0) g.moveTo(x, y); else g.lineTo(x, y); });
        g.stroke();
      }
    });
    const nearWall = (tx, ty) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => tileAt(tx + dx, ty + dy) === T.WALL);
    const tex = SC.paintGround(TW * PPT, TH * PPT, (px, py) => {
      const tx = Math.floor(px / PPT) - M, ty = Math.floor(py / PPT) - M;
      const wx = px / PPT, wy = py / PPT;
      const n = nz(wx * 0.2, wy * 0.2), n2 = nz2(wx * 0.9, wy * 0.9);
      const t = tileAt(tx, ty);
      const speck = ((px * 73856093) ^ (py * 19349663)) >>> 0;
      if (t === T.WALL) {
        if (n2 > 0.78) return SC.pick(P.moss, n, px, py);
        return SC.pick(P.dark, n * 0.6 + n2 * 0.4, px, py);
      }
      if (t === T.WATER) return SC.pick(P.water, n2 * 0.6 + (Math.sin((wx + wy) * 3) * 0.5 + 0.5) * 0.4, px, py);
      const pm = pathMask(px, py);
      if (pm > 0.45) {
        // 古い石畳: 4×3 ドットの石を、段ごとにずらして並べる。すき間は暗い
        const row = Math.floor(py / 3), col = Math.floor((px + (row % 2) * 2) / 4);
        if (py % 3 === 0 || (px + (row % 2) * 2) % 4 === 0) return P.mortar;
        const v = ((row * 31 + col * 17) % 7) / 7;
        return SC.pick(P.flag, v * 0.7 + n2 * 0.3, px, py);
      }
      if (pm > 0.12) return SC.pick(P.worn, n2, px, py);
      if (speck % 263 === 0) return P.bone;                              // 骨のかけら
      if (nearWall(tx, ty) && ((px % PPT) < 2 || (px % PPT) > PPT - 3 || (py % PPT) < 2 || (py % PPT) > PPT - 3)) return SC.pick(P.soil, n2, px, py);
      return n > 0.55 ? SC.pick(P.dead, n2 * 0.7 + n * 0.3, px, py) : SC.pick(P.soil, n2, px, py);
    });
    const geo = new THREE.PlaneGeometry(TW, TH, TW, TH);
    geo.rotateX(-Math.PI / 2);
    geo.translate(-W / 2 - 0.5 + TW / 2 - M, 0, -Hh / 2 - 0.5 + TH / 2 - M);
    const terrainCols = new Float32Array(geo.attributes.position.count * 3).fill(1);
    geo.setAttribute('color', new THREE.BufferAttribute(terrainCols, 3));
    const terrainMesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, vertexColors: true }));
    terrainMesh.receiveShadow = true;
    terrainMesh.userData.cols = { TW, TH, M };
    world.scene.add(terrainMesh);

    // ---------- 置くもの ----------
    const tileIndex = new Array(W * Hh);
    const lists = {};
    const put = (key, tx, ty, it) => { if (big) key += '|' + Math.floor((tx + M) / CH) + '_' + Math.floor((ty + M) / CH); (lists[key] = lists[key] || []).push(Object.assign(it, { tile: (tx >= 0 && ty >= 0 && tx < W && ty < Hh) ? ty * W + tx : -1 })); };
    const pickW = (pairs) => { let k = r(), s = 0; for (const [name, w] of pairs) { s += w; if (k < s) return name; } return pairs[pairs.length - 1][0]; };
    const SIDE = [[0, 1, Math.PI], [0, -1, 0], [1, 0, -Math.PI / 2], [-1, 0, Math.PI / 2]];   // 隣（dx, dy）と、壁の板をそちらへ向ける回転
    const lights = [];
    let startLit = false;
    const depth = new Uint8Array(TW * TH).fill(255);
    if (big) {
      const q = [];
      for (let ty = -M; ty < Hh + M; ty++) for (let tx = -M; tx < W + M; tx++) if (passable(tileAt(tx, ty))) { const i = (ty + M) * TW + tx + M; depth[i] = 0; q.push(i); }
      for (let k = 0; k < q.length; k++) {
        const i = q[k], x = i % TW, y = (i / TW) | 0;
        if (depth[i] >= 5) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= TW || ny >= TH) continue; const j = ny * TW + nx; if (depth[j] === 255) { depth[j] = depth[i] + 1; q.push(j); } }
      }
    }
    const LMAX = big ? 40 : 12, LGAP = big ? 7 : 5;
    for (let ty = -M; ty < Hh + M; ty++) for (let tx = -M; tx < W + M; tx++) {
      const t = tileAt(tx, ty);
      const p = toWorld(tx, ty, map);
      const jx = (r() - 0.5) * 0.4, jz = (r() - 0.5) * 0.4;
      if (t === T.WALL) {
        const open = SIDE.filter(([dx, dy]) => passable(tileAt(tx + dx, ty + dy)));
        if (open.length) {
          // 通路に面した側に、石壁・鉄の柵（境目に沿って）
          for (const [, , ry] of open) {
            const name = pickW([['stone-wall', 0.42], ['stone-wall-damaged', 0.22], ['iron-fence', 0.16], ['brick-wall', 0.12], ['iron-fence-damaged', 0.08]]);
            const tall = name.startsWith('iron') ? 1.7 : 1.9;
            put(name, tx, ty, { x: p.x, z: p.z, ry, s: 1, sx: 1, sy: tall, sz: 1, tint: 0.85 + r() * 0.2 });
          }
          if (open.length >= 2 || r() < 0.18) put(r() < 0.5 ? 'pillar-square' : 'pillar-large', tx, ty, { x: p.x + open[0][0] * 0.4, z: p.z + open[0][1] * 0.4, s: 1.35, tint: 0.9 + r() * 0.15 });
          // 壁の奥にも少し（向こうが墓地だとわかるように）
          if (r() < 0.35) put(pickW([['gravestone-cross-large', 0.4], ['pine-crooked', 0.35], ['rocks-tall', 0.25]]), tx, ty, { x: p.x - open[0][0] * 0.15 + jx * 0.3, z: p.z - open[0][1] * 0.15 + jz * 0.3, ry: r() * 6.3, s: 1.3 + r() * 0.3, tint: 0.8 + r() * 0.2 });
        } else {
          // 大地図の壁の奥深く（通路から 4 マス以上）は、ときどき木を立てるだけ（描く数を減らす）
          if (big && depth[(ty + M) * TW + tx + M] > 3) { if (r() < 0.07) put('pine-crooked', tx, ty, { x: p.x + jx, z: p.z + jz, ry: r() * 6.3, s: 1.3 + r() * 0.4, tint: 0.7 + r() * 0.2 }); continue; }
          const k = r();
          if (k < 0.28) put(r() < 0.75 ? 'pine-crooked' : 'pine-fall-crooked', tx, ty, { x: p.x + jx, z: p.z + jz, ry: r() * 6.3, s: 1.25 + r() * 0.4, tint: 0.75 + r() * 0.25 });
          else if (k < 0.42) put('rocks-tall', tx, ty, { x: p.x + jx, z: p.z + jz, ry: r() * 6.3, s: 1.4 + r() * 0.5, tint: 0.8 + r() * 0.2 });
          else if (k < 0.56) put(pickW([['gravestone-cross-large', 0.4], ['cross-column', 0.3], ['pillar-obelisk', 0.3]]), tx, ty, { x: p.x + jx, z: p.z + jz, ry: (Math.floor(r() * 4)) * Math.PI / 2 + (r() - 0.5) * 0.3, s: 1.4 + r() * 0.3, tint: 0.8 + r() * 0.2 });
          else if (k < 0.6 && tx % 3 === 0 && ty % 3 === 0) put(r() < 0.6 ? 'crypt-small' : 'crypt-a', tx, ty, { x: p.x, z: p.z, ry: (Math.floor(r() * 4)) * Math.PI / 2, s: 1.45, tint: 0.85 + r() * 0.15 });
          else if (k < 0.7) put('rocks', tx, ty, { x: p.x + jx, z: p.z + jz, ry: r() * 6.3, s: 1.3 + r() * 0.4, tint: 0.75 + r() * 0.2 });
        }
        continue;
      }
      if (t === T.WATER) { put('__water', tx, ty, { x: p.x, z: p.z }); continue; }
      if (t === T.HIGH) put('__high', tx, ty, { x: p.x, z: p.z });
      const y = t === T.HIGH ? 0.5 : 0;
      const onPath = pathMask((tx + M + 0.5) * PPT, (ty + M + 0.5) * PPT) > 0.12;
      if (t === T.BUSH) {
        for (let i = 0; i < 3; i++) put('__tall', tx, ty, { x: p.x + (r() - 0.5) * 0.7, z: p.z + (r() - 0.5) * 0.7, y, s: 1.0 + r() * 0.35, ry: r() * 6.3, tint: 0.3 + r() * 0.1 });
        continue;
      }
      if (onPath) { if (r() < 0.03) put('debris', tx, ty, { x: p.x + jx, z: p.z + jz, y, ry: r() * 6.3, s: 1.3, tint: 0.85 }); continue; }
      const nW = SIDE.filter(([dx, dy]) => tileAt(tx + dx, ty + dy) === T.WALL).length;
      // 明かり（壁ぎわ、ほどよく離して）
      const nearStart = !startLit && Math.hypot(tx - map.start.x, ty - map.start.y) < 4.5;   // スタートのそばには必ず1つ
      if (nW >= 1 && lights.length < LMAX && (nearStart || r() < 0.16) && lights.every(l => Math.hypot(l.tx - tx, l.ty - ty) > LGAP)) {
        if (nearStart) startLit = true;
        const post = r() < 0.4;
        put(post ? 'lightpost-single' : 'fire-basket', tx, ty, { x: p.x + jx * 0.5, z: p.z + jz * 0.5, y, ry: r() * 6.3, s: post ? 1.45 : 1.7, tint: 1 });
        lights.push({ tx, ty, x: p.x + jx * 0.5, z: p.z + jz * 0.5, y: y + (post ? 1.267 * 1.45 - 0.1 : 0.2), post, tile: ty * W + tx });
        continue;
      }
      const k = r();
      if (k < 0.1) put(pickW([['gravestone-round', 0.22], ['gravestone-bevel', 0.18], ['gravestone-broken', 0.18], ['gravestone-cross', 0.14], ['gravestone-decorative', 0.14], ['gravestone-wide', 0.14]]), tx, ty,
        { x: p.x + jx, z: p.z + jz * 0.5, y, ry: (Math.floor(r() * 4)) * Math.PI / 2 + (r() - 0.5) * 0.35, s: 1.45 + r() * 0.2, tint: 0.66 + r() * 0.14 });
      else if (k < 0.13) put(r() < 0.6 ? 'grave' : 'grave-border', tx, ty, { x: p.x, z: p.z, y, ry: (Math.floor(r() * 2)) * Math.PI / 2, s: 1.0, tint: 0.85 + r() * 0.15 });
      else if (k < 0.145) put('coffin-old', tx, ty, { x: p.x + jx, z: p.z + jz, y, ry: r() * 6.3, s: 1.4, tint: 0.85 });
      else if (k < 0.175) put('debris', tx, ty, { x: p.x + jx, z: p.z + jz, y, ry: r() * 6.3, s: 1.3 + r() * 0.3, tint: 0.65 });
      else if (k < 0.19 && nW >= 1) put(r() < 0.5 ? 'candle-multiple' : 'lantern-candle', tx, ty, { x: p.x + jx, z: p.z + jz, y, ry: r() * 6.3, s: 1.6, tint: 1 });
      else if (k < 0.2) put('urn-round', tx, ty, { x: p.x + jx, z: p.z + jz, y, ry: r() * 6.3, s: 1.6, tint: 0.9 });
      else if (k < 0.215 && nW >= 1) put('trunk', tx, ty, { x: p.x + jx, z: p.z + jz, y, ry: r() * 6.3, s: 1.4, tint: 0.8 });
      // 枯れ草（少し）
      if (r() < 0.35) put('__grass', tx, ty, { x: p.x + (r() - 0.5) * 0.9, z: p.z + (r() - 0.5) * 0.9, y, s: 0.7 + r() * 0.4, ry: r() * 6.3, tint: 0.4 + r() * 0.12 });
    }
    // 形ごとにまとめて置く（まだ見ていない場所は field.js の updateFog が暗くする）
    const DARK = new THREE.Color(0.3, 0.32, 0.4);
    const groups = {};
    const groupOf = (ck) => {
      if (!groups[ck]) {
        const g = new THREE.Group();
        const [cx, cy] = ck ? ck.split('_').map(Number) : [0, 0];
        g.userData.cx = (cx + 0.5) * CH - M - W / 2; g.userData.cz = (cy + 0.5) * CH - M - Hh / 2;
        groups[ck] = g; world.scene.add(g);
      }
      return groups[ck];
    };
    const register = (mesh, list, ck) => {
      mesh.frustumCulled = false;
      list.forEach((it, i) => { if (it.tile >= 0) (tileIndex[it.tile] = tileIndex[it.tile] || []).push({ mesh, index: i, base: it.tint == null ? 1 : it.tint }); else mesh.setColorAt(i, DARK.clone().multiplyScalar(it.tint == null ? 1 : it.tint)); });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      groupOf(ck || '').add(mesh);
    };
    let waterTex = null;
    for (const [fullKey, list] of Object.entries(lists)) {
      const [key, ck] = fullKey.split('|');
      let mesh;
      if (key === '__grass') mesh = SC.tuft('grass', list);
      else if (key === '__tall') mesh = SC.tuft('tall', list);
      else if (key === '__water') {
        if (!waterTex) { waterTex = api.W3.TEX.water().clone(); waterTex.needsUpdate = true; }
        const wm = new THREE.MeshLambertMaterial({ map: waterTex, color: 0x4a6a5a, emissive: 0x08140f, transparent: true, opacity: 0.88 });
        const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
        mesh = new THREE.InstancedMesh(g, wm, list.length);
        const d = new THREE.Object3D();
        list.forEach((it, i) => { d.position.set(it.x, 0.04, it.z); d.updateMatrix(); mesh.setMatrixAt(i, d.matrix); mesh.setColorAt(i, new THREE.Color(1, 1, 1)); });
      } else if (key === '__high') {
        const side = api.W3.mat(api.W3.TEX.rock(['#4e4a56', '#46424e', '#56525e']));
        const top = api.W3.mat(api.W3.TEX.floor(['#6a6672', '#625e6a', '#72707c', '#5a5662']));
        mesh = new THREE.InstancedMesh(api.W3.boxGeo(1, 0.6, 1, 1), [side, side, top, side, side, side], list.length);
        const d = new THREE.Object3D();
        list.forEach((it, i) => { d.position.set(it.x, 0.2, it.z); d.updateMatrix(); mesh.setMatrixAt(i, d.matrix); mesh.setColorAt(i, new THREE.Color(1, 1, 1)); });
        mesh.castShadow = true; mesh.receiveShadow = true;
      } else mesh = kscatter(key, list);
      mesh.instanceMatrix.needsUpdate = true;
      register(mesh, list, ck);
    }

    // ---------- 明かり・瘴気・光の粒 ----------
    const ambient = [];
    if (!flameTex) flameTex = sheetTex('img/fx/field_fire_aura_01.webp');
    if (!auraTex) auraTex = sheetTex('img/fx/field_dark_aura_01.webp');
    const explored = (tile) => !api.ex.explored || api.ex.explored[tile] === 1 || api.ex.explored[tile] === true;
    // 光のにじみ（中心が明るい丸。足し算で重ねる）
    if (!glowTex) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,190,110,0.7)'); gr.addColorStop(0.3, 'rgba(255,120,40,0.32)'); gr.addColorStop(1, 'rgba(255,90,20,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      glowTex = new THREE.CanvasTexture(c);
    }
    const cam = () => world.cam.target;
    const nearCam = (x, z, R) => { const c = cam(); return Math.abs(x - c.x) < R && Math.abs(z - c.z) < R; };
    const viewR = () => (world.ortho ? world.cam.dist * 1.1 + 6 : 30);
    const flames = lights.map((l, i) => {
      // かがり火は KanaWorks の炎の輪（根もとを かごに合わせる）、街灯は灯りのにじみだけ
      const fb = l.post ? null : loopBillboard(flameTex, 2.1, { phase: r(), add: true, opacity: 1 });
      if (fb) { fb.mesh.position.set(l.x, l.y - 0.12, l.z); world.scene.add(fb.mesh); }
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      const gs = l.post ? 0.8 : 1.0;
      glow.scale.set(gs, gs, 1); glow.position.set(l.x, l.y + (l.post ? -0.12 : 0.22), l.z); glow.renderOrder = 5;
      world.scene.add(glow);
      return { l, i, fb, glow, gs, on: false };
    });
    // 点光源は数を固定（数を変えると描き方の作り直しで止まるため）。見えている近くの明かりに割り当てる
    const pls = [];
    for (let k = 0; k < Math.min(5, lights.length); k++) { const pl = new THREE.PointLight(0xff8a3a, 0, 7.5, 2); world.scene.add(pl); pls.push(pl); }
    let lt = 0, assigned = [];
    ambient.push({
      update(dt, tt, az) {
        lt -= dt;
        if (lt <= 0) {
          lt = 0.4;
          const R = viewR();
          for (const f of flames) { f.on = explored(f.l.tile) && nearCam(f.l.x, f.l.z, R); if (f.fb) f.fb.mesh.visible = f.on; f.glow.visible = f.on; }
          const c = cam();
          assigned = flames.filter(f => f.on).sort((p, q) => Math.hypot(p.l.x - c.x, p.l.z - c.z) - Math.hypot(q.l.x - c.x, q.l.z - c.z)).slice(0, pls.length);
          pls.forEach((pl, k) => { const f = assigned[k]; if (f) pl.position.set(f.l.x, f.l.y + 0.6, f.l.z); });
        }
        for (const f of flames) {
          if (!f.on) continue;
          if (f.fb) { f.fb.step(dt); f.fb.mesh.rotation.y = az; }
          const fl = Math.sin(tt * 9 + f.i) * 0.1 + Math.sin(tt * 23 + f.i * 3) * 0.05;
          const k = f.gs * (1 + fl * 0.6); f.glow.scale.set(k, k, 1);
        }
        pls.forEach((pl, k) => { const f = assigned[k]; pl.intensity = f ? 2.0 * (1 + Math.sin(tt * 9 + f.i) * 0.1) : 0; });
      },
      dispose() { for (const f of flames) { if (f.fb) { world.scene.remove(f.fb.mesh); f.fb.dispose(); } world.scene.remove(f.glow); f.glow.material.dispose(); } for (const pl of pls) world.scene.remove(pl); },
    });
    // かたまりごとに、カメラの近くだけ描く
    if (big) {
      let gt = 0;
      ambient.push({
        update(dt) {
          gt -= dt; if (gt > 0) return; gt = 0.3;
          const R = viewR() + CH * 0.75;
          for (const g of Object.values(groups)) g.visible = nearCam(g.userData.cx, g.userData.cz, R);
        },
        dispose() {},
      });
    }
    // 墓の上の瘴気（いくつか）
    const listsOf = (name) => Object.entries(lists).filter(([k]) => k.split('|')[0] === name).flatMap(([, v]) => v);
    const graves = listsOf('grave').concat(listsOf('grave-border'), listsOf('gravestone-cross')).filter(it => it.tile >= 0);
    for (let i = 0; i < Math.min(big ? 14 : 4, graves.length); i++) {
      const g = graves[Math.floor(r() * graves.length)];
      const ab = loopBillboard(auraTex, 2.0, { phase: r(), opacity: 0.8, add: true });
      ab.mesh.position.set(g.x, (g.y || 0) + 0.02, g.z);
      world.scene.add(ab.mesh);
      let vt = 0;
      ambient.push({
        update(dt, tt, az) { vt -= dt; if (vt <= 0) { vt = 0.5; ab.mesh.visible = explored(g.tile) && nearCam(g.x, g.z, viewR()); } if (ab.mesh.visible) { ab.step(dt, 0.6); ab.mesh.rotation.y = az; } },
        dispose() { world.scene.remove(ab.mesh); ab.dispose(); },
      });
    }
    // 漂う光の粒（MengTo/Skills の「粒ごとに決まった乱数・まとめて描く」の考え方）
    const N = 80;
    const pos = new Float32Array(N * 3), seeds = [];
    for (let i = 0; i < N; i++) {
      const sx = (r() - 0.5) * 36, sz = (r() - 0.5) * 36;
      seeds.push({ x: sx, z: sz, y0: r() * 2.6, sp: 0.12 + r() * 0.18, ph: r() * 6.3, amp: 0.15 + r() * 0.3 });
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pm = new THREE.PointsMaterial({ color: 0xa8e0d0, size: 0.07, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    const pts = new THREE.Points(pg, pm);
    pts.frustumCulled = false;
    world.scene.add(pts);
    ambient.push({
      update(dt, tt) {
        const c = cam();
        const wrap = (v, o) => o + ((((v - o + 18) % 36) + 36) % 36) - 18;     // カメラのまわり 36 マスの中をめぐる
        for (let i = 0; i < N; i++) {
          const s = seeds[i];
          const y = (s.y0 + tt * s.sp) % 2.8;
          pos[i * 3] = wrap(s.x + Math.sin(tt * 0.7 + s.ph) * s.amp, c.x);
          pos[i * 3 + 1] = 0.15 + y;
          pos[i * 3 + 2] = wrap(s.z + Math.cos(tt * 0.5 + s.ph) * s.amp, c.z);
        }
        pg.attributes.position.needsUpdate = true;
        pm.opacity = 0.55 + Math.sin(tt * 1.3) * 0.15;
      },
      dispose() { world.scene.remove(pts); pg.dispose(); pm.dispose(); for (const g of Object.values(groups)) world.scene.remove(g); },
    });
    if (waterTex) ambient.push({ update(dt, tt) { waterTex.offset.x = (tt * 0.03) % 1; }, dispose() {} });

    // ---------- 月明かりと霧（読みやすい明るさに） ----------
    world.setTimeOfDay(22);
    const fog = new THREE.Color(0x221f33);
    world.scene.background = fog;
    world.scene.fog = new THREE.Fog(fog, 20, 58);
    world.sun.color.set(0xb4bcff); world.sun.intensity = 1.15;
    world.hemi.color.set(0xa4a4e0); world.hemi.groundColor.set(0x2e2a26); world.hemi.intensity = 0.9;
    return { terrainMesh, terrainCols, tileIndex, ambient };
  }

  // ---------- 第35版: 拠点（潰した巣に灯した大きなかがり火）と、その守り（柵・見張り台・罠） ----------
  /** o: 戦いの中の拠点 { x, y, hp, maxHp, fence, tower, trap, lost }。返り値 { group, update(dt, tt, az, seen, alert), dispose } */
  function outpost(world, o, pos, W3) {
    const g = new THREE.Group();
    g.position.copy(pos);
    const part = (name, x, z, ry, s, sy) => {
      const m = new THREE.Mesh(kgeo(name), matFor(name));
      m.position.set(x, 0, z); m.rotation.y = ry || 0; m.scale.set(s, s * (sy || 1), s);
      m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
    };
    // 大きなかがり火と、こちらの旗（青緑）
    part('fire-basket', 0, 0, 0, 2.8);
    const wood = W3.mat(W3.TEX.wood());
    const pole = new THREE.Mesh(W3.boxGeo(0.1, 2.4, 0.1, 1), wood); pole.position.set(0.75, 1.2, -0.55); pole.castShadow = true; g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.48), new THREE.MeshLambertMaterial({ color: 0x3ab8a8, emissive: 0x0a2a26, side: THREE.DoubleSide }));
    flag.position.set(1.13, 2.15, -0.55); g.add(flag);
    // 柵: Lv1 こわれた鉄の柵 / Lv2 鉄の柵 / Lv3 石壁。入口を2か所あけて輪に並べる
    const fenceParts = [];
    const buildFence = (lv) => {
      for (const m of fenceParts) g.remove(m);
      fenceParts.length = 0;
      if (lv <= 0) return;
      const name = lv >= 3 ? 'stone-wall' : lv === 2 ? 'iron-fence' : 'iron-fence-damaged';
      const R = 2.1, N = 12;
      for (let i = 0; i < N; i++) {
        if (i === 2 || i === 8) continue;
        const a = (i + 0.5) / N * Math.PI * 2;
        // 板の向き: 輪の外側を向く（Kenney の壁はマスの奥のふちにあるので、中心へずらす）
        const m = part(name, Math.cos(a) * R, Math.sin(a) * R, -a - Math.PI / 2, 1.15, 1.6);
        m.position.x -= Math.cos(a) * 0.45; m.position.z -= Math.sin(a) * 0.45;
        fenceParts.push(m);
      }
    };
    buildFence(o.fence);
    // 見張り台（木の脚と床と屋根）
    if (o.tower > 0) {
      const t = new THREE.Group();
      const h = 2.2 + o.tower * 0.35;
      for (const [lx, lz] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) { const leg = new THREE.Mesh(W3.boxGeo(0.12, h, 0.12, 1), wood); leg.position.set(lx, h / 2, lz); leg.castShadow = true; t.add(leg); }
      const floor = new THREE.Mesh(W3.boxGeo(1.15, 0.14, 1.15, 1), wood); floor.position.y = h; floor.castShadow = true; t.add(floor);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.95, 0.7, 4), new THREE.MeshLambertMaterial({ color: 0x5a3a2a })); roof.position.y = h + 0.95; roof.rotation.y = Math.PI / 4; roof.castShadow = true; t.add(roof);
      t.position.set(-1.25, 0, -1.25);
      g.add(t);
    }
    // 罠（とがった杭）
    if (o.trap > 0) {
      const spike = new THREE.MeshLambertMaterial({ color: 0x8a8a96 });
      for (let i = 0; i < 3 + o.trap * 2; i++) {
        const a = i / (3 + o.trap * 2) * Math.PI * 2 + 0.3;
        const c = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.38, 4), spike); c.position.set(Math.cos(a) * 2.75, 0.18, Math.sin(a) * 2.75); c.rotation.z = Math.cos(a) * 0.4; c.rotation.x = -Math.sin(a) * 0.4; g.add(c);
      }
    }
    world.scene.add(g);
    // 炎（KanaWorks）と光のにじみ
    if (!flameTex) flameTex = sheetTex('img/fx/field_fire_aura_01.webp');
    const fb = loopBillboard(flameTex, 3.2, { phase: Math.random(), add: true, opacity: 1 });
    fb.mesh.position.set(pos.x, 0.2, pos.z);
    world.scene.add(fb.mesh);
    const glow = glowTex ? new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })) : null;
    if (glow) { glow.scale.set(1.8, 1.8, 1); glow.position.set(pos.x, 0.7, pos.z); glow.renderOrder = 5; world.scene.add(glow); }
    // 耐久のバー（襲われているときと、傷ついているとき）
    const barBg = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.16), new THREE.MeshBasicMaterial({ color: 0x1a1420, depthTest: false, transparent: true, opacity: 0.85 }));
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(1.56, 0.11), new THREE.MeshBasicMaterial({ color: 0xffb84a, depthTest: false }));
    bar.geometry.translate(0.78, 0, 0);
    const barG = new THREE.Group(); barG.add(barBg); barG.add(bar); bar.position.x = -0.78; bar.position.z = 0.01;
    barBg.renderOrder = bar.renderOrder = 9;
    barG.position.set(pos.x, 3.6, pos.z);
    world.scene.add(barG);
    let lastFence = o.fence;
    return {
      o,
      update(dt, tt, az, seen, alert) {
        g.visible = seen;
        const lit = seen && !o.lost;
        fb.mesh.visible = lit; if (glow) glow.visible = lit;
        flag.visible = !o.lost;
        if (lit) { fb.step(dt); fb.mesh.rotation.y = az; if (glow) { const k = 1.8 * (1 + Math.sin(tt * 8) * 0.06); glow.scale.set(k, k, 1); } }
        flag.rotation.y = Math.sin(tt * 2 + o.id) * 0.25;
        const k = Math.max(0, o.hp / o.maxHp);
        barG.visible = seen && !o.lost && (alert || k < 0.999);
        barG.rotation.y = az;
        bar.scale.x = Math.max(0.001, k);
        bar.material.color.set(k < 0.35 ? 0xff5a4a : alert ? 0xffb84a : 0x7ae0a0);
        if (o.fence !== lastFence) { lastFence = o.fence; buildFence(o.fence); }
      },
      dispose() { world.scene.remove(g); world.scene.remove(fb.mesh); fb.dispose(); if (glow) { world.scene.remove(glow); glow.material.dispose(); } world.scene.remove(barG); },
    };
  }

  root.FieldNecro = { build, outpost };
})(window);
