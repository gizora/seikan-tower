/* 星喚の塔 — 塔の中の映像（マスターが見ている、広いマップでの英雄たちの様子を立体で描く） */
(function (root) {
  'use strict';
  const THREE = root.THREE;
  const W3 = root.W3;
  const S = root.Sprites;
  const D = root.GameData;
  const SC = root.Scenery;
  const E = root.BattleEngine;
  const T = E.TILE;

  // 区域ごとの床と岩の色
  const THEMES = [
    { floor: ['#5a6a3a', '#526234', '#627240', '#4a5a30'], rock: ['#5a5a50', '#525248', '#62625a'], light: 0xfff0d0, fog: 0x1a2418 },
    { floor: ['#4a4450', '#423c48', '#524c58', '#3a3440'], rock: ['#3a3440', '#34303a', '#423c48'], light: 0xc8b8ff, fog: 0x140f1c },
    { floor: ['#c8d4e0', '#bccad8', '#d4dee8', '#b0c0d0'], rock: ['#8a9aac', '#7a8a9c', '#9aaabc'], light: 0xd8ecff, fog: 0x2a3446 },
    { floor: ['#7a6040', '#6e5638', '#866a48', '#644e32'], rock: ['#5a4630', '#4e3e2a', '#665238'], light: 0xffd8a0, fog: 0x241a10 },
    { floor: ['#3a3048', '#342a40', '#403650', '#2e263a'], rock: ['#2a2234', '#241e2e', '#30283c'], light: 0xa890ff, fog: 0x0e0a16 },
    { floor: ['#5a3020', '#502a1c', '#643626', '#482618'], rock: ['#3a1c14', '#321810', '#42221a'], light: 0xff9a60, fog: 0x1e0a06 },
    { floor: ['#2a5a6a', '#245262', '#306272', '#1e4a5a'], rock: ['#1e3a4a', '#1a3442', '#224052'], light: 0x90d8ff, fog: 0x081a24 },
    { floor: ['#d8dce8', '#ccd2e0', '#e4e8f0', '#c0c8d8'], rock: ['#a8b0c4', '#9aa2b8', '#b4bcd0'], light: 0xfff8e0, fog: 0x3a4460 },
    { floor: ['#2a2848', '#24223e', '#302e52', '#1e1c38'], rock: ['#1a1830', '#16142a', '#1e1c36'], light: 0xc0b0ff, fog: 0x0a0818 },
    { floor: ['#3a2a3a', '#342434', '#403040', '#2e202e'], rock: ['#24182a', '#1e1424', '#2a1c30'], light: 0xff90c0, fog: 0x10060e },
  ];

  let world = null, container = null, layer = null, opts = null;
  let ex = null;
  let units = {};                // id → { mesh, shadow, bar, barBg, icon, iconKey, hitT, atkT, lastHp }
  let floorMesh = null, wallMesh = null, waterMesh = null, bushMesh = null, highMesh = null, waterTex = null;
  let tileIndex = null;          // タイル → { mesh, index }
  let lastExplored = 0;
  let fxList = [];
  let numbers = [];
  let npcObj = null, relicObjs = [], exitObj = null, campObjs = [], clueObjs = [], outpostObjs = [], spotObjs = [];
  let fortObj = null;   // 第50版: 防衛の砦（城壁・門・四隅の塔）
  /** 第35版: 大地図の拠点（かがり火・柵・見張り台・罠） */
  function addOutpostObj(o) {
    if (o.lord) { if (!outpostObjs.some(x => x.o === o)) outpostObjs.push(lordObj(o)); return; }
    if (!root.FieldNecro || !root.FieldNecro.outpost || outpostObjs.some(x => x.o === o)) return;
    outpostObjs.push(root.FieldNecro.outpost(world, o, toWorld(o.x, o.y, ex.map), W3));
  }
  let t = 0, targeting = false, picked = null, followAll = true;
  // 第9版: 吹き出し（口調つきの台詞）と、出来事に合わせた動き
  const bubbles = [], incants = [];      // incants = 頭の上に光る詠唱の文字
  const lastSay = {};
  function say(uid, key, force) {
    const rec = units[uid];
    if (!rec || !layer || rec.u.side !== 'hero') return false;
    if (rec.u.chant) return false;                                    // 第113版: 唱えているあいだは、ほかのことを言わない
    const def = D.heroById[rec.u.heroId];
    const v = def && def.voice && def.voice[key];
    if (!v || !v.length) return false;
    const now = performance.now();
    if (!force && lastSay[uid] && now - lastSay[uid] < 5000) return false;
    lastSay[uid] = now;
    for (const b of bubbles.filter(b => b.id === uid)) { b.el.remove(); bubbles.splice(bubbles.indexOf(b), 1); }
    const el = document.createElement('div');
    el.className = 'bubble' + (ex && ex.leader() && ex.leader().id === uid ? ' lead' : '');
    el.textContent = v[Math.floor(Math.random() * v.length)];
    layer.appendChild(el);
    bubbles.push({ el, id: uid, t: 0, life: 2.4 + el.textContent.length * 0.12 });
    while (bubbles.length > 3) { const b = bubbles.shift(); b.el.remove(); }
    return true;
  }
  // ---------- 第116版: 崖（踏み台と引き上げ）と、その上の宝箱 ----------
  //   台本の 1 行 = [時刻, ポーズ, 合わせ方, 崖の面からの距離 d（+ が下の側）, 高さ h, 動き方, 1 = 崖のほうを向く]
  //   合わせ方: b 足もとを置く / t 絵の「合わせる点」（手）を置く / p 踏み台の手に足をのせる / q 引き上げ役の手をつかむ。動き方: '' その場 / m なめらか / l 同じ速さ / o 速く出て止まる / j 跳び下りる
  const LH = E.LEDGE.H;
  const COOP = {
    a: [[0, 'idle', 'b', 1.25, 0, '', 1], [.35, 'boost_9', 'b', 1.25, 0, '', 1], [1.05, 'boost_1', 'b', 1.0, 0, 'm'], [1.2, 'boost_2', 'b', .72, 0, ''], [1.75, 'boost_3', 'b', .72, 0, ''], [1.95, 'boost_2', 'b', .72, 0, ''],
      [2.17, 'boost_4', 'b', .72, 0, ''], [2.33, 'boost_5', 'b', .72, 0, ''], [2.41, 'boost_6', 'b', .72, 0, ''], [2.49, 'boost_7', 'b', .72, 0, ''], [2.75, 'boost_8', 'b', .72, 0, ''], [3.05, 'boost_9', 'b', .72, 0, 'm'], [3.55, 'boost_9', 'b', 1.35, 0, '', 1],
      [4.45, 'hang_0', 'b', 1.3, 0, '', 1], [4.67, 'hang_1', 'b', 1.25, .1, 'o', 1], [4.87, 'hang_2', 't', .2, 2.70, '', 1], [5.02, 'hang_3', 't', .2, 2.68, '', 1], [5.2, 'hang_4', 't', .2, 2.68, '', 1], [5.38, 'hang_2', 't', .2, 2.68, '', 1],
      [5.52, 'hang_5', 't', .2, 2.70, '', 1], [5.62, 'hang_6', 't', .2, 2.86, '', 1], [5.78, 'hang_7', 'q', 0, 0, '', 1], [6.0, 'hang_8', 'q', 0, 0, '', 1], [6.22, 'hang_9', 'b', -.45, LH, '', 1], [6.46, 'hang_10', 'b', -.5, LH, '', 1], [6.62, 'hang_11', 'b', -.55, LH, '', 1],
      [8.55, 'hang_11', 'b', -.55, LH, ''], [8.7, 'run', 'b', -.55, LH, 'l'], [8.9, 'hang_0', 'b', -.14, LH, ''], [9.05, 'hang_1', 'b', -.1, LH, 'j'], [9.42, 'hang_9', 'b', 1.9, 0, ''], [9.58, 'hang_10', 'b', 1.9, 0, ''], [9.74, 'hang_11', 'b', 1.9, 0, ''], [99, 'hang_11', 'b', 1.9, 0, '']],
    b: [[0, 'idle', 'b', 2.75, 0, '', 1], [1.6, 'run', 'b', 2.75, 0, 'l', 1], [2.09, 'scale_0', 'p', 0, 0, '', 1], [2.33, 'scale_1', 'p', 0, 0, '', 1], [2.41, 'scale_2', 'p', 0, 0, 'o', 1], [2.52, 'scale_3', 't', .12, 2.7, 'o', 1], [2.72, 'scale_4', 't', 0, LH, '', 1], [2.9, 'scale_5', 't', 0, LH, '', 1],
      [3.06, 'scale_6', 't', 0, LH + .02, '', 1], [3.2, 'scale_7', 't', -.02, LH + .08, '', 1], [3.34, 'scale_8', 'b', -.42, LH, '', 1], [3.5, 'scale_9', 'b', -.5, LH, '', 1], [3.62, 'scale_10', 'b', -.55, LH, ''],
      [3.8, 'help_0', 'b', -.5, LH, 'm'], [4.0, 'help_1', 'b', -.4, LH, ''], [4.16, 'help_2', 't', .2, 2.70, ''], [4.4, 'help_3', 't', .2, 2.70, ''], [4.62, 'help_2', 't', .2, 2.70, ''], [4.87, 'help_5', 't', .2, 2.70, ''], [5.02, 'help_4', 't', .2, 2.68, ''], [5.38, 'help_5', 't', .2, 2.70, ''],
      [5.62, 'help_6', 't', .2, 2.86, ''], [5.78, 'help_7', 'b', -.5, LH, 'm'], [6.0, 'help_8', 'b', -.7, LH, 'm'], [6.24, 'help_9', 'b', -1.2, LH, 'm'], [6.5, 'help_10', 'b', -1.5, LH, ''],
      [6.75, 'run', 'b', -1.5, LH, 'l', 1], [6.95, 'boost_1', 'b', -1.86, LH, '', 1], [7.08, 'boost_2', 'b', -1.88, LH, '', 1], [7.3, 'boost_4', 'b', -1.88, LH, '', 1], [7.5, 'boost_5', 'b', -1.88, LH, '', 1], [7.6, 'boost_6', 'b', -1.88, LH, '', 1], [7.7, 'boost_7', 'b', -1.88, LH, '', 1], [8.15, 'boost_8', 'b', -1.88, LH, '', 1], [8.35, 'boost_9', 'b', -1.88, LH, '', 1],
      [8.6, 'run', 'b', -1.88, LH, 'l'], [9.1, 'hang_0', 'b', -.14, LH, ''], [9.24, 'hang_1', 'b', -.1, LH, 'j'], [9.58, 'hang_9', 'b', .95, 0, ''], [9.74, 'hang_10', 'b', .95, 0, ''], [9.86, 'hang_11', 'b', .95, 0, ''], [99, 'hang_11', 'b', .95, 0, '']],
  };
  const COOP_FX = [[1.2, 'land', 'a'], [2.09, 'land', 'a'], [2.49, 'hop', 'a'], [2.72, 'grab', 'b'], [3.34, 'land', 'b'], [4.67, 'hop', 'a'], [4.87, 'grab', 'b', 1], [6.2, 'land', 'a'], [7.5, 'chest'], [9.42, 'land', 'a', 1], [9.58, 'land', 'b', 1]];
  let gateObj = null;      // 第118版: 石板・扉・近道（gate_fx.js）
  let climb = null, ledgeObj = null, ledgeObjs = [];      // climb = いま登っている仲間の見た目 { c, t, tr（id ごとの台本）, fx, drop }。ledgeObj = いまの崖
  const climbRole = (u) => (climb && climb.tr[u.id] && !(climb.c.free && climb.c.free[u.id]) && climb.t < climb.tr[u.id].end ? climb.tr[u.id].r : null);
  /** 崖の面からの距離 d・高さ h・横 s の場所（世界の座標） */
  function ledgeAt(d, h, s) { const L = ledgeObj.L, p = toWorld(L.x + L.nx * (d - .5) + L.ny * (s || 0), L.y + L.ny * (d - .5) + L.nx * (s || 0), ex.map); return { x: p.x, y: ledgeObj.base + h, z: p.z }; }
  const climbSide = () => { const L = ledgeObj.L, az = world.cam.az; return L.ny * Math.sin(az) - L.nx * Math.cos(az) >= 0 ? 1 : -1; };      // 崖のほうは、画面の右か左か
  /** 登る人ごとの台本を、1 本の時間の流れに並べる（協力の階では、上の人が残りの仲間を 1 人ずつ引き上げる） */
  function climbTracks(c) {
    const tr = {}, fx = [], cut = (L, from, to, dt) => L.filter(K => K[0] >= from && K[0] <= to).map(K => [K[0] + dt].concat(K.slice(1))), P = E.LEDGE.pull;
    if (!c.L.cliff) { tr[c.a] = { r: 'a', L: COOP.a, end: 99 }; tr[c.b] = { r: 'b', L: COOP.b, end: 99 }; for (const [k, n, r, big] of COOP_FX) fx.push([k, n, r === 'a' ? c.a : c.b, big]); return { tr, fx }; }
    const pulls = [];
    for (const [id, q] of Object.entries(c.S)) {
      if (q.r === 'a' || q.r === 'c') {
        const o = q.at - 3.8; pulls.push(o);
        const L = (q.r === 'a' ? cut(COOP.a, 0, 6.5, 0) : [[0, 'idle', 'b', q.d, 0, '', 1, q.s], [q.at - .25, 'run', 'b', q.d, 0, 'l', 1, q.s]].concat(cut(COOP.a, 4.45, 6.5, o))).concat([[6.62 + o, 'run', 'b', -.55, LH, 'l', 1], [7.5 + o, 'idle', 'b', q.td, LH, '', 1, q.ts], [99, 'idle', 'b', q.td, LH, '', 1, q.ts]]);
        tr[id] = { r: q.r, L, end: 7.55 + o }; fx.push([4.67 + o, 'hop', id], [4.87 + o, 'grab', c.b, 1], [6.2 + o, 'land', id]); if (q.r === 'a') fx.push([1.2, 'land', id], [2.09, 'land', id], [2.49, 'hop', id], [2.72, 'grab', c.b], [3.34, 'land', c.b]);
      } else if (q.r === 'l') {
        const L = [[0, 'idle', 'b', 1.3, 0, '', 1], [1, 'run', 'b', 1.3, 0, 'l', 1]], n = 14; for (let i = 0; i <= n; i++) L.push([1.35 + i * .62, i % 2 ? 'hang_4' : 'hang_3', 't', .16, 1.72 + (LH - 1.78) * i / n, 'm', 1]);
        tr[id] = { r: 'l', L: L.concat(cut(COOP.b, 2.72, 3.62, 7.6), [[11.4, 'run', 'b', -.55, LH, 'l', 1], [12, 'idle', 'b', -1.5, LH, '', 1], [99, 'idle', 'b', -1.5, LH, '', 1]]), end: 99 }; for (let i = 1; i <= n; i++) fx.push([1.35 + i * .62, 'step', id]); fx.push([10.94, 'land', id]);
      }
    }
    pulls.sort((x, y) => x - y); const b = tr[c.b] || (tr[c.b] = { r: 'b', L: c.S[c.b].r === 'h' ? [[0, 'run', 'b', -1.5, LH, 'l']] : cut(COOP.b, 0, 3.62, 0), end: 99 });
    if (b.r === 'b') { pulls.forEach((o, i) => { if (i) b.L.push([3.2 + o, 'run', 'b', -1.5, LH, 'l']); b.L.push(...cut(COOP.b, 3.8, 6.5, o)); }); const o = pulls[pulls.length - 1]; b.L.push([6.8 + o, 'idle', 'b', -1.5, LH, '', 1], [99, 'idle', 'b', -1.5, LH, '', 1]); }
    return { tr, fx: fx.sort((x, y) => x[0] - y[0]) };
  }
  function climbPos(r, K) {
    const az = world.cam.az, rx = Math.cos(az), rz = -Math.sin(az), f = (K[6] ? 1 : -1) * climbSide(), g = S.workGrip(units[r].u.heroId, 'climb', K[1]) || { tip: [48, 96] };
    const w = K[2] === 'p' ? climbNow(climb.c.a).tip : K[2] === 'q' ? climbNow(climb.c.b).tip : ledgeAt(K[3], K[4], K[7]), ox = (g.tip[0] - 48) / 48 * f, oy = (96 - g.tip[1]) / 48;
    return K[2] === 'b' ? { x: w.x, y: w.y, z: w.z, tip: { x: w.x + rx * ox, y: w.y + oy, z: w.z + rz * ox } } : { x: w.x - rx * ox, y: w.y - oy, z: w.z - rz * ox, tip: w };
  }
  function climbNow(r) {
    const L = climb.tr[r].L, t = climb.t; let i = 0; while (i < L.length - 2 && L[i + 1][0] <= t) i++;
    const A = L[i], B = L[i + 1], a = climbPos(r, A); a.K = A; if (!A[5]) return a;
    const k0 = Math.max(0, Math.min(1, (t - A[0]) / (B[0] - A[0]))), k = A[5] === 'l' || A[5] === 'j' ? k0 : A[5] === 'o' ? 1 - (1 - k0) * (1 - k0) : k0 * k0 * (3 - 2 * k0), b = climbPos(r, B), mx = (p, q) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * (A[5] === 'j' ? k * k : k) + (A[5] === 'j' ? 1.9 * k * (1 - k) : 0), z: p.z + (q.z - p.z) * k });
    return Object.assign(mx(a, b), { tip: mx(a.tip, b.tip), K: A });
  }
  function climbStep(dt) {
    const c = ex.coop; dt *= Field.rate;
    if (climb && (!c || c !== climb.c) && !(climb.drop && climb.drop.t < climb.drop.dur && ex.state === 'running')) climbEnd();
    if (!climb) { const L = c ? c.L : ex.ledge, o = L && ledgeObjs.find(q => q.L === L); if (o) ledgeObj = o; }
    if (!climb && ledgeObj && c && c.phase === 'act') climb = Object.assign({ c, t: c.t }, climbTracks(c));
    if (climb && !Object.keys(climb.tr).every(id => units[id])) climb = null;
    for (const o of ledgeObjs) o.update(dt);
    if (!climb) return;
    if (c && c.phase === 'drop' && !climb.drop) { climb.drop = { t: 0, dur: .45, from: {}, to: {} }; for (const id of Object.keys(climb.tr)) if (climbRole(units[id].u) && c.settle[id]) { const s = c.settle[id], p = toWorld(s.x, s.y, ex.map), q = climbNow(id); climb.drop.from[id] = q; climb.drop.to[id] = { x: p.x, y: heightAt(s.x, s.y), z: p.z }; if (q.y - climb.drop.to[id].y > .3) climb.drop.hop = true; } if (root.Sound && climb.drop.hop) root.Sound.play('miss', null, 100); }
    if (climb.drop) { const d = climb.drop, t0 = d.t; d.t += dt; if (t0 < d.dur && d.t >= d.dur) for (const id of Object.keys(d.to)) if (d.from[id].y - d.to[id].y > .3) { const p = d.to[id]; TechFX.land(new THREE.Vector3(p.x, p.y + .02, p.z)); } return; }
    const t0 = climb.t; climb.t = Math.max(c.t - .1, Math.min(c.t + .12, t0 + dt));
    for (const [k, n, r, big] of climb.fx) if (k > t0 && k <= climb.t) {
      if (n === 'chest') { ledgeObj.open(); continue; }
      if (n === 'step') { if (root.Sound) root.Sound.play('chop', null, 40); continue; }
      const q = climbNow(r), foot = new THREE.Vector3(q.x, q.y + .02, q.z);
      if (n === 'hop') TechFX.hopFx(foot); else if (n === 'land') TechFX.land(foot); else if (big) flash(q.tip.x, q.tip.y, q.tip.z, 0xffe2a0, 1.6, .25, 3);
      if (root.Sound) root.Sound.play(n === 'grab' ? 'grab' : n === 'hop' ? 'slash' : big ? 'thud' : 'chop', null, 40);
    }
  }
  function climbEnd() { for (const id of Object.keys(climb.tr)) { const rec = units[id]; if (rec) { rec.vx = null; rec.mesh.material.depthTest = true; rec.mesh.renderOrder = 0; } } climb = null; }
  /** 登っている 2 人の板を、台本の場所に置く */
  function climbPlace(u, rec) {
    const r = climbRole(u); if (rec.climbOn && !r) { rec.vx = null; rec.mesh.material.depthTest = true; rec.mesh.renderOrder = 0; rec.climbOn = false; }      // 上に着いた仲間から、いつもの動きに戻る
    if (!r || rec.tr || !u.alive || (climb.drop && !climb.drop.to[u.id])) return;
    rec.climbOn = true;
    const L = ledgeObj.L, az = world.cam.az, pol = world.cam.pol, d = climb.drop; let q, name, face;
    if (d) { const k = Math.min(1, d.t / d.dur), p = d.to[u.id], s = d.from[u.id], up = s.y - p.y > .3; if (!up) { q = p; name = 'idle'; face = true; } else { q = { x: s.x + (p.x - s.x) * k, y: Math.max(p.y, s.y + (p.y - s.y) * k * k + .8 * k * (1 - k)), z: s.z + (p.z - s.z) * k }; name = k < .8 ? 'hang_1' : 'hang_9'; face = false; } }
    else { q = climbNow(u.id); name = q.K[1]; face = !!q.K[6]; }
    const ps = name === 'run' ? 'run_' + Math.floor(climb.t * 15) % 8 : name === 'idle' ? 'rest_' + Math.floor(climb.t * 4) % 8 : name, c = S.heroCanvasPack(u.heroId, ps);
    W3.setBillboardCanvas(rec.mesh, c, (face ? 1 : -1) * climbSide() < 0); rec.mesh.scale.set(c.fit || 1, c.fit || 1, 1); rec.mesh.visible = true;
    if (rec.mesh.userData.halo) rec.mesh.userData.halo.material.uniforms.map.value = rec.mesh.material.map;
    rec.mesh.rotation.set(0, az, 0); rec.mesh.material.color.setRGB(1, 1, 1);
    const n = r === 'b' ? .61 : .55, away = L.nx * Math.sin(az) + L.ny * Math.cos(az) < .1;       // 画面の見た目を変えずに少し手前へ（崖にめりこまない）。崖の裏から見ているときは、岩の手前に描く
    rec.mesh.material.depthTest = !away; rec.mesh.renderOrder = away ? 8 : 0;
    rec.mesh.position.set(q.x + Math.sin(az) * Math.sin(pol) * n, q.y + Math.cos(pol) * n, q.z + Math.cos(az) * Math.sin(pol) * n);
    const f = ledgeAt(0, 0), top = (q.x - f.x) * L.nx + (q.z - f.z) * L.ny < .02 && q.y - ledgeObj.base > LH - .3, gy = ledgeObj.base + (top ? LH : 0);
    rec.shadow.visible = q.y - gy < .05; rec.shadow.position.set(q.x, gy + .03, q.z); rec.still = null;
  }
  /** 岩肌（コードで描く。横 3 マス・1 マス = 32 ドット）。色は、その区域の壁と床に合わせる */
  function ledgeRock(st) {
    const P = 32, W = 3 * P, H = LH * P, c = document.createElement('canvas'); c.width = W; c.height = H + W; const g = c.getContext('2d'), im = g.createImageData(W, H + W), rn = (a, b, s) => { const n = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453; return n - Math.floor(n); };
    const CW = 24, CH = 13.7, near2 = (x, y) => { const i = Math.floor(x / CW), j = Math.floor(y / CH); let a = 1e9, b = 1e9, id = null; for (let v = -1; v < 2; v++) for (let q = -1; q < 2; q++) { const J = j + v, I = i + q, m = ((I % 4) + 4) % 4, px = (I + .5 + (J & 1 ? .5 : 0) + (rn(m, J, 1) - .5) * .7) * CW, py = (J + .5 + (rn(m, J, 2) - .5) * .7) * CH, d = Math.hypot((x - px) * .62, y - py); if (d < a) { b = a; a = d; id = [m, J, x - px, y - py]; } else if (d < b) b = d; } return [a, b, id]; };
    const hex = (s) => { const k = new THREE.Color(s); return [k.r * 255, k.g * 255, k.b * 255]; }, pc = (o, d) => hex((o && (o.pal ? o.pal[1] || o.pal[0] : o.base || o.top)) || d), mid = pc(st && st.wall, '#6a6068'), fl = pc(st && st.floor, '#4b6b37');
    const lift = (q, l) => { const L = Math.max(12, (q[0] + q[1] + q[2]) / 3); return q.map(v => Math.min(235, (v * .6 + L * .4) * l / L)); }, C = [34, 62, 88, 114, 144].map(l => lift(mid, l)), F = [44, 84, 122].map(l => { const L = Math.max(12, (fl[0] + fl[1] + fl[2]) / 3); return fl.map(v => Math.min(240, v * l / L)); });
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const [a, b, id] = near2(x, y), e = b - a; let k = 1.7 + (rn(id[0], id[1], 3) - .5) * .9 - id[3] * .11 - id[2] * .02 + (rn(x >> 1, y >> 1, 4) - .5) * .5 - y / H * .9 + .3; if (e < 1.5) k = 0; else if (e < 3 && id[3] < 0) k += 1;
      let q = C[Math.max(0, Math.min(4, Math.round(k)))]; const moss = 5 + 6 * rn(Math.floor(x / 5), 0, 7) + 3 * Math.sin(x * Math.PI / 16); if (y < moss) q = y < moss - 5 ? F[2] : y < moss - 2 ? F[1] : F[0];
      const o = (y * W + x) * 4; im.data[o] = q[0]; im.data[o + 1] = q[1]; im.data[o + 2] = q[2]; im.data[o + 3] = 255;
    }
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const n = rn(x >> 1, y >> 1, 9), m = rn(Math.floor(x / 9 + rn(0, y >> 2, 5)), Math.floor(y / 7), 6), q = F[n > .92 ? 2 : 1], o = ((H + y) * W + x) * 4, l = n > .92 ? .8 : (m < .3 ? .8 : .95) * (n < .12 ? .86 : 1); im.data[o] = q[0] * l; im.data[o + 1] = q[1] * l; im.data[o + 2] = q[2] * l; im.data[o + 3] = 255; }      // 下半分は、上の面の土と草
    g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.magFilter = t.minFilter = THREE.NearestFilter; t.encoding = THREE.sRGBEncoding; return t;
  }
  /** 協力の階: 段の境目を、ぜんぶ岩肌にする（登れる所より暗い）。見えた所だけ出す */
  function buildCliffLine() {
    const map = ex.map, W = map.w, pos = [], uv = [], nor = [], faces = [], V0 = 3 / (LH + 3);
    for (let y = 1; y < map.h - 1; y++) for (let x = 1; x < W - 1; x++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const i = y * W + x, j = (y + dy) * W + x + dx, n = Math.round((map.lv[i] - map.lv[j]) / 6); if (n <= 0 || map.cliffs.some(c => c.tiles.includes(i) && dx === c.nx && dy === c.ny)) continue;
      const p = toWorld(x + dx * .515, y + dy * .515, map), b = map.lv[j] * E.LV_H, u = (((dx ? y : x) % 3) + 3) % 3 / 3;
      for (let q = 0; q < n; q++) { const k = pos.length / 3; for (const [s, v] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { pos.push(p.x + dy * s * .515, b + (q + v) * LH + (v && q === n - 1 ? .008 : 0), p.z - dx * s * .515); uv.push(u + (s * (dx ? -dx : dy) > 0 ? 1 / 3 : 0), V0 + v * (1 - V0) * (q < n - 1 ? .88 : 1)); nor.push(dx, 0, dy); } faces.push([i, j, k]); }
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setIndex([]);
    const tex = ledgeRock(stageTheme && stageTheme.atlas), m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, color: 0x8a8a92, emissive: 0x4c4c54, emissiveMap: tex, emissiveIntensity: .4, side: THREE.DoubleSide })); m.frustumCulled = false; world.scene.add(m);
    let seen = -1, wait = 0;
    ledgeObjs.push({ L: null, update(dt) { if ((wait -= dt) > 0) return; wait = .2; const on = faces.filter(q => ex.explored[q[0]] || ex.explored[q[1]]); if (on.length === seen) return; seen = on.length; geo.setIndex(on.flatMap(q => [q[2], q[2] + 1, q[2] + 2, q[2], q[2] + 2, q[2] + 3])); } });
  }
  function buildLedge() { ledgeObj = null; ledgeObjs = []; for (const L of ex.map.cliffs || (ex.ledge ? [ex.ledge] : [])) buildLedge1(L); ledgeObj = ledgeObjs[0] || null; if (ex.map.cliffs) buildCliffLine(); }
  function buildLedge1(L) {
    const map = ex.map, base = heightAt(L.x, L.y), has = (x, y) => L.tiles.includes(y * map.w + x), g = new THREE.Group(), pos = [], uv = [], nor = [], idx = [], V0 = 3 / (LH + 3);      // 絵の上 LH マスが横の面、下 3 マスが上の面
    if (!L.cliff) for (const i of L.tiles) { const x = i % map.w, y = (i / map.w) | 0, p = toWorld(x, y, map), k = pos.length / 3, u = x % 3 / 3, v = y % 3 / 3 * V0; for (const [a, b] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) { pos.push(p.x + a * .52, base + LH + .012, p.z + b * .52); uv.push(u + (a > 0 ? 1 / 3 : 0), v + (b > 0 ? V0 / 3 : 0)); nor.push(0, 1, 0); } idx.push(k, k + 1, k + 2, k, k + 2, k + 3); }
    for (const i of L.tiles) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = i % map.w, y = (i / map.w) | 0; if (has(x + dx, y + dy) || (L.cliff && (dx !== L.nx || dy !== L.ny))) continue;      // 協力の階の崖は、登る所の岩肌だけ
      const p = toWorld(x + dx * .52, y + dy * .52, map), rx = dy, rz = -dx, k = pos.length / 3, u = (((dx ? y : x) % 3) + 3) % 3 / 3;      // 面の右の向き
      for (const [s, v] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { pos.push(p.x + rx * s * .52, base + v * (LH + .01), p.z + rz * s * .52); uv.push(u + (s * (dx ? -dx : dy) > 0 ? 1 / 3 : 0), V0 + v * (1 - V0)); nor.push(dx, 0, dy); }
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setIndex(idx);
    const tex = ledgeRock(stageTheme && stageTheme.atlas), rock = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: .4, side: THREE.DoubleSide })); g.add(rock);
    // 上の面（タップで選ぶための板。見えない）
    const lid = new THREE.Mesh(new THREE.BoxGeometry(L.ny ? 3 : 2.6, .1, L.ny ? 2.6 : 3), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })), lp = toWorld(L.x - L.nx * 1.9, L.y - L.ny * 1.9, map); lid.position.set(lp.x, base + LH, lp.z); g.add(lid);
    // 宝箱（ふたは奥のちょうつがいで開く）
    const box = new THREE.Group(), wood = W3.mat(W3.TEX.wood()), gold = new THREE.MeshLambertMaterial({ color: 0xe0b048, emissive: 0x4a3400 }), put = (m, x, y, z, to) => { m.position.set(x, y, z); m.castShadow = true; (to || box).add(m); return m; };
    put(new THREE.Mesh(W3.boxGeo(.78, .36, .5, 1), wood), 0, .18, 0); for (const x of [-.3, .3]) put(new THREE.Mesh(new THREE.BoxGeometry(.08, .37, .53), gold), x, .185, 0);
    const cap = new THREE.Group(); cap.position.set(0, .36, -.25); box.add(cap); put(new THREE.Mesh(W3.boxGeo(.8, .2, .52, 1), wood), 0, .1, .25, cap); for (const x of [-.3, .3]) put(new THREE.Mesh(new THREE.BoxGeometry(.08, .22, .55), gold), x, .1, .25, cap); put(new THREE.Mesh(new THREE.BoxGeometry(.16, .16, .06), gold), 0, .02, .53, cap);
    const shine = put(new THREE.Mesh(new THREE.BoxGeometry(.66, .05, .38), new THREE.MeshBasicMaterial({ color: 0xffe9a0 })), 0, .35, 0); shine.castShadow = false; shine.visible = false;
    const cp = ledgeAt0(L, E.LEDGE.chestD, map); box.position.set(cp.x, base + LH, cp.z); box.rotation.y = Math.atan2(L.nx, L.ny); g.add(box);
    // 協力の階: 残りがひとりになったときに下りてくる、古いはしご
    let ladder = null;
    if (L.cliff) { box.visible = false; ladder = new THREE.Group(); const lw = new THREE.MeshLambertMaterial({ color: 0x9a7448, emissive: 0x2a1c0c }), a = toWorld(L.x - L.nx * .5, L.y - L.ny * .5, map); for (const s of [-.3, .3]) { const m = new THREE.Mesh(new THREE.BoxGeometry(.07, LH + .3, .07), lw); m.position.set(s, (LH + .3) / 2, 0); ladder.add(m); } for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(.6, .06, .06), lw); m.position.set(0, .25 + i * .34, 0); ladder.add(m); } ladder.position.set(a.x + L.nx * .1, base, a.z + L.ny * .1); ladder.rotation.y = Math.atan2(L.nx, L.ny); ladder.visible = false; g.add(ladder); }
    const icon = W3.iconSprite(L.cliff ? '登' : '宝', '#ffd36a', .55); if (L.cliff) { cp.x = toWorld(L.x - L.nx * .3, L.y, map).x; cp.z = toWorld(L.x, L.y - L.ny * .3, map).z; } const iy = L.cliff ? .55 : 1.15; icon.position.set(cp.x, base + LH + iy, cp.z); g.add(icon);
    world.scene.add(g);
    let openT = L.open ? 9 : -1;
    const me = { L, base, g, rock, box, icon, hits: [rock, box, lid],
      open() { if (openT >= 0) return; openT = 0; if (root.Sound) root.Sound.play('chest', null, 100); flash(cp.x, base + LH + .8, cp.z, 0xffd878, 3, .7, 6); addFx('pickups/collect-burst', cp.x, base + LH + .7, cp.z, 1 / 22); },
      update(dt) { if (ladder) { const on = climb && climb.c.solo && climb.c.L === L; if (on || L.ladder) { L.ladder = true; ladder.visible = true; ladder.position.y = base + (on ? LH * Math.pow(Math.max(0, 1 - climb.t / .8), 2) : 0); } } if (L.open && openT < 0 && !climb) openT = 9; if (openT >= 0) openT += dt; const k = openT < 0 ? 0 : Math.min(1, openT / .22); cap.rotation.x = -1.9 * k * (2 - k); shine.visible = openT >= 0 && openT < 1.6; g.visible = !!L.seen; icon.visible = openT < 0 && !climb && !L.done; icon.position.y = base + LH + iy + Math.sin(t * 3) * .07; } };
    ledgeObjs.push(me); me.update(0);
    for (const h of ex.heroes) if (S.hasWork(h.heroId, 'climb')) S.workReady(h.heroId, 'climb');      // 絵は、崖のある階だけ先に読んでおく
  }
  const ledgeAt0 = (L, d, map) => toWorld(L.x + L.nx * (d - .5), L.y + L.ny * (d - .5), map);
  const isArt = (u) => u.side === 'hero' && S.isArt && S.isArt(u.heroId);
  // 第24版: 立体のモデルから書き出した敵（ゴブリン・骸骨の姿）。英雄と同じく右向きの絵で、倒れた姿もある
  const isArtEnemy = (u) => u.side === 'enemy' && S.hasEnemyArt && S.hasEnemyArt(u.key);
  let movePreview = null;

  const toWorld = (x, y, map) => new THREE.Vector3(x - map.w / 2, 0, y - map.h / 2);
  const WALL_H = 1.1, TOWER_H = 1.75;   // 第50版: 城壁・見張り塔の高さ（英雄はその上に立つ）
  const castleDef = () => ex && ex.map && ex.map.castle ? (ex.castle || (root.GameCastles ? root.GameCastles[ex.map.castle] : null)) : null;   // 第57版: 町は戦いのたびに作る（ex.castle）
  const heightAt = (x, y) => {
    if (!ex) return 0;
    const cd = castleDef();
    if (cd) { const tx = Math.round(x), ty = Math.round(y); return tx >= 0 && ty >= 0 && tx < cd.w && ty < cd.h ? (cd.floor[ty][tx] || 0) : 0; }   // 第50版: 城の床
    if (ex.fort) { const tx = Math.round(x), ty = Math.round(y); if (tx >= 0 && ty >= 0 && tx < ex.map.w && ty < ex.map.h && ex.fort.top[ty * ex.map.w + tx]) return ex.fort.top[ty * ex.map.w + tx] === 2 ? TOWER_H : WALL_H; }
    if (ex.map && ex.map.lv && E.groundH) return E.groundH(ex.map, x, y);   // 第80版: 段と坂
    return ex.tileAt(x, y) === T.HIGH ? 0.5 : 0;
  };

  function clear() {
    if (!world) return;
    for (const a of ambient) a.dispose();
    ambient = [];
    for (const f of fxList) { world.scene.remove(f.mesh); f.dispose(); }
    fxList = [];
    for (const sh of shots) disposeShot(sh);
    shots = []; volley = {}; timers = []; for (const w of warns) w.dispose(); warns = []; bouts = 0; stirT = 0; for (const g of ghosts) dropGhost(g); ghosts = [];
    if (root.TechFX) TechFX.clear();
    for (const n of numbers) n.el.remove();
    numbers = []; if (hits) { hits.el.remove(); hits = null; } dim = null; freeze = 0; Object.assign(over, { k: 0, goal: 0, sh: 0, by: null, tx: null });
    for (const b of bubbles.concat(incants.map(i => i.I))) b.el.remove();
    bubbles.length = incants.length = 0;
    const keep = new Set([world.sun, world.sun.target, world.hemi]);
    for (const o of world.scene.children.slice()) if (!keep.has(o)) world.scene.remove(o);
    units = {};
    terrainMesh = null; terrainCols = null; meadowWater = null; waterTex = null;
    flashes = [];
    npcObj = null; relicObjs = []; exitObj = null; campObjs = []; clueObjs = []; outpostObjs = []; spotObjs = [];
    fortObj = null; climb = ledgeObj = gateObj = null;
  }

  // ---------- 第45版: 技・会心が当たった瞬間に、まわりの地面や壁を照らす光（一瞬強く広がって消える） ----------
  let flashes = [];
  function makeFlashes() {      // 点光源の数は階に入ったときに決めておく（あとで増やすと描き方の作り直しで止まる）
    for (let k = 0; k < 2; k++) { const pl = new THREE.PointLight(0xffffff, 0, 7, 2); world.scene.add(pl); flashes.push({ pl, t: 1, life: 1, power: 0 }); }
  }
  function flash(x, y, z, color, power, life, dist) {
    if (!flashes.length) return;
    const f = flashes.reduce((a, b) => (a.t / a.life >= b.t / b.life ? a : b));
    f.pl.color.set(color); f.pl.position.set(x, y, z); f.pl.distance = dist || 7;
    f.t = 0; f.life = life; f.power = power * (selfLit ? 1 : 0.6);    // 明るい階では控えめに
  }
  function updateFlashes(dt) {
    for (const f of flashes) {
      if (f.t >= f.life) { f.pl.intensity = 0; continue; }
      f.t += dt;
      const k = Math.min(1, f.t / f.life);
      f.pl.intensity = f.power * (k < 0.1 ? k / 0.1 : (1 - k) * (1 - k));
    }
  }

  // ---------- 地形 ----------
  // ---------- 草原の階（区域1: 森に囲まれた草地・土の道・小川・背の高い草むら） ----------
  const MEADOW_DARK = new THREE.Color(0.3, 0.32, 0.4);
  let terrainMesh = null, terrainCols = null, meadowWater = null;
  let ambient = [];              // 区域ごとの動く飾り（炎・瘴気・光の粒）
  function isMeadow(map) { return map.zone === 0; }
  let selfLit = 0;               // 第45版: 暗いステージで英雄・魔物の板を少し光らせる強さ
  // 第46版: どの区域も FieldStage（js/field_stage.js）で描く。区域ごとの違いは THEMES
  let stageTheme = null;
  function stageKey(map) { return root.FieldStage && root.FieldNecro ? root.FieldStage.themeFor(map.zone) : null; }
  function buildStage(key) {
    const res = root.FieldStage.build({ world, map: ex.map, T, toWorld, SC, trailPaths, W3, ex, center: () => center() }, key);
    terrainMesh = res.terrainMesh; terrainCols = res.terrainCols; tileIndex = res.tileIndex; ambient = res.ambient;
    stageTheme = res.theme;
    selfLit = stageTheme.selfLit;
    world.setSunDir(...stageTheme.light.sunDir); world.setGrade(stageTheme.grade);
    updateFog(true);
  }

  /** スタートから出口・巣・手掛かりへの道（タイルの並び） */
  function trailPaths(map) {   // 第81版: 段差のある階では、道も坂と階段を通る
    const { w, h, tiles } = map;
    const from = map.start;
    const prev = new Int32Array(w * h).fill(-1);
    const seen = new Uint8Array(w * h);
    const q = [from.y * w + from.x];
    seen[q[0]] = 1;
    for (let i = 0; i < q.length; i++) {
      const p = q[i], x = p % w, y = (p / w) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, np = ny * w + nx;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || seen[np]) continue;
        const t = tiles[np];
        if (t === T.WALL || t === T.WATER || (map.lv && !E.stepOK(map, p, np))) continue;
        seen[np] = 1; prev[np] = p; q.push(np);
      }
    }
    const route = (tx, ty) => { const out = []; let p = ty * w + tx; if (!seen[p]) return out; while (p >= 0) { out.push({ x: p % w, y: (p / w) | 0 }); p = prev[p]; } return out.reverse(); };
    const goals = [map.exit].concat(ex.camps.map(c => ({ x: c.x, y: c.y })));
    return goals.map(g => route(g.x, g.y)).filter(r => r.length > 1);
  }

  function buildMeadow() {
    const map = ex.map, W = map.w, Hh = map.h;
    const PPT = 8, M = 4;                       // 1タイルのドット数・まわりに足す森の幅
    const TW = W + M * 2, TH = Hh + M * 2;
    const tileAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= Hh) ? T.WALL : map.tiles[y * W + x];
    const nz = SC.noise2(5 + map.w), nz2 = SC.noise2(23 + map.h);
    const seed = map.tiles.reduce((a, v, i) => (a + v * (i % 97)) % 100000, 7);
    const r = SC.rng(seed);
    // 道の印（タイルの中心を少しゆらしながら結ぶ）
    const trails = trailPaths(map);
    const pathMask = SC.maskFrom(TW * PPT, TH * PPT, (g) => {
      g.lineWidth = PPT * 1.15;
      for (const tr of trails) {
        g.beginPath();
        tr.forEach((p, i) => {
          const wob = (nz(p.x * 0.4, p.y * 0.4) - 0.5) * PPT * 0.7;
          const x = (p.x + M + 0.5) * PPT + wob, y = (p.y + M + 0.5) * PPT - wob;
          if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
        });
        g.stroke();
      }
    });
    const near = (tx, ty, fx, fy, type, d) => {
      if (fx < d && tileAt(tx - 1, ty) === type) return true;
      if (fx > 1 - d && tileAt(tx + 1, ty) === type) return true;
      if (fy < d && tileAt(tx, ty - 1) === type) return true;
      if (fy > 1 - d && tileAt(tx, ty + 1) === type) return true;
      return false;
    };
    const tex = SC.paintGround(TW * PPT, TH * PPT, (px, py) => {
      const tx = Math.floor(px / PPT) - M, ty = Math.floor(py / PPT) - M;
      const fx = (px % PPT) / PPT, fy = (py % PPT) / PPT;
      const wx = px / PPT, wy = py / PPT;
      const n = nz(wx * 0.18, wy * 0.18), n2 = nz2(wx * 0.9, wy * 0.9);
      const t = tileAt(tx, ty);
      if (t === T.WALL) return SC.pick(SC.PAL.forest, n2 * 0.7 + n * 0.3, px, py);
      if (t === T.WATER) return near(tx, ty, fx, fy, T.FLOOR, 0.18) || near(tx, ty, fx, fy, T.BUSH, 0.18) ? SC.pick(SC.PAL.sand, n2, px, py) : SC.pick(SC.PAL.water, n2 * 0.6 + (Math.sin((wx + wy) * 3) * 0.5 + 0.5) * 0.4, px, py);
      if (near(tx, ty, fx, fy, T.WATER, 0.22)) return SC.pick(SC.PAL.sand, n2, px, py);
      if (pathMask(px, py) > 0.4) return SC.pick(SC.PAL.dirt, n2 * 0.7 + n * 0.3, px, py);
      if (pathMask(px, py) > 0.1) return SC.pick(SC.PAL.dirtEdge, n2, px, py);
      if (near(tx, ty, fx, fy, T.WALL, 0.28)) return SC.pick(SC.PAL.grass, n * 0.4 + n2 * 0.2, px, py);   // 森のきわは少し暗い
      return SC.pick(SC.PAL.grass, n * 0.7 + n2 * 0.3 + 0.1, px, py);
    });
    // 地面（タイルの角ごとに頂点。まだ見ていない場所は頂点の色で暗くする）
    const geo = new THREE.PlaneGeometry(TW, TH, TW, TH);
    geo.rotateX(-Math.PI / 2);
    geo.translate(-W / 2 - 0.5 + TW / 2 - M, 0, -Hh / 2 - 0.5 + TH / 2 - M);
    terrainCols = new Float32Array(geo.attributes.position.count * 3).fill(1);
    geo.setAttribute('color', new THREE.BufferAttribute(terrainCols, 3));
    terrainMesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, vertexColors: true }));
    terrainMesh.receiveShadow = true;
    terrainMesh.userData.cols = { TW, TH, M };
    world.scene.add(terrainMesh);

    // 置くもの（タイルごとに覚えて、まだ見ていない場所は暗くする）
    tileIndex = new Array(W * Hh);
    const lists = {};
    const put = (key, tx, ty, it) => {
      (lists[key] = lists[key] || []).push(Object.assign(it, { tile: (tx >= 0 && ty >= 0 && tx < W && ty < Hh) ? ty * W + tx : -1 }));
    };
    const passable = (t) => t !== T.WALL && t !== T.WATER;
    for (let ty = -M; ty < Hh + M; ty++) for (let tx = -M; tx < W + M; tx++) {
      const t = tileAt(tx, ty);
      const p = toWorld(tx, ty, map);
      const jx = (r() - 0.5) * 0.5, jz = (r() - 0.5) * 0.5;
      if (t === T.WALL) {
        const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => passable(tileAt(tx + dx, ty + dy)));
        const k = r();
        if (edge) {
          if (k < 0.6) { const kk = r(); put(kk < 0.55 ? 'oak' : kk < 0.82 ? 'pine' : 'birch', tx, ty, { x: p.x + jx, z: p.z + jz, s: 0.72 + r() * 0.3, ry: r() * 6.3, tint: 0.85 + r() * 0.25 }); }
          else if (k < 0.82) put(r() < 0.5 ? 'boulder' : 'rock', tx, ty, { x: p.x + jx, z: p.z + jz, s: 0.75 + r() * 0.4, ry: r() * 6.3, tint: 0.9 + r() * 0.2 });
          else put('bush', tx, ty, { x: p.x + jx, z: p.z + jz, s: 1.0 + r() * 0.5, ry: r() * 6.3, tint: 0.85 + r() * 0.25 });
        } else if (k < 0.62) {
          const kk = r();
          put(kk < 0.5 ? 'oak' : kk < 0.85 ? 'pine' : 'birch', tx, ty, { x: p.x + jx, z: p.z + jz, s: 0.9 + r() * 0.45, ry: r() * 6.3, tint: 0.8 + r() * 0.3 });
        } else if (k < 0.8) put('bush', tx, ty, { x: p.x + jx, z: p.z + jz, s: 1.1 + r() * 0.5, ry: r() * 6.3, tint: 0.8 + r() * 0.25 });
        continue;
      }
      if (t === T.WATER) {
        put('water', tx, ty, { x: p.x, z: p.z });
        if (r() < 0.08) put('rock', tx, ty, { x: p.x + jx, z: p.z + jz, y: -0.1, s: 0.4, ry: r() * 6.3 });
        continue;
      }
      if (t === T.HIGH) put('high', tx, ty, { x: p.x, z: p.z });
      const y = t === T.HIGH ? 0.5 : 0;
      const [px, py] = [(tx + M + 0.5) * PPT, (ty + M + 0.5) * PPT];
      const onPath = pathMask(Math.round(px), Math.round(py)) > 0.1;
      if (t === T.BUSH) {
        for (let i = 0; i < 3; i++) put(i ? 'tall' : 'grassBig', tx, ty, { x: p.x + (r() - 0.5) * 0.7, z: p.z + (r() - 0.5) * 0.7, y, s: 1.0 + r() * 0.35, ry: r() * 6.3, tint: 0.9 + r() * 0.2 });
        continue;
      }
      if (!onPath) {
        const nW = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => tileAt(tx + dx, ty + dy) === T.WALL).length;
        const k = r();
        if (nW >= 2 && k < 0.05) put('hay', tx, ty, { x: p.x + jx * 0.5, z: p.z + jz * 0.5, y, s: 0.8 + r() * 0.3, ry: r() * 6.3 });
        else if (k < 0.07) put('flower', tx, ty, { x: p.x + jx, z: p.z + jz, y, s: 0.9 + r() * 0.3, ry: r() * 6.3 });
        else if (k < 0.1 && nW >= 1) put('stump', tx, ty, { x: p.x + jx, z: p.z + jz, y, s: 0.8 + r() * 0.3, ry: r() * 6.3 });
        else if (k < 0.13) put('rock', tx, ty, { x: p.x + jx, z: p.z + jz, y, s: 0.3 + r() * 0.2, ry: r() * 6.3 });
        else if (k < 0.15 && nW >= 1) put('tall', tx, ty, { x: p.x + jx, z: p.z + jz, y, s: 0.8 + r() * 0.3, ry: r() * 6.3 });
        const g = 1 + (r() < 0.5 ? 1 : 0);
        for (let i = 0; i < g; i++) put('grass', tx, ty, { x: p.x + (r() - 0.5) * 0.9, z: p.z + (r() - 0.5) * 0.9, y, s: 0.8 + r() * 0.5, ry: r() * 6.3, tint: 0.85 + r() * 0.3 });
      }
    }
    // 形ごとにまとめて置く
    const register = (mesh, list) => {
      list.forEach((it, i) => { if (it.tile >= 0) (tileIndex[it.tile] = tileIndex[it.tile] || []).push({ mesh, index: i, base: it.tint == null ? 1 : it.tint }); else mesh.setColorAt(i, MEADOW_DARK); });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      world.scene.add(mesh);
    };
    for (const [key, list] of Object.entries(lists)) {
      let mesh;
      if (key === 'grass' || key === 'tall' || key === 'flower') mesh = SC.tuft(key, list);
      else if (key === 'grassBig') mesh = SC.tuft('grass', list.map(it => Object.assign(it, { s: it.s * 1.7 })));
      else if (key === 'water') {
        waterTex = W3.TEX.water().clone(); waterTex.needsUpdate = true;
        const wm = new THREE.MeshLambertMaterial({ map: waterTex, emissive: 0x0a2a3a, transparent: true, opacity: 0.85 });
        const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2);
        mesh = new THREE.InstancedMesh(g, wm, list.length);
        const d = new THREE.Object3D();
        list.forEach((it, i) => { d.position.set(it.x, 0.04, it.z); d.updateMatrix(); mesh.setMatrixAt(i, d.matrix); mesh.setColorAt(i, new THREE.Color(1, 1, 1)); });
        meadowWater = mesh;
      } else if (key === 'high') {
        const side = W3.mat(W3.TEX.rock(['#6a5a44', '#5e503c', '#76664e']));
        const top = W3.mat(W3.TEX.grass());
        mesh = new THREE.InstancedMesh(W3.boxGeo(1, 0.6, 1, 1), [side, side, top, side, side, side], list.length);
        const d = new THREE.Object3D();
        list.forEach((it, i) => { d.position.set(it.x, 0.2, it.z); d.updateMatrix(); mesh.setMatrixAt(i, d.matrix); mesh.setColorAt(i, new THREE.Color(1, 1, 1)); });
        mesh.castShadow = true; mesh.receiveShadow = true;
      } else mesh = SC.scatter(key, list);
      mesh.instanceMatrix.needsUpdate = true;
      register(mesh, list);
    }
    // 光と霧（昼の草原）
    world.setTimeOfDay(13);
    const haze = new THREE.Color(0x6f8a78);
    world.scene.background = haze;
    world.scene.fog = new THREE.Fog(haze, 26, 64);
    world.sun.color.set(0xfff0d0); world.sun.intensity = 1.25; world.hemi.intensity = 0.75;
    world.hemi.color.set(0xc8dcff); world.hemi.groundColor.set(0x4a5a30);
    world.sun.color.set(0xffe2a8); world.sun.intensity = 1.55; world.hemi.intensity = 0.85;
    setLook('meadow');
    updateFog(true);
  }

  function buildTerrain() {
    const map = ex.map;
    selfLit = 0; stageTheme = null;
    if (world.setTilt) world.setTilt(null);
    if (map.castle && castleDef()) { buildCastle(); return; }
    const sk = stageKey(map);
    if (sk) { buildStage(sk); return; }
    if (isMeadow(map)) { buildMeadow(); return; }
    const th = THEMES[map.zone] || THEMES[0];
    const fTex = W3.TEX.floor(th.floor), rTex = W3.TEX.rock(th.rock);
    const counts = { floor: 0, wall: 0, water: 0, bush: 0, high: 0 };
    for (let i = 0; i < map.w * map.h; i++) {
      const tt = map.tiles[i];
      if (tt === T.WALL) counts.wall++; else if (tt === T.WATER) counts.water++; else if (tt === T.HIGH) counts.high++; else { counts.floor++; if (tt === T.BUSH) counts.bush++; }
    }
    const fMat = new THREE.MeshLambertMaterial({ map: fTex });
    floorMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.3, 1), fMat, counts.floor);
    wallMesh = new THREE.InstancedMesh(W3.boxGeo(1, 1, 1, 1), new THREE.MeshLambertMaterial({ map: rTex }), counts.wall);
    waterTex = W3.TEX.water().clone(); waterTex.needsUpdate = true;
    waterMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.1, 1), new THREE.MeshLambertMaterial({ map: waterTex, emissive: 0x0a2a3a }), Math.max(1, counts.water));
    highMesh = new THREE.InstancedMesh(W3.boxGeo(1, 0.8, 1, 1), new THREE.MeshLambertMaterial({ map: fTex }), Math.max(1, counts.high));
    bushMesh = new THREE.InstancedMesh(new THREE.ConeGeometry(0.42, 0.9, 6), new THREE.MeshLambertMaterial({ color: 0x3a7a3a }), Math.max(1, counts.bush * 2));
    for (const m of [floorMesh, wallMesh, waterMesh, highMesh, bushMesh]) { m.castShadow = m !== floorMesh && m !== waterMesh; m.receiveShadow = true; }
    const dummy = new THREE.Object3D();
    const n = { floor: 0, wall: 0, water: 0, bush: 0, high: 0 };
    tileIndex = new Array(map.w * map.h);
    let seed = 9;
    const rr = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
      const i = y * map.w + x, tt = map.tiles[i];
      const p = toWorld(x, y, map);
      dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1);
      if (tt === T.WALL) {
        const hgt = 1.2 + rr() * 1.4;
        dummy.position.set(p.x, hgt / 2, p.z); dummy.scale.set(1, hgt, 1); dummy.updateMatrix();
        wallMesh.setMatrixAt(n.wall, dummy.matrix); tileIndex[i] = [{ mesh: wallMesh, index: n.wall++ }];
      } else if (tt === T.WATER) {
        dummy.position.set(p.x, -0.2, p.z); dummy.updateMatrix();
        waterMesh.setMatrixAt(n.water, dummy.matrix); tileIndex[i] = [{ mesh: waterMesh, index: n.water++ }];
      } else if (tt === T.HIGH) {
        dummy.position.set(p.x, 0.1, p.z); dummy.updateMatrix();
        highMesh.setMatrixAt(n.high, dummy.matrix); tileIndex[i] = [{ mesh: highMesh, index: n.high++ }];
      } else {
        dummy.position.set(p.x, -0.15, p.z); dummy.updateMatrix();
        floorMesh.setMatrixAt(n.floor, dummy.matrix); tileIndex[i] = [{ mesh: floorMesh, index: n.floor++ }];
        if (tt === T.BUSH) for (let k = 0; k < 2; k++) {
          dummy.position.set(p.x + (rr() - 0.5) * 0.5, 0.42, p.z + (rr() - 0.5) * 0.5); dummy.scale.set(1, 0.8 + rr() * 0.4, 1); dummy.updateMatrix();
          bushMesh.setMatrixAt(n.bush, dummy.matrix);
          tileIndex[i].push({ mesh: bushMesh, index: n.bush });
          n.bush++;
        }
      }
    }
    for (const m of [floorMesh, wallMesh, waterMesh, highMesh, bushMesh]) {
      m.instanceMatrix.needsUpdate = true;
      for (let k = 0; k < m.count; k++) m.setColorAt(k, new THREE.Color(0.18, 0.18, 0.22));
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      world.scene.add(m);
    }
    // 見えない外側
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial({ color: th.fog }));
    outer.rotation.x = -Math.PI / 2; outer.position.y = -0.4;
    world.scene.add(outer);
    // 光と霧（塔の中）
    world.setTimeOfDay(13);
    world.scene.background = new THREE.Color(th.fog);
    world.scene.fog = new THREE.Fog(th.fog, 18, 52);
    world.sun.color.set(th.light); world.sun.intensity = 1.0; world.hemi.intensity = 0.6;
    setLook('tower');
    updateFog(true);
  }

  /** まだ誰も見ていない場所は暗く描く */
  function updateFog(force) {
    const exp = ex.explored;
    let sum = 0;
    for (let i = 0; i < exp.length; i += 7) sum += exp[i];
    if (!force && sum === lastExplored) return;
    lastExplored = sum;
    if (!tileIndex) return;                                  // 第56版: 城の中（7階の防衛）はタイルの地面がない。ここで止まって画面が真っ暗になっていた
    const map = ex.map, W = map.w, Hh = map.h;
    const dark = terrainMesh ? MEADOW_DARK : new THREE.Color(0.16, 0.16, 0.22);
    const c = new THREE.Color();
    const seenCache = new Uint8Array(exp.length);
    for (let i = 0; i < exp.length; i++) {
      let seen = exp[i];
      if (!seen && map.tiles[i] === T.WALL) { const x = i % W, y = (i / W) | 0; seen = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => { const nx = x + dx, ny = y + dy; return nx >= 0 && ny >= 0 && nx < W && ny < Hh && exp[ny * W + nx]; }) ? 1 : 0; }
      seenCache[i] = seen;
    }
    const touched = new Set();
    for (let i = 0; i < exp.length; i++) {
      const list = tileIndex[i];
      if (!list) continue;
      for (const e of list) {
        const b = e.base == null ? 1 : e.base;
        e.mesh.setColorAt(e.index, seenCache[i] ? c.setRGB(b, b, b) : c.copy(dark).multiplyScalar(b));
        touched.add(e.mesh);
      }
    }
    for (const m of touched) if (m.instanceColor) m.instanceColor.needsUpdate = true;
    // 草原の地面: タイルの角ごとに、まわりの4タイルのどれかを見ていれば明るく
    if (terrainMesh && terrainMesh.userData.fog) {           // 第37版: 段差のある地形（マスごとの面）
      const seenTile = (tx, ty) => tx >= 0 && ty >= 0 && tx < W && ty < Hh && seenCache[ty * W + tx];
      terrainMesh.userData.fog((tx, ty) => seenTile(tx, ty) || seenTile(tx + 1, ty) || seenTile(tx - 1, ty) || seenTile(tx, ty + 1) || seenTile(tx, ty - 1), dark);
    } else if (terrainMesh) {
      const { TW, TH, M } = terrainMesh.userData.cols;
      const seenTile = (tx, ty) => tx >= 0 && ty >= 0 && tx < W && ty < Hh && seenCache[ty * W + tx];
      for (let iy = 0; iy <= TH; iy++) for (let ix = 0; ix <= TW; ix++) {
        const tx = ix - M, ty = iy - M;
        const lit = seenTile(tx - 1, ty - 1) || seenTile(tx, ty - 1) || seenTile(tx - 1, ty) || seenTile(tx, ty);
        const q = (iy * (TW + 1) + ix) * 3;
        terrainCols[q] = lit ? 1 : dark.r; terrainCols[q + 1] = lit ? 1 : dark.g; terrainCols[q + 2] = lit ? 1 : dark.b;
      }
      terrainMesh.geometry.attributes.color.needsUpdate = true;
    }
  }

  // ---------- 置くもの（NPC・遺物・出口・巣） ----------
  const CAPTIVE_LOOK = { skin: '#e8c4a6', hair: '#8a6a4a', style: 'short', eye: '#2a2a2a', top: 'tunic', c1: '#8a7a62', c2: '#5a4a34', pants: '#5a4a34', boots: '#3a2a1e', weapon: '', gear: [], build: 'slim', h: 0 };
  const NPC_LOOK = { skin: '#e8c4a6', hair: '#6a5a4a', style: 'short', eye: '#2a2a2a', top: 'tunic', c1: '#7a6a5a', c2: '#4a3a2a', pants: '#4a3a2a', boots: '#3a2a1e', weapon: '', gear: ['scarf'], scarf: '#a87a4a', build: 'slim', h: 1 };
  function buildProps() {
    const map = ex.map;
    // NPC
    const np = toWorld(ex.npc.x, ex.npc.y, map);
    if (ex.npc.kind === 'stele') {
      const g = new THREE.Group();
      const stone = new THREE.Mesh(W3.boxGeo(0.7, 1.6, 0.3, 2), W3.mat(W3.TEX.stone()));
      stone.position.y = 0.8; stone.castShadow = true; g.add(stone);
      const rune = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.9), new THREE.MeshBasicMaterial({ color: 0x8ad8ff }));
      rune.position.set(0, 0.9, 0.16); g.add(rune);
      g.position.copy(np);
      npcObj = { obj: g, billboard: false };
    } else {
      const mesh = W3.makeBillboard(S.lookCanvas('npc', NPC_LOOK, 'idle0'), 1, 2);
      mesh.position.copy(np);
      root.Transfer.patch(mesh);
      npcObj = { obj: mesh, billboard: true };
    }
    npcObj.icon = W3.iconSprite('?', '#8ad8ff', 0.7);
    if (!ex.npc.hidden) { world.scene.add(npcObj.obj); world.scene.add(npcObj.icon); }
    // 手掛かり（足跡・書き置き・亡骸・壁画）。NPC と石碑は上で描いている
    for (const c of ex.clues) {
      if (c.npc) { clueObjs.push({ c, obj: null, icon: null }); continue; }
      const g = new THREE.Group();
      if (c.kind === 'tracks') {
        const m = new THREE.MeshBasicMaterial({ color: 0x1a1410, transparent: true, opacity: 0.55 });
        for (let i = 0; i < 6; i++) { const p = new THREE.Mesh(new THREE.CircleGeometry(0.11, 6), m); p.rotation.x = -Math.PI / 2; p.position.set(-0.7 + i * 0.28, 0.03, (i % 2 ? 0.12 : -0.12) + Math.sin(i) * 0.1); p.scale.set(1, 1.6, 1); g.add(p); }
      } else if (c.kind === 'note') {
        const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.32), new THREE.MeshLambertMaterial({ color: 0xe8dcc0, side: THREE.DoubleSide }));
        paper.rotation.x = -Math.PI / 2; paper.rotation.z = 0.4; paper.position.y = 0.04; g.add(paper);
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12, 0), new THREE.MeshLambertMaterial({ color: 0x6a6a6a })); rock.position.set(0.1, 0.1, 0.05); g.add(rock);
      } else if (c.kind === 'corpse') {
        const bone = new THREE.MeshLambertMaterial({ color: 0xd8d0c0 });
        const skull = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), bone); skull.position.set(-0.35, 0.14, 0); g.add(skull);
        for (let i = 0; i < 4; i++) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.4), bone); r.position.set(-0.05 + i * 0.13, 0.05, 0); g.add(r); }
        const sword = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.06), new THREE.MeshLambertMaterial({ color: 0x9aa2b4 })); sword.position.set(0.5, 0.42, 0.2); sword.rotation.z = 0.25; sword.castShadow = true; g.add(sword);
      } else if (c.kind === 'mural') {
        const slab = new THREE.Mesh(W3.boxGeo(1.4, 1.1, 0.22, 2), W3.mat(W3.TEX.stone())); slab.position.y = 0.55; slab.castShadow = true; g.add(slab);
        const art = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.75), new THREE.MeshBasicMaterial({ color: 0xc89a5a })); art.position.set(0, 0.58, 0.12); g.add(art);
      }
      g.position.copy(toWorld(c.x, c.y, map));
      const icon = W3.iconSprite('?', '#8ad8ff', 0.55);
      world.scene.add(g); world.scene.add(icon);
      clueObjs.push({ c, obj: g, icon });
    }
    buildLedge();
    gateObj = root.GateFX ? root.GateFX.build({ ex, world, theme: stageTheme, toWorld, heightAt, S, W3 }) : null;
    // 物資の箱（曜日のダンジョン）
    for (const r of ex.caches) {
      const g = new THREE.Group();
      const crate = new THREE.Mesh(W3.boxGeo(0.7, 0.55, 0.55, 1), W3.mat(W3.TEX.wood())); crate.position.y = 0.28; crate.castShadow = true; g.add(crate);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.08, 0.57), new THREE.MeshLambertMaterial({ color: 0xd4a640, emissive: 0x3a2a00 })); band.position.y = 0.4; g.add(band);
      g.position.copy(toWorld(r.x, r.y, map));
      world.scene.add(g);
      relicObjs.push({ mesh: g, r, cache: true });
    }
    // 遺物
    for (const r of ex.relics) {
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.35), new THREE.MeshBasicMaterial({ color: 0xffe27a }));
      m.position.copy(toWorld(r.x, r.y, map)); m.position.y = 0.7;
      world.scene.add(m);
      relicObjs.push({ mesh: m, r });
    }
    // 第49版: 捕まっている人（救出）・呪いの祭壇（浄化）
    for (const sp of ex.spots || []) {
      const g2 = new THREE.Group();
      let rune = null, mesh = null;
      if (sp.kind === 'captive') {
        mesh = W3.makeBillboard(S.lookCanvas('npc', CAPTIVE_LOOK, 'idle0'), 1, 2);
        g2.add(mesh);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.4, 0.1), new THREE.MeshLambertMaterial({ color: 0x4a3626 })); post.position.set(-0.45, 0.7, -0.1); post.castShadow = true; g2.add(post);
        const rope = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.03, 4, 10), new THREE.MeshLambertMaterial({ color: 0xb89a6a })); rope.position.set(0, 0.85, 0.05); rope.rotation.x = Math.PI / 2; g2.add(rope);
      } else {
        const stone = new THREE.Mesh(W3.boxGeo(0.8, 1.1, 0.8, 2), W3.mat(W3.TEX.stone())); stone.position.y = 0.55; stone.castShadow = true; g2.add(stone);
        rune = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), new THREE.MeshBasicMaterial({ color: 0x9a3aff, transparent: true, opacity: 0.9 }));
        rune.position.y = 1.45; g2.add(rune);
        const pool = new THREE.Mesh(new THREE.CircleGeometry(1.1, 18), new THREE.MeshBasicMaterial({ color: 0x5a1a8a, transparent: true, opacity: 0.35, depthWrite: false }));
        pool.rotation.x = -Math.PI / 2; pool.position.y = 0.03; g2.add(pool);
        g2.userData.pool = pool;
      }
      g2.position.copy(toWorld(sp.x, sp.y, map));
      const icon = W3.iconSprite('!', sp.kind === 'captive' ? '#ffd36a' : '#c89aff', 0.6);
      world.scene.add(g2); world.scene.add(icon);
      spotObjs.push({ sp, group: g2, rune, mesh, icon, fade: 1 });
    }
    // 出口
    // 第99版: 門はなく、その場から転送される。護衛と探索だけ、目的地の床に淡い光を置く
    if (!ex.region && (ex.mission.kind === 'escort' || ex.mission.kind === 'explore')) {
      exitObj = root.Transfer.marker();
      exitObj.mesh.position.copy(toWorld(map.exit.x, map.exit.y, map)); exitObj.mesh.position.y = heightAt(map.exit.x, map.exit.y) + 0.05;
      world.scene.add(exitObj.mesh);
    }
    for (const o of ex.outposts || []) addOutpostObj(o);
    if (ex.fort) buildFort();
    // 魔物の巣（旗）
    for (const c of ex.camps) {
      const cg = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.6, 0.08), new THREE.MeshLambertMaterial({ color: 0x3a2a1e }));
      pole.position.y = 0.8; cg.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.4), new THREE.MeshLambertMaterial({ color: c.boss ? 0xa02a3a : 0x6a5a3a, side: THREE.DoubleSide }));
      flag.position.set(0.3, 1.4, 0); cg.add(flag);
      cg.position.copy(toWorld(c.x + 1.2, c.y - 0.8, map));
      world.scene.add(cg);
      campObjs.push({ group: cg, camp: c, flag });
    }
  }

  // ---------- 第50版: 防衛の城（背景ガチャで作者が作った城を、Blender で軽い形にして色を焼き付けたもの。js/castles.js・img/castle/） ----------
  const castleCache = {};
  // カメラと見ている場所のあいだにある、英雄より高い部分（城壁・塔・屋根）はくり抜いて見せない
  const castleCut = { uCut: { value: new THREE.Vector3(0, -99, 0) }, uCam: { value: new THREE.Vector3() }, uR: { value: 6.5 }, uH: { value: 2.2 } };
  function castleMat(tex) {
    const mat = new THREE.MeshLambertMaterial({ map: tex });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, castleCut);
      sh.vertexShader = 'varying vec3 vCutPos;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vCutPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'varying vec3 vCutPos;\nuniform vec3 uCut;\nuniform vec3 uCam;\nuniform float uR;\nuniform float uH;\n' + sh.fragmentShader.replace('void main() {', `void main() {
  if (vCutPos.y > uCut.y + uH) {
    vec3 d = uCut - uCam; float L = length(d); vec3 n = d / L;
    vec3 v = vCutPos - uCam; float t = dot(v, n);
    if (t > 0.0 && t < L + 1.5 && length(v - n * t) < uR) discard;
  }`);
    };
    return mat;
  }
  function loadCastle(c) {
    if (castleCache[c.key]) return castleCache[c.key];
    castleCache[c.key] = fetch(c.mesh).then(r => r.arrayBuffer()).then(buf => {
      const nv = c.verts, nt = c.tris;
      const q = new Uint16Array(buf.slice(0, nv * 6)), quv = new Uint16Array(buf.slice(nv * 6, nv * 10));
      const idx = c.index32 ? new Uint32Array(buf.slice(nv * 10, nv * 10 + nt * 12)) : new Uint16Array(buf.slice(nv * 10, nv * 10 + nt * 6));
      const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
      for (let i = 0; i < nv * 3; i++) { const k = i % 3; pos[i] = c.min[k] + q[i] / 65535 * (c.max[k] - c.min[k]); }
      for (let i = 0; i < nv * 2; i++) uv[i] = quv[i] / 65535;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.computeVertexNormals();
      const tex = new THREE.TextureLoader().load(c.tex);
      if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace; else tex.encoding = THREE.sRGBEncoding;
      tex.anisotropy = 4;
      return { geo, mat: castleMat(tex) };
    });
    return castleCache[c.key];
  }
  function buildCastle() {
    const c = castleDef(), map = ex.map;
    if (c.town) { buildTown(c); return; }   // 第57版: 城壁に囲まれた町
    // 読み込みが終わるまでの地面（庭の緑）
    const base = new THREE.Mesh(new THREE.PlaneGeometry(map.w + 60, map.h + 60), new THREE.MeshLambertMaterial({ color: 0x5f7f3e }));
    base.rotation.x = -Math.PI / 2; base.position.y = -0.08; base.receiveShadow = true;
    world.scene.add(base);
    const key = c.key, exNow = ex;
    loadCastle(c).then(({ geo, mat }) => {
      if (ex !== exNow || !world) return;
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true; m.receiveShadow = true;
      m.userData.castle = key;
      world.scene.add(m);
    }).catch(() => { /* 読めなくても、地面と英雄だけで遊べる */ });
    world.setTimeOfDay(13);
    const haze = new THREE.Color(0x8aa4b8);
    world.scene.background = haze;
    world.scene.fog = new THREE.Fog(haze, 34, 90);
    world.sun.color.set(0xffe8c0); world.sun.intensity = 1.5; world.hemi.intensity = 0.85;
    world.hemi.color.set(0xc8dcff); world.hemi.groundColor.set(0x4a5a30);
    setLook('meadow');
    // 第56版: 城の中は白っぽく、ぼやけて見づらかった → 光とにじみを弱め、ぼかしをほぼなくし、くっきりさせる
    world.sun.intensity = 1.1; world.hemi.intensity = 0.62;
    if (world.setBloom) world.setBloom(0.12);
    if (world.setTilt) world.setTilt(0.4);
    world.setGrade({ saturation: 1.12, contrast: 1.14, tint: [1.02, 1.0, 0.94], lift: [0.0, 0.0, 0.0], vignette: 0.3 });
    updateFog(true);
  }
  // ---------- 第57版: 城壁に囲まれた町（7階は緑の王国の昼・27階は氷の国の夜・47階は星の都の夜） ----------
  const TOWN_LOOK = {
    0: { night: false, grass: ['#5f8a3e', '#56803a', '#689444', '#4f7834'], street: ['#b0a48c', '#a49880', '#bcb098'], mortar: '#7a6e5a', plaza: '#c4b89e', road: '#8a7656',
      houseWall: ['#efe4cc', '#e8dcc0', '#f2ead6', '#e2d4b8'], roof: ['#b0483a', '#c46a3a', '#4a6a9a', '#7a5a3a'], beam: '#5a4030', wallTex: 'timber',
      temple: '#e8e4d8', templeRoof: '#4a7a5a', towerRoof: '#8a3a32', window: '#33404e', base: 0x5f7f3e, tree: [0x3f7a34, 0x4e8a3a, 0x36702e], treeKind: 'round',
      gem: 0x58f0a0, gemGlow: '#7affc0', bg: 0x8aa4b8 },
    2: { night: true, grass: ['#b8c6d8', '#aebdd0', '#c4d0e0', '#a4b4c8'], street: ['#7e8a99', '#748090', '#8894a2'], mortar: '#56606e', plaza: '#909cab', road: '#9aa6b4',
      houseWall: ['#a8b2c2', '#9aa6b8', '#b4bcca', '#8e9aae'], roof: ['#e6eef6', '#dde8f2', '#eef4fa', '#d6e2ee'], beam: '#56606e', wallTex: 'stone',
      temple: '#b8c8dc', templeRoof: '#d4e0ee', towerRoof: '#b4c4d8', window: '#ffd27a', base: 0x9aa8bc, tree: [0x2e5a4e, 0x34624f, 0x284e46], treeKind: 'pine',
      gem: 0x9ad8ff, gemGlow: '#c8ecff', bg: 0x1a2640, sun: 0x9ab4ff, sunI: 0.8, hemi: 0x8090c0, hemiI: 0.78, lamp: 0xffc070 },
    4: { night: true, grass: ['#2c2a46', '#26243e', '#32304e', '#222038'], street: ['#4a4868', '#424060', '#525070'], mortar: '#2a2840', plaza: '#56547a', road: '#3a3858',
      houseWall: ['#443c6c', '#3a3460', '#4a3a6a', '#322c54'], roof: ['#6a3a9a', '#2a6a8a', '#7a4a9a', '#3a4a8a'], beam: '#2a2440', wallTex: 'stone',
      temple: '#4a3e78', templeRoof: '#c8a050', towerRoof: '#c8a050', window: '#9ad8ff', base: 0x24223c, tree: [0xa080ff, 0x80c0ff, 0xc090ff], treeKind: 'crystal',
      gem: 0xffd870, gemGlow: '#fff0b0', bg: 0x120e28, sun: 0xb0a0ff, sunI: 0.75, hemi: 0x6a5aa8, hemiI: 0.72, lamp: 0xc0a8ff },
  };
  const townLook = (z) => TOWN_LOOK[z] || TOWN_LOOK[z <= 1 ? 0 : z <= 3 ? 2 : 4];
  function pixTex(cv, rep) {
    const tex = new THREE.CanvasTexture(cv);
    tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
    if (rep) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace; else tex.encoding = THREE.sRGBEncoding;
    return tex;
  }
  /** 切妻屋根（x の向きに長い。0 番は屋根の面、1 番は三角の妻壁） */
  function gableGeo(L, Wd, Hr) {
    const a = L / 2, b = Wd / 2, s = Math.hypot(b, Hr);
    const pos = [], uv = [];
    const quad = (p, q) => { for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...p[i]); uv.push(...q[i]); } };
    quad([[-a, 0, b], [a, 0, b], [a, Hr, 0], [-a, Hr, 0]], [[0, 0], [L, 0], [L, s], [0, s]]);
    quad([[a, 0, -b], [-a, 0, -b], [-a, Hr, 0], [a, Hr, 0]], [[0, 0], [L, 0], [L, s], [0, s]]);
    pos.push(-a, 0, -b, -a, 0, b, -a, Hr, 0, a, 0, b, a, 0, -b, a, Hr, 0); uv.push(0, 0, 1, 0, 0.5, 1, 0, 0, 1, 0, 0.5, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.addGroup(0, 12, 0); g.addGroup(12, 6, 1);
    g.computeVertexNormals();
    return g;
  }
  function buildTown(c) {
    const map = ex.map, L = townLook(c.zone), W = c.w, H = c.h;
    let sd = 17; const rr = () => { sd = (sd * 1103515245 + 12345) % 2147483648; return sd / 2147483648; };
    const pick = (a) => a[Math.floor(rr() * a.length)];
    const g = new THREE.Group();
    const add = (geo, mat, x, y, z, ry) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (ry) m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
    const at = (x, y) => toWorld(x, y, map);
    // 地面（1 マス 16 ドット: 草・雪・夜の土。石畳の通りと広場）
    const P = 16, cv = document.createElement('canvas'); cv.width = W * P; cv.height = H * P;
    const cx = cv.getContext('2d');
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      cx.fillStyle = L.grass[0]; cx.fillRect(x * P, y * P, P, P);
      for (let k = 0; k < 7; k++) { cx.fillStyle = pick(L.grass); cx.fillRect(x * P + Math.floor(rr() * 15), y * P + Math.floor(rr() * 14), 1, 2); }
    }
    const isPlaza = (x, y) => x >= c.plaza.x && x < c.plaza.x + c.plaza.w && y >= c.plaza.y && y < c.plaza.y + c.plaza.h;
    for (const q of c.streets) {
      const out = q.y > c.box.Y1;
      cx.fillStyle = L.mortar; cx.fillRect(q.x * P, q.y * P, P, P);
      if (out) { cx.fillStyle = L.road; cx.fillRect(q.x * P, q.y * P, P, P); for (let k = 0; k < 6; k++) { cx.fillStyle = L.mortar; cx.fillRect(q.x * P + Math.floor(rr() * 15), q.y * P + Math.floor(rr() * 15), 2, 1); } continue; }
      // 石畳: 4 × 4 の石を少しずらして敷く
      for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) {
        const ox = (r % 2) * 2;
        cx.fillStyle = isPlaza(q.x, q.y) ? L.plaza : pick(L.street);
        cx.fillRect(q.x * P + ((k * 4 + ox) % P), q.y * P + r * 4, 3, 3);
      }
    }
    // 神殿の前のくぼみ（宝の祭壇の床）はじゅうたん
    cx.fillStyle = c.zone === 0 ? '#8a2a32' : c.zone === 2 ? '#3a5a8a' : '#6a3a9a';
    cx.fillRect(16 * P + 3, 7 * P, P * 2 - 6, P * 3);
    if (c.zone === 4) { cx.fillStyle = '#fff0b0'; for (const q of c.streets) if (rr() < 0.08) cx.fillRect(q.x * P + Math.floor(rr() * 14), q.y * P + Math.floor(rr() * 14), 1, 1); }   // 石畳に星のかけら
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshLambertMaterial({ map: pixTex(cv) }));
    ground.rotation.x = -Math.PI / 2;
    const gc = at((W - 1) / 2, (H - 1) / 2); ground.position.set(gc.x, 0, gc.z); ground.receiveShadow = true;
    world.scene.add(ground);
    const base = new THREE.Mesh(new THREE.PlaneGeometry(W + 90, H + 90), new THREE.MeshLambertMaterial({ color: L.base }));
    base.rotation.x = -Math.PI / 2; base.position.set(gc.x, -0.03, gc.z); base.receiveShadow = true;
    world.scene.add(base);
    // 城壁（石垣・外側に凸凹）と塔
    const WH = 1.5, TH = 2.5, DD = 0.45;
    const stone = new THREE.MeshLambertMaterial({ map: ishigaki(), color: c.zone === 4 ? 0x9a92c8 : c.zone === 2 ? 0xd8e4f0 : 0xffffff });
    const isTower = new Set(c.towers.map(q => q.x + ',' + q.y));
    const plain = c.walls.filter(q => !isTower.has(q.x + ',' + q.y));
    const wallM = new THREE.InstancedMesh(W3.boxGeo(1, WH, 1, DD), stone, plain.length);
    const merM = new THREE.InstancedMesh(W3.boxGeo(0.3, 0.32, 0.24, DD), stone, plain.length * 2);
    const dm = new THREE.Object3D();
    plain.forEach((q, i) => {
      const p = at(q.x, q.y);
      dm.position.set(p.x, WH / 2, p.z); dm.rotation.set(0, 0, 0); dm.updateMatrix(); wallM.setMatrixAt(i, dm.matrix);
      const ns = q.y === c.box.Y0 ? [0, -1] : q.y === c.box.Y1 ? [0, 1] : q.x === c.box.X0 ? [-1, 0] : [1, 0];
      for (const k of [0, 1]) {
        const s = k ? 0.25 : -0.25;
        dm.position.set(p.x + ns[0] * 0.38 + (ns[1] ? s : 0), WH + 0.16, p.z + ns[1] * 0.38 + (ns[0] ? s : 0));
        dm.rotation.set(0, ns[0] ? Math.PI / 2 : 0, 0); dm.updateMatrix(); merM.setMatrixAt(i * 2 + k, dm.matrix);
      }
    });
    for (const m of [wallM, merM]) { m.castShadow = true; m.receiveShadow = true; m.instanceMatrix.needsUpdate = true; g.add(m); }
    const tRoof = new THREE.MeshLambertMaterial({ color: new THREE.Color(L.towerRoof) });
    const flagMat = new THREE.MeshLambertMaterial({ color: c.zone === 0 ? 0x3ab8a8 : c.zone === 2 ? 0x4a7ad0 : 0xc8a050, emissive: c.zone === 0 ? 0x0a2a26 : 0x101830, side: THREE.DoubleSide });
    const woodMat = W3.mat(W3.TEX.wood());
    for (const q of c.towers) {
      const p = at(q.x, q.y);
      add(W3.boxGeo(1.3, TH, 1.3, DD), stone, p.x, TH / 2, p.z);
      add(new THREE.ConeGeometry(1.05, 1.1, 4), tRoof, p.x, TH + 0.55, p.z, Math.PI / 4);
      add(new THREE.BoxGeometry(0.05, 0.7, 0.05), woodMat, p.x, TH + 1.4, p.z);
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.3), flagMat); fl.position.set(p.x + 0.26, TH + 1.6, p.z); g.add(fl);
    }
    // 門の上の石のはり（扉は buildCastleGate）
    const gp = at(c.gate[0][0] + 0.5, c.gate[0][1]);
    add(W3.boxGeo(2.0, 0.55, 1.0, DD), stone, gp.x, 2.2, gp.z);
    // 家
    const wallTex = (() => {
      const k = document.createElement('canvas'); k.width = k.height = 16; const x = k.getContext('2d');
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, 16, 16);
      if (L.wallTex === 'timber') { x.fillStyle = '#f4f0ea'; x.fillRect(2, 2, 12, 12); x.fillStyle = L.beam; x.fillRect(0, 0, 16, 2); x.fillRect(0, 0, 2, 16); for (let i = 0; i < 12; i++) x.fillRect(2 + i, 2 + i, 1, 1); }
      else { x.fillStyle = '#c8c8cc'; x.fillRect(0, 7, 16, 1); x.fillRect(0, 15, 16, 1); x.fillRect(7, 0, 1, 7); x.fillRect(3, 8, 1, 7); x.fillRect(12, 8, 1, 7); x.fillStyle = '#e8e8ec'; x.fillRect(1, 1, 5, 1); x.fillRect(9, 9, 2, 1); }
      return pixTex(k, true);
    })();
    const roofTex = (() => {
      const k = document.createElement('canvas'); k.width = k.height = 16; const x = k.getContext('2d');
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, 16, 16); x.fillStyle = '#b8b8b8'; for (const yy of [3, 7, 11, 15]) x.fillRect(0, yy, 16, 1);
      x.fillStyle = '#d0d0d0'; for (let r = 0; r < 4; r++) for (let i = (r % 2) * 2; i < 16; i += 4) x.fillRect(i, r * 4, 1, 3);
      return pixTex(k, true);
    })();
    roofTex.repeat.set(2, 2);
    const winMat = L.night ? new THREE.MeshBasicMaterial({ color: new THREE.Color(L.window) }) : new THREE.MeshLambertMaterial({ color: new THREE.Color(L.window) });
    const doorMat = new THREE.MeshLambertMaterial({ color: c.zone === 4 ? 0x2a2040 : 0x5a3a24 });
    const HW = 1.25;
    for (const h of c.houses) {
      const p = at(h.x + (h.w - 1) / 2, h.y + (h.h - 1) / 2);
      const wm = new THREE.MeshLambertMaterial({ map: wallTex, color: new THREE.Color(pick(L.houseWall)) });
      const rm = new THREE.MeshLambertMaterial({ map: roofTex, color: new THREE.Color(L.roof[h.v % L.roof.length]) });
      const bw = h.w - 0.15, bd = h.h - 0.15;
      add(W3.boxGeo(bw, HW, bd, 1), wm, p.x, HW / 2, p.z);
      const roof = new THREE.Mesh(gableGeo(bw + 0.3, bd + 0.35, 0.95), [rm, wm]); roof.position.set(p.x, HW, p.z); roof.castShadow = true; roof.receiveShadow = true; g.add(roof);
      // 戸口と窓（表は通りの側）
      const fz = p.z + h.door * (bd / 2 + 0.01);
      const dx = (rr() - 0.5) * (bw - 1.0);
      const door = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.62), doorMat); door.position.set(p.x + dx, 0.31, fz); if (h.door < 0) door.rotation.y = Math.PI; g.add(door);
      for (const side of [1, -1]) for (let k = 0; k < Math.floor(bw); k++) {
        const wx = p.x - bw / 2 + 0.5 + k;
        if (side === h.door && Math.abs(wx - (p.x + dx)) < 0.45) continue;
        const wnd = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.3), winMat); wnd.position.set(wx, 0.78, p.z + side * (bd / 2 + 0.012)); if (side < 0) wnd.rotation.y = Math.PI; g.add(wnd);
      }
      if (c.zone !== 4 && rr() < 0.5) add(new THREE.BoxGeometry(0.22, 0.6, 0.22), new THREE.MeshLambertMaterial({ color: 0x6a5a52 }), p.x + bw * 0.25, HW + 0.75, p.z - bd * 0.15);
    }
    // 神殿（奥の棟・左右の棟。まん中のくぼみに宝の祭壇）
    const tm = new THREE.MeshLambertMaterial({ map: wallTex, color: new THREE.Color(L.temple) });
    const trm = new THREE.MeshLambertMaterial({ map: roofTex, color: new THREE.Color(L.templeRoof) });
    const T0 = c.temple;
    const back = at(T0.x + (T0.w - 1) / 2, T0.y + 0.5);
    add(W3.boxGeo(T0.w - 0.1, 2.4, 1.9, 1), tm, back.x, 1.2, back.z);
    const br = new THREE.Mesh(gableGeo(T0.w + 0.3, 2.3, 1.2), [trm, tm]); br.position.set(back.x, 2.4, back.z); br.castShadow = true; g.add(br);
    for (const sx of [T0.x + 1, T0.x + T0.w - 2]) {
      const sp = at(sx, T0.y + 3);
      add(W3.boxGeo(2.9, 1.8, 2.9, 1), tm, sp.x, 0.9, sp.z);
      const r2 = new THREE.Mesh(gableGeo(3.2, 3.2, 0.9), [trm, tm]); r2.position.set(sp.x, 1.8, sp.z); r2.rotation.y = Math.PI / 2; r2.castShadow = true; g.add(r2);
      add(new THREE.CylinderGeometry(0.16, 0.18, 1.8, 8), tm, sp.x + (sx < 16 ? 1.45 : -1.45), 0.9, sp.z + 1.45);   // 入り口の柱
    }
    if (c.zone === 2) {      // 氷の大聖堂の鐘楼
      add(W3.boxGeo(1.5, 4.6, 1.5, 1), tm, back.x, 2.3, back.z - 0.2);
      add(new THREE.ConeGeometry(1.1, 2.2, 4), trm, back.x, 5.7, back.z - 0.2, Math.PI / 4);
      for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.8), winMat); w.position.set(back.x, 3.6, back.z - 0.2 + s * 0.76); if (s < 0) w.rotation.y = Math.PI; g.add(w); }
    } else if (c.zone === 4) {   // 星読みの塔の丸屋根
      add(new THREE.CylinderGeometry(1.0, 1.1, 2.4, 12), tm, back.x, 3.6, back.z - 0.2);
      add(new THREE.SphereGeometry(1.05, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), trm, back.x, 4.8, back.z - 0.2);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.05, 6, 32), new THREE.MeshBasicMaterial({ color: 0xffe0a0 })); ring.position.set(back.x, 5.3, back.z - 0.2); ring.rotation.x = Math.PI / 2.4; g.add(ring);
    } else {
      add(new THREE.BoxGeometry(0.06, 1.2, 0.06), woodMat, back.x, 4.2, back.z);
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), flagMat); fl.position.set(back.x + 0.41, 4.5, back.z); g.add(fl);
    }
    // 木（庭・城壁の外）。区域ごとに、まるい木・雪の針葉樹・光る水晶
    const treeAt = (x, z, s) => {
      if (L.treeKind === 'crystal') { const m = add(new THREE.OctahedronGeometry(0.32 * s, 0), new THREE.MeshLambertMaterial({ color: pick(L.tree), emissive: pick(L.tree), emissiveIntensity: 0.55 }), x, 0.45 * s, z); m.scale.y = 1.8; m.rotation.y = rr() * 3; return; }
      add(new THREE.CylinderGeometry(0.07 * s, 0.1 * s, 0.6 * s, 6), new THREE.MeshLambertMaterial({ color: 0x5a3e2a }), x, 0.3 * s, z);
      if (L.treeKind === 'pine') { for (let k = 0; k < 3; k++) add(new THREE.ConeGeometry((0.55 - k * 0.14) * s, 0.7 * s, 7), new THREE.MeshLambertMaterial({ color: k === 2 ? 0xeef4fa : pick(L.tree) }), x, (0.65 + k * 0.42) * s, z); }
      else add(new THREE.IcosahedronGeometry(0.5 * s, 0), new THREE.MeshLambertMaterial({ color: pick(L.tree), flatShading: true }), x, 1.0 * s, z);
    };
    for (const y of c.yards) { const p = at(y.x, y.y); treeAt(p.x, p.z, 1.2); }
    for (let k = 0; k < 70; k++) {
      const x = -6 + rr() * (W + 12), y = -6 + rr() * (H + 12);
      const nearWall = x > c.box.X0 - 1.6 && x < c.box.X1 + 1.6 && y > c.box.Y0 - 1.6 && y < c.box.Y1 + 1.6;
      const onRoad = y > c.box.Y1 && x > 14.5 && x < 19.5;
      const monsters = Math.hypot(x - c.enemy[0], y - c.enemy[1]) < 4;
      if (nearWall || onRoad || monsters) continue;
      const p = at(x, y); treeAt(p.x, p.z, 0.9 + rr() * 0.6);
    }
    // 広場の井戸と、大通りの街灯（夜は灯る）
    const wp = at(c.plaza.x + 1, c.plaza.y + 1);
    add(new THREE.CylinderGeometry(0.42, 0.46, 0.5, 10), stone, wp.x, 0.25, wp.z);
    add(new THREE.CylinderGeometry(0.34, 0.34, 0.06, 10), new THREE.MeshBasicMaterial({ color: c.zone === 4 ? 0x6a5ad0 : 0x2a4a6a }), wp.x, 0.48, wp.z);
    const lampMat = new THREE.MeshBasicMaterial({ color: L.night ? (L.lamp || 0xffc070) : 0xfff0c8 });
    const lamps = [];
    for (const [lx, ly] of [[15.55, 13], [17.45, 16], [15.55, 22], [17.45, 26], [15.55, 29.4], [17.45, 29.4]]) {
      const p = at(lx, ly);
      add(new THREE.CylinderGeometry(0.04, 0.05, 1.6, 6), new THREE.MeshLambertMaterial({ color: 0x2a2a30 }), p.x, 0.8, p.z);
      const lm = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.24, 0.2), lampMat); lm.position.set(p.x, 1.7, p.z); g.add(lm);
      lamps.push(p);
    }
    world.scene.add(g);
    // 宝（祭壇の上で光って回る。第62版: 魔物にたどり着かれたら負け）
    outpostObjs.push(treasureObj(ex.defense && ex.defense.o, L, stone));
    // 第62版: 準備で置いた柵と罠・置ける場所
    if (ex.defense && ex.defense.town) outpostObjs.push(worksObj(ex.defense));
    // 光
    world.setTimeOfDay(L.night ? 22 : 13);
    if (L.night) {
      world.scene.background = new THREE.Color(L.bg);
      world.scene.fog = new THREE.Fog(L.bg, 40, 100);
      world.sun.color.set(L.sun); world.sun.intensity = L.sunI;
      world.hemi.color.set(L.hemi); world.hemi.groundColor.set(0x202030); world.hemi.intensity = L.hemiI;
      setLook('frost');
      for (const i of [0, 3, 4]) { const pl = new THREE.PointLight(L.lamp, 1.0, 6, 1.8); pl.position.set(lamps[i].x, 1.9, lamps[i].z); world.scene.add(pl); }
      selfLit = 0.18;
      if (world.setBloom) world.setBloom(0.45);
      if (world.setTilt) world.setTilt(0.4);
      world.setGrade({ saturation: 1.1, contrast: 1.08, tint: c.zone === 4 ? [1.0, 0.97, 1.06] : [0.98, 1.0, 1.04], lift: [0.02, 0.02, 0.04], vignette: 0.42 });
    } else {
      const haze = new THREE.Color(L.bg);
      world.scene.background = haze;
      world.scene.fog = new THREE.Fog(haze, 40, 100);
      world.sun.color.set(0xffe8c0); world.hemi.color.set(0xc8dcff); world.hemi.groundColor.set(0x4a5a30);
      setLook('meadow');
      world.sun.intensity = 1.15; world.hemi.intensity = 0.66;
      if (world.setBloom) world.setBloom(0.14);
      if (world.setTilt) world.setTilt(0.4);
      world.setGrade({ saturation: 1.12, contrast: 1.12, tint: [1.02, 1.0, 0.95], lift: [0.0, 0.0, 0.0], vignette: 0.3 });
    }
    updateFog(true);
  }
  function treasureObj(o, L, stone) {
    if (!o) return { o: { x: 0, y: 0 }, update() {} };
    const z = ex.castle ? ex.castle.zone : 0;
    const p0 = toWorld(o.x + 0.5, o.y, ex.map);
    const ped = new THREE.Mesh(W3.boxGeo(0.7, 0.7, 0.7, 0.45), stone); ped.position.set(p0.x, 0.35, p0.z); ped.castShadow = true; world.scene.add(ped);
    const gm = new THREE.MeshLambertMaterial({ color: L.gem, emissive: L.gem, emissiveIntensity: 0.7 });
    let item;
    if (z === 2) {           // 祈りの鐘
      const pts = []; for (let i = 0; i <= 8; i++) { const k = i / 8; pts.push(new THREE.Vector2(0.12 + 0.2 * Math.pow(k, 2.2), 0.42 - k * 0.42)); }
      item = new THREE.Mesh(new THREE.LatheGeometry(pts, 14), gm); item.material.side = THREE.DoubleSide;
    } else if (z === 4) {    // 星読みの羅針盤
      item = new THREE.Group();
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.05, 20), gm); disc.rotation.x = Math.PI / 2; item.add(disc);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 6, 24), gm); item.add(ring);
      const nd = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.4, 4), new THREE.MeshBasicMaterial({ color: 0xff6a6a })); nd.position.z = 0.05; item.add(nd);
    } else item = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), gm);   // 風の守り石
    world.scene.add(item);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: (() => { const k = document.createElement('canvas'); k.width = k.height = 64; const x = k.getContext('2d'); const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(k); })(), color: new THREE.Color(L.gemGlow), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.scale.set(1.6, 1.6, 1); world.scene.add(glow);
    const light = new THREE.PointLight(L.gem, L.night ? 2.2 : 1.2, 6, 1.6); world.scene.add(light);
    return {
      o,
      update(dt, tt) {
        const px = p0.x, py = 1.15, pz = p0.z;
        item.position.set(px, py + Math.sin(tt * 2.2) * 0.08, pz); item.rotation.y = tt * 1.4;
        glow.position.set(px, py, pz); glow.scale.setScalar(1.6 * (1 + Math.sin(tt * 3) * 0.08)); glow.scale.z = 1;
        light.position.set(px, py + 0.3, pz);
      },
    };
  }
  /** 第62版: 柵（木の杭と横木。横 3 マス）と罠（鉄のとげの板）。準備のあいだは、置ける場所（門の外の前）を地面に薄く出す */
  function worksObj(d) {
    const g = new THREE.Group(); world.scene.add(g);
    const wood = new THREE.MeshLambertMaterial({ color: 0x8a5a32 }), woodDark = new THREE.MeshLambertMaterial({ color: 0x5e3a1e });
    const iron = new THREE.MeshLambertMaterial({ color: 0x6a6e78 }), plate = new THREE.MeshLambertMaterial({ color: 0x3a3430 });
    const postGeo = new THREE.CylinderGeometry(0.07, 0.09, 0.95, 6), tipGeo = new THREE.ConeGeometry(0.09, 0.2, 6), railGeo = W3.boxGeo(1.02, 0.09, 0.08, 1);
    const spikeGeo = new THREE.ConeGeometry(0.05, 0.2, 4), plateGeo = W3.boxGeo(0.7, 0.06, 0.7, 1);
    const recs = {};
    // 置ける場所（準備のあいだ）
    const zone = new THREE.Group(); g.add(zone);
    const zm = new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.14, depthWrite: false });
    const tileGeo = new THREE.PlaneGeometry(0.92, 0.92);
    for (let y = 0; y < ex.map.h; y++) for (let x = 0; x < ex.map.w; x++) {
      if (!ex.workSpotOk(x, y)) continue;
      const p = toWorld(x, y, ex.map), m = new THREE.Mesh(tileGeo, zm);
      m.rotation.x = -Math.PI / 2; m.position.set(p.x, heightAt(x, y) + 0.03, p.z); zone.add(m);
    }
    function make(w) {
      const grp = new THREE.Group(); g.add(grp);
      if (w.kind === 'fence') {
        for (const q of w.tiles) {
          const p = toWorld(q.x, q.y, ex.map), h0 = heightAt(q.x, q.y);
          for (const dx of [-0.36, 0, 0.36]) {
            const post = new THREE.Mesh(postGeo, wood); post.position.set(p.x + dx, h0 + 0.47, p.z + (dx ? 0.04 : -0.04)); post.castShadow = true; grp.add(post);
            const tip = new THREE.Mesh(tipGeo, woodDark); tip.position.set(post.position.x, h0 + 1.04, post.position.z); grp.add(tip);
          }
          for (const hy of [0.32, 0.68]) { const rail = new THREE.Mesh(railGeo, woodDark); rail.position.set(p.x, h0 + hy, p.z + 0.09); rail.castShadow = true; grp.add(rail); }
        }
      } else {
        const p = toWorld(w.x, w.y, ex.map), h0 = heightAt(w.x, w.y);
        const pl = new THREE.Mesh(plateGeo, plate); pl.position.set(p.x, h0 + 0.03, p.z); grp.add(pl);
        for (const [dx, dz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2], [0, 0]]) { const sp = new THREE.Mesh(spikeGeo, iron); sp.position.set(p.x + dx, h0 + 0.15, p.z + dz); grp.add(sp); }
      }
      return { w, grp, flashT: 0 };
    }
    return {
      o: d.o,
      hit(id) { const r = recs[id]; if (r) r.flashT = 0.22; },
      update(dt) {
        zone.visible = !d.started && !d.done;
        zm.opacity = (root.Field && root.Field.placing) ? 0.3 : 0.12;
        for (const w of d.works) {
          let r = recs[w.id];
          if (!r) r = recs[w.id] = make(w);
          r.grp.visible = w.kind === 'fence' ? !w.broken : !w.used;
          if (r.flashT > 0) { r.flashT -= dt; const k = r.flashT > 0 ? 1 : 0; r.grp.position.x = k ? (Math.random() - 0.5) * 0.08 : 0; }
        }
      },
    };
  }
  const LORD_LOOK = { skin: '#ecc9ae', hair: '#9a9aa2', style: 'short', eye: '#2a2a2a', top: 'coat', c1: '#7a2434', c2: '#d4a640', pants: '#3a2a2a', boots: '#2a1e16', weapon: '', gear: ['cape'], cape: '#4a1424', build: 'slim', h: 1 };
  /** 城主（人の姿・頭の上に体力のバー。叩かれると赤く光る） */
  function lordObj(o) {
    const mesh = W3.makeBillboard(S.lookCanvas('npc', LORD_LOOK, 'idle0'), 1, 2);
    const shadow = W3.blobShadow(0.42);
    const mk = (color) => { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ color, depthTest: false })); sp.center.set(0, 0.5); sp.renderOrder = 9; sp.layers.set(W3.CRISP); return sp; };
    const barBg = mk(0x120a10), bar = mk(0x6ad0ff);
    const icon = W3.iconSprite('主', '#ffd36a', 0.55);
    for (const x of [mesh, shadow, barBg, bar, icon]) world.scene.add(x);
    let hitT = 0;
    return {
      o,
      hit() { hitT = 0.25; },
      update(dt, tt, az, seen, alert) {
        const p = toWorld(o.x, o.y, ex.map), y = heightAt(o.x, o.y);
        mesh.position.set(p.x, y, p.z);
        shadow.position.set(p.x, y + 0.02, p.z);
        if (hitT > 0) hitT -= dt;
        mesh.material.color.setRGB(1, hitT > 0 ? 0.45 : 1, hitT > 0 ? 0.45 : 1);
        const k = Math.max(0, o.hp / o.maxHp), bw = 1.3, hy = y + 2.3;
        const off = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)).multiplyScalar(-bw / 2);
        barBg.position.set(p.x + off.x, hy, p.z + off.z); barBg.scale.set(bw, 0.12, 1);
        bar.position.copy(barBg.position); bar.scale.set(Math.max(0.001, bw * k), 0.08, 1);
        bar.material.color.set(k < 0.3 ? 0xf0575a : 0x6ad0ff);
        icon.position.set(p.x, hy + 0.45, p.z);
      },
    };
  }
  /** 城の南の門（木の扉。叩かれると赤く光り、破られると木くずになって消える）。動かし方は砦の門と同じ（updateFort） */
  function buildCastleGate() {
    const F = ex.fort, map = ex.map, sd = F.sides[0];
    const g = new THREE.Group(), sg = new THREE.Group(), rubble = new THREE.Group();
    const xs = sd.tiles.map(q => q.x), gy = Math.max(...sd.tiles.map(q => q.y));
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const p = toWorld(cx, gy, map), y0 = heightAt(cx, gy);
    const mat = W3.mat(W3.TEX.wood());
    mat.emissive = new THREE.Color(0, 0, 0);
    const ironMat = new THREE.MeshLambertMaterial({ color: 0x3a3a42 });
    const wdt = Math.max(1.2, Math.max(...xs) - Math.min(...xs) + 0.6), hgt = 1.9;
    const doors = [];
    for (const k of [-1, 1]) {
      const pv = new THREE.Group(); pv.position.set(p.x + k * wdt / 2, y0, p.z + 0.45);
      const leaf = new THREE.Mesh(W3.boxGeo(wdt / 2, hgt, 0.14, 1), mat); leaf.position.set(-k * wdt / 4, hgt / 2, 0); leaf.castShadow = true; pv.add(leaf);
      for (const yy of [0.4, 1.0, 1.55]) { const band = new THREE.Mesh(new THREE.BoxGeometry(wdt / 2 - 0.04, 0.08, 0.18), ironMat); band.position.set(-k * wdt / 4, yy, 0); pv.add(band); }
      sg.add(pv); doors.push({ pv, k: -k });
    }
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.1 + Math.random() * 0.3, 0.06, 0.08), mat);
      m.position.set(p.x + (Math.random() - 0.5) * wdt, y0 + 0.05, p.z + 0.2 + Math.random() * 0.9); m.rotation.y = Math.random() * 3; rubble.add(m);
    }
    rubble.visible = false;
    const barBg = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.17), new THREE.MeshBasicMaterial({ color: 0x1a1420, depthTest: false, transparent: true, opacity: 0.85 }));
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(1.76, 0.12), new THREE.MeshBasicMaterial({ color: 0xd8c8a0, depthTest: false }));
    bar.geometry.translate(0.88, 0, 0); bar.position.set(-0.88, 0, 0.01);
    const barG = new THREE.Group(); barG.add(barBg); barG.add(bar); barBg.renderOrder = bar.renderOrder = 9;
    barG.position.set(p.x, y0 + hgt + 0.9, p.z + 0.6); barG.visible = false;
    g.add(sg); g.add(rubble);
    world.scene.add(g); world.scene.add(barG);
    fortObj = { group: g, sides: [{ sd, sg, mat, rubble, barG, bar, doors, gate: { x: cx, y: gy }, open: 0, flashT: 0 }] };
  }

  // ---------- 第50版: 防衛の砦（四方の城壁・門と見張り塔・四隅の大きな塔・天守。城壁は崩れると瓦礫になる） ----------
  // 石垣の質感: トーン・マテリアルガチャ（MIYADAIKU）で作った「石垣」の高さと石の区切りから、灰色の石に塗り直したもの（img/fort/ishigaki.png）
  let ishiTex = null;
  function ishigaki() {
    if (ishiTex) return ishiTex;
    ishiTex = new THREE.TextureLoader().load('img/fort/ishigaki.png');
    ishiTex.wrapS = ishiTex.wrapT = THREE.RepeatWrapping;
    ishiTex.magFilter = THREE.NearestFilter; ishiTex.minFilter = THREE.NearestFilter; ishiTex.generateMipmaps = false;
    if ('colorSpace' in ishiTex) ishiTex.colorSpace = THREE.SRGBColorSpace; else ishiTex.encoding = THREE.sRGBEncoding;
    return ishiTex;
  }
  function buildFort() {
    const F = ex.fort, map = ex.map;
    if (F.castle) { buildCastleGate(); return; }
    const g = new THREE.Group();
    const D = 0.45;                                                     // 石垣の模様の細かさ
    const stoneMat = () => new THREE.MeshLambertMaterial({ map: ishigaki() });
    const woodMat = W3.mat(W3.TEX.wood());
    const roofMat = new THREE.MeshLambertMaterial({ color: 0x6a3a34 });
    const flagMat = new THREE.MeshLambertMaterial({ color: 0x3ab8a8, emissive: 0x0a2a26, side: THREE.DoubleSide });
    const ironMat = new THREE.MeshLambertMaterial({ color: 0x4a4a52 });
    const plaster = new THREE.MeshLambertMaterial({ color: 0xd8d0be });
    const add = (parent, geo, mat, x, y, z, ry) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); if (ry) m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
    const merlons = (parent, mat, x, z, half, y, n) => {           // 四角い塔の上の凸凹
      const s = half * 2 / (n * 2 - 1);
      for (let i = 0; i < n; i++) { const o = -half + s / 2 + i * s * 2; for (const [px, pz] of [[o, -half + s / 2], [o, half - s / 2], [-half + s / 2, o], [half - s / 2, o]]) add(parent, W3.boxGeo(s, s * 1.1, s, D), mat, x + px, y + s * 0.55, z + pz); }
    };
    const sides = [];
    for (const sd of F.sides) {
      const sg = new THREE.Group();
      const mat = stoneMat();
      const ax = sd.ny !== 0 ? { x: 1, z: 0 } : { x: 0, z: 1 };       // 城壁の向き（壁に沿う方向）
      const out = { x: sd.nx, z: sd.ny };                                 // 外側
      let doors = [], gp = null;
      for (const q of sd.tiles) {
        const p = toWorld(q.x, q.y, map);
        if (q.gate) {
          gp = p;
          // 門のアーチ（両わきの見張り塔のあいだ）と扉。英雄が近づくと開く
          add(sg, W3.boxGeo(ax.x ? 1.0 : 0.9, 0.5, ax.x ? 0.9 : 1.0, D), mat, p.x, TOWER_H - 0.25, p.z);
          add(sg, W3.boxGeo(ax.x ? 1.0 : 0.12, 0.14, ax.x ? 0.12 : 1.0, D), ironMat, p.x + out.x * 0.46, TOWER_H - 0.56, p.z + out.z * 0.46);
          for (const k of [-1, 1]) {
            const pv = new THREE.Group(); pv.position.set(p.x + ax.x * k * 0.5, 0, p.z + ax.z * k * 0.5);
            add(pv, W3.boxGeo(ax.x ? 0.5 : 0.1, TOWER_H - 0.52, ax.x ? 0.1 : 0.5, 1), woodMat, -ax.x * k * 0.25, (TOWER_H - 0.52) / 2, -ax.z * k * 0.25);
            for (const yy of [0.35, 0.85]) add(pv, new THREE.BoxGeometry(ax.x ? 0.48 : 0.12, 0.07, ax.x ? 0.12 : 0.48), ironMat, -ax.x * k * 0.25, yy, -ax.z * k * 0.25);
            sg.add(pv); doors.push({ pv, k });
          }
          const ban = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.7), flagMat);   // 門の上の垂れ幕（外向き）
          ban.position.set(p.x + out.x * 0.47, TOWER_H - 0.15, p.z + out.z * 0.47); ban.rotation.y = Math.atan2(out.x, out.z); sg.add(ban);
        } else if (q.tower) {
          add(sg, W3.boxGeo(1.08, TOWER_H, 1.08, D), mat, p.x, TOWER_H / 2, p.z);
          merlons(sg, mat, p.x, p.z, 0.54, TOWER_H, 2);
        } else {
          add(sg, W3.boxGeo(1, WALL_H, 1, D), mat, p.x, WALL_H / 2, p.z);
          for (const k of [-1, 1]) add(sg, W3.boxGeo(ax.x ? 0.3 : 0.22, 0.34, ax.x ? 0.22 : 0.3, D), mat, p.x + ax.x * k * 0.25 + out.x * 0.39, WALL_H + 0.17, p.z + ax.z * k * 0.25 + out.z * 0.39);
        }
      }
      // 崩れたあとの瓦礫
      const rubble = new THREE.Group();
      const rockMat = stoneMat();
      for (const q of sd.tiles) for (let i = 0; i < 4; i++) {
        const p = toWorld(q.x, q.y, map);
        const m = add(rubble, new THREE.DodecahedronGeometry(0.18 + Math.random() * 0.2, 0), rockMat, p.x + (Math.random() - 0.5) * 0.9, 0.1 + Math.random() * 0.1, p.z + (Math.random() - 0.5) * 0.9);
        m.rotation.set(Math.random() * 3, Math.random() * 3, 0);
      }
      rubble.visible = false;
      // 耐久のバー（門の上）
      const barBg = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.17), new THREE.MeshBasicMaterial({ color: 0x1a1420, depthTest: false, transparent: true, opacity: 0.85 }));
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(1.76, 0.12), new THREE.MeshBasicMaterial({ color: 0xd8c8a0, depthTest: false }));
      bar.geometry.translate(0.88, 0, 0); bar.position.set(-0.88, 0, 0.01);
      const barG = new THREE.Group(); barG.add(barBg); barG.add(bar); barBg.renderOrder = bar.renderOrder = 9;
      barG.position.set(gp.x, TOWER_H + 1.3, gp.z); barG.visible = false;
      g.add(sg); g.add(rubble); world.scene.add(barG);
      sides.push({ sd, sg, mat, rubble, barG, bar, doors, gate: sd.gate, open: 0, flashT: 0 });
    }
    // 四隅の大きな塔（崩れない）
    const tmat = stoneMat();
    for (const c of F.corners) {
      const p = toWorld(c.x, c.y, map);
      add(g, W3.boxGeo(1.5, 2.5, 1.5, D), tmat, p.x, 1.25, p.z);
      merlons(g, tmat, p.x, p.z, 0.75, 2.5, 3);
      add(g, new THREE.ConeGeometry(0.95, 1.2, 4), roofMat, p.x, 3.2, p.z, Math.PI / 4);
      add(g, new THREE.BoxGeometry(0.06, 0.9, 0.06), woodMat, p.x, 4.1, p.z);
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.36), flagMat); fl.position.set(p.x + 0.31, 4.35, p.z); g.add(fl);
    }
    // 天守（かがり火の奥。石垣の台に、白い壁と屋根を重ねる）
    const kp = toWorld(F.keep.x, F.keep.y, map);
    add(g, W3.boxGeo(1.9, 1.5, 1.9, D), tmat, kp.x, 0.75, kp.z);
    add(g, new THREE.BoxGeometry(1.5, 1.2, 1.5), plaster, kp.x, 2.1, kp.z);
    add(g, new THREE.ConeGeometry(1.35, 0.7, 4), roofMat, kp.x, 3.05, kp.z, Math.PI / 4);
    add(g, new THREE.BoxGeometry(1.0, 0.8, 1.0), plaster, kp.x, 3.6, kp.z);
    add(g, new THREE.ConeGeometry(0.95, 0.9, 4), roofMat, kp.x, 4.45, kp.z, Math.PI / 4);
    for (const [wx, wz] of [[0, 0.76], [0, -0.76], [0.76, 0], [-0.76, 0]]) add(g, new THREE.BoxGeometry(wz ? 0.3 : 0.04, 0.36, wz ? 0.04 : 0.3), new THREE.MeshBasicMaterial({ color: 0xffd27a }), kp.x + wx, 2.15, kp.z + wz);   // 明かりのついた窓
    add(g, new THREE.BoxGeometry(0.06, 1.0, 0.06), woodMat, kp.x, 5.3, kp.z);
    const kf = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.48), flagMat); kf.position.set(kp.x + 0.41, 5.55, kp.z); g.add(kf);
    world.scene.add(g);
    fortObj = { group: g, sides };
  }
  function updateFort(dt, az) {
    const F = ex.fort, W = ex.map.w;
    const seenAt = (q) => ex.explored[q.y * W + q.x] === 1;
    const seen = seenAt({ x: F.cx, y: F.cy }) || F.sides.some(sd => seenAt(sd.gate));
    fortObj.group.visible = seen;
    const d = ex.defense, alert = d && d.started && !d.done;
    for (const o of fortObj.sides) {
      o.sg.visible = seen && !o.sd.broken; o.rubble.visible = seen && o.sd.broken;
      // 門: 英雄がそばにいると開く
      const near = ex.aliveHeroes().some(h => Math.hypot(h.x - o.gate.x, h.y - o.gate.y) < 1.7);
      o.open += ((near ? 1 : 0) - o.open) * Math.min(1, dt * 6);
      for (const dr of o.doors) dr.pv.rotation.y = dr.k * o.open * 1.45 * (o.sd.nx + o.sd.ny);
      // 叩かれると赤く光る
      if (o.flashT > 0) { o.flashT -= dt; o.mat.emissive.setRGB(Math.max(0, o.flashT) * 2.4, Math.max(0, o.flashT) * 0.5, 0); }
      const k = Math.max(0, o.sd.hp / o.sd.maxHp);
      o.barG.visible = seen && !o.sd.broken && (alert || k < 0.999);
      o.barG.rotation.y = az;
      o.bar.scale.x = Math.max(0.001, k);
      o.bar.material.color.set(k < 0.35 ? 0xff5a4a : 0xd8c8a0);
    }
  }

  // ---------- 英雄と敵 ----------
  function unitSize(u) {
    if (u.side === 'hero') return [2, 2];                 // 横 64 ドットの絵（武器がはみ出さない）
    const tpl = D.ENEMIES[u.key];
    const big = u.elite ? 1.3 : 1;   // 第49版: 精鋭はひとまわり大きい
    if (isArtEnemy(u)) { const w = S.enemyArtWorld(u.key) * (u.boss ? 1.55 : 1) * big; return [w, w]; }
    if (tpl.sprite === 'human') return u.boss ? [1.3, 2.6] : [1 * big, 2 * big];
    return u.boss ? [2.8, 2.8] : [1.5 * big, 1.5 * big];
  }
  function unitCanvas(u, pose) {
    if (u.side === 'hero') return S.heroCanvasWide(u.heroId, pose);
    const tpl = D.ENEMIES[u.key];
    if (tpl.sprite === 'human') return S.lookCanvas(u.key, tpl.look, pose);
    if (isArtEnemy(u)) { const c = S.enemyArtCanvas(u.key, pose); if (c) return c; }
    return S.enemyCanvas(u.key);
  }
  function makeUnit(u) {
    const [w, h] = unitSize(u);
    const mesh = W3.makeBillboard(unitCanvas(u, 'idle0'), w, h);
    mesh.userData.uid = u.id;
    // 第57版: はじめから魔物のいる場所に置く（湧いた魔物の渦のエフェクトが、地図のまん中に出ていた）
    if (ex && ex.map) { const p0 = toWorld(u.x, u.y, ex.map); mesh.position.set(p0.x, heightAt(u.x, u.y), p0.z); }
    if (stageTheme && stageTheme.rimColor) {
      const halo = new THREE.Mesh(mesh.geometry, new THREE.ShaderMaterial({
        uniforms: { map: { value: mesh.material.map }, color: { value: new THREE.Color(stageTheme.rimColor) }, opacity: { value: selfLit ? 0.55 : 0.35 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform sampler2D map; uniform vec3 color; uniform float opacity; varying vec2 vUv; void main() { if (texture2D(map, vUv).a < 0.5) discard; gl_FragColor = vec4(color * opacity, 1.0); }',
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      halo.scale.set(1.07, 1.035, 1); halo.position.z = -0.03; halo.layers.set(W3.CRISP); halo.renderOrder = -1;
      mesh.add(halo); mesh.userData.halo = halo;
    }
    if (selfLit) { mesh.material.emissive.set(0xffffff); mesh.material.emissiveIntensity = selfLit; mesh.material.emissiveMap = mesh.material.map; }   // 第45版: 暗いステージでも姿が見えるよう、少し自分で光る
    if (u.side === 'hero') root.Transfer.patch(mesh);          // 第99版
    const shadow = W3.blobShadow((u.side === 'hero' ? 1 : w) * 0.42);
    const barBg = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x120a10, depthTest: false }));
    const bar = new THREE.Sprite(new THREE.SpriteMaterial({ color: u.side === 'hero' ? 0x4cd486 : 0xe0603a, depthTest: false }));
    barBg.center.set(0, 0.5); bar.center.set(0, 0.5);
    barBg.renderOrder = bar.renderOrder = 9;
    barBg.layers.set(W3.CRISP); bar.layers.set(W3.CRISP);
    barBg.visible = bar.visible = false;               // 第57版: 体力のバーは、場所を決めてから出す（地図のまん中にオレンジの四角が残っていた）
    shadow.position.copy(mesh.position);
    world.scene.add(mesh); world.scene.add(shadow); world.scene.add(barBg); world.scene.add(bar);
    const rec = { u, mesh, shadow, bar, barBg, w, h, hitT: 0, atkT: 0, icon: null, iconKey: '', downT: 0 };
    units[u.id] = rec;
    return rec;
  }
  function setIcon(rec, key) {
    if (rec.iconKey === key) return;
    if (rec.icon) { world.scene.remove(rec.icon); rec.icon = null; }
    rec.iconKey = key;
    if (!key) return;
    const spec = { fear: ['恐', '#c9a6ff'], bleed: ['血', '#ff6a6a'], slack: ['Z', '#e0c880'], order: ['!', '#ffd040'], flee: ['逃', '#a8e0ff'], lead: ['★', '#ffd040'] }[key];
    if (!spec) return;
    rec.icon = W3.iconSprite(spec[0], spec[1], 0.5);
    world.scene.add(rec.icon);
  }

  function addFx(name, x, y, z, scale) {
    if (fxList.length > 14) return null;
    const f = W3.fxBillboard(name, { scale: scale || 1 / 24 });
    if (!f) return null;
    f.mesh.position.set(x, y, z);
    world.scene.add(f.mesh);
    fxList.push(f);
    return f;
  }
  function fxAtUnit(name, id, dy, scale) {
    const rec = units[id];
    if (!rec) return null;
    const p = rec.mesh.position;
    return addFx(name, p.x, p.y + (dy == null ? rec.h * 0.5 : dy), p.z + 0.05, scale);
  }
  // 第22版: 斬撃は vfx.lab で作ったスプライトシート（SlashFX）。第23版で魔法と回復も。✦ボタンで「前のエフェクト」にも戻せる
  const BLADES = { sword: 1, greatsword: 1, axe: 1, fork: 1, daggers: 1, katana: 1, spear: 1, mace: 1 };
  const WANDS = { staff: 1, wand: 1, orb: 1, tome: 1 };
  const AOE_FX = { 業火: 'magic_fire', 雷撃: 'magic_thunder', 星くず: 'magic_star' };
  function sheetStyle() { return root.SlashFX && W3.sheetBillboard ? root.SlashFX.style() : 'old'; }
  function sheetAt(key, x, y, z, flip, color) {
    if (fxList.length > 14) return null;
    const f = W3.sheetBillboard(key, sheetStyle(), { flip, color });
    if (!f) return null;
    f.mesh.position.set(x, y, z);
    world.scene.add(f.mesh);
    fxList.push(f);
    return f;
  }
  function slashFx(key, id, oldName, oldScale, from) {
    const rec = units[id];
    if (sheetStyle() === 'old' || !rec) return fxAtUnit(oldName, id, null, oldScale);
    const src = from != null ? units[from] : null;
    const flip = src ? src.mesh.position.x > rec.mesh.position.x : Math.random() < 0.5;
    const p = rec.mesh.position;
    return sheetAt(key, p.x, p.y + rec.h * 0.5, p.z + 0.05, flip) || fxAtUnit(oldName, id, null, oldScale);
  }
  /** 地面に置くエフェクト（回復など）を英雄・敵の足もとに */
  function groundFx(key, id, oldName, oldDy, oldScale) {
    const rec = units[id];
    if (sheetStyle() === 'old' || !rec) return fxAtUnit(oldName, id, oldDy, oldScale);
    const p = rec.mesh.position;
    return sheetAt(key, p.x, p.y + 0.02, p.z + 0.08, false) || fxAtUnit(oldName, id, oldDy, oldScale);
  }
  function number(id, text, cls, html) {
    const rec = units[id];
    if (!rec || !layer) return;
    const el = document.createElement('span');
    el.className = 'num ' + (cls || '');
    if (html) el.innerHTML = html; else el.textContent = text;   // 第58版: 素材は絵だけ
    layer.appendChild(el);
    numbers.push({ el, id, up: cls === 'combo' ? 0.45 : 0, t: cls === 'combo' ? 0.3 : 0, dx: cls === 'guarded' ? 38 : (Math.random() - 0.5) * 20 });
  }

  // ---------- 第92版: 大技の予告（床に赤い範囲。満ちたときに当たる） ----------
  let warns = [];
  const WARN_VS = 'attribute vec2 q; varying vec2 vQ; void main() { vQ = q; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const WARN_FS = `uniform float k, op, circle, r, len, w; varying vec2 vQ;
    void main() {
      float d, f;                                       // d: ふちまでの近さ（内側が負） / f: 満ちぐあい（0〜1）
      if (circle > 0.5) { d = length(vQ) - r; f = length(vQ) / r; }
      else { vec2 a = abs(vQ - vec2(len * 0.5, 0.0)) - vec2(len * 0.5, w); d = max(a.x, a.y); f = vQ.x / len; }
      if (d > 0.0) discard;
      float edge = smoothstep(-0.16, -0.08, d), fill = step(f, k), front = smoothstep(0.1, 0.0, abs(f - k)) * step(f, k);
      vec3 c = mix(vec3(0.85, 0.1, 0.08), vec3(1.0, 0.62, 0.4), max(edge, front * 0.7));
      gl_FragColor = vec4(c, max(edge * 0.95, 0.2 + fill * 0.26 + front * 0.25) * op);
    }`;
  function addWarn(e) {
    const s = e.shape, circle = s.kind === 'circle';
    const x0 = circle ? -s.r : 0, x1 = circle ? s.r : s.len, y1 = circle ? s.r : s.w, dx = circle ? 1 : s.dx, dy = circle ? 0 : s.dy;
    const nx = Math.ceil((x1 - x0) * 3), ny = Math.ceil(y1 * 2 * 3), pos = [], q = [], idx = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const a = x0 + (x1 - x0) * i / nx, b = -y1 + 2 * y1 * j / ny, gx = s.x + dx * a - dy * b, gy = s.y + dy * a + dx * b, p = toWorld(gx, gy, ex.map);
      pos.push(p.x, heightAt(gx, gy) + 0.07, p.z); q.push(a, b);
      if (i < nx && j < ny) { const n = j * (nx + 1) + i; idx.push(n, n + nx + 1, n + 1, n + 1, n + nx + 1, n + nx + 2); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('q', new THREE.Float32BufferAttribute(q, 2)); geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({ uniforms: { k: { value: 0 }, op: { value: 1 }, circle: { value: circle ? 1 : 0 }, r: { value: s.r || 1 }, len: { value: s.len || 1 }, w: { value: s.w || 1 } }, vertexShader: WARN_VS, fragmentShader: WARN_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 6; mesh.layers.set(W3.CRISP); mesh.frustumCulled = false;      // 技の光より手前に描く
    world.scene.add(mesh);
    let orb = null;
    if (circle && s.r < 3) { orb = makeOrb(0xff7a50, 0.3); const c = toWorld(s.x, s.y, ex.map); orb.position.set(c.x, heightAt(s.x, s.y) + 3.4, c.z); }   // 第93版: 離れた場所への大技は、頭上から玉が落ちてくる
    const w = { id: e.id, shape: s, orb, rush: !!e.rush, y0: circle ? heightAt(s.x, s.y) : 0, mesh, mat, out: 0, dispose() { if (world) { world.scene.remove(mesh); if (orb) world.scene.remove(orb); } if (orb) orb.material.dispose(); geo.dispose(); mat.dispose(); } };
    warns.push(w);
  }
  /** 第93版: 大技が当たる瞬間の体の動き。突きは前へ大きく踏み込み、叩きつけは着地でつぶれて土ぼこり */
  function strikeMotion(e, rec) {
    const w = warns.find(q => q.id === e.from && !q.out), s = w && w.shape;
    if (!s) return;
    if (s.kind === 'line') { rec.shove = { x: s.dx * 1.6, z: s.dy * 1.6, t: 0, dur: 0.55 }; addGhost(rec.u, rec, world.cam.az, true); }
    else if (s.r >= 3) {
      rec.slam = 0.22;
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, x = s.x + Math.cos(a) * s.r * 0.6, y = s.y + Math.sin(a) * s.r * 0.6, p = toWorld(x, y, ex.map); addFx('spawn/poof', p.x, heightAt(x, y) + 0.1, p.z, 1 / 34); }
    }
  }
  function updateWarns(dt) {
    for (const w of warns.slice()) {
      const rec = units[w.id], wd = rec && rec.u.alive ? rec.u.wind : null;
      if (w.rush && rec && rec.u.alive && rec.u.rushing && !w.out) { w.mat.uniforms.k.value = 1 - Math.max(0, rec.u.rushW || 0) / 0.55; w.mesh.visible = rec.mesh.visible; continue; }
      if (wd && wd.heavy && !w.out) { w.mat.uniforms.k.value = 1 - Math.max(0, wd.t) / wd.dur; w.mesh.visible = rec.mesh.visible; if (w.orb) { const k = w.mat.uniforms.k.value, z = 0.4 + k * 1.3; w.orb.visible = rec.mesh.visible; w.orb.scale.set(z, z, 1); w.orb.position.y = w.y0 + 3.4 - 3 * k * k * k; } continue; }
      if (w.orb) w.orb.visible = false;
      w.out += dt; w.mat.uniforms.k.value = 1; w.mat.uniforms.op.value = Math.max(0, 1 - w.out / 0.22);
      if (w.out >= 0.22) { w.dispose(); warns.splice(warns.indexOf(w), 1); }
    }
  }
  /** よけた英雄の、もといた場所に薄い残像を残す */
  let ghosts = [];
  function addGhost(u, rec, az, red, life) {
    if (ghosts.length >= ghostMax() || !rec.mesh.visible) return;
    const [w, h] = unitSize(u), m = W3.makeBillboard(unitCanvas(u, rec.pose || 'idle0'), w, h);
    W3.setBillboardCanvas(m, unitCanvas(u, rec.pose || 'idle0'), !!rec.flipNow); { const k = unitCanvas(u, rec.pose || 'idle0').fit || 1; m.scale.set(k, k, 1); }
    m.material.transparent = true; m.material.alphaTest = 0.02; m.material.depthWrite = false; if (red) m.material.color.setRGB(1.3, 0.55, 0.4); else m.material.color.setRGB(0.55, 0.8, 1.2); m.castShadow = false;
    m.position.copy(rec.mesh.position); m.position.x -= Math.sin(az) * 0.12; m.position.z -= Math.cos(az) * 0.12; m.rotation.set(0, az, 0); world.scene.add(m);
    if (life) { const mine = ghosts.filter(g => g.by === rec); if (mine.length >= 2) { dropGhost(mine[0]); ghosts.splice(ghosts.indexOf(mine[0]), 1); } }
    ghosts.push(life ? { m, t: 0, life, op: 0.42, by: rec } : { m, t: 0 });
  }
  /** 走る向きの後ろ側に土ぼこり */
  function dustBehind(rec, d, far, size) { const p = rec.mesh.position, f = rec.mesh.visible && addFx('spawn/poof', p.x - d.x * far, p.y - (rec.hop || 0) + 0.05, p.z - d.y * far, size || 1 / 58); if (f && size && f.mesh.material.color) { f.mesh.material.color.setRGB(0.34, 0.29, 0.23); f.mesh.scale.set(1.7, 0.7, 1); } }
  /** 第93版: 受けた側に、細い弧を一瞬だけ出す（盾の光の板は、武器と体を隠していた） */
  function guardArc(r, q, heavy) {
    if (ghosts.length > 20 || !r.mesh.visible) return;
    const a = world.toScreen(r.mesh.position), b = q ? world.toScreen(q.mesh.position) : null, ang = b ? Math.max(-0.5, Math.min(0.5, Math.atan2(a.y - b.y, Math.abs(b.x - a.x) + 1))) : 0, c = r.guardL ? Math.PI - ang : ang, az = world.cam.az;
    const m = new THREE.Mesh(new THREE.RingGeometry(0.66, heavy ? 0.76 : 0.72, 20, 1, c - 0.85, 1.7), new THREE.MeshBasicMaterial({ color: 0xffe9b8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.layers.set(W3.CRISP); m.position.copy(r.mesh.position); m.position.y += 0.85; m.position.x += Math.sin(az) * 0.08; m.position.z += Math.cos(az) * 0.08; m.rotation.set(0, az, 0); world.scene.add(m);
    ghosts.push({ m, t: 0, life: 0.34, grow: heavy ? 0.7 : 0.4 });
    addFx('impacts/hit-spark', m.position.x + Math.cos(c) * 0.66 * Math.cos(az), m.position.y + Math.sin(c) * 0.66, m.position.z - Math.cos(c) * 0.66 * Math.sin(az), 1 / 70);
  }
  /** 第97版: 消える・現れるときの、足もとの影の輪（現れるときは広がり、消えるときは縮む） */
  function shadeRing(r, out) {
    if (!r.mesh.visible || ghosts.length > 20) return;
    const m = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.38, 24), new THREE.MeshBasicMaterial({ color: 0x5a3ad0, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.copy(r.mesh.position); m.position.y += 0.06; world.scene.add(m); ghosts.push({ m, t: 0, life: 0.4, op: 0.8, grow: out ? 0.8 : -0.8 });
  }
  /** はじいた所（2人の武器がぶつかった点）に、火花と広がる輪 */
  function clash(r, q) {
    if (!r.mesh.visible) return;
    const p = r.mesh.position, o = q ? q.mesh.position : p, k = 0.55, x = p.x + (o.x - p.x) * k, y = p.y + (q ? 0.95 : 1.1), z = p.z + (o.z - p.z) * k, az = world.cam.az;
    addFx('impacts/hit-spark', x, y, z + 0.1, 1 / 58); flash(x, y, z, 0xfff0d0, 1.4, 0.18);
    const m = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.25, 24), new THREE.MeshBasicMaterial({ color: 0xfff4d8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.layers.set(W3.CRISP); m.position.set(x, y, z + 0.1); m.rotation.set(0, az, 0); world.scene.add(m); ghosts.push({ m, t: 0, life: 0.3, grow: 2.6 });
  }
  function dropGhost(g) { if (world) world.scene.remove(g.m); g.m.geometry.dispose(); g.m.material.dispose(); }
  function updateGhosts(dt) {
    for (const g of ghosts.slice()) { const L = g.life || 0.8; g.t += dt; g.m.material.opacity = Math.max(0, (g.op || (g.life ? 1 : 0.7)) * (1 - g.t / L)); if (g.grow) { const s = 1 + g.grow * (g.t / L); g.m.scale.set(s, s, 1); } if (g.t >= L) { dropGhost(g); ghosts.splice(ghosts.indexOf(g), 1); } }
  }
  /** 第92版: 遠くから撃つ魔物の攻撃が外れたとき。弾はよける前の場所へ飛んでいく */
  function missShot(from, to) {
    if (!from || !to || !shotKind(from)) return;
    const p = to.mesh.position; launchShot(from, null, null, { toPos: { x: p.x, y: p.y, z: p.z } });
  }
  /** 第92版: 体が押される・のけぞる・横へかわす（見た目だけ。戦いの位置は変えない） */
  function shove(rec, from, dist, dur, side) {
    if (!rec || !from || rec === from) return;
    const a = from.mesh.position, b = rec.mesh.position, dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1, s = Math.random() < 0.5 ? 1 : -1;
    rec.shove = { x: (side ? -dz * s : dx) / L * dist, z: (side ? dx * s : dz) / L * dist, t: 0, dur };
  }
  /** 第92版: 構え・隙・よける・防ぐ・はじくの体の傾き。lean は画面の右への傾き、hop は跳ねる高さ */
  const leftOf = (a, b) => world.toScreen(a.mesh.position).x < world.toScreen(b.mesh.position).x;
  /** 駆けているあいだ、残像と土ぼこりを残す */
  function trail(u, rec, az, dt, red) {
    rec.trailT = (rec.trailT || 0) - dt;
    if (rec.trailT > 0 || !rec.mesh.visible) return;
    rec.trailT = 0.1; addGhost(u, rec, az, red); fxAtUnit('spawn/poof', u.id, 0.05, 1 / (red ? 60 : 95));
  }
  /** 第95版: 飛びこむ英雄の通り道に、細い光の筋を残す */
  function streak(rec) {
    const p = rec.mesh.position, o = rec.streakAt; rec.streakAt = { x: p.x, z: p.z, n: frameNo };
    if (!o || frameNo - o.n > 3 || ghosts.length > 20 || !rec.mesh.visible) return;
    const L = Math.hypot(p.x - o.x, p.z - o.z); if (L < 0.18) { rec.streakAt = Object.assign(o, { n: frameNo }); return; }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(L * 1.3, 0.1), new THREE.MeshBasicMaterial({ color: 0xffe2a8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.layers.set(W3.CRISP); m.position.set((p.x + o.x) / 2, p.y + 0.75, (p.z + o.z) / 2); m.rotation.y = -Math.atan2(p.z - o.z, p.x - o.x); world.scene.add(m);
    ghosts.push({ m, t: 0, life: 0.32 });
  }
  // ---------- 第96版: 高速の攻防（見た目だけ。戦いの位置と勝ち負けは変えない） ----------
  //   攻撃が当たる直前の約 0.4 秒に、数回の打ち合いを描く。最後の一撃がちょうど本当の当たりに重なり、数字は 1 つだけ出る
  //   段 1: 今までどおり / 2: 横から 1 回 / 3: 回り込んで 2 回 / 4: 3 回・移動中は姿を消す。強い者がボスとぶつかるときは、いったん離れて再び激突する
  const BOUT = {
    2: { mv: 0.24, at: [[0, 1.0], [0.52, 0]] },
    3: { mv: 0.15, at: [[0, 1.2], [0.33, -1.5], [0.68, 0]] },
    4: { mv: 0.12, at: [[0, 1.5], [0.24, -2.1], [0.48, 2.8], [0.76, 0]] },
    part: { mv: 0.14, at: [[0, 1.3], [0.24, -1.6], [0.46, 'away'], [0.8, 0]] },
  };
  const calmed = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
  let bouts = 0, slowMs = 0.02, stirT = 0;                   // いま打ち合っている組・1 コマの長さ（ならした値）・火花の間
  const strained = () => slowMs > 0.045;                    // 22 コマ/秒を切ったら、組と残像を減らす
  const ghostMax = () => (strained() ? 5 : quality === 'low' ? 12 : 20);
  const tempo = (u) => Math.min(root.BattleEngine.tempoOf(u), calmed || Field.rate >= 4 ? 2 : 4);
  /** 通り道に、先細りの光の筋を 1 本（出発側は消え、着いた側が太い）。その人の前の筋は消す */
  function speedLine(rec, x0, y0, x1, y1, w) {
    const o = rec.line; if (o) { const k = ghosts.indexOf(o); if (k >= 0) { dropGhost(o); ghosts.splice(k, 1); } rec.line = null; }
    const a = toWorld(x0, y0, ex.map), b = toWorld(x1, y1, ex.map), L = Math.hypot(b.x - a.x, b.z - a.z); if (L < 0.3 || ghosts.length >= ghostMax() || !rec.mesh.visible) return;
    const c = new THREE.Color(rec.u.side === 'enemy' ? 0xff9a78 : 0xffe2a8), g = new THREE.BufferGeometry(), az = world.cam.az, y = heightAt(rec.u.x, rec.u.y) + 0.75, bx = -Math.sin(az) * 0.35, bz = -Math.cos(az) * 0.35;      // 人より少し奥に描く
    g.setAttribute('position', new THREE.Float32BufferAttribute([a.x + bx, y, a.z + bz, b.x + bx, y - w / 2, b.z + bz, b.x + bx, y + w / 2, b.z + bz], 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute([0, 0, 0, c.r, c.g, c.b, c.r, c.g, c.b], 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    m.layers.set(W3.CRISP); m.frustumCulled = false; world.scene.add(m); rec.line = { m, t: 0, life: 0.18 }; ghosts.push(rec.line);
  }
  /** 途中の斬り: 相手の胴に、細い弧と小さな火花（続けて光りすぎないよう間をあける） */
  function boutSpark(rec, q) {
    if (t - stirT < 0.07) return; stirT = t;
    const p = q.mesh.position, az = world.cam.az, y = p.y + Math.min(1.1, q.h * 0.5), left = leftOf(rec, q), fx = Math.sin(az) * 0.12, fz = Math.cos(az) * 0.12;
    if (ghosts.length < ghostMax()) {
      const m = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.52, 18, 1, (left ? -0.9 : Math.PI - 1.1) , 2), new THREE.MeshBasicMaterial({ color: rec.u.side === 'enemy' ? 0xffb090 : 0xfff0cc, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      m.layers.set(W3.CRISP); m.position.set(p.x + fx, y, p.z + fz); m.rotation.set(0, az, 0); world.scene.add(m); ghosts.push({ m, t: 0, life: 0.12, grow: 0.3 });
    }
    addFx('impacts/hit-spark', p.x + fx, y, p.z + fz, 1 / 100);
    if (root.Sound) root.Sound.play('clink', null, 150);
  }
  /** 打ち合いを始めるか。英雄は次の攻撃の直前、魔物は構えのあいだ */
  function boutBegin(u, rec) {
    if (rec.bout || !u.alive || u.dash || u.healer || (u.range > 2 && u.side !== 'hero') || u.rushing || u.stunT > 0 || !rec.mesh.visible) return;
    let q = null, dur = 0;
    if (u.side === 'hero') { if (u.action !== 'attack' || !(u.atkT > 0.12 && u.atkT <= 0.42) || u.charging) return; q = u.target; dur = u.atkT; }
    else { if (!u.wind || u.wind.heavy || u.wind.slow || u.wind.t < 0.2) return; q = u.wind.target; dur = u.wind.t; }
    const qr = q && units[q.id]; if (!qr || !q.alive || q.hidden || q.fadeT > 0 || q.dash || Math.hypot(q.x - u.x, q.y - u.y) > u.range + 0.6) return;
    const T = tempo(u), far = u.range > 2; if (T < (far ? 3 : 2) || (!far && qr.boutBy) || bouts >= (strained() ? 1 : quality === 'low' ? 3 : 4)) return;
    if (far) {                                                 // 弓と魔法: 左右へ消えては現れ、元の場所から撃つ
      const L = Math.hypot(q.x - u.x, q.y - u.y) || 1, nx = -(q.y - u.y) / L, ny = (q.x - u.x) / L, sg = (rec.boutS = -(rec.boutS || 1)), pts = [];
      for (const [k, d] of T >= 4 ? [[0, 1], [0.34, -1]] : [[0, 0.9]]) { const x = nx * d * sg, y = ny * d * sg; if (ex.flatLine(u, u.x + x, u.y + y)) pts.push({ k, x, y, away: true }); }
      if (!pts.length) return;
      pts.push({ k: 0.68, x: 0, y: 0, home: true });
      rec.bout = { q: qr, T, t: 0, dur, mv: 0.16, pts, i: -1, x: 0, y: 0, x0: 0, y0: 0, far }; bouts++; return;
    }
    if (qr.bout) return;                                       // 相手が動き回っている最中は、待つ
    const S0 = BOUT[T >= 3 && (q.boss || u.boss || q.elite) && (rec.boutN = (rec.boutN || 0) + 1) % 2 === 0 ? 'part' : T];
    const a0 = Math.atan2(u.y - q.y, u.x - q.x), r = Math.max(0.85, Math.min(1.25, Math.hypot(u.x - q.x, u.y - q.y))), sg = (rec.boutS = -(rec.boutS || 1)), pts = [];
    for (const [k, d] of S0.at) {
      if (d === 0) { pts.push({ k, x: 0, y: 0, home: true }); continue; }
      const away = d === 'away', a = a0 + (away ? 0 : d * sg), rr = away ? r + 1.5 : r, x = q.x + Math.cos(a) * rr, y = q.y + Math.sin(a) * rr;
      if (ex.flatLine(q, x, y)) pts.push({ k, x: x - u.x, y: y - u.y, away });
    }
    if (pts.length < 2) return;
    rec.bout = { q: qr, T, t: 0, dur, mv: S0.mv, pts, i: -1, x: 0, y: 0, x0: 0, y0: 0 }; qr.boutBy = rec; bouts++;
  }
  function boutEnd(rec) { const b = rec.bout; if (!b) return; if (b.q.boutBy === rec) { b.q.boutBy = null; b.q.boutPose = null; } rec.bout = null; bouts = Math.max(0, bouts - 1); }
  /** 打ち合いを進め、本当の場所からのずれ（マス）を返す */
  function boutStep(u, rec, az, dt) {
    const b = rec.bout; if (!b) return null;
    b.t += dt * Field.rate;
    const q = b.q.u, on = u.alive && q.alive && !u.dash && !(u.stunT > 0) && !(rec.hitT > 0.2 && u.side === 'enemy') && (u.side === 'hero' ? u.action === 'attack' : !!u.wind);
    if (!on || b.t > b.dur + 0.12) { boutEnd(rec); return null; }
    const k = Math.min(1, b.t / b.dur), p = b.pts[b.i + 1];
    if (p && k >= p.k) {                                       // 次の場所へ踏み切る
      b.i++; b.x0 = b.x; b.y0 = b.y; b.hitDone = b.lined = false;
      if (b.T >= 3 && !strained()) addGhost(u, rec, az, u.side === 'enemy', 0.2);
      if (b.i === 0 || (p.away && !b.far)) dustBehind(rec, { x: p.x - b.x, y: p.y - b.y }, 0, 1 / 170);
    }
    const c = b.pts[b.i]; if (!c) return b;
    const m = Math.min(1, (k - c.k) / b.mv), e = 1 - (1 - m) * (1 - m);
    b.x = b.x0 + (c.x - b.x0) * e; b.y = b.y0 + (c.y - b.y0) * e; b.go = m < 1; b.away = !!c.away;
    if (!b.lined) { b.lined = true; speedLine(rec, u.x + b.x0, u.y + b.y0, u.x + c.x, u.y + c.y, b.T >= 4 ? 0.12 : 0.08); }
    if (m >= 1 && !b.hitDone) {                                // 着いた瞬間: 斬る → 受ける
      b.hitDone = true;
      if (!c.home && !c.away) { boutSpark(rec, b.q); b.q.boutPose = 0.12; b.cut = 0.1; shove(b.q, rec, 0.16, 0.16); }
    }
    b.cut = (b.cut || 0) - dt * Field.rate;
    return b;
  }
  /** 打ち合いのあいだの姿 */
  function boutPose(u, rec, sv, az, dt) {
    const anim = u.side === 'hero' && S.hasAnim && S.hasAnim(u.heroId), b = rec.bout;
    if (b) {
      const dx = b.q.u.x - (u.x + b.x), dy = b.q.u.y - (u.y + b.y), left = dx * Math.cos(az) - dy * Math.sin(az) < 0;
      sv.flip = left;
      if (b.go) sv.pose = anim ? 'charge_' + (Math.floor(t / 0.05) % 4) : hasPose(u, 'walk_0') ? 'walk_' + (Math.floor(t * 14) % 4) : 'walk' + (Math.floor(t * 14) % 4);
      else if (b.cut > 0) sv.pose = anim ? 'atk_4' : hasPose(u, 'atk_2') ? 'atk_2' : 'atk1';
      else if (b.i < b.pts.length - 1 || b.away) sv.pose = anim ? (b.far ? 'atk_2' : 'atk_5') : hasPose(u, 'atk_1') ? 'atk_1' : 'atk0';
      rec.lean = (left ? -1 : 1) * (b.go ? 0.2 : 0.06); rec.hop = 0;
    } else if ((rec.lowT = rec.blink || rec.blinkHold ? 0.16 : (rec.lowT || 0) - dt) > 0 && !rec.blinkHold && (rec.blink || /^(walk|run)_/.test(sv.pose)) && anim && !(rec.hitT > 0.1) && !(rec.boutPose > 0) && !(u.dash && !u.dash.foot)) sv.pose = 'charge_1';     // 第102版: 踏み込むあいだも、ためと同じ低い構え（走りと交互になって、せわしなかった）
    else if (rec.blinkHold && anim && !(rec.hitT > 0.1) && !(rec.boutPose > 0)) sv.pose = 'charge_0';                 // 踏み込む前のひと呼吸は、低く構えて待つ
    else if (rec.boutPose > 0) {                             // 打ちこまれた側は、相手のほうを向いて受ける
      rec.boutPose -= dt * Field.rate;
      const o = rec.boutBy; if (o && u.alive && !(u.stunT > 0) && !u.dash && !(rec.hitT > 0.1) && !(u.wind && u.wind.heavy)) {
        sv.flip = leftOf(o, rec); if (anim) sv.pose = 'guard_2'; else if (!isArtEnemy(u)) sv.pose = 'atk0'; else if (hasPose(u, 'atk_1')) sv.pose = 'atk_1';
      }
    }
  }
  /** 強い者が敵へ迫るとき: 少しためて、2〜3 コマで一気に踏み込む */
  function blinkMove(u, rec, az, dt) {
    rec.blinkHold = false;
    const T = u.alive && ((u.dash && u.dash.foot) || (u.moving && u.target && u.target.alive && (u.running || u.rushing || u.charging)) || (u.side === 'enemy' && u.moving && u.target)) ? tempo(u) : 1;
    if (T < 3 || rec.vx == null || strained()) { if (rec.blink) { rec.blink = null; rec.glide = 0.2; } else if (rec.blinkW > 0) { rec.blinkW = 0; rec.glide = 0.2; } return null; }
    const d = Math.hypot(u.x - rec.vx, u.y - rec.vy); if (d > 2.5) { rec.blink = null; return null; }
    rec.blinkW = (rec.blinkW || 0) + dt * Field.rate;
    if (!rec.blink) {
      if (d < (T >= 4 ? 0.7 : 0.5) && !(rec.blinkW > 0.2 && d > 0.2)) { rec.blinkHold = true; return { x: rec.vx, y: rec.vy }; }
      rec.blink = { x: rec.vx, y: rec.vy, t: 0 }; addGhost(u, rec, az, u.side === 'enemy', 0.35);
      if (rec.mesh.visible) dustBehind(rec, { x: (u.x - rec.vx) / d, y: (u.y - rec.vy) / d }, 0.2, 1 / 150);
    }
    const b = rec.blink; b.t += dt * Field.rate; const k = Math.min(1, b.t / 0.08), x = b.x + (u.x - b.x) * k, y = b.y + (u.y - b.y) * k;
    if (!b.lined) { b.lined = true; speedLine(rec, b.x, b.y, u.x, u.y, 0.09); }
    if (k >= 1) { rec.blink = null; rec.blinkW = 0; }
    return { x, y };
  }
  /** 決め手とはじいた瞬間だけ、その 2 人を一瞬止める */
  function hitStop(a, b, sec) {
    if (calmed || Field.rate >= 4) return;
    for (const r of [a, b]) if (r && !(t - (r.stopAt || -9) < 0.6)) { r.stop = sec; r.stopAt = t; r.mesh.visible = true; }
  }
  // ---------- 第102版: 技ごとの専用の動き。見た目だけで、戦闘の計算は変えない ----------
  //   cut = 各コマの終わり（秒）/ seq = コマの順（書かなければ 0 から順に）/ hit = 技が出てから当たるまで
  //   plan = 矢・続けて当てる技の時間 / step = 踏み込む幅（マス）と、その始まり・終わり・戻り・相手との間に残す距離 / leap = 跳ぶ高さ（体の高さに対する割合）と、跳ぶ・下りる時刻
  /** 左手（術をあやつる手）の、世界の中の場所 */
  function handOf(rec) {
    const p = rec.mesh.position, g = S.gripOf(rec.u.heroId, rec.pose);
    if (!g) return new THREE.Vector3(p.x, p.y + rec.h * 0.6, p.z);
    const az = world.cam.az, d = (g.bx / 96 - 0.5) * rec.h * (rec.move && rec.move.flip ? -1 : 1);
    return new THREE.Vector3(p.x + Math.cos(az) * d + Math.sin(az) * 0.06, p.y + (1 - g.by / 96) * rec.h, p.z - Math.sin(az) * d + Math.cos(az) * 0.06);
  }
  /** 詠唱の動き: 長さに合わせて、くり返しの回数を決める */
  function chantMove(dur) {
    const cut = [0.12, 0.26], seq = [0, 1], tail = Math.min(0.36, dur * 0.2), end = dur - tail; let q = 0.26, i = 0;      // 第113版: 短い詠唱では、祈る形を長く見せる
    while (q < end - 0.05) { q = Math.min(end, q + 0.09); cut.push(q); seq.push(2 + i++ % 8); }
    cut.push(dur - tail * 2 / 3, dur + 0.25); seq.push(10, 11); return { cut, seq, hit: 9 };
  }
  const MOVES = {
    //   shadow = 影に沈んで敵の影から出る（沈み始め・沈みきる・出始め・斬る瞬間）。戦闘の 'sink' → 'rise' → 'skill' の出来事に合わせて進む
    kagenui: { cut: [0.13, 0.4, 0.58, 0.76, 1.0, 1.14], hit: 0.03, shadow: [0.05, 0.2, 0.4, 0.6] },
    kaiten: { cut: [0.15, 0.22, 0.29, 0.36, 0.55, 0.7], hit: 0.26 },
    shippu: { cut: [0.09, 0.17, 0.26, 0.4, 0.54, 0.68], hit: 0.19, step: [0.5, 0.07, 0.18, 0.5, 0.95] },
    chikage: { cut: [0.19, 0.34, 0.49, 0.64, 0.86, 1.06, 1.2], plan: { t: 0.1, gap: 0.15 }, warp: 0.83 },   // warp = ここまでは、斬る相手のそばに現れる
    tsuranuki: { cut: [0.09, 0.2, 0.28, 0.42, 0.56, 0.7], hit: 0.22, step: [0.4, 0.17, 0.23, 0.44, 1.45] },
    senpu: { cut: [0.09, 0.18, 0.27, 0.36, 0.52, 0.66], hit: 0.2 },
    akabane: { seq: [0, 1, 2, 3, 0, 1, 2, 3, 4, 5], cut: [0.12, 0.19, 0.27, 0.34, 0.42, 0.49, 0.57, 0.66, 0.8, 0.94], plan: { delay: 0.12, gap: 0.15 } },
    nerai: { cut: [0.12, 0.25, 0.44, 0.56, 0.76, 0.9], plan: { delay: 0.44 } },
    ame: { cut: [0.1, 0.2, 0.32, 0.46, 0.64, 0.78], plan: { delay: 0.32 } },
    hiyoku: { cut: [0.12, 0.25, 0.46, 0.64, 0.82, 0.96], plan: { delay: 0.46 }, leap: [0.6, 0.12, 0.72] },
    // 第103版: ヴァレンとアイリス。「技@英雄」はその英雄だけの動き / late = 光の演出を出す時刻 / toss = 炎が手を離れる時刻
    kaen: { cut: [0.12, 0.3, 0.42, 0.5, 0.7, 0.84], toss: 0.44 },
    kaijin: { cut: [0.14, 0.34, 0.42, 0.52, 0.86, 1.0], toss: 0.38 },
    raigeki: { cut: [0.1, 0.34, 0.4, 0.46, 0.72, 0.86], hit: 0.42, late: 0.12 },
    kokurai: { cut: [0.16, 0.28, 0.56, 0.7, 0.86, 1.3, 1.45], toss: 0.58, leap: [0.1, 0.14, 0.76] },
    iyashi: { cut: [0.14, 0.38, 0.5, 0.66, 0.95, 1.1], hit: 0.5, late: 0.44 },
    seiken: { cut: [0.12, 0.32, 0.4, 0.46, 0.72, 0.86], hit: 0.42, late: 0.15 },
    teppeki: { cut: [0.16, 0.24, 0.4, 0.62, 0.84, 0.98], hit: 0.2, late: 0.18 },
    hyouka: { cut: [0.1, 0.22, 0.36, 0.44, 0.68, 0.82], hit: 0.39, step: [0.5, 0.1, 0.2, 0.55, 1.2] },
    hyokajo: { cut: [0.14, 0.42, 0.5, 0.64, 1.0, 1.2, 1.35], hit: 0.52, late: 0.52 },
    'kaiten@iris': { cut: [0.2, 0.28, 0.36, 0.44, 0.58, 0.8, 0.95], hit: 0.34, late: 0.14 },
    'shippu@iris': { cut: [0.12, 0.24, 0.32, 0.42, 0.62, 0.76], hit: 0.28, step: [0.6, 0.1, 0.28, 0.55, 1.2] },
    daichi: { cut: [0.16, 0.28, 0.5, 0.58, 0.86, 1.02, 1.16], hit: 0.52, late: 0.5, leap: [0.12, 0.16, 0.52] },
    'iyashi@iris': { cut: [0.12, 0.36, 0.5, 0.66, 0.98, 1.14], hit: 0.56, late: 0.5 },
    'seiken@iris': { cut: [0.12, 0.36, 0.44, 0.52, 0.78, 0.92], hit: 0.46, late: 0.19 },
    'tsuranuki@iris': { cut: [0.1, 0.26, 0.33, 0.46, 0.66, 0.8], hit: 0.3, step: [0.4, 0.24, 0.31, 0.52, 1.45] },
    'senpu@iris': { cut: [0.1, 0.19, 0.28, 0.38, 0.5, 0.72, 0.86], hit: 0.4, late: 0.25 },
    sutemi: { cut: [0.14, 0.26, 0.34, 0.46, 0.66, 0.8], hit: 0.3, step: [0.7, 0.14, 0.3, 0.5, 0.95] },
    renda: { cut: [0.1, 0.2, 0.3, 0.4, 0.54, 0.7, 0.84], plan: { t: 0.13, gap: 0.1 }, step: [0.35, 0.02, 0.1, 0.6, 1.15] },
  };
  /** 第103版: この技で使う動き（英雄ごとの動きがあれば、そちら） */
  function moveOf(e, rec) {
    const u = rec && rec.u; if (!u || u.side !== 'hero' || e.pulse) return null;
    const M = MOVES[e.tech + '@' + u.heroId] || MOVES[e.tech];
    return M && S.hasMove && S.hasMove(u.heroId, e.tech) ? M : null;
  }
  function moveBegin(e, rec) {
    const M = moveOf(e, rec), u = rec.u;
    if (!M) return null;
    if (M.shadow && rec.move && rec.move.id === e.tech) { rec.move.struck = true; rec.move.t = Math.max(rec.move.t, M.shadow[3]); return M; }
    moveEnd(rec); boutEnd(rec); rec.blink = null; rec.gesture = null;
    const q = units[e.to], m = rec.move = { M, id: e.tech, t: 0, q, dx: 0, dy: 0 };
    if (M.shadow) {
      if (e.type !== 'sink') { m.t = M.shadow[3]; m.risen = m.struck = true; return M; }
      if (q) {                                                 // すぐ前にいるときは、下がりながら沈む
        const dx = u.x - q.u.x, dy = u.y - q.u.y, d = Math.hypot(dx, dy) || 1, back = 2 - d, x = u.x + dx / d * back, y = u.y + dy / d * back;
        if (back > 0.2 && ex.flatLine(u, x, y)) { m.dx = x - u.x; m.dy = y - u.y; }
      }
      m.pool = shadowPool(rec);
    }
    return M;
  }
  /** 影縫い: 床をすべる影 */
  function shadowPool(rec) {
    const g = new THREE.Group(), mk = (geo, color, op) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false })); m.rotation.x = -Math.PI / 2; g.add(m); return m; };
    mk(new THREE.CircleGeometry(0.62, 28), 0x0a0416, 0.86); mk(new THREE.RingGeometry(0.58, 0.68, 28), 0x8a4cff, 0.75).position.y = 0.005;
    g.position.copy(rec.mesh.position); g.scale.setScalar(0.01); world.scene.add(g); return g;
  }
  function moveEnd(rec) {
    const m = rec.move; rec.move = null; if (!m || !m.pool) return;
    m.pool.parent && m.pool.parent.remove(m.pool); m.pool.children.forEach(c => { c.geometry.dispose(); c.material.dispose(); });
  }
  /** 影縫いの 1 コマ: 沈む深さ（体の高さに対する割合）と、床の影の場所 */
  function shadowMove(u, rec, m) {
    const [a, b, c, d] = m.M.shadow, sm = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
    if (!m.risen) m.t = Math.min(m.t, c - 0.001); else if (!m.struck) m.t = Math.min(m.t, d - 0.001);      // 戦闘の計算を追いこさない
    m.sink = m.t < c ? sm((m.t - a) / (b - a)) : 1 - sm((m.t - c) / (d - c - 0.04));
    const f = m.t < b ? sm(m.t / b) : 1, to = m.q ? m.q.mesh.position : null, P = m.pool;
    if (P) {
      const s0 = toWorld(m.ox + m.dx, m.oy + m.dy, ex.map), y0 = heightAt(m.ox, m.oy), k = sm((m.t - b) / (c - b)), here = toWorld(u.x, u.y, ex.map);
      let x = s0.x, z = s0.z, y = y0;
      if (to && k > 0) { x += (to.x - x) * k; z += (to.z - z) * k; y += (heightAt(m.q.u.x, m.q.u.y) - y) * k; }
      if (m.risen) { x = (here.x + (to ? to.x : here.x)) / 2; z = (here.z + (to ? to.z : here.z)) / 2; y = heightAt(u.x, u.y); }
      const out = 1 - sm((m.t - d) / 0.3);
      P.position.set(x, y + 0.07, z); P.scale.setScalar(Math.max(0.01, f * (m.risen ? 1.35 : 1) * out)); P.visible = ex.explored[Math.round(u.y) * ex.map.w + Math.round(u.x)] === 1;
    }
    const g = m.risen ? 0 : sm(m.t / b); return { x: m.dx * g, y: m.dy * g };
  }
  /** 技の動きを進め、体をずらす量（マス）を返す */
  function moveStep(u, rec, az, dt) {
    const m = rec.move; if (!m) return null;
    m.t += dt * Field.rate;
    if (!u.alive || rec.tr || (u.dash && !u.dash.foot) || m.t >= m.M.cut[m.M.cut.length - 1]) { moveEnd(rec); return null; }
    rec.swing = null; rec.atkT = 0;
    if (m.combo) return comboStep(u, rec, m, dt * Field.rate);
    if (m.ox == null) { m.ox = u.x; m.oy = u.y; }
    if (m.M.shadow) return shadowMove(u, rec, m);
    const S1 = m.M.step, sm = (k) => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
    if (S1 && m.q) {                                           // 踏み込んで、戻る
      const dx = m.q.u.x - u.x, dy = m.q.u.y - u.y, d = Math.hypot(dx, dy) || 1, w = Math.min(S1[0], Math.max(0, d - S1[4])), g = sm((m.t - S1[1]) / (S1[2] - S1[1])) * (1 - sm((m.t - S1[3]) / 0.18));
      return { x: dx / d * w * g, y: dy / d * w * g };
    }
    if (m.M.warp && m.at) { const g = 1 - sm((m.t - m.M.warp) / 0.1); return g > 0 ? { x: (m.at.x - u.x) * g, y: (m.at.y - u.y) * g } : null; }
    return null;
  }
  // ---------- 第115版: 打ち上げ・空中の駆け抜け斬り・急降下・仲間の追い打ち・召喚 ----------
  //   CK = 英雄の動きの要所 [時刻, 横の位置（狙った敵が 0、敵のいる側が +）, 高さ, ポーズ, 加速のしかた]。横の位置 null = 立っていた所
  //   加速: d = 一気に駆ける（残像を引く） / o = すっと止まる / h = 溜めて動かない
  const CK = [[0, null, 0, 'tkagenui_0', 'h'], [0.3, null, 0, 'tkagenui_0', 'o', -0.45], [0.42, -0.6, 0.15, 'tkagenui_4', 'd'], [0.62, -1.1, 2.2, 'tkagenui_3', 'o'], [0.83, -1.75, 2.2, 'tchikage_1', 'o'],
    [0.95, 1.6, 1.6, 'tshippu_2', 'd'], [1.08, 1.85, 1.55, 'tkaiten_1', 'o'], [1.16, 1.75, 1.6, 'tchikage_1', 'o', 0, 1], [1.27, -1.6, 2.3, 'tkagenui_4', 'd'], [1.39, -1.85, 2.35, 'tkaiten_1', 'o'], [1.47, -1.75, 2.25, 'tchikage_1', 'o', 0, 1],
    [1.58, 1.5, 1.6, 'tshippu_2', 'd'], [1.74, 1.2, 2.5, 'tkaiten_3', 'o', 0, 1], [1.88, 0.35, 3.2, 'tchikage_2', 'o', 0, 1], [1.97, 0.3, 3.25, 'tchikage_2', 'h', 0, 1], [2.05, -0.75, 0, 'tkagenui_4', 'd', 0, 1], [2.45, -1.0, 0, 'tkagenui_4', 'o', 0, 1], [2.62, -1.5, 0, 'tkagenui_0', 'o', 0, 1], [3.75, -1.6, 0, 'tkagenui_1', 'o', 0, 1], [4.15, null, 0, 'tchikage_6', 'o', 0, 1]];
  const axis = (s) => { const az = world.cam.az; return { x: Math.cos(az) * s, y: -Math.sin(az) * s }; };
  const near = (k) => { const az = world.cam.az; return { x: Math.sin(az) * k, y: Math.cos(az) * k }; };
  let freeze = 0, dim = null, hits = null;
  function stopAll(sec) { if (!calmed && Field.rate < 4) freeze = Math.max(freeze, sec); }
  function comboMove(rec, q) {
    const u = rec.u, a = axis(1), D = ((q.u.x - u.x) * a.x + (q.u.y - u.y) * a.y) < 0 ? -1 : 1;
    return { id: 'combo', t: 0, q, dx: 0, dy: 0, combo: true, h: 0, D, n: 0, cx: q.u.x, cy: q.u.y, s0: ((u.x - q.u.x) * a.x + (u.y - q.u.y) * a.y) * D, M: { cut: [4.15], poses: ['tkagenui_0'] } };
  }
  function comboStep(u, rec, m, dt) {
    const c = u.combo; if (c) { m.seen = true; m.t = Math.max(c.t - 0.1, Math.min(c.t + 0.12, m.t)); } else if (m.seen && m.t < 3.9 && ex.state === 'running') { moveEnd(rec); return null; }      // 戦いの計算とずれない。途中でやめたら、動きもやめる
    let i = 0; while (i < CK.length - 2 && CK[i + 1][0] <= m.t) i++;
    const A = CK[i], B = CK[i + 1], k0 = Math.max(0, Math.min(1, (m.t - A[0]) / (B[0] - A[0]))), k = B[4] === 'd' ? k0 * k0 * (3 - 2 * k0) : B[4] === 'h' ? k0 : 1 - Math.pow(1 - k0, 2.4);
    const at = (K) => (K[1] == null ? m.s0 : K[1]) + (K[5] || 0), s = at(A) + (at(B) - at(A)) * k, h = A[2] + (B[2] - A[2]) * k, ds = at(B) - at(A), dh = B[2] - A[2];
    m.h = h; m.pose = B[3]; m.dash = B[4] === 'd';
    m.face = B[6] ? (s > 0.05 ? -1 : 1) : m.dash || Math.abs(ds) > 0.6 ? Math.sign(ds) || 1 : m.face || 1; if (B[0] <= 0.62) m.face = 1; if (B[0] > 2) m.face = 1;       // 相手のほうを向く・駆けるときは進むほう
    m.flip = m.face * m.D < 0; const fw = m.flip ? -1 : 1;
    m.lean = -fw * (m.dash ? Math.atan2(dh, Math.abs(ds)) * 0.7 - 0.2 : B[3] === 'tkaiten_3' ? 0.5 * Math.sin(k0 * 6) : 0); m.sq = m.dash ? [1.22, 0.88] : B[4] === 'h' || B[0] <= 0.3 ? [1.08, 0.9] : [0.96, 1.05];
    const p = axis(s * m.D), f = near(0.35 * Math.min(1, m.t * 4)); m.sNow = s;
    if (m.dash) { m.gT = (m.gT || 0) - dt; if (m.gT <= 0) { m.gT = 0.018; m.want = true; } }
    if (m.t < 0.02) m.line = false;
    if (!m.line && m.dash && m.t > 0.8) { m.line = true; m.from = V3(rec, h, 0.55); } else if (m.line && !m.dash) { m.line = false; TechFX.ribbon(m.from, V3(rec, h, 0.55), (v, w) => angOf(v, w), m.t > 2); if (m.t > 2) { const g = feetOf(rec); g.y = heightAt(m.cx, m.cy); TechFX.slamFx(g); over.sh = 0.22; stopAll(0.05); } }
    camCombo(m); return { x: m.cx + p.x + f.x - u.x, y: m.cy + p.y + f.y - u.y };
  }
  const V3 = (rec, h, k) => { const p = rec.mesh.position; return new THREE.Vector3(p.x, p.y + rec.h * k, p.z); };
  const angOf = (v, w) => { const a = world.toScreen(v), b = world.toScreen(w); return Math.atan2(-(b.y - a.y), b.x - a.x); };
  /** 紫の残像（駆け抜けた道すじに残る） */
  function comboGhost(u, rec) {
    if (ghosts.length > 26 || !rec.mesh.visible) return;
    const [w, h] = unitSize(u), cv = unitCanvas(u, rec.pose), g = W3.makeBillboard(cv, w, h), az = world.cam.az; W3.setBillboardCanvas(g, cv, !!rec.flipNow);
    g.scale.copy(rec.mesh.scale); Object.assign(g.material, { transparent: true, alphaTest: 0.02, depthWrite: false }); g.material.color.setRGB(0.5, 0.25, 1.5); if (g.material.emissive) g.material.emissive.setRGB(0.1, 0.03, 0.3); g.castShadow = false;
    g.position.copy(rec.mesh.position); g.position.x -= Math.sin(az) * 0.15; g.position.z -= Math.cos(az) * 0.15; g.rotation.copy(rec.mesh.rotation); world.scene.add(g); ghosts.push({ m: g, t: 0, life: 0.34, op: 0.85, by: null });
  }
  // カメラ: 寄る・追う・引く。背景を暗くして、戦う 2 人を浮かび上がらせる
  const over = { k: 0, goal: 0, x: 0, y: 0, z: 0, r: 1, sh: 0 };
  function camCombo(m) {
    if (calmed || Field.rate >= 4) return;
    const t = m.t, s = t < 0.4 ? -0.6 : t < 2.45 ? 0 : -1.3, y = t < 0.4 ? 0.9 : t < 1.7 ? 2.2 : t < 2 ? 2.6 : t < 2.6 ? 1.5 : 1.75, r = t < 0.4 ? 0.72 : t < 2.45 ? 0.9 : 1.22, p = axis(s * m.D), w = toWorld(m.cx + p.x, m.cy + p.y, ex.map);
    if (over.by !== m && Math.hypot(w.x - world.cam.target.x, w.z - world.cam.target.z) > 9) return;            // 離れた所を見ているときは、カメラを奪わない
    over.goal = t < 3.8 ? 1 : 0; over.tx = w.x; over.ty = heightAt(m.cx, m.cy) + y; over.tz = w.z; over.tr = r * Math.max(12, Math.min(14, world.cam.dist)) / world.cam.dist; over.by = m;       // ふだんの視点が近くても遠くても、同じ大きさで見せる
    if (over.k < 0.02) { over.x = world.cam.target.x; over.y = world.cam.target.y; over.z = world.cam.target.z; over.r = 1; }
  }
  function updateOver(dt) {
    if (over.by && !Object.values(units).some(r => r.move === over.by)) { over.goal = 0; over.by = null; }
    const e = 1 - Math.exp(-7 * dt); over.k += (over.goal - over.k) * (1 - Math.exp(-(over.goal ? 10 : 6) * dt)); if (over.tx != null) { over.x += (over.tx - over.x) * e; over.y += (over.ty - over.y) * e * 1.2; over.z += (over.tz - over.z) * e; over.r += (over.tr - over.r) * e; }
    over.sh *= Math.exp(-7 * dt); world.cam.over = over.k > 0.01 ? { x: over.x + (Math.random() - 0.5) * over.sh * 2, y: over.y + (Math.random() - 0.5) * over.sh * 2, z: over.z, r: over.r, k: over.k } : null;
    if (over.k > 0.01 && !dim) { dim = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0x05030f, transparent: true, depthTest: false, depthWrite: false, fog: false })); dim.scale.set(200, 200, 1); dim.renderOrder = -50; world.scene.add(dim); }
    if (dim) { dim.position.copy(world.cam.target); dim.material.opacity = 0.62 * over.k; dim.visible = over.k > 0.01; }
    if (hits && (hits.t += dt) > 1.1) { hits.el.remove(); hits = null; }
  }
  function countHit(m) {
    m.n++; if (!layer) return; if (!hits) { hits = { el: document.createElement('div'), t: 0 }; hits.el.className = 'combo-hit'; layer.appendChild(hits.el); }
    hits.t = 0; hits.el.innerHTML = `<b>${m.n}</b> HIT`; hits.el.style.animation = 'none'; void hits.el.offsetWidth; hits.el.style.animation = '';
  }
  // 打ち上がった敵: 狙った敵を真ん中に、横へ広がって浮く
  const AIR = [1.6, 1.95, 1.3], SPREAD = [0, 0.95, -0.9];
  function airStep(u, rec, dt) {
    const A = rec.air; if (!A) return; A.t += dt; A.sx *= Math.exp(-6 * dt); A.bump *= Math.exp(-6 * dt); A.push += A.pv * dt; A.pv *= Math.exp(-3.2 * dt);
    A.r += A.spin * dt; A.spin *= Math.exp(-3.5 * dt); A.r += (A.r0 - A.r) * (1 - Math.exp(-3 * dt));
    if (A.gone > 0) A.gone -= dt;
    if ((u.air && u.alive) || A.gone > 0) { A.g += (1 - A.g) * (1 - Math.exp(-12 * dt)); A.y += (AIR[A.i % 3] + A.bump + Math.sin(A.t * 5 + A.i * 2) * 0.05 - A.y) * (1 - Math.exp(-15 * dt)); return; }
    A.v = (A.v || 0) - 24 * dt; A.y += A.v * dt; A.r0 = 0;
    if (A.y <= 0) {
      A.y = 0; if (!A.b) { A.b = 1; A.v = 3.4; const p = rec.mesh.position; TechFX.land(new THREE.Vector3(p.x, heightAt(u.x, u.y), p.z)); over.sh = Math.max(over.sh, 0.07); } else { A.v = 0; A.r = 0; if (u.alive) { A.g -= dt * 4; A.push *= Math.exp(-10 * dt); if (A.g <= 0) rec.air = null; } else A.down = true; }
    }
  }
  /** 横の位置のずれ（マス） */
  function airShift(rec) {
    const A = rec.air; if (!A) return null; const p = axis((SPREAD[A.i % 3] + A.sx + A.push) * A.D), g = Math.max(0, Math.min(1, A.g));
    return { x: (A.cx + p.x - rec.u.x) * g, y: (A.cy + p.y - rec.u.y) * g };
  }
  function onCombo(e) {
    const r = units[e.id], a = units[e.from], q = units[e.to], m = a && a.move && a.move.combo ? a.move : null;
    switch (e.type) {
      case 'launch': {
        if (!r) return; const i = m ? m.nl = (m.nl == null ? 0 : m.nl + 1) : 0;
        if (e.heavy) r.knock = 0.4; else r.air = { t: 0, i, D: m ? m.D : 1, cx: m ? m.cx : r.u.x, cy: m ? m.cy : r.u.y, g: 0, y: 0, bump: 0.7, sx: 0, push: 0, pv: 0, r: 0, r0: (m ? m.D : 1) * -0.35, spin: (m ? m.D : 1) * -5 };
        TechFX.lift(feetOf(r), chestOf(r), i === 0, m && m.D); if (i === 0) { over.sh = 0.12; stopAll(0.09); } return;
      }
      case 'airPass': { const D = (e.i % 2 ? -1 : 1); for (const id of e.ids) { const x = units[id]; if (x && x.air) { x.air.sx += D * 0.4; x.air.bump += 0.18; x.air.spin += -D * x.air.D * 5; } } over.sh = 0.08; stopAll(0.06); return; }
      case 'airFin': { for (const id of e.ids) { const x = units[id]; if (x && x.air) { x.air.bump -= 0.75; x.air.spin += 14 * x.air.D; } } stopAll(0.13); over.sh = 0.2; return; }
      case 'airHelp': { if (a && e.leap && q) a.assist = { t: 0, q }; else if (a) a.atkT = 0.4; return; }
      case 'call': {
        if (!a || !m) return; const c = axis(-2.7 * m.D), b = near(-0.5), p = toWorld(m.cx + c.x + b.x, m.cy + c.y + b.y, ex.map), cw = toWorld(m.cx, m.cy, ex.map), gy = heightAt(m.cx, m.cy);
        TechFX.wolf({ foot: new THREE.Vector3(p.x, gy, p.z), az: world.cam.az, dir: m.D, target: () => new THREE.Vector3(cw.x, gy + 2.3, cw.z), dur: e.dur / Math.max(1, Field.rate), end: e.end / Math.max(1, Field.rate), ang: angOf, flash: (v, c, pw, l, d) => flash(v.x, v.y, v.z, c, pw, l, d), boom: () => { over.sh = 0.3; stopAll(0.08); world.kick(0.02, 0.05); }, rumble: () => { over.sh = Math.max(over.sh, 0.09); } });
        if (layer) { const el = document.createElement('div'); el.className = 'combo-call'; el.innerHTML = '<small>召喚</small>影の大狼'; layer.appendChild(el); setTimeout(() => el.remove(), 1700); }
        return;
      }
      case 'beam': { for (const id of e.ids) { const x = units[id]; if (x && x.air) { x.air.pv = 7.5; x.air.gone = 0.42; x.air.spin = -13 * x.air.D; x.air.bump += 0.3; } } return; }
    }
  }
  /** 仲間の追い打ち: 踏みきって跳び、振り下ろして元の場所へ下りる */
  function assistStep(rec, dt) {
    const m = rec.assist; if (!m) return null; m.t += dt; const T = 0.6; if (m.t >= T || !rec.u.alive) { rec.assist = null; return null; }
    const k = m.t / T, o = airShift(m.q) || { x: 0, y: 0 }, f = near(0.4), a = axis(world.toScreen(rec.mesh.position).x < world.toScreen(m.q.mesh.position).x ? -0.75 : 0.75); if (!m.a) { m.a = a; TechFX.hopFx(feetOf(rec)); }
    const g = k < 0.35 ? 1 - Math.pow(1 - k / 0.35, 2) : k < 0.62 ? 1 : 1 - Math.pow((k - 0.62) / 0.38, 2), x = m.q.u.x + o.x + m.a.x + f.x - rec.u.x, y = m.q.u.y + o.y + m.a.y + f.y - rec.u.y;
    m.hop = (k < 0.35 ? 1 - Math.pow(1 - k / 0.35, 2) : k < 0.62 ? 1 : 1 - Math.pow((k - 0.62) / 0.38, 2)) * 1.9;
    if (!m.hit && k > 0.42) { m.hit = true; const c = midOf(m.q); TechFX.helpCut(c, angOf(chestOf(rec), c)); if (m.q.air) { m.q.air.bump += 0.35; m.q.air.spin += 10; } over.sh = 0.1; stopAll(0.07); }
    if (k < 0.35 && (m.g = (m.g || 0) - dt) <= 0) { m.g = 0.04; addGhost(rec.u, rec, world.cam.az, false, 0.25); }
    return { x: x * g, y: y * g };
  }
  /** 足もとでなく、体の真ん中を軸に回す */
  function spinMid(rec, a, az) { const h = rec.h * 0.45, d = -Math.sin(a) * h; rec.mesh.position.x += Math.cos(az) * d; rec.mesh.position.z -= Math.sin(az) * d; rec.mesh.position.y += h * (1 - Math.cos(a)); }
  /** 傾いた体の、画面で見える真ん中 */
  function midOf(rec) { const a = rec.air ? rec.air.r : 0, h = rec.h * 0.45, p = rec.mesh.position, az = world.cam.az, n = 0.3; return new THREE.Vector3(p.x + Math.cos(az) * Math.sin(a) * h + Math.sin(az) * n, p.y + Math.cos(a) * h, p.z - Math.sin(az) * Math.sin(a) * h + Math.cos(az) * n); }
  /** 影疾風・千影: 斬る相手のそばへ、影になって移る（1 回ごとに反対側から） */
  function moveWarp(rec, q, i) {
    const m = rec.move; if (!m || !m.M.warp || !q || !rec.u.alive) return;
    const az = world.cam.az, side = i % 2 ? 1 : -1, u = rec.u, at = (s) => ({ x: q.u.x + Math.cos(az) * s, y: q.u.y - Math.sin(az) * s });
    const to = [at(side * 0.95), at(-side * 0.95)].find(p => ex.flatLine(u, p.x, p.y));
    if (!to || Math.hypot(to.x - u.x, to.y - u.y) > 6) return;
    if (rec.mesh.visible) addGhost(u, rec, az, false, 0.35);
    m.at = to; m.q = q; m.flip = null; m.side = (to.x - q.u.x) * Math.cos(az) - (to.y - q.u.y) * Math.sin(az) > 0;
  }
  function movePose(u, rec, sv) {
    const m = rec.move; if (!m) return;
    if (m.flip == null) m.flip = m.side != null ? m.side : m.q ? leftOf(m.q, rec) : sv.flip;
    const k = m.M.cut.findIndex(c => m.t < c); sv.flip = m.flip; sv.pose = 't' + m.id + '_' + (m.M.seq ? m.M.seq[k] : k);
    if (m.combo) sv.pose = m.pose || 'tkagenui_0';
    rec.lean = rec.hop = rec.ox = rec.oz = 0; rec.mesh.scale.set(1, 1, 1); if (m.combo) { rec.hop = m.h; rec.hitT = 0; rec.lean = m.lean || 0; const q = m.sq || [1, 1]; rec.mesh.scale.set(q[0], q[1], 1); }
    const J = m.M.leap; if (J && m.t > J[1] && m.t < J[2]) { const j = (m.t - J[1]) / (J[2] - J[1]); rec.hop = (1 - Math.pow(Math.abs(2 * j - 1), 2.6)) * J[0] * rec.h; }   // 頂点で長くとどまる
    if (m.sink > 0) { rec.hop = -m.sink * rec.h * 1.08; rec.hitT = 0; if (m.sink > 0.97) rec.mesh.visible = false; }
  }
  function stance(u, rec, pose, flip, az, dt) {
    const fw = flip ? -1 : 1, anim = u.side === 'hero' && S.hasAnim && S.hasAnim(u.heroId), P3 = (n, i, old) => (anim ? n + '_' + i : old);
    let lean = 0, hop = 0, sx = 1, sy = 1, ox = 0, oz = 0;
    rec.guardFx = (rec.guardFx || 0) - dt; rec.parryFx = (rec.parryFx || 0) - dt; rec.landT = (rec.landT || 0) - dt;
    if (u.alive && u.side === 'hero') {
      // 第93版: 専用の絵（防ぐ・はじく・よける・突撃）。敵の構えを見て、当たる前から受ける形に入る
      const w = rec.threat && rec.threat.alive && rec.threat.wind, mine = w && !w.heavy && w.target === u ? w : null;
      if (u.dash && u.dash.foot) {
        // 第95版: 足を使う一歩は、敵を見たまま小走りで回る。連携で飛びこむときは、低い姿勢で残像と光の筋を引く
        const k = u.dash.kind, q = u.target && u.target.alive && units[u.target.id];
        rec.dashOn = false;
        if (k === 'flank' || k === 'follow' || k === 'switch') {
          if (!rec.rushStep) { rec.rushStep = true; rec.trailT = 0; }
          const dx = u.dash.x - u.x, dy = u.dash.y - u.y; if (Math.hypot(dx, dy) > 0.1) flip = dx * Math.cos(az) - dy * Math.sin(az) < 0;
          pose = P3('charge', Math.floor(t / 0.06) % 4, 'walk' + (Math.floor(t * 14) % 4)); lean = (flip ? -1 : 1) * 0.16;
          rec.trailT = (rec.trailT || 0) - dt; if (rec.trailT <= 0 && rec.mesh.visible) { rec.trailT = 0.055; addGhost(u, rec, az); }
          streak(rec);
        } else {
          if (q) flip = leftOf(q, rec);
          pose = P3('run', Math.floor(t / 0.06) % 8, 'walk' + (Math.floor(t * 12) % 4)); lean = (flip ? 1 : -1) * (k === 'away' ? 0.14 : 0.05); hop = k === 'away' ? 0.08 : 0;
          if (k === 'away' && (rec.trailT = (rec.trailT || 0) - dt) <= 0 && rec.mesh.visible) { rec.trailT = 0.1; addGhost(u, rec, az); }
        }
      } else if (u.dash) {
        if (!rec.dashOn) { rec.dashOn = true; if (rec.mesh.visible) addGhost(u, rec, az); rec.dashT = 0; const dx = u.dash.x - u.x, dy = u.dash.y - u.y; rec.dashS = Math.sign(dx * Math.cos(az) - dy * Math.sin(az)) || 1; rec.dashHop = u.dash.t < 0.5; }
        rec.dashT += dt; rec.landT = 0.26;
        if (rec.dashHop) { pose = P3('dodge', rec.dashT < 0.04 ? 0 : 1, 'walk1'); hop = Math.sin(Math.min(1, rec.dashT / 0.24) * Math.PI) * 0.28; lean = rec.dashS * 0.12; }
        else { pose = P3('run', Math.floor(t / 0.05) % 8, 'walk' + (Math.floor(t * 12) % 4)); flip = rec.dashS < 0; lean = rec.dashS * 0.22; trail(u, rec, az, dt); }
      } else {
        rec.dashOn = false; rec.rushStep = false;
        if (rec.parryFx > 0) { pose = P3('parry', rec.parryFx > 0.14 ? 2 : 3, 'atk1'); if (!anim) lean = fw * 0.14; }
        else if (rec.guardFx > 0) { flip = !!rec.guardL; pose = P3('guard', rec.guardFx > 0.16 ? 2 : 3, 'atk0'); if (!anim) lean = (flip ? 1 : -1) * 0.26; }
        else if (u.bracing > 0 && u.action === 'guard') { pose = P3('guard', 1, 'atk0'); if (!anim) lean = -fw * 0.16; }
        else if (mine && mine.react === 'guard' && mine.t < 0.3 && units[rec.threat.id]) { flip = leftOf(units[rec.threat.id], rec); pose = P3('guard', mine.t > 0.2 ? 0 : 1, 'atk0'); }
        else if (mine && mine.react === 'parry' && mine.t < 0.2 && units[rec.threat.id]) { flip = leftOf(units[rec.threat.id], rec); pose = P3('parry', mine.t > 0.07 ? 0 : 1, 'atk0'); }
        else if (rec.landT > 0 && !(rec.hitT > 0.1)) pose = P3('dodge', rec.landT > 0.11 ? 2 : 3, pose);
        else if (u.charging && u.moving) {
          const q = u.target && units[u.target.id]; if (q) flip = leftOf(q, rec);
          pose = P3('charge', Math.floor(t / 0.07) % 4, pose); lean = (flip ? -1 : 1) * 0.08; trail(u, rec, az, dt);
        }
      }
    } else if (u.alive) {
      const w = u.wind;
      if (w && w.heavy) {
        // 第93版: 大技は動きで見分ける。まわり全体 = 深くしゃがんで跳び上がり、落ちて叩きつける / 一直線 = 引いてから突く / 離れた場所 = 伸び上がり、頭上から玉を落とす
        const k = 1 - Math.max(0, w.t) / w.dur, s = w.shape, shake = Math.sin(t * 46) * 0.035;
        if (s.kind === 'line') { const b = Math.min(1, k * 1.6) * 0.6; ox = -s.dx * b + shake; oz = -s.dy * b; lean = -fw * 0.32 * Math.min(1, k * 1.6); sy = 1 - 0.08 * k; }
        else if (s.r < 3) { hop = 0.3 * Math.min(1, k * 2); sy = 1 + 0.1 * k; ox = shake; }
        else if (k < 0.6) { const c = Math.min(1, k / 0.35); sy = 1 - 0.2 * c; sx = 1 + 0.12 * c; ox = shake * c; }
        else { const c = (k - 0.6) / 0.4; hop = Math.sin(Math.min(1, c / 0.94) * Math.PI) * (u.boss ? 2 : 1.5); sy = 1.06; sx = 0.97; }
      } else if (w && w.slow) {                                    // 第97版: 重い一撃。ゆっくり伸び上がって溜め、最後に一気に落とす
        const k = 1 - Math.max(0, w.t) / w.dur, c = Math.min(1, k / 0.7);
        if (k < 0.86) { lean = -fw * 0.3 * c; sy = 1 + 0.13 * c; sx = 1 - 0.05 * c; hop = 0.14 * c; ox = Math.sin(t * 40) * 0.02 * c; } else { lean = fw * 0.3; sy = 0.9; sx = 1.08; }
      } else if (u.dash && u.dash.kind === 'dive') { rec.diveT = (rec.diveT || 0) + dt; hop = Math.max(0, 0.95 - rec.diveT * 3.4); lean = fw * 0.42; }   // 急降下
      else if (u.dash && u.dash.kind === 'away') { rec.awayT = (rec.awayT || 0) + dt; hop = Math.sin(Math.min(1, rec.awayT / 0.32) * Math.PI) * 0.4 + (u.airT > 0.36 ? Math.min(0.7, rec.awayT * 2.4) : 0); lean = -fw * 0.2; }
      else if (u.airT > 0 && !u.wind && !(u.stunT > 0) && D.ENEMIES[u.key].way === 'swoop') hop = 0.7 + Math.sin(t * 5) * 0.08;                               // 宙で、すきをうかがう
      else if (u.wardT > 0 && !w) { lean = -fw * 0.1; sy = 0.93; sx = 1.05; }                    // 盾を構えて腰を落とす
      else if (w) { lean = -fw * 0.13 * Math.min(1, (1 - w.t / w.dur) * 2.2); }
      else if (u.rushW > 0) { const d = rec.rushDir || { x: fw, y: 0 }, b = 0.5 * Math.min(1, (0.55 - u.rushW) * 4); lean = -fw * 0.24; sy = 0.84; sx = 1.08; ox = -d.x * b + Math.sin(t * 40) * 0.05; oz = -d.y * b; if (Math.floor(t / 0.13) !== rec.pawT) { rec.pawT = Math.floor(t / 0.13); dustBehind(rec, d, 0.9); } }
      else if (u.rushing && u.moving) { lean = fw * 0.34; trail(u, rec, az, dt, true); if (rec.rushDir && Math.floor(t / 0.09) !== rec.pawT) { rec.pawT = Math.floor(t / 0.09); dustBehind(rec, rec.rushDir, 0.5); } }
      else if (rec.knock > 0) { rec.knock -= dt; const c = Math.min(1, rec.knock / 0.25); lean = -fw * (0.25 + 0.4 * c); hop = 0.16 * Math.sin((1 - rec.knock / 0.4) * Math.PI); }     // はじかれて、のけぞる
      else if (u.stunT > 0) lean = -fw * (0.2 + Math.sin(t * 9) * 0.06);
      else if (u.recT > 0.25) lean = fw * 0.16;
      if (!u.dash) rec.diveT = rec.awayT = 0;
      rec.slam = (rec.slam || 0) - dt; if (rec.slam > 0) { sy = 0.8; sx = 1.14; }                 // 叩きつけたあと、つぶれる
    }
    rec.lean = (rec.lean || 0) + (lean - (rec.lean || 0)) * (1 - Math.exp(-18 * dt));
    if (rec.air) { airStep(u, rec, dt * Field.rate); if (rec.air) { hop = rec.air.y; rec.lean = rec.air.r; sx = sy = 1; } }
    if (rec.assist && rec.assist.hop) { hop = rec.assist.hop; flip = leftOf(rec.assist.q, rec); const i = Math.min(7, Math.floor(rec.assist.t / 0.6 * 8)); if (anim) pose = 'atk_' + i; }
    rec.hop = hop; rec.ox = ox; rec.oz = oz; rec.mesh.scale.set(sx, sy, 1);
    return { pose, flip };
  }

  // ---------- 第71版: 飛んでいく矢と魔法 ----------
  // 遠くから撃つ攻撃（弓・魔法・遠くの魔物）は、前は当たった相手に火花が出るだけだった。
  // 撃った人から相手まで矢や魔法の玉を飛ばし、着いたときに火花と数字を出す。
  let shots = [];
  const ORB_COLOR = { holy: 0xffe8a0, curse: 0xc070ff, eye: 0xff6a8a, ice: 0x9ae4ff };
  let orbTex = null;
  function orbTexture() {
    if (orbTex) return orbTex;
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const g = c.getContext('2d'), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.85)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
    orbTex = new THREE.CanvasTexture(c);
    return orbTex;
  }
  /** 撃つ人の飛び道具の種類。null なら飛ばさない（近くで殴る） */
  function shotKind(rec) {
    const u = rec && rec.u;
    if (!u || !(u.range > 2)) return null;
    if (u.side === 'hero') {
      if (u.cls === 'archer' || u.weapon === 'bow' || u.weapon === 'crossbow') return 'arrow';
      if (u.healer || u.cls === 'priest') return 'holy';
      return 'fire';
    }
    const tpl = D.ENEMIES[u.key] || {};
    if (tpl.sprite === 'eye') return 'eye';
    if (u.key === 'iceWitch') return 'ice';
    return 'curse';
  }
  function makeOrb(color, size) {
    const m = new THREE.SpriteMaterial({ map: orbTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const s = new THREE.Sprite(m);
    s.scale.set(size, size, 1);
    s.renderOrder = 6;
    s.layers.set(W3.CRISP);
    world.scene.add(s);
    return s;
  }
  /** 飛び道具を出す。着いたら onArrive。
   *  o: kind（arrow / fire / orb / holy など）, big（技の大きい火の玉）, toPos（相手でなく場所へ）, delay, speed,
   *     tint（矢の色）, color / core / size / trail（魔法の玉の色・芯の色・大きさ・尾の数）, fromSky（敵の上の空から降らせる）, streak（矢の光の尾 { color, w }） */
  function launchShot(fromRec, toRec, onArrive, o) {
    o = o || {};
    const kind = o.kind || shotKind(fromRec);
    if (!kind || !world || shots.length > 30) return false;
    const a = fromRec.mesh.position, b = toRec ? toRec.mesh.position : o.toPos;
    if (!b) return false;
    const p1 = toRec ? new THREE.Vector3(b.x, b.y + toRec.h * 0.5, b.z) : new THREE.Vector3(b.x, b.y + 0.5, b.z);
    const p0 = o.fromSky ? new THREE.Vector3(p1.x - 1.2 + Math.random() * 0.6, p1.y + 4.5, p1.z - 0.4 + Math.random() * 0.4)
      : new THREE.Vector3(a.x, a.y + fromRec.h * 0.55, a.z);
    const dist = p0.distanceTo(p1);
    const speed = o.speed || (kind === 'arrow' ? 15 : kind === 'fire' ? (o.big ? 8 : 10) : 9);
    const s = { kind, p0, p1, t: -(o.delay || 0), dur: Math.max(0.12, Math.min(o.fromSky ? 0.6 : 0.5, dist / speed)), arc: o.fromSky ? 0 : kind === 'arrow' ? Math.min(0.9, dist * 0.08) * (o.speed > 20 ? 0.3 : 1) : 0.12, onArrive, big: !!o.big, trail: [], color: o.color };
    if (kind === 'arrow' || kind === 'fire') {
      const sc = kind === 'arrow' ? 1 / 95 : (o.big ? 1 / 34 : 1 / 80);
      const f = W3.fxBillboard(kind === 'arrow' ? 'projectiles/arrow' : 'fire/fireball', { scale: sc });
      if (!f) return false;
      if (o.tint != null) f.mesh.material.color.set(o.tint);
      s.fx = f; f.mesh.visible = false; world.scene.add(f.mesh);
      if (o.streak) { s.streak = makeOrb(o.streak.color, 1); s.streak.material.map = W3.TEX && root.TechFX ? root.TechFX.TEX.streak() : s.streak.material.map; s.streak.visible = false; s.streakW = o.streak.w || 0.15; }
    } else {
      const col = o.color != null ? o.color : (ORB_COLOR[kind] || 0xffffff), size = o.size || 0.5, n = o.trail || 4;
      s.orb = makeOrb(col, size);
      if (o.core != null) { s.core = makeOrb(o.core, size * 0.5); s.core.material.blending = THREE.NormalBlending; s.core.renderOrder = 7; s.core.visible = false; }
      for (let i = 0; i < n; i++) { const t = makeOrb(col, size * (0.76 - i * 0.5 / n)); t.material.opacity = 0.5 - i * 0.4 / n; s.trail.push(t); }
      s.orb.visible = false; s.trail.forEach(t => { t.visible = false; });
      s.hist = [];
    }
    shots.push(s);
    return s;
  }
  function shotPos(s, t, out) {
    out.lerpVectors(s.p0, s.p1, t);
    out.y += s.arc * 4 * t * (1 - t);
    return out;
  }
  function disposeShot(s) {
    if (s.fx) { world.scene.remove(s.fx.mesh); s.fx.dispose(); }
    for (const o of [s.orb, s.core, s.streak, ...s.trail]) if (o) { world.scene.remove(o); o.material.dispose(); }
  }
  const _sp = new THREE.Vector3(), _sq = new THREE.Vector3();
  function updateShots(dt, az) {
    for (const s of shots.slice()) {
      s.t += dt;
      if (s.t < 0) continue;
      const k = Math.min(1, s.t / s.dur);
      shotPos(s, k, _sp);
      if (s.fx) {
        s.fx.mesh.visible = true;
        s.fx.update(dt);
        s.fx.mesh.position.copy(_sp);
        // 絵は右向き。画面の上で飛ぶ向きに回す（弧の向きも）
        shotPos(s, Math.min(1, k + 0.04), _sq);
        const a = world.toScreen(_sp), b2 = world.toScreen(_sq);
        const ang = Math.atan2(-(b2.y - a.y), b2.x - a.x);
        s.fx.mesh.rotation.set(0, az, ang);
        if (s.streak) {
          // 矢のうしろに光の尾
          const back = shotPos(s, Math.max(0, k - 0.22), new THREE.Vector3());
          s.streak.visible = true; s.streak.position.copy(back.lerp(_sp, 0.5));
          s.streak.material.rotation = ang; s.streak.scale.set(Math.max(0.2, _sp.distanceTo(shotPos(s, Math.max(0, k - 0.22), new THREE.Vector3())) * 1.3), s.streakW, 1);
        }
      } else if (s.orb) {
        s.orb.visible = true;
        s.orb.position.copy(_sp);
        if (s.core) { s.core.visible = true; s.core.position.copy(_sp); }
        s.hist.unshift(_sp.clone()); if (s.hist.length > 12) s.hist.pop();
        s.trail.forEach((t, i) => { const h = s.hist[Math.min(s.hist.length - 1, (i + 1) * 2)]; t.visible = true; t.position.copy(h); });
      }
      if (k >= 1) {
        shots.splice(shots.indexOf(s), 1);
        disposeShot(s);
        if (s.kind === 'fire') flash(s.p1.x, s.p1.y, s.p1.z, 0xff9a40, s.big ? 6 : 2.6, s.big ? 0.5 : 0.3, s.big ? 9 : 5);
        else if (s.kind !== 'arrow') flash(s.p1.x, s.p1.y, s.p1.z, s.color != null ? s.color : (ORB_COLOR[s.kind] || 0xffffff), 2.2, 0.3, 5);
        if (s.onArrive) s.onArrive();
      }
    }
  }
  // 技の連射: 技の出来事のあとに続く当たり（kind: 'skill'）を、撃った人ごとに少しずつずらして飛ばす
  let volley = {}, frameNo = 0, timers = [];
  /** sec 秒あとに fn を呼ぶ（画面を閉じたら捨てる） */
  function later(sec, fn) { timers.push({ t: sec, fn }); }
  function updateTimers(dt) {
    if (!timers.length) return;
    const due = [];
    for (const k of timers) { k.t -= dt; if (k.t <= 0) due.push(k); }
    if (due.length) { timers = timers.filter(k => k.t > 0); for (const k of due) k.fn(); }
  }

  // ---------- 出来事 → 演出 ----------
  function onEvent(e) {
    if (root.Sound) root.Sound.event(e);
    switch (e.type) {
      case 'hit': {
        // 第71版: 遠くからの攻撃と、弓・魔法の技は、飛び道具が着いてから当たった演出を出す
        const from = units[e.from];
        if (from && from.move && from.move.combo && e.kind === 'skill') { const q = units[e.to]; if (q) { TechFX.mark(midOf(q), from.move.n); hitFx(Object.assign({}, e, { crit: false, combo: true }), true, true); countHit(from.move); } break; }
        if (from && from.assist && e.kind === 'skill') { const c = Object.values(units).find(r => r.move && r.move.combo); hitFx(Object.assign({}, e, { crit: false, combo: true }), true, true); if (c) countHit(c.move); break; }
        if (from && e.from !== e.to && units[e.to] && !e.heal) {
          if (e.kind === 'shot' && shotKind(from)) {
            from.atkT = 0.4; from.swing = 0;
            if (launchShot(from, units[e.to], () => hitFx(e, true))) break;
          } else if (e.kind === 'skill' && volley[e.from] && volley[e.from].frame === frameNo) {
            const v = volley[e.from];
            if (v.plan) { techHit(e, v); break; }
            if (v.aoe) { later(v.aoe, () => hitFx(e, true)); break; }
            if (launchShot(from, units[e.to], () => hitFx(e, true), { delay: v.n++ * 0.08 })) break;
          }
        }
        hitFx(e);
        break;
      }
      case 'chantBreak': { const r = units[e.id]; if (r && r.move && r.move.id === 'chant') moveEnd(r); break; }
      case 'chant': {      // 第108版
        const from = units[e.from]; if (!from) break;
        const M = chantMove(e.dur); moveEnd(from); boutEnd(from); from.blink = null; from.gesture = null;
        if (from.u.side === 'hero' && S.hasAnim && S.hasAnim(from.u.heroId)) from.move = { M, id: 'chant', t: 0, q: e.to === e.from ? null : units[e.to], dx: 0, dy: 0 };
        else from.castT = e.dur;      // 専用の絵がない英雄は、術のポーズで唱える
        TechFX.chant(e.tech, techCtx(e, e.to), e.dur, () => handOf(from), () => from.u.alive && !!from.u.chant);
        for (const b of bubbles.filter(b => b.id === e.from)) { b.el.remove(); bubbles.splice(bubbles.indexOf(b), 1); }
        if (layer) { const I = root.Incant.make(e.tech, e.dur, container.clientWidth * 0.46); I.el.className = 'incant'; I.el.style.cssText += ';position:absolute;left:0;top:0;pointer-events:none'; layer.appendChild(I.el); incants.push({ I, id: e.from, t: 0, life: e.dur + 0.5 }); }
        break;
      }
      case 'skill': {
        const from = units[e.from];
        if (e.combo && from && S.hasMove && S.hasMove(from.u.heroId, 'chikage')) { moveEnd(from); boutEnd(from); from.blink = null; from.gesture = null; from.move = comboMove(from, units[e.to]); TechFX.airStart(feetOf(from)); break; }
        if (e.enemy && from) strikeMotion(e, from);
        if (from && !e.pulse) from.castT = 0.6;
        // 第71版: 技ごとの見た目（TechFX）。前のエフェクト（✦）を選んでいるときは前のまま
        if (!e.enemy && from && from.u.side === 'hero' && root.TechFX && TechFX.has(e.tech) && sheetStyle() !== 'old') {
          const pre = moveOf(e, from), cast = () => (world && ex ? TechFX.cast(e.tech, techCtx(e, e.to), e) : null);
          let plan = pre && pre.late != null ? (later(pre.late, cast), { mode: 'delay', t: pre.hit }) : cast();   // 第103版: 構えに合わせて、光を遅らせる
          const mv = moveBegin(e, from); if (mv) plan = Object.assign({}, plan, mv.plan || (plan.mode === 'delay' ? { t: mv.toss ? plan.t + mv.toss : mv.hit } : null));   // 第102版: 刃が届く瞬間に当てる
          if (e.skill === 'aoe') bigShock[e.from] = true;   // 第78版: 当たったときに大きい波紋
          volley[e.from] = { frame: frameNo, n: 0, aoe: 0, plan, tech: e.tech, to0: e.to };
          if (e.skill === 'heal_all' || e.skill === 'taunt') delete volley[e.from];
          break;
        }
        if (!e.enemy && from && from.u.side === 'hero' && shotKind(from) && (e.skill === 'single' || e.skill === 'multi' || e.skill === 'aoe')) {
          const fp = from.mesh.position;
          flash(fp.x, fp.y + 1, fp.z, 0xe4f2ff, 2.6, 0.3);
          if (e.skill !== 'aoe') { volley[e.from] = { frame: frameNo, n: 0, aoe: 0 }; break; }
          const p = toWorld(e.x, e.y, ex.map);
          const s = launchShot(from, units[e.to] || null, () => skillFx(e, true), { big: true, toPos: { x: p.x, y: heightAt(e.x, e.y), z: p.z } });
          if (s) { volley[e.from] = { frame: frameNo, n: 0, aoe: s.dur }; break; }
        }
        skillFx(e);
        break;
      }
      case 'launch': case 'airPass': case 'airFin': case 'beam': case 'airHelp': case 'call': onCombo(e); break;
      case 'status': if (e.status !== 'down') fxAtUnit(e.status === 'bleed' ? 'status/bleeding' : 'status/cursed', e.id, null, 1 / 30); break;
      default: onEvent2(e);
    }
  }
  // ---------- 第78版: 手ごたえの仕上げ（波紋・色ずれ・画面の光）を出来事につなぐ ----------
  // 会心は小さい波紋と色ずれ、英雄が大きく削られたら色ずれ、英雄の技が当たったら波紋（範囲技は大きく）。続けて当たるときは 0.25 秒に 1 つ。
  const bigShock = {};
  let lastSkillShock = 0;
  function impactOnHit(e, tgt, from) {
    if (!world || !tgt) return;
    const now = performance.now();
    if (e.crit) { world.shock(chestOf(tgt), 0.011); world.kick(0.012, 0.05); }
    if (tgt.u.side === 'hero' && e.amount >= tgt.u.maxHp * 0.2) world.kick(0.012, 0);
    if (e.kind === 'skill' && from && from.u.side === 'hero') {
      const big = !!bigShock[e.from];
      if (big || now - lastSkillShock > 250) {
        lastSkillShock = now; delete bigShock[e.from];
        world.shock(chestOf(tgt), big ? 0.03 : 0.016);
        if (big) world.kick(0.014, 0.1);
      }
    }
  }
  /** 当たった演出（数字・火花・光）。landed は飛び道具が着いたとき（撃った人の動きは、もう始まっている） */
  function hitFx(e, landed, noSpark) {
    {
      {
        const tgt = units[e.to];
        if (tgt && tgt.u.side === 'hero' && !e.heal && tgt.u.alive && tgt.u.hp / tgt.u.maxHp < 0.35 && !tgt.saidHurt) { tgt.saidHurt = true; say(e.to, 'hurt'); }
        if (tgt && tgt.u.side === 'hero' && !e.heal && !onEvent.saidEnemy && ex.leader()) { onEvent.saidEnemy = true; say(ex.leader().id, 'enemy'); }
        if (e.miss) { shove(units[e.to], units[e.from], 0.55, 0.36, true); return; }
        if (e.heal) { number(e.to, '+' + e.amount, 'heal'); if (e.kind === 'heal' && !(e.tech && TechFX.has && TechFX.has(e.tech))) groundFx('heal', e.to, 'holy/heal', 0.6, 1 / 30); return; }
        if (tgt && !e.guard) tgt.hitT = 0.25;
        const from = units[e.from];
        impactOnHit(e, tgt, from);
        if (tgt && from && from !== tgt && from.u.range <= 2 && (e.crit || !tgt.u.alive)) hitStop(from, tgt, tgt.u.alive ? 0.08 : 0.12);
        const last = !!(from && tgt && from.bout && !from.bout.far && from.bout.q === tgt && !e.guard);
        if (from && e.from !== e.to && !landed) { from.atkT = 0.4; from.swing = last ? 0.05 : 0; }
        if (last) { for (const g of ghosts) if (g.life && g.life <= 0.26) g.t = Math.max(g.t, g.life * 0.7); hitStop(from, tgt, 0.06); shove(tgt, from, 0.4, 0.3); addFx('impacts/crit-hit', tgt.mesh.position.x, tgt.mesh.position.y + Math.min(1.1, tgt.h * 0.5), tgt.mesh.position.z + 0.12, 1 / 130); }
        number(e.to, (e.crit ? '' : '') + e.amount, e.combo ? 'combo' : e.bleed ? 'bleed' : e.kind === 'betray' ? 'betray' : e.crit ? 'crit' : e.guard ? 'guarded' : last ? 'last' : '');
        if (e.guard) return;                                                     // 第92版: 防いだときは火花でなく、盾の光（'guard' の出来事）
        if (e.crit && tgt) flash(tgt.mesh.position.x, tgt.mesh.position.y + 0.9, tgt.mesh.position.z, 0xfff0d0, 3.2, 0.35);
        if (e.kind === 'attack' || e.kind === 'counter') {
          const blade = from && from.u.side === 'hero' && BLADES[from.u.weapon];
          const f = e.crit ? slashFx('slash_crit', e.to, 'impacts/crit-hit', 1 / 30, e.from) : blade ? slashFx('slash_normal', e.to, 'impacts/hit-spark', 1 / 30, e.from) : null;
          if (f && last) f.update(0.07);
          if (f || e.crit || blade) { /* 描いた */ }
          else fxAtUnit('impacts/hit-spark', e.to, null, 1 / 30);
        }
        else if (noSpark) { /* 技の演出が描いた */ }
        else if (e.kind === 'shot' || (landed && e.kind === 'skill')) {
          if (from && from.u.side === 'hero' && WANDS[from.u.weapon]) slashFx('magic_hit', e.to, 'impacts/hit-spark', 1 / 32, e.from);
          else fxAtUnit(e.crit ? 'impacts/crit-hit' : 'impacts/hit-spark', e.to, null, 1 / 32);
        }
        else if (e.kind === 'betray') slashFx('slash_betray', e.to, 'melee/heavy-cleave', 1 / 24, e.from);
      }
    }
  }
  /** 技の演出（その場のエフェクト・光） */
  function skillFx(e) {
    {
      {
        const from = units[e.from];
        const p = toWorld(e.x, e.y, ex.map);
        const y = heightAt(e.x, e.y);
        const fxName = e.enemy ? (e.skill === 'aoe' ? 'shadow/curse' : 'impacts/blunt-hit')
          : e.skill === 'aoe' ? 'explosions/small-explosion' : e.skill === 'heal_all' ? 'holy/heal-aoe' : e.skill === 'taunt' ? 'holy/divine-shield'
          : e.skill === 'multi' ? 'melee/dagger-flurry' : 'melee/sword-slash';
        // 第23版: 斬撃の技は剣などを持つ英雄だけ（弓の技は前のまま）。範囲魔法は技の名前で炎・雷・星、全体回復は緑の光
        const blade = from && BLADES[from.u.weapon];
        const flip = from ? from.mesh.position.x > p.x : false;
        let sheet = null, onGround = false;
        if (!e.enemy && sheetStyle() !== 'old') {
          if (e.skill === 'aoe') { sheet = AOE_FX[e.name] || 'magic_blast'; onGround = true; }
          else if (e.skill === 'heal_all') { sheet = 'heal_all'; onGround = true; }
          else if (e.skill === 'multi' && blade) sheet = 'slash_multi';
          else if (e.skill !== 'taunt' && e.skill !== 'multi' && blade) sheet = 'slash_skill';
        }
        if (!(sheet && sheetAt(sheet, p.x, onGround ? y + 0.02 : y + 0.9, p.z + 0.1, onGround ? false : flip)))
          addFx(fxName, p.x, y + 0.9, p.z + 0.1, e.skill === 'aoe' || e.skill === 'heal_all' ? 1 / 18 : 1 / 22);
        // 技の光が周りを照らす（範囲の技は大きく長く）
        if (e.skill === 'aoe') { world.shock(new THREE.Vector3(p.x, y + 0.3, p.z), e.enemy ? 0.022 : 0.03); world.kick(e.enemy ? 0.016 : 0.014, e.enemy ? 0.06 : 0.1); }   // 第78版
        if (e.enemy) flash(p.x, y + 1, p.z, 0xb070ff, 2.6, 0.45);
        else if (e.skill === 'aoe') flash(p.x, y + 1.2, p.z, 0xffb070, 8, 0.75, 11);
        else if (e.skill === 'heal_all') flash(p.x, y + 1.2, p.z, 0x9cffb8, 3.5, 0.8, 9);
        else flash(p.x, y + 1, p.z, 0xe4f2ff, 3.4, 0.4);
      }
    }
  }
  // ---------- 第71版: 技ごとの見た目（js/techfx.js）に渡す「場」 ----------
  function chestOf(rec) { const p = rec.mesh.position; return new THREE.Vector3(p.x, p.y + rec.h * 0.5, p.z); }
  function feetOf(rec) { const p = rec.mesh.position; return new THREE.Vector3(p.x, p.y, p.z); }
  function techCtx(e, toId) {
    const A = units[e.from], B = toId != null ? units[toId] : null;
    let Bf;
    if (B) Bf = feetOf(B);
    else { const p = toWorld(e.x, e.y, ex.map); Bf = new THREE.Vector3(p.x, heightAt(e.x, e.y), p.z); }
    const c = {
      scene: world.scene,
      A: A ? chestOf(A) : Bf.clone().setY(Bf.y + 0.8), Af: A ? feetOf(A) : Bf.clone(),
      B: B ? chestOf(B) : Bf.clone().setY(Bf.y + 0.8), Bf,
      allies: A ? ex.aliveHeroes().map(h => units[h.id]).filter(r => r && r !== A && r.mesh.position.distanceTo(A.mesh.position) < 7).map(feetOf) : [],
      ang(a, b) { const p = world.toScreen(a), q = world.toScreen(b); return Math.atan2(-(q.y - p.y), q.x - p.x); },
      flash(v, color, power, life, dist) { flash(v.x, v.y, v.z, color, power, life, dist); },
      sheet(key, v, flip, color) { return W3.sheetBillboard && sheetAt(key, v.x, v.y + 0.02, v.z + 0.08, flip, color); },
      later, toss: (moveOf(e, A) || {}).toss || 0,
      // 飛び道具（相手へ。相手がいなければ技の場所へ）
      launch(o, onArrive) { if (!A) return null; const M = moveOf(e, A); return launchShot(A, B, onArrive, Object.assign({ delay: M && M.toss || 0, toPos: B ? null : { x: Bf.x, y: Bf.y, z: Bf.z } }, o)) || null; },
    };
    if (A && !c.allies.length) c.allies = [];
    if (A) c.allies.push(feetOf(A));
    return c;
  }
  /** 技の当たり（kind: 'skill'）を、技の演出の届け方どおりに出す */
  function techHit(e, v) {
    const plan = v.plan, i = v.n++;
    const go = () => { if (!units[e.to]) return hitFx(e, true); TechFX.hit(v.tech, techCtx(e, e.to), e, i); hitFx(e, true, true); };
    if (plan.mode === 'shot' && units[e.from] && units[e.to]) {
      const o = Object.assign({}, plan.shot, { delay: (plan.delay || 0) + i * (plan.gap || 0) });
      if (launchShot(units[e.from], units[e.to], go, o)) return;
      go();
    } else if (plan.mode === 'delay') later(plan.t + i * 0.02, go);
    else if (plan.mode === 'stagger') {
      const r = units[e.from], w = r && r.move && r.move.M.warp ? r.move : null;
      if (w) later(Math.max(0, plan.t + i * plan.gap - 0.05), () => { if (r.move === w) moveWarp(r, units[e.to], i); });
      later(plan.t + i * plan.gap, go);
    }
    else go();
  }
  /** そのほかの出来事の演出 */
  function onEvent2(e) {
    switch (e.type) {
      // 第40版: 新しい動き
      case 'dodge': { fxAtUnit('spawn/poof', e.id, 0.05, 1 / 95); const r = units[e.from]; if (r && !e.heavy) { r.atkT = 0.4; missShot(r, units[e.id]); } break; }
      // 第92版: 構え・防ぐ・はじく・空振り
      case 'windup': { if (units[e.to]) units[e.to].threat = units[e.id] && units[e.id].u; if (e.heavy && units[e.id] && units[e.id].mesh.visible) { addWarn(e); fxAtUnit('spawn/poof', e.id, 0.05, 1 / 40); } break; }
      case 'guard': { const r = units[e.id]; if (!r) break; r.guardFx = 0.45; const q = units[e.from]; r.guardL = !!q && world.toScreen(q.mesh.position).x < world.toScreen(r.mesh.position).x; guardArc(r, q, e.heavy); shove(r, q, e.heavy ? 0.45 : 0.28, 0.34); break; }
      case 'parry': { const r = units[e.id], q = units[e.from]; if (!r) break; r.parryFx = 0.42; if (q) { q.atkT = 0; q.knock = 0.4; shove(q, r, 0.7, 0.6); } clash(r, q); hitStop(r, q, 0.12); break; }
      case 'vanish': case 'appear': {                                  // 第97版: 影になって消える・背後に現れる
        const r = units[e.id]; if (!r) break; if (e.type === 'appear') { r.vx = r.u.x; r.vy = r.u.y; r.blink = null; const p = toWorld(r.u.x, r.u.y, ex.map); r.mesh.position.x = p.x; r.mesh.position.z = p.z; }
        r.mesh.visible = ex.explored[Math.round(r.u.y) * ex.map.w + Math.round(r.u.x)] === 1; addGhost(r.u, r, world.cam.az, false, e.type === 'vanish' ? 0.45 : 0.25); shadeRing(r, e.type === 'appear'); break;
      }
      case 'dive': { const r = units[e.id]; if (r) r.diveT = 0; break; }
      case 'sink': { const r = units[e.id]; if (r && !moveBegin({ type: 'sink', tech: 'kagenui', to: e.to }, r)) { addGhost(r.u, r, world.cam.az, false, 0.45); shadeRing(r, false); } break; }   // 第102版: 影縫い
      case 'rise': {
        const r = units[e.id]; if (!r) break; r.vx = r.u.x; r.vy = r.u.y; r.blink = null; r.glide = 0;
        const m = r.move; if (m && m.M.shadow) { m.risen = true; m.flip = null; m.t = Math.max(m.t, m.M.shadow[2]); if (units[e.to]) m.q = units[e.to]; else m.struck = true; const p = toWorld(r.u.x, r.u.y, ex.map); r.mesh.position.x = p.x; r.mesh.position.z = p.z; } else shadeRing(r, true);
        break;
      }
      case 'slam': { const r = units[e.id], q = units[e.to]; if (!r || !q) break; r.slam = 0.24; const p = q.mesh.position; for (const d of [-0.5, 0.5]) dustBehind(q, { x: d, y: -d }, 1, 1 / 70); world.kick(0.016, 0.03); flash(p.x, p.y + 0.4, p.z, 0xffd9a0, 1.2, 0.2); break; }
      case 'ward': { const r = units[e.id], q = r && r.u.target && units[r.u.target.id]; if (q) { r.guardL = leftOf(q, r); guardArc(r, q); } break; }
      case 'warded': { const r = units[e.id], q = units[e.from]; if (r && q && !(t - (r.wardAt || -9) < 0.15)) { r.wardAt = t; r.guardL = leftOf(q, r); guardArc(r, q, true); } break; }
      case 'whiff': { const r = units[e.id]; if (r) r.atkT = 0.4; break; }
      case 'cover': fxAtUnit('impacts/shield-block', e.id, null, 1 / 28); break;
      case 'charge': fxAtUnit('spawn/poof', e.id, 0.05, 1 / 34); break;
      case 'flank': case 'follow': fxAtUnit('spawn/poof', e.id, 0.05, 1 / 110); break;
      case 'switch': fxAtUnit('spawn/poof', e.id, 0.05, 1 / 110); break;
      case 'rush': fxAtUnit('spawn/poof', e.id, 0.05, 1 / 30); { const r = units[e.id], q = units[e.to]; if (r) r.rushT = 1.8; if (r && q) { const dx = q.u.x - r.u.x, dy = q.u.y - r.u.y, L = Math.hypot(dx, dy) || 1; r.rushDir = { x: dx / L, y: dy / L }; if (r.mesh.visible) addWarn({ id: e.id, rush: true, shape: { kind: 'line', x: r.u.x, y: r.u.y, dx: dx / L, dy: dy / L, len: L + 0.5, w: 0.5 } }); } } break;
      case 'knock': fxAtUnit('impacts/blunt-hit', e.id, null, 1 / 48); if (units[e.id]) units[e.id].hitT = 0.5; break;
      case 'rally': fxAtUnit('holy/blessing', e.id, null, 1 / 24); number(e.id, '鼓舞', 'heal'); break;
      case 'howl': fxAtUnit('status/rage', e.id, null, 1 / 30); enemyGesture(e.id, 'howl', 1.3); break;
      case 'enemyFlee': number(e.id, '逃走', 'miss'); break;
      case 'ambush': fxAtUnit('ui/exclamation', e.id, null, 1 / 30); enemyGesture(e.id, 'leap', 0.8); break;
      case 'outpost': { const o = (ex.outposts || []).find(x => x.id === e.id); if (o) addOutpostObj(o); break; }
      case 'fortHit': { const p = outpostObjs.find(x => x.o.id === e.id); if (p && p.hit) p.hit(); break; }
      case 'wallHit': { const o = fortObj && fortObj.sides.find(q => q.sd.id === e.side); if (o) { o.flashT = 0.22; if (Math.random() < 0.35) { const p = toWorld(e.x, e.y, ex.map); addFx('impacts/blunt-hit', p.x, 0.6, p.z, 1 / 30); } } break; }
      case 'work': { const p = toWorld(e.x, e.y, ex.map); addFx('spawn/poof', p.x, 0.4, p.z, 1 / 26); break; }   // 第62版: 柵と罠
      case 'workHit': { const wo = outpostObjs.find(x => x.hit && x.o === (ex.defense && ex.defense.o)); if (wo) wo.hit(e.id); if (Math.random() < 0.35) { const p = toWorld(e.x, e.y, ex.map); addFx('impacts/blunt-hit', p.x, 0.6, p.z, 1 / 30); } break; }
      case 'workBreak': { const w = ex.defense && ex.defense.works.find(k => k.id === e.id); if (w) for (const q of w.tiles) { const p = toWorld(q.x, q.y, ex.map); addFx('spawn/poof', p.x, 0.5, p.z, 1 / 20); } break; }
      case 'trap': { const p = toWorld(e.x, e.y, ex.map); addFx('explosions/small-explosion', p.x, 0.5, p.z, 1 / 22); flash(p.x, 0.8, p.z, 0xffa040, 5, 0.4, 7); break; }
      case 'wallBreak': {
        const o = fortObj && fortObj.sides.find(q => q.sd.id === e.side);
        if (o) { for (const q of o.sd.tiles) { const p = toWorld(q.x, q.y, ex.map); addFx('spawn/poof', p.x, 0.5, p.z, 1 / 18); } const gp = toWorld(o.gate.x, o.gate.y, ex.map); flash(gp.x, 1, gp.z, 0xffb070, 6, 0.6, 9); }
        break;
      }
      case 'death': {
        const rec = units[e.id];
        if (rec) rec.downT = 0.01;
        if (rec && e.side !== 'hero' && (rec.u.boss || rec.u.elite)) { world.shock(chestOf(rec), rec.u.boss ? 0.05 : 0.022); world.kick(rec.u.boss ? 0.02 : 0.01, rec.u.boss ? 0.15 : 0.05); }   // 第78版
        if (e.side === 'hero') { const mate = ex.aliveHeroes().find(h => h.id !== e.id); if (mate) setTimeout(() => say(mate.id, 'allyDown', true), 500); }
        if (e.side === 'hero' && e.by) enemyGesture(e.by, 'taunt', 1.6);          // 第48版: 英雄を倒した魔物は勝ち誇る
        if (!(rec && rec.air)) fxAtUnit(e.side === 'hero' ? 'spawn/soul-rise' : 'spawn/poof', e.id, 0.6, 1 / 26);
        break;
      }
      case 'spawn': for (const id of e.ids || []) { const u = ex.unitById(id); if (u && !units[id]) makeUnit(u); fxAtUnit('spawn/spawn-portal', id, 0.2, 1 / 28); } break;
      case 'spot': { const p = toWorld(e.x, e.y, ex.map); addFx(e.kind === 'captive' ? 'pickups/collect-burst' : 'holy/heal-aoe', p.x, 0.6, p.z, 1 / 24); if (e.unit && units[e.unit] && isArt(units[e.unit].u)) units[e.unit].gesture = { pose: 'point', t: 0.9 }; break; }
      case 'altar': { const o = spotObjs.find(q => q.sp.id === e.id); if (o) { const p = o.group.position; addFx('holy/blessing', p.x, 0.2, p.z, 1 / 30); } break; }
      case 'relic': { const p = toWorld(e.x, e.y, ex.map); addFx('pickups/collect-burst', p.x, 0.8, p.z, 1 / 24); break; }
      case 'mission': { if (npcObj && !ex.npc.hidden && ex.npc.met) addFx('ui/exclamation', npcObj.obj.position.x, 2.6, npcObj.obj.position.z, 1 / 26); break; }
      case 'shortLocked': if (gateObj) gateObj.event(e); break;
      case 'plan': if (e.leader) say(e.leader, 'start', true); break;
      case 'fusion': if (units[e.unit]) say(e.unit, 'inspire', true); break;
      case 'inspire': { const r = units[e.unit]; if (r) { r.gesture = { pose: 'cheer', t: 1.4 }; say(e.unit, 'inspire', true); fxAtUnit('holy/divine-shield', e.unit, 1.0, 1 / 22); } break; }
      case 'end': {
        const alive = ex.aliveHeroes();
        for (const h of alive) { const r = units[h.id]; if (r) r.gesture = { pose: e.win ? 'cheer' : 'kneel', t: 9 }; }
        const L = ex.leader();
        if (L) say(L.id, e.win ? 'victory' : 'defeat', true);
        break;
      }
      case 'clue': { if (e.unit && units[e.unit]) { units[e.unit].gesture = { pose: 'point', t: 1.6 }; say(e.unit, 'clue', true); } const p = toWorld(e.x, e.y, ex.map); addFx('ui/exclamation', p.x, 1.8, p.z, 1 / 28); addFx('pickups/collect-burst', p.x, 0.5, p.z, 1 / 26); break; }
      case 'potion': {
        // 第48版: 薬を飲む姿（手作りの英雄は食べるポーズ）と、頭の上に薬の名前。渡したときは渡した英雄が手を差し出す
        groundFx('heal', e.id, 'nature/healing-bloom', 0.4, 1 / 30);
        const P = D.POTIONS[e.potion];
        if (P) number(e.id, P.icon + P.name, 'heal');
        const r = units[e.id];
        if (r) r.gesture = { pose: 'eat1', t: 0.9 };
        const g = e.from && units[e.from];
        if (g) { g.gesture = { pose: 'point', t: 0.9 }; number(e.from, '薬を渡す', 'heal'); }
        break;
      }
      case 'drop': { const M = D.MATERIALS[e.mat]; if (M) { number(e.id, M.name + (e.n > 1 ? '×' + e.n : ''), 'drop', D.itemIcon(e.mat) ? D.itemIcon(e.mat) + (e.n > 1 ? '<b>×' + e.n + '</b>' : '') : null); fxAtUnit('pickups/collect-burst', e.id, 0.5, 1 / 24); } break; }   // 第54版: 魔物の素材。第58版: 名前は出さず絵だけ（まとめて結果の画面に出す）
      case 'note': if (e.kind === 'slack' && e.unit) fxAtUnit('status/sleep', e.unit, 2.1, 1 / 32); break;
      default: break;
    }
  }

  // ---------- 第44版: 向きの絵 ----------
  // 画面の上での向き: '' = いつもの斜め前（横） / f = 正面（こちらへ） / bd = 斜め後ろ / b = 後ろ（奥へ）。flip = 左向き
  function facing(u, rec, az, dt) {
    if (rec.px == null) { rec.px = u.x; rec.py = u.y; return null; }
    const mx = u.x - rec.px, my = u.y - rec.py;
    rec.px = u.x; rec.py = u.y;
    const d2 = mx * mx + my * my;
    if (rec.atkT > 0) { rec.fx = u.face || 1; rec.fy = 0; }            // 戦っている間は相手のほう（横）を向く
    else if (d2 > 1e-6 && d2 < 4) {
      const l = Math.sqrt(d2), k = Math.min(1, dt * 8);
      rec.fx = (rec.fx == null ? mx / l : rec.fx * (1 - k) + mx / l * k);
      rec.fy = (rec.fy == null ? my / l : rec.fy * (1 - k) + my / l * k);
    }
    if (rec.fx == null) return null;
    const ca = Math.cos(az), sa = Math.sin(az);
    const sx = rec.fx * ca - rec.fy * sa;          // 画面の右
    const sz = rec.fx * sa + rec.fy * ca;          // こちら（カメラ）へ
    const th = Math.atan2(sz, Math.abs(sx)) * 180 / Math.PI;
    const dir = th > 55 ? 'f' : th >= -12 ? '' : th >= -58 ? 'bd' : 'b';
    if (Math.abs(sx) > 0.15 || rec.flipD == null) rec.flipD = sx < 0;
    return { dir, flip: rec.flipD };
  }
  /** 第48版: 魔物の動きの絵（Gemini の絵にあるものだけ）。技・逃げる・突進・威嚇・飛びかかる・勝ち誇る・見回す */
  function enemyGesture(id, pose, t) { const r = units[id]; if (r && r.u.side === 'enemy' && r.u.alive && hasPose(r.u, pose)) r.gesture = { pose, t, t0: t }; }
  function enemyPose(u, rec, pose, dt) {
    if (rec.hitT > 0.1) return pose;
    if (!rec.aggro && u.target) { rec.aggro = true; if (!rec.gesture) enemyGesture(u.id, 'howl', 1.0); }         // 英雄を見つけた最初に威嚇
    if (u.boss && !rec.roared && u.hp < u.maxHp * 0.5) { rec.roared = true; enemyGesture(u.id, 'howl', 1.6); }    // ボスは HP が半分を切ると吠える
    if (rec.gesture && rec.gesture.t > 0) { rec.gesture.t -= dt; return rec.gesture.pose; }
    if (rec.castT > 0 && hasPose(u, 'cast')) return 'cast';
    if (u.moving && u.fleeT2 > 0 && hasPose(u, 'flee')) return 'flee';
    if (u.moving && rec.rushT > 0 && hasPose(u, 'rush')) return 'rush';
    if (!u.moving && !u.target && /^idle/.test(pose) && hasPose(u, 'idleB')) {                        // ときどき見回す
      rec.lookT = (rec.lookT == null ? 4 + Math.random() * 8 : rec.lookT) - dt;
      if (rec.lookT < 0) { if (rec.lookT < -1.2) rec.lookT = 7 + Math.random() * 8; else return 'idleB'; }
    }
    return pose;
  }
  /** 第51版: 8 コマの動き。攻撃は、待ち時間の終わりに構えてため（atk_0〜2）、当たった瞬間に振り下ろす（atk_3〜7・0.6 秒） */
  const SWING = [[0.04, 3], [0.24, 4], [0.36, 5], [0.48, 6], [0.6, 7]];
  //   第53版: 武器の種類ごとの組（盾・槍・弓・杖・短剣と籠手と素手）と、正面・後ろ・斜め後ろの 8 コマ。杖の組は術も攻撃の 8 コマで放つ
  const CAST = [[0.1, 1], [0.2, 2], [0.26, 3], [0.36, 4], [0.46, 5], [0.53, 6], [0.6, 7]];
  function animPose(u, rec, pose, dt) {
    const set = S.animSet ? S.animSet(u.heroId) : (S.hasAnim(u.heroId) ? 'blade' : null);
    const dm = /^(f|b|bd)(idle|walk)([0-9]?)$/.exec(pose);
    if (dm) {
      if (!S.hasDirAnim || !S.hasDirAnim(u.heroId)) return pose;
      if (dm[2] === 'walk' && u.running) return dm[1] + 'run_' + (Math.floor(t / 0.06 + u.uid * 3) % 8);   // 第75版: 駆けるときは小走り
      return dm[2] === 'walk' ? dm[1] + 'walk_' + (Math.floor(t / 0.08 + u.uid * 3) % 8) : dm[1] + 'idle_' + S.idleFrame(t + u.uid * 0.77);
    }
    if (!set) return pose;
    if (pose === 'cast' && set === 'magic' && rec.castT > 0) { const e = 0.6 - rec.castT, s = CAST.find(q => e < q[0]); return 'atk_' + (s ? s[1] : 7); }
    if (rec.swing != null) {
      rec.swing += dt;
      const s = SWING.find(q => rec.swing < q[0]);
      if (s) return 'atk_' + s[1];
      rec.swing = null;
    }
    if (!/^(idle|walk|atk)[0-9]$/.test(pose)) return pose;      // 正面・後ろ向き・術・座るなどは今までの絵
    if (u.action === 'attack' && u.atkT > 0 && u.atkT < 0.44) return 'atk_' + (u.atkT > 0.32 ? 0 : u.atkT > 0.24 ? 1 : 2);
    if (/^walk/.test(pose)) return u.running ? 'run_' + (Math.floor(t / 0.06 + u.uid * 3) % 8) : 'walk_' + (Math.floor(t / 0.08 + u.uid * 3) % 8);   // 第75版: 駆けるとき（敵へ向かう・突撃・逃げる・遅れを取り戻す）は小走り
    if (/^atk/.test(pose)) return 'idle_0';
    return 'idle_' + S.idleFrame(t + u.uid * 0.77);                    // 第105版: 吸いきった所と吐ききった所を長く
  }
  /** 第57版: 動きが 4 コマずつの魔物（Gemini の絵の新しい並び）。待機・歩く・攻撃・技・向きの歩き・特別な動き・崩れ落ちる */
  function enemyFrames(u, rec, pose) {
    if (!hasPose(u, 'walk_0')) return pose;
    const ph = ((u.uid || 0) * 0.37) % 1;
    if (!u.alive) { if (rec.deadT == null) rec.deadT = t; return t - rec.deadT < 0.4 && hasPose(u, 'fall_0') ? 'fall_0' : 'fallen'; }
    let m = /^(f|b|bd)?walk[0-9]$/.exec(pose);
    if (m) { const k = (m[1] || '') + 'walk_'; return hasPose(u, k + '0') ? k + (Math.floor(t * 8 + ph * 4) % 4) : pose; }
    if (u.wind && !(rec.hitT > 0.1)) {                                                 // 第92版: 構え。大技は術の構え（あれば）
      const n = u.wind.t > u.wind.dur * 0.5 ? '0' : '1';
      if (u.wind.heavy && hasPose(u, 'cast_0')) return 'cast_' + n;
      if (hasPose(u, 'atk_0')) return 'atk_' + n;
    }
    if (u.stunT > 0 && hasPose(u, 'hurt')) return 'hurt';
    if (/^idle[0-9]$/.test(pose)) {
      return hasPose(u, 'idle_0') ? 'idle_' + S.enemyIdleFrame(u.key, t, ph) : pose;                       // 第105版: 種類ごとの緩急
    }
    if (/^atk[01]$/.test(pose) && hasPose(u, 'atk_2')) return rec.atkT > 0.22 ? 'atk_2' : 'atk_3';                              // 当たる瞬間 → 振り抜いたあと
    if (pose === 'cast' && hasPose(u, 'cast_0')) { const e = 0.6 - rec.castT; return 'cast_' + (e < 0.1 ? 0 : e < 0.28 ? 1 : e < 0.45 ? 2 : 3); }
    if (/^(taunt|flee|leap|rush|howl)$/.test(pose) && hasPose(u, pose + '_0')) {
      if (pose === 'flee' || pose === 'rush') return pose + '_' + (Math.floor(t * 8 + ph * 4) % 2);
      const g = rec.gesture, done = g && g.t0 ? 1 - g.t / g.t0 : 1;                                                        // 前半は始まりのコマ、後半は大きな動き
      return pose + (done < 0.35 ? '_0' : '_1');
    }
    return pose;
  }
  function hasPose(u, pose) {
    if (u.side === 'hero') return S.isArt(u.heroId) && S.artPoses(u.heroId).indexOf(pose) >= 0;
    return !!(S.enemyHasPose && S.enemyHasPose(u.key, pose));
  }

  // ---------- 毎フレーム ----------
  // ---------- 第79版: パーティーに合わせたピント（HD-2D マップ工房の考え方）----------
  // 生きている英雄全員の足もとと頭が入るように、くっきり見える横帯を動かす。広げるときはすぐ、狭めるときはゆっくり（ちらつかない）
  const focus = { r: 0.5, band: 0.3, need: null, off: false };   // off: テストで前の固定の帯（真ん中・0.3）と比べる
  const FOCUS_MIN = 0.22, FOCUS_MAX = 0.42, FOCUS_PAD = 0.06;
  function updateFocus(dt) {
    if (!world.hasFocusBand()) return;
    focus.k = 1 - 0.85 * Math.max(0, Math.min(1, (world.cam.dist - 17) / 13)); world.setTiltScale(focus.k);   // 第84版: 引くほど（17 → 30）ぼかしを弱め、地形を見渡せるように
    if (focus.off) { world.setFocus(0.5, 0.3); return; }
    let lo = 2, hi = -1;
    const v = new THREE.Vector3();
    const heroes = ex.aliveHeroes();
    const foes = ex.enemies ? ex.enemies.filter(e => e.alive && !e.hidden && heroes.some(h => Math.abs(h.x - e.x) + Math.abs(h.y - e.y) <= 6)) : [];   // 戦っている近くの敵もぼかさない
    for (const h of heroes.concat(foes)) {
      const r = units[h.id]; if (!r) continue;
      const p = r.mesh.position;
      for (const yy of [p.y, p.y + (r.h || 1.6)]) { v.set(p.x, yy, p.z).project(world.camera); if (v.z > 1) continue; const sy = (v.y + 1) / 2; lo = Math.min(lo, sy); hi = Math.max(hi, sy); }
    }
    if (hi < lo) return;
    lo = Math.max(0, lo); hi = Math.min(1, hi);
    const wantR = Math.max(0.25, Math.min(0.75, (lo + hi) / 2));
    const wantB = Math.max(FOCUS_MIN, Math.min(FOCUS_MAX, Math.max(Math.abs(hi - wantR), Math.abs(wantR - lo)) + FOCUS_PAD));
    focus.need = { lo: +lo.toFixed(3), hi: +hi.toFixed(3), r: +wantR.toFixed(3), band: +wantB.toFixed(3) };
    focus.r += (wantR - focus.r) * (1 - Math.exp(-4 * dt));
    focus.band += (wantB - focus.band) * (1 - Math.exp((wantB > focus.band ? -12 : -1.0) * dt));
    world.setFocus(focus.r, focus.band);
  }
  // ---------- 第99版: 転送（js/transfer.js）。ひとりずつ少しずらして、消える・現れる ----------
  const TR_GAP = 0.13;
  let trUntil = 0;
  function transferStep(rec, tr, canvas, az, dt) {
    if (tr.done) { if (tr.out) hideUnit(rec); else rec.bar.visible = rec.barBg.visible = false; return; }
    if (!tr.fx) tr.fx = root.Transfer.make({ out: tr.out, scene: world.scene, mesh: rec.mesh, canvas, w: rec.w, h: rec.h, flip: rec.flipNow, crisp: W3.CRISP, low: quality === 'low', calm: calmed });
    tr.t += Math.min(dt, 0.05);
    const T = Math.max(0, tr.t), left = tr.fx.update(T, az, rec.mesh);
    if (tr.t >= 0 && !tr.lit) { tr.lit = true; const p = rec.mesh.position; if (tr.first) flash(p.x, p.y + 1.2, p.z, 0x5aaaff, 0.9, 1.4, 6); }
    rec.mesh.castShadow = left > 0.5;
    if (rec.shadow) { const m = rec.shadow.material; if (tr.sh == null) tr.sh = m.opacity; m.opacity = tr.sh * left; }
    if (rec.bar && (!tr.out || T > 0)) rec.bar.visible = rec.barBg.visible = false;
    if (rec.icon) rec.icon.visible = !(rec.bar && !rec.bar.visible);
    if (tr.t >= tr.fx.total) { tr.fx.dispose(); tr.done = true; if (tr.out) hideUnit(rec); else tr.landed = true; }
    if (tr.landed && list0().every(q => !q.tr || q.tr.out || q.tr.landed)) for (const q of list0()) if (q.tr && !q.tr.out) q.tr = null;       // 体力の棒は、全員がそろってから
  }
  const list0 = () => ex.heroes.map(h => units[h.id]).filter(Boolean);
  function hideUnit(rec) { rec.mesh.visible = false; for (const o of [rec.shadow, rec.bar, rec.barBg, rec.icon]) if (o) o.visible = false; }
  function transfer(out) {
    if (!ex || !world) return 0;
    const list = ex.aliveHeroes().map(h => units[h.id]).filter(Boolean);
    if (out && npcObj && npcObj.billboard && ex.npc.met && ex.npc.following && !ex.npc.hidden) list.push(npcObj);
    list.forEach((rec, i) => {
      if (rec.tr && rec.tr.fx) rec.tr.fx.dispose();
      rec.tr = { out, t: -i * TR_GAP, first: !i };
      rec.hitT = rec.atkT = rec.castT = 0; moveEnd(rec); rec.gesture = rec.bout = rec.blink = rec.shove = null; rec.stop = 0;
      if (!out) rec.mesh.userData.tr.uCut.value = 2;
    });
    const sec = list.length ? (out ? root.Transfer.TOTAL : root.Transfer.IN) + (list.length - 1) * TR_GAP : 0;
    if (out) for (const b of bubbles) b.t = Math.max(b.t, b.life - 0.4);          // 消える人の吹き出しも閉じる
    if (!out) trUntil = performance.now() + sec * 1000 + 2500;          // 描画が止まっていても、戦いは必ず始まる
    return sec;
  }
  function update(dt) {
    if (!ex) return;
    updateOver(dt); climbStep(dt); if (gateObj) gateObj.update(dt * Field.rate);
    if (freeze > 0) { freeze -= dt; dt *= 0.06; }
    t += dt;
    updateFocus(dt);
    updateWarns(dt); updateGhosts(dt);
    if (waterTex) waterTex.offset.x = (t * 0.06) % 1;
    if (Math.floor(t * 2) !== update.fogT) { update.fogT = Math.floor(t * 2); updateFog(false); }
    const az = world.cam.az;
    if (castleDef()) {        // 第50版: 城のくり抜き（カメラと見ている場所）
      const tg = world.cam.target, tx = tg.x + ex.map.w / 2, ty = tg.z + ex.map.h / 2;
      let fy = 99; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) fy = Math.min(fy, heightAt(tx + dx, ty + dy));
      castleCut.uCut.value.set(tg.x, fy, tg.z); castleCut.uCam.value.copy(world.camera.position);
    }
    fitFog();
    if (SC.WIND) SC.WIND.value = t;                 // 第38版: 草・花・木の葉が風で揺れる
    for (const a of ambient) a.update(dt, t, az, world);
    updateFlashes(dt);
    if (dt > 0) slowMs += (dt - slowMs) * 0.05;
    const all = ex.heroes.concat(ex.enemies);
    for (const u of all) {
      let rec = units[u.id];
      if (!rec) rec = makeUnit(u);
      if (rec.stop > 0) { rec.stop -= dt; continue; }        // 第96版: 決め手の一瞬
      const map = ex.map;
      // 第92版: 戦闘は 0.1 秒ごとに進むので、よける間（と直後）は、なめらかに追いかけて描く
      if (u.dash) rec.glide = 0.5; else rec.glide = (rec.glide || 0) - dt;
      let vx = u.x, vy = u.y;
      if (rec.glide > 0 && rec.vx != null && Math.hypot(u.x - rec.vx, u.y - rec.vy) < 2.5) { const k = 1 - Math.exp(-16 * dt); vx = rec.vx + (u.x - rec.vx) * k; vy = rec.vy + (u.y - rec.vy) * k; }
      const bl = blinkMove(u, rec, az, dt); if (bl) { vx = bl.x; vy = bl.y; }
      rec.vx = vx; rec.vy = vy;
      if (!rec.move) boutBegin(u, rec); const bt = moveStep(u, rec, az, dt) || airShift(rec) || assistStep(rec, dt * Field.rate) || boutStep(u, rec, az, dt); const p0 = toWorld(vx, vy, map); if (bt) { vx += bt.x; vy += bt.y; }
      const p = toWorld(vx, vy, map);
      const y = heightAt(vx, vy);
      const visible = u.side === 'hero' || (!u.hidden && ex.explored[Math.round(u.y) * map.w + Math.round(u.x)] === 1);   // 第40版: 待ち伏せ中は見えない
      rec.mesh.visible = rec.shadow.visible = visible || !u.alive;
      rec.hitT -= dt; rec.atkT -= dt; rec.castT = (rec.castT || 0) - dt; rec.rushT = (rec.rushT || 0) - dt;
      // ポーズ
      let pose = 'idle' + (Math.floor(t * 1.6 + (u.uid % 3)) % 2);
      if (!u.alive) pose = 'hurt';
      else if (rec.hitT > 0.1) pose = 'hurt';
      else if (rec.castT > 0 && (u.cls === 'mage' || u.cls === 'priest')) pose = 'cast';
      else if (rec.atkT > 0) pose = rec.atkT > 0.2 ? 'atk0' : 'atk1';
      else if (u.moving) pose = 'walk' + (Math.floor(t * 9 + u.uid) % 4);
      else if (u.action === 'slack') pose = 'idle1';
      if (isArt(u) && rec.gesture && rec.gesture.t > 0) { rec.gesture.t -= dt; if (u.alive && !(rec.hitT > 0.1)) pose = rec.gesture.pose; }
      if (isArtEnemy(u) && u.alive) pose = enemyPose(u, rec, pose, dt);
      if ((isArt(u) || isArtEnemy(u)) && !u.alive) pose = rec.air && !rec.air.down ? 'hurt' : 'fallen';
      let flip = (u.face || 1) * (Math.cos(az) >= 0 ? 1 : -1) < 0;
      // 第44版: 歩く向き（画面の上で）に合わせて、正面・後ろ・斜め後ろの絵にする
      const dv = facing(u, rec, az, dt);
      if (dv && u.alive && !(rec.hitT > 0.1) && !(rec.atkT > -1.2) && !(rec.castT > 0) && !(rec.gesture && rec.gesture.t > 0) && /^(walk|idle)/.test(pose)) {
        const np = dv.dir ? (/^walk/.test(pose) ? dv.dir + pose : dv.dir + 'idle') : pose;
        if (!dv.dir || hasPose(u, np)) { pose = np; flip = dv.flip; }
      }
      if (isArtEnemy(u)) pose = enemyFrames(u, rec, pose);
      // 第51版: なめらかな動きのある英雄は、待機・歩き・攻撃を 8 コマで（第53版: 武器の種類ごと・向きの絵も）
      if (u.side === 'hero' && u.alive && S.hasAnim && (S.hasAnim(u.heroId) || (S.hasDirAnim && S.hasDirAnim(u.heroId))) && !(rec.hitT > 0.1) && !(rec.gesture && rec.gesture.t > 0)) pose = animPose(u, rec, pose, dt);
      const sv = stance(u, rec, pose, flip, az, dt); boutPose(u, rec, sv, az, dt); movePose(u, rec, sv); if (/^(walk|run)_/.test(sv.pose) && u.side === 'hero' && S.hasMove && S.animSet(u.heroId) === 'blade' && S.hasMove(u.heroId, 'walk')) sv.pose = 't' + sv.pose; pose = sv.pose;     // 第102版: 塔の中では剣をしまわず、下げて持って移動する
      flip = sv.flip;     // 第92版
      if (u.side === 'enemy' && u.alive && !(rec.hitT > 0.1)) {        // 第97版: 位置を変えているあいだの足・盾の構え
        if (u.dash) pose = hasPose(u, 'leap_1') && u.dash.kind ? 'leap_1' : hasPose(u, 'walk_0') ? 'walk_' + (Math.floor(t * 13) % 4) : 'walk' + (Math.floor(t * 13) % 4);
        else if (u.wardT > 0 && !u.wind && !(u.stunT > 0) && !(rec.atkT > 0)) pose = hasPose(u, 'atk_0') ? 'atk_0' : 'atk0';
        rec.pose = pose;
      }
      if (u.fadeT > 0 || (u.shadow && !rec.move)) rec.mesh.visible = false;                         // 消えている
      if (rec.bout && rec.bout.T >= 4 && rec.bout.go && !strained()) rec.mesh.visible = false;          // 第96版: いちばん速い段は、移動中の姿が見えない
      if (rec.tr) { if (!rec.tr.fx) { rec.tr.pose = pose; rec.tr.flip = flip; } pose = rec.tr.pose; flip = rec.tr.flip; rec.mesh.scale.set(1, 1, 1); rec.lean = rec.hop = rec.ox = rec.oz = 0; }     // 第99版: 転送のあいだは姿を止める
      rec.pose = pose; rec.flipNow = flip; rec.still = rec.bout || rec.move ? { x: p0.x, z: p0.z } : null;     // 打ち合いで動き回っても、HP の棒・印・吹き出し・数字は元の場所に
      if (rec.move && rec.move.want) { rec.move.want = false; comboGhost(u, rec); }
      const uc = unitCanvas(u, pose); W3.setBillboardCanvas(rec.mesh, uc, u.side === 'enemy' && !isArtEnemy(u) ? !flip : flip);
      if (uc.fit) { rec.mesh.scale.x *= uc.fit; rec.mesh.scale.y *= uc.fit; }
      if (rec.mesh.userData.halo) rec.mesh.userData.halo.material.uniforms.map.value = rec.mesh.material.map;
      if (u.alive) {
        rec.mesh.position.set(p.x + rec.ox, y + (rec.hitT > 0 ? 0.04 : 0) + rec.hop, p.z + rec.oz);
        if (rec.shove) {                                     // 押されるのは速く、戻るのはゆっくり
          const s = rec.shove; s.t += dt; const q = s.t / s.dur, k = q >= 1 ? 0 : q < 0.25 ? Math.sin(q / 0.25 * Math.PI / 2) : Math.pow(1 - (q - 0.25) / 0.75, 1.5);
          rec.mesh.position.x += s.x * k; rec.mesh.position.z += s.z * k;
          if (q >= 1) rec.shove = null;
        }
        rec.mesh.rotation.set(0, az, -rec.lean); if (rec.air || (rec.move && rec.move.combo)) spinMid(rec, rec.lean, az);
        rec.mesh.material.color.setRGB(1, rec.hitT > 0.1 ? 0.55 : 1, rec.hitT > 0.1 ? 0.55 : 1);
        if (u.wind && u.wind.heavy) { const g = 0.62 + 0.2 * Math.sin(t * 16); rec.mesh.material.color.setRGB(1.15, g, g * 0.9); }   // 第92版: 大技の構えは赤く脈打つ
        else if (u.stunT > 0 && u.side === 'enemy') rec.mesh.material.color.setRGB(0.72, 0.76, 0.95);
      } else if (isArt(u) || isArtEnemy(u)) {
        // 手作りの英雄は、倒れた姿の絵で横たわる。第24版: 立体の敵も倒れた姿で横たわり、ゆっくり消える
        rec.mesh.position.set(p.x, y + (rec.air ? rec.air.y : 0), p.z);
        rec.mesh.rotation.set(0, az, rec.air ? -rec.air.r : 0); if (rec.air) spinMid(rec, rec.air.r, az);
        rec.mesh.material.color.setRGB(0.6, 0.6, 0.66);
      } else {
        // 倒れる
        rec.downT = Math.min(1, (rec.downT || 0) + dt * 2);
        rec.mesh.position.set(p.x, y + 0.05, p.z);
        rec.mesh.rotation.set(-Math.PI / 2 * rec.downT, az, 0, 'YXZ');
        rec.mesh.material.color.setRGB(0.45, 0.45, 0.5);
      }
      // 第49版: 倒れた魔物は、横たわってから 1 秒かけて消える（前は薄く残り、ふちの光も残っていた）
      if (!u.alive && u.side === 'enemy') {
        rec.goneT = (rec.goneT || 0) + dt;
        const fade = Math.max(0, Math.min(1, 1 - (rec.goneT - 1.2) / 1.0));
        rec.mesh.material.transparent = true; rec.mesh.material.opacity = fade;
        const halo = rec.mesh.userData.halo;
        if (halo) { if (halo.userData.op0 == null) halo.userData.op0 = halo.material.uniforms.opacity.value; halo.material.uniforms.opacity.value = halo.userData.op0 * fade; halo.visible = fade > 0.05; }
        rec.shadow.material.opacity = (rec.shadow.userData.op0 == null ? (rec.shadow.userData.op0 = rec.shadow.material.opacity) : rec.shadow.userData.op0) * fade;
        if (fade <= 0) rec.mesh.visible = rec.shadow.visible = false;
      }
      const up = u.side === 'enemy' && u.alive && rec.hop > 0.3 ? Math.min(1, rec.hop / 1.2) : 0;          // 第93版: 跳んだ敵の影は、赤い床の上に濃く残す
      rec.shadow.position.set(p.x, y + (up ? 0.1 : 0.02), p.z); rec.shadow.renderOrder = up ? 7 : 0; rec.shadow.scale.setScalar(1 + 0.4 * up);
      if (u.alive && u.side === 'enemy') { const m = rec.shadow.material; if (rec.op1 == null) rec.op1 = m.opacity; m.opacity = rec.op1 + (1 - rec.op1) * up; }
      if (rec.mesh.userData.halo && u.side === 'enemy') { const hu = rec.mesh.userData.halo.material.uniforms, on = u.alive && ((u.wind && u.wind.heavy) || u.rushW > 0); if (!rec.halo0) rec.halo0 = { c: hu.color.value.clone(), o: hu.opacity.value }; if (on) { hu.color.value.setRGB(1, 0.32, 0.16); hu.opacity.value = 1; } else if (rec.haloOn) { hu.color.value.copy(rec.halo0.c); hu.opacity.value = rec.halo0.o; } rec.haloOn = on; }
      if (climb) climbPlace(u, rec);
      if (gateObj) gateObj.place(u, rec, az);
      rec.shadow.material.color.set(picked === u.id ? 0xffe27a : 0xffffff);
      // HP バー
      const under = !!(rec.move && rec.move.sink > 0.5); if (u.fadeT > 0 || under) rec.shadow.visible = false;
      const show = !!(!climbRole(u) && u.alive && visible && !rec.air && !(rec.move && rec.move.combo) && !(u.fadeT > 0) && !under && (u.side === 'hero' || u.hp < u.maxHp || u.boss || u.elite || u.thief));   // 第57版: !! を付ける（undefined だと three.js は「見える」と扱い、地図のまん中にオレンジの四角が出ていた）
      rec.bar.visible = rec.barBg.visible = show;
      if (show) {
        const bw = u.boss ? 1.6 : u.elite ? 1.3 : 0.9, hy = y + rec.h + 0.25;
        const off = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)).multiplyScalar(-bw / 2);
        rec.barBg.position.set(p0.x + off.x, hy, p0.z + off.z); rec.barBg.scale.set(bw, 0.1, 1);
        const r = Math.max(0, u.hp / u.maxHp);
        rec.bar.position.copy(rec.barBg.position); rec.bar.scale.set(bw * r, 0.07, 1);
        rec.bar.material.color.set(u.side === 'hero' ? (r < 0.25 ? 0xf0575a : r < 0.5 ? 0xf0b13c : 0x4cd486) : (u.shield > 0 ? 0xb08aff : u.elite || u.thief ? 0xffb020 : 0xe0603a));
      }
      // 頭の上のアイコン
      const lead = ex.leader();
      const ik = !u.alive ? '' : u.side !== 'hero' ? '' : u.action === 'slack' ? 'slack' : u.action === 'flee' ? 'flee' : u.fear > 0 ? 'fear' : u.bleed > 0 ? 'bleed' : u.order ? 'order' : (lead && lead.id === u.id && ex.heroes.length > 1) ? 'lead' : '';
      setIcon(rec, climbRole(u) ? '' : ik);
      if (rec.icon) rec.icon.position.set(p0.x, y + rec.h + 0.65, p0.z);
      if (rec.tr) transferStep(rec, rec.tr, uc, az, dt);
      // 選んで狙う敵を光らせる
      if (targeting && u.side === 'enemy' && u.alive) rec.mesh.material.color.setRGB(1, 0.9 + Math.sin(t * 8) * 0.1, 0.4);
    }
    // NPC・遺物・出口
    if (npcObj) {
      const n = ex.npc;
      const p = toWorld(n.x, n.y, ex.map);
      npcObj.obj.position.set(p.x, heightAt(n.x, n.y), p.z);
      if (npcObj.billboard) { npcObj.obj.rotation.y = az; W3.setBillboardCanvas(npcObj.obj, S.lookCanvas('npc', NPC_LOOK, n.following && ex.aliveHeroes()[0] && Math.hypot(n.x - ex.aliveHeroes()[0].x, n.y - ex.aliveHeroes()[0].y) > 1.5 ? 'walk' + (Math.floor(t * 8) % 4) : 'idle0'), false); }
      const seen = ex.explored[Math.round(n.y) * ex.map.w + Math.round(n.x)] === 1;
      npcObj.obj.visible = seen && !n.hidden;
      npcObj.icon.visible = seen && !n.met && !n.hidden;
      npcObj.icon.position.set(p.x, 2.5 + Math.sin(t * 3) * 0.08, p.z);
      if (npcObj.tr) { npcObj.mesh = npcObj.obj; npcObj.w = 1; npcObj.h = 2; npcObj.flipNow = false; transferStep(npcObj, npcObj.tr, npcObj.obj.material.map.image, az, dt); }
    }
    for (const r of relicObjs) {
      r.mesh.visible = !r.r.taken && ex.explored[Math.round(r.r.y) * ex.map.w + Math.round(r.r.x)] === 1;
      if (r.cache) continue;
      r.mesh.rotation.y += dt * 2; r.mesh.position.y = 0.7 + Math.sin(t * 2) * 0.1;
    }
    for (const o of spotObjs) {
      const sp = o.sp, p = toWorld(sp.x, sp.y, ex.map);
      const seen = ex.explored[sp.y * ex.map.w + sp.x] === 1;
      if (sp.done) o.fade = Math.max(0, o.fade - dt * (sp.kind === 'captive' ? 1.2 : 0.6));
      o.group.visible = seen && (sp.kind === 'altar' || o.fade > 0);
      o.icon.visible = seen && !sp.done;
      o.icon.position.set(p.x, (sp.kind === 'captive' ? 2.4 : 2.1) + Math.sin(t * 3 + sp.id) * 0.08, p.z);
      if (o.mesh) { o.mesh.rotation.y = az; o.mesh.material.transparent = true; o.mesh.material.opacity = o.fade; }
      if (o.rune) {
        const k = sp.done ? 1 : Math.min(1, sp.prog / 5);
        o.rune.material.color.setRGB(0.6 + 0.4 * k, 0.23 + 0.7 * k, 1);
        o.rune.rotation.y += dt * (1.5 + k * 3); o.rune.position.y = 1.45 + Math.sin(t * 2 + sp.id) * 0.08;
        o.group.userData.pool.material.color.setRGB(0.35 + 0.5 * k, 0.1 + 0.75 * k, 0.55 + 0.4 * k);
        o.group.userData.pool.material.opacity = sp.done ? 0.2 : 0.35;
      }
    }
    for (const o of clueObjs) {
      const c = o.c;
      const seen = c.seen || ex.explored[c.y * ex.map.w + c.x] === 1;
      if (o.obj) o.obj.visible = seen;
      if (o.icon) {
        o.icon.visible = seen && !c.found;
        const p = toWorld(c.x, c.y, ex.map);
        o.icon.position.set(p.x, 1.5 + Math.sin(t * 3 + c.id) * 0.08, p.z);
      }
      if (c.npc && npcObj) npcObj.icon.visible = npcObj.icon.visible && !c.found;
    }
    if (exitObj) {
      const m = ex.mission;
      exitObj.update(t, m.revealed && !m.exitOpen && ex.explored[ex.map.exit.y * ex.map.w + ex.map.exit.x] === 1);
    }
    if (fortObj) updateFort(dt, az);
    for (const p of outpostObjs) p.update(dt, t, az, ex.explored[p.o.y * ex.map.w + p.o.x] === 1, !!(ex.raid && ex.raid.o === p.o) || !!(ex.defense && ex.defense.started && !ex.defense.done && ex.defense.o === p.o));
    for (const c of campObjs) { c.group.visible = !c.camp.cleared && ex.explored[c.camp.y * ex.map.w + c.camp.x] === 1; c.flag.rotation.y = Math.sin(t * 2 + c.camp.id) * 0.3; }
    // 第71版: 飛んでいく矢と魔法・遅れて出す当たり
    frameNo++;
    updateShots(dt, az);
    if (root.TechFX) TechFX.update(dt);
    updateTimers(dt);
    // エフェクト
    for (const f of fxList.slice()) {
      f.update(dt);
      f.mesh.rotation.y = az;
      f.age = (f.age || 0) + dt;
      // 第62版: 繰り返す効果（怒り・祝福・眠り・聖なる盾）も、出口の渦（keep）のほかは 1.6 秒で消す。前は消えずに、出た場所にずっと残っていた
      if (f.done() || (!f.keep && f.age > (f.loop ? 1.6 : 2.5))) { world.scene.remove(f.mesh); f.dispose(); fxList.splice(fxList.indexOf(f), 1); }
    }
    // 数字
    for (const n of numbers.slice()) {
      n.t += dt;
      const rec = units[n.id];
      if (!rec || n.t > 1) { n.el.remove(); numbers.splice(numbers.indexOf(n), 1); continue; }
      const p = rec.mesh.position.clone(); if (rec.still) { p.x = rec.still.x; p.z = rec.still.z; } p.y += rec.h * (n.up || 0.85) + n.t * 0.6;
      const s = world.toScreen(p);
      const r = container.getBoundingClientRect();
      n.el.style.transform = `translate(${s.x - r.left + n.dx}px, ${s.y - r.top}px) translate(-50%, -50%)`;
      n.el.style.opacity = String(1 - n.t * n.t);
    }
    // 吹き出しを頭の上に
    const crect = container.getBoundingClientRect();
    const camBar = incants.length ? document.querySelector('.x-cam') : null, side = camBar && camBar.offsetWidth && camBar.offsetWidth < 90 ? camBar.offsetWidth + 6 : 0;      // 右のボタンの列にかからないようにする
    const laid = [];                                          // 第113版: 何人かが同時に唱えるとき、文字が重ならないように上へ積む
    for (const b of incants.slice()) {
      b.t += dt; const rec = units[b.id];
      if (!rec || !rec.u.alive || b.t > b.life || (!rec.u.chant && b.t < b.life - 0.7)) { b.I.el.remove(); incants.splice(incants.indexOf(b), 1); continue; }
      const p = rec.mesh.position.clone(); p.y += rec.h + 0.42; const sp = world.toScreen(p);
      const w = b.I.w, hh = b.I.h * 0.62, x = Math.max(w / 2 - 4, Math.min(crect.width - w / 2 - side, sp.x - crect.left)); let y = sp.y - crect.top;
      for (let n = 0, hit = true; hit && n < 5; n++) { hit = false; for (const q of laid) { const g = Math.max(q.hh, hh); if (Math.abs(q.x - x) < (q.w + w) / 2 - 12 && Math.abs(q.y - y) < g - 0.5) { y = q.y - g; hit = true; } } }
      laid.push({ x, y, w, hh });
      b.I.el.style.transform = 'translate(' + x + 'px, ' + y + 'px) translate(-50%, -100%)';
      b.I.draw(b.t);
    }
    for (const b of bubbles.slice()) {
      b.t += dt;
      const rec = units[b.id];
      if (!rec || b.t > b.life) { b.el.remove(); bubbles.splice(bubbles.indexOf(b), 1); continue; }
      const p = rec.mesh.position.clone(); if (rec.still) { p.x = rec.still.x; p.z = rec.still.z; } p.y += rec.h + 0.55;
      const sp = world.toScreen(p);
      b.el.style.transform = `translate(${sp.x - crect.left}px, ${sp.y - crect.top}px) translate(-50%, -100%)`;
      b.el.style.opacity = String(Math.min(1, b.t * 4, (b.life - b.t) * 2));
    }
    // カメラ: いつもは生きている英雄の真ん中を追う
    if (followAll && !world.cam.follow) world.cam.follow = () => center();
    if (movePreview) movePreview.material.opacity = 0.5 + Math.sin(t * 6) * 0.3;
  }

  function center() {
    let hs = ex.aliveHeroes();
    if (!hs.length) return world.cam.target.clone();
    if (ex.plan === 'split' || ex.plan === 'scout') { const L = ex.leader(), A = hs.filter(h => ex.groupLeader(h) === L); if (A.length) hs = A; }      // 第118版: 分かれているあいだは、リーダーの組を映す（真ん中を映すと、だれも映らないことがあった）
    let x = 0, y = 0;
    for (const h of hs) { x += h.x; y += h.y; }
    if (climb && ledgeObj) { const p = ledgeAt(ex.map.cliffs ? .1 : .6, ex.map.cliffs ? 1.9 : 1.5); return new THREE.Vector3(p.x, p.y, p.z); }      // 第116版: 登っているあいだは、崖を映す
    const c = toWorld(x / hs.length, y / hs.length, ex.map); if (ex.map.cliffs) c.y = hs.reduce((a, h) => a + heightAt(h.x, h.y), 0) / hs.length;      // 協力の階: 足もとの高さを追う
    return c;
  }

  function onTap(ev) {
    if (!ex) return;
    const meshes = Object.values(units).filter(r => r.u.alive && r.mesh.visible).map(r => r.mesh);
    const hit = ev.pick(meshes)[0];
    if (hit && hit.object.userData.uid) { opts.onTapUnit && opts.onTapUnit(hit.object.userData.uid); return; }
    if (ledgeObj && ex.ledge && ex.ledge === ledgeObj.L && ex.ledge.seen && !ex.ledge.open && ev.pick(ledgeObj.hits)[0]) { opts.onTapLedge && opts.onTapLedge(); return; }      // 第116版: 崖をタップ → 登る指示
    { const q = gateObj && ev.pick(gateObj.hits.filter(m => { for (let o = m; o; o = o.parent) if (!o.visible) return false; return true; }))[0]; if (q && opts.onTapGate && opts.onTapGate(q.object.userData.gate)) return; }      // 第118版: 石板・扉をタップ → 指示
    const g = ev.ground();
    if (!g) return;
    const tx = Math.round(g.x + ex.map.w / 2), ty = Math.round(g.z + ex.map.h / 2);
    opts.onTapGround && opts.onTapGround(tx, ty);
  }

  // ---------- 第36版: 見え方は 3D（斜め上からの固定カメラ・90° ずつ回す・ミニチュア風のぼかし・色味）。画質は 低・中・高 ----------
  const QUALITY_KEY = 'seikan-tower-quality';
  const QUALITY = {
    low:  { pixelRatio: 1,   shadowRes: 1024, softShadows: false, bloom: 0,    tilt: false, shadows: false },   // 第73版: 低は影を描かない（足もとの丸い影は残る）
    mid:  { pixelRatio: 1.5, shadowRes: 1024, softShadows: true,  bloom: 0.45, tilt: true, tiltAmount: 3 },   // 第45版: ぼかしは弱く（くっきり見せる）
    high: { pixelRatio: 2,   shadowRes: 2048, softShadows: true,  bloom: 0.5,  tilt: true, tiltAmount: 3.5 },
  };
  const QUALITY_NAME = { low: '低', mid: '中', high: '高' };
  // 第73版: まだ選んでいなければ、スマホ（指で触る画面）は「低」、PC は「中」から
  const QUALITY_DEF = root.matchMedia && root.matchMedia('(pointer: coarse)').matches ? 'low' : 'mid';
  let quality = (() => { try { const q = root.localStorage.getItem(QUALITY_KEY); return QUALITY[q] ? q : QUALITY_DEF; } catch (e) { return QUALITY_DEF; } })();
  let running = false;
  const isTown = () => !!(ex && ex.castle && ex.castle.town);
  const homeDist = () => (isTown() ? 27 : 17);          // 第45版: 少し引いて上から見下ろす（14 → 17・角度 0.8 → 0.68）。第57版: 町は全体が見えるよう、もっと引く
  function makeWorld() {
    world = W3.createWorld(container, Object.assign({ dist: 17, az: Math.PI / 4, pol: 0.9, fov: 30, minDist: 7, maxDist: 30, shadowSize: 16, shadowFollow: true,
      pixel: false, grade: true, tiltCenter: 0.5, tiltBand: 0.3, bounds: 30, keepFollow: true, followResume: 3000, onTap }, QUALITY[quality]));
    world.onFrame = (dt) => update(world.hold ? 0 : dt);      // 第93版: WARNING の間は、カメラだけ動いて時間は止まる
    if (root.TechFX) TechFX.setScene(world.scene, W3.CRISP);
    if (layer) container.appendChild(layer);          // 数字の層をいちばん上に
  }
  /** 区域ごとの光と色味（太陽は低めにして影を長く） */
  function setLook(kind) {
    if (kind === 'meadow') { world.setSunDir(-0.62, 0.52, 0.5); world.setGrade({ saturation: 1.1, contrast: 1.06, tint: [1.05, 1.0, 0.9], lift: [0.03, 0.02, 0.0], vignette: 0.32 }); }
    else if (kind === 'frost') { world.setSunDir(0.45, 0.7, -0.4); world.setGrade({ saturation: 1.08, contrast: 1.1, tint: [0.98, 1.0, 1.04], lift: [0.01, 0.014, 0.028], vignette: 0.55 }); }
    else if (kind === 'necro') { world.setSunDir(0.5, 0.62, -0.45); world.setGrade({ saturation: 0.95, contrast: 1.08, tint: [0.97, 0.98, 1.06], lift: [0.03, 0.026, 0.055], vignette: 0.48 }); }
    else { world.setSunDir(-0.55, 0.6, 0.45); world.setGrade({ saturation: 1.04, contrast: 1.05, tint: [1.02, 1.0, 0.96], lift: [0.015, 0.01, 0.01], vignette: 0.4 }); }
  }
  /** 2D 風のときは、カメラが遠く（300）にあるので、霧の距離をそれに合わせる */
  function fitFog() {
    const fog = world.scene.fog;
    if (!world.ortho && fog && fog.base) { const x = Math.max(0, world.cam.dist * (world.cam.aspectK || 1) - 17); fog.near = fog.base.near + x; fog.far = fog.base.far + x; return; }
    if (!world.ortho || !fog) return;
    const d = world.cam.dist;
    world.scene.fog.near = 300 + d * 0.2; world.scene.fog.far = 300 + d * 2.2;
  }

  const Field = {
    recOf(id) { return units[id]; },      // テスト用
    frozen: () => freeze > 0,
    rate: 1,                 // 第96版: 戦いの進む速さ（打ち合いの長さを合わせる）
    placing: null,           // 第62版: 柵・罠を置く場所を選んでいるとき（置ける場所を濃く出す）
    mount(el, options) {
      opts = options || {};
      if (root.SlashFX && root.SlashFX.style() !== 'old') root.SlashFX.preload();
      if (world && container === el) return;
      container = el;
      layer = document.createElement('div');
      layer.className = 'num-layer';
      el.appendChild(layer);
      makeWorld();
    },
    quality() { return quality; },
    qualityName(q) { return QUALITY_NAME[q || quality]; },
    /** 画質を変える（作り直して、今の階を描き直す） */
    setQuality(q) {
      quality = QUALITY[q] ? q : 'mid';
      try { root.localStorage.setItem(QUALITY_KEY, quality); } catch (e) { /* 保存できなくても続ける */ }
      if (!world) return quality;
      const cur = ex, wasRunning = running;
      if (cur) clear();
      world.dispose();
      makeWorld();
      if (cur) { ex = null; Field.load(cur); }
      world.resize();
      if (wasRunning) world.start();
      return quality;
    },
    load(expedition) {
      clear();
      ex = expedition;
      world.setHeat(quality === 'low' ? 0 : 1);   // 第78版: 火の熱のゆらぎ（低の画質では止める）
      followAll = true; picked = null; targeting = false;
      lastExplored = -1;
      const M = ex.map, P = (M.props || []).map(i => [i, M.tiles[i]]); M.noDeco = root.GateFX && (M.gates || ex.short) ? root.GateFX.clearTiles(M, ex.short) : null;      // 第118版: 扉・石像の足もとにも床を敷く
      for (const [i] of P) M.tiles[i] = T.FLOOR;
      buildTerrain();
      for (const [i, v] of P) M.tiles[i] = v;
      makeFlashes();
      buildProps();
      for (const u of ex.heroes.concat(ex.enemies)) makeUnit(u);
      world.cam.target.copy(center());
      world.cam.follow = () => center();
      world.cam.maxDist = isTown() ? 44 : 30;   // 第57版: 町は町ぜんたいが見えるまで引ける
      world.setDist(homeDist()); world.cam.home.dist = homeDist();
      world.cam.bounds = Math.max(30, Math.max(ex.map.w, ex.map.h) * 0.72);
      onEvent.saidEnemy = false;
      setTimeout(() => { if (ex && ex.leader()) say(ex.leader().id, 'start', true); }, 2300);
      world.resize();
    },
    /** 戦いの出来事を演出に変える */
    events(list) { for (const e of list) onEvent(e); },
    /** 第92版: 見えている大技の予告があるか */
    alertUnits(list) { for (const u of list) fxAtUnit('ui/exclamation', u.id, 1.9, 1 / 30); },
    dangerSeen() { return warns.some(w => !w.out && w.mesh.visible); },
    say(uid, key) { return say(uid, key, true); },
    bubbleCount() { return bubbles.length; },
    /** 試験用: その英雄・魔物の今のポーズ */
    poseOf(uid) { return units[uid] ? units[uid].pose : null; },
    start() { running = true; if (world) world.start(); },
    stop() { running = false; if (world) world.stop(); },
    resize() { if (world) world.resize(); },
    setTargeting(on) { targeting = !!on; },
    setPicked(uid) { picked = uid; },
    follow(uid) {
      followAll = !uid;
      world.cam.pauseUntil = 0; world.cam.targetGoal = null;           // すぐに追いかける
      if (!uid) { world.cam.follow = () => center(); world.cam.distGoal = world.cam.home.dist; return; }
      world.cam.follow = () => { const u = ex.unitById(uid); return u ? toWorld(u.x, u.y, ex.map) : center(); };
    },
    /** 第99版: 転送で来る・去る。返り値はかかる秒数 */
    transferIn() { return transfer(false); },
    transferOut() { if (!followAll) Field.follow(null); if (world) world.hold = false; return transfer(true); },
    transferring() { return performance.now() < trUntil && Object.values(units).some(r => r.tr && !r.tr.out); },
    /** 第93版: 塔の中の時間を止める・動かす（カメラは動く） */
    hold(on) { if (world) world.hold = !!on; },
    /** 第93版: その敵に短く寄って、元の画角へ戻る。途中で指で動かしたら、そのまま任せる */
    spotlight(uid, ms) {
      const rec = units[uid], u = rec && rec.u, c = world && world.cam;
      if (!u || !c || u.hidden || ex.explored[Math.round(u.y) * ex.map.w + Math.round(u.x)] !== 1) return false;
      const now = performance.now(), was = { t: c.target.clone(), dist: c.distGoal, free: c.pauseUntil > now ? c.pauseUntil + ms : 0 };
      const near = Math.max(c.minDist, Math.min(c.distGoal, u.boss ? 11 : 9)), goal = toWorld(u.x, u.y, ex.map), hold = now + ms + 400;
      goal.y = heightAt(u.x, u.y) + (u.boss ? 1 : 0.6);
      c.targetGoal = goal; c.distGoal = near; c.pauseUntil = hold;
      const my = world;
      setTimeout(() => {
        if (world !== my || c.pauseUntil !== hold) return;          // 指で動かした・別の英雄を追いかけた
        if (c.distGoal === near) c.distGoal = was.dist;
        c.targetGoal = was.free ? was.t : null; c.pauseUntil = was.free;
      }, ms);
      return true;
    },
    showMoveTarget(tx, ty) {
      if (movePreview) world.scene.remove(movePreview);
      movePreview = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.45, 16), new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, side: THREE.DoubleSide }));
      movePreview.rotation.x = -Math.PI / 2;
      const p = toWorld(tx, ty, ex.map);
      movePreview.position.set(p.x, heightAt(tx, ty) + 0.05, p.z);
      world.scene.add(movePreview);
      setTimeout(() => { if (movePreview) { world.scene.remove(movePreview); movePreview = null; } }, 1600);
    },
    rotate(d) { if (world) world.rotate(Math.sign(d) * Math.PI / 2); },          // 第36版: 90° ずつ
    /** 視点の状態（テスト用） */
    poses() { return Object.values(units).map(r => ({ id: r.u.id, side: r.u.side, pose: r.pose, flip: r.flipNow })); },   // 第44版: 確認用
    setFocusOff(v) { focus.off = !!v; },
    focusInfo() { return { r: +focus.r.toFixed(3), band: +focus.band.toFixed(3), need: focus.need, k: focus.k, on: !!(world && world.hasFocusBand()) }; },
    camInfo() { if (!world) return null; const c = world.cam; return { dist: c.dist, distGoal: c.distGoal, az: c.az, azGoal: c.azGoal, pol: c.pol, follow: !!c.follow, x: c.target.x, z: c.target.z }; },
    zoom(f) { if (world) world.zoom(f); },
    /** 小さな地図（見た場所・英雄・見えている敵・出口・巣・手掛かり） */
    drawMap(cv) {
      if (!ex || !cv) return;
      const map = ex.map, W = map.w, Hh = map.h, K = 3;
      // 第34版: 大地図は、英雄たちのまわり 48 マスだけを映す
      const V = W > 60 ? 48 : 0;
      let ox = 0, oy = 0;
      if (V) {
        const hs = ex.aliveHeroes(), c = hs.length ? hs.reduce((a, h) => ({ x: a.x + h.x / hs.length, y: a.y + h.y / hs.length }), { x: 0, y: 0 }) : map.start;
        ox = Math.max(0, Math.min(W - V, Math.round(c.x - V / 2))); oy = Math.max(0, Math.min(Hh - V, Math.round(c.y - V / 2)));
      }
      const VW = V || W, VH = V || Hh;
      if (cv.width !== VW * K || cv.height !== VH * K) { cv.width = VW * K; cv.height = VH * K; }
      const g = cv.getContext('2d');
      g.clearRect(0, 0, cv.width, cv.height);
      const meadow = isMeadow(map);
      const st = stageTheme && stageTheme.atlas;
      const pc = (o) => o.pal ? o.pal[1] || o.pal[0] : o.base;
      const col = st ? { [T.FLOOR]: pc(st.floor), [T.BUSH]: pc(st.floor2), [T.HIGH]: pc(st.slab), [T.WATER]: st.liquid.base, [T.WALL]: '#' + new THREE.Color(stageTheme.light.bg).multiplyScalar(0.7).getHexString() } : { [T.FLOOR]: meadow ? '#5d8f40' : '#7a7686', [T.BUSH]: meadow ? '#3c6c2c' : '#4a7a4a', [T.HIGH]: meadow ? '#9aa86a' : '#9a96a6', [T.WATER]: '#3a7ab8', [T.WALL]: meadow ? '#1e3a1a' : '#2a2632' };
      for (let y = oy; y < oy + VH; y++) for (let x = ox; x < ox + VW; x++) {
        const i = y * W + x;
        if (!ex.explored[i]) continue;
        g.fillStyle = map.ice && map.ice[i] && st ? st.liquid.light : map.prop && map.prop[i] && st ? pc(st.wall.pal ? st.wall : { base: st.wall.top }) : col[map.tiles[i]] || '#555';
        g.fillRect((x - ox) * K, (y - oy) * K, K, K);
        if (map.cliffs && map.lv[i] < 12) { g.fillStyle = map.lv[i] ? 'rgba(0,0,0,.28)' : 'rgba(0,0,0,.5)'; g.fillRect((x - ox) * K, (y - oy) * K, K, K); }      // 低い段ほど暗く
      }
      if (map.cliffs) for (const c of map.cliffs) if (c.seen) { g.fillStyle = '#d8b88a'; for (let s = -1; s <= 1; s++) g.fillRect((c.x + c.ny * s - c.nx - ox) * K, (c.y + c.nx * s - c.ny - oy) * K, K, K); }
      for (const G of map.gates || []) { const c = G.k === 'moon' ? '#6ab8ff' : '#ffb04a'; if (G.seen) { g.fillStyle = c; g.globalAlpha = G.open ? 0.45 : 1; for (const i of G.tiles) g.fillRect((i % W - ox) * K, (((i / W) | 0) - oy) * K, K, K); g.globalAlpha = 1; } for (const p of G.plates) if (ex.explored[p.y * W + p.x]) { g.fillStyle = c; g.fillRect((p.x - ox) * K - 1, (p.y - oy) * K - 1, K + 2, K + 2); } }      // 第118版: 石板と扉
      if (ex.short && ex.short.seen) { g.fillStyle = ex.short.open ? '#8a6a44' : '#e0a860'; for (const i of ex.short.tiles) g.fillRect((i % W - ox) * K, (((i / W) | 0) - oy) * K, K, K); }
      if (map.ledge && map.ledge.seen) { g.fillStyle = '#b89a78'; for (const i of map.ledge.tiles) g.fillRect((i % W - ox) * K, (((i / W) | 0) - oy) * K, K, K); }
      const dot = (x, y, c, s) => { g.fillStyle = c; g.fillRect(Math.round((x - ox) * K + K / 2 - s / 2), Math.round((y - oy) * K + K / 2 - s / 2), s, s); };
      const seen = (x, y) => ex.explored[Math.round(y) * W + Math.round(x)] === 1;
      for (const c of ex.camps) if (!c.cleared && seen(c.x, c.y)) dot(c.x, c.y, '#e04a4a', 5);
      if (ex.region) for (const r of ex.caches) if (!r.taken && seen(r.x, r.y)) dot(r.x, r.y, '#ffd36a', 4);
      for (const c of ex.clues) if (!c.found && (c.seen || seen(c.x, c.y))) dot(c.x, c.y, '#8ad8ff', 4);
      if (ex.ledge && ex.ledge.seen && !ex.ledge.open) dot(ex.ledge.x - ex.ledge.nx * 2, ex.ledge.y - ex.ledge.ny * 2, '#ffd36a', 5);
      if (ex.fort) { const F = ex.fort; if (seen(F.keep.x, F.keep.y)) dot(F.keep.x, F.keep.y, '#d8c8a0', 5); for (const sd of F.sides) for (const q of sd.tiles) if (!sd.broken && seen(q.x, q.y)) dot(q.x, q.y, '#d8c8a0', 3); for (const c of F.corners) if (seen(c.x, c.y)) dot(c.x, c.y, '#d8c8a0', 4); }
      if (ex.defense && !ex.defense.o.lost && seen(ex.defense.o.x, ex.defense.o.y)) dot(ex.defense.o.x, ex.defense.o.y, '#3ab8a8', 6);
      for (const sp of ex.spots || []) if (!sp.done && seen(sp.x, sp.y)) dot(sp.x, sp.y, sp.kind === 'captive' ? '#ffd36a' : '#c89aff', 5);
      if (!ex.region) for (const r of ex.relics) if (!r.taken && seen(r.x, r.y)) dot(r.x, r.y, '#ffe27a', 4);
      if (!ex.region && seen(map.exit.x, map.exit.y) && (ex.mission.kind === 'escort' || ex.mission.kind === 'explore') && ex.mission.revealed && !ex.mission.exitOpen) dot(map.exit.x, map.exit.y, '#ffd36a', 5);
      for (const u of ex.enemies) if (u.alive && seen(u.x, u.y)) dot(u.x, u.y, u.elite || u.thief ? '#ffb020' : '#ff7a5a', u.elite || u.thief ? 5 : 3);
      for (const u of ex.heroes) if (u.alive) dot(u.x, u.y, ex.plan !== 'together' && (u.group || 'A') !== 'A' ? '#7ff0c0' : '#ffffff', 4);      // 第118版: 別の組は色を変える
    },
    climbInfo() { return climb ? { t: climb.t, drop: !!climb.drop, a: climb.c.a, b: climb.c.b, solo: !!climb.c.solo, roles: Object.fromEntries(Object.entries(climb.tr).map(([id, q]) => [id, q.r + (climbRole(units[id].u) ? '' : '済')])) } : null; }, ledgePos(d, h) { return ledgeObj && world ? world.toScreen(new THREE.Vector3(...Object.values(ledgeAt(d, h)))) : null; },      // テスト用
    screenPos(uid) { const r = units[uid]; if (!r || !world) return null; const p = r.mesh.position.clone(); p.y += r.h * 0.5; return world.toScreen(p); },
    tileScreenPos(tx, ty) { if (!ex || !world) return null; return world.toScreen(toWorld(tx, ty, ex.map)); },
    get world() { return world; },
    /** 第62版: 出ているエフェクト（テスト用。くり返すエフェクトが残り続けないかを見る） */
    fxInfo() { return fxList.map(f => ({ loop: !!f.loop, keep: !!f.keep, age: f.age || 0 })); },
    shotInfo() { return shots.map(s => ({ kind: s.kind, t: s.t, dur: s.dur })); },          // 第71版: 確かめる用（飛んでいる矢と魔法）
    unitTile(id) { const r = units[id]; return r ? { x: r.u.x, y: r.u.y } : null; },
    /** テスト用: 今のポーズ */
    unitPoses() { return Object.values(units).map(r => ({ id: r.u.id, key: r.u.key, side: r.u.side, pose: r.pose })); },
    /** テスト用: 体と、ふちの光が見えているか（第49版: 倒れた魔物が消えるかの確認） */
    unitVisible(id) { const r = units[id]; if (!r) return null; const h = r.mesh.userData.halo; return { mesh: r.mesh.visible, opacity: r.mesh.material.opacity, halo: h ? h.visible && h.material.uniforms.opacity.value > 0.01 : false, shadow: r.shadow.visible }; },
  };
  root.Field = Field;
})(window);
