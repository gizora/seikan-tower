/* 星喚の塔 — 星の門（第86版）: 任務を果たすと開く、出口のワープゲート
   白い石と金のアーチ。任務を果たすと地面から現れ（それまでは見えない）、中に星空の渦が回り、足元に魔法陣が広がり、光の粒が吸い込まれる。
   素材ファイルなし（形・渦・魔法陣はコードで作る）。field.js から FieldGate.make(W3) で呼ぶ。
   返り値: { group, update(dt, t, open, behind, left) }。向きは置いたときのまま（カメラについて回らない）。
   behind = 門の向こうにだれかいる。そのあいだは門を透かして、姿が見えるようにする。
   left = 消えるまでの秒数。残り 10 秒から光がまたたいて弱まり、最後の 2 秒で門ごと消える */
(function (root) {
  'use strict';
  const HALF = 1.05, SPRING = 1.95, BASE = 0.3;   // 開口の半分の幅・アーチが始まる高さ・台座の高さ
  const EYE = BASE + 1.62;                        // 渦の中心の高さ
  const PARTICLES = 44;

  let circleTex = null;
  function magicCircle() {
    if (circleTex) return circleTex;
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const g = c.getContext('2d'); g.translate(256, 256);
    g.strokeStyle = '#fff'; g.fillStyle = '#fff';
    const ring = (r, w) => { g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); };
    ring(244, 6); ring(226, 3); ring(176, 5); ring(120, 3);
    for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2, r1 = i % 4 ? 210 : 190; g.lineWidth = i % 4 ? 3 : 6; g.beginPath(); g.moveTo(Math.cos(a) * r1, Math.sin(a) * r1); g.lineTo(Math.cos(a) * 224, Math.sin(a) * 224); g.stroke(); }
    g.lineWidth = 4;                              // 八芒星（四角を2つ重ねる）
    for (const o of [0, Math.PI / 4]) { g.beginPath(); for (let i = 0; i < 4; i++) { const a = o + i * Math.PI / 2; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 176, Math.sin(a) * 176); } g.closePath(); g.stroke(); }
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.beginPath(); g.arc(Math.cos(a) * 176, Math.sin(a) * 176, 12, 0, Math.PI * 2); g.fill(); }
    circleTex = new THREE.CanvasTexture(c);
    return circleTex;
  }

  function make(W3) {
    const group = new THREE.Group();
    const white = W3.mat(W3.TEX.marble()).clone(); white.emissive.set(0x2c2a34);
    const gold = new THREE.MeshLambertMaterial({ color: 0xd8a94a, emissive: 0x3a2408 });
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z || 0); m.castShadow = true; m.receiveShadow = true; group.add(m); return m; };

    // 台座（2 段）
    add(W3.boxGeo(4.0, 0.15, 1.9, 2), white, 0, 0.075, 0);
    add(W3.boxGeo(3.4, 0.15, 1.35, 2), white, 0, 0.225, 0);
    // 柱: 金の帯・台・柱頭と、外側の細い柱
    for (const s of [-1, 1]) {
      const x = s * (HALF + 0.22);
      add(W3.boxGeo(0.62, 0.3, 0.72, 2), white, x, BASE + 0.15, 0);
      add(W3.boxGeo(0.42, SPRING - 0.3, 0.5, 2), white, x, BASE + 0.3 + (SPRING - 0.3) / 2, 0);
      add(new THREE.BoxGeometry(0.5, 0.09, 0.58), gold, x, BASE + 0.36, 0);
      add(new THREE.BoxGeometry(0.5, 0.09, 0.58), gold, x, BASE + SPRING * 0.62, 0);
      add(W3.boxGeo(0.64, 0.18, 0.7, 2), white, x, BASE + SPRING, 0);
      add(new THREE.BoxGeometry(0.7, 0.07, 0.76), gold, x, BASE + SPRING + 0.12, 0);
      const ox = s * (HALF + 0.62);
      add(W3.boxGeo(0.24, 2.5, 0.28, 2), white, ox, BASE + 1.25, 0);
      add(new THREE.ConeGeometry(0.17, 0.62, 4), gold, ox, BASE + 2.8, 0);
    }
    // アーチの石（11 個。まん中の石は金）
    const N = 11, R = HALF + 0.2;
    for (let i = 0; i < N; i++) {
      const a = Math.PI * (i + 0.5) / N, key = i === (N - 1) / 2;
      const b = add(W3.boxGeo(0.4, Math.PI * R / N * 1.12, key ? 0.62 : 0.5, 2), key ? gold : white, Math.cos(a) * R, BASE + SPRING + Math.sin(a) * R, 0);
      b.rotation.z = a;
    }
    // 開口のふち（開くと光る金の線）
    const rimMat = new THREE.MeshBasicMaterial({ color: 0x6a5228 });
    const rimArc = new THREE.Mesh(new THREE.TorusGeometry(HALF, 0.05, 5, 24, Math.PI), rimMat); rimArc.position.set(0, BASE + SPRING, 0.24); group.add(rimArc);
    const rimBack = rimArc.clone(); rimBack.position.z = -0.24; group.add(rimBack);   // 第87版: 裏から見えることもあるので、ふちは両側に
    for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.09, SPRING, 0.09), rimMat); l.position.set(s * HALF, BASE + SPRING / 2, 0.24); group.add(l); const lb = l.clone(); lb.position.z = -0.24; group.add(lb); }
    // 頂の星
    const starMat = new THREE.MeshBasicMaterial({ color: 0x8a7440 });
    const star = new THREE.Group();
    for (let i = 0; i < 2; i++) { const q = new THREE.Mesh(new THREE.OctahedronGeometry(0.3), starMat); q.scale.set(i ? 1.15 : 0.42, i ? 0.42 : 1.5, 0.42); star.add(q); }
    group.add(star);

    // 渦（星空）
    const sh = new THREE.Shape();
    sh.moveTo(-HALF, 0); sh.lineTo(HALF, 0); sh.lineTo(HALF, SPRING); sh.absarc(0, SPRING, HALF, 0, Math.PI, false); sh.lineTo(-HALF, 0);
    const swirlMat = new THREE.ShaderMaterial({
      uniforms: { uT: { value: 0 }, uK: { value: 0 }, uFlash: { value: 0 }, uA: { value: 1 } },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform float uT; uniform float uK; uniform float uFlash; uniform float uA; varying vec2 vP;',
        'float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'vec2 rot(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }',
        'float stars(vec2 p, float n, float th) { vec2 q = p * n, i = floor(q), f = fract(q) - 0.5; float r = h(i); return step(th, r) * smoothstep(0.42, 0.1, length(f)) * (0.6 + 0.4 * sin(uT * 3.0 + r * 60.0)); }',
        'void main() {',
        '  vec2 p = (vP - vec2(0.0, ' + (EYE - BASE).toFixed(2) + ')) / 1.25;',
        '  float r = length(p), a = atan(p.y, p.x);',
        '  float s = sin(a * 3.0 + 6.0 * log(r + 0.12) + uT * 1.5);',
        '  float arm = smoothstep(-0.1, 1.0, s) * smoothstep(1.35, 0.25, r);',
        '  vec3 col = mix(vec3(0.03, 0.04, 0.16), vec3(0.10, 0.16, 0.46), smoothstep(1.4, 0.1, r));',
        '  col = mix(col, vec3(0.42, 0.52, 1.0), arm * 0.75);',
        '  col += vec3(0.55, 0.30, 0.75) * smoothstep(0.2, 1.0, sin(a * 3.0 + 6.0 * log(r + 0.12) + uT * 1.5 + 1.7)) * smoothstep(1.3, 0.3, r) * 0.35;',
        '  col += vec3(1.0, 0.92, 0.72) * exp(-r * r * 11.0) * 0.95;',
        '  float st = stars(rot(p, uT * 0.25), 9.0, 0.80) + stars(rot(p, uT * 0.12) + 3.7, 15.0, 0.90);',
        '  vec3 shut = vec3(0.035, 0.04, 0.10) + vec3(0.10, 0.12, 0.22) * stars(p, 9.0, 0.88);',
        '  col = mix(shut, col + vec3(0.95, 0.95, 1.0) * st, uK) + vec3(0.8, 0.85, 1.0) * uFlash;',
        '  gl_FragColor = vec4(min(col, vec3(1.0)), uA);',
        '}'].join('\n'),
      side: THREE.DoubleSide,
    });
    const solid = [white, gold, rimMat, starMat, swirlMat];
    for (const m of solid) m.transparent = true;
    const swirl = new THREE.Mesh(new THREE.ShapeGeometry(sh, 16), swirlMat); swirl.position.set(0, BASE, 0); group.add(swirl);

    // 足元の魔法陣（金と青の 2 枚が逆に回る）
    const discs = [[3.1, 0xf2bc58, 0.05], [2.2, 0x9cc4ff, 0.07]].map(([r, color, y], i) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), new THREE.MeshBasicMaterial({ map: magicCircle(), color, transparent: true, opacity: 0, depthWrite: false, fog: false }));
      m.rotation.x = -Math.PI / 2; m.position.set(0, y, i ? 1.1 : 0.5); m.visible = false; group.add(m);
      return m;
    });
    // 吸い込まれる光の粒
    const pos = new Float32Array(PARTICLES * 3);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dots = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xcfe4ff, size: 0.13, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    dots.frustumCulled = false; dots.visible = false; group.add(dots);

    const cRimOff = new THREE.Color(0x6a5228), cRimOn = new THREE.Color(0xffe2a0), cStarOff = new THREE.Color(0x8a7440), cStarOn = new THREE.Color(0xfff0c0);
    let k = 0, flash = 0, was = false, alpha = 1, rise = 0;   // rise: 0 → 1 で地面から現れる（第88版）
    function update(dt, t, open, behind, left) {
      if (!group.visible) return;                 // 見えてから開く演出を始める
      if (open && !was) flash = 1;
      was = open;
      alpha += ((behind ? (open ? 0.45 : 0.3) : 1) - alpha) * Math.min(1, dt * 7);
      const rest = open ? left - 0.5 : 99, gone = Math.max(0, Math.min(1, rest / 2));   // gone: 1 → 0 で門ごと消える
      if (gone <= 0) { group.visible = false; return; }
      rise = Math.min(1, rise + dt / 0.9);
      const up = 1 - Math.pow(1 - rise, 3); group.scale.y = 0.05 + 0.95 * up;
      const a = alpha * gone * up, clear = a < 0.97;
      for (const m of solid) { m.opacity = clear ? a : 1; m.depthWrite = !clear; }
      swirlMat.uniforms.uA.value = clear ? a : 1;
      k = open && rise > 0.5 ? Math.min(1, k + dt / 1.4) : 0;
      flash = Math.max(0, flash - dt / 0.9);
      const weak = Math.max(0, Math.min(1, (10 - rest) / 8));                            // 0 → 1 で光が弱まる
      const e = (1 - Math.pow(1 - k, 3)) * (1 - weak * (0.6 + 0.25 * Math.sin(t * 7)));
      swirlMat.uniforms.uT.value = t % 1000; swirlMat.uniforms.uK.value = e; swirlMat.uniforms.uFlash.value = flash * flash * 0.8;
      rimMat.color.copy(cRimOff).lerp(cRimOn, e); starMat.color.copy(cStarOff).lerp(cStarOn, e);
      star.position.y = BASE + SPRING + R + 0.62 + (open ? Math.sin(t * 1.6) * 0.07 : 0);
      star.rotation.y = open ? t * 0.9 : 0;
      discs.forEach((m, i) => { m.visible = e > 0; m.scale.setScalar(0.3 + 0.7 * e); m.rotation.z = (i ? -1 : 1) * t * 0.22; m.material.opacity = e * (i ? 0.7 : 0.85); });
      dots.visible = e > 0;
      if (dots.visible) {
        dots.material.opacity = e * 0.95;
        for (let i = 0; i < PARTICLES; i++) {
          const u = (t * (0.22 + (i % 5) * 0.025) + i * 0.618) % 1, q = 1 - u;     // 1 → 0 で中心へ
          const a = i * 2.4 + u * 5, rad = q * (1.5 + (i % 7) * 0.2);
          pos[i * 3] = Math.cos(a) * rad;
          pos[i * 3 + 1] = Math.max(0.15, EYE + Math.sin(a) * rad * 0.8);
          pos[i * 3 + 2] = 0.12 + q * q * (1.4 + (i % 3) * 0.5);
        }
        geo.attributes.position.needsUpdate = true;
      }
    }
    return { group, update };
  }
  /** 門の正面の向き。地図の 4 方向のうち、入口からの道のりがいちばん短い側（英雄たちが来る側）を向く */
  function facing(map) {
    const { x, y } = map.exit; let best = 0, bd = Infinity;
    for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) {
      let d = -1;
      for (let k = 1; k <= 3; k++) { const X = x + dx * k, Y = y + dy * k, v = X < 0 || Y < 0 || X >= map.w || Y >= map.h || !map.dist ? -1 : map.dist[Y * map.w + X]; if (v < 0) break; d = v + (3 - k) * 4; }
      if (d >= 0 && d < bd) { bd = d; best = Math.atan2(dx, dy); }
    }
    return best;
  }
  root.FieldGate = { make, facing };
})(window);
