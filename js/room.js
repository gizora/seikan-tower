/* 星喚の塔 — 待機室（城壁に囲まれた敷地を立体で描く。英雄はドット絵の板で、自分の考えで暮らしている） */
(function (root) {
  'use strict';
  const THREE = root.THREE;
  const W3 = root.W3;
  const S = root.Sprites;
  const D = root.GameData;
  const SC = root.Scenery;

  let WALL_R = 19;                 // 城壁の大きさ（第6版: 城壁のレベルで広がる）
  const PLOTS = {
    farm:     { x: -13.2, z: 10.8 },
    lumber:   { x: 13.2, z: 10.8 },
    mine:     { x: 0,    z: 16.2 },
    gate:     { x: 0,    z: -13.4 },
    plaza:    { x: 0,    z: 0 },
    fusion:   { x: -7.6, z: -7.4 },
    armory:   { x: 7.6,  z: -7.4 },
    dorm:     { x: -10.2, z: 1.2 },
    alchemy:  { x: 10.2, z: 1.2 },
    training: { x: -6.4, z: 8.6 },
    strategy: { x: 6.6,  z: 8.6 },
  };
  const MEMORIAL = { x: 3.2, z: -4.4 };
  // 第12版（試作）: 2D の画面。Blender で描いた一枚絵（js/room2d_art.js）の上を英雄が歩く。
  // 絵と同じ視点の正投影カメラを使い、景色の立体は「奥行きだけ」描いて、英雄が建物の後ろで隠れるようにする
  const R2D = { pol: 0.75, w: 56, h: 52, buildingLv: 2, fort: { wall: 1, tower: 0 } };
  let view2d = false;
  try { view2d = root.localStorage && localStorage.getItem('seikan-view') === '2d'; } catch (e) { view2d = false; }
  let bgPlane = null;
  const DEPTH_ONLY = new THREE.MeshBasicMaterial({ colorWrite: false });
  // 第9版: 暮らし（夜は寝る・朝昼晩に食べる・ベンチに座る・仲間と話す）
  const BENCHES = [1, 3, 5, 7].map(k => ({ x: Math.sin(k * Math.PI / 4) * 3.25, z: Math.cos(k * Math.PI / 4) * 3.25 }));
  let hourOverride = null;
  function clockHour() { if (hourOverride != null) return hourOverride; const d = new Date(); return d.getHours() + d.getMinutes() / 60; }
  /** いまの時間の決まった暮らし: sleep 寝る / meal 食べる / null ふだん */
  function routine() {
    const h = clockHour();
    if (h >= 23 || h < 6) return 'sleep';
    if ((h >= 7 && h < 7.67) || (h >= 12 && h < 12.67) || (h >= 19 && h < 19.67)) return 'meal';
    return null;
  }
  // 吹き出し（口調つきの台詞）
  let bubbleLayer = null;
  const bubbles = [];
  const lastSay = {};
  function voiceLine(id, key) {
    const def = D.heroById[id];
    const v = def && def.voice && def.voice[key];
    if (v && v.length) return v[Math.floor(Math.random() * v.length)];
    return null;
  }
  function say(id, key, force) {
    if (!bubbleLayer || !heroes[id]) return false;
    const now = performance.now();
    if (!force && lastSay[id] && now - lastSay[id] < 7000) return false;
    const text = voiceLine(id, key);
    if (!text) return false;
    lastSay[id] = now;
    for (const b of bubbles.filter(b => b.id === id)) { b.el.remove(); bubbles.splice(bubbles.indexOf(b), 1); }
    const el = document.createElement('div');
    el.className = 'bubble';
    el.textContent = text;
    bubbleLayer.appendChild(el);
    bubbles.push({ el, id, t: 0, life: 2.6 + text.length * 0.12 });
    while (bubbles.length > 4) { const b = bubbles.shift(); b.el.remove(); }
    return true;
  }
  const chance = (p) => Math.random() < p;
  const HERO_W = 1.0, HERO_H = 2.0;

  let world = null, opts = null, container = null;
  const plotGroups = {};
  let heroes = {};               // id → { mesh, shadow, icon, x, z, tx, tz, state, t, face, anim }
  let levels = {};
  let fxList = [];
  let memorialGroup = null;
  let fortGroup = null, groundGroup = null, landGroup = null;
  let fortLv = { wall: 1, tower: 0 };
  let t = 0;
  let portalTex = null, portalCanvas = null, waterTex = null;
  const lights = [];

  const rnd = (a, b) => a + Math.random() * (b - a);
  const M = {};
  function mats() {
    if (M.stone) return M;
    const T = W3.TEX;
    M.stone = W3.mat(T.stone()); M.brick = W3.mat(T.brick()); M.wood = W3.mat(T.wood()); M.plaster = W3.mat(T.plaster());
    M.roofRed = W3.mat(T.roofRed()); M.roofBlue = W3.mat(T.roofBlue()); M.roofSlate = W3.mat(T.roofSlate()); M.marble = W3.mat(T.marble());
    M.dirt = W3.mat(T.dirt()); M.sand = W3.mat(T.sand()); M.grass = W3.mat(T.grass());
    M.window = new THREE.MeshBasicMaterial({ color: 0xffc860 });
    M.dark = new THREE.MeshLambertMaterial({ color: 0x1a1218 });
    M.gold = new THREE.MeshLambertMaterial({ color: 0xd4a640, emissive: 0x3a2a00 });
    M.straw = new THREE.MeshLambertMaterial({ color: 0xd8b870 });
    M.red = new THREE.MeshLambertMaterial({ color: 0xa83a3a });
    M.metal = new THREE.MeshLambertMaterial({ color: 0x9aa2b4 });
    return M;
  }
  function box(w, h, d, m, x, y, z) {
    const mesh = new THREE.Mesh(W3.boxGeo(w, h, d), m);
    mesh.position.set(x || 0, (y || 0) + h / 2, z || 0);
    mesh.castShadow = true; mesh.receiveShadow = true;
    return mesh;
  }
  function cyl(rt, rb, h, m, x, y, z, seg) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 12), m);
    mesh.position.set(x || 0, (y || 0) + h / 2, z || 0);
    mesh.castShadow = true; mesh.receiveShadow = true;
    return mesh;
  }
  /** 切妻屋根（三角の屋根）。w は横幅、d は奥行き、rh は高さ */
  function gable(w, d, rh, m, y) {
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2 - 0.25, 0); shape.lineTo(w / 2 + 0.25, 0); shape.lineTo(0, rh); shape.lineTo(-w / 2 - 0.25, 0);
    const g = new THREE.ExtrudeGeometry(shape, { depth: d + 0.5, bevelEnabled: false });
    g.translate(0, 0, -(d + 0.5) / 2);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.6, uv.getY(i) * 0.6);
    const mesh = new THREE.Mesh(g, m);
    mesh.position.y = y;
    mesh.castShadow = true; mesh.receiveShadow = true;
    return mesh;
  }
  function pyramid(r, h, m, y) {
    const mesh = new THREE.Mesh(new THREE.ConeGeometry(r, h, 4), m);
    mesh.rotation.y = Math.PI / 4;
    mesh.position.y = y + h / 2;
    mesh.castShadow = true;
    return mesh;
  }
  function windowAt(g, x, y, z, ry) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.55), M.window);
    w.position.set(x, y, z); w.rotation.y = ry || 0;
    w.userData.window = true;
    g.add(w);
  }
  function addLight(g, color, x, y, z, dist, intensity) {
    if (lights.length > 9) return null;
    const l = new THREE.PointLight(color, intensity || 1.2, dist || 6, 2);
    l.position.set(x, y, z);
    l.userData.base = intensity || 1.2;
    g.add(l);
    lights.push(l);
    return l;
  }
  function addFx(name, x, y, z, scale, parent) {
    const f = W3.fxBillboard(name, { scale: scale || 1 / 18 });
    if (!f) return null;
    f.mesh.position.set(x, y, z);
    (parent || world.scene).add(f.mesh);
    fxList.push(f);
    return f;
  }

  // ---------- 地面・城壁・道 ----------
  function buildGround() {
    const s = world.scene;
    // 遠くの塔（世界の中心にそびえる）
    const tower = cyl(2.2, 3, 40, new THREE.MeshLambertMaterial({ color: 0x1a1628 }), 0, 4, -56, 8);
    s.add(tower);
    const tl = new THREE.Mesh(new THREE.SphereGeometry(0.8, 8, 8), new THREE.MeshBasicMaterial({ color: 0xffe9a8 }));
    tl.position.set(0, 45, -56); s.add(tl);
  }

  // ---------- 陣地（地面・道・城壁・見張り塔）。城壁のレベルで広がる ----------
  function buildFort() {
    if (fortGroup) { world.scene.remove(fortGroup); fortGroup = null; }
    const s = new THREE.Group();
    fortGroup = s;
    WALL_R = D.WALL_RADIUS[fortLv.wall] || 19;
    buildLand();
    // 城壁（ぐるりと一周。北に門のすき間）。レベルが上がると高く・厚くなる
    const wl = fortLv.wall;
    const wh = 2.2 + (wl - 1) * 0.45, wd = 0.9 + (wl - 1) * 0.12;
    const wallMat = wl >= 3 ? M.brick : M.stone;
    const segs = Math.round(WALL_R * 3.6);
    const segW = 2 * Math.PI * WALL_R / segs + 0.12;
    const gap = 2.8;
    for (let i = 0; i < segs; i++) {
      const a = i / segs * Math.PI * 2;
      const x = Math.sin(a) * WALL_R, z = -Math.cos(a) * WALL_R;
      if (Math.abs(x) < gap && z < 0) continue;
      const sh = view2d && z > 1 ? 0.8 : wh;          // 2D: 手前の城壁は低い
      const seg = box(segW, sh, wd, wallMat, 0, 0, 0);
      seg.position.set(x, sh / 2, z);
      seg.rotation.y = -a;
      s.add(seg);
      if (i % 2 === 0 && sh === wh) { const c = box(0.55, 0.5, wd + 0.05, M.stone); c.position.set(x, wh + 0.25, z); c.rotation.y = -a; s.add(c); }
    }
    // 門の両わきの塔
    for (const sx of [-1, 1]) {
      const gx = sx * (gap + 0.4), gz = -Math.sqrt(Math.max(0, WALL_R * WALL_R - gx * gx));
      s.add(cyl(1.0, 1.1, wh + 1.4, M.stone, gx, 0, gz, 8));
      const tr = new THREE.Mesh(new THREE.ConeGeometry(1.25, 1.2, 8), M.roofSlate); tr.position.set(gx, wh + 2, gz); tr.castShadow = true; s.add(tr);
    }
    // 見張り塔（レベルの数だけ、城壁の上に建つ）
    const n = fortLv.tower;
    for (let i = 0; i < n; i++) {
      const a = Math.PI * (0.25 + 1.5 * (n === 1 ? 0.5 : i / (n - 1)));
      const x = Math.sin(a) * WALL_R, z = -Math.cos(a) * WALL_R;
      const th = wh + 3.4 + n * 0.25;
      s.add(cyl(0.95, 1.2, th, M.stone, x, 0, z, 8));
      s.add(box(2.3, 0.25, 2.3, M.wood, x, th, z));
      for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) s.add(box(0.12, 1.2, 0.12, M.wood, x + px * 1, th + 0.25, z + pz * 1));
      const tr = new THREE.Mesh(new THREE.ConeGeometry(1.7, 1.4, 4), M.roofRed); tr.rotation.y = Math.PI / 4; tr.position.set(x, th + 2.1, z); tr.castShadow = true; s.add(tr);
      addLight(s, 0xffb060, x, th + 0.9, z, 8, 1.3);
      addFx('fire/torch', x, th + 0.35, z, 1 / 52);
    }
    s.traverse(o => { if (!o.userData.ground) o.userData.key = 'fort'; });
    world.scene.add(s);
  }

  // ---------- 土地（起伏のある地面・土の道・木・岩・草・干し草・柵）。城壁の大きさで作り直す ----------
  const LAND = 64, LAND_PX = 512;        // 土地の半径（世界の大きさ）と、地面の絵のドット数
  function landHeight(x, z, nz) {
    const r = Math.hypot(x, z), r0 = WALL_R + 3;
    if (r < r0) return 0;
    const k = Math.min(1, (r - r0) / 16);
    const t = k * k * (3 - 2 * k);
    return t * (1.2 + nz(x * 0.06 + 40, z * 0.06 + 40) * 6.5);
  }
  /** 広場から各施設へ、少し曲がった道（制御点のある曲線） */
  function pathCurves() {
    const out = [];
    let i = 0;
    for (const [k, p] of Object.entries(PLOTS)) {
      if (k === 'plaza') continue;
      const len = Math.hypot(p.x, p.z), ux = p.x / len, uz = p.z / len;
      const bend = (i++ % 2 ? 1 : -1) * Math.min(2.2, len * 0.14);
      out.push({ a: { x: ux * 4.6, z: uz * 4.6 }, c: { x: p.x * 0.55 - uz * bend, z: p.z * 0.55 + ux * bend }, b: { x: p.x - ux * 1.6, z: p.z - uz * 1.6 }, key: k });
    }
    // 門から外へ続く道
    out.push({ a: { x: 0, z: -WALL_R + 1 }, c: { x: 1.5, z: -WALL_R - 12 }, b: { x: -2, z: -LAND }, key: 'outside' });
    return out;
  }
  function buildLand() {
    if (landGroup) { world.scene.remove(landGroup); landGroup.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.geometry) o.geometry.dispose(); }); }
    landGroup = new THREE.Group();
    const nz = SC.noise2(7), nz2 = SC.noise2(19);
    const PX = LAND_PX / (LAND * 2);                  // 1 世界単位あたりのドット
    const toPx = (x, z) => [(x + LAND) * PX, (z + LAND) * PX];
    const curves = pathCurves();
    const pathMask = SC.maskFrom(LAND_PX, LAND_PX, (g) => {
      for (const c of curves) {
        g.lineWidth = (c.key === 'outside' ? 2.4 : 1.7) * PX;
        const a = toPx(c.a.x, c.a.z), m = toPx(c.c.x, c.c.z), b = toPx(c.b.x, c.b.z);
        g.beginPath(); g.moveTo(a[0], a[1]); g.quadraticCurveTo(m[0], m[1], b[0], b[1]); g.stroke();
      }
      for (const [k, p] of Object.entries(PLOTS)) {           // 施設の前の土の庭
        if (k === 'plaza' || k === 'gate') continue;
        const c = toPx(p.x, p.z);
        g.beginPath(); g.arc(c[0], c[1], (k === 'farm' || k === 'mine' || k === 'lumber' ? 3.6 : 2.8) * PX, 0, Math.PI * 2); g.fill();
      }
      const gc = toPx(0, -WALL_R + 2);
      g.beginPath(); g.arc(gc[0], gc[1], 3.4 * PX, 0, Math.PI * 2); g.fill();
    });
    const plaza = (x, z) => Math.hypot(x, z) < 5.6;
    // 地面の絵
    const tex = SC.paintGround(LAND_PX, LAND_PX, (px, py) => {
      const x = px / PX - LAND, z = py / PX - LAND, r = Math.hypot(x, z);
      const n = nz(x * 0.12, z * 0.12), n2 = nz2(x * 0.5, z * 0.5);
      if (r < 5.6) {                                       // 広場の石畳（目地つき）
        const row = Math.floor(z * 1.6), sx = x * 1.6 + (row & 1) * 0.5, col = Math.floor(sx);
        if (sx - col < 0.14 || z * 1.6 - row < 0.14) return [92, 88, 84];
        return SC.pick(SC.PAL.stone, (((col * 7 + row * 13) % 10 + 10) % 10) / 10 * 0.6 + n2 * 0.4, px, py);
      }
      const m = pathMask(px, py);
      if (r < WALL_R + 1.2 && m > 0.35) return SC.pick(SC.PAL.dirt, n2 * 0.7 + n * 0.3, px, py);
      if (r < WALL_R + 1.2 && m > 0.08) return SC.pick(SC.PAL.dirtEdge, n2, px, py);
      if (r >= WALL_R + 1.2 && m > 0.3) return SC.pick(SC.PAL.dirt, n2 * 0.5 + 0.2, px, py);
      if (Math.abs(r - WALL_R) < 1.3) return SC.pick(SC.PAL.dirtEdge, n2, px, py);   // 城壁の足もと
      if (r < WALL_R) return SC.pick(SC.PAL.grass, n * 0.75 + n2 * 0.25, px, py);
      const far = Math.min(1, (r - WALL_R) / 30);
      const v = n * 0.8 + n2 * 0.2 - far * 0.35;
      return v < 0.32 ? SC.pick(SC.PAL.forest, n2, px, py) : SC.pick(SC.PAL.meadow, (v - 0.3) * 1.4, px, py);
    });
    const geo = new THREE.PlaneGeometry(LAND * 2, LAND * 2, 64, 64);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, landHeight(pos.getX(i), pos.getZ(i), nz));
    geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex }));
    ground.receiveShadow = true;
    landGroup.add(ground);

    // 置くもの（種が同じなら毎回同じ場所）
    const r = SC.rng(1234 + fortLv.wall);
    const H = (x, z) => landHeight(x, z, nz);
    const onPath = (x, z) => { const p = toPx(x, z); return pathMask(Math.round(p[0]), Math.round(p[1])) > 0.05; };
    const nearPlot = (x, z, d) => Object.values(PLOTS).some(p => Math.hypot(p.x - x, p.z - z) < d) || Math.hypot(MEMORIAL.x - x, MEMORIAL.z - z) < 1.6;
    const gateRoad = (x, z) => z < 0 && Math.abs(x) < 4.5;
    const items = { oak: [], pine: [], birch: [], bush: [], rock: [], boulder: [], hay: [], fence: [], stump: [], log: [], crate: [], barrel: [] };
    const grass = [], tall = [], flower = [], dark = [];
    // 城壁の外の森と丘
    for (let i = 0; i < 260; i++) {
      const a = r() * Math.PI * 2, rr = WALL_R + 3.2 + Math.pow(r(), 0.8) * (LAND - WALL_R - 6);
      const x = Math.sin(a) * rr, z = -Math.cos(a) * rr;
      if (onPath(x, z) || (gateRoad(x, z) && rr < WALL_R + 8)) continue;
      const dense = nz(x * 0.12, z * 0.12);
      if (dense < 0.36 && r() < 0.7) continue;                 // 開けた草地も残す
      const k = r();
      const sc = 0.9 + r() * 0.7 + Math.min(0.5, (rr - WALL_R) / 60);
      (k < 0.55 ? items.oak : k < 0.85 ? items.pine : items.birch).push({ x, z, y: H(x, z) - 0.05, s: sc, ry: r() * 6.3, tint: 0.82 + r() * 0.3 });
    }
    for (let i = 0; i < 70; i++) {
      const a = r() * Math.PI * 2, rr = WALL_R + 2.4 + r() * 34;
      const x = Math.sin(a) * rr, z = -Math.cos(a) * rr;
      if (onPath(x, z)) continue;
      const k = r();
      (k < 0.45 ? items.bush : k < 0.8 ? items.rock : items.boulder).push({ x, z, y: H(x, z) - 0.05, s: 0.8 + r() * 0.8, ry: r() * 6.3, tint: 0.85 + r() * 0.25 });
    }
    // 城壁の中（施設と道をよけて、壁ぎわに少し）
    for (let i = 0; i < 90; i++) {
      const a = r() * Math.PI * 2, rr = WALL_R - 2.2 - r() * 3.5;
      const x = Math.sin(a) * rr, z = -Math.cos(a) * rr;
      if (onPath(x, z) || nearPlot(x, z, 4.6) || gateRoad(x, z) || plaza(x, z)) continue;
      const k = r();
      if (k < 0.3) items.oak.push({ x, z, s: 0.85 + r() * 0.3, ry: r() * 6.3, tint: 0.9 + r() * 0.2 });
      else if (k < 0.45) items.birch.push({ x, z, s: 0.85 + r() * 0.3, ry: r() * 6.3, tint: 0.9 + r() * 0.2 });
      else if (k < 0.75) items.bush.push({ x, z, s: 0.7 + r() * 0.5, ry: r() * 6.3, tint: 0.9 + r() * 0.2 });
      else if (k < 0.88) items.rock.push({ x, z, s: 0.5 + r() * 0.4, ry: r() * 6.3 });
      else items.stump.push({ x, z, s: 0.9 + r() * 0.3, ry: r() * 6.3 });
    }
    // 草（中は控えめに、外はたっぷり）
    for (let i = 0; i < 1400; i++) {
      const a = r() * Math.PI * 2, rr = Math.sqrt(r()) * (LAND - 8);
      const x = Math.sin(a) * rr, z = -Math.cos(a) * rr;
      if (Math.abs(rr - WALL_R) < 1.6 || onPath(x, z) || plaza(x, z)) continue;
      if (rr < WALL_R && (nearPlot(x, z, 3.2) || gateRoad(x, z))) continue;
      const it = { x, z, y: H(x, z) - 0.03, s: 0.8 + r() * 0.6, ry: r() * 6.3, tint: 0.85 + r() * 0.3 };
      const n = nz(x * 0.2 + 9, z * 0.2 + 3);
      if (rr > WALL_R && n > 0.6) { it.s = 0.8 + r() * 0.5; tall.push(it); }
      else if (rr < WALL_R && n > 0.62 && r() < 0.5) flower.push(it);
      else if (rr > WALL_R + 14 && r() < 0.4) dark.push(it);
      else grass.push(it);
    }
    // 施設のまわりの小物（施設の向きに合わせて置く）
    const local = (key, lx, lz) => { const p = PLOTS[key], ang = Math.atan2(-p.x, -p.z); return { x: p.x + Math.cos(ang) * lx + Math.sin(ang) * lz, z: p.z - Math.sin(ang) * lx + Math.cos(ang) * lz, ry: ang }; };
    for (const [lx, lz, rot] of [[-3.2, -0.4, Math.PI / 2], [-3.2, 1.6, Math.PI / 2], [3.2, -0.4, Math.PI / 2], [3.2, 1.6, Math.PI / 2], [-2, -2.4, 0], [2, -2.4, 0]]) {
      const p = local('farm', lx, lz); items.fence.push({ x: p.x, z: p.z, ry: p.ry + rot, tint: 0.9 + r() * 0.15 });
    }
    for (const [lx, lz, sc] of [[-4.7, -2.2, 1.1], [-4.5, 0.4, 0.9], [4.7, -1.6, 1.0]]) { const p = local('farm', lx, lz); items.hay.push({ x: p.x, z: p.z, s: sc, ry: r() * 6.3 }); }
    for (const [lx, lz] of [[-3.2, 1.8], [-3.0, 2.6]]) { const p = local('lumber', lx, lz); items.log.push({ x: p.x, z: p.z, ry: p.ry + 0.3 }); }
    for (const [lx, lz, k] of [[3.2, 1.6, 'crate'], [3.5, 2.3, 'crate'], [2.6, 2.4, 'barrel']]) { const p = local('lumber', lx, lz); items[k].push({ x: p.x, z: p.z, ry: r() * 6.3 }); }
    for (const [lx, lz] of [[-3.4, -0.5], [3.6, -1.2], [-2.8, 1.8]]) { const p = local('mine', lx, lz); items.rock.push({ x: p.x, z: p.z, s: 0.8 + r() * 0.4, ry: r() * 6.3 }); }
    for (const [lx, lz] of [[2.6, 1.6], [3.1, 1.2]]) { const p = local('dorm', lx, lz); items.barrel.push({ x: p.x, z: p.z, ry: r() * 6.3 }); }
    { const p = local('armory', -2.4, 1.9); items.crate.push({ x: p.x, z: p.z, ry: r() * 6.3 }); }

    for (const [k, list] of Object.entries(items)) if (list.length) landGroup.add(SC.scatter(k, list));
    if (grass.length) landGroup.add(SC.tuft('grass', grass));
    if (dark.length) landGroup.add(SC.tuft('dark', dark));
    if (tall.length) landGroup.add(SC.tuft('tall', tall));
    if (flower.length) landGroup.add(SC.tuft('flower', flower));
    landGroup.traverse(o => { o.userData.ground = true; });
    world.scene.add(landGroup);
  }

  // ---------- 施設（レベルで大きく立派になる） ----------
  function buildPlot(key, lv) {
    const g = new THREE.Group();
    const p = PLOTS[key];
    g.position.set(p.x, 0, p.z);
    g.rotation.y = Math.atan2(-p.x, -p.z);            // 広場の方を向く
    if (key === 'gate') g.rotation.y = 0;
    if (lv <= 0) {
      const lot = box(4, 0.06, 4, M.dirt); g.add(lot);
      for (const [x, z] of [[-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]]) g.add(box(0.12, 0.8, 0.12, M.wood, x, 0, z));
      const sign = box(1, 0.6, 0.08, M.wood, 0, 0.7, 1.9); g.add(sign); g.add(box(0.1, 0.7, 0.1, M.wood, 0, 0, 1.9));
    } else {
      const k = 0.85 + lv * 0.08;
      if (key === 'gate') {
        const h = 4.2 + lv * 0.5;
        g.add(box(1.2, h, 1.4, M.stone, -2.3, 0, 0)); g.add(box(1.2, h, 1.4, M.stone, 2.3, 0, 0));
        const arch = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.6, 6, 12, Math.PI), M.stone);
        arch.position.y = h; arch.castShadow = true; g.add(arch);
        portalCanvas = document.createElement('canvas'); portalCanvas.width = portalCanvas.height = 32;
        portalTex = new THREE.CanvasTexture(portalCanvas); portalTex.magFilter = THREE.NearestFilter; portalTex.minFilter = THREE.NearestFilter;
        const portal = new THREE.Mesh(new THREE.CircleGeometry(1.8, 24), new THREE.MeshBasicMaterial({ map: portalTex, transparent: true }));
        portal.scale.y = (h + 1) / 3.8; portal.position.set(0, (h + 1.2) / 2, 0.1);
        portal.userData.portal = true; portal.userData.live = true;
        g.add(portal);
        addLight(g, 0xa070ff, 0, h / 2, 1.5, 9, 2.2);
        if (lv >= 2) { g.add(box(0.5, 1.1, 0.5, M.stone, -3.6, 0, 1.4)); g.add(box(0.5, 1.1, 0.5, M.stone, 3.6, 0, 1.4)); }
        if (lv >= 2) { addFx('fire/torch', p.x - 3.6, 1.0, p.z + 1.4, 1 / 48); addFx('fire/torch', p.x + 3.6, 1.0, p.z + 1.4, 1 / 48); addLight(world.scene, 0xff9a40, p.x, 2, p.z + 2, 7, 1.4); }
      } else if (key === 'plaza') {
        const ring = cyl(1.8 * k, 2 * k, 0.5, M.stone); g.add(ring);
        waterTex = W3.TEX.water().clone(); waterTex.needsUpdate = true; waterTex.repeat.set(3, 3);
        const water = new THREE.Mesh(new THREE.CircleGeometry(1.6 * k, 20), new THREE.MeshLambertMaterial({ map: waterTex, emissive: 0x0a2030 }));
        water.rotation.x = -Math.PI / 2; water.position.y = 0.45; water.userData.live = true; g.add(water);
        g.add(cyl(0.25, 0.35, 1.6 + lv * 0.2, M.marble));
        g.add(cyl(0.7, 0.5, 0.2, M.marble, 0, 1.6 + lv * 0.2, 0));
        for (let i = 0; i < Math.min(4, lv + 1); i++) {
          const a = i / 4 * Math.PI * 2 + Math.PI / 4;
          const bx = Math.sin(a) * 3.6, bz = Math.cos(a) * 3.6;
          const bench = box(1.4, 0.4, 0.5, M.wood, bx, 0, bz); bench.rotation.y = a; g.add(bench);
        }
        for (const [x, z] of [[-3.2, -3.2], [3.2, 3.2]]) { g.add(cyl(0.08, 0.1, 2.4, M.dark, x, 0, z, 6)); const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.4, 0.35), M.window); lamp.position.set(x, 2.5, z); lamp.userData.window = true; g.add(lamp); }
        addLight(g, 0xffc070, -3.2, 2.6, -3.2, 7, 1.1);
      } else if (key === 'dorm') {
        const w = 4.2 * k, d = 3.2, h = 2.2 + lv * 0.45;
        g.add(box(w, h, d, M.plaster));
        g.add(gable(w, d, 1.6 + lv * 0.15, M.roofRed, h));
        g.add(box(0.7, 1.3, 0.1, M.wood, 0, 0, d / 2 + 0.02));
        for (let i = 0; i < 2 + (lv >= 3 ? 1 : 0); i++) windowAt(g, -w / 2 + 0.8 + i * (w - 1.6) / Math.max(1, 1 + (lv >= 3 ? 1 : 0)), h * 0.6, d / 2 + 0.03);
        if (lv >= 3) { windowAt(g, -w / 4, h * 0.6, -d / 2 - 0.03, Math.PI); }
        if (lv >= 4) g.add(box(0.5, 1.4, 0.5, M.brick, w / 2 - 0.6, h + 0.3, 0));
      } else if (key === 'training') {
        g.add(box(5 * k, 0.05, 4.4 * k, M.sand));
        const n = Math.min(lv + 1, 5);
        for (let i = 0; i < n; i++) {
          const x = -1.8 * k + i * (3.6 * k / Math.max(1, n - 1)), z = (i % 2 ? 0.8 : -0.6);
          g.add(box(0.14, 1.6, 0.14, M.wood, x, 0, z));
          g.add(box(0.9, 0.12, 0.12, M.wood, x, 1.2, z));
          g.add(cyl(0.28, 0.32, 0.8, M.straw, x, 0.75, z, 8));
        }
        g.add(box(2, 1.4, 0.2, M.wood, 0, 0, -2 * k));
        if (lv >= 2) { const tg = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.12, 16), M.red); tg.rotation.x = Math.PI / 2; tg.position.set(2.2 * k, 1.1, -1.6 * k); g.add(tg); }
      } else if (key === 'strategy') {
        const w = 3.2 * k, h = 3 + lv * 0.6;
        g.add(box(w, h, w, M.brick));
        g.add(pyramid(w * 0.82, 2 + lv * 0.25, M.roofBlue, h));
        g.add(box(0.7, 1.3, 0.1, M.wood, 0, 0, w / 2 + 0.02));
        windowAt(g, -w / 4, h * 0.65, w / 2 + 0.03); windowAt(g, w / 4, h * 0.65, w / 2 + 0.03);
        const pole = box(0.08, 2, 0.08, M.dark, 0, h + 2 + lv * 0.25 - 0.5, 0); g.add(pole);
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.55), new THREE.MeshLambertMaterial({ color: 0xa83a3a, side: THREE.DoubleSide }));
        flag.position.set(0.45, h + 2 + lv * 0.25 + 1.2, 0); flag.userData.flag = true; g.add(flag);
      } else if (key === 'fusion') {
        const r = 1.6 * k, h = 2.2 + lv * 0.4;
        g.add(cyl(r, r, h, M.marble, 0, 0, 0, 16));
        const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x8a7ad8 }));
        dome.position.y = h; dome.castShadow = true; g.add(dome);
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; g.add(cyl(0.16, 0.16, h, M.marble, Math.sin(a) * (r + 0.4), 0, Math.cos(a) * (r + 0.4), 6)); }
        addLight(g, 0xc8a8ff, 0, h * 0.5, r + 0.8, 5, 0.9);
        if (lv >= 2) addFx('arcane/rune-circle', p.x, 0.1, p.z, 1 / 22) || addFx('arcane/magic-circle-cast', p.x, 0.2, p.z, 1 / 22);
      } else if (key === 'armory') {
        const w = 3.8 * k, d = 3, h = 2.2 + lv * 0.35;
        g.add(box(w, h, d, M.stone));
        g.add(gable(w, d, 1.4, M.roofSlate, h));
        g.add(box(0.6, 2.4 + lv * 0.3, 0.6, M.brick, w / 2 - 0.5, h, -0.6));
        g.add(box(0.9, 1.4, 0.1, M.dark, -0.6, 0, d / 2 + 0.02));
        g.add(box(0.8, 0.6, 0.4, M.metal, 1, 0, d / 2 + 0.8));
        addLight(g, 0xff7a30, 0.3, 0.8, d / 2 + 0.8, 5, 1.3);
        { const f = Math.atan2(-p.x, -p.z); addFx('fire/campfire', p.x + Math.sin(f) * 2.4 + Math.cos(f) * 1.2, 0.02, p.z + Math.cos(f) * 2.4 - Math.sin(f) * 1.2, 1 / 44); }
      } else if (key === 'farm') {
        // 畑: 畝（うね）と作物、小さな納屋
        const fw = 3.6 + lv * 0.5, fd = 3.2 + lv * 0.3;
        g.add(box(fw, 0.08, fd, M.dirt, 0, 0, 0.6));
        const rows = 3 + Math.min(3, lv);
        const crop = new THREE.MeshLambertMaterial({ color: lv >= 3 ? 0xd8c050 : 0x6aa040 });
        for (let i = 0; i < rows; i++) {
          const z = 0.6 - fd / 2 + 0.4 + i * (fd - 0.8) / Math.max(1, rows - 1);
          g.add(box(fw - 0.5, 0.18, 0.3, M.dirt, 0, 0.06, z));
          for (let j = 0; j < 5; j++) g.add(box(0.28, 0.42, 0.28, crop, -fw / 2 + 0.6 + j * (fw - 1.2) / 4, 0.2, z));
        }
        g.add(box(1.8, 1.5, 1.4, M.wood, 0, 0, -fd / 2 - 0.4));
        g.add(gable(1.8, 1.4, 0.9, M.roofRed, 1.5).translateZ(-fd / 2 - 0.4));
        if (lv >= 2) { const mill = cyl(0.5, 0.6, 2.4, M.plaster, fw / 2 - 0.2, 0, -fd / 2 - 0.4, 8); g.add(mill); }
      } else if (key === 'lumber') {
        // 石切り場: 丸太の山・切り出した石・作業小屋
        g.add(box(4.4, 0.05, 3.6, M.sand));
        for (let i = 0; i < 2 + lv; i++) { const log = cyl(0.22, 0.22, 2.2, M.wood, -1.2 + (i % 3) * 0.48, 0.22 + Math.floor(i / 3) * 0.4, 0.9, 8); log.rotation.z = Math.PI / 2; log.position.y = 0.22 + Math.floor(i / 3) * 0.4; g.add(log); }
        for (let i = 0; i < 1 + lv; i++) g.add(box(0.6, 0.5, 0.6, M.stone, 1.0 + (i % 2) * 0.7, Math.floor(i / 2) * 0.5, -0.4 + (i % 3) * 0.2));
        g.add(box(2.2, 1.6, 1.4, M.wood, -0.6, 0, -1.2));
        g.add(gable(2.2, 1.4, 0.8, M.roofSlate, 1.6).translateX(-0.6).translateZ(-1.2));
        g.add(box(0.12, 1.4, 0.12, M.metal, 1.6, 0, 1.2));
      } else if (key === 'mine') {
        // 鉱山: 岩山と坑道の入口、トロッコ、魔石の光
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(2.2 + lv * 0.2, 0), W3.mat(W3.TEX.rock(['#5a5560', '#4e4a54', '#66626c'])));
        rock.position.set(0, 1.1, -0.8); rock.scale.y = 0.75; rock.castShadow = true; rock.receiveShadow = true; g.add(rock);
        g.add(box(1.3, 1.5, 0.3, M.dark, 0, 0, 1.0));
        g.add(box(0.18, 1.7, 0.18, M.wood, -0.75, 0, 1.15)); g.add(box(0.18, 1.7, 0.18, M.wood, 0.75, 0, 1.15)); g.add(box(1.7, 0.2, 0.22, M.wood, 0, 1.6, 1.15));
        g.add(box(0.9, 0.5, 0.6, M.metal, 1.6, 0.1, 1.8));
        const crystal = new THREE.MeshBasicMaterial({ color: 0x9a7aff });
        for (let i = 0; i < Math.min(5, lv + 1); i++) { const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.25), crystal); c.position.set(-1.6 + i * 0.5, 0.5 + (i % 2) * 0.3, 0.9); c.scale.y = 1.8; g.add(c); }
        addLight(g, 0x9a7aff, 0, 0.8, 1.6, 5, 1.0);
      } else if (key === 'alchemy') {
        const w = 3.2 * k, h = 2 + lv * 0.35;
        g.add(box(w, h, w, M.wood));
        g.add(pyramid(w * 0.8, 2.2 + lv * 0.2, new THREE.MeshLambertMaterial({ color: 0x3a5a4a }), h));
        g.add(box(0.7, 1.2, 0.1, M.dark, 0, 0, w / 2 + 0.02));
        const pot = cyl(0.55, 0.45, 0.6, M.dark, 1.3, 0, w / 2 + 0.9, 10); g.add(pot);
        const brew = new THREE.Mesh(new THREE.CircleGeometry(0.48, 12), new THREE.MeshBasicMaterial({ color: 0x5ad08a }));
        brew.rotation.x = -Math.PI / 2; brew.position.set(1.3, 0.62, w / 2 + 0.9); g.add(brew);
        addLight(g, 0x5ad08a, 1.3, 1, w / 2 + 0.9, 4, 1.1);
      }
    }
    g.traverse(o => { o.userData.key = key; });
    return g;
  }

  function buildMemorial() {
    if (memorialGroup) world.scene.remove(memorialGroup);
    memorialGroup = new THREE.Group();
    memorialGroup.position.set(MEMORIAL.x, 0, MEMORIAL.z);
    memorialGroup.add(box(0.9, 1.3, 0.35, M.stone));
    memorialGroup.add(box(1.3, 0.2, 0.7, M.stone));
    memorialGroup.traverse(o => { o.userData.key = 'memorial'; });
    world.scene.add(memorialGroup);
  }

  function rebuildPlots(newLevels, fallenCount) {
    for (const f of fxList) { world.scene.remove(f.mesh); if (f.mesh.parent) f.mesh.parent.remove(f.mesh); f.dispose(); }
    fxList = [];
    lights.length = 0;
    for (const k of Object.keys(plotGroups)) { world.scene.remove(plotGroups[k]); delete plotGroups[k]; }
    for (const k of Object.keys(PLOTS)) { plotGroups[k] = buildPlot(k, newLevels[k] || 0); world.scene.add(plotGroups[k]); }
    if (fallenCount > 0) buildMemorial(); else if (memorialGroup) { world.scene.remove(memorialGroup); memorialGroup = null; }
    levels = Object.assign({}, newLevels);
  }

  // ---------- 英雄 ----------
  function spotFor(h, info) {
    const p = PLOTS;
    if (info.quarrel) { const o = heroes[info.quarrel]; if (o) return { x: (h.x + o.x) / 2 + (h.x < o.x ? -0.6 : 0.6), z: (h.z + o.z) / 2 }; }
    const ids = Object.keys(heroes);
    const me = Math.max(0, ids.indexOf(h.id));
    const r = routine();
    if (r === 'sleep' || info.injured) {         // 宿舎の前で横になる
      const f = Math.atan2(-p.dorm.x, -p.dorm.z);
      return { x: p.dorm.x + Math.sin(f) * 2.2 + (me % 3 - 1) * 1.1, z: p.dorm.z + Math.cos(f) * 2.2 + Math.floor(me / 3) * 0.9, act: info.injured ? 'sit' : 'sleep' };
    }
    if (r === 'meal') { const b = BENCHES[me % BENCHES.length]; return { x: b.x + (me >= 4 ? 0.5 : 0), z: b.z, act: 'eat' }; }
    if (info.activity === 'social') {
      // 話し相手（同じく広場にいる仲間）がいれば、その隣へ
      const mate = ids.find(id => id !== h.id && heroes[id].info && heroes[id].info.activity === 'social' && (!heroes[id].partner || heroes[id].partner === h.id));
      if (mate) { h.partner = mate; heroes[mate].partner = h.id; const o = heroes[mate]; const ox = o.tx != null ? o.tx : o.x, oz = o.tz != null ? o.tz : o.z; return { x: ox + 1.2, z: oz + 0.2, act: 'talk' }; }
      const b = BENCHES[(me + 1) % BENCHES.length];
      return { x: b.x, z: b.z, act: 'sit' };
    }
    if (info.activity === 'rest' && chance(0.5)) { const b = BENCHES[(me + 2) % BENCHES.length]; return { x: b.x, z: b.z, act: 'sit' }; }
    if (!info.activity || info.activity === 'wander') {
      if (opts.fallenCount() > 0 && chance(0.12)) return { x: MEMORIAL.x + 0.2, z: MEMORIAL.z + 1.3, act: 'mourn' };
    }
    switch (info.activity) {
      case 'work': { const w = info.work && p[info.work]; return w && levels[info.work] > 0 ? { x: w.x + rnd(-1.6, 1.6), z: w.z + rnd(-0.5, 2.2), act: 'work' } : null; }
      case 'train': return (levels.training > 0) ? { x: p.training.x + rnd(-2, 2), z: p.training.z + rnd(-0.5, 2.6), act: 'train' } : null;
      case 'social': { const a = rnd(0, Math.PI * 2); return { x: Math.sin(a) * rnd(2.4, 3.6), z: Math.cos(a) * rnd(2.4, 3.6), act: 'social' }; }
      case 'rest': { const f = Math.atan2(-p.dorm.x, -p.dorm.z); return { x: p.dorm.x + Math.sin(f) * 2.4 + rnd(-1, 1), z: p.dorm.z + Math.cos(f) * 2.4 + rnd(-1, 1), act: 'rest' }; }
      default: { const a = rnd(0, Math.PI * 2), r = rnd(4, Math.min(12, WALL_R - 4)); return { x: Math.sin(a) * r, z: Math.cos(a) * r, act: 'wander' }; }
    }
  }

  function makeHero(id) {
    const mesh = W3.makeBillboard(S.heroCanvasWide(id, 'idle0'), HERO_W * 2, HERO_H);
    mesh.userData.heroId = id;
    const shadow = W3.blobShadow(0.45);
    world.scene.add(mesh); world.scene.add(shadow);
    const a = rnd(0, Math.PI * 2), r = rnd(3, 9);
    return { id, mesh, shadow, icon: null, iconKey: '', x: Math.sin(a) * r, z: Math.cos(a) * r, tx: null, tz: null, act: 'wander', wait: rnd(0, 2), face: 1, phase: Math.random() * 4, moving: false, alpha: 1 };
  }

  function setIcon(h, key) {
    if (h.iconKey === key) return;
    if (h.icon) { world.scene.remove(h.icon); h.icon = null; }
    h.iconKey = key;
    if (!key) return;
    const spec = { proposal: ['!', '#ffd040'], quarrel: ['怒', '#ff5a5a'], injured: ['✚', '#ff8a8a'], train: ['剣', '#e8e8f0'], rest: ['Z', '#a8c8ff'], social: ['…', '#ffffff'], work: ['鎚', '#ffd890'], hungry: ['腹', '#ffb070'] }[key];
    if (!spec) return;
    h.icon = W3.iconSprite(spec[0], spec[1], key === 'proposal' || key === 'quarrel' ? 0.7 : 0.5);
    world.scene.add(h.icon);
  }

  function sync() {
    const lv = {};
    for (const b of opts.getBuildings()) lv[b.key] = view2d ? R2D.buildingLv : b.lv;
    const fallen = view2d ? 0 : opts.fallenCount();
    const fort = view2d ? R2D.fort : (opts.getFort ? opts.getFort() : { wall: 1, tower: 0 });
    const key = JSON.stringify(lv) + ':' + (fallen > 0) + ':' + fort.wall + ':' + fort.tower;
    if (key !== sync.key) {
      sync.key = key;
      fortLv = { wall: fort.wall, tower: fort.tower };
      rebuildPlots(lv, fallen);
      buildFort();
      world.cam.bounds = WALL_R - 4;
      if (view2d) apply2D();
    }
    const list = opts.getHeroes();
    const ids = new Set(list.map(x => x.id));
    for (const id of Object.keys(heroes)) if (!ids.has(id)) { const h = heroes[id]; world.scene.remove(h.mesh); world.scene.remove(h.shadow); if (h.icon) world.scene.remove(h.icon); delete heroes[id]; }
    for (const info of list) {
      if (!heroes[info.id]) {
        heroes[info.id] = makeHero(info.id);
        if (sync.started) { const h = heroes[info.id]; h.x = PLOTS.gate.x; h.z = PLOTS.gate.z + 2.4; h.alpha = 0; }
      }
      const h = heroes[info.id];
      h.info = info;
      if (info.activity !== h.act || (info.quarrel && h.act !== 'quarrel')) { if (info.quarrel && h.act !== 'quarrel') setTimeout(() => say(info.id, 'quarrel', true), 300); h.act = info.quarrel ? 'quarrel' : info.activity; h.wait = 0; h.tx = null; }
    }
    sync.started = true;
  }

  /** 2D: 景色の立体は奥行きだけ描く（色は一枚絵）。草は描かない。動くもの（門の渦・水・炎）はそのまま */
  function apply2D() {
    const skip = new Set(fxList.map(f => f.mesh));
    const roots = [landGroup, fortGroup].concat(Object.values(plotGroups)).filter(Boolean);
    for (const g of roots) g.traverse(o => {
      if (!o.isMesh || skip.has(o) || o.userData.live) return;
      if (!o.userData.mat0) o.userData.mat0 = o.material;
      o.castShadow = o.receiveShadow = false;
      const m0 = Array.isArray(o.userData.mat0) ? o.userData.mat0[0] : o.userData.mat0;
      if (m0 && m0.alphaTest) { o.visible = false; return; }       // 草の房
      o.material = DEPTH_ONLY;
    });
  }
  /** 2D: 一枚絵を、カメラと同じ向きの板として奥に置く */
  function addBackdrop() {
    const art = root.ROOM2D_ART;
    if (!art || !world || bgPlane) return;
    const img = new Image();
    img.onload = () => {
      if (!world || !view2d) return;
      const tex = new THREE.Texture(img);
      // 色はそのまま画面に出す（後処理を通ると sRGB の変換がかからないため、変換しない）
      tex.anisotropy = 4; tex.needsUpdate = true;
      bgPlane = new THREE.Mesh(new THREE.PlaneGeometry(R2D.w, R2D.h), new THREE.MeshBasicMaterial({ map: tex, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
      const dir = new THREE.Vector3(0, Math.cos(R2D.pol), Math.sin(R2D.pol));
      bgPlane.position.copy(dir).multiplyScalar(-80);
      bgPlane.lookAt(bgPlane.position.clone().add(dir));
      bgPlane.renderOrder = -100; bgPlane.frustumCulled = false;
      bgPlane.layers.enableAll();
      world.scene.add(bgPlane);
    };
    img.src = art;
  }
  function loadBackdrop() {
    if (root.ROOM2D_ART) { addBackdrop(); return; }
    const sc = document.createElement('script');
    sc.src = 'js/room2d_art.js';
    sc.onload = addBackdrop;
    document.head.appendChild(sc);
  }

  function update(dt) {
    if (bgPlane) {                                  // 2D: 夜は絵を暗く青く
      const n = world.night || 0;
      bgPlane.material.color.setRGB(1 - n * 0.55, 1 - n * 0.5, 1 - n * 0.3);
    }
    t += dt;
    updateBubbles(dt);
    // 次元の門のうず
    if (portalCanvas && Math.floor(t * 12) !== update.pf) {
      update.pf = Math.floor(t * 12);
      const g = portalCanvas.getContext('2d');
      g.clearRect(0, 0, 32, 32);
      for (let r = 15; r > 0; r -= 3) { g.fillStyle = ['#2a1a5a', '#4a2a9a', '#7a4ad8', '#a87aff', '#e0c8ff'][Math.floor((15 - r) / 3) % 5]; g.beginPath(); g.arc(16, 16, r, 0, Math.PI * 2); g.fill(); }
      for (let i = 0; i < 10; i++) { const a = t * 2 + i * 0.63, rr = 3 + (i * 37 % 11); g.fillStyle = '#fff'; g.fillRect(16 + Math.cos(a) * rr, 16 + Math.sin(a) * rr, 1, 1); }
      portalTex.needsUpdate = true;
    }
    if (waterTex) waterTex.offset.x = (t * 0.05) % 1;
    for (const l of lights) l.intensity = l.userData.base * (0.6 + world.night * 0.9) * (0.92 + Math.sin(t * 7 + l.id) * 0.08);
    world.scene.traverse(o => { if (o.userData.window && o.material) o.material.color.setHSL(0.11, 0.9, 0.35 + world.night * 0.35); if (o.userData.flag) o.rotation.y = Math.sin(t * 2) * 0.25; });
    for (const f of fxList) { f.update(dt); f.mesh.rotation.y = world.cam.az; }
    // 英雄
    for (const h of Object.values(heroes)) {
      const info = h.info || {};
      if (h.wait > 0) h.wait -= dt;
      if (h.tx == null && h.wait <= 0) {
        const sp = spotFor(h, info);
        if (sp) { h.tx = sp.x; h.tz = sp.z; h.dest = sp.act; }
        else h.wait = rnd(2, 4);
      }
      h.moving = false;
      if (h.tx != null) {
        const dx = h.tx - h.x, dz = h.tz - h.z, d = Math.hypot(dx, dz);
        if (d < 0.08) {
          h.tx = null; h.wait = info.quarrel ? 1 : rnd(5, 12); h.arrived = h.dest;
          if (h.dest === 'sleep' || h.dest === 'eat' || h.dest === 'talk' || h.dest === 'sit') h.wait = rnd(14, 26);
          const k = { eat: 'eat', train: 'train', work: 'work', sit: 'rest', sleep: 'night' }[h.dest];
          if (k && chance(h.dest === 'sleep' ? 0.35 : 0.3)) say(h.id, k);
          if (h.dest === 'talk') h.talkT = rnd(1, 3);
        }
        else { const sp = Math.min(d, 1.5 * dt); h.x += dx / d * sp; h.z += dz / d * sp; h.moving = true; h.arrived = null; h.dirX = dx; h.dirZ = dz; }
      }
      // 画面での向き（カメラから見て右へ進んでいるか）
      if (h.moving) { const sx = h.dirX * Math.cos(world.cam.az) - h.dirZ * Math.sin(world.cam.az); if (Math.abs(sx) > 0.01) h.face = sx >= 0 ? 1 : -1; }
      if (info.quarrel && heroes[info.quarrel]) { const o = heroes[info.quarrel]; const sx = (o.x - h.x) * Math.cos(world.cam.az) - (o.z - h.z) * Math.sin(world.cam.az); h.face = sx >= 0 ? 1 : -1; }
      let pose = 'idle' + (Math.floor(t * 1.6 + h.phase) % 2);
      const art = S.isArt && S.isArt(h.id);
      const ap = (name, fallback) => (art ? name : fallback);
      if (h.moving) pose = 'walk' + (Math.floor(t * 8 + h.phase) % 4);
      else if (h.gesture && h.gesture.t > 0) { h.gesture.t -= dt; pose = h.gesture.kind === 'wave' ? ap('wave' + (Math.floor(t * 4) % 2), 'cast') : ap('cheer', 'cast'); }
      else if (info.quarrel) pose = Math.floor(t * 3) % 2 ? 'atk0' : 'hurt';
      else if (h.arrived === 'train') pose = Math.floor(t * 2.5 + h.phase) % 2 ? 'atk1' : 'atk0';
      else if (h.arrived === 'work') pose = Math.floor(t * 1.8 + h.phase) % 2 ? 'atk0' : 'idle0';
      else if (h.arrived === 'sleep') pose = ap('sleep', 'idle1');
      else if (h.arrived === 'eat') pose = ap(Math.floor(t * 0.9 + h.phase) % 3 === 0 ? 'eat1' : 'eat0', 'idle0');
      else if (h.arrived === 'sit') pose = ap('sit', 'idle0');
      else if (h.arrived === 'mourn') pose = ap('kneel', 'hurt');
      else if (h.arrived === 'talk') {
        pose = ap(Math.floor(t * 1.3 + h.phase) % 2 ? 'talk1' : 'talk0', 'idle0');
        const o = h.partner && heroes[h.partner];
        if (o) { const sx = (o.x - h.x) * Math.cos(world.cam.az) - (o.z - h.z) * Math.sin(world.cam.az); h.face = sx >= 0 ? 1 : -1; }
        h.talkT = (h.talkT || 0) - dt;
        if (h.talkT <= 0) { h.talkT = rnd(4, 7); if (!o || o.arrived === 'talk') say(h.id, 'talk'); }
      }
      // 歩いている仲間とすれ違ったら、手を振る
      if (!h.moving && !info.quarrel && (!h.gesture || h.gesture.t <= 0) && h.arrived !== 'sleep' && chance(dt * 0.15)) {
        const o = Object.values(heroes).find(x => x !== h && x.moving && Math.hypot(x.x - h.x, x.z - h.z) < 3);
        if (o) { h.gesture = { kind: 'wave', t: 2.2 }; const sx = (o.x - h.x) * Math.cos(world.cam.az) - (o.z - h.z) * Math.sin(world.cam.az); h.face = sx >= 0 ? 1 : -1; }
      }
      W3.setBillboardCanvas(h.mesh, S.heroCanvasWide(h.id, pose), h.face < 0);
      const shake = info.quarrel ? Math.sin(t * 30) * 0.03 : 0;
      h.mesh.position.set(h.x + shake, 0, h.z);
      h.mesh.rotation.y = world.cam.az;
      if (view2d) h.mesh.scale.y = 1 / Math.sin(R2D.pol) * 0.9;      // 2D: 見下ろしでつぶれないように
      if (h.alpha < 1) { h.alpha = Math.min(1, h.alpha + dt * 0.8); h.mesh.material.opacity = h.alpha; }
      h.shadow.position.set(h.x, 0.02, h.z);
      const ik = info.quarrel ? 'quarrel' : info.proposal ? 'proposal' : info.injured ? 'injured' : (h.arrived && !h.moving ? (h.arrived === 'train' ? 'train' : h.arrived === 'rest' ? 'rest' : h.arrived === 'work' ? 'work' : '') : '');
      setIcon(h, ik);
      if (h.icon) h.icon.position.set(h.x, HERO_H + 0.5 + Math.sin(t * 3 + h.phase) * 0.06, h.z);
      if (h.selected) h.shadow.material.color.set(0xffe27a); else h.shadow.material.color.set(0xffffff);
    }
  }

  /** 吹き出しを英雄の頭の上に動かす。ときどき、だれかがひとりごとを言う */
  function updateBubbles(dt) {
    if (!bubbleLayer) return;
    const rect = container.getBoundingClientRect();
    for (const b of bubbles.slice()) {
      b.t += dt;
      const h = heroes[b.id];
      if (!h || b.t > b.life) { b.el.remove(); bubbles.splice(bubbles.indexOf(b), 1); continue; }
      const p = world.toScreen(new THREE.Vector3(h.x, HERO_H + 0.35, h.z));
      b.el.style.transform = `translate(${p.x - rect.left}px, ${p.y - rect.top}px) translate(-50%, -100%)`;
      b.el.style.opacity = String(Math.min(1, b.t * 4, (b.life - b.t) * 2));
      b.el.hidden = !p.visible;
    }
    updateBubbles.idle = (updateBubbles.idle || rnd(8, 16)) - dt;
    if (updateBubbles.idle <= 0) {
      updateBubbles.idle = rnd(22, 40);
      const awake = Object.values(heroes).filter(h => h.arrived !== 'sleep');
      if (awake.length) { const h = awake[Math.floor(Math.random() * awake.length)]; const hr = clockHour(); say(h.id, hr >= 6 && hr < 9 ? 'morning' : 'idle'); }
    }
  }

  function onTap(ev) {
    const heroMeshes = Object.values(heroes).map(h => h.mesh);
    const hit = ev.pick(heroMeshes)[0];
    if (hit && hit.object.userData.heroId) {
      const id = hit.object.userData.heroId;
      for (const h of Object.values(heroes)) h.selected = h.id === id;
      opts.onHero(id);
      return;
    }
    const objs = Object.values(plotGroups).concat(memorialGroup ? [memorialGroup] : [], fortGroup ? [fortGroup] : []);
    const b = ev.pick(objs)[0];
    if (b && b.object.userData.key) {
      const key = b.object.userData.key, p = key === 'memorial' ? MEMORIAL : PLOTS[key];
      if (p) world.focus(p.x, p.z, Math.min(world.cam.distGoal, 17));            // その建物へカメラを寄せる
      if (key === 'memorial') opts.onMemorial && opts.onMemorial(); else opts.onBuilding(key);
    }
  }

  const Room = {
    mount(el, options) {
      opts = options;
      if (world && container === el) { sync(); world.resize(); this.start(); return; }
      if (world) { world.dispose(); world = null; heroes = {}; sync.key = ''; }
      container = el;
      mats();
      bgPlane = null;
      world = view2d
        ? W3.createWorld(el, { ortho: { pol: R2D.pol, w: R2D.w, h: R2D.h }, dist: 40, minDist: 22, maxDist: 50, shadows: false, bloom: 0, pixel: false, tilt: false, onTap })
        : W3.createWorld(el, { dist: 26, az: 0.55, pol: 0.82, fov: 30, minDist: 8, maxDist: 52, bounds: 15, shadowSize: 26, pixel: false, tilt: false, autoPitch: [1.02, 0.66], onTap });
      if (view2d) loadBackdrop();
      buildGround();
      sync.key = ''; sync.started = false;
      sync();
      world.onFrame = (dt) => update(dt);
      world.setTimeOfDay();
      if (bubbleLayer) bubbleLayer.remove();
      bubbleLayer = document.createElement('div');
      bubbleLayer.className = 'bubble-layer';
      el.appendChild(bubbleLayer);
      this.start();
    },
    start() { if (world) { world.start(); if (root.Sound) root.Sound.ambient('room', () => (world ? world.night : 0)); } },
    /** 第12版（試作）: 2D の画面に切り替える */
    is2D() { return view2d; },
    setView2D(on) {
      view2d = !!on;
      try { localStorage.setItem('seikan-view', on ? '2d' : '3d'); } catch (e) { /* 保存できなくても切り替える */ }
      if (!container || !opts) return;
      const el = container;
      if (world) { world.dispose(); world = null; }
      heroes = {}; sync.key = ''; bgPlane = null;
      for (const b of bubbles.splice(0)) if (b.el) b.el.remove();
      this.mount(el, opts);
    },
    stop() { if (world) world.stop(); if (root.Sound) root.Sound.ambient(null); },
    refresh() { if (opts && world) sync(); },
    resize() { if (world) world.resize(); },
    setTime(hour) { hourOverride = hour; if (world) world.setTimeOfDay(hour); for (const h of Object.values(heroes)) { h.tx = null; h.wait = 0; h.arrived = null; } },
    /** 塔から帰ってきた: 編成の英雄は門の前で（勝てば喜ぶ）、ほかの英雄は出迎えて手を振る */
    welcomeBack(partyIds, win) {
      const g = PLOTS.gate;
      Object.values(heroes).forEach((h, i) => {
        const inParty = partyIds.includes(h.id);
        if (inParty) { h.x = g.x + (i % 3 - 1) * 1.1; h.z = g.z + 2.6 + Math.floor(i / 3) * 0.8; h.tx = null; h.arrived = null; h.wait = 3; h.gesture = win ? { kind: 'cheer', t: 2.5 } : null; setTimeout(() => say(h.id, win ? 'victory' : 'defeat', true), 400 + i * 500); }
        else { h.tx = g.x + (i % 4 - 1.5) * 1.0; h.tz = g.z + 4.6; h.dest = 'welcome'; h.wait = 0; setTimeout(() => { h.gesture = { kind: 'wave', t: 2.6 }; say(h.id, 'wave', true); }, 2600 + i * 300); }
      });
    },
    say(id, key) { return say(id, key, true); },
    bubbleCount() { return bubbles.length; },
    rotate(d) { if (world) world.rotate(d); },
    /** 視点の状態（テスト用） */
    camInfo() { if (!world) return null; const c = world.cam; return { dist: c.dist, distGoal: c.distGoal, az: c.az, azGoal: c.azGoal, pol: c.pol, follow: !!c.follow, x: c.target.x, z: c.target.z }; },
    zoom(f) { if (world) world.zoom(f); },
    clearSelection() { for (const h of Object.values(heroes)) h.selected = false; },
    follow(id) { const h = heroes[id]; if (h && world) { world.cam.follow = () => new THREE.Vector3(h.x, 0, h.z); world.cam.pauseUntil = 0; if (world.cam.distGoal > 18) world.cam.distGoal = Math.max(world.cam.minDist, 14); } },
    resetView() { if (world) { world.cam.follow = null; world.resetView(); } },
    /** 書き出し用（2D の背景を Blender で描くとき）: 景色のまとまりと、除く演出 */
    _exportRoots() { return { list: [landGroup, fortGroup].concat(Object.values(plotGroups), memorialGroup ? [memorialGroup] : []).filter(Boolean), skip: fxList.map(f => f.mesh) }; },
    _r2d: R2D,
    debug() { return Object.values(heroes).map(h => ({ id: h.id, x: +h.x.toFixed(2), z: +h.z.toFixed(2), act: h.act, moving: h.moving, arrived: h.arrived || null, dest: h.dest || null })); },
    screenPos(id) { const h = heroes[id]; return h && world ? world.toScreen(new THREE.Vector3(h.x, 1.0, h.z)) : null; },
    fortPos() { if (!world) return null; const a = Math.PI * 0.75; return world.toScreen(new THREE.Vector3(Math.sin(a) * WALL_R, 1.4, -Math.cos(a) * WALL_R)); },
    plotPos(key) { const p = key === 'memorial' ? MEMORIAL : PLOTS[key]; return p && world ? world.toScreen(new THREE.Vector3(p.x, key === 'training' ? 0.4 : 1.2, p.z)) : null; },
    get world() { return world; },
  };
  root.Room = Room;
})(window);
