/* 星喚の塔 — 鍛冶場の中（第110版）。待機室で鍛冶場をタップすると開く。
   部屋の絵（img/smithy/。Blender作業用/12_星喚の塔の鍛冶場/scripts/make_forge.py）の上で、鍛冶の仕事の英雄が
   槌を打つ・ふいごを引く・焼き入れをする。見学の英雄も来る。だれが中にいるかは待機室（Room.inSmithy）が決める */
(function (root) {
  'use strict';
  const SP = root.Sprites;
  // 部屋の中の位置（絵の 1080×1800 の目盛り。make_forge.py の POS から）
  const TUB = [347, 1297], PULLEY = [870, 270, 18], BOARD = [[853, 487], [860, 497], [862, 507]], FIRE = [540, 512], PAIL = [141, 1347], LAMPS = [[321, 210], [759, 210]], DOOR = [540, 1655];
  // 持ち場: kind = 動き、x・y = 足もと、flip = 向き、lane = そこへ曲がる高さ（真ん中の通路から横へ入る）
  const POSTS = [{ kind: 'hammer', x: 229, y: 1045, flip: 1, lane: 1133 }, { kind: 'bellow', x: 961, y: 700, flip: -1, lane: 775 }, { kind: 'hammer', x: 851, y: 1045, flip: -1, lane: 1133 }, { kind: 'quench', x: 228, y: 1407, flip: 1, lane: 1487 }];
  const VIEWS = [{ x: 640, y: 1235, flip: 1 }, { x: 795, y: 1262, flip: 1 }, { x: 425, y: 790, flip: 1 }, { x: 660, y: 790, flip: -1 }, { x: 640, y: 1510, flip: 1 }, { x: 440, y: 1215, flip: -1 }];
  const TEXT = { hammer: '槌打ち中', bellow: 'ふいごを引く', quench: '焼き入れ中' };
  const PUMP = [2, 2, 1, 0, 0, 0, 1, 1, 2, 2];       // 引く動きのコマごとの、ふいごの縮み（0 = ふくらむ）。鎖を引くと滑車で板が上がり、放すと重しで下がって風が出る
  let A = null, parts = [], blow = 0;
  const post = (s) => s.kind === 'post' ? POSTS[s.i] : VIEWS[s.i];
  const doing = (p) => p.leaving ? '外へ出る' : p.st !== 'at' || !p.spot ? '歩いている' : p.spot.kind === 'post' ? TEXT[POSTS[p.spot.i].kind] : '見学している';
  function spotFor(p, act, a) {
    A = a; const v = () => { const f = A.free('view', VIEWS); return f.length ? { kind: 'view', i: A.pick(f) } : null; };
    if (act !== 'smith') return v();
    const f = A.free('post', POSTS); if (!f.length) return v();
    p.stint = 24 + Math.random() * 14; return { kind: 'post', i: f[0] };
  }
  /** 持ち場にしばらくいたら、空いている別の仕事に移る */
  function stay(p, dt, a) {
    A = a; if (p.act !== 'smith' || p.leaving) return; p.stint -= dt; if (p.stint > 0) return;
    const f = A.free('post', POSTS), now = p.spot.kind === 'post' ? POSTS[p.spot.i].kind : '', g = f.filter(i => POSTS[i].kind !== now);
    if (now === 'quench' && !/_(0|15)$/.test(p.draw.pose)) return;                          // 焼き入れは、きりのよい所まで続ける
    p.stint = 24 + Math.random() * 14; if (!g.length) return;
    const s = { kind: 'post', i: A.pick(g) }; p.path = pathTo(p, standAt(s)); p.spot = s; p.st = 'up'; p.fade = 0;
  }
  const standAt = (s) => { const q = post(s); return [q.x, q.y]; };
  const laneOf = (x, y) => { const q = POSTS.find(o => Math.abs(o.x - x) < 3 && Math.abs(o.y - y) < 3); return q ? q.lane : y; };
  /** 真ん中の通路を通る道。持ち場へは、道具の手前（lane）から回りこむ */
  function pathTo(p, to) {
    const out = [], q = p.path && p.path.length && Math.abs(p.x - 540) > 3 ? POSTS.find(o => Math.abs(o.x - p.x) < 3 && p.y >= o.y - 3 && p.y <= o.lane + 3) : null, l0 = q ? q.lane : laneOf(p.x, p.y), l1 = laneOf(to[0], to[1]);
    if (Math.abs(p.x - 540) > 3) { if (Math.abs(l0 - p.y) > 3) out.push([p.x, l0]); out.push([540, l0]); }
    out.push([540, l1]); if (Math.abs(to[0] - 540) > 3) out.push([to[0], l1]); if (Math.abs(to[1] - l1) > 3) out.push(to); return out;
  }
  function pose(p) {
    if (p.spot.kind !== 'post') return { pose: 'rest_' + SP.restFrame(p.id, p.pt), flip: VIEWS[p.spot.i].flip, hip: [48, 96], at: [p.x, p.y], z: p.y, stand: true };
    const q = POSTS[p.spot.i], n = SP.forgePose(p.id, q.kind, p.pt), g = SP.forgeGrip(p.id, n);
    if (!g) return { pose: q.kind === 'hammer' && Math.floor(p.pt * 1.8) % 2 ? 'atk0' : 'idle0', flip: q.flip, hip: [48, 96], at: [p.x, p.y], z: p.y, stand: true };       // 絵が届くまで・鍛冶の絵がない英雄
    const k = +n.split('_')[1], tip = [q.x + (g.tip[0] - g.floor[0]) * A.K * q.flip, q.y + (g.tip[1] - g.floor[1]) * A.K];
    return { pose: n, k, kind: q.kind, tip, flip: q.flip, hip: g.floor, at: [q.x, q.y], z: q.y, shadow: true };
  }
  // ---------- 火花・湯気 ----------
  const R = (a, b) => a + Math.random() * (b - a);
  function sparks(x, y, n, f) { for (let i = 0; i < n; i++) { const a = R(-2.9, -.25), v = R(160, 520) * f; parts.push({ k: 's', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * .8, t: 0, life: R(.25, .6), floor: y + R(60, 150) }); } }
  function steam(x, y, n) { for (let i = 0; i < n; i++) parts.push({ k: 'w', x: x + R(-34, 34), y: y + R(-6, 6), vx: R(-14, 20), vy: R(-105, -55), r: R(12, 24), t: 0, life: R(1, 1.9) }); }
  function tick(dt, a) {
    A = a; blow = Math.max(0, blow - dt * 1.1);
    for (const p of Object.values(A.people)) {
      const L = p.draw; if (p.st !== 'at' || !L || !L.kind) { p.lastK = null; continue; }
      if (L.k !== p.lastK) {
        if (L.kind === 'hammer' && L.k === 6) { sparks(L.tip[0], L.tip[1] - 8, 16, 1); p.flash = 1; }
        if (L.kind === 'hammer' && L.k === 10) { sparks(L.tip[0], L.tip[1] - 8, 5, .6); p.flash = .5; }
        if (L.kind === 'quench' && L.k === 5) steam(TUB[0], TUB[1] - 6, 9);
        p.lastK = L.k;
      }
      if (L.kind === 'bellow' && (L.k >= 6 || L.k === 0)) blow = Math.min(1, blow + dt * 3.2);
      if (L.kind === 'quench' && L.k >= 5 && L.k <= 9) { p.stT = (p.stT || 0) - dt; if (p.stT <= 0) { p.stT = L.k < 8 ? .07 : .16; steam(TUB[0], TUB[1] - 6, 1); } }
      p.flash = Math.max(0, (p.flash || 0) - dt * 6);
    }
    for (const q of parts) { q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; if (q.k === 's') { q.vy += 900 * dt; if (q.y > q.floor) { q.y = q.floor; q.vy *= -.35; q.vx *= .5; } } else q.vy *= 1 - dt * .5; }
    parts = parts.filter(q => q.t < q.life).slice(-160);
  }
  // ---------- 描く ----------
  function chain(x0, y0, x, y, bar) {
    const ctx = A.ctx, n = Math.max(2, Math.round((y - y0) / 15)); ctx.lineCap = 'round';
    for (let i = 0; i < n; i++) { const u = (i + .5) / n, cx = x0 + (x - x0) * u, cy = y0 + (y - y0) * u; ctx.beginPath(); ctx.ellipse(cx, cy, i % 2 ? 2.5 : 6, 9, 0, 0, 7); ctx.strokeStyle = '#1d1a20'; ctx.lineWidth = 7; ctx.stroke(); ctx.strokeStyle = '#b4adab'; ctx.lineWidth = 3.2; ctx.stroke(); }
    if (bar) { ctx.beginPath(); ctx.moveTo(x - 46, y + 8); ctx.lineTo(x + 46, y + 8); ctx.strokeStyle = '#241611'; ctx.lineWidth = 17; ctx.stroke(); ctx.strokeStyle = '#8a5730'; ctx.lineWidth = 10; ctx.stroke(); }
  }
  function draw(a, dark, s, L) {
    A = a; const ctx = A.ctx, t = A.t, fl = .85 + .1 * Math.sin(t * 9) + .05 * Math.sin(t * 23), at = (k) => L.find(p => p.st === 'at' && p.draw.kind === k), bl = at('bellow'), qu = at('quench');
    A.layer('', dark, 1);
    A.sky(s, 146, 290, [[108, 146, 70, 58], [190, 146, 70, 58], [108, 216, 70, 72], [190, 216, 70, 72]]);
    A.glow(FIRE[0], FIRE[1] - 30, 330 + 90 * blow, '255,140,50', (.30 + .22 * dark + .30 * blow) * fl);
    ctx.save(); ctx.beginPath(); ctx.moveTo(436, 545); ctx.lineTo(436, 470); ctx.quadraticCurveTo(540, 370, 644, 470); ctx.lineTo(644, 545); ctx.closePath(); ctx.clip(); A.flames(FIRE[0] - 34, FIRE[1], .62, .8 + .35 * blow); A.flames(FIRE[0] + 36, FIRE[1] + 4, .7, .9 + .4 * blow); ctx.restore();
    for (const [x, y] of LAMPS) A.glow(x, y, 95 + 6 * Math.sin(t * 5 + x), '255,190,100', .16 + .5 * dark);
    A.glow(PAIL[0], PAIL[1], 105, '255,130,40', (.22 + .25 * dark) * fl);
    const [px, py, pr] = PULLEY, b = bl ? PUMP[bl.draw.k] : 2, hy = bl ? bl.draw.tip[1] : py + 165;
    A.layer('bell' + b, dark, 1); chain(px - pr, py, BOARD[b][0], BOARD[b][1]); if (!bl) chain(px + pr, py, px + pr, hy, true);
    ctx.beginPath(); ctx.arc(px, py, pr, Math.PI, 0); ctx.strokeStyle = '#1d1a20'; ctx.lineWidth = 10; ctx.stroke(); ctx.strokeStyle = '#b4adab'; ctx.lineWidth = 4; ctx.stroke();
    A.layer('barrel', dark, 1);
    for (const p of L) {
      if (p === bl) chain(px + pr, py, p.draw.tip[0], hy);
      A.drawHero(p, dark * .62, (.25 + .75 * dark) * Math.max(.5, 2.6 - Math.hypot(p.x - FIRE[0], p.y - FIRE[1]) / 380) * (1 + .4 * blow));      // 炉に近いほど、火の色がのる
      if (p === qu) { A.layer('barrel', dark, 1, [0, TUB[1], A.W, 200]); if (p.draw.k >= 5 && p.draw.k <= 9) ripple(p); }              // 水に入った所は、桶と水の絵で隠す
    }
    for (const p of L) if (p.st === 'at' && p.draw.kind) hot(p, dark);
    for (const q of parts) {
      const u = q.t / q.life;
      if (q.k === 's') { ctx.globalAlpha = 1 - u * u; ctx.strokeStyle = u < .35 ? '#fff3c0' : u < .7 ? '#ffc24d' : '#ff7a2a'; ctx.lineWidth = 4.5; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.vx * .022, q.y - q.vy * .022); ctx.stroke(); }
      else { const r = q.r * (1.3 + u * 1.9), c = dark > .5 ? '205,202,216' : '246,248,252', g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r); g.addColorStop(0, `rgba(${c},.75)`); g.addColorStop(.45, `rgba(${c},.42)`); g.addColorStop(1, `rgba(${c},0)`); ctx.globalAlpha = Math.min(1, u * 5) * (1 - u) * .85; ctx.fillStyle = g; ctx.fillRect(q.x - r, q.y - r, r * 2, r * 2); }
    }
    ctx.globalAlpha = 1; A.sun(s, dark, 1.25);
  }
  function ripple(p) { const ctx = A.ctx; for (let i = 0; i < 2; i++) { const u = (A.t * 1.3 + i / 2) % 1; ctx.globalAlpha = (1 - u) * .8 * p.fade; ctx.strokeStyle = '#d8eef5'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(TUB[0], TUB[1], 10 + u * 30, 5 + u * 13, 0, 0, 7); ctx.stroke(); } ctx.globalAlpha = 1; }
  /** 赤く焼けた鉄の明かり */
  function hot(p, dark) {
    const L = p.draw, v = L.kind === 'hammer' ? 1 : L.kind === 'quench' && L.k >= 1 && L.k <= 4 ? 1 : 0; if (!v) return;
    A.glow(L.tip[0], L.tip[1], 80 + 70 * (p.flash || 0), '255,150,60', (.32 + .25 * dark + .35 * (p.flash || 0)) * p.fade);
  }
  root.Smithy = root.Interior.make({ id: 'smithy', files: ['', 'barrel_', 'bell0_', 'bell1_', 'bell2_'].flatMap(k => [k + 'day', k + 'night']), need: ['day', 'barrel_day', 'bell0_day'], people: () => root.Room.inSmithy(), ready: (id) => !SP.hasForgeAnim(id) || SP.forgeReady(id),
    door: DOOR, spotFor, standAt, pathTo, standing: (s) => s.kind === 'view', doing, pose, stay, tick, draw, reset() { parts = []; blow = 0; } });
})(window);
