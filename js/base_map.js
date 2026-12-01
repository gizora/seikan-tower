/* 星喚の塔 — 空に浮かぶ待機所（第19版）。SVG の2Dマップ。
   前の立体の待機室（room.js）と同じ使い方（Room.mount / refresh / start / stop / say …）。
   英雄は石畳の道をたどって歩き、建っている施設で作業・訓練・休憩をする。 */
(function (root) {
  'use strict';
  const A = root.BaseArt;
  const D = root.GameData;
  const NS = 'http://www.w3.org/2000/svg';

  // ---------- 施設の位置（足もとの中心） ----------
  const PLOTS = {
    fusion: { x: 270, y: 470 }, mine: { x: 790, y: 380 }, alchemy: { x: 690, y: 610 }, lumber: { x: 205, y: 700 },
    dorm: { x: 330, y: 880 }, armory: { x: 575, y: 860 }, farm: { x: 215, y: 1070 }, gate: { x: 925, y: 1000 },
    training: { x: 330, y: 1290 }, dock: { x: 690, y: 1585 },
  };
  const MEMORIAL = { x: 470, y: 1185 };
  // 道の分かれ目（英雄はここをつないで歩く）
  const N = {
    P: [610, 1110], A: [560, 935], B: [500, 770], C: [500, 610], R: [500, 345], F: [300, 545], AL: [650, 690], MI: [770, 450],
    LJ: [330, 775], L: [230, 760], W: [420, 965], DM: [330, 948], FA: [225, 1135], TR: [350, 1215], E: [840, 1045], G: [905, 1005],
    S: [640, 1440], DK: [690, 1545], M: [470, 1192],
  };
  const EDGES = [['P', 'A'], ['A', 'B'], ['B', 'C'], ['C', 'R'], ['C', 'F'], ['C', 'AL'], ['AL', 'MI'], ['B', 'LJ'], ['LJ', 'L'], ['A', 'W'], ['W', 'DM'], ['W', 'FA'], ['W', 'TR'], ['P', 'E'], ['E', 'G'], ['P', 'S'], ['S', 'DK'], ['P', 'M']];
  const ADJ = {};
  for (const [a, b] of EDGES) { (ADJ[a] = ADJ[a] || []).push(b); (ADJ[b] = ADJ[b] || []).push(a); }
  const NODE_OF = { fusion: 'F', mine: 'MI', alchemy: 'AL', lumber: 'L', dorm: 'DM', armory: 'A', farm: 'FA', gate: 'G', training: 'TR', dock: 'DK', plaza: 'P', rift: 'R', memorial: 'M' };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const chance = (p) => Math.random() < p;

  let svg = null, container = null, opts = null, layers = {}, plotEls = {}, levels = {}, heroes = {}, running = false, raf = 0, last = 0, t = 0;
  let fallenShown = false, previewLv = null, demo = false;
  let bubbleLayer = null;
  const bubbles = [], lastSay = {};
  let hourOverride = null;

  // ---------- 時間 ----------
  function clockHour() { if (hourOverride != null) return hourOverride; const d = new Date(); return d.getHours() + d.getMinutes() / 60; }
  function routine() { const h = clockHour(); if (h >= 23 || h < 6) return 'sleep'; if ((h >= 7 && h < 7.67) || (h >= 12 && h < 12.67) || (h >= 19 && h < 19.67)) return 'meal'; return null; }
  function nightLevel() { const h = clockHour(); if (h >= 20 || h < 4.5) return 1; if (h >= 18) return (h - 18) / 2; if (h < 6.5) return 1 - (h - 4.5) / 2; return 0; }

  // ---------- 視点（viewBox） ----------
  const cam = { x: A.W / 2, y: 900, z: 1, zGoal: 1 };
  const MAXZ = 4;
  function viewSize() {
    const r = container.getBoundingClientRect();
    const a = Math.max(0.2, r.width / Math.max(1, r.height));
    const fitW = 1040, fitH = 1720;                        // 島全体が入る大きさ
    let w, h;
    if (a < fitW / fitH) { w = fitW; h = fitW / a; } else { h = fitH; w = fitH * a; }
    return { w: w / cam.z, h: h / cam.z, a };
  }
  /** 上の表示（物資など）と下のタブにかくれる分（マップの単位） */
  function pads(v) {
    const r = container.getBoundingClientRect();
    const hud = document.querySelector('#base-info') || document.querySelector('.wallet');
    const top = hud && !document.body.classList.contains('in-tower') ? Math.max(0, hud.getBoundingClientRect().bottom - r.top + 8) : 0;
    const dock = document.querySelector('.dock');
    const bot = dock ? Math.max(0, r.bottom - dock.getBoundingClientRect().top + 4) : 0;
    return { top: top / Math.max(1, r.height) * v.h, bot: bot / Math.max(1, r.height) * v.h };
  }
  function clampCam() {
    const v = viewSize(), pd = pads(v);
    const minX = -20 + v.w / 2, maxX = A.W + 20 - v.w / 2, minY = 40 - pd.top + v.h / 2, maxY = A.H + pd.bot - 60 - v.h / 2;
    cam.x = minX > maxX ? A.W / 2 : Math.max(minX, Math.min(maxX, cam.x));
    cam.y = minY > maxY ? (A.H + 60) / 2 : Math.max(minY, Math.min(maxY, cam.y));
  }
  function applyCam() {
    if (!svg) return;
    clampCam();
    const v = viewSize();
    svg.setAttribute('viewBox', `${(cam.x - v.w / 2).toFixed(1)} ${(cam.y - v.h / 2).toFixed(1)} ${v.w.toFixed(1)} ${v.h.toFixed(1)}`);
  }
  function toMap(cx, cy) {
    const r = container.getBoundingClientRect(), v = viewSize();
    return { x: cam.x - v.w / 2 + (cx - r.left) / r.width * v.w, y: cam.y - v.h / 2 + (cy - r.top) / r.height * v.h };
  }
  function toScreen(x, y) {
    const r = container.getBoundingClientRect(), v = viewSize();
    return { x: r.left + (x - (cam.x - v.w / 2)) / v.w * r.width, y: r.top + (y - (cam.y - v.h / 2)) / v.h * r.height };
  }
  function zoomAt(f, cx, cy) {
    const before = cx != null ? toMap(cx, cy) : null;
    cam.z = Math.max(1, Math.min(MAXZ, cam.z * f));
    if (before) { const after = toMap(cx, cy); cam.x += before.x - after.x; cam.y += before.y - after.y; }
    applyCam();
  }

  // ---------- 操作（ドラッグで動かす・ピンチで拡大・タップで選ぶ） ----------
  function bindInput() {
    const pts = new Map();
    let start = null, pinch = null, lastTap = 0;
    svg.addEventListener('pointerdown', (e) => {
      try { svg.setPointerCapture(e.pointerId); } catch (err) { /* 作られたイベントでは捕まえられない */ }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 1) start = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y, moved: false, target: e.target, time: performance.now() };
      if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: cam.z }; if (start) start.moved = true; }
    });
    svg.addEventListener('pointermove', (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        zoomAt((pinch.z * d / pinch.d) / cam.z, mx, my);
      } else if (start && pts.size === 1) {
        const dx = e.clientX - start.x, dy = e.clientY - start.y;
        if (Math.hypot(dx, dy) > 8) start.moved = true;
        if (start.moved) {
          const r = container.getBoundingClientRect(), v = viewSize();
          cam.x = start.cx - dx / r.width * v.w; cam.y = start.cy - dy / r.height * v.h;
          applyCam();
        }
      }
    });
    const up = (e) => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (pts.size === 0 && start) {
        if (!start.moved) {
          const now = performance.now();
          const hit = tapTarget(start.target);
          if (!hit && now - lastTap < 320) { zoomAt(cam.z < 2 ? 2 : 1 / cam.z, e.clientX, e.clientY); lastTap = 0; }    // 何もない所を2回タップで寄る・戻る
          else { lastTap = now; if (hit) onTap(hit); }
        }
        start = null;
      }
    };
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    svg.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY); }, { passive: false });
  }
  function tapTarget(t) {
    const h = t && t.closest && t.closest('[data-hero]');
    if (h) return { hero: h.getAttribute('data-hero') };
    const k = t && t.closest && t.closest('[data-key]');
    if (k) return { key: k.getAttribute('data-key') };
    return null;
  }
  function onTap(hit) {
    if (hit.hero) {
      if (hit.hero.startsWith('demo')) { say(hit.hero, null, true, demoLine(hit.hero)); return; }
      for (const h of Object.values(heroes)) h.selected = h.id === hit.hero;
      const h = heroes[hit.hero];
      if (h) { say(h.id, 'idle', true); }
      opts.onHero(hit.hero);
      return;
    }
    const key = hit.key;
    const el = plotEls[key];
    if (el) { el.classList.remove('bm-tapped'); void el.getBBox(); el.classList.add('bm-tapped'); }
    if (key === 'memorial') opts.onMemorial && opts.onMemorial();
    else opts.onBuilding(key);
  }

  // ---------- 描く ----------
  function mk(tag, attrs, parent) { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); if (parent) parent.appendChild(e); return e; }
  function build() {
    container.innerHTML = '';
    svg = mk('svg', { class: 'bm-svg', role: 'img', 'aria-label': '空に浮かぶ待機所。施設や英雄をタップできる', preserveAspectRatio: 'none' }, container);
    const pathsD = EDGES.map(([a, b]) => `M${N[a][0]},${N[a][1]} L${N[b][0]},${N[b][1]}`);
    let html = A.defs();
    html += `<g class="bm-base">${A.baseArt(pathsD)}</g>`;
    // 奥の城壁・塔・時空の隙間
    const segs = A.ISLAND.map((p, i) => [p, A.ISLAND[(i + 1) % A.ISLAND.length]]);
    const isFront = ([a, b]) => { const len = Math.hypot(b[0] - a[0], b[1] - a[1]); return -(b[0] - a[0]) / len > 0.35; };
    let back = '', front = '';
    for (const sg of segs) { const s = `<g class="wall" data-key="fort">${A.wallSeg(sg[0], sg[1], 56, isFront(sg))}</g>`; if (isFront(sg)) front += s; else back += s; }
    for (const [x, y, r, h, cone] of A.TOWERS) { const s = A.towerArt(x, y, r, h, cone); if (y > 1250) front += s; else back += s; }
    html += `<g class="bm-back">${back}${A.riftArt()}</g>`;
    html += `<g class="bm-plaza">${A.plazaArt()}${A.BENCHES.map(b => A.bench(b.x, b.y)).join('')}</g>`;
    html += '<g class="bm-objs"></g>';
    html += `<g class="bm-front">${front}${A.gatehouseArt()}</g>`;
    html += `<g class="bm-sea">${A.seaArt()}</g>`;
    html += `<rect class="bm-night" x="-200" y="-200" width="${A.W + 400}" height="${A.H + 400}" fill="#0b1640" opacity="0" pointer-events="none"/>`;
    html += '<g class="bm-fx"></g>';
    svg.innerHTML = html;
    layers = { objs: svg.querySelector('.bm-objs'), fx: svg.querySelector('.bm-fx'), night: svg.querySelector('.bm-night') };
    // 噴水
    const fo = mk('g', { 'data-y': A.PLAZA.y + 8, class: 'bm-obj' }, layers.objs);
    fo.innerHTML = A.fountainArt();
    plotEls = {};
    for (const key of Object.keys(PLOTS)) {
      const p = PLOTS[key];
      const e = mk('g', { class: 'bm-plot bm-obj', 'data-key': key, transform: `translate(${p.x},${p.y})`, 'data-y': p.y + (A.SIZE[key] ? A.SIZE[key][1] / 2 : 0) }, layers.objs);
      plotEls[key] = e;
    }
    plotEls.plaza = svg.querySelector('.bm-plaza');
    bubbleLayer = document.createElement('div');
    bubbleLayer.className = 'bubble-layer';
    container.appendChild(bubbleLayer);
    bindInput();
    applyCam();
  }
  function drawPlot(key, lv, fx) {
    const e = plotEls[key];
    if (!e || !A.ART[key]) return;
    e.innerHTML = A.ART[key](lv) + `<title>${(D.BUILDINGS[key] || {}).name || ''} ${lv ? 'Lv' + lv : '未建設'}</title>`;
    e.classList.toggle('lv0', lv === 0);
    if (fx) buildFx(key, lv);
  }
  function buildFx(key, lv) {
    const p = PLOTS[key];
    const gfx = mk('g', { class: 'bm-build', transform: `translate(${p.x},${p.y})` }, layers.fx);
    let s = '<ellipse class="bm-ring1" cx="0" cy="0" rx="90" ry="45" fill="none" stroke="#fff3c0" stroke-width="5"/>';
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; s += `<circle class="bm-dust" cx="${Math.cos(a) * 60}" cy="${Math.sin(a) * 26}" r="${10 + (i % 3) * 3}" fill="rgba(230,220,200,.85)" style="--dx:${Math.cos(a) * 30}px;--dy:${Math.sin(a) * 14 - 10}px"/>`; }
    for (let i = 0; i < 10; i++) s += `<g transform="translate(${rnd(-80, 80).toFixed(0)},${rnd(-110, 0).toFixed(0)})"><path class="bm-spark" d="M0,-6 L2,0 L0,6 L-2,0 Z" fill="#ffe27a" style="animation-delay:${(i * 0.06).toFixed(2)}s"/></g>`;
    s += `<text class="bm-lvtext" x="0" y="-80" text-anchor="middle">${lv === 1 ? '建設！' : 'Lv.' + lv}</text>`;
    gfx.innerHTML = s;
    setTimeout(() => gfx.remove(), 1800);
    if (root.Sound) root.Sound.play('levelup');
  }

  // ---------- 英雄 ----------
  // 第20版: 英雄の絵は前のモデル（シエルは VRoid の絵、ほかはドット絵）。塔の中と同じ絵
  const SP = root.Sprites;
  const HERO_H = 62;                                  // マップでの英雄の高さ
  const DEMO_IDS = ['gard', 'verna', 'riina', 'seres'];   // 確認用の見本の英雄（戦士・魔導士・弓使い・剣士）
  const defId = (id) => (id.startsWith('demo') ? DEMO_IDS[Number(id.slice(4)) % DEMO_IDS.length] : id);
  const urlCache = new WeakMap();
  function heroUrl(id, pose) {
    const c = SP.heroCanvasWide(defId(id), pose);
    let u = urlCache.get(c);
    if (!u) { u = { url: c.toDataURL(), w: c.width, h: c.height }; urlCache.set(c, u); }
    return u;
  }
  function demoLine(id) { return ['……訓練の時間だ。', '魔力の流れが、きれい。', '風が気持ちいいね。', '今日もみんな無事でありますように。'][Number(id.slice(4)) % 4]; }
  function makeHero(id) {
    const e = mk('g', { class: 'bm-hero bm-obj', 'data-hero': id }, layers.objs);
    e.innerHTML = `<ellipse class="ch-shadow" cx="0" cy="0" rx="13" ry="4.5" fill="rgba(0,0,0,.3)"/><g class="ch-flip"><image class="ch-img" preserveAspectRatio="none"/></g><g class="ch-icon"></g><rect class="ch-hit" x="-16" y="${-HERO_H + 6}" width="32" height="${HERO_H - 6}" fill="transparent"/>`;
    const n = N.P;
    const h = { id, el: e, x: n[0] + rnd(-60, 60), y: n[1] + rnd(-30, 30), route: [], act: 'wander', dest: null, wait: rnd(0, 2), face: 1, moving: false, arrived: null, iconKey: '', popT: rnd(3, 6), phase: Math.random() * 4 };
    return h;
  }
  function nearestNode(x, y) { let best = 'P', bd = 1e9; for (const [k, v] of Object.entries(N)) { const d = Math.hypot(v[0] - x, v[1] - y); if (d < bd) { bd = d; best = k; } } return best; }
  function routeTo(from, to) {
    const prev = { [from]: null }, q = [from];
    while (q.length) { const c = q.shift(); if (c === to) break; for (const n of ADJ[c] || []) if (!(n in prev)) { prev[n] = c; q.push(n); } }
    const out = [];
    let c = to;
    while (c != null) { out.unshift(c); c = prev[c]; }
    return out[0] === from ? out : [to];
  }
  const built = (k) => (levels[k] || 0) > 0;
  function spotFor(h, info) {
    const ids = Object.keys(heroes);
    const me = Math.max(0, ids.indexOf(h.id));
    if (info.quarrel && heroes[info.quarrel]) { const o = heroes[info.quarrel]; return { x: (h.x + o.x) / 2 + (h.x < o.x ? -16 : 16), y: (h.y + o.y) / 2, act: 'quarrel', node: nearestNode(o.x, o.y) }; }
    const r = routine();
    const P = PLOTS;
    if (r === 'sleep' || info.injured) return { x: N.DM[0] + rnd(-30, 30), y: N.DM[1] - 4, act: info.injured ? 'sit' : 'sleep', node: 'DM' };
    if (r === 'meal') { const b = A.BENCHES[me % A.BENCHES.length]; return { x: b.x + (me >= 4 ? 10 : 0), y: b.y - 2, act: 'eat', node: 'P' }; }
    if (info.activity === 'social') {
      const mate = ids.find(id => id !== h.id && heroes[id].info && heroes[id].info.activity === 'social' && (!heroes[id].partner || heroes[id].partner === h.id));
      if (mate) { h.partner = mate; heroes[mate].partner = h.id; const o = heroes[mate]; const ox = o.tx != null ? o.tx : o.x, oy = o.ty != null ? o.ty : o.y; return { x: ox + 26, y: oy + 4, act: 'talk', node: 'P' }; }
      const b = A.BENCHES[(me + 1) % A.BENCHES.length];
      return { x: b.x, y: b.y - 2, act: 'sit', node: 'P' };
    }
    if (info.activity === 'work' && info.work && built(info.work)) {
      const w = P[info.work];
      if (info.work === 'farm') return { x: w.x + rnd(-60, 60), y: w.y + rnd(-30, 40), act: 'work', node: 'FA' };
      if (info.work === 'lumber') return { x: w.x + rnd(-40, 30), y: w.y + rnd(20, 40), act: 'work', node: 'L' };
      if (info.work === 'mine') return { x: w.x + rnd(-40, 30), y: w.y + rnd(24, 44), act: 'work', node: 'MI' };
    }
    if (info.activity === 'train' && built('training')) return { x: P.training.x + rnd(-90, 60), y: P.training.y + rnd(-30, 40), act: 'train', node: 'TR' };
    if (info.activity === 'rest') { if (chance(0.5)) { const b = A.BENCHES[(me + 2) % A.BENCHES.length]; return { x: b.x, y: b.y - 2, act: 'sit', node: 'P' }; } return { x: N.DM[0] + rnd(-40, 40), y: N.DM[1] + rnd(0, 12), act: 'rest', node: 'DM' }; }
    // ふだん: 建っている施設をのぞいて回る
    const opts2 = [['plaza', 3]];
    for (const k of ['armory', 'alchemy', 'fusion', 'dock', 'gate', 'training', 'farm', 'lumber', 'mine', 'dorm']) if (built(k)) opts2.push([k, 1]);
    opts2.push(['rift', 1]);
    if (fallenShown) opts2.push(['memorial', 1]);
    const tot = opts2.reduce((a, b) => a + b[1], 0);
    let pick = Math.random() * tot, key = 'plaza';
    for (const [k, w] of opts2) { pick -= w; if (pick <= 0) { key = k; break; } }
    const nd = N[NODE_OF[key]];
    if (key === 'plaza') { const a = rnd(0, Math.PI * 2); return { x: A.PLAZA.x + Math.cos(a) * rnd(55, 95), y: A.PLAZA.y + Math.sin(a) * rnd(32, 55), act: 'plaza', node: 'P' }; }
    if (key === 'memorial') return { x: MEMORIAL.x, y: MEMORIAL.y + 12, act: 'mourn', node: 'M' };
    if (key === 'gate') return { x: PLOTS.gate.x + rnd(-40, 30), y: PLOTS.gate.y - rnd(4, 22), act: 'visit-gate', node: 'G' };
    if (key === 'dock') return { x: PLOTS.dock.x + rnd(-60, 40), y: PLOTS.dock.y - 34, act: 'visit-dock', node: 'DK' };
    if (key === 'training') return { x: PLOTS.training.x + rnd(-90, 60), y: PLOTS.training.y + rnd(-30, 40), act: 'train', node: 'TR' };
    if (key === 'farm' || key === 'lumber' || key === 'mine') return Object.assign(spotFor(h, { activity: 'work', work: key }), {});
    return { x: nd[0] + rnd(-36, 36), y: nd[1] + rnd(-4, 8), act: 'visit-' + key, node: NODE_OF[key] };
  }
  function planRoute(h, sp) {
    const from = nearestNode(h.x, h.y);
    const nodes = routeTo(from, sp.node || nearestNode(sp.x, sp.y));
    h.route = nodes.map(k => ({ x: N[k][0] + rnd(-6, 6), y: N[k][1] + rnd(-4, 4) }));
    if (h.route.length && Math.hypot(h.route[0].x - h.x, h.route[0].y - h.y) < 30) h.route.shift();
    h.route.push({ x: sp.x, y: sp.y });
    h.dest = sp.act; h.tx = sp.x; h.ty = sp.y;
  }

  const ICONS = { proposal: ['!', '#ffd040'], quarrel: ['怒', '#ff5a5a'], injured: ['✚', '#ff8a8a'], hungry: ['腹', '#ffb070'], sleep: ['Z', '#a8c8ff'], rest: ['…', '#ffffff'], plaza: ['♪', '#ffffff'], sit: ['♪', '#ffffff'], talk: ['…', '#ffffff'], eat: ['♪', '#ffe0a0'],
    'visit-armory': ['⚒', '#e8e8f0'], 'visit-alchemy': ['⚗', '#8affc8'], 'visit-fusion': ['✦', '#d8b8ff'], 'visit-dock': ['☁', '#ffffff'], 'visit-gate': ['✧', '#ffe08a'], 'visit-rift': ['？', '#d8b8ff'], 'visit-dorm': ['⌂', '#ffffff'], mourn: ['…', '#c8d0e0'] };
  function setIcon(h, key) {
    if (h.iconKey === key) return;
    h.iconKey = key;
    const ic = h.el.querySelector('.ch-icon');
    const spec = ICONS[key];
    ic.innerHTML = spec ? `<g class="ch-pop"><ellipse cx="0" cy="-74" rx="11" ry="10" fill="rgba(20,22,30,.78)" stroke="#fff" stroke-width="1.2"/><path d="M-3,-65 L0,-60 L3,-65 Z" fill="rgba(20,22,30,.78)"/><text x="0" y="-70" text-anchor="middle" font-size="12" font-weight="800" fill="${spec[1]}">${spec[0]}</text></g>` : '';
  }
  const PROD_TEXT = { farm: '+食料', lumber: '+木材', mine: '+石材' };
  function popup(x, y, text, color) {
    const e = mk('text', { class: 'bm-popup', x: x.toFixed(0), y: (y - 70).toFixed(0), 'text-anchor': 'middle', fill: color || '#fff8d0' }, layers.fx);
    e.textContent = text;
    setTimeout(() => e.remove(), 1500);
  }
  function slash(x, y, face) {
    const e = mk('path', { class: 'bm-slash', d: `M${x + 10 * face},${y - 44} Q${x + 34 * face},${y - 30} ${x + 14 * face},${y - 6}`, fill: 'none', stroke: '#ffffff', 'stroke-width': 3.5, 'stroke-linecap': 'round' }, layers.fx);
    setTimeout(() => e.remove(), 400);
  }

  // ---------- 吹き出し ----------
  function voiceLine(id, key) { const def = D.heroById[id]; const v = def && def.voice && def.voice[key]; return v && v.length ? v[Math.floor(Math.random() * v.length)] : null; }
  function say(id, key, force, text) {
    if (!bubbleLayer || !heroes[id]) return false;
    const now = performance.now();
    if (!force && lastSay[id] && now - lastSay[id] < 7000) return false;
    text = text || voiceLine(id, key);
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
  function updateBubbles(dt) {
    const rect = container.getBoundingClientRect();
    for (const b of bubbles.slice()) {
      b.t += dt;
      const h = heroes[b.id];
      if (!h || b.t > b.life) { b.el.remove(); bubbles.splice(bubbles.indexOf(b), 1); continue; }
      const p = toScreen(h.x, h.y - HERO_H - 4);
      b.el.style.transform = `translate(${(p.x - rect.left).toFixed(1)}px, ${(p.y - rect.top).toFixed(1)}px) translate(-50%, -100%)`;
      b.el.style.opacity = String(Math.min(1, b.t * 4, (b.life - b.t) * 2));
      b.el.hidden = p.x < rect.left - 40 || p.x > rect.right + 40 || p.y < rect.top || p.y > rect.bottom;
    }
    updateBubbles.idle = (updateBubbles.idle || rnd(8, 16)) - dt;
    if (updateBubbles.idle <= 0) {
      updateBubbles.idle = rnd(22, 40);
      const awake = Object.values(heroes).filter(h => h.arrived !== 'sleep' && !h.id.startsWith('demo'));
      if (awake.length) { const h = awake[Math.floor(Math.random() * awake.length)]; const hr = clockHour(); say(h.id, hr >= 6 && hr < 9 ? 'morning' : 'idle'); }
    }
  }

  // ---------- 状態を合わせる ----------
  function sync() {
    const lv = {};
    for (const b of opts.getBuildings()) lv[b.key] = previewLv != null ? Math.max(b.key === 'plaza' ? 1 : 0, previewLv) : b.lv;
    const first = !sync.done;
    for (const key of Object.keys(PLOTS)) {
      const v = lv[key] || 0;
      if (levels[key] !== v) { drawPlot(key, v, !first && levels[key] != null && v > levels[key] && previewLv == null); levels[key] = v; }
    }
    levels.plaza = lv.plaza || 1;
    const fallen = opts.fallenCount() > 0;
    if (fallen !== fallenShown || first) {
      fallenShown = fallen;
      const old = layers.objs.querySelector('.memorial-obj');
      if (old) old.remove();
      if (fallen) { const e = mk('g', { class: 'bm-obj memorial-obj', 'data-y': MEMORIAL.y + 8 }, layers.objs); e.innerHTML = A.memorialArt(MEMORIAL.x, MEMORIAL.y); plotEls.memorial = e; }
    }
    const list = opts.getHeroes().slice();
    if (demo) DEMO_IDS.forEach((d, i) => list.push({ id: 'demo' + i, activity: ['train', 'work', 'social', 'wander'][i], work: i === 1 ? 'farm' : null, demo: true }));
    const ids = new Set(list.map(x => x.id));
    for (const id of Object.keys(heroes)) if (!ids.has(id)) { heroes[id].el.remove(); delete heroes[id]; }
    for (const info of list) {
      if (!heroes[info.id]) {
        heroes[info.id] = makeHero(info.id);
        if (sync.done && !info.demo) { const h = heroes[info.id]; h.x = PLOTS.gate.x - 10; h.y = PLOTS.gate.y - 14; h.el.classList.add('bm-arrive'); h.wait = 1.2; }   // 召喚所に現れる
      }
      const h = heroes[info.id];
      h.info = info;
      if (info.activity !== h.act || (info.quarrel && h.act !== 'quarrel')) {
        if (info.quarrel && h.act !== 'quarrel') setTimeout(() => say(info.id, 'quarrel', true), 300);
        h.act = info.quarrel ? 'quarrel' : info.activity; h.wait = 0; h.route = []; h.tx = null;
      }
    }
    sync.done = true;
  }

  // ---------- 毎フレーム ----------
  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - (last || now)) / 1000);
    last = now;
    t += dt;
    if (!svg || !svg.isConnected) return;
    for (const h of Object.values(heroes)) stepHero(h, dt);
    // 奥から手前へ並べ直す（手前の物が上に重なる）
    frame.sortT = (frame.sortT || 0) - dt;
    if (frame.sortT <= 0) {
      frame.sortT = 0.2;
      const kids = [...layers.objs.children];
      const y = (e) => (e.__y != null ? e.__y : Number(e.getAttribute('data-y')) || 0);
      const sorted = kids.slice().sort((a, b) => y(a) - y(b));
      if (sorted.some((e, i) => e !== kids[i])) for (const e of sorted) layers.objs.appendChild(e);
    }
    updateBubbles(dt);
    frame.nightT = (frame.nightT || 0) - dt;
    if (frame.nightT <= 0) { frame.nightT = 5; const n = nightLevel(); layers.night.setAttribute('opacity', (n * 0.45).toFixed(2)); container.classList.toggle('bm-is-night', n > 0.5); }
  }
  function stepHero(h, dt) {
    const info = h.info || {};
    if (h.wait > 0) h.wait -= dt;
    if (!h.route.length && h.tx == null && h.wait <= 0) {
      const sp = spotFor(h, info);
      if (sp) planRoute(h, sp); else h.wait = rnd(2, 4);
    }
    h.moving = false;
    if (h.route.length) {
      const p = h.route[0];
      const dx = p.x - h.x, dy = p.y - h.y, d = Math.hypot(dx, dy);
      const speed = 46;
      if (d < 2) { h.route.shift(); if (!h.route.length) arrive(h, info); }
      else { const s = Math.min(d, speed * dt); h.x += dx / d * s; h.y += dy / d * s; h.moving = true; h.arrived = null; if (Math.abs(dx) > 0.5) h.face = dx >= 0 ? 1 : -1; }
    }
    if (info.quarrel && heroes[info.quarrel]) h.face = heroes[info.quarrel].x >= h.x ? 1 : -1;
    // 生産のポップアップ・訓練の斬撃
    if (!h.moving && h.arrived === 'work') {
      h.popT -= dt;
      if (h.popT <= 0) { h.popT = rnd(4, 7); const w = info.work || (h.id.startsWith('demo') ? 'farm' : null); if (PROD_TEXT[w]) popup(h.x, h.y, PROD_TEXT[w]); }
    }
    if (!h.moving && h.arrived === 'train') { h.slashT = (h.slashT || 0) - dt; if (h.slashT <= 0) { h.slashT = 0.8; slash(h.x, h.y, h.face); } }
    // 手を振る
    if (!h.moving && !info.quarrel && h.arrived !== 'sleep' && (!h.gesture || h.gesture.t <= 0) && chance(dt * 0.12)) {
      const o = Object.values(heroes).find(x => x !== h && x.moving && Math.hypot(x.x - h.x, x.y - h.y) < 70);
      if (o) { h.gesture = { kind: 'wave', t: 2 }; h.face = o.x >= h.x ? 1 : -1; }
    }
    if (h.gesture && h.gesture.t > 0) h.gesture.t -= dt;
    if (h.arrived === 'talk') { h.talkT = (h.talkT || 0) - dt; if (h.talkT <= 0) { h.talkT = rnd(4, 7); say(h.id, 'talk'); } }
    // 見た目（ポーズは前の立体の待機室と同じ）
    const art = SP.isArt && SP.isArt(defId(h.id));
    const ap = (name, fallback) => (art ? name : fallback);
    const ph = h.phase;
    let pose = 'idle' + (Math.floor(t * 1.6 + ph) % 2);
    if (h.moving) pose = 'walk' + (Math.floor(t * 8 + ph) % 4);
    else if (h.gesture && h.gesture.t > 0) pose = h.gesture.kind === 'wave' ? ap('wave' + (Math.floor(t * 4) % 2), 'cast') : ap('cheer', 'cast');
    else if (info.quarrel) pose = Math.floor(t * 3) % 2 ? 'atk0' : 'hurt';
    else if (h.arrived === 'train') pose = Math.floor(t * 2.5 + ph) % 2 ? 'atk1' : 'atk0';
    else if (h.arrived === 'work') pose = Math.floor(t * 1.8 + ph) % 2 ? 'atk0' : 'idle0';
    else if (h.arrived === 'sleep') pose = ap('sleep', 'idle1');
    else if (h.arrived === 'eat') pose = ap(Math.floor(t * 0.9 + ph) % 3 === 0 ? 'eat1' : 'eat0', 'idle0');
    else if (h.arrived === 'sit') pose = ap('sit', 'idle0');
    else if (h.arrived === 'mourn') pose = ap('kneel', 'hurt');
    else if (h.arrived === 'talk') pose = ap(Math.floor(t * 1.3 + ph) % 2 ? 'talk1' : 'talk0', 'idle0');
    if (h.pose !== pose) {
      h.pose = pose;
      const u = heroUrl(h.id, pose);
      const w = HERO_H * u.w / u.h;
      const img = h.el.querySelector('.ch-img');
      img.setAttribute('href', u.url);
      img.setAttribute('x', (-w / 2).toFixed(1)); img.setAttribute('y', -HERO_H); img.setAttribute('width', w.toFixed(1)); img.setAttribute('height', HERO_H);
    }
    h.el.classList.toggle('sel', !!h.selected);
    const hidden = h.arrived === 'sleep' && !h.moving;              // 寝るときは宿舎の中へ
    h.el.style.opacity = hidden ? '0.25' : '';
    const shake = info.quarrel ? Math.sin(t * 30) * 1.2 : 0;
    h.el.setAttribute('transform', `translate(${(h.x + shake).toFixed(1)},${h.y.toFixed(1)})`);
    h.el.__y = h.y;
    const flip = h.el.querySelector('.ch-flip');
    const fs = h.face < 0 ? 'scale(-1,1)' : '';
    if (flip.__f !== fs) { flip.setAttribute('transform', fs); flip.__f = fs; }
    const ik = info.quarrel ? 'quarrel' : info.proposal ? 'proposal' : info.injured ? 'injured' : (!h.moving && h.arrived ? h.arrived : '');
    setIcon(h, ik === 'work' || ik === 'train' ? '' : ik);
  }
  function arrive(h, info) {
    h.tx = null;
    h.arrived = h.dest;
    h.wait = info.quarrel ? 1 : rnd(6, 12);
    if (['sleep', 'eat', 'talk', 'sit', 'work', 'train'].includes(h.dest)) h.wait = rnd(14, 26);
    const k = { eat: 'eat', train: 'train', work: 'work', sit: 'rest', sleep: 'night' }[h.dest];
    if (k && chance(h.dest === 'sleep' ? 0.35 : 0.3)) say(h.id, k);
    if (h.dest === 'talk') h.talkT = rnd(1, 3);
    if (h.dest === 'talk' && h.partner && heroes[h.partner]) h.face = heroes[h.partner].x >= h.x ? 1 : -1;
    if (h.dest === 'visit-dock' || h.dest === 'visit-gate') h.face = 1;
  }

  // ---------- 外から使う ----------
  const Room = {
    mount(el, options) {
      opts = options;
      if (svg && container === el && svg.isConnected) { sync(); applyCam(); this.start(); return; }
      container = el;
      container.classList.add('bm-wrap');
      heroes = {}; levels = {}; sync.done = false; fallenShown = false;
      build();
      Room.resetView();
      sync();
      this.start();
      if (!Room._resizeBound) { Room._resizeBound = true; root.addEventListener('resize', () => applyCam()); }
    },
    start() {
      if (running) return;
      running = true; last = 0;
      raf = requestAnimationFrame(frame);
      if (root.Sound) root.Sound.ambient('room', () => nightLevel());
    },
    stop() { running = false; cancelAnimationFrame(raf); if (root.Sound) root.Sound.ambient(null); },
    refresh() { if (opts && svg) sync(); },
    resize() { applyCam(); },
    is2D() { return true; },
    setView2D() { /* 第19版: 待機所はいつも2Dのマップ */ },
    setTime(hour) { hourOverride = hour; for (const h of Object.values(heroes)) { h.route = []; h.tx = null; h.wait = 0; h.arrived = null; } frame.nightT = 0; },
    /** 塔から帰ってきた: 編成の英雄は時空の隙間の前に現れ（勝てば喜ぶ）、ほかの英雄は手を振って迎える */
    welcomeBack(partyIds, win) {
      Object.values(heroes).forEach((h, i) => {
        if (partyIds.includes(h.id)) {
          h.x = N.R[0] + (i % 3 - 1) * 30; h.y = N.R[1] + 20 + Math.floor(i / 3) * 18; h.route = []; h.tx = null; h.arrived = null; h.wait = 3;
          h.gesture = win ? { kind: 'cheer', t: 2.5 } : null;
          setTimeout(() => say(h.id, win ? 'victory' : 'defeat', true), 400 + i * 500);
        } else { h.gesture = { kind: 'wave', t: 2.5 }; }
      });
    },
    say(id, key) { return say(id, key, true); },
    bubbleCount() { return bubbles.length; },
    clearSelection() { for (const h of Object.values(heroes)) h.selected = false; },
    zoom(f) { zoomAt(1 / f); },          // f < 1 で寄る（前の立体の画面と同じ向き）
    rotate() { /* 回さない */ },
    resetView() { cam.z = 1; cam.x = A.W / 2; const v = viewSize(); cam.y = 40 - pads(v).top + v.h / 2; applyCam(); },
    follow(id) { const h = heroes[id]; if (h) { cam.z = Math.max(cam.z, 2.2); cam.x = h.x; cam.y = h.y - 20; applyCam(); } },
    focus(key) { const p = PLOTS[key]; if (p) { cam.z = Math.max(cam.z, 2); cam.x = p.x; cam.y = p.y - 30; applyCam(); } },
    /** 確認用: 全施設を同じレベルで見る（保存はしない。null で元に戻す） */
    previewLevels(lv) { previewLv = lv; sync(); },
    /** 確認用: 見本の英雄（戦士・魔導士・弓使い・僧侶）を歩かせる（保存はしない） */
    setDemo(on) { demo = !!on; sync(); },
    // テスト用
    camInfo() { return { x: cam.x, y: cam.y, z: cam.z }; },
    debug() { return Object.values(heroes).map(h => ({ id: h.id, x: Math.round(h.x), y: Math.round(h.y), act: h.act, moving: h.moving, arrived: h.arrived || null, dest: h.dest || null })); },
    /** テスト用: 英雄の画面の位置（隠れていれば、寄ってそこを真ん中に） */
    screenPos(id) {
      const h = heroes[id];
      if (!h) return null;
      const q = { x: h.x, y: h.y - HERO_H * 0.45 };
      const sp = toScreen(q.x, q.y), hit = document.elementFromPoint(sp.x, sp.y);
      if (!hit || !hit.closest || hit.closest('[data-hero]') !== h.el) { cam.z = Math.max(cam.z, 2); cam.x = q.x; cam.y = q.y; applyCam(); }
      return toScreen(q.x, q.y);
    },
    /** テスト用: 施設の画面の位置（見えていなければ、そこへ視点を動かす） */
    plotPos(key) {
      const p = key === 'memorial' ? MEMORIAL : key === 'rift' ? { x: N.R[0], y: N.R[1] - 70 } : key === 'plaza' ? A.PLAZA : PLOTS[key];
      if (!p) return null;
      const q = { x: p.x, y: p.y - (key === 'dock' ? 34 : 20) };
      const r = container.getBoundingClientRect(), sp = toScreen(q.x, q.y);
      const hit = document.elementFromPoint(sp.x, sp.y);
      if (!hit || !svg.contains(hit) || sp.y > r.bottom - r.height * 0.2 || sp.x < r.left + 20 || sp.x > r.right - 60) { cam.z = Math.max(cam.z, 2); cam.x = q.x; cam.y = q.y; applyCam(); }   // 上の表示などに隠れていれば、寄ってそこを真ん中に
      return toScreen(q.x, q.y);
    },
    levels() { return Object.assign({}, levels); },
    PLOTS,
  };
  root.Room = Room;
})(window);
