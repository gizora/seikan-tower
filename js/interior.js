/* 星喚の塔 — 施設の中の画面の共通の部分（第110版。第109版の宿舎の画面から分けた）。
   部屋の絵の上で、いま施設の中にいる英雄を動かす。施設ごとの居場所・動き・描くものは js/dorm.js（宿舎）と js/smithy.js（鍛冶場）・js/alchemy_room.js（錬金場）・js/storage_room.js（倉庫）・js/mine_room.js（採掘場）が渡す。
   だれが中にいるかは待機室（Room）が決める。ここでは部屋の中の居場所と動きだけを受け持つ（保存するものはない） */
(function (root) {
  'use strict';
  const SP = root.Sprites, W = 1080, H = 1800;
  const K = 4.4, SPEED = 250;                      // 英雄の絵の 1 目盛り（96 の枠）が、部屋の絵の何ドットか・歩く速さ
  const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  /** def: id・files・need（これが届いたら始める）・people()・ready(id)・door・spotFor・standAt・pathTo・standing・doing・pose(p)・draw(api, 暗さ, 空) ほか */
  root.Interior = { make(def) {
  const ID = def.id, S0 = {};
  let el = null, cv, ctx, opts = null, on = false, raf = 0, last = 0, t = 0, people = {}, whoKey = null, img = null, scale = 1, focusBack = null;
  const tint = document.createElement('canvas');

  function load() {
    if (img) return;
    img = {}; for (const k of def.files) { const im = img[k] = new Image(); im.onerror = () => { im.bad = true; }; im.src = 'img/' + ID + '/' + k + '.webp'; }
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
  function settle(p) { const a = def.standAt(p.spot); p.x = a[0]; p.y = a[1]; p.path = []; p.st = 'at'; p.fade = 1; p.pt = Math.random() * 9; }
  function sync(first) {
    const now = {}; for (const h of def.people()) now[h.id] = h.act;
    for (const id of Object.keys(now)) {
      let p = people[id];
      if (!p) {
        p = { id, x: def.door[0], y: def.door[1], act: now[id], st: 'walk', path: [], fade: 0, face: 1, dir: 'b' }; p.spot = def.spotFor(p, p.act, api); if (!p.spot) continue;
        people[id] = p; if (first) settle(p); else p.path = def.pathTo(p, def.standAt(p.spot));
      } else if (p.leaving) { p.leaving = false; p.act = now[id]; p.spot = def.spotFor(p, p.act, api); p.path = p.spot ? def.pathTo(p, def.standAt(p.spot)) : []; }
      else if (p.act !== now[id]) {
        p.act = now[id]; const old = p.spot; p.spot = null; const s = def.spotFor(p, p.act, api) || old;
        if (old && s.kind === old.kind && p.st === 'at') p.spot = old; else { p.spot = s; p.path = def.pathTo(p, def.standAt(s)); if (p.st === 'at') { p.st = 'up'; p.fade = 0; } }
      }
    }
    for (const p of Object.values(people)) if (!(p.id in now) && !p.leaving) { p.leaving = true; p.spot = null; p.path = def.pathTo(p, def.door); if (p.st === 'at') { p.was = p.draw; p.st = 'up'; p.fade = 0; } }
    const key = Object.values(people).map(p => p.id + def.doing(p)).join();
    if (key !== whoKey) {
      whoKey = key; const box = el.querySelector('#' + ID + '-who'), foc = document.activeElement && document.activeElement.dataset.roomHero, L = Object.values(people);
      box.innerHTML = L.length ? L.map(p => `<button type="button" class="dorm-p" data-action="hero" data-id="${p.id}" data-${ID}-hero="${p.id}" data-room-hero="${p.id}">${opts.face(p.id)}<span>${esc(opts.name(p.id))}<small>${def.doing(p)}</small></span></button>`).join('') : '<p>いまは、だれもいない</p>';
      if (foc) { const b = box.querySelector(`[data-room-hero="${foc}"]`) || el.querySelector('.dorm-back'); if (b) b.focus({ preventScroll: true }); }
    }
    if (def.onSync) def.onSync(api);
    el.querySelector('#' + ID + '-clock').textContent = root.Room.clockText(); el.querySelector('#' + ID + '-title').innerHTML = opts.title();
  }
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
      if (!q) { if (p.leaving) { delete people[p.id]; return; } if (p.spot) { p.st = 'at'; p.fade = def.standing(p.spot) ? 1 : 0; p.pt = 0; } return; }
      const dx = q[0] - p.x, dy = q[1] - p.y, d = Math.hypot(dx, dy), s = SPEED * (p.slow || 1) * dt;
      if (d <= s) { p.x = q[0]; p.y = q[1]; p.path.shift(); return; }
      if (blocked(p, dx / d, dy / d, dt)) { p.hold = true; return; } p.hold = false;
      p.x += dx / d * s; p.y += dy / d * s; if (Math.abs(dx) > .5) p.face = dx > 0 ? 1 : -1;
      const th = Math.atan2(dy, Math.abs(dx)) * 180 / Math.PI; p.dir = th > 40 ? 'f' : th >= -20 ? '' : th >= -58 ? 'bd' : 'b';
      return;
    }
    p.fade = Math.min(1, p.fade + dt / .14); if (def.stay) def.stay(p, dt, api);
  }
  /** いま描く絵と場所 { pose, x, y（96 の枠の左上）, flip, z } */
  function look(p) {
    if (p.st === 'at' && p.spot) { const L = def.pose(p); if (L) return L; }
    if (def.walk) { const L = def.walk(p); if (L) return L; }
    const n = Math.floor(p.pt / .07) % 8, still = p.st === 'up' || p.hold || !p.path.length;
    return { pose: still ? 'rest_0' : p.dir ? p.dir + 'walk_' + n : 'stroll_' + n, flip: p.face, hip: [48, 96], at: [p.x, p.y], z: p.y, stand: true };
  }
  function drawHero(p, dark, warm) {
    const L = p.draw, c = SP.heroCanvasBare(p.id, L.pose), n = c.width, k = K * 96 / 96, w = 96 * k;
    const x = L.at[0] - (L.flip < 0 ? 96 - L.hip[0] : L.hip[0]) * k, y = L.at[1] - (L.hip[1] - (L.stand ? 3 : 0)) * k; p.box = [x, y, w, w, L];
    if (L.stand || L.shadow) { ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(L.at[0], L.at[1] - 4, 60, 17, 0, 0, 7); ctx.fill(); }
    // 部屋の明るさに合わせて、絵の上だけに色をかける
    tint.width = tint.height = n; const g = tint.getContext('2d'); g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-atop';
    g.fillStyle = `rgba(10,7,22,${(dark * .34).toFixed(3)})`; g.fillRect(0, 0, n, n); if (warm > .01) { g.fillStyle = `rgba(255,140,60,${(warm * .10).toFixed(3)})`; g.fillRect(0, 0, n, n); }
    ctx.save(); ctx.globalAlpha = p.leaving && !p.path.length ? 0 : p.fade; ctx.imageSmoothingEnabled = n > w * scale; ctx.translate(x + (L.flip < 0 ? w : 0), y); ctx.scale(L.flip, 1); ctx.drawImage(tint, 0, 0, w, w); ctx.restore();
    if (def.afterHero) def.afterHero(p, dark, api);
  }
  /** 昼と夜の絵を、暗さの割合で混ぜて描く */
  function layer(name, dark, a, r, up, off) {      // off = ずらして描く量（同じ物をいくつも置くとき）
    const d = name ? name + '_day' : 'day', n = name ? name + '_night' : 'night';
    const put = (k, al) => { if (al <= .003 || !ok(k)) return; ctx.globalAlpha = al; const q = img[k].naturalWidth / W; if (r) ctx.drawImage(img[k], r[0] * q, r[1] * q, r[2] * q, r[3] * q, r[0] + (off ? off[0] : 0), r[1] - (up || 0) + (off ? off[1] : 0), r[2], r[3] + (up || 0)); else ctx.drawImage(img[k], 0, 0, W, H); };
    if (dark < .997) put(d, a); put(n, a * dark); ctx.globalAlpha = 1;
  }
  /** 炎と、そのまわりの明かり。S = 大きさ、hot = 勢い */
  function glow(x, y, r, rgb, a) { if (a <= .003) return; const g = ctx.createRadialGradient(x, y, 2, x, y, r); g.addColorStop(0, `rgba(${rgb},${a.toFixed(3)})`); g.addColorStop(1, `rgba(${rgb},0)`); ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.restore(); }
  function flames(X, Y, S, hot) {
    // 炎: 1 つの炎のふちを、ゆらぐ舌の形でつなぐ（外から 縁取り・赤・だいだい・黄）
    const tongue = (k, dy) => {
      const w = 74 * k * S, y = Y + dy; ctx.beginPath(); ctx.moveTo(X - w, y);
      const T = [[-.78, .48], [-.42, .78], [-.02, 1.08], [.36, .74], [.74, .52]];
      T.forEach(([u, h], i) => {
        const x = X + u * w + Math.sin(t * 4.2 + i * 1.7) * 5 * k, tip = y - h * 92 * k * S * hot * (1 + .13 * Math.sin(t * 7.1 + i * 2.3) + .07 * Math.sin(t * 13 + i)), px = i ? X + (T[i - 1][0] + u) / 2 * w : X - w, nx = i < 4 ? X + (T[i + 1][0] + u) / 2 * w : X + w, v = y - h * 26 * k;
        ctx.bezierCurveTo(px + 2, v - 16 * k, x - 9 * k, tip + 30 * k, x + Math.sin(t * 5.3 + i) * 5 * k, tip); ctx.bezierCurveTo(x + 5 * k, tip + 26 * k, nx - 2, v - 20 * k, nx, i < 4 ? y - 30 * k : y);
      });
      ctx.quadraticCurveTo(X, y + 14 * k, X - w, y); ctx.closePath();
    };
    ctx.lineJoin = 'round'; tongue(1, 0); ctx.strokeStyle = 'rgba(70,20,12,.75)'; ctx.lineWidth = 5; ctx.stroke(); ctx.fillStyle = '#d4531f'; ctx.fill(); tongue(.76, -2); ctx.fillStyle = '#ee8a2b'; ctx.fill(); tongue(.46, -4); ctx.fillStyle = '#ffd36b'; ctx.fill();
    ctx.fillStyle = '#ffc66a'; for (let i = 0; i < 5; i++) { const a = (t * .5 + i * .23) % 1; ctx.globalAlpha = 1 - a; ctx.fillRect(X + Math.sin(i * 9 + t * 2) * 40, Y - 40 - a * 80, 4, 4); } ctx.globalAlpha = 1;
  }
  /** 窓の外は、待機室と同じ空の色。panes = [x, y, 幅, 高さ] */
  function sky(s, y0, y1, panes) { const g = ctx.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, s.top); g.addColorStop(1, s.bottom); ctx.fillStyle = g; ctx.globalAlpha = .9; for (const q of panes) ctx.fillRect(...q); ctx.globalAlpha = 1; }
  /** 朝日と夕日の色（窓の側から差す） */
  function sun(s, dark, k) { if (s.sun === '#ffffff') return; const g = ctx.createLinearGradient(0, 0, W * .5, H); g.addColorStop(0, s.sun); g.addColorStop(1, s.sunFar); ctx.globalCompositeOperation = 'multiply'; ctx.globalAlpha = .75 * (k || 1) * (1 - dark * .7); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
  const api = { W, H, K, free, pick, taken, layer, glow, flames, sky, sun, drawHero, get ctx() { return ctx; }, get t() { return t; }, get opts() { return opts; }, get el() { return el; }, get people() { return people; } };
  function draw() {
    const s = root.Room.timeInfo(), dark = Math.min(1, Math.max(s.dark * 1.25, s.lights || 0)); el.dataset.phase = s.phase;
    ctx.setTransform(scale, 0, 0, scale, 0, 0); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    const L = Object.values(people); for (const p of L) p.draw = look(p); L.sort((a, b) => a.draw.z - b.draw.z);
    def.draw(api, dark, s, L);
  }
  function frame(now) {
    if (!on) return; raf = requestAnimationFrame(frame);
    if (last && now - last < 30) return;
    const dt = Math.min(.1, (now - (last || now)) / 1000); last = now; t += dt;
    if (!def.need.every(ok)) return;
    // 英雄の絵が届くまで（長くても 3 秒）待ってから始める
    if (!S0.go) { const w = def.people().filter(h => !def.ready(h.id)); S0.wait = (S0.wait || 0) + dt; if (w.length && S0.wait < 3) return; S0.go = true; el.querySelector('#' + ID + '-load').hidden = true; sync(true); }
    S0.sync = (S0.sync || 0) - dt; if (S0.sync <= 0) { S0.sync = .4; fit(); sync(); }
    for (const p of Object.values(people)) step(p, dt); if (def.tick) def.tick(dt, api); draw();
  }
  function hit(e) {
    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W, y = (e.clientY - r.top) / r.height * H; let best = null, bd = 150;
    for (const p of Object.values(people)) { if (!p.box || p.leaving) continue; const L = p.draw, cx = L.at[0], cy = L.at[1] - (L.stand || L.shadow ? 170 : L.bed != null ? 0 : 70), d = Math.hypot((x - cx) * (L.bed != null ? .6 : 1.2), (y - cy) * (L.bed != null ? 1.5 : .8)); if (d < bd) { bd = d; best = p.id; } }
    return best;
  }
  const me = {
    open(o) {
      el = document.getElementById(ID); cv = document.getElementById(ID + '-cv'); ctx = cv.getContext('2d'); opts = o;
      if (on) return; on = true; if (o.key) root.Room.host(o.key); focusBack = document.activeElement; load(); people = {}; whoKey = null; S0.go = false; S0.wait = 0; S0.sync = 0; last = 0; if (def.reset) def.reset();
      el.hidden = false; el.querySelector('#' + ID + '-load').hidden = false; el.querySelector('#' + ID + '-title').innerHTML = o.title(); root.Room.cover(true); fit();
      if (!cv.__b) { cv.__b = true; cv.addEventListener('click', (e) => { const id = hit(e); if (id) opts.onHero(id); }); root.addEventListener('resize', () => { if (on) fit(); }); }
      el.querySelector('.dorm-back').focus({ preventScroll: true }); raf = requestAnimationFrame(frame);
    },
    close(quiet) { if (!on) return; on = false; cancelAnimationFrame(raf); el.hidden = true; root.Room.cover(false); root.Room.host(null); if (!quiet && focusBack && document.body.contains(focusBack) && focusBack.focus) focusBack.focus({ preventScroll: true }); },
    isOpen() { return on; },
    /** テスト用 */
    debug() { return { go: !!S0.go, people: Object.values(people).map(p => ({ id: p.id, act: p.act, st: p.st, spot: p.spot && p.spot.kind + p.spot.i, pose: p.draw && p.draw.pose, x: Math.round(p.x), y: Math.round(p.y), leaving: !!p.leaving, at: p.draw && p.draw.at })) }; },
    screenPos(id) { const p = people[id], r = cv.getBoundingClientRect(); return p && p.draw ? { x: r.left + p.draw.at[0] / W * r.width, y: r.top + (p.draw.at[1] - (p.draw.stand || p.draw.shadow ? 170 : 40)) / H * r.height } : null; },
  };
  return me;
  } };
})(window);
