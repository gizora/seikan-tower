/* 星喚の塔 — 宿舎の中（第109版）。待機室で宿舎をタップすると開く。
   部屋の絵（img/dorm/。Blender作業用/11_星喚の塔の宿舎/scripts/make_dorm.py）の上で、いま宿舎の中にいる英雄が寝る・食べる・くつろぐ。
   だれが中にいるかは待機室（Room.inDorm）が決める。ここでは部屋の中の居場所と動きだけを受け持つ（保存するものはない） */
(function (root) {
  'use strict';
  const SP = root.Sprites, W = 1080, H = 1800;
  // 部屋の中の位置（絵の 1080×1800 の目盛り。make_dorm.py の POS から）
  const BEDS = [[240, 731, -1], [840, 731, 1], [240, 913, -1], [840, 913, 1], [240, 1095, -1], [840, 1095, 1]];      // マットの真ん中と、頭の向き
  const SEATS = [[326, 1300], [465, 1300], [615, 1300], [754, 1300]], HEARTH = [[330, 645, 1], [748, 645, -1]];      // ベンチの座面・暖炉のそば
  const DOOR = [540, 1655], WAY = [[790, 1590], [905, 1490], [905, 1300], [760, 1255], [540, 1255]];                   // 戸口から食卓の右を回って通路へ
  const FIRE = [540, 552], CANDLES = [[394, 1338], [686, 1338], [422, 309], [651, 309]], TABLE_Y = 1500;
  const K = 4.4, SPEED = 250;                      // 英雄の絵の 1 目盛り（96 の枠）が、部屋の絵の何ドットか・歩く速さ
  /** 札に出す、いましていること（絵と同じになるように、居場所から決める） */
  const doing = (p) => p.leaving ? '外へ出る' : p.st !== 'at' || !p.spot ? '歩いている' : p.spot.kind === 'bed' ? '寝ている' : p.act === 'dorm-eat' ? '食事中' : p.spot.kind === 'seat' ? '座っている' : '暖炉のそば';
  let el = null, cv, ctx, opts = null, on = false, raf = 0, last = 0, t = 0, people = {}, whoKey = null, img = null, scale = 1, focusBack = null;
  const tint = document.createElement('canvas');

  function load() {
    if (img) return;
    img = { n: 0 };
    for (const k of ['day', 'night', 'table_day', 'table_night', 'blanket_day', 'blanket_night']) { const im = img[k] = new Image(); im.onload = () => { img.n++; }; im.onerror = () => { im.bad = true; }; im.src = 'img/dorm/' + k + '.webp'; }
  }
  const ok = (k) => img[k].complete && img[k].naturalWidth;
  function fit() {
    const s = cv.parentNode.getBoundingClientRect(), k = Math.min(s.width / W, s.height / H), d = Math.min(3, root.devicePixelRatio || 1);
    cv.style.width = Math.floor(W * k) + 'px'; cv.style.height = Math.floor(H * k) + 'px';
    const w = Math.max(1, Math.min(W, Math.round(W * k * d))); if (cv.width !== w) { cv.width = w; cv.height = Math.round(w * H / W); }
    scale = cv.width / W;
  }
  // ---------- 居場所 ----------
  const taken = (kind, i) => Object.values(people).some(p => p.spot && p.spot.kind === kind && p.spot.i === i);
  const free = (kind, L) => L.map((_, i) => i).filter(i => !taken(kind, i));
  const pick = (L) => L[Math.floor(Math.random() * L.length)];
  function spotFor(p, act) {
    const bed = () => { const f = free('bed', BEDS); if (!f.length) return null; const i = f.includes(p.bed) ? p.bed : f[0]; p.bed = i; return { kind: 'bed', i }; };
    const seat = () => { const f = free('seat', SEATS); return f.length ? { kind: 'seat', i: pick(f) } : null; };
    const fire = () => { const f = free('fire', HEARTH); return f.length ? { kind: 'fire', i: pick(f) } : null; };
    if (act === 'sleep') return bed() || seat() || fire();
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
  function settle(p) { const a = standAt(p.spot); p.x = a[0]; p.y = a[1]; p.path = []; p.st = 'at'; p.fade = 1; p.pt = Math.random() * 9; }
  function sync(first) {
    const now = {}; for (const h of root.Room.inDorm()) now[h.id] = h.act;
    for (const id of Object.keys(now)) {
      let p = people[id];
      if (!p) {
        p = { id, x: DOOR[0], y: DOOR[1], act: now[id], st: 'walk', path: [], fade: 0, face: 1, dir: 'b' }; p.spot = spotFor(p, p.act); if (!p.spot) continue;
        people[id] = p; if (first) settle(p); else p.path = pathTo(p, standAt(p.spot));
      } else if (p.leaving) { p.leaving = false; p.act = now[id]; p.spot = spotFor(p, p.act); p.path = p.spot ? pathTo(p, standAt(p.spot)) : []; }
      else if (p.act !== now[id]) {
        p.act = now[id]; const old = p.spot; p.spot = null; const s = spotFor(p, p.act) || old;
        if (old && s.kind === old.kind && p.st === 'at') p.spot = old; else { p.spot = s; p.path = pathTo(p, standAt(s)); if (p.st === 'at') { p.st = 'up'; p.fade = 0; } }
      }
    }
    for (const p of Object.values(people)) if (!(p.id in now) && !p.leaving) { p.leaving = true; p.spot = null; p.path = pathTo(p, DOOR); if (p.st === 'at') { p.was = p.draw; p.st = 'up'; p.fade = 0; } }
    const key = Object.values(people).map(p => p.id + doing(p)).join();
    if (key !== whoKey) {
      whoKey = key; const box = el.querySelector('#dorm-who'), foc = document.activeElement && document.activeElement.dataset.dormHero, L = Object.values(people);
      box.innerHTML = L.length ? L.map(p => `<button type="button" class="dorm-p" data-action="hero" data-id="${p.id}" data-dorm-hero="${p.id}">${opts.face(p.id)}<span>${esc(opts.name(p.id))}<small>${doing(p)}</small></span></button>`).join('') : '<p>いまは、だれもいない</p>';
      if (foc) { const b = box.querySelector(`[data-dorm-hero="${foc}"]`) || el.querySelector('.dorm-back'); if (b) b.focus({ preventScroll: true }); }
    }
    el.querySelector('#dorm-clock').textContent = root.Room.clockText(); el.querySelector('#dorm-title').innerHTML = opts.title();
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // ---------- 動き ----------
  /** 前を歩く人に近づきすぎたら待つ（すれ違うときと、4 秒待ったあとは、よけて通る） */
  function blocked(p, ux, uy, dt) {
    const near = Object.values(people).some(o => { if (o === p || o.st === 'at' || !o.path.length) return false; const x = o.x - p.x, y = o.y - p.y, f = x * ux + y * uy; if (Math.abs(x) > 105 || Math.abs(y) > 150) return false;
      const q = o.path[0], n = Math.hypot(q[0] - o.x, q[1] - o.y) || 1, same = (q[0] - o.x) / n * ux + (q[1] - o.y) / n * uy; return same > -.3 && (f > 30 || (Math.hypot(x, y) < 30 && o.id < p.id)); });
    if (!near) { p.held = Math.max(0, (p.held || 0) - dt); return false; }
    p.held = (p.held || 0) + dt; if (p.held > 4) p.held = -2; return p.held > 0;
  }
  function step(p, dt) {
    p.pt = (p.pt || 0) + dt;
    if (p.st === 'up') { p.fade += dt / .14; if (p.fade >= 1) { p.st = 'walk'; p.fade = 1; } return; }
    if (p.st === 'walk') {
      p.fade = Math.min(1, p.fade + dt / .14);
      const q = p.path[0];
      if (!q) { if (p.leaving) { delete people[p.id]; return; } if (p.spot) { p.st = 'at'; p.fade = p.spot.kind === 'fire' ? 1 : 0; p.pt = 0; } return; }
      const dx = q[0] - p.x, dy = q[1] - p.y, d = Math.hypot(dx, dy), s = SPEED * dt;
      if (d <= s) { p.x = q[0]; p.y = q[1]; p.path.shift(); return; }
      if (blocked(p, dx / d, dy / d, dt)) { p.hold = true; return; } p.hold = false;
      p.x += dx / d * s; p.y += dy / d * s; if (Math.abs(dx) > .5) p.face = dx > 0 ? 1 : -1;
      const th = Math.atan2(dy, Math.abs(dx)) * 180 / Math.PI; p.dir = th > 40 ? 'f' : th >= -20 ? '' : th >= -58 ? 'bd' : 'b';
      return;
    }
    p.fade = Math.min(1, p.fade + dt / .14);
  }
  /** いま描く絵と場所 { pose, x, y（96 の枠の左上）, flip, z } */
  function look(p) {
    if (p.st === 'at' && p.spot) {
      const s = p.spot;
      if (s.kind === 'bed') { const b = BEDS[s.i], pose = SP.roomPose(p.id, 'nap', '', p.pt), g = SP.roomGrip(p.id, pose) || { hip: [44, 39] }; return { pose, flip: b[2] > 0 ? -1 : 1, hip: g.hip, at: [b[0] + b[2] * 22, b[1] - 18], z: b[1], bed: s.i }; }
      if (s.kind === 'seat') { const a = SEATS[s.i], pose = SP.roomPose(p.id, p.act === 'dorm-eat' ? 'meal' : 'sit', 'f', p.pt), g = SP.roomGrip(p.id, pose) || { hip: [48, 60] }; return { pose, flip: s.i % 2 ? -1 : 1, hip: g.hip, at: [a[0], a[1] - 8], z: a[1] }; }
      return { pose: 'rest_' + SP.restFrame(p.id, p.pt), flip: HEARTH[s.i][2], hip: [48, 96], at: [p.x, p.y], z: p.y, stand: true };
    }
    const n = Math.floor(p.pt / .07) % 8, still = p.st === 'up' || p.hold || !p.path.length;
    return { pose: still ? 'rest_0' : p.dir ? p.dir + 'walk_' + n : 'stroll_' + n, flip: p.face, hip: [48, 96], at: [p.x, p.y], z: p.y, stand: true };
  }
  function drawHero(p, dark, warm) {
    const L = p.draw = look(p), c = SP.heroCanvasBare(p.id, L.pose), n = c.width, k = K * 96 / 96, w = 96 * k;
    const x = L.at[0] - (L.flip < 0 ? 96 - L.hip[0] : L.hip[0]) * k, y = L.at[1] - (L.hip[1] - (L.stand ? 3 : 0)) * k; p.box = [x, y, w, w, L];
    if (L.stand) { ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(L.at[0], L.at[1] - 4, 60, 17, 0, 0, 7); ctx.fill(); }
    // 部屋の明るさに合わせて、絵の上だけに色をかける
    tint.width = tint.height = n; const g = tint.getContext('2d'); g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-atop';
    g.fillStyle = `rgba(10,7,22,${(dark * .34).toFixed(3)})`; g.fillRect(0, 0, n, n); if (warm > .01) { g.fillStyle = `rgba(255,140,60,${(warm * .10).toFixed(3)})`; g.fillRect(0, 0, n, n); }
    ctx.save(); ctx.globalAlpha = p.leaving && !p.path.length ? 0 : p.fade; ctx.imageSmoothingEnabled = n > w * scale; ctx.translate(x + (L.flip < 0 ? w : 0), y); ctx.scale(L.flip, 1); ctx.drawImage(tint, 0, 0, w, w); ctx.restore();
    if (L.bed != null) {                                     // 掛け布団（胸の動きに合わせて、少しだけ上下する）。カリナは寝相が悪く、布団をけとばしている
      if (root.GameData.heroById[p.id].art === 'karina') return;
      const b = BEDS[L.bed], up = Math.sin(p.pt / (.55 * 8) * Math.PI * 2) * 1.6 + 1.6, r = [b[0] - 205, b[1] - 103, 410, 186];
      layer('blanket', dark, p.fade, r, up);
    }
  }
  /** 昼と夜の絵を、暗さの割合で混ぜて描く */
  function layer(name, dark, a, r, up) {
    const d = name ? name + '_day' : 'day', n = name ? name + '_night' : 'night';
    const put = (k, al) => { if (al <= .003 || !ok(k)) return; ctx.globalAlpha = al; const q = img[k].naturalWidth / W; if (r) ctx.drawImage(img[k], r[0] * q, r[1] * q, r[2] * q, r[3] * q, r[0], r[1] - (up || 0), r[2], r[3] + (up || 0)); else ctx.drawImage(img[k], 0, 0, W, H); };
    if (dark < .997) put(d, a); put(n, a * dark); ctx.globalAlpha = 1;
  }
  function flames(dark) {
    const lit = .35 + .65 * dark;
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const f = .85 + .1 * Math.sin(t * 9) + .05 * Math.sin(t * 23), g = ctx.createRadialGradient(FIRE[0], FIRE[1] - 20, 10, FIRE[0], FIRE[1] - 20, 330);
    g.addColorStop(0, `rgba(255,150,60,${(.42 * lit * f).toFixed(3)})`); g.addColorStop(1, 'rgba(255,90,20,0)'); ctx.fillStyle = g; ctx.fillRect(200, 200, 680, 680);
    for (const [x, y] of CANDLES) { const r = 60 + 8 * Math.sin(t * 7 + x), q = ctx.createRadialGradient(x, y, 2, x, y, r); q.addColorStop(0, `rgba(255,190,100,${(.5 * dark).toFixed(3)})`); q.addColorStop(1, 'rgba(255,140,40,0)'); ctx.fillStyle = q; ctx.fillRect(x - r, y - r, r * 2, r * 2); }
    ctx.restore();
    // 炎: 1 つの炎のふちを、ゆらぐ舌の形でつなぐ（外から 縁取り・赤・だいだい・黄）
    const tongue = (k, dy) => {
      const w = 74 * k, y = FIRE[1] + dy; ctx.beginPath(); ctx.moveTo(FIRE[0] - w, y);
      const T = [[-.78, .48], [-.42, .78], [-.02, 1.08], [.36, .74], [.74, .52]];
      T.forEach(([u, h], i) => {
        const x = FIRE[0] + u * w + Math.sin(t * 4.2 + i * 1.7) * 5 * k, tip = y - h * 92 * k * (1 + .13 * Math.sin(t * 7.1 + i * 2.3) + .07 * Math.sin(t * 13 + i)), px = i ? FIRE[0] + (T[i - 1][0] + u) / 2 * w : FIRE[0] - w, nx = i < 4 ? FIRE[0] + (T[i + 1][0] + u) / 2 * w : FIRE[0] + w, v = y - h * 26 * k;
        ctx.bezierCurveTo(px + 2, v - 16 * k, x - 9 * k, tip + 30 * k, x + Math.sin(t * 5.3 + i) * 5 * k, tip); ctx.bezierCurveTo(x + 5 * k, tip + 26 * k, nx - 2, v - 20 * k, nx, i < 4 ? y - 30 * k : y);
      });
      ctx.quadraticCurveTo(FIRE[0], y + 14 * k, FIRE[0] - w, y); ctx.closePath();
    };
    ctx.lineJoin = 'round'; tongue(1, 0); ctx.strokeStyle = 'rgba(70,20,12,.75)'; ctx.lineWidth = 5; ctx.stroke(); ctx.fillStyle = '#d4531f'; ctx.fill(); tongue(.76, -2); ctx.fillStyle = '#ee8a2b'; ctx.fill(); tongue(.46, -4); ctx.fillStyle = '#ffd36b'; ctx.fill();
    ctx.fillStyle = '#ffc66a'; for (let i = 0; i < 5; i++) { const a = (t * .5 + i * .23) % 1; ctx.globalAlpha = 1 - a; ctx.fillRect(FIRE[0] + Math.sin(i * 9 + t * 2) * 40, FIRE[1] - 40 - a * 80, 4, 4); } ctx.globalAlpha = 1;
  }
  /** 食べている人の皿の料理と湯気 */
  function dish(p) {
    const x = SEATS[p.spot.i][0], y = 1336; ctx.globalAlpha = p.fade; ctx.lineWidth = 3; ctx.strokeStyle = '#3a1d12';
    ctx.fillStyle = '#a8562a'; ctx.beginPath(); ctx.ellipse(x, y - 2, 25, 13, 0, 0, 7); ctx.fill(); ctx.stroke();
    for (const [dx, dy, c] of [[-11, -4, '#e9b45c'], [3, -7, '#7f9a45'], [11, 0, '#e07a3a'], [-3, 3, '#e9b45c']]) { ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x + dx, y + dy, 5.5, 3.6, 0, 0, 7); ctx.fill(); }
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    for (let i = 0; i < 2; i++) { const a = (t * .45 + i * .5 + x * .013) % 1, q = x - 8 + i * 16, v = y - 14 - a * 34; ctx.globalAlpha = p.fade * Math.min(a * 4, 1 - a) * .5; ctx.beginPath(); ctx.moveTo(q, v); ctx.quadraticCurveTo(q + Math.sin(a * 6 + i) * 9, v - 10, q, v - 20); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }
  function zzz(p) {
    const b = BEDS[p.draw.bed], x = b[0] + b[2] * 120, y = b[1] - 70;
    ctx.fillStyle = '#dbe6ff'; ctx.strokeStyle = 'rgba(20,20,40,.7)'; ctx.lineWidth = 5; ctx.lineJoin = 'round';
    for (let i = 0; i < 3; i++) { const a = (p.pt * .32 + i / 3) % 1; ctx.globalAlpha = Math.min(1, a * 5, (1 - a) * 2.2) * p.fade; ctx.font = `800 ${24 + a * 16}px sans-serif`; const q = x - b[2] * a * 46, v = y - a * 78; ctx.strokeText('z', q, v); ctx.fillText('z', q, v); }
    ctx.globalAlpha = 1;
  }
  function draw() {
    const s = root.Room.timeInfo(), dark = Math.min(1, Math.max(s.dark * 1.25, s.lights || 0)); el.dataset.phase = s.phase;
    ctx.setTransform(scale, 0, 0, scale, 0, 0); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    layer('', dark, 1);
    // 窓の外は、待機室と同じ空の色
    { const g = ctx.createLinearGradient(0, 147, 0, 316); g.addColorStop(0, s.top); g.addColorStop(1, s.bottom); ctx.fillStyle = g; ctx.globalAlpha = .9; for (const x of [128, 814]) for (const [dx, w] of [[0, 62], [75, 64]]) for (const [y, h] of [[148, 67], [232, 83]]) ctx.fillRect(x + dx, y, w, h); ctx.globalAlpha = 1; }
    flames(dark);
    const L = Object.values(people); for (const p of L) p.draw = look(p); L.sort((a, b) => a.draw.z - b.draw.z);
    let tb = false; for (const p of L) { if (!tb && p.draw.z > TABLE_Y) { layer('table', dark, 1); tb = true; } drawHero(p, dark, dark); } if (!tb) layer('table', dark, 1);
    for (const p of L) if (p.act === 'dorm-eat' && p.st === 'at' && p.spot && p.spot.kind === 'seat') dish(p);
    // 朝日と夕日の色（窓の側から差す）
    if (s.sun !== '#ffffff') { const g = ctx.createLinearGradient(0, 0, W * .5, H); g.addColorStop(0, s.sun); g.addColorStop(1, s.sunFar); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = .75 * (1 - dark * .7); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
    for (const p of L) if (p.draw.bed != null && p.fade > .5) zzz(p);
  }
  function frame(now) {
    if (!on) return; raf = requestAnimationFrame(frame);
    if (last && now - last < 30) return;
    const dt = Math.min(.1, (now - (last || now)) / 1000); last = now; t += dt;
    if (!ok('day') || !ok('table_day')) return;
    // 英雄の絵が届くまで（長くても 3 秒）待ってから始める
    if (!draw.go) { const w = root.Room.inDorm().filter(h => SP.hasRoomAnim(h.id) && !SP.roomReady(h.id)); draw.wait = (draw.wait || 0) + dt; if (w.length && draw.wait < 3) return; draw.go = true; el.querySelector('#dorm-load').hidden = true; sync(true); }
    draw.sync = (draw.sync || 0) - dt; if (draw.sync <= 0) { draw.sync = .4; fit(); sync(); }
    for (const p of Object.values(people)) step(p, dt); draw();
  }
  function hit(e) {
    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, y = (e.clientY - r.top) / r.height * H; let best = null, bd = 150;
    for (const p of Object.values(people)) { if (!p.box || p.leaving) continue; const L = p.draw, cx = L.at[0], cy = L.at[1] - (L.stand ? 170 : L.bed != null ? 0 : 70), d = Math.hypot((x - cx) * (L.bed != null ? .6 : 1.2), (y - cy) * (L.bed != null ? 1.5 : .8)); if (d < bd) { bd = d; best = p.id; } }
    return best;
  }
  const Dorm = root.Dorm = {
    open(o) {
      el = document.getElementById('dorm'); cv = document.getElementById('dorm-cv'); ctx = cv.getContext('2d'); opts = o;
      if (on) return; on = true; focusBack = document.activeElement; load(); people = {}; whoKey = null; draw.go = false; draw.wait = 0; draw.sync = 0; last = 0;
      el.hidden = false; el.querySelector('#dorm-load').hidden = false; el.querySelector('#dorm-title').innerHTML = o.title(); root.Room.cover(true); fit();
      if (!cv.__b) { cv.__b = true; cv.addEventListener('click', (e) => { const id = hit(e); if (id) opts.onHero(id); }); root.addEventListener('resize', () => { if (on) fit(); }); }
      el.querySelector('.dorm-back').focus({ preventScroll: true }); raf = requestAnimationFrame(frame);
    },
    close(quiet) { if (!on) return; on = false; cancelAnimationFrame(raf); el.hidden = true; root.Room.cover(false); if (!quiet && focusBack && document.body.contains(focusBack) && focusBack.focus) focusBack.focus({ preventScroll: true }); },
    isOpen() { return on; },
    /** テスト用 */
    debug() { return { go: !!draw.go, people: Object.values(people).map(p => ({ id: p.id, act: p.act, st: p.st, spot: p.spot && p.spot.kind + p.spot.i, pose: p.draw && p.draw.pose, x: Math.round(p.x), y: Math.round(p.y), leaving: !!p.leaving, at: p.draw && p.draw.at })) }; },
    screenPos(id) { const p = people[id], r = cv.getBoundingClientRect(); return p && p.draw ? { x: r.left + p.draw.at[0] / W * r.width, y: r.top + (p.draw.at[1] - (p.draw.stand ? 170 : 40)) / H * r.height } : null; },
  };
})(window);
