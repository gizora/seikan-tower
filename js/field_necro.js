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
  let kMat = null, flameTex = null, auraTex = null, glowTex = null, smokeTex = null, leafTex = null, barkTex = null, aoTex = null;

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
    'grave': 0x3e3836, 'grave-border': 0x48403e, 'coffin-old': 0x4a4246, 'trunk': 0x6a5e5a,
    // 第37版: 墓石は明るい紫に浮くので、灰色に寄せる
    'gravestone-round': 0x8e8c94, 'gravestone-bevel': 0x8e8c94, 'gravestone-broken': 0x8e8c94, 'gravestone-cross': 0x8e8c94, 'gravestone-decorative': 0x8e8c94, 'gravestone-wide': 0x8e8c94, 'gravestone-cross-large': 0x8e8c94, 'cross-column': 0x8e8c94, 'pillar-obelisk': 0x8e8c94, 'debris': 0x8a8890, 'urn-round': 0x8a8890,
  };
  const mutedMats = {};
  // 第38版: 色見本の赤が強い部品は、絵の色を使わず土の色だけにする（形は残す）
  const PLAIN = { 'grave': 0x3a332e, 'grave-border': 0x45403a, 'coffin-old': 0x3c3438 };
  function matFor(name) {
    if (PLAIN[name]) { if (!mutedMats[name]) mutedMats[name] = new THREE.MeshLambertMaterial({ color: PLAIN[name] }); return mutedMats[name]; }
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

  // ---------- 第38版: ドットの葉の木（幹 + 葉のかたまり 3 つ。葉は風で揺れる） ----------
  function canvasTex(w, h, paint) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); paint(g, w, h);
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace; else t.encoding = THREE.sRGBEncoding;
    return t;
  }
  function leafTexture() {
    if (leafTex) return leafTex;
    let sd = 97; const rr = () => { sd = (sd * 1103515245 + 12345) % 2147483648; return sd / 2147483648; };
    const pal = ['#2a4438', '#30503f', '#385a46', '#42644a', '#4e6a48', '#5c6c44', '#6a6a40'];
    leafTex = canvasTex(32, 32, (g, w, h) => {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const ex = Math.min(x, w - 1 - x, y, h - 1 - y);                  // ふちからの距離
        const hole = rr() < (ex < 2 ? 0.55 : ex < 4 ? 0.18 : 0.05);       // ふちはまばら（ギザギザ）
        if (hole) continue;
        const k = Math.min(pal.length - 1, Math.floor(rr() * 3 + (h - y) / h * 4));   // 上ほど明るい
        g.fillStyle = pal[k]; g.fillRect(x, y, 1, 1);
      }
    });
    return leafTex;
  }
  function barkTexture() {
    if (barkTex) return barkTex;
    let sd = 31; const rr = () => { sd = (sd * 1103515245 + 12345) % 2147483648; return sd / 2147483648; };
    const pal = ['#3a2c24', '#44342a', '#4e3c30', '#33261f'];
    barkTex = canvasTex(8, 16, (g, w, h) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { g.fillStyle = pal[(x % 3 === 0 ? 3 : Math.floor(rr() * 3))]; g.fillRect(x, y, 1, 1); } });
    return barkTex;
  }
  /** いくつかの形を 1 つにまとめる（位置・法線・UV だけ） */
  function concatGeo(parts) {
    const pos = [], nor = [], uv = [];
    for (const g0 of parts) {
      const g = g0.index ? g0.toNonIndexed() : g0;
      pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array);
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return out;
  }
  let treeGeo = null;
  function pixelTrees(items) {
    if (!treeGeo) {
      const trunk = new THREE.BoxGeometry(0.2, 1.5, 0.2); trunk.translate(0, 0.75, 0);
      const br = new THREE.BoxGeometry(0.12, 0.6, 0.12); br.rotateZ(0.7); br.translate(0.22, 1.05, 0);
      const c1 = new THREE.BoxGeometry(1.15, 0.85, 1.15); c1.translate(0, 1.7, 0);
      const c2 = new THREE.BoxGeometry(0.85, 0.65, 0.85); c2.translate(0.12, 2.3, -0.1);
      const c3 = new THREE.BoxGeometry(0.75, 0.55, 0.75); c3.translate(-0.38, 1.45, 0.32);
      treeGeo = { trunk: concatGeo([trunk, br]), crown: concatGeo([c1, c2, c3]) };
    }
    const leaf = SC_().windify(new THREE.MeshLambertMaterial({ map: leafTexture(), alphaTest: 0.5, side: THREE.DoubleSide }), 0.05, 1.2);
    const bark = new THREE.MeshLambertMaterial({ map: barkTexture() });
    const mk = (geo, mat) => {
      const m = new THREE.InstancedMesh(geo, mat, Math.max(1, items.length));
      m.count = items.length;
      const d = new THREE.Object3D(), c = new THREE.Color();
      items.forEach((it, i) => {
        d.position.set(it.x, it.y || 0, it.z); d.rotation.set(0, it.ry || 0, 0);
        const sc = (it.s || 1) * 0.8; d.scale.set(sc, sc, sc); d.updateMatrix();
        m.setMatrixAt(i, d.matrix); const k = it.tint == null ? 1 : it.tint; m.setColorAt(i, c.setRGB(k, k, k));
      });
      m.castShadow = true; m.receiveShadow = true;
      return m;
    };
    const crown = mk(treeGeo.crown, leaf);
    crown.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafTexture(), alphaTest: 0.5 });   // 影も葉の形に
    return [mk(treeGeo.trunk, bark), crown];
  }
  const SC_ = () => root.Scenery;
  /** 根もとのやわらかい影（丸い黒のぼかし） */
  function aoDecals(items) {
    if (!aoTex) aoTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,0.62)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
    const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
    const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, depthWrite: false, color: 0x000000 }), Math.max(1, items.length));
    m.count = items.length;
    const d = new THREE.Object3D();
    items.forEach((it, i) => { d.position.set(it.x, it.y, it.z); d.rotation.set(0, 0, 0); d.scale.set(it.s * 1.6, 1, it.s * 1.6); d.updateMatrix(); m.setMatrixAt(i, d.matrix); m.setColorAt(i, new THREE.Color(1, 1, 1)); });
    m.renderOrder = 1;
    return m;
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

  // ---------- 第37版: 段差のあるブロックの地形（質感はトーン・マテリアルガチャ / Gemini の絵を 1 枚にまとめた atlas） ----------
  // 1 つの素材は 128 ドット = 4×4 マス。並びは tests/build_necro_tex.py の ORDER と同じ
  const CELLS = { grass: 0, bones: 1, cobble: 2, dirt: 3, mossy: 4, cliff: 5, wall: 6, water: 7 };
  let atlasTex = null, atlasN = null;
  function atlasMaterial() {
    if (!atlasTex) {
      const L = new THREE.TextureLoader();
      const prep = (t, srgb) => { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; if (srgb) { if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace; else t.encoding = THREE.sRGBEncoding; } return t; };
      atlasTex = prep(L.load('img/necro/atlas.png'), true);
      atlasN = prep(L.load('img/necro/atlas_n.png'), false);
    }
    // 光をドットごとに計算する（凹凸が光で浮き出る・かがり火が地面を照らす）
    return new THREE.MeshPhongMaterial({ map: atlasTex, normalMap: atlasN, normalScale: new THREE.Vector2(0.9, 0.9), vertexColors: true, shininess: 8, specular: 0x0c0c10 });
  }
  function buildBlocks(o) {
    const { W, Hh, M, TW, TH, T, tileAt, heightOf, depthAt, isPath, toWorld, r } = o;
    const pos = [], nor = [], uv = [], col = [], idx = [];
    const tileVerts = new Map();          // マス → [頂点の番号]（まだ見ていない場所を暗くする）
    const base = [];                      // 頂点のもとの明るさ（壁ぎわを少し暗く = かげり）
    const E = 0.5 / 128;                  // となりの絵がにじまないよう、半ドット内側
    const cellUV = (cell, fu, fv) => { const q = cell % 3, rr = Math.floor(cell / 3); fu = E + fu * (1 - 2 * E); fv = E + fv * (1 - 2 * E); return [(q + fu) / 3, 1 - (rr + 1) / 3 + fv / 3]; };
    const m4 = (v) => ((v % 4) + 4) % 4;
    const quad = (key, cell, P, N, UVs, shades) => {
      const v0 = pos.length / 3;
      for (let k = 0; k < 4; k++) { pos.push(P[k][0], P[k][1], P[k][2]); nor.push(N[0], N[1], N[2]); const t = cellUV(cell, UVs[k][0], UVs[k][1]); uv.push(t[0], t[1]); const sh = shades ? shades[k] : 1; col.push(sh, sh, sh); base.push(sh); }
      idx.push(v0, v0 + 2, v0 + 1, v0 + 1, v0 + 2, v0 + 3);
      let list = tileVerts.get(key); if (!list) tileVerts.set(key, list = []);
      list.push(v0, v0 + 1, v0 + 2, v0 + 3);
    };
    const isWallLike = (tx, ty) => tileAt(tx, ty) === T.WALL;
    for (let ty = -M; ty < Hh + M; ty++) for (let tx = -M; tx < W + M; tx++) {
      const t = tileAt(tx, ty), h = heightOf(tx, ty);
      const c = toWorld(tx, ty, o.map);
      const x0 = c.x - 0.5, x1 = c.x + 0.5, z0 = c.z - 0.5, z1 = c.z + 0.5;
      const key = (ty + M) * TW + tx + M;
      const u0 = m4(tx) / 4, u1 = u0 + 0.25, v0 = 1 - (m4(ty) + 1) / 4, v1 = v0 + 0.25;
      // 上の面（第45版: o.topCell があればそれで選ぶ。氷の国 field_frost.js が使う）
      let cell = o.topCell ? o.topCell(tx, ty, t) : null;
      if (cell != null) { /* 渡された選び方 */ }
      else if (t === T.WALL) cell = depthAt(tx, ty) <= 1 ? CELLS.mossy : ((tx * 5 + ty * 3) % 7 === 0 ? CELLS.dirt : CELLS.mossy);
      else if (t === T.WATER) cell = CELLS.water;
      else if (t === T.HIGH) cell = CELLS.mossy;
      else if (isPath(tx, ty)) cell = CELLS.cobble;
      else {
        const nearW = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => isWallLike(tx + dx, ty + dy));
        const k = r();
        cell = nearW && k < 0.35 ? CELLS.dirt : k < 0.09 ? CELLS.bones : CELLS.grass;
      }
      // 床の角は、隣が高いほど少し暗く（壁ぎわのかげり）
      const shadeAt = (cx, cz) => {
        if (t === T.WALL) return 1;
        let s = 1;
        for (const [dx, dy] of [[cx, 0], [0, cz], [cx, cz]]) if (heightOf(tx + dx, ty + dy) > h + 0.1) s -= 0.13;
        return Math.max(0.6, s);
      };
      quad(key, cell, [[x0, h, z0], [x1, h, z0], [x0, h, z1], [x1, h, z1]], [0, 1, 0],
        [[u0, v1], [u1, v1], [u0, v0], [u1, v0]], [shadeAt(-1, -1), shadeAt(1, -1), shadeAt(-1, 1), shadeAt(1, 1)]);
      // 横の面（隣が低いところだけ）
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nh = heightOf(tx + dx, ty + dy);
        if (nh >= h - 0.01) continue;
        const nt = tileAt(tx + dx, ty + dy);
        const side = o.sideCell ? o.sideCell(tx, ty, t, dx, dy, nt) : t === T.WALL ? ((isPath(tx + dx, ty + dy) || depthAt(tx, ty) >= 2 || nt === T.HIGH) ? (depthAt(tx, ty) >= 2 ? CELLS.cliff : CELLS.wall) : CELLS.cliff)
          : t === T.HIGH ? CELLS.wall : CELLS.dirt;
        let P;
        if (dx > 0) P = [[x1, h, z1], [x1, h, z0], [x1, nh, z1], [x1, nh, z0]];
        else if (dx < 0) P = [[x0, h, z0], [x0, h, z1], [x0, nh, z0], [x0, nh, z1]];
        else if (dy > 0) P = [[x0, h, z1], [x1, h, z1], [x0, nh, z1], [x1, nh, z1]];
        else P = [[x1, h, z0], [x0, h, z0], [x1, nh, z0], [x0, nh, z0]];
        // 横は辺に沿った位置（4 マスでくり返す）、縦は高さに合わせる
        const fv = (y) => Math.min(1, Math.max(0, (y + 0.3) / 4));
        const a0 = (dx !== 0 ? m4(ty) : m4(tx)) / 4, a1 = a0 + 0.25;
        const U = [[a0, fv(h)], [a1, fv(h)], [a0, fv(nh)], [a1, fv(nh)]];
        // 下の方を少し暗く（地面に近いほど影）
        quad(key, side, P, [dx, 0, dy], U, [0.95, 0.95, 0.62, 0.62]);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const cols = new Float32Array(col);
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, o.material || atlasMaterial());
    mesh.castShadow = true; mesh.receiveShadow = true;
    // まだ見ていない場所を暗くする（field.js の updateFog から呼ぶ）。seen(tx, ty) → 見たか
    mesh.userData.fog = (seen, dark) => {
      for (const [key, list] of tileVerts) {
        const tx = (key % TW) - M, ty = Math.floor(key / TW) - M;
        const lit = seen(tx, ty);
        for (const v of list) { const b = base[v]; cols[v * 3] = lit ? b : dark.r * b; cols[v * 3 + 1] = lit ? b : dark.g * b; cols[v * 3 + 2] = lit ? b : dark.b * b; }
      }
      geo.attributes.color.needsUpdate = true;
    };
    return { mesh, cols };
  }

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
    // 道（スタートから出口・巣・拠点へ）: 道のマスと、ときどきその隣
    const trails = trailPaths(map);
    const onPathSet = new Set();
    for (const tr of trails) for (const p of tr) {
      onPathSet.add(p.y * W + p.x);
      for (const [dx, dy] of [[1, 0], [0, 1]]) { const nx = p.x + dx, ny = p.y + dy; if (nx < W && ny < Hh && passable(tileAt(nx, ny)) && ((nx * 7 + ny * 13) % 3 === 0)) onPathSet.add(ny * W + nx); }
    }
    const isPath = (tx, ty) => tx >= 0 && ty >= 0 && tx < W && ty < Hh && onPathSet.has(ty * W + tx);
    // 壁の深さ（通れる場所からの距離）→ 段々の崖の高さ
    const depth = new Uint8Array(TW * TH).fill(255);
    {
      const q = [];
      for (let ty = -M; ty < Hh + M; ty++) for (let tx = -M; tx < W + M; tx++) if (passable(tileAt(tx, ty)) || tileAt(tx, ty) === T.WATER) { const i = (ty + M) * TW + tx + M; depth[i] = 0; q.push(i); }
      for (let k = 0; k < q.length; k++) {
        const i = q[k], x = i % TW, y = (i / TW) | 0;
        if (depth[i] >= 6) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= TW || ny >= TH) continue; const j = ny * TW + nx; if (depth[j] === 255) { depth[j] = depth[i] + 1; q.push(j); } }
      }
    }
    const depthAt = (tx, ty) => (tx < -M || ty < -M || tx >= W + M || ty >= Hh + M) ? 9 : depth[(ty + M) * TW + tx + M];
    const H_WALL = [0, 0.9, 1.5, 2.1];
    const heightOf = (tx, ty) => {
      const t = tileAt(tx, ty);
      if (t === T.WALL) return H_WALL[Math.min(3, depthAt(tx, ty))];
      if (t === T.HIGH) return 0.5;
      if (t === T.WATER) return -0.2;
      return 0;
    };
    const blocks = buildBlocks({ W, Hh, M, TW, TH, T, tileAt, heightOf, depthAt, isPath, map, toWorld, r });
    const terrainMesh = blocks.mesh, terrainCols = blocks.cols;
    world.scene.add(terrainMesh);

    // ---------- 置くもの ----------
    const tileIndex = new Array(W * Hh);
    const lists = {};
    const AO_R = { '__tree': 1.0, 'crypt-small': 1.25, 'crypt-a': 1.25, 'rocks-tall': 0.75, 'rocks': 0.6, 'gravestone-cross-large': 0.6, 'cross-column': 0.6, 'pillar-obelisk': 0.55, 'coffin-old': 0.7, 'grave': 0.75, 'grave-border': 0.75, 'trunk': 0.55, 'fire-basket': 0.6, 'lightpost-single': 0.45 };
    const put = (key, tx, ty, it) => {
      const base = key;
      if (big) key += '|' + Math.floor((tx + M) / CH) + '_' + Math.floor((ty + M) / CH);
      const tile = (tx >= 0 && ty >= 0 && tx < W && ty < Hh) ? ty * W + tx : -1;
      (lists[key] = lists[key] || []).push(Object.assign(it, { tile }));
      // 第38版: 根もとの影（草・柵・影そのものには付けない）
      const ar = AO_R[base] || (base.startsWith('gravestone') || base === 'urn-round' || base === 'debris' || base.startsWith('candle') || base.startsWith('lantern') ? 0.45 : 0);
      if (ar) { const ak = '__ao' + key.slice(base.length); (lists[ak] = lists[ak] || []).push({ x: it.x, z: it.z, y: (it.y || 0) + 0.015, s: ar * (it.s ? Math.min(1.4, 0.6 + it.s * 0.35) : 1), tile }); }
    };
    const pickW = (pairs) => { let k = r(), s = 0; for (const [name, w] of pairs) { s += w; if (k < s) return name; } return pairs[pairs.length - 1][0]; };
    const SIDE = [[0, 1, Math.PI], [0, -1, 0], [1, 0, -Math.PI / 2], [-1, 0, Math.PI / 2]];   // 隣（dx, dy）と、壁の板をそちらへ向ける回転
    const lights = [];
    let startLit = false;
    const LMAX = big ? 40 : 12, LGAP = big ? 7 : 5;
    for (let ty = -M; ty < Hh + M; ty++) for (let tx = -M; tx < W + M; tx++) {
      const t = tileAt(tx, ty);
      const p = toWorld(tx, ty, map);
      const jx = (r() - 0.5) * 0.4, jz = (r() - 0.5) * 0.4;
      if (t === T.WALL) {
        const wy = heightOf(tx, ty), dep = depthAt(tx, ty);
        const open = SIDE.filter(([dx, dy]) => passable(tileAt(tx + dx, ty + dy)));
        if (open.length) {
          // 通路に面した崖のふち: ときどき鉄の柵、ときどき墓石や枯れ木
          for (const [, , ry] of open) if (r() < 0.22) put(r() < 0.6 ? 'iron-fence' : 'iron-fence-damaged', tx, ty, { x: p.x, z: p.z, y: wy, ry, s: 1, sy: 1.25, tint: 0.85 + r() * 0.2 });
          if (r() < 0.3) put(pickW([['gravestone-cross-large', 0.35], ['__tree', 0.35], ['rocks', 0.3]]), tx, ty, { x: p.x - open[0][0] * 0.15 + jx * 0.3, z: p.z - open[0][1] * 0.15 + jz * 0.3, y: wy, ry: r() * 6.3, s: 1.2 + r() * 0.3, tint: 0.8 + r() * 0.2 });
        } else {
          // 崖の奥（高い段）は、木と岩をまばらに（大地図は描く数を減らす）
          if (dep > 3) { if (r() < (big ? 0.07 : 0.14)) put('__tree', tx, ty, { x: p.x + jx, z: p.z + jz, y: wy, ry: r() * 6.3, s: 1.3 + r() * 0.4, tint: 0.7 + r() * 0.2 }); continue; }
          const k = r();
          if (k < 0.22) put('__tree', tx, ty, { x: p.x + jx, z: p.z + jz, y: wy, ry: r() * 6.3, s: 1.25 + r() * 0.4, tint: 0.75 + r() * 0.25 });
          else if (k < 0.3) put('rocks-tall', tx, ty, { x: p.x + jx, z: p.z + jz, y: wy, ry: r() * 6.3, s: 1.2 + r() * 0.4, tint: 0.8 + r() * 0.2 });
          else if (k < 0.4) put(pickW([['gravestone-cross-large', 0.4], ['cross-column', 0.3], ['pillar-obelisk', 0.3]]), tx, ty, { x: p.x + jx, z: p.z + jz, y: wy, ry: (Math.floor(r() * 4)) * Math.PI / 2 + (r() - 0.5) * 0.3, s: 1.3 + r() * 0.3, tint: 0.8 + r() * 0.2 });
          else if (k < 0.44 && tx % 3 === 0 && ty % 3 === 0) put(r() < 0.6 ? 'crypt-small' : 'crypt-a', tx, ty, { x: p.x, z: p.z, y: wy, ry: (Math.floor(r() * 4)) * Math.PI / 2, s: 1.4, tint: 0.85 + r() * 0.15 });
          else if (k < 0.5) put('__grass', tx, ty, { x: p.x + jx, z: p.z + jz, y: wy, s: 0.8 + r() * 0.4, ry: r() * 6.3, tint: 0.4 + r() * 0.12 });
        }
        continue;
      }
      if (t === T.WATER) continue;
      const y = t === T.HIGH ? 0.5 : 0;
      const onPath = isPath(tx, ty);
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
      if (k < 0.065) put(pickW([['gravestone-round', 0.22], ['gravestone-bevel', 0.18], ['gravestone-broken', 0.18], ['gravestone-cross', 0.14], ['gravestone-decorative', 0.14], ['gravestone-wide', 0.14]]), tx, ty,
        { x: p.x + jx, z: p.z + jz * 0.5, y, ry: (Math.floor(r() * 4)) * Math.PI / 2 + (r() - 0.5) * 0.35, s: 1.45 + r() * 0.2, tint: 0.66 + r() * 0.14 });
      else if (k < 0.13) put(r() < 0.6 ? 'grave' : 'grave-border', tx, ty, { x: p.x, z: p.z, y, ry: (Math.floor(r() * 2)) * Math.PI / 2, s: 1.0, tint: 0.85 + r() * 0.15 });
      else if (k < 0.145) put('coffin-old', tx, ty, { x: p.x + jx, z: p.z + jz, y, ry: r() * 6.3, s: 1.4, tint: 0.85 });
      else if (k < 0.175) put('debris', tx, ty, { x: p.x + jx, z: p.z + jz, y, ry: r() * 6.3, s: 1.3 + r() * 0.3, tint: 0.65 });
      else if (k < 0.19 && nW >= 1) { const lan = r() < 0.5; put(lan ? 'lantern-candle' : 'candle-multiple', tx, ty, { x: p.x + jx, z: p.z + jz, y, ry: r() * 6.3, s: 1.6, tint: 1 }); lights.push({ tx: -99, ty: -99, x: p.x + jx, z: p.z + jz, y: y + (lan ? 0.42 : 0.3), small: true, tile: ty * W + tx }); }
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
      if (key === '__grass') mesh = SC.tuft(r() < 0.5 ? 'grass' : 'ghost', list);   // 第38版: 青白い花もまぜる
      else if (key === '__tall') mesh = SC.tuft('tall', list);
      else if (key === '__tree') { const [trunk, crown] = pixelTrees(list); trunk.instanceMatrix.needsUpdate = true; register(trunk, list, ck); mesh = crown; }
      else if (key === '__ao') mesh = aoDecals(list);
      else if (key === '__water_unused') {
        if (!waterTex) { waterTex = api.W3.TEX.water().clone(); waterTex.needsUpdate = true; }
        const wm = new THREE.MeshLambertMaterial({ map: waterTex, color: 0x4a6a5a, emissive: 0x08140f, transparent: true, opacity: 0.88 });
        const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
        mesh = new THREE.InstancedMesh(g, wm, list.length);
        const d = new THREE.Object3D();
        list.forEach((it, i) => { d.position.set(it.x, 0.04, it.z); d.updateMatrix(); mesh.setMatrixAt(i, d.matrix); mesh.setColorAt(i, new THREE.Color(1, 1, 1)); });
      } else if (key === '__high_unused') {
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
      const fb = (l.post || l.small) ? null : loopBillboard(flameTex, 2.1, { phase: r(), add: true, opacity: 1 });
      if (fb) { fb.mesh.position.set(l.x, l.y - 0.12, l.z); world.scene.add(fb.mesh); }
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      const gs = l.small ? 0.5 : l.post ? 0.8 : 1.0;
      glow.scale.set(gs, gs, 1); glow.position.set(l.x, l.y + (l.small ? 0 : l.post ? -0.12 : 0.22), l.z); glow.renderOrder = 5;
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
        pls.forEach((pl, k) => { const f = assigned[k]; pl.intensity = f ? 2.6 * (1 + Math.sin(tt * 9 + f.i) * 0.1) : 0; });
      },
      dispose() { for (const f of flames) { if (f.fb) { world.scene.remove(f.fb.mesh); f.fb.dispose(); } world.scene.remove(f.glow); f.glow.material.dispose(); } for (const pl of pls) world.scene.remove(pl); },
    });
    // 第38版: かがり火の煙
    if (!smokeTex) {
      const c = document.createElement('canvas'); c.width = c.height = 32;
      const g = c.getContext('2d'), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
      gr.addColorStop(0, 'rgba(170,170,185,0.9)'); gr.addColorStop(0.6, 'rgba(120,120,140,0.35)'); gr.addColorStop(1, 'rgba(90,90,110,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
      smokeTex = new THREE.CanvasTexture(c);
    }
    const puffs = [];
    for (let k = 0; k < 18; k++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, transparent: true, depthWrite: false, opacity: 0 }));
      sp.visible = false; sp.renderOrder = 3; world.scene.add(sp);
      puffs.push({ sp, life: 0, age: 1, vx: 0 });
    }
    let smokeT = 0;
    ambient.push({
      update(dt) {
        const fires = flames.filter(f => f.on && f.fb);
        smokeT -= dt;
        if (smokeT <= 0 && fires.length) {
          smokeT = 0.28;
          const p = puffs.find(q => q.age >= q.life);
          if (p) { const f = fires[Math.floor(Math.random() * fires.length)]; p.sp.position.set(f.l.x + (Math.random() - 0.5) * 0.2, f.l.y + 0.6, f.l.z + (Math.random() - 0.5) * 0.2); p.life = 2.6 + Math.random() * 1.2; p.age = 0; p.vx = (Math.random() - 0.5) * 0.15; p.sp.visible = true; }
        }
        for (const p of puffs) {
          if (p.age >= p.life) { p.sp.visible = false; continue; }
          p.age += dt;
          const k = p.age / p.life;
          p.sp.position.y += dt * 0.55; p.sp.position.x += dt * (p.vx + 0.08);
          const sc = 0.35 + k * 0.9; p.sp.scale.set(sc, sc, 1);
          p.sp.material.opacity = Math.min(1, k * 5) * (1 - k) * 0.32;
        }
      },
      dispose() { for (const p of puffs) { world.scene.remove(p.sp); p.sp.material.dispose(); } },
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
    world.sun.color.set(0xbcc4ff); world.sun.intensity = 1.4;   // 第45版: 少し暗くして、明かりのまわりを引き立てる（1.6 / 1.35 → 1.4 / 1.05）
    world.hemi.color.set(0xa4a4e0); world.hemi.groundColor.set(0x2e2a26); world.hemi.intensity = 1.05;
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

  root.FieldNecro = { build, outpost, buildBlocks, canvasTex, aoDecals, concatGeo };   // 第45版: 段差の地形などを氷の国でも使う
})(window);
