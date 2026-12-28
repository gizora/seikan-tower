/* 星喚の塔 — 倉庫の中（第111版）。待機室で倉庫をタップすると開く。
   部屋の絵（img/storeroom/。Blender作業用/14_星喚の塔の倉庫/scripts/make_storage.py）の上で、立ち寄った英雄が
   木箱を荷の山から棚へ運んで積み、棚がいっぱいになったら荷の山へ戻す。帳面をつける英雄もいる。
   だれが中にいるかは待機室（Room.inside('storage')）が決める。木箱は見た目だけで、物資の数は変わらない */
(function (root) {
  'use strict';
  const SP = root.Sprites;
  const DOOR = [540, 1655], LAMPS = [[356, 182], [724, 182], [26, 1041], [1054, 1041]], PANES = [[454, 75, 171, 102]];
  // 運ぶ道: y = 真ん中の列、荷の山と棚の x。layout.json と同じ。木箱は 3 列（69 ずつ）
  const TRACKS = [{ y: 850, pile: 105, rack: 966, dir: 1 }, { y: 1290, pile: 975, rack: 114, dir: -1 }], GAP = 69, BOX0 = [540, 1101], ZK = 164.2;
  const SIDE = { pile: { dx: 74, z: .734, kind: 'lift' }, rack: { dx: 85, z: 1.235, kind: 'shelf' } };
  const DUR = { lift: [.16, .22, .22, .13, .14, .10], shelf: [.10, .13, .16, .20, .17, .12] };
  const WRITE = [{ x: 352, y: 690, flip: 1 }, { x: 790, y: 1560, flip: 1 }], VIEWS = [{ x: 690, y: 700, flip: -1 }, { x: 330, y: 1560, flip: -1 }, { x: 640, y: 1570, flip: -1 }, { x: 655, y: 1085, flip: -1 }];      // 帳面は、奥の秤と、手前の樽のそばでつける
  let A = null, box = null, dust = [];
  const reset = () => { dust = []; box = TRACKS.map(() => { const n = Math.floor(Math.random() * 3); return { pile: [0, 1, 2].map(i => i >= n), rack: [0, 1, 2].map(i => i < n), out: true }; }); };
  const count = (L) => L.filter(Boolean).length, rowY = (T, i) => T.y + (i - 1) * GAP;
  const doing = (p) => p.leaving ? '外へ出る' : p.spot && p.spot.kind === 'haul' && p.job && p.came ? '木箱を運ぶ' : p.st !== 'at' || !p.spot ? '歩いている' : p.spot.kind === 'write' ? '帳面をつける' : '見学している';
  const stint = () => 26 + Math.random() * 16;
  /** 次に行く所を決める: 空の手なら木箱のある所、持っていれば向かいの空いている所 */
  function plan(p) {
    const s = p.spot, T = TRACKS[s.i], B = box[s.i]; let side, i;
    if (p.carry) { side = p.from === 'pile' ? 'rack' : 'pile'; i = B[side].indexOf(false); }
    else { if (B.out && !count(B.pile)) B.out = false; else if (!B.out && !count(B.rack)) B.out = true; side = B.out ? 'pile' : 'rack'; i = B[side].lastIndexOf(true); }
    const q = SIDE[side], left = (side === 'pile') === (T.dir > 0); p.job = { side, i, put: !!p.carry, t: 0, flip: left ? -1 : 1 };
    s.pos = [T[side] + (left ? 1 : -1) * q.dx, rowY(T, i)];
  }
  function spotFor(p, act, a) {
    A = a; p.stint = stint(); p.came = false; p.job = null;
    if (SP.hasWork(p.id, 'stor')) {
      const h = A.free('haul', TRACKS), w = A.free('write', WRITE), n = Object.values(A.people).filter(o => o.spot && o.spot.kind === 'haul').length;
      if (h.length && (n === 0 || !w.length || Math.random() < .5)) { const s = { kind: 'haul', i: A.pick(h) }; p.spot = s; plan(p); return s; }
      if (w.length) return { kind: 'write', i: A.pick(w) };
    }
    const v = A.free('view', VIEWS); return v.length ? { kind: 'view', i: A.pick(v) } : null;
  }
  const standAt = (s) => { if (s.pos) return s.pos; const q = (s.kind === 'write' ? WRITE : VIEWS)[s.i]; return [q.x, q.y]; };
  /** 真ん中の通路を通る道。奥の 2 か所へは、秤の手前（770）から回りこむ */
  function pathTo(p, to) {
    const lane = (y) => Math.max(y, 770), a = lane(p.y), b = lane(to[1]), out = []; if (a !== p.y) out.push([p.x, a]);
    if (Math.abs(p.x - 540) > 3) out.push([540, a]); if (Math.abs(b - a) > 3) out.push([540, b]); if (b !== to[1]) out.push([to[0], b]); out.push(to); return out;
  }
  /** 持ち上げる・置くコマ（0〜5）。置くときは逆に進む */
  function frameOf(j) { const D = DUR[SIDE[j.side].kind], up = (j.side === 'pile') !== j.put; let t = j.t, k = 0; const seq = up ? [0, 1, 2, 3, 4, 5] : [5, 4, 3, 2, 1, 0]; for (; k < 5 && t >= D[seq[k]]; k++) t -= D[seq[k]]; return seq[k]; }
  const inHand = (j, f) => j.side === 'pile' ? f >= 2 : f <= 3;                 // そのコマの英雄の絵に、木箱が描いてあるか
  const total = (j) => DUR[SIDE[j.side].kind].reduce((a, b) => a + b, 0);
  function leaveSpot(p) { p.stint = stint(); }
  function stay(p, dt, a) {
    A = a; if (p.leaving) return; p.stint -= dt; const s = p.spot;
    if (s.kind === 'haul') {
      const j = p.job, B = box[s.i]; p.came = true; j.t += dt; const has = inHand(j, frameOf(j)) || (!j.put && j.t >= total(j));
      if (B[j.side][j.i] === has) { B[j.side][j.i] = !has; if (j.put) dustAt(TRACKS[s.i][j.side], rowY(TRACKS[s.i], j.i) - SIDE[j.side].z * ZK); }
      if (j.t < total(j)) return;
      p.carry = !j.put; p.from = j.side; B[j.side][j.i] = j.put;
      if (!p.carry && p.stint <= 0) { const w = A.free('write', WRITE); leaveSpot(p); if (w.length) { p.spot = { kind: 'write', i: A.pick(w) }; p.job = null; p.came = false; p.path = pathTo(p, standAt(p.spot)); p.st = 'walk'; return; } }
      plan(p); p.path = [s.pos.slice()]; p.st = 'walk'; return;
    }
    if (s.kind !== 'write' || p.stint > 0 || !/_(0|13)$/.test(p.draw.pose)) return;
    const h = A.free('haul', TRACKS); leaveSpot(p); if (!h.length) return;
    p.spot = { kind: 'haul', i: A.pick(h) }; plan(p); p.path = pathTo(p, p.spot.pos); p.st = 'up'; p.fade = 0;
  }
  const from = (p, n, g, flip) => ({ pose: n, flip, hip: g.floor, at: [p.x, p.y], z: p.y, shadow: true });
  function pose(p) {
    const s = p.spot, w = s.kind === 'write' && WRITE[s.i];
    if (s.kind === 'haul') { const j = p.job, n = SIDE[j.side].kind + '_' + frameOf(j), g = SP.workGrip(p.id, 'stor', n); return g ? from(p, n, g, j.flip) : { pose: 'idle0', flip: j.flip, hip: [48, 96], at: [p.x, p.y], z: p.y, stand: true }; }
    if (w) { const n = SP.workPose(p.id, 'write', p.pt), g = SP.workGrip(p.id, 'stor', n); if (g) return from(p, n, g, w.flip); }
    return { pose: 'rest_' + SP.restFrame(p.id, p.pt), flip: (w || VIEWS[s.i]).flip, hip: [48, 96], at: [p.x, p.y], z: p.y, stand: true };
  }
  /** 木箱を持って歩く（部屋の共通の部分から呼ばれる） */
  function walk(p) {
    if (!p.carry) return null; const n = p.hold || !p.path.length ? 'shelf_0' : 'haul_' + Math.floor(p.pt / .09) % 8, g = SP.workGrip(p.id, 'stor', n); return g ? from(p, n, g, p.face) : null;
  }
  function dustAt(x, y) { for (let i = 0; i < 6; i++) dust.push({ x: x + (Math.random() - .5) * 90, y: y - 2, vx: (Math.random() - .5) * 60, vy: -14 - Math.random() * 18, r: 7 + Math.random() * 8, t: 0, life: .5 + Math.random() * .3 }); }
  function tick(dt, a) {
    A = a;
    for (const p of Object.values(A.people)) {
      if (p.carry && (p.leaving || !p.spot || p.spot.kind !== 'haul')) { const T = p.track, B = box[T], i = B[p.from].indexOf(false); if (i >= 0 && count(B.pile) + count(B.rack) < 3) B[p.from][i] = true; p.carry = false; }      // 外へ出るときは、荷を元へ戻していく
      if (p.spot && p.spot.kind === 'haul') p.track = p.spot.i; p.slow = p.carry ? .8 : 1;
    }
    box.forEach((B, i) => { const held = Object.values(A.people).some(p => p.spot && p.spot.kind === 'haul' && p.spot.i === i); if (!held) while (count(B.pile) + count(B.rack) < 3) B.pile[B.pile.indexOf(false)] = true; });
    for (const q of dust) { q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt; } dust = dust.filter(q => q.t < q.life);
  }
  function putBox(x, y, z, dark) { A.layer('box', dark, 1, [BOX0[0] - 60, BOX0[1] - 100, 120, 145], 0, [x - BOX0[0], y - z * ZK - BOX0[1]]); }
  function draw(a, dark, s, L) {
    A = a; const ctx = A.ctx, t = A.t; A.layer('', dark, 1);
    A.sky(s, 75, 177, PANES); ctx.fillStyle = dark > .5 ? '#2a1a12' : '#6b4128'; for (const x of [511, 569]) ctx.fillRect(x - 4, 75, 8, 102);
    for (const [x, y] of LAMPS) A.glow(x, y, 100 + 6 * Math.sin(t * 5 + x), '255,185,95', .13 + .46 * dark);
    const Q = L.map(p => ({ z: p.draw.z, p })); TRACKS.forEach((T, k) => ['pile', 'rack'].forEach(sd => box[k][sd].forEach((on, i) => { if (on) Q.push({ z: rowY(T, i) - .5, b: [T[sd], rowY(T, i), SIDE[sd].z] }); }))); Q.sort((m, n) => m.z - n.z);
    for (const q of Q) if (q.b) putBox(...q.b, dark); else A.drawHero(q.p, dark * .62, (.2 + .6 * dark) * .6);
    for (const q of dust) { const u = q.t / q.life; ctx.globalAlpha = (1 - u) * .45; ctx.fillStyle = '#d9c3a0'; ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (.6 + u), 0, 7); ctx.fill(); }
    if (dark < .6) for (let i = 0; i < 14; i++) { const u = (t * .035 + i * .137) % 1; ctx.globalAlpha = Math.sin(u * Math.PI) * .35 * (1 - dark); ctx.fillStyle = '#fff3cf'; ctx.fillRect(380 + (i * 83 % 330) + Math.sin(t * .5 + i) * 18, 260 + u * 620, 4, 4); }      // 窓から差す光の中のほこり
    ctx.globalAlpha = 1; A.sun(s, dark, 1.2);
  }
  reset();
  root.StoreRoom = root.Interior.make({ id: 'storeroom', files: ['day', 'night', 'box_day', 'box_night'], need: ['day', 'box_day'], people: () => root.Room.inside('storage'), ready: (id) => !SP.hasWork(id, 'stor') || SP.workReady(id, 'stor'),
    door: DOOR, spotFor, standAt, pathTo, standing: (s) => s.kind !== 'write', doing, pose, walk, stay, tick, draw, reset });
  root.StoreRoom.boxes = () => box.map(B => ({ pile: count(B.pile), rack: count(B.rack) }));      // テスト用
})(window);
