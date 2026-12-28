/* 星喚の塔 — 錬金場の中（第111版）。待機室で錬金場をタップすると開く。
   部屋の絵（img/alchroom/。Blender作業用/13_星喚の塔の錬金場/scripts/make_alchemy.py）の上で、立ち寄った英雄が
   大釜をかき混ぜる・薬草をすりつぶす・びんの色を見る。だれが中にいるかは待機室（Room.inside('alchemy')）が決める */
(function (root) {
  'use strict';
  const SP = root.Sprites;
  // 部屋の中の位置（絵の 1080×1800 の目盛り。make_alchemy.py の POS から）
  const POT = [540, 902, 117, 76], CRYSTAL = [540, 400], WIN = { x: 540, y: 235, rx: 164, ry: 125, bottom: 402 }, LAMPS = [[1033, 210], [296, 207]], CANDLE = [193, 1250], DOOR = [540, 1655];
  const POSTS = [{ kind: 'stir', x: 370, y: 1010, flip: 1, lane: 1150 }, { kind: 'check', x: 339, y: 1400, flip: -1, lane: 1400 }, { kind: 'grind', x: 742, y: 1400, flip: 1, lane: 1400 }, { kind: 'stir', x: 710, y: 1010, flip: -1, lane: 1150 }];
  const VIEWS = [{ x: 648, y: 1300, flip: -1 }, { x: 432, y: 1300, flip: 1 }, { x: 640, y: 1545, flip: -1 }, { x: 430, y: 1560, flip: 1 }];
  const TEXT = { stir: '釜を混ぜる', check: '薬の色を見る', grind: '薬草をする' };
  let A = null, parts = [], puffT = 0;
  const post = (s) => s.kind === 'post' ? POSTS[s.i] : VIEWS[s.i];
  const doing = (p) => p.leaving ? '外へ出る' : p.st !== 'at' || !p.spot ? '歩いている' : p.spot.kind === 'post' ? TEXT[POSTS[p.spot.i].kind] : '見学している';
  const stint = () => 20 + Math.random() * 14;
  function spotFor(p, act, a) {
    A = a; const f = SP.hasWork(p.id, 'alch') ? A.free('post', POSTS) : []; p.stint = stint();
    if (f.length) { const busy = POSTS.some((q, i) => q.kind === 'stir' && A.taken('post', i)), g = busy ? f.filter(i => POSTS[i].kind !== 'stir') : f.filter(i => POSTS[i].kind === 'stir'); return { kind: 'post', i: A.pick(g.length ? g : f) }; }      // 大釜には、いつもだれかがつく
    const v = A.free('view', VIEWS); return v.length ? { kind: 'view', i: A.pick(v) } : null;
  }
  /** 持ち場にしばらくいたら、空いている別の作業に移る */
  function stay(p, dt, a) {
    A = a; if (p.leaving) return; p.stint -= dt; if (p.stint > 0 || p.spot.kind !== 'post') return;
    const now = POSTS[p.spot.i].kind, g = A.free('post', POSTS).filter(i => POSTS[i].kind !== now); if (now === 'check' && !/_(0|13)$/.test(p.draw.pose)) return;
    p.stint = stint(); if (!g.length) return; const s = { kind: 'post', i: A.pick(g) }; p.path = pathTo(p, standAt(s)); p.spot = s; p.st = 'up'; p.fade = 0;
  }
  const standAt = (s) => { const q = post(s); return [q.x, q.y]; };
  const laneOf = (x, y) => { const q = POSTS.find(o => Math.abs(o.x - x) < 3 && Math.abs(o.y - y) < 3); return q ? q.lane : y; };
  /** 真ん中の通路を通る道。大釜へは、手前（lane）から回りこむ */
  function pathTo(p, to) {
    const out = [], q = Math.abs(p.x - 540) > 3 ? POSTS.find(o => Math.abs(o.x - p.x) < 3 && p.y >= o.y - 3 && p.y <= o.lane + 3) : null, l0 = q ? q.lane : p.y, l1 = laneOf(to[0], to[1]);
    if (Math.abs(p.x - 540) > 3) { if (Math.abs(l0 - p.y) > 3) out.push([p.x, l0]); out.push([540, l0]); }
    if (Math.abs(l1 - l0) > 3 || !out.length) out.push([540, l1]); if (Math.abs(to[0] - 540) > 3) out.push([to[0], l1]); if (Math.abs(to[1] - l1) > 3) out.push(to); return out;
  }
  function pose(p) {
    if (p.spot.kind !== 'post') return { pose: 'rest_' + SP.restFrame(p.id, p.pt), flip: VIEWS[p.spot.i].flip, hip: [48, 96], at: [p.x, p.y], z: p.y, stand: true };
    const q = POSTS[p.spot.i], n = SP.workPose(p.id, q.kind, p.pt), g = SP.workGrip(p.id, 'alch', n);
    if (!g) return { pose: 'idle0', flip: q.flip, hip: [48, 96], at: [p.x, p.y], z: p.y, stand: true };       // 絵が届くまで
    return { pose: n, k: +n.split('_')[1], kind: q.kind, tip: [q.x + (g.tip[0] - g.floor[0]) * A.K * q.flip, q.y + (g.tip[1] - g.floor[1]) * A.K], flip: q.flip, hip: g.floor, at: [q.x, q.y], z: q.y, shadow: true };
  }
  // ---------- 湯気・光の粒 ----------
  const R = (a, b) => a + Math.random() * (b - a);
  function vapor(n) { for (let i = 0; i < n; i++) parts.push({ k: 'v', x: POT[0] + R(-80, 80), y: POT[1] + R(-34, 24), vx: R(-12, 14), vy: R(-78, -40), r: R(14, 28), t: 0, life: R(1.6, 2.6) }); }
  function motes(x, y, n, c, v) { for (let i = 0; i < n; i++) { const a = R(-2.8, -.3); parts.push({ k: 'm', c, x, y, vx: Math.cos(a) * R(30, 120) * v, vy: Math.sin(a) * R(40, 130) * v, r: R(2.5, 5), t: 0, life: R(.5, 1) }); } }
  function tick(dt, a) {
    A = a; const L = Object.values(A.people), st = L.some(p => p.st === 'at' && p.draw && p.draw.kind === 'stir');
    puffT -= dt; if (puffT <= 0) { puffT = st ? .16 : .42; vapor(1); }
    for (const p of L) {
      const D = p.draw; if (p.st !== 'at' || !D || !D.kind) { p.lastK = null; continue; }
      if (D.k !== p.lastK) {
        if (D.kind === 'grind' && (D.k === 9 || D.k === 11)) motes(D.tip[0], D.tip[1] - 34, 7, '150,215,110', 1);
        if (D.kind === 'check' && D.k >= 5 && D.k <= 8) motes(D.tip[0], D.tip[1] - 30, 3, '150,255,235', .7);
        if (D.kind === 'stir' && D.k % 3 === 0) motes(D.tip[0], D.tip[1], 2, '170,255,225', .8);
        p.lastK = D.k;
      }
    }
    for (const q of parts) { q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; if (q.k === 'm') q.vy += 120 * dt; }
    parts = parts.filter(q => q.t < q.life).slice(-120);
  }
  // ---------- 描く ----------
  function windowSky(s) {
    const ctx = A.ctx, w = WIN; ctx.save(); ctx.beginPath(); ctx.moveTo(w.x - w.rx, w.bottom); ctx.lineTo(w.x - w.rx, w.y); ctx.ellipse(w.x, w.y, w.rx, w.ry, 0, Math.PI, Math.PI * 2); ctx.lineTo(w.x + w.rx, w.bottom); ctx.closePath(); ctx.clip();
    A.sky(s, w.y - w.ry, w.bottom, [[w.x - w.rx, w.y - w.ry, w.rx * 2, w.bottom - w.y + w.ry]]);
    if (s.dark > .5) { ctx.fillStyle = '#fff'; for (let i = 0; i < 16; i++) { ctx.globalAlpha = (.35 + .35 * Math.sin(A.t * 1.4 + i * 2.1)) * s.dark; const x = w.x - w.rx + (i * 97 % 328), y = w.y - w.ry + 12 + (i * 61 % 250); ctx.fillRect(x, y, 3, 3); } }
    else { ctx.globalAlpha = .20; ctx.fillStyle = '#fff'; for (const x of [-120, 40]) { ctx.beginPath(); ctx.moveTo(w.x + x, w.y - w.ry); ctx.lineTo(w.x + x + 46, w.y - w.ry); ctx.lineTo(w.x + x - 60, w.bottom); ctx.lineTo(w.x + x - 106, w.bottom); ctx.closePath(); ctx.fill(); } }      // ガラスに映る光
    ctx.restore(); ctx.globalAlpha = 1;
  }
  /** 大釜と、中の薬（渦・泡）。top を渡すと、その高さから下だけ描く（棒の先を薬の中に隠す） */
  function pot(dark, busy, top) {
    const ctx = A.ctx, [x, y, rx, ry] = POT, t = A.t; ctx.save(); ctx.beginPath(); ctx.rect(x - 170, top || 0, 340, A.H); ctx.clip();
    A.layer('pot', dark, 1, [x - 150, 780, 300, 300]);
    ctx.beginPath(); ctx.ellipse(x, y, rx - 6, ry - 5, 0, 0, 7); ctx.clip(); ctx.lineCap = 'round';
    for (let i = 0; i < 5; i++) { const a = t * (busy ? 1.9 : .5) + i * 1.26, k = .30 + i * .145; ctx.globalAlpha = .5; ctx.strokeStyle = i % 2 ? '#bffbe8' : '#128f80'; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(x, y, rx * k, ry * k, 0, a, a + 1.5); ctx.stroke(); }
    for (let i = 0; i < 9; i++) { const u = (t * (busy ? .9 : .55) + i * .37) % 1, n = Math.floor(t * (busy ? .9 : .55) + i * .37), a = (n * 2.4 + i * 1.7) % 6.28, k = .25 + ((n * 37 + i * 53) % 60) / 100, bx = x + Math.cos(a) * rx * k, by = y + Math.sin(a) * ry * k, r = 3 + u * 9; ctx.globalAlpha = u < .85 ? .85 : .85 * (1 - u) / .15; ctx.fillStyle = 'rgba(190,255,236,.45)'; ctx.strokeStyle = '#e2fff6'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(bx, by, r, 0, 7); ctx.fill(); ctx.stroke(); }
    ctx.restore(); ctx.globalAlpha = 1;
  }
  /** 棒の入った所の波の輪と、棒のあとに残る筋 */
  function wave(p) {
    const ctx = A.ctx, [x, y] = p.draw.tip; ctx.save(); ctx.beginPath(); ctx.ellipse(POT[0], POT[1], POT[2] - 6, POT[3] - 5, 0, 0, 7); ctx.clip(); ctx.strokeStyle = '#e4fff7';
    for (let i = 0; i < 3; i++) { const u = (A.t * 1.1 + i / 3) % 1; ctx.globalAlpha = (1 - u) * .85 * p.fade; ctx.lineWidth = 4 - 2 * u; ctx.beginPath(); ctx.ellipse(x, y + 4, 10 + u * 42, 5 + u * 22, 0, i ? 0 : Math.PI * 1.9, i ? 7 : Math.PI * 3.1); ctx.stroke(); }
    ctx.restore(); ctx.globalAlpha = 1;
  }
  /** 朝日と夕日: 窓から床へのびる光。釜と結晶の色は、そのあとで少し足す */
  function beam(s, dark) {
    const w = Math.max(0, 1 - parseInt(s.sun.slice(5, 7), 16) / 255) * (1 - dark * .8); if (w < .04) return 0; const ctx = A.ctx, c = s.sun.slice(1).match(/../g).map(h => parseInt(h, 16)).join();
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (const [x0, x1] of [[376, 474], [488, 592], [606, 704]]) { const g = ctx.createLinearGradient(0, 560, 0, 1330); g.addColorStop(0, `rgba(${c},${(.42 * w).toFixed(3)})`); g.addColorStop(1, `rgba(${c},0)`); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x0, 560); ctx.lineTo(x1, 560); ctx.lineTo(x1 + (x1 - 540) * .5 + 130, 1330); ctx.lineTo(x0 + (x0 - 540) * .5 + 130, 1330); ctx.closePath(); ctx.fill(); }
    ctx.restore(); return w;
  }
  function draw(a, dark, s, L) {
    A = a; const ctx = A.ctx, t = A.t, at = (k) => L.find(p => p.st === 'at' && p.draw.kind === k), busy = !!at('stir'), pulse = .8 + .2 * Math.sin(t * 1.7);
    A.layer('', dark, 1); windowSky(s); A.layer('ribs', dark, 1, [300, 60, 480, 400]);
    A.glow(CRYSTAL[0], CRYSTAL[1], 300, '70,170,255', (.20 + .26 * dark) * pulse); A.layer('crys', dark, 1, [400, 300, 280, 270]); A.glow(CRYSTAL[0], CRYSTAL[1] + 20, 150, '120,215,255', (.16 + .14 * dark) * pulse);
    for (const [x, y] of LAMPS) A.glow(x, y, 95 + 6 * Math.sin(t * 5 + x), '255,190,100', .14 + .46 * dark);
    A.glow(CANDLE[0], CANDLE[1], 80 + 5 * Math.sin(t * 8), '255,190,110', .12 + .4 * dark);
    for (const [k, r] of [['grind', [730, 1130, 180, 140]], ['check', [215, 1100, 140, 170]]]) { const p = at(k); A.layer(k === 'grind' ? 'mortar' : 'flask', dark, p ? 1 - p.fade : 1, r); }      // 使っていない道具は、台の上に置いてある
    let done = false; const putPot = () => { if (done) return; done = true; A.glow(540, 1030, 110, '255,120,40', (.22 + .2 * dark) * (.85 + .15 * Math.sin(t * 9))); pot(dark, busy); };
    for (const p of L) {
      if (p.draw.z >= 1009) putPot();
      A.drawHero(p, dark * .62, (.2 + .5 * dark) * .5);
      if (p.st === 'at' && p.draw.kind === 'stir') { pot(dark, busy, p.draw.tip[1] + 4); wave(p); }
    }
    putPot(); A.glow(POT[0], POT[1], 260, '60,235,190', (.13 + .24 * dark) * (busy ? 1.2 : .9) * pulse);
    const c = at('check'); if (c && c.draw.k >= 2 && c.draw.k <= 11) A.glow(c.draw.tip[0], c.draw.tip[1], 95, '90,255,230', (.2 + .25 * dark) * c.fade);
    for (const q of parts) {
      const u = q.t / q.life;
      if (q.k === 'm') { ctx.globalAlpha = 1 - u * u; ctx.fillStyle = `rgb(${q.c})`; ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, 7); ctx.fill(); }
      else { const r = q.r * (1.2 + u * 1.9), g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r), k = dark > .5 ? '120,225,205' : '205,250,240'; g.addColorStop(0, `rgba(${k},.6)`); g.addColorStop(.5, `rgba(${k},.3)`); g.addColorStop(1, `rgba(${k},0)`); ctx.globalAlpha = Math.min(1, u * 4) * (1 - u) * .8; ctx.fillStyle = g; ctx.fillRect(q.x - r, q.y - r, r * 2, r * 2); }
    }
    ctx.globalAlpha = 1; A.sun(s, dark, 1.33); const w = beam(s, dark); if (w) { A.glow(POT[0], POT[1], 230, '60,235,190', .22 * w); A.glow(CRYSTAL[0], CRYSTAL[1], 210, '70,180,255', .26 * w); }
  }
  root.AlchRoom = root.Interior.make({ id: 'alchroom', files: ['', 'pot_', 'ribs_', 'crys_', 'mortar_', 'flask_'].flatMap(k => [k + 'day', k + 'night']), need: ['day', 'pot_day', 'ribs_day', 'crys_day'], people: () => root.Room.inside('alchemy'), ready: (id) => !SP.hasWork(id, 'alch') || SP.workReady(id, 'alch'),
    door: DOOR, spotFor, standAt, pathTo, standing: (s) => s.kind === 'view', doing, pose, stay, tick, draw, reset() { parts = []; } });
})(window);
