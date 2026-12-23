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

  // ---------- 第37版: 段差のあるブロックの地形。第47版からは材質（o.material）と面の選び方（o.topCell / o.sideCell）を field_stage.js が渡す ----------
  const CELLS = { grass: 0, bones: 1, cobble: 2, dirt: 3, mossy: 4, cliff: 5, wall: 6, water: 7 };
  function buildBlocks(o) {
    const { W, Hh, M, TW, TH, T, tileAt, heightOf, depthAt, isPath, toWorld, r } = o;
    const pos = [], nor = [], uv = [], col = [], idx = [];
    const WHITE = [1, 1, 1];
    const tileVerts = new Map();          // マス → [頂点の番号]（まだ見ていない場所を暗くする）
    const tints = []; let tintNow = null; // 第87版: マスごとの色（o.tint。100 階の世界のかけら）
    const base = [];                      // 頂点のもとの明るさ（壁ぎわを少し暗く = かげり）
    const E = 0.5 / 128;                  // となりの絵がにじまないよう、半ドット内側
    const cellUV = (cell, fu, fv) => { const q = cell % 3, rr = Math.floor(cell / 3); fu = E + fu * (1 - 2 * E); fv = E + fv * (1 - 2 * E); return [(q + fu) / 3, 1 - (rr + 1) / 3 + fv / 3]; };
    const m4 = (v) => ((v % 4) + 4) % 4;
    const quad = (key, cell, P, N, UVs, shades) => {
      const v0 = pos.length / 3;
      for (let k = 0; k < 4; k++) { pos.push(P[k][0], P[k][1], P[k][2]); nor.push(N[0], N[1], N[2]); const t = cellUV(cell, UVs[k][0], UVs[k][1]); uv.push(t[0], t[1]); const sh = shades ? shades[k] : 1; if (tintNow) col.push(sh * tintNow[0], sh * tintNow[1], sh * tintNow[2]); else col.push(sh, sh, sh); base.push(sh); tints.push(tintNow); }
      idx.push(v0, v0 + 2, v0 + 1, v0 + 1, v0 + 2, v0 + 3);
      let list = tileVerts.get(key); if (!list) tileVerts.set(key, list = []);
      list.push(v0, v0 + 1, v0 + 2, v0 + 3);
    };
    const isWallLike = (tx, ty) => tileAt(tx, ty) === T.WALL;
    const cornerOf = (tx, ty, h) => (o.cornerH && o.cornerH(tx, ty)) || [h, h, h, h];
    const slopeN = (c) => { const sx = ((c[1] + c[3]) - (c[0] + c[2])) / 2, sz = ((c[2] + c[3]) - (c[0] + c[1])) / 2, l = Math.hypot(sx, 1, sz); return [-sx / l, 1 / l, -sz / l]; };
    for (let ty = -M; ty < Hh + M; ty++) for (let tx = -M; tx < W + M; tx++) {
      const t = tileAt(tx, ty), h = heightOf(tx, ty);
      tintNow = o.tint ? o.tint(tx, ty) : null;
      if (o.hang && t === T.WATER) continue;   // 第85版: 空のマスには何も描かない
      const c = toWorld(tx, ty, o.map);
      const x0 = c.x - 0.5, x1 = c.x + 0.5, z0 = c.z - 0.5, z1 = c.z + 0.5;
      const key = (ty + M) * TW + tx + M;
      const u0 = m4(tx) / 4, u1 = u0 + 0.25, v0 = 1 - (m4(ty) + 1) / 4, v1 = v0 + 0.25;
      // 上の面（o.topCell で選ぶ。field_stage.js が渡す）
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
        if (t === T.WALL && !(o.propFloor && o.propFloor(tx, ty))) return o.wallTop || o.wallK || 1;
        let s = o.lvShade ? o.lvShade(tx, ty) : 1;   // 第81版: 暗い区域では、高い段ほど明るい
        for (const [dx, dy] of [[cx, 0], [0, cz], [cx, cz]]) if (heightOf(tx + dx, ty + dy) > h + 0.1) s -= o.footShade || 0.13;
        return Math.max(0.6, s);
      };
      const trim = o.edgeTrim && !(o.stairOf && o.stairOf(tx, ty)) && (t !== T.WALL || o.wallTrim) && t !== T.WATER;   // 第81版: 段のふちの明るい線
      if (trim) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nt = tileAt(tx + dx, ty + dy);
        if (nt === T.WALL || heightOf(tx + dx, ty + dy) > h - 0.3 || (o.cornerH && (o.cornerH(tx, ty) || o.cornerH(tx + dx, ty + dy)))) continue;
        const e = o.edgeTrim.e || 0.09, yy = h + 0.012, xa = dx > 0 ? x1 - e : x0, xb = dx < 0 ? x0 + e : x1, za = dy > 0 ? z1 - e : z0, zb = dy < 0 ? z0 + e : z1;
        quad(key, o.edgeTrim.cell, [[xa, yy, za], [xb, yy, za], [xa, yy, zb], [xb, yy, zb]], [0, 1, 0], [[u0, v1], [u1, v1], [u0, v0], [u1, v0]], [o.edgeTrim.k, o.edgeTrim.k, o.edgeTrim.k, o.edgeTrim.k]);
      }
      const sd = o.stairOf ? o.stairOf(tx, ty) : null;
      if (sd) {   // 第81版: 石の階段。4 つの段を、面・けあげ・わきの面で作る
        const S = 4, a0 = m4(tx) / 4;
        for (let s = 0; s < S; s++) {
          const p0 = s / S, p1 = (s + 1) / S, yy = h + (s + 1) / S * o.stepH, yb = h + s / S * o.stepH;
          const xa = sd[0] > 0 ? x0 + p0 : sd[0] < 0 ? x1 - p1 : x0, xb = sd[0] > 0 ? x0 + p1 : sd[0] < 0 ? x1 - p0 : x1;
          const za = sd[1] > 0 ? z0 + p0 : sd[1] < 0 ? z1 - p1 : z0, zb = sd[1] > 0 ? z0 + p1 : sd[1] < 0 ? z1 - p0 : z1;
          const U = (x, z) => [u0 + (x - x0) * 0.25, v1 - (z - z0) * 0.25];
          quad(key, cell, [[xa, yy, za], [xb, yy, za], [xa, yy, zb], [xb, yy, zb]], [0, 1, 0], [U(xa, za), U(xb, za), U(xa, zb), U(xb, zb)], [1.12, 1.12, 1.12, 1.12]);
          {   // 踏み面の先の明るい線
            const e = 0.05, na = sd[0] > 0 ? [xa, xa + e, za, zb] : sd[0] < 0 ? [xb - e, xb, za, zb] : sd[1] > 0 ? [xa, xb, za, za + e] : [xa, xb, zb - e, zb], y2 = yy + 0.008;
            quad(key, cell, [[na[0], y2, na[2]], [na[1], y2, na[2]], [na[0], y2, na[3]], [na[1], y2, na[3]]], [0, 1, 0], [U(na[0], na[2]), U(na[1], na[2]), U(na[0], na[3]), U(na[1], na[3])], Array(4).fill(o.stairNose || 3));
          }
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const front = dx === -sd[0] && dy === -sd[1], back = dx === sd[0] && dy === sd[1];
            if (back) continue;
            if (!front && o.stairOf(tx + dx, ty + dy)) continue;
            const lo = front ? yb : Math.max(o.hang ? h - 0.12 : -99, Math.min(yy, heightOf(tx + dx, ty + dy)));
            if (yy - lo < 0.01) continue;
            const P = dx > 0 ? [[xb, yy, zb], [xb, yy, za], [xb, lo, zb], [xb, lo, za]] : dx < 0 ? [[xa, yy, za], [xa, yy, zb], [xa, lo, za], [xa, lo, zb]]
              : dy > 0 ? [[xa, yy, zb], [xb, yy, zb], [xa, lo, zb], [xb, lo, zb]] : [[xb, yy, za], [xa, yy, za], [xb, lo, za], [xa, lo, za]];
            const v = (y) => Math.min(1, Math.max(0, (y + 0.3) / 4));
            quad(key, cell, P, [dx, 0, dy], [[a0, v(yy)], [a0 + 0.25, v(yy)], [a0, v(lo)], [a0 + 0.25, v(lo)]], front ? (o.stairNose ? [0.42, 0.42, 0.34, 0.34] : [0.7, 0.7, 0.5, 0.5]) : [0.8, 0.8, 0.6, 0.6]);
          }
        }
        continue;
      }
      const ch = cornerOf(tx, ty, h);   // 第80版: 坂は四すみの高さがちがう
      quad(key, cell, [[x0, ch[0], z0], [x1, ch[1], z0], [x0, ch[2], z1], [x1, ch[3], z1]], ch[0] === ch[3] && ch[1] === ch[2] && ch[0] === ch[1] ? [0, 1, 0] : slopeN(ch),
        [[u0, v1], [u1, v1], [u0, v0], [u1, v0]], [shadeAt(-1, -1), shadeAt(1, -1), shadeAt(-1, 1), shadeAt(1, 1)]);
      if (o.edgeTrim && ch[0] !== ch[3] || o.edgeTrim && ch[1] !== ch[2]) {   // 第81版: 坂の刻み（上る向きと直角の明るい線）
        const alongX = ch[0] !== ch[1], at = (fx, fz) => ch[0] + (ch[1] - ch[0]) * fx + (ch[2] - ch[0]) * fz + 0.012;
        for (const f of [0.15, 0.45, 0.75]) { const g = f + 0.07, P = alongX ? [[f, 0], [g, 0], [f, 1], [g, 1]] : [[0, f], [1, f], [0, g], [1, g]]; quad(key, o.edgeTrim.cell, P.map(([a, b]) => [x0 + a, at(a, b), z0 + b]), slopeN(ch), P.map(([a, b]) => [u0 + a * 0.25, v1 - b * 0.25]), [2.6, 2.6, 2.6, 2.6]); }
      }
      // 横の面（隣が低いところだけ）
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nh = heightOf(tx + dx, ty + dy);
        if (o.cornerH) {   // 第80版: 辺ごとに、こちらの上の辺と、となりの同じ辺の高さを比べる（坂のわきの三角の崖も出す）
          const nc = cornerOf(tx + dx, ty + dy, nh);
          const E2 = dx > 0 ? [[3, 2], [1, 0]] : dx < 0 ? [[0, 1], [2, 3]] : dy > 0 ? [[2, 0], [3, 1]] : [[1, 3], [0, 2]];   // [こちらのすみ, となりのすみ] × 2（下の P の順）
          const ta = ch[E2[0][0]], tb = ch[E2[1][0]], ba0 = Math.min(ta, nc[E2[0][1]]), bb0 = Math.min(tb, nc[E2[1][1]]);
          const hangs = o.hang && tileAt(tx + dx, ty + dy) === T.WATER, low = (c) => o.hang(tx, ty, tx + (c & 1), ty + (c >> 1));   // 第85版: 空に面した側は、島の底まで（すみごとに深さがちがう）
          const ba = hangs ? low(E2[0][0]) : ba0, bb = hangs ? low(E2[1][0]) : bb0;
          if (ta - ba < 0.01 && tb - bb < 0.01) continue;
          const nt = tileAt(tx + dx, ty + dy);
          const side = o.sideCell ? o.sideCell(tx, ty, t, dx, dy, nt) : CELLS.dirt;
          let P;
          if (dx > 0) P = [[x1, ta, z1], [x1, tb, z0], [x1, ba, z1], [x1, bb, z0]];
          else if (dx < 0) P = [[x0, ta, z0], [x0, tb, z1], [x0, ba, z0], [x0, bb, z1]];
          else if (dy > 0) P = [[x0, ta, z1], [x1, tb, z1], [x0, ba, z1], [x1, bb, z1]];
          else P = [[x1, ta, z0], [x0, tb, z0], [x1, ba, z0], [x0, bb, z0]];
          const fv = (y) => Math.min(1, Math.max(0, (y + (o.hang ? 1.8 : 0.3)) / 4));
          const a0 = (dx !== 0 ? m4(ty) : m4(tx)) / 4, a1 = a0 + 0.25;
          quad(key, side, P, [dx, 0, dy], [[a0, fv(ta)], [a1, fv(tb)], [a0, fv(ba)], [a1, fv(bb)]], o.edgeTrim && t !== T.WALL ? [1.7, 1.7, 0.8, 0.8] : [0.95, 0.95, 0.62, 0.62].map(k => k * (o.wallK || 1)));
          continue;
        }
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
    const mesh = new THREE.Mesh(geo, o.material);
    mesh.castShadow = true; mesh.receiveShadow = true;
    // まだ見ていない場所を暗くする（field.js の updateFog から呼ぶ）。seen(tx, ty) → 見たか
    mesh.userData.fog = (seen, dark) => {
      for (const [key, list] of tileVerts) {
        const tx = (key % TW) - M, ty = Math.floor(key / TW) - M;
        const lit = seen(tx, ty);
        for (const v of list) { const b = base[v], tn = tints[v] || WHITE; cols[v * 3] = (lit ? b : dark.r * b) * tn[0]; cols[v * 3 + 1] = (lit ? b : dark.g * b) * tn[1]; cols[v * 3 + 2] = (lit ? b : dark.b * b) * tn[2]; }
      }
      geo.attributes.color.needsUpdate = true;
    };
    return { mesh, cols };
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

  root.FieldNecro = { outpost, buildBlocks, canvasTex, aoDecals, concatGeo };   // 第47版: 段差の地形の道具と拠点の部品（ステージは field_stage.js）
})(window);
