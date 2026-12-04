/* 星喚の塔 — 景色の部品（木・岩・草・干し草・柵・地面の模様）。待機室と塔の中で使う */
(function (root) {
  'use strict';
  const THREE = root.THREE;

  // ---------- 乱数とノイズ（同じ種なら同じ景色） ----------
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function noise2(seed) {
    const hash = (x, y) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
    const sm = (t) => t * t * (3 - 2 * t);
    const n = (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), u = sm(x - xi), v = sm(y - yi);
      const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    return (x, y) => n(x, y) * 0.6 + n(x * 2.1 + 13, y * 2.1 + 7) * 0.3 + n(x * 4.3 + 31, y * 4.3 + 17) * 0.1;
  }
  const hex = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

  // ---------- 形をまとめる（面ごとに少し色を揺らして、角ばった手づくりの感じに） ----------
  function merge(parts, seed) {
    const r = rng(seed || 1);
    const gs = parts.map(p => {
      const g = (p.geo.index ? p.geo.toNonIndexed() : p.geo.clone());
      g.applyMatrix4(p.m);
      g.computeVertexNormals();
      return [g, p];
    });
    const total = gs.reduce((s, [g]) => s + g.attributes.position.count, 0);
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
    let o = 0;
    for (const [g, p] of gs) {
      const n = g.attributes.position.count;
      pos.set(g.attributes.position.array, o * 3);
      nor.set(g.attributes.normal.array, o * 3);
      const c = new THREE.Color(p.color).convertSRGBToLinear();
      for (let i = 0; i < n; i += 3) {
        const k = 1 + (r() - 0.5) * (p.jitter == null ? 0.18 : p.jitter);
        for (let j = 0; j < 3 && i + j < n; j++) { const q = (o + i + j) * 3; col[q] = c.r * k; col[q + 1] = c.g * k; col[q + 2] = c.b * k; }
      }
      o += n;
      g.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  }
  const M4 = (x, y, z, sx, sy, sz, ry, rx, rz) => {
    const m = new THREE.Matrix4();
    m.compose(new THREE.Vector3(x || 0, y || 0, z || 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0)), new THREE.Vector3(sx || 1, sy || sx || 1, sz || sx || 1));
    return m;
  };

  // ---------- 部品の形 ----------
  const GEO = {};
  function geo(key) {
    if (GEO[key]) return GEO[key];
    const ico = (r, d) => new THREE.IcosahedronGeometry(r, d || 0);
    let g;
    switch (key) {
      case 'oak': g = merge([
        { geo: new THREE.CylinderGeometry(0.13, 0.22, 1.5, 6), m: M4(0, 0.75, 0), color: '#5a3e28', jitter: 0.12 },
        { geo: new THREE.CylinderGeometry(0.05, 0.09, 0.8, 5), m: M4(0.28, 1.25, 0.05, 1, 1, 1, 0, 0, -0.7), color: '#5a3e28' },
        { geo: ico(0.95, 1), m: M4(0, 2.15, 0, 1.05, 0.85, 1.05), color: '#3f6e2e' },
        { geo: ico(0.7, 1), m: M4(0.62, 1.85, 0.25, 1, 0.85, 1), color: '#4a7c34' },
        { geo: ico(0.68, 1), m: M4(-0.55, 1.9, -0.3, 1, 0.85, 1), color: '#365f28' },
        { geo: ico(0.6, 1), m: M4(0.1, 2.7, -0.15, 1, 0.8, 1), color: '#55893b' },
      ], 11); break;
      case 'birch': g = merge([
        { geo: new THREE.CylinderGeometry(0.09, 0.14, 2.2, 6), m: M4(0, 1.1, 0), color: '#d8d2c0', jitter: 0.25 },
        { geo: ico(0.62, 1), m: M4(0, 2.5, 0, 1, 1.25, 1), color: '#6a9a3a' },
        { geo: ico(0.45, 1), m: M4(0.35, 2.05, 0.15, 1, 1.1, 1), color: '#5a8a32' },
        { geo: ico(0.42, 1), m: M4(-0.3, 2.95, -0.1, 1, 1.1, 1), color: '#78a845' },
      ], 13); break;
      case 'pine': g = merge([
        { geo: new THREE.CylinderGeometry(0.1, 0.16, 1.0, 6), m: M4(0, 0.5, 0), color: '#4e3424' },
        { geo: new THREE.ConeGeometry(0.95, 1.3, 7), m: M4(0, 1.35, 0), color: '#2f5a32' },
        { geo: new THREE.ConeGeometry(0.75, 1.15, 7), m: M4(0, 2.05, 0, 1, 1, 1, 0.4), color: '#356638' },
        { geo: new THREE.ConeGeometry(0.5, 1.0, 7), m: M4(0, 2.7, 0, 1, 1, 1, 0.9), color: '#3d7240' },
      ], 17); break;
      case 'bush': g = merge([
        { geo: ico(0.5, 1), m: M4(0, 0.35, 0, 1, 0.8, 1), color: '#3f6e2e' },
        { geo: ico(0.38, 1), m: M4(0.38, 0.28, 0.1, 1, 0.8, 1), color: '#4a7c34' },
        { geo: ico(0.34, 1), m: M4(-0.32, 0.26, -0.12, 1, 0.8, 1), color: '#365f28' },
      ], 19); break;
      case 'rock': g = merge([
        { geo: new THREE.DodecahedronGeometry(0.55, 0), m: M4(0, 0.3, 0, 1.1, 0.75, 0.95), color: '#7a7a74', jitter: 0.22 },
        { geo: new THREE.DodecahedronGeometry(0.32, 0), m: M4(0.55, 0.16, 0.2, 1, 0.8, 1, 0.6), color: '#6a6a66', jitter: 0.22 },
      ], 23); break;
      case 'boulder': g = merge([
        { geo: new THREE.DodecahedronGeometry(0.85, 0), m: M4(0, 0.5, 0, 1.1, 0.85, 1), color: '#6e6c68', jitter: 0.2 },
        { geo: new THREE.DodecahedronGeometry(0.5, 0), m: M4(-0.7, 0.3, 0.35, 1, 0.8, 1, 1.1), color: '#7e7c76', jitter: 0.2 },
        { geo: new THREE.DodecahedronGeometry(0.35, 0), m: M4(0.65, 0.2, -0.4, 1, 0.8, 1, 0.3), color: '#64625e', jitter: 0.2 },
      ], 29); break;
      case 'hay': {
        const prof = [[0, 0], [0.62, 0], [0.66, 0.25], [0.6, 0.55], [0.45, 0.8], [0.22, 0.98], [0, 1.04]].map(([x, y]) => new THREE.Vector2(x, y));
        g = merge([
          { geo: new THREE.LatheGeometry(prof, 9), m: M4(0, 0, 0), color: '#c8a050', jitter: 0.2 },
          { geo: new THREE.TorusGeometry(0.6, 0.05, 4, 9), m: M4(0, 0.32, 0, 1.04, 1, 1.04, 0, Math.PI / 2), color: '#8a6a30' },
        ], 31); break;
      }
      case 'fence': g = merge([
        { geo: new THREE.BoxGeometry(0.12, 0.8, 0.12), m: M4(-0.9, 0.4, 0), color: '#6a4a2e' },
        { geo: new THREE.BoxGeometry(0.12, 0.8, 0.12), m: M4(0.9, 0.4, 0), color: '#6a4a2e' },
        { geo: new THREE.BoxGeometry(1.9, 0.08, 0.06), m: M4(0, 0.55, 0), color: '#7a5636' },
        { geo: new THREE.BoxGeometry(1.9, 0.08, 0.06), m: M4(0, 0.28, 0), color: '#7a5636' },
      ], 37); break;
      case 'stump': g = merge([
        { geo: new THREE.CylinderGeometry(0.26, 0.32, 0.35, 7), m: M4(0, 0.17, 0), color: '#5a3e28' },
        { geo: new THREE.CylinderGeometry(0.24, 0.24, 0.02, 7), m: M4(0, 0.355, 0), color: '#b08a5a' },
      ], 41); break;
      case 'log': g = merge([
        { geo: new THREE.CylinderGeometry(0.2, 0.22, 1.6, 7), m: M4(0, 0.2, 0, 1, 1, 1, 0, 0, Math.PI / 2), color: '#5e4028' },
      ], 43); break;
      case 'crate': g = merge([
        { geo: new THREE.BoxGeometry(0.6, 0.5, 0.6), m: M4(0, 0.25, 0), color: '#8a6440', jitter: 0.1 },
        { geo: new THREE.BoxGeometry(0.62, 0.06, 0.62), m: M4(0, 0.4, 0), color: '#5a3e28' },
      ], 47); break;
      case 'barrel': g = merge([
        { geo: new THREE.CylinderGeometry(0.26, 0.26, 0.62, 8), m: M4(0, 0.31, 0), color: '#7a5434', jitter: 0.1 },
        { geo: new THREE.CylinderGeometry(0.28, 0.28, 0.05, 8), m: M4(0, 0.5, 0), color: '#4a4a52' },
        { geo: new THREE.CylinderGeometry(0.28, 0.28, 0.05, 8), m: M4(0, 0.12, 0), color: '#4a4a52' },
      ], 53); break;
      case 'lantern': g = merge([
        { geo: new THREE.BoxGeometry(0.1, 1.6, 0.1), m: M4(0, 0.8, 0), color: '#3a2a20' },
        { geo: new THREE.BoxGeometry(0.4, 0.06, 0.06), m: M4(0.15, 1.55, 0), color: '#3a2a20' },
      ], 59); break;
      default: throw new Error('no geo ' + key);
    }
    GEO[key] = g;
    return g;
  }
  let solidMat = null;
  function material() {
    if (!solidMat) solidMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    return solidMat;
  }

  /**
   * 同じ形をたくさん置く（items: [{x, y, z, s, ry, tint}]）。tint は 0〜1 の明るさの違い
   * 返り値の mesh は instanceColor を持つので、あとから暗くできる（まだ見ていない場所など）
   */
  function scatter(key, items, opts) {
    opts = opts || {};
    const mesh = new THREE.InstancedMesh(geo(key), opts.material || material(), Math.max(1, items.length));
    mesh.count = items.length;
    const d = new THREE.Object3D();
    const c = new THREE.Color();
    items.forEach((it, i) => {
      d.position.set(it.x, it.y || 0, it.z);
      d.rotation.set(0, it.ry || 0, 0);
      const s = it.s || 1;
      d.scale.set(s * (it.sx || 1), s * (it.sy || 1), s * (it.sx || 1));
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
      const k = it.tint == null ? 1 : it.tint;
      mesh.setColorAt(i, c.setRGB(k, k, k));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = opts.shadow !== false;
    mesh.receiveShadow = true;
    mesh.userData.items = items;
    return mesh;
  }

  // ---------- 第38版: 風で揺れる（草・花・木の葉）。WIND.value に時間（秒）を入れる ----------
  const WIND = { value: 0 };
  /** 材質に「風で揺れる」を足す。base より上ほど大きく揺れる（amp は揺れ幅） */
  function windify(mat, amp, base) {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uWind = WIND;
      sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', [
        '#include <begin_vertex>',
        '#ifdef USE_INSTANCING',
        '  vec3 wp = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);',
        '#else',
        '  vec3 wp = vec3(modelMatrix[3][0], modelMatrix[3][1], modelMatrix[3][2]);',
        '#endif',
        '  float wk = max(0.0, position.y - ' + (base || 0).toFixed(2) + ');',
        '  float sw = sin(uWind * 1.7 + wp.x * 0.55 + wp.z * 0.8) * 0.7 + sin(uWind * 3.3 + wp.x * 1.4 - wp.z * 0.6) * 0.3;',
        '  transformed.x += sw * ' + amp.toFixed(3) + ' * wk;',
        '  transformed.z += sw * ' + (amp * 0.6).toFixed(3) + ' * wk;',
      ].join('\n'));
    };
    mat.customProgramCacheKey = () => 'wind' + amp + '_' + (base || 0);
    return mat;
  }

  // ---------- 草（交差した板。法線は上向きにして地面と同じ明るさに） ----------
  const tuftTex = {};
  function tuftTexture(kind) {
    if (tuftTex[kind]) return tuftTex[kind];
    const W = 16, H = kind === 'tall' ? 24 : 16;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    const r = rng(kind.length * 97 + 5);
    const pal = kind === 'tall' ? ['#a89a5e', '#9a8a52', '#b4a66a', '#8a7c48'] : kind === 'dark' ? ['#2e5224', '#345a28', '#3c6a2e'] : kind === 'ghost' ? ['#3e5a52', '#4a665a', '#56705e', '#5e6a50'] : kind === 'frost' ? ['#3e5878', '#4a6688', '#587498', '#34486a'] : ['#4e8236', '#5a9240', '#467830', '#68a048'];
    const blades = kind === 'tall' ? 9 : 11;
    for (let i = 0; i < blades; i++) {
      let x = 2 + r() * (W - 4), y = H - 1;
      const len = (kind === 'tall' ? 12 : 6) + r() * (kind === 'tall' ? 10 : 8);
      const lean = (r() - 0.5) * 0.7;
      const col = pal[Math.floor(r() * pal.length)];
      for (let k = 0; k < len; k++) { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), 1, 1); y -= 1; x += lean; }
      if (kind === 'tall') { g.fillStyle = '#c8bc88'; g.fillRect(Math.round(x), Math.round(y), 1, 2); }
      if (kind === 'frost') { g.fillStyle = '#cfe8ff'; g.fillRect(Math.round(x), Math.round(y) + 1, 1, 1); }   // 第45版: 氷の国の凍った草（先に霜）
    }
    if (kind === 'ghost') {                        // 第38版: 骨の帝国の青白い花
      const fl = ['#c8d4f8', '#e0dcf8', '#9cb4ec', '#b8a8e8'];
      for (let i = 0; i < 5; i++) { const fx = 2 + Math.floor(r() * 12), fy = 3 + Math.floor(r() * 7); g.fillStyle = fl[Math.floor(r() * fl.length)]; g.fillRect(fx, fy, 2, 2); g.fillStyle = '#f4f0ff'; g.fillRect(fx, fy, 1, 1); }
    }
    if (kind === 'flower') {
      const fl = ['#f0e070', '#f4f0f8', '#e88ab0', '#a8b8f0'];
      for (let i = 0; i < 4; i++) { g.fillStyle = fl[Math.floor(r() * fl.length)]; g.fillRect(2 + Math.floor(r() * 12), 4 + Math.floor(r() * 7), 2, 2); }
    }
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace; else t.encoding = THREE.sRGBEncoding;
    tuftTex[kind] = t;
    return t;
  }
  const tuftGeo = {};
  function tuft(kind, items) {
    const tall = kind === 'tall';
    const w = tall ? 0.9 : 0.6, h = tall ? 1.25 : 0.55;
    if (!tuftGeo[kind]) {
      const a = new THREE.PlaneGeometry(w, h); a.translate(0, h / 2, 0);
      const b = a.clone(); b.rotateY(Math.PI / 2);
      const c = a.clone(); c.rotateY(Math.PI / 4);
      // 裏から見ても明るいよう、向きを逆にした板も重ねる（法線はどれも上向き）
      const flip = (x) => { const y = x.clone(); y.rotateY(Math.PI); return y; };
      const parts = [a, b, c, flip(a), flip(b), flip(c)].map(x => x.toNonIndexed());
      const n = parts.reduce((s, x) => s + x.attributes.position.count, 0);
      const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), nor = new Float32Array(n * 3);
      let o = 0;
      for (const x of parts) { pos.set(x.attributes.position.array, o * 3); uv.set(x.attributes.uv.array, o * 2); o += x.attributes.position.count; }
      for (let i = 0; i < n; i++) nor[i * 3 + 1] = 1;
      const gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      gg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      gg.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      tuftGeo[kind] = gg;
    }
    const mat = windify(new THREE.MeshLambertMaterial({ map: tuftTexture(kind), alphaTest: 0.5 }), tall ? 0.14 : 0.2, 0);
    const mesh = scatter('bush', items, { material: mat, shadow: false });
    mesh.geometry = tuftGeo[kind];
    mesh.receiveShadow = true;
    return mesh;
  }

  // ---------- 地面の模様（キャンバスに1ドットずつ描く） ----------
  const PAL = {
    grass: ['#3c6a2c', '#467634', '#518239', '#5d8f40', '#6a9a48'].map(hex),
    meadow: ['#4a7a32', '#55873a', '#629442', '#70a04c'].map(hex),
    forest: ['#26401e', '#2c4a22', '#33552a', '#2a4620'].map(hex),
    dirt: ['#6e5236', '#7c5e3e', '#8a6a46', '#977650'].map(hex),
    dirtEdge: ['#5e5a30', '#665e34'].map(hex),
    stone: ['#8a8680', '#7e7a74', '#96928a', '#726e68'].map(hex),
    sand: ['#b8a070', '#c4ac7a', '#aa9264'].map(hex),
    water: ['#2a5a8a', '#2e6494', '#336c9e'].map(hex),
  };
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  /** ノイズの値 v（0〜1）と、ドットの位置からパレットの色を選ぶ（ディザで段差をなじませる） */
  function pick(pal, v, x, y) {
    const d = (BAYER[(y & 3) * 4 + (x & 3)] / 16 - 0.5) * 0.22;
    const i = Math.max(0, Math.min(pal.length - 1, Math.floor((v + d) * pal.length)));
    return pal[i];
  }
  /**
   * 地面の絵を作る。W×H ドット（2の累乗に切り上げたキャンバス）。
   * paint(x, y) → [r,g,b]。返り値の texture は repeat/offset で使う範囲を合わせてある
   */
  function paintGround(W, H, paint) {
    const CW = 1 << Math.ceil(Math.log2(W)), CH = 1 << Math.ceil(Math.log2(H));
    const c = document.createElement('canvas');
    c.width = CW; c.height = CH;
    const g = c.getContext('2d');
    const img = g.createImageData(CW, CH);
    const d = img.data;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const col = paint(x, y);
      const i = (y * CW + x) * 4;
      d[i] = col[0]; d[i + 1] = col[1]; d[i + 2] = col[2]; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;   // なめらかに（第9版）
    if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace; else t.encoding = THREE.sRGBEncoding;
    t.repeat.set(W / CW, H / CH);
    t.offset.set(0, 1 - H / CH);
    return t;
  }
  /** 線（道）を描いた「印」の板を作り、0〜1 の濃さを返す関数にする */
  function maskFrom(W, H, draw) {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.fillStyle = '#fff'; g.strokeStyle = '#fff';
    draw(g);
    const d = g.getImageData(0, 0, W, H).data;
    return (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? 0 : d[(y * W + x) * 4 + 3] / 255;
  }

  root.Scenery = { rng, noise2, merge, geo, scatter, tuft, paintGround, maskFrom, pick, PAL, hex, WIND, windify };
})(window);
