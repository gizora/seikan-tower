/* 星喚の塔 — 宿舎の中（第109版）。待機室で宿舎をタップすると開く。
   部屋の絵（img/dorm/。Blender作業用/11_星喚の塔の宿舎/scripts/make_dorm.py）の上で、いま宿舎の中にいる英雄が寝る・食べる・くつろぐ。
   だれが中にいるかは待機室（Room.inDorm）が決める。ここでは部屋の中の居場所と動きだけを受け持つ（保存するものはない） */
(function (root) {
  'use strict';
  const SP = root.Sprites;
  // 部屋の中の位置（絵の 1080×1800 の目盛り。make_dorm.py の POS から）
  const BEDS = [[240, 731, -1], [840, 731, 1], [240, 913, -1], [840, 913, 1], [240, 1095, -1], [840, 1095, 1]];      // マットの真ん中と、頭の向き
  const SEATS = [[326, 1300], [465, 1300], [615, 1300], [754, 1300]], HEARTH = [[330, 645, 1], [748, 645, -1]];      // ベンチの座面・暖炉のそば
  const DOOR = [540, 1655], WAY = [[790, 1590], [905, 1490], [905, 1300], [760, 1255], [540, 1255]];                   // 戸口から食卓の右を回って通路へ
  const FIRE = [540, 552], CANDLES = [[394, 1338], [686, 1338], [422, 309], [651, 309]], TABLE_Y = 1500;
  /** 札に出す、いましていること（絵と同じになるように、居場所から決める） */
  const doing = (p) => p.leaving ? '外へ出る' : p.st !== 'at' || !p.spot ? '歩いている' : p.act === 'dorm-heal' ? HEAL : p.spot.kind === 'bed' ? '寝ている' : p.act === 'dorm-eat' ? '食事中' : p.spot.kind === 'seat' ? '座っている' : '暖炉のそば';
  let A = null;                                    // 共通の部分（interior.js）の道具
  /** 第110版: けがの治りぐあい { k: 0〜1 }。治りきって、ベッドを離れるまでは k = 1 */
  const healOf = (id) => A.opts.heal(id) || { k: 1 };
  const HEAL = '<span class="dorm-heal"><svg viewBox="0 0 16 16" role="img" aria-label="けがの治療"><path class="hp" d="M6 2h4v4h4v4h-4v4H6v-4H2V6h4z"/><path class="hc" d="M2.5 8.5l3.5 3.5 7.5-8"/></svg><span class="dorm-bar"><i></i></span></span>';
  function spotFor(p, act, a) {
    const { free, pick } = A = a;
    const bed = () => { const f = free('bed', BEDS); if (!f.length) return null; const i = f.includes(p.bed) ? p.bed : f[0]; p.bed = i; return { kind: 'bed', i }; };
    const seat = () => { const f = free('seat', SEATS); return f.length ? { kind: 'seat', i: pick(f) } : null; };
    const fire = () => { const f = free('fire', HEARTH); return f.length ? { kind: 'fire', i: pick(f) } : null; };
    if (act === 'sleep' || act === 'dorm-heal') return bed() || seat() || fire();
    if (act === 'dorm-eat') return seat() || fire();
    const r = Math.random();
    return (r < .5 ? seat() || fire() : r < .8 ? fire() || seat() : act === 'dorm-rest' ? bed() : null) || seat() || fire() || bed();
  }
  /** その場所の手前の、立つ所 */
  function standAt(s) { if (s.kind === 'bed') return [540 + BEDS[s.i][2] * 45, BEDS[s.i][1] + 60]; if (s.kind === 'seat') return [SEATS[s.i][0], 1258]; return HEARTH[s.i]; }
  /** 通路（真ん中の縦の線）を通る道 */
  function pathTo(p, to) {
    const out = [], hall = 1255, y = p.y;
    if (y > 1290) { const i = WAY.findIndex(q => q[1] < y - 5); out.push(...WAY.slice(i < 0 ? 0 : i)); } else out.push([540, y]);
    if (to[1] > 1290) { out.push([540, hall], ...WAY.slice(0, 4).reverse(), to); return out; }
    if (y <= 1290 && Math.abs(y - to[1]) < 5) return [to];
    out.push([540, to[1]], to); return out;
  }
  /** 居場所にいるときの絵 */
  function pose(p) {
    const s = p.spot;
    if (s.kind === 'bed') { const b = BEDS[s.i], pose = SP.roomPose(p.id, 'nap', '', p.pt), g = SP.roomGrip(p.id, pose) || { hip: [44, 39] }; return { pose, flip: b[2] > 0 ? -1 : 1, hip: g.hip, at: [b[0] + b[2] * 22, b[1] - 18], z: b[1], bed: s.i }; }
    if (s.kind === 'seat') { const a = SEATS[s.i], pose = SP.roomPose(p.id, p.act === 'dorm-eat' ? 'meal' : 'sit', 'f', p.pt), g = SP.roomGrip(p.id, pose) || { hip: [48, 60] }; return { pose, flip: s.i % 2 ? -1 : 1, hip: g.hip, at: [a[0], a[1] - 8], z: a[1] }; }
    return { pose: 'rest_' + SP.restFrame(p.id, p.pt), flip: HEARTH[s.i][2], hip: [48, 96], at: [p.x, p.y], z: p.y, stand: true };
  }
  function afterHero(p, dark) {
    const L = p.draw;
    if (L.bed != null) {                                     // 掛け布団（胸の動きに合わせて、少しだけ上下する）。カリナは寝相が悪く、布団をけとばしている
      if (root.GameData.heroById[p.id].art === 'karina') return;
      const b = BEDS[L.bed], up = Math.sin(p.pt / (.55 * 8) * Math.PI * 2) * 1.6 + 1.6, r = [b[0] - 205, b[1] - 103, 410, 186];
      A.layer('blanket', dark, p.fade, r, up);
    }
  }
  function fire(dark) {
    const lit = .35 + .65 * dark, t = A.t, f = .85 + .1 * Math.sin(t * 9) + .05 * Math.sin(t * 23); A.glow(FIRE[0], FIRE[1] - 20, 330, '255,150,60', .42 * lit * f);
    for (const [x, y] of CANDLES) A.glow(x, y, 60 + 8 * Math.sin(t * 7 + x), '255,190,100', .5 * dark);
    A.flames(FIRE[0], FIRE[1], 1, 1);
  }
  /** 食べている人の皿の料理と湯気 */
  function dish(p) {
    const ctx = A.ctx, t = A.t;
    const x = SEATS[p.spot.i][0], y = 1336; ctx.globalAlpha = p.fade; ctx.lineWidth = 3; ctx.strokeStyle = '#3a1d12';
    ctx.fillStyle = '#a8562a'; ctx.beginPath(); ctx.ellipse(x, y - 2, 25, 13, 0, 0, 7); ctx.fill(); ctx.stroke();
    for (const [dx, dy, c] of [[-11, -4, '#e9b45c'], [3, -7, '#7f9a45'], [11, 0, '#e07a3a'], [-3, 3, '#e9b45c']]) { ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x + dx, y + dy, 5.5, 3.6, 0, 0, 7); ctx.fill(); }
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) { const a = (t * .45 + i * .5 + x * .013) % 1, q = x - 8 + i * 16, v = y - 14 - a * 34; ctx.globalAlpha = p.fade * Math.min(a * 4, 1 - a) * .5; ctx.beginPath(); ctx.moveTo(q, v); ctx.quadraticCurveTo(q + Math.sin(a * 6 + i) * 9, v - 10, q, v - 20); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }
  function zzz(p) {
    const ctx = A.ctx;
    const b = BEDS[p.draw.bed], x = b[0] + b[2] * 120, y = b[1] - 70;
    ctx.fillStyle = '#dbe6ff'; ctx.strokeStyle = 'rgba(20,20,40,.7)'; ctx.lineWidth = 5; ctx.lineJoin = 'round';
    for (let i = 0; i < 3; i++) { const a = (p.pt * .32 + i / 3) % 1; ctx.globalAlpha = Math.min(1, a * 5, (1 - a) * 2.2) * p.fade; ctx.font = `800 ${24 + a * 16}px sans-serif`; const q = x - b[2] * a * 46, v = y - a * 78; ctx.strokeText('z', q, v); ctx.fillText('z', q, v); }
    ctx.globalAlpha = 1;
  }
  /** けがの印: 緑の十字と、治るほど埋まる輪。治りきるとチェックになる */
  function healMark(p) {
    const ctx = A.ctx;
    const L = p.draw, bed = L.bed != null, x = bed ? BEDS[L.bed][0] - BEDS[L.bed][2] * 90 : L.at[0], y = bed ? BEDS[L.bed][1] - 14 : L.at[1] - (L.stand ? 440 : 300), k = healOf(p.id).k, R = 46;
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (k < 1) for (let i = 0; i < 3; i++) {                 // 立ちのぼる小さな十字
      const a = (p.pt * .3 + i / 3) % 1, q = x + [-58, 52, -20][i] + Math.sin(a * 5 + i) * 8, v = y - 30 - a * 85, s = 9; ctx.globalAlpha = Math.min(1, a * 5, (1 - a) * 2) * p.fade * .9;
      ctx.beginPath(); ctx.moveTo(q - s, v); ctx.lineTo(q + s, v); ctx.moveTo(q, v - s); ctx.lineTo(q, v + s); ctx.strokeStyle = '#12351f'; ctx.lineWidth = 11; ctx.stroke(); ctx.strokeStyle = '#8df0a8'; ctx.lineWidth = 6; ctx.stroke();
    }
    ctx.globalAlpha = p.fade; ctx.fillStyle = '#12241a'; ctx.beginPath(); ctx.arc(x, y, R + 8, 0, 7); ctx.fill();
    ctx.lineWidth = 11; ctx.strokeStyle = '#41584a'; ctx.beginPath(); ctx.arc(x, y, R - 2, 0, 7); ctx.stroke();
    if (k > 0) { ctx.strokeStyle = '#6fe08d'; ctx.beginPath(); ctx.arc(x, y, R - 2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); ctx.stroke(); }
    ctx.beginPath();
    if (k >= 1) { ctx.moveTo(x - 18, y + 1); ctx.lineTo(x - 5, y + 14); ctx.lineTo(x + 19, y - 13); ctx.strokeStyle = '#eafff0'; ctx.lineWidth = 11; ctx.stroke(); }
    else { ctx.fillStyle = '#eafff0'; ctx.fillRect(x - 7, y - 22, 14, 44); ctx.fillRect(x - 22, y - 7, 44, 14); }
    ctx.restore();
  }
  function draw(a, dark, s, L) {
    A = a; A.layer('', dark, 1);
    A.sky(s, 147, 316, [128, 814].flatMap(x => [[0, 62], [75, 64]].flatMap(([dx, w]) => [[148, 67], [232, 83]].map(([y, h]) => [x + dx, y, w, h]))));
    fire(dark);
    let tb = false; for (const p of L) { if (!tb && p.draw.z > TABLE_Y) { A.layer('table', dark, 1); tb = true; } A.drawHero(p, dark, dark); } if (!tb) A.layer('table', dark, 1);
    for (const p of L) if (p.act === 'dorm-eat' && p.st === 'at' && p.spot && p.spot.kind === 'seat') dish(p);
    A.sun(s, dark);
    for (const p of L) if (p.act === 'dorm-heal' && p.st === 'at' && !p.leaving) healMark(p); else if (p.draw.bed != null && p.fade > .5) zzz(p);
  }
  function onSync(a) {
    A = a; const { people, el } = A;
    for (const p of Object.values(people)) {                 // けがの札のゲージ（札は作り直さない）
      const b = p.act === 'dorm-heal' && el.querySelector(`[data-dorm-hero="${p.id}"]`), bar = b && b.querySelector('.dorm-bar i'); if (!bar) continue;
      const k = healOf(p.id).k; bar.style.width = (k * 100).toFixed(1) + '%'; b.classList.toggle('healed', k >= 1); b.querySelector('svg').setAttribute('aria-label', k >= 1 ? 'けがが治った' : 'けがの治療');
    }
  }
  root.Dorm = root.Interior.make({ id: 'dorm', files: ['day', 'night', 'table_day', 'table_night', 'blanket_day', 'blanket_night'], need: ['day', 'table_day'], people: () => root.Room.inDorm(), ready: (id) => !SP.hasRoomAnim(id) || SP.roomReady(id),
    door: DOOR, spotFor, standAt, pathTo, standing: (s) => s.kind === 'fire', doing, pose, afterHero, draw, onSync });
})(window);
