/* 星喚の塔 — 転送（第99版）: 体がドットの粒へほどけて昇って消える。来るときは、粒が集まって体になる
   素材ファイルなし。英雄のいまの絵から粒の色と位置を取る。field.js から使う。
   patch(mesh)      … 板の材質に「足元から順に消す」しくみを足す（作ったときに 1 回。あとから足すと描き方の作り直しで止まる）
   make(...)        … 1 人ぶんの粒と足元の光の輪。update(時刻) を毎コマ呼ぶ。時刻を逆に進めると、集まって現れる
   marker()         … 護衛・探索の目的地の、床の淡い光 */
(function (root) {
  'use strict';
  const DUR = 0.75, LIFE = 0.75, LEAD = 0.18;                 // 体が消えるまで・粒 1 つが消えるまで・輪が先に光る時間
  const TOTAL = LEAD + DUR + LIFE, WAIT = 0.22, LAND = 0.2;  // WAIT: 来るとき、輪が粒より先に出る時間 / LAND: 着いた瞬間に輪がはじける時間
  const NOISE = 0.16;                                         // 消えるふちのギザギザの幅（背の高さに対して）
  const hash = (x, y) => { const f = (v) => v - Math.floor(v); return f(Math.sin(x * 12.9898 + y * 78.233) * 437.585); };
  const HASH = 'float trHash(vec2 c) { return fract(sin(dot(c, vec2(12.9898, 78.233))) * 437.585); }\n';
  const CUT = 'float trD = uv0.y + (trHash(floor(uv0 * uGrid)) - 0.5) * ' + NOISE.toFixed(2) + ' - uCut; if (trD < 0.0) discard;';

  /** 板（mesh）と、ふちの光（halo）が同じ高さで消えるようにする */
  function patch(mesh) {
    const u = { uCut: { value: -1 }, uLit: { value: 0 }, uGrid: { value: new THREE.Vector2(48, 48) } };
    mesh.userData.tr = u;
    mesh.material.onBeforeCompile = (sh) => {
      sh.uniforms.uCut = u.uCut; sh.uniforms.uLit = u.uLit; sh.uniforms.uGrid = u.uGrid;
      sh.fragmentShader = HASH + 'uniform float uCut, uLit; uniform vec2 uGrid;\n' + sh.fragmentShader
        .replace('#include <map_fragment>', '#include <map_fragment>\n float trE = 0.0; if (uCut > -0.5) { vec2 uv0 = vUv; ' + CUT + ' trE = 1.0 - smoothstep(0.0, 0.14, trD); }')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(0.35, 0.7, 1.0) * trE + vec3(0.5, 0.75, 0.9) * uLit;');
    };
    mesh.material.customProgramCacheKey = () => 'transfer';
    const halo = mesh.userData.halo;
    if (halo) {
      halo.material.uniforms.uCut = u.uCut; halo.material.uniforms.uGrid = u.uGrid;
      halo.material.fragmentShader = HASH + 'uniform float uCut; uniform vec2 uGrid;\n' + halo.material.fragmentShader.replace('void main() {', 'void main() { if (uCut > -0.5) { vec2 uv0 = vUv; ' + CUT + ' }');
    }
    return u;
  }

  const PV = `attribute vec3 color; attribute vec3 seed; uniform float uT, uCell, uPx, uMin; varying vec4 vC; varying float vS;
    void main() {
      float a = (uT - seed.x) / ${LIFE.toFixed(2)}, k = clamp(a, 0.0, 1.0);
      vec3 p = position;
      float rise = pow(k, 2.3) * (1.3 + seed.y * 1.5);
      p.y += rise;
      p.x += (seed.z - 0.5) * k * 0.34 + sin(k * 5.0 + seed.y * 6.28) * 0.04 * k;
      p.z += sin(seed.z * 40.0) * 0.12 * k;
      vec3 glow = vec3(0.6, 0.88, 1.0);
      vC = vec4(mix(color, glow, smoothstep(0.0, 0.55, k) * (seed.z > 0.72 ? 0.5 : 1.0)) * (1.0 + 0.2 * k), a <= 0.0 || a >= 1.0 ? 0.0 : 1.0);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      vS = seed.y > 0.74 && k > 0.12 ? 1.0 : 0.0;                       // 4 分の 1 は、昇る縦の筋
      gl_PointSize = max(uMin, uCell * uPx * projectionMatrix[1][1] / gl_Position.w * (1.0 - k * k * 0.7)) * (vS > 0.5 ? 5.0 : 1.0);
    }`;
  const PF = 'varying vec4 vC; varying float vS; void main() { if (vC.a < 0.5 || (vS > 0.5 && abs(gl_PointCoord.x - 0.5) > 0.1)) discard; gl_FragColor = vec4(vC.rgb, 1.0); }';
  const RV = 'varying vec2 vQ; void main() { vQ = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  // 足元の光: ドットの荒さにそろえた輪と、内側の淡い光
  const RF = `uniform float r, op, fill, white; uniform vec3 col; varying vec2 vQ;
    void main() {
      vec2 q = (floor(vQ * 20.0) + 0.5) / 20.0; float d = length(q);
      if (d > r) discard;
      float ring = step(r - 0.1, d), in2 = step(abs(d - r * 0.68), 0.03) * 0.5;
      float rim = step(r - 0.05, d) * white;
      gl_FragColor = vec4(mix(col, vec3(0.92, 0.98, 1.0), rim), min(1.0, max(ring, in2) + fill * (1.0 - d / max(r, 0.01))) * op);
    }`;
  function disc(size, color) {
    const g = new THREE.PlaneGeometry(size * 2, size * 2); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { r: { value: size }, op: { value: 0 }, fill: { value: 0.5 }, white: { value: 0 }, col: { value: new THREE.Color(color) } }, vertexShader: RV, fragmentShader: RF, transparent: true, depthWrite: false }));     // 重なっても白く飛ばないよう、足し算にしない
    m.renderOrder = 1;
    return m;
  }

  /** 絵の色のついたドットを、粒の位置・色・始まる時刻にする */
  function cells(canvas, w, h, flip, step) {
    const W = canvas.width, H = canvas.height, d = canvas.getContext('2d').getImageData(0, 0, W, H).data;
    const pos = [], col = [], seed = [], gx = Math.round(W / step), gy = Math.round(H / step);
    for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
      const px = Math.min(W - 1, Math.floor((i + 0.5) * W / gx)), py = Math.min(H - 1, Math.floor((j + 0.5) * H / gy)), o = (py * W + px) * 4;
      if (d[o + 3] < 128) continue;
      const u = (i + 0.5) / gx, v = 1 - (j + 0.5) / gy, row = gy - 1 - j;
      pos.push((flip ? 0.5 - u : u - 0.5) * w, v * h, 0.02);
      col.push(d[o] / 255, d[o + 1] / 255, d[o + 2] / 255);
      seed.push(v + (hash(i, row) - 0.5) * NOISE, hash(row + 7, i + 3), hash(i * 3 + 11, row * 5 + 1));   // [0] はあとで時刻に直す
    }
    return { pos, col, seed, gx, gy };
  }

  /** o: scene, mesh（patch 済みの板）, canvas, w, h, flip, crisp（層）, low（粒を減らす）, calm（粒を出さない） */
  function make(o) {
    const tr = o.mesh.userData.tr, S = 1 + NOISE, group = new THREE.Group();
    const step = Math.max(1, Math.round(o.canvas.height / (o.low ? 40 : 60)));
    const c = cells(o.canvas, o.w, o.h, o.flip, step);
    let lo = 1, hi = 0;
    for (let i = 0; i < c.seed.length; i += 3) { lo = Math.min(lo, c.seed[i]); hi = Math.max(hi, c.seed[i]); }     // 絵の上下のあきは飛ばす
    if (hi <= lo) { lo = 0; hi = S; }
    for (let i = 0; i < c.seed.length; i += 3) c.seed[i] = LEAD + (c.seed[i] - lo) / (hi - lo) * DUR;
    let pts = null;
    if (!o.calm) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(c.pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(c.col, 3));
      g.setAttribute('seed', new THREE.Float32BufferAttribute(c.seed, 3));
      pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { uT: { value: -1 }, uCell: { value: o.h / c.gy }, uPx: { value: 400 }, uMin: { value: 2 } }, vertexShader: PV, fragmentShader: PF }));
      pts.frustumCulled = false; pts.renderOrder = 5; pts.layers.set(o.crisp);
      const size = new THREE.Vector2(); pts.onBeforeRender = (r) => { const t = r.getRenderTarget(); const h = t ? t.height : r.getDrawingBufferSize(size).y; pts.material.uniforms.uPx.value = h / 2; pts.material.uniforms.uMin.value = Math.max(1, h / 420); };     // 引いても砂にならない大きさ
      group.add(pts);
    }
    const ring = disc(0.75, 0x55c4ff); ring.material.uniforms.fill.value = 0.22; ring.material.uniforms.white.value = 1; group.add(ring);
    // 消えきる瞬間・現れはじめの、細い光の柱
    const pg = new THREE.PlaneGeometry(0.12, 2.6); pg.translate(0, 1.3, 0);
    const pole = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ color: 0xbfefff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })); pole.layers.set(o.crisp); pole.renderOrder = 4; group.add(pole);
    o.scene.add(group);
    tr.uGrid.value.set(c.gx, c.gy);
    const api = {
      total: o.out ? TOTAL : WAIT + TOTAL - LEAD + LAND, count: c.seed.length / 3,
      /** t = 始まってからの秒。返り値は、体の残り（1〜0） */
      update(t, az, mesh) {
        const T = o.out ? t : Math.max(0, TOTAL - Math.max(0, t - WAIT)), land = o.out ? -1 : (t - WAIT - (TOTAL - LEAD)) / LAND;
        const k = Math.max(0, Math.min(1, (T - LEAD) / DUR));
        tr.uCut.value = T <= LEAD ? -1 : k >= 1 ? 2 : lo + (hi - lo) * k;
        group.position.copy(mesh.position);
        if (pts) { pts.material.uniforms.uT.value = T; pts.rotation.y = az; pts.scale.set(Math.abs(mesh.scale.x), Math.abs(mesh.scale.y), 1); }
        ring.position.y = 0.05;
        const u = ring.material.uniforms, grow = Math.min(1, t / 0.25), out = o.out ? Math.max(0, 1 - Math.max(0, T - LEAD - DUR * 0.8) / 0.45) : 1 - Math.max(0, land);
        u.r.value = 0.2 + 0.34 * (1 - (1 - grow) * (1 - grow)) + 0.2 * Math.max(0, land); u.op.value = 0.85 * Math.min(1, grow * 1.6) * out; ring.visible = u.op.value > 0.01;
        const pk = o.out ? (T - LEAD - DUR * 0.92) / 0.2 : (t - WAIT) / 0.2;                  // 0〜1 のあいだだけ立つ
        pole.visible = !o.calm && pk > 0 && pk < 1; if (pole.visible) { pole.material.opacity = 0.8 * Math.sin(pk * Math.PI); pole.scale.x = 1.2 - pk * 0.8; pole.rotation.y = az; }
        tr.uLit.value = land > 0 ? Math.max(0, 1 - land * 1.6) : 0;
        return 1 - k;
      },
      dispose() { tr.uLit.value = 0; if (!o.out) tr.uCut.value = -1; o.scene.remove(group); pg.dispose(); pole.material.dispose(); if (pts) { pts.geometry.dispose(); pts.material.dispose(); } ring.geometry.dispose(); ring.material.dispose(); },
    };
    return api;
  }

  /** 護衛・探索の目的地。門の代わりの、床の淡い光 */
  function marker() {
    const m = disc(1.25, 0xffd36a); m.material.uniforms.fill.value = 0.3; m.visible = false;
    return { mesh: m, update(t, on) { m.visible = on; if (on) m.material.uniforms.op.value = 0.42 + 0.14 * Math.sin(t * 2.2); } };
  }
  root.Transfer = { patch, make, marker, TOTAL, IN: WAIT + TOTAL - LEAD + LAND };
})(typeof window !== 'undefined' ? window : globalThis);
