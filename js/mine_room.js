/* 星喚の塔 — 採掘場の中（第112版）。待機室で採掘場をタップすると開く。
   部屋の絵（img/mineroom/。Blender作業用/15_星喚の塔の採掘場/scripts/make_mine.py）の上で、採掘の仕事の英雄が
   つるはしで岩を掘る・シャベルで鉱石を台車に積む・台車を押して受け箱へ運ぶ。見学の英雄も来る。
   だれが中にいるかは待機室（Room.inside('mine')）が決める。台車と鉱石は見た目だけで、鉱石の数は変わらない */
(function (root) {
  'use strict';
  const SP = root.Sprites, K = 4.4;
  // 部屋の中の位置（絵の 1080×1800 の目盛り。make_mine.py の POS から）
  const DOOR = [540, 585], LAMPS = [[64, 761], [1016, 761], [64, 1431], [1016, 1431], [347, 355], [733, 355], [498, 1590]], GATE = [369, 214, 343, 336], CROSS = 590;
  /** 掘る所: x = つるはしの先が当たる所、y = 足もとの高さ */
  const SEAMS = [{ x: 168, y: 772, flip: -1, c: '#7cc8ff' }, { x: 912, y: 772, flip: 1, c: '#7cc8ff' }, { x: 168, y: 1532, flip: -1, c: '#7cc8ff' }, { x: 912, y: 1532, flip: 1, c: '#ffc06a' }];
  const VIEWS = [{ x: 420, y: 740, flip: -1 }, { x: 740, y: 905, flip: -1 }, { x: 430, y: 1290, flip: -1 }, { x: 760, y: 1235, flip: 1 }, { x: 505, y: 1450, flip: -1 }, { x: 695, y: 1480, flip: 1 }];
  // 台車: x = 真ん中。HOME で積んで、DUMP で受け箱にあける。PIV = 荷台の右下の角（x からのずれと高さ）
  const TRACK = 1060, HOME = 440, DUMP = 778, HANDLE = -146, PIV = [96, 1036], PILE = [268, 1122], BIN = [985, 984], TUB_TOP = 919, SCOOPS = 6;
  const V = { push: 135, pull: 165 }, TILT = 2.5;
  let A = null, parts = [], cart = null;
  const R = (a, b) => a + Math.random() * (b - a);
  const reset = () => { parts = []; const n = Math.floor(Math.random() * 3); cart = { x: HOME, n, tilt: 0 }; };
  const TEXT = { load: '鉱石を積む', push: '台車を押す', tip: '鉱石をあける', pull: '台車をもどす' };
  const doing = (p) => p.leaving ? '外へ出る' : p.spot && p.spot.kind === 'cart' && p.job && p.came ? TEXT[p.job.k] : p.st !== 'at' || !p.spot ? '歩いている' : p.spot.kind === 'seam' ? 'つるはしで掘る' : '見学している';
  const grip = (p, n) => SP.workGrip(p.id, 'mine', n), off = (g) => [(g.tip[0] - g.floor[0]) * K, (g.tip[1] - g.floor[1]) * K];
  /** 次にすること: 台車が受け箱の側にあれば引いてもどす、いっぱいなら押す、それ以外は積む */
  function plan(p) {
    const s = p.spot, k = cart.x > HOME + 1 ? (cart.n ? 'push' : 'pull') : cart.n >= SCOOPS ? 'push' : 'load', g = grip(p, k === 'load' ? 'load_2' : 'push_0');
    p.job = { k, t: 0, d: 0 }; s.pos = k === 'load' ? [PILE[0] + 6 - (g ? off(g)[0] : 120), PILE[1] - 2] : [cart.x + HANDLE - (g ? off(g)[0] : 56), TRACK];
  }
  function spotFor(p, act, a) {
    A = a; p.came = false; p.job = null; p.stint = R(24, 38);
    const v = () => { const f = A.free('view', VIEWS); return f.length ? { kind: 'view', i: A.pick(f) } : null; };
    if (act !== 'mine-work') return v();
    const f = A.free('seam', SEAMS), c = SP.hasWork(p.id, 'mine') && A.free('cart', [0]).length, others = Object.values(A.people).filter(o => o !== p && o.spot && o.spot.kind === 'seam').length;
    if (c && (!f.length || others || Math.random() < .5)) { p.spot = { kind: 'cart', i: 0 }; plan(p); return p.spot; }
    return f.length ? seam(p, A.pick(f)) : v();
  }
  function seam(p, i) { const q = SEAMS[i], g = grip(p, 'pick_7'); return { kind: 'seam', i, pos: [q.x - q.flip * (g ? off(g)[0] : 118), q.y] }; }
  const standAt = (s) => s.pos || [VIEWS[s.i].x, VIEWS[s.i].y];
  /** 道: 線路の奥と手前は、板の通り道（CROSS）で行き来する。鉱石を積む所へは台車の奥を回る */
  function pathTo(p, to) {
    const out = [], left = (x, y) => x < 330 && y > 960 && y < 1200, exit = left(p.x, p.y), enter = left(to[0], to[1]); let x = p.x, y = p.y;
    const go = (a, b) => { if (Math.abs(a - x) > 2 || Math.abs(b - y) > 2) { out.push([a, b]); x = a; y = b; } };
    if (exit && enter) { go(...to); return out; }
    if (exit) { go(130, y); go(130, 940); }
    const ty = enter ? 940 : to[1], cross = (y < TRACK) !== (ty < TRACK);
    if (cross) { go(CROSS, y); go(CROSS, ty); } else if (Math.abs(ty - y) > 3) { const lane = to[1] < TRACK && Math.abs(to[0] - 540) < 3 ? 540 : y < 620 ? 540 : CROSS; go(lane, y); go(lane, ty); }
    if (enter) { go(130, 940); go(130, to[1]); } go(...to); return out;
  }
  const near = () => Object.values(A.people).some(o => o.st !== 'at' && !o.wait && Math.abs(o.x - CROSS) < 30 && o.y > TRACK - 178 && o.y < TRACK + 158);
  /** ほかの人が歩いているあいだは、仕事を移らない（通り道で重ならないように） */
  const busy = (p) => Object.values(A.people).some(o => o !== p && o.st !== 'at');
  function leaveCart(p) { p.job = null; p.came = false; }
  function stay(p, dt, a) {
    A = a; if (p.leaving) return; p.stint -= dt; const s = p.spot;
    if (s.kind === 'cart') {
      const j = p.job; p.came = true; j.t += dt;
      if (j.k === 'load') {
        const k = frame(p); if (k === 7 && j.last !== 7) { toss(p); cart.n = Math.min(SCOOPS, cart.n + 1); } const end = j.last === 10 && k === 0; j.last = k;
        if (end && cart.n >= SCOOPS) { plan(p); p.path = [s.pos.slice()]; p.st = 'walk'; } return;
      }
      if (j.k === 'push' || j.k === 'pull') {
        const to = j.k === 'push' ? DUMP : HOME, sg = Math.sign(to - cart.x); if (!j.d && near()) return;      // 通り道に人がいたら待ってから動かす
        const v = V[j.k] * Math.min(1, .35 + j.d / 60, .3 + Math.abs(to - cart.x) / 70), dx = Math.min(Math.abs(to - cart.x), v * dt); cart.x += sg * dx; p.x += sg * dx; j.d += dx; s.pos = [p.x, p.y];
        if (Math.abs(cart.x - to) > .01) return;
        if (j.k === 'push') { p.job = { k: 'tip', t: 0, d: 0, was: j.d }; return; }
        if (p.stint <= 0 && !busy(p)) { const f = A.free('seam', SEAMS); p.stint = R(24, 38); if (f.length) { leaveCart(p); p.spot = seam(p, A.pick(f)); p.path = pathTo(p, p.spot.pos); p.st = 'walk'; return; } }
        plan(p); p.path = [s.pos.slice()]; p.st = 'walk'; return;
      }
      if (j.t < TILT) { const u = j.t / TILT, was = cart.n; if (u > .3) cart.n = Math.min(cart.n, Math.max(0, Math.ceil(SCOOPS * (1 - (u - .3) / .3)))); if (was) pour(was - cart.n); return; }
      cart.n = 0; p.job = { k: 'pull', t: 0, d: 0 }; return;
    }
    if (s.kind !== 'seam' || p.stint > 0 || !/_0$/.test(p.draw.pose)) return;
    if (busy(p)) { p.stint = R(1.5, 5); return; }
    p.stint = R(24, 38); const f = A.free('seam', SEAMS), c = SP.hasWork(p.id, 'mine') && A.free('cart', [0]).length; if (!c && !f.length) return;
    if (c) { p.spot = { kind: 'cart', i: 0 }; plan(p); } else p.spot = seam(p, A.pick(f));
    p.path = pathTo(p, p.spot.pos); p.st = 'up'; p.fade = 0;
  }
  const frame = (p) => +SP.workPose(p.id, 'load', p.pt).split('_')[1];
  const from = (p, n, g, flip, o) => Object.assign({ pose: n, flip, hip: g.floor, at: [p.x, p.y], z: p.y, shadow: true }, o);
  function pose(p) {
    const s = p.spot, rest = (flip) => ({ pose: 'rest_' + SP.restFrame(p.id, p.pt), flip, hip: [48, 96], at: [p.x, p.y], z: p.y, stand: true });
    if (s.kind === 'view') return rest(VIEWS[s.i].flip);
    if (s.kind === 'seam') {
      const q = SEAMS[s.i], n = SP.workPose(p.id, 'pick', p.pt), g = grip(p, n); if (g) { const d = off(g); return from(p, n, g, q.flip, { k: +n.split('_')[1], kind: 'pick', tip: [p.x + d[0] * q.flip, p.y + d[1]] }); }
      return Object.assign(rest(q.flip), { pose: Math.floor(p.pt * 1.8) % 2 ? 'atk0' : 'idle0' });       // 絵が届くまで・採掘の絵がない英雄
    }
    const j = p.job, n = j.k === 'load' ? SP.workPose(p.id, 'load', p.pt) : 'push_' + (j.k === 'tip' || !j.d ? 0 : ((Math.floor(j.d / 23) * (j.k === 'pull' ? -1 : 1)) % 8 + 8) % 8), g = grip(p, n);
    return g ? from(p, n, g, 1, j.k === 'load' ? { kind: j.k } : { kind: j.k, z: TRACK + 29 }) : rest(1);      // 取っ手をにぎる手は、台車より手前
  }
  /** 台車が通り道をふさぐあいだ、渡る人は手前で待つ */
  function walk(p) { return p.wait ? { pose: 'rest_0', flip: p.face, hip: [48, 96], at: [p.x, p.y], z: p.y, stand: true } : null; }
  // ---------- 火花・石のかけら・土ぼこり ----------
  function chips(x, y, n, dir, c) {
    for (let i = 0; i < n; i++) { const a = R(-2.5, -.6), v = R(130, 380); parts.push({ k: 's', x, y, vx: Math.cos(a) * v * .8 - dir * 60, vy: Math.sin(a) * v, t: 0, life: R(.2, .42), floor: y + 150 }); }
    for (let i = 0; i < n * .6; i++) parts.push({ k: 'r', x, y, vx: -dir * R(20, 190), vy: R(-330, -120), t: 0, life: R(.8, 1.3), floor: y + R(95, 140), r: R(4, 9), a: R(0, 6), c: Math.random() < .45 ? c : '#8b8490' });
    dust(x, y, 3);
  }
  function dust(x, y, n) { for (let i = 0; i < n; i++) parts.push({ k: 'd', x: x + R(-26, 26), y: y + R(-8, 8), vx: R(-26, 26), vy: R(-44, -14), r: R(12, 24), t: 0, life: R(.6, 1.1) }); }
  const lump = (o) => parts.push(Object.assign({ k: 'o', t: 0, r: R(10, 17), a: R(0, 6), c: Math.random() < .5 ? '#5fb4ec' : '#7a747f' }, o));
  /** 弧をえがいて、ちょうど life 秒後に (x1, y1) へ落ちる */
  function fly(x, y, x1, y1, life, g) { lump({ x, y, vx: (x1 - x) / life, vy: (y1 - y - g * life * life / 2) / life, g, life }); }
  function toss(p) { const g = grip(p, 'load_6'), d = off(g); for (let i = 0; i < 6; i++) fly(p.x + d[0] - 8 + R(-14, 14), p.y + d[1] + R(-12, 6), cart.x + R(-56, 56), TUB_TOP + R(4, 22), R(.34, .46), 1500); }
  function pour(n) { for (let i = 0; i < n * 6; i++) fly(cart.x + PIV[0] + R(26, 62), PIV[1] - R(30, 90), BIN[0] + R(-48, 44), BIN[1] + R(-22, 26), R(.3, .55), 1300); if (n) dust(BIN[0], BIN[1] - 6, 3); }
  function tick(dt, a) {
    A = a; const L = Object.values(A.people), m = L.find(p => p.spot && p.spot.kind === 'cart' && p.st === 'at' && p.job), moving = m && (m.job.k === 'push' || m.job.k === 'pull') && m.job.d > 0;
    if (m && m.job.k === 'tip') { const u = m.job.t / TILT, e = u < .3 ? u / .3 : u < .68 ? 1 : Math.max(0, 1 - (u - .68) / .28); cart.tilt = e * e * (3 - 2 * e); } else cart.tilt = Math.max(0, cart.tilt - dt * 2);
    if (moving) { cart.puff = (cart.puff || 0) - dt; if (cart.puff < 0) { cart.puff = .16; parts.push({ k: 'd', x: cart.x + R(-80, 70), y: TRACK + 24, vx: R(-16, 16), vy: R(-22, -8), r: R(8, 15), t: 0, life: .55 }); } }
    for (const p of L) {
      const q = p.path[0], cross = p.st === 'walk' && q && Math.abs(p.x - CROSS) < 30 && Math.abs(q[0] - p.x) < 3 && (p.y - TRACK) * (q[1] - TRACK) < 0 && Math.abs(p.y - TRACK - (p.y < TRACK ? -195 : 175)) < 16;
      p.wait = !!(cross && (moving || (m && Math.abs(m.x - CROSS) < 80))); p.slow = p.wait ? .001 : 1;
      const D = p.draw; if (p.st !== 'at' || !D || D.kind !== 'pick') { p.lastK = null; continue; }
      if (D.k !== p.lastK) { if (D.k === 7) { const s = SEAMS[p.spot.i]; chips(D.tip[0], D.tip[1], 9, s.flip, s.c); p.flash = 1; } p.lastK = D.k; }
      p.flash = Math.max(0, (p.flash || 0) - dt * 5);
    }
    for (const q of parts) {
      q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt;
      if (q.k === 'd') { q.vx *= 1 - dt; continue; } q.vy += (q.g || 900) * dt; if (q.a != null) q.a += dt * 6;
      if (q.floor && q.y > q.floor) { q.y = q.floor; q.vy *= -.3; q.vx *= .45; if (q.a != null) q.a -= dt * 6; }
    }
    parts = parts.filter(q => q.t < q.life).slice(-170);
  }
  // ---------- 描く ----------
  function stone(q, al) { const ctx = A.ctx; ctx.save(); ctx.globalAlpha = al; ctx.translate(q.x, q.y); ctx.rotate(q.a); ctx.beginPath(); for (let i = 0; i < 6; i++) { const r = q.r * (i % 2 ? .8 : 1.05); ctx[i ? 'lineTo' : 'moveTo'](Math.cos(i * 1.047) * r, Math.sin(i * 1.047) * r); } ctx.closePath(); ctx.fillStyle = q.c; ctx.fill(); ctx.strokeStyle = '#1a141c'; ctx.lineWidth = 2.5; ctx.stroke(); ctx.restore(); }
  function drawCart(dark) {
    const ctx = A.ctx, dx = cart.x - HOME, box = [HOME - 185, 790, 340, 330], lv = cart.n ? Math.min(3, Math.ceil(cart.n / 2)) : 0, bob = cart.tilt ? 0 : Math.sin(cart.x / 11) * 1.6;
    ctx.fillStyle = 'rgba(0,0,0,.30)'; ctx.beginPath(); ctx.ellipse(cart.x, TRACK + 24, 128, 30, 0, 0, 7); ctx.fill();
    A.layer('base', dark, 1, box, 0, [dx, bob]);
    ctx.save(); ctx.translate(cart.x + PIV[0], PIV[1] + bob); ctx.rotate(cart.tilt * .82); ctx.translate(-HOME - PIV[0], -PIV[1]); A.layer('tub' + lv, dark, 1, box); ctx.restore();
  }
  /** 出口から差す光（昼は太陽、夜は弱い月明かり） */
  function shaft(s, dark) {
    const ctx = A.ctx, [x, y, w, h] = GATE, day = 1 - dark, c = s.sun === '#ffffff' ? '#fff0cc' : s.sun; ctx.save(); ctx.globalCompositeOperation = 'lighter';
    // 細い帯から広い帯まで重ねて、ふちをぼかす
    for (let k = 0; k < 7; k++) { const e = (k - 3) * 17, g = ctx.createLinearGradient(0, y + h - 6, 0, y + h + 540); g.addColorStop(0, day > .5 ? c : '#5d78c8'); g.addColorStop(.55, day > .5 ? '#4a4230' : '#1a2238'); g.addColorStop(1, '#000'); ctx.globalAlpha = (.052 * day + .022 * dark) * (s.sun === '#ffffff' ? 1 : 1.55); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x + 6, y + h); ctx.lineTo(x + w - 6, y + h); ctx.lineTo(x + w + 50 + e * 1.6, y + h + 540); ctx.lineTo(x - 50 - e * 1.6, y + h + 540); ctx.closePath(); ctx.fill(); }
    ctx.restore();
    // 出口の外: 奥ほど空の色にかすみ、梁のすぐ下は影になる。朝と夕方は日の色に染まる
    ctx.save(); ctx.beginPath(); ctx.moveTo(x + 62, y); ctx.lineTo(x + w - 62, y); ctx.lineTo(x + w - 5, y + 42); ctx.lineTo(x + w - 5, y + h - 4); ctx.lineTo(x + 5, y + h - 4); ctx.lineTo(x + 5, y + 42); ctx.closePath(); ctx.clip();
    if (s.sun !== '#ffffff') { ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = .95 * (1 - dark * .7); ctx.fillStyle = s.sun; ctx.fillRect(x, y, w, h); ctx.globalCompositeOperation = 'source-over'; }
    let g = ctx.createLinearGradient(0, y, 0, y + h * .8); g.addColorStop(0, s.top); g.addColorStop(.35, s.bottom); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.globalAlpha = .92 - .25 * dark; ctx.fillStyle = g; ctx.fillRect(x, y, w, h * .8);
    g = ctx.createLinearGradient(0, y, 0, y + 46); g.addColorStop(0, 'rgba(20,10,8,.6)'); g.addColorStop(1, 'rgba(20,10,8,0)'); ctx.globalAlpha = 1; ctx.fillStyle = g; ctx.fillRect(x, y, w, 46); ctx.restore();
  }
  const GEMS = [[144, 690], [101, 751], [75, 658], [936, 690], [979, 751], [1005, 658], [144, 1451], [101, 1511], [75, 1418], [936, 1451, 1], [979, 1511, 1], [1005, 1418, 1], [122, 151], [229, 315], [79, 323], [861, 167], [990, 282], [829, 348, 1], [422, 100], [701, 110]];
  function draw(a, dark, s, L) {
    A = a; const ctx = A.ctx, t = A.t; A.layer('', dark, 1); shaft(s, dark);
    LAMPS.forEach(([x, y], i) => A.glow(x, y, (i === 6 ? 95 : 120) + 7 * Math.sin(t * 5 + x), '255,180,90', (.20 + .34 * dark) * (i === 6 ? .6 : 1)));
    GEMS.forEach(([x, y, o], i) => { const u = .5 + .5 * Math.sin(t * 1.1 + i * 2.1); A.glow(x, y, 62 + 12 * u, o ? '255,170,70' : '80,170,255', (.12 + .30 * dark) * (.55 + .45 * u)); if ((t * .22 + i * .37) % 1 < .07) twinkle(x + (i % 3 - 1) * 12, y - 8, ((t * .22 + i * .37) % 1) / .07); });
    const Q = L.map(p => ({ z: p.draw.z, f: () => { const w = Math.min(...LAMPS.map(q => Math.hypot(p.x - q[0], (p.y - 170 - q[1]) * .8))); A.drawHero(p, dark * .46 + .06, (.15 + .8 * dark) * Math.max(.6, 1.7 - w / 330)); } }));
    Q.push({ z: TRACK + 28, f: () => drawCart(dark) }, { z: PILE[1] + 2, f: () => A.layer('pile', dark, 1) }); Q.sort((m, n) => m.z - n.z); for (const q of Q) q.f();
    for (const p of L) if (p.flash) A.glow(p.draw.tip ? p.draw.tip[0] : p.x, p.draw.tip ? p.draw.tip[1] : p.y, 85, '255,225,160', .55 * p.flash);
    for (const p of L) if (p.flash && p.spot && p.spot.kind === 'seam') { const q = SEAMS[p.spot.i]; A.glow(q.x + q.flip * 14, q.y - 116, 60, q.c === '#ffc06a' ? '255,190,90' : '130,210,255', .8 * p.flash); }
    for (const q of parts) {
      const u = q.t / q.life;
      if (q.k === 's') { ctx.globalAlpha = 1 - u * u; ctx.strokeStyle = u < .5 ? '#fff3c0' : '#ffc24d'; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.vx * .022, q.y - q.vy * .022); ctx.stroke(); }
      else if (q.k === 'd') { const r = q.r * (1 + u * 1.2); ctx.globalAlpha = (1 - u) * .34; ctx.fillStyle = dark > .5 ? '#7d6a60' : '#b9a18a'; ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, 7); ctx.fill(); }
      else stone(q, q.k === 'o' ? 1 : Math.min(1, (1 - u) * 3));
    }
    if (dark < .6) for (let i = 0; i < 16; i++) { const u = (t * .03 + i * .137) % 1; ctx.globalAlpha = Math.sin(u * Math.PI) * .4 * (1 - dark); ctx.fillStyle = '#fff3cf'; ctx.fillRect(380 + (i * 83 % 330) + Math.sin(t * .5 + i) * 18, 380 + u * 560, 4, 4); }      // 差しこむ光の中のほこり
    ctx.globalAlpha = 1; A.sun(s, dark, .45);
  }
  function twinkle(x, y, u) { const ctx = A.ctx, r = 17 * Math.sin(u * Math.PI); ctx.globalAlpha = .9; ctx.fillStyle = '#f2fbff'; ctx.beginPath(); ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.quadraticCurveTo(x, y, x, y + r); ctx.quadraticCurveTo(x, y, x - r, y); ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill(); ctx.globalAlpha = 1; }
  reset();
  root.MineRoom = root.Interior.make({ id: 'mineroom', files: ['', 'pile_', 'base_', 'tub0_', 'tub1_', 'tub2_', 'tub3_'].flatMap(k => [k + 'day', k + 'night']), need: ['day', 'pile_day', 'base_day', 'tub0_day', 'tub1_day', 'tub2_day', 'tub3_day'], people: () => root.Room.inside('mine'), ready: (id) => !SP.hasWork(id, 'mine') || SP.workReady(id, 'mine'),
    door: DOOR, spotFor, standAt, pathTo, standing: (s) => s.kind === 'view', doing, pose, walk, stay, tick, draw, reset });
  root.MineRoom.cart = () => ({ x: Math.round(cart.x), n: cart.n, tilt: +cart.tilt.toFixed(2) });      // テスト用
})(window);
