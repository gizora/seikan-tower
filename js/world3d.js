/* 星喚の塔 — 立体の世界の共通部分（three.js の準備・光・カメラ・ドット絵の板・ドットの質感） */
(function (root) {
  'use strict';
  const THREE = root.THREE;

  // ---------- ドットの質感（コードで描く） ----------
  const texCache = {};
  function pixelTexture(key, w, h, draw, repeat) {
    if (texCache[key]) return texCache[key];
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    draw(g, w, h);
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter; t.generateMipmaps = true;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (repeat) t.repeat.set(repeat[0], repeat[1]);
    if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace; else t.encoding = THREE.sRGBEncoding;
    texCache[key] = t;
    return t;
  }
  function noiseFill(g, w, h, cols, seed) {
    let s = seed || 7;
    const r = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { g.fillStyle = cols[Math.floor(r() * cols.length)]; g.fillRect(x, y, 1, 1); }
  }
  const TEX = {
    grass: () => pixelTexture('grass', 16, 16, (g, w, h) => { noiseFill(g, w, h, ['#4a6a34', '#527a3a', '#466430', '#5a823e', '#3e5a2c'], 3); }),
    dirt: () => pixelTexture('dirt', 16, 16, (g, w, h) => { noiseFill(g, w, h, ['#7a6244', '#6e583c', '#846a4a', '#665036'], 5); }),
    sand: () => pixelTexture('sand', 16, 16, (g, w, h) => { noiseFill(g, w, h, ['#b89a64', '#a88c5a', '#c4a670', '#9c8250'], 9); }),
    stone: () => pixelTexture('stone', 16, 16, (g) => {
      noiseFill(g, 16, 16, ['#7a7686', '#726e7e', '#827e8e', '#6a6676'], 11);
      g.fillStyle = '#4e4a5a';
      for (let y = 0; y < 16; y += 4) { g.fillRect(0, y, 16, 1); for (let x = (y / 4) % 2 ? 4 : 0; x < 16; x += 8) g.fillRect(x, y, 1, 4); }
    }),
    brick: () => pixelTexture('brick', 16, 16, (g) => {
      noiseFill(g, 16, 16, ['#8a5a44', '#7e523e', '#94624a', '#744a38'], 13);
      g.fillStyle = '#4a3028';
      for (let y = 0; y < 16; y += 4) { g.fillRect(0, y, 16, 1); for (let x = (y / 4) % 2 ? 4 : 0; x < 16; x += 8) g.fillRect(x, y, 1, 4); }
    }),
    wood: () => pixelTexture('wood', 16, 16, (g) => {
      noiseFill(g, 16, 16, ['#7a5236', '#704a30', '#84593a', '#6a442c'], 17);
      g.fillStyle = '#4a2e1c'; for (let x = 0; x < 16; x += 4) g.fillRect(x, 0, 1, 16);
    }),
    plaster: () => pixelTexture('plaster', 16, 16, (g) => { noiseFill(g, 16, 16, ['#d8ccb4', '#d0c4aa', '#ded2bc', '#c8bca4'], 19); g.fillStyle = '#6a4a30'; g.fillRect(0, 0, 16, 1); g.fillRect(0, 15, 16, 1); g.fillRect(0, 0, 1, 16); g.fillRect(15, 0, 1, 16); }),
    roofRed: () => pixelTexture('roofRed', 16, 16, (g) => { noiseFill(g, 16, 16, ['#8a3a32', '#7e342c', '#96423a', '#722e28'], 23); g.fillStyle = '#4a1e1a'; for (let y = 0; y < 16; y += 3) g.fillRect(0, y, 16, 1); }),
    roofBlue: () => pixelTexture('roofBlue', 16, 16, (g) => { noiseFill(g, 16, 16, ['#3a4a6a', '#34445e', '#405474', '#2e3c56'], 29); g.fillStyle = '#1e2638'; for (let y = 0; y < 16; y += 3) g.fillRect(0, y, 16, 1); }),
    roofSlate: () => pixelTexture('roofSlate', 16, 16, (g) => { noiseFill(g, 16, 16, ['#4a4a52', '#42424a', '#52525a', '#3a3a42'], 31); g.fillStyle = '#26262c'; for (let y = 0; y < 16; y += 3) g.fillRect(0, y, 16, 1); }),
    marble: () => pixelTexture('marble', 16, 16, (g) => { noiseFill(g, 16, 16, ['#e4e0ec', '#dcd8e4', '#ece8f4', '#d4d0dc'], 37); }),
    rock: (tone) => pixelTexture('rock' + tone, 16, 16, (g) => { noiseFill(g, 16, 16, tone, 41); g.fillStyle = 'rgba(0,0,0,0.25)'; for (let i = 0; i < 6; i++) g.fillRect((i * 5) % 16, (i * 7) % 16, 3, 1); }),
    floor: (tone) => pixelTexture('floor' + tone.join(), 16, 16, (g) => { noiseFill(g, 16, 16, tone, 43); g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, 0, 16, 1); g.fillRect(0, 0, 1, 16); }),
    water: () => pixelTexture('water', 16, 16, (g) => { noiseFill(g, 16, 16, ['#2a6a9a', '#2e72a4', '#26628e', '#3a82b4'], 47); g.fillStyle = '#7ac0e8'; g.fillRect(3, 5, 4, 1); g.fillRect(10, 11, 3, 1); }),
  };

  /** 層 1 = 画面の細かさのまま描くもの（英雄・敵・アイコン・エフェクト）。層 0 = ドットで描く景色 */
  const CRISP = 1;
  function crisp(o) { o.traverse(c => c.layers.set(CRISP)); return o; }

  function mat(tex, opts) { return new THREE.MeshLambertMaterial(Object.assign({ map: tex }, opts || {})); }

  // ---------- ドット絵の板（いつもカメラの方を向く） ----------
  const spriteTex = new WeakMap();
  function canvasTexture(canvas) {
    let t = spriteTex.get(canvas);
    if (t) return t;
    t = new THREE.CanvasTexture(canvas);
    t.magFilter = THREE.NearestFilter; t.minFilter = canvas.hd ? THREE.LinearFilter : THREE.NearestFilter; t.generateMipmaps = false;
    if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace; else t.encoding = THREE.sRGBEncoding;
    spriteTex.set(canvas, t);
    return t;
  }
  /** 足もとを原点にした板。w, h は世界の大きさ */
  function makeBillboard(canvas, w, h) {
    const geo = new THREE.PlaneGeometry(w, h);
    geo.translate(0, h / 2, 0);
    const material = new THREE.MeshLambertMaterial({ map: canvasTexture(canvas), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });
    const m = new THREE.Mesh(geo, material);
    m.castShadow = true;
    m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: material.map, alphaTest: 0.5 });
    m.userData.billboard = true;
    m.layers.set(CRISP);
    return m;
  }
  function setBillboardCanvas(mesh, canvas, flip) {
    const t = canvasTexture(canvas);
    if (mesh.material.map !== t) { mesh.material.map = t; if (mesh.material.emissiveMap) mesh.material.emissiveMap = t; mesh.material.needsUpdate = true; mesh.customDepthMaterial.map = t; mesh.customDepthMaterial.needsUpdate = true; }
    // 第31版: 板を左右反転（scale.x をマイナス）すると、光の向き（法線）まで裏返って暗く写るので、絵の UV だけを反転する
    mesh.scale.x = Math.abs(mesh.scale.x);
    const f = !!flip;
    if (!!mesh.userData.uvFlip !== f) {
      const uv = mesh.geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
      uv.needsUpdate = true;
      mesh.userData.uvFlip = f;
    }
  }
  /** 小さなアイコン（頭の上に出す） */
  function iconSprite(text, color, size) {
    const c = document.createElement('canvas');
    c.width = 32; c.height = 32;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(10,8,20,0.8)'; g.beginPath(); g.arc(16, 16, 14, 0, Math.PI * 2); g.fill();
    g.strokeStyle = color || '#ffd040'; g.lineWidth = 2; g.stroke();
    g.fillStyle = color || '#ffd040'; g.font = 'bold 20px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 16, 17);
    const t = new THREE.CanvasTexture(c);
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
    s.scale.set(size || 0.6, size || 0.6, 1);
    s.renderOrder = 10;
    s.layers.set(CRISP);
    return s;
  }
  function blobShadow(r) {
    const c = document.createElement('canvas');
    c.width = 32; c.height = 32;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(16, 16, 2, 16, 16, 15);
    grd.addColorStop(0, 'rgba(0,0,0,0.55)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 32, 32);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.02;
    return m;
  }

  // ---------- ドットの景色 + くっきりした英雄（2回に分けて描く） ----------
  class PixelRenderPass extends THREE.Pass {
    constructor(scene, camera, dots) {
      super();
      this.scene = scene; this.camera = camera;
      this.dots = dots || 220;                 // 画面の短い辺あたりのドットの数
      this.needsSwap = false;
      this.low = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      this.low.depthTexture = new THREE.DepthTexture(4, 4);
      this.low.depthTexture.type = THREE.UnsignedIntType;
      this.quad = new THREE.FullScreenQuad(new THREE.ShaderMaterial({
        uniforms: { tColor: { value: this.low.texture }, tDepth: { value: this.low.depthTexture } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: 'uniform sampler2D tColor; uniform sampler2D tDepth; varying vec2 vUv; void main() { gl_FragColor = texture2D(tColor, vUv); gl_FragDepthEXT = texture2D(tDepth, vUv).r; }',
        depthTest: true, depthWrite: true, depthFunc: THREE.AlwaysDepth, toneMapped: false,
        extensions: { fragDepth: true },
      }));
    }
    setSize(w, h) {
      const k = this.dots / Math.max(1, Math.min(w, h));
      this.low.setSize(Math.max(8, Math.round(w * k)), Math.max(8, Math.round(h * k)));
    }
    render(renderer, writeBuffer, readBuffer) {
      const cam = this.camera, scene = this.scene;
      const auto = renderer.autoClear, shadowAuto = renderer.shadowMap.autoUpdate;
      cam.layers.set(0);
      renderer.setRenderTarget(this.low);
      renderer.clear();
      renderer.render(scene, cam);
      renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
      renderer.clear();
      this.quad.render(renderer);
      cam.layers.set(CRISP);
      renderer.autoClear = false;
      renderer.shadowMap.autoUpdate = false;
      const bg = scene.background; scene.background = null;
      renderer.render(scene, cam);
      scene.background = bg;
      renderer.shadowMap.autoUpdate = shadowAuto;
      renderer.autoClear = auto;
      cam.layers.enableAll();
    }
  }
  // ---------- 第36版: 色味の調整（彩度・明暗の差・色かぶり・暗部の持ち上げ） ----------
  const GradeShader = {
    uniforms: { tDiffuse: { value: null }, saturation: { value: 1.0 }, contrast: { value: 1.0 }, tint: { value: new THREE.Vector3(1, 1, 1) }, lift: { value: new THREE.Vector3(0, 0, 0) }, vignette: { value: 0 }, filmic: { value: 0 }, shadowTint: { value: new THREE.Vector3(1, 1, 1) }, highTint: { value: new THREE.Vector3(1, 1, 1) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform sampler2D tDiffuse; uniform float saturation; uniform float contrast; uniform vec3 tint; uniform vec3 lift; uniform float vignette; uniform float filmic; uniform vec3 shadowTint; uniform vec3 highTint; varying vec2 vUv;',
      'void main() {',
      '  vec4 c = texture2D(tDiffuse, vUv);',
      '  vec3 a = c.rgb * 1.12; vec3 fm = clamp((a * (2.51 * a + 0.03)) / (a * (2.43 * a + 0.59) + 0.14), 0.0, 1.0);',   // 第46版: トーンマッピング（明るい所が白く飛ばず、なめらかに収まる）
      '  c.rgb = mix(c.rgb, fm, filmic);',
      '  float tl = dot(c.rgb, vec3(0.299, 0.587, 0.114));',
      '  c.rgb *= mix(shadowTint, highTint, smoothstep(0.15, 0.75, tl));',   // 暗い所と明るい所に別の色をのせる（LUT の代わり）
      '  float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));',
      '  vec3 col = mix(vec3(l), c.rgb, saturation);',
      '  col = (col - 0.5) * contrast + 0.5;',
      '  col = col * tint + lift * (1.0 - col);',
      '  float vd = length((vUv - 0.5) * vec2(1.0, 1.2));',             // 第45版: 周りを暗く（真ん中の動きに目が行く）
      '  col *= 1.0 - vignette * smoothstep(0.3, 0.85, vd);',
      '  gl_FragColor = vec4(clamp(col, 0.0, 1.0), c.a);',
      '}'].join('\n'),
  };

  // ---------- 第78版: 手ごたえの仕上げ（衝撃波の波紋・色ずれ・画面の光・火の熱のゆらぎ） ----------
  // 考え方と数値は MengTo/Skills の pixel-game-shaders（MIT）を参考にした。距離は画面の高さで測り、横長・縦長でも波紋が丸くなるようにする。
  const ImpactShader = {
    uniforms: { tDiffuse: { value: null }, rings: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0)) }, aspect: { value: 1 }, ringW: { value: 0.05 },
      ab: { value: 0 }, flash: { value: 0 }, heat: { value: 0 }, time: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform sampler2D tDiffuse; uniform vec4 rings[4]; uniform float aspect; uniform float ringW; uniform float ab; uniform float flash; uniform float heat; uniform float time; varying vec2 vUv;',
      'void main() {',
      '  vec2 u = vUv; float band = 0.0;',
      '  for (int i = 0; i < 4; i++) {',                                    // 波紋: 輪の山のところだけ、外へ押し出す
      '    vec4 R = rings[i]; if (R.w <= 0.0) continue;',
      '    vec2 e = (vUv - R.xy) * vec2(aspect, 1.0); float d = length(e);',
      '    float k = (d - R.z) / ringW; float g = exp(-k * k) * R.w;',
      '    u -= normalize(e + 1e-5) * g / vec2(aspect, 1.0); band += g;',
      '  }',
      '  if (heat > 0.0) {',                                                 // 熱のゆらぎ: すぐ下が橙〜赤に光っている所だけ、細かく揺らす
      '    vec3 b = texture2D(tDiffuse, vUv - vec2(0.0, 0.018)).rgb + texture2D(tDiffuse, vUv - vec2(0.0, 0.04)).rgb;',
      '    b *= 0.5; float hk = clamp((b.r - max(1.35 * b.g, 2.2 * b.b) - 0.06) * 4.0, 0.0, 1.0) * heat;',
      '    u += vec2(sin(150.0 * vUv.y + 7.0 * time), cos(95.0 * vUv.x + 5.0 * time)) * 0.0011 * hk;',
      '  }',
      '  vec2 off = (u - 0.5) * (ab + band * 0.04);',                         // 色ずれ: 画面の真ん中から外へ、赤と青を少しずらす
      '  vec4 c = texture2D(tDiffuse, u);',
      '  if (ab + band > 0.0) { c.r = texture2D(tDiffuse, u + off).r; c.b = texture2D(tDiffuse, u - off).b; }',
      '  c.rgb += vec3(0.8, 0.9, 1.0) * flash;',
      '  gl_FragColor = c;',
      '}'].join('\n'),
  };

  // 第36版: ミニチュア風のぼかし（真ん中の帯はくっきり、上下に行くほどぼける）。dir: [1,0] 横 / [0,1] 縦
  function tiltBandShader(dir) {
    return {
      uniforms: { tDiffuse: { value: null }, amount: { value: 1 / 512 }, r: { value: 0.55 }, band: { value: 0.2 }, topK: { value: 1.4 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform sampler2D tDiffuse; uniform float amount; uniform float r; uniform float band; uniform float topK; varying vec2 vUv;',
        'void main() {',
        '  float dy = vUv.y - r;',
        '  float d = max(0.0, abs(dy) - band) / (1.0 - band);',
        '  d *= dy > 0.0 ? topK : 1.0;',             // 画面の上（遠く）を強くぼかす
        '  vec2 o = vec2(' + dir[0].toFixed(1) + ', ' + dir[1].toFixed(1) + ') * amount * d * d * 6.0;',
        '  vec4 sum = texture2D(tDiffuse, vUv) * 0.2270;',
        '  sum += (texture2D(tDiffuse, vUv + o) + texture2D(tDiffuse, vUv - o)) * 0.1945;',
        '  sum += (texture2D(tDiffuse, vUv + o * 2.0) + texture2D(tDiffuse, vUv - o * 2.0)) * 0.1216;',
        '  sum += (texture2D(tDiffuse, vUv + o * 3.0) + texture2D(tDiffuse, vUv - o * 3.0)) * 0.0540;',
        '  sum += (texture2D(tDiffuse, vUv + o * 4.0) + texture2D(tDiffuse, vUv - o * 4.0)) * 0.0162;',
        '  gl_FragColor = sum;',
        '}'].join('\n'),
    };
  }

  /** 光はどちらの層にも当たるようにする */
  function lightAllLayers(scene) { scene.traverse(o => { if (o.isLight) o.layers.enableAll(); }); }

  // ---------- 世界（描く道具一式） ----------
  /**
   * container の中にキャンバスを作り、three.js の描画を準備する
   * opts: { fov, bloom, tilt, onTap(hitInfo), onDrag }
   */
  function createWorld(container, opts) {
    opts = opts || {};
    const canvas = document.createElement('canvas');
    canvas.className = 'w3d';
    container.appendChild(canvas);
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });   // 第73版: preserveDrawingBuffer はやめた（読み取っていない・スマホで重い）
    renderer.setPixelRatio(Math.min(opts.pixelRatio || 2, root.devicePixelRatio || 1));
    renderer.shadowMap.enabled = opts.shadows !== false;
    renderer.shadowMap.type = opts.softShadows === false ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    if ('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace; else renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    const scene = new THREE.Scene();
    // 第12版: opts.ortho = { pol, w, h } のときは正投影（2D の一枚絵と重ねる）。回転しない
    const ortho = opts.ortho || null;
    const camera = ortho ? new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 700) : new THREE.PerspectiveCamera(opts.fov || 32, 1, 0.5, 400);
    let aspect = 1;
    const cam = { target: new THREE.Vector3(0, 0, 0), dist: opts.dist || 26, az: ortho && !ortho.rotate ? 0 : (opts.az == null ? 0.6 : opts.az), pol: ortho ? ortho.pol : (opts.pol || 0.95), minDist: opts.minDist || 10, maxDist: opts.maxDist || 48, bounds: opts.bounds || 30, follow: null };
    // 第11版: 見やすい視点（なめらかに動く・寄るほど低い角度・ドラッグのあとは自動で戻る）
    cam.distGoal = cam.dist; cam.azGoal = cam.az; cam.targetGoal = null; cam.pauseUntil = 0;
    cam.home = { dist: cam.dist, az: cam.az, target: new THREE.Vector3(0, 0, 0) };
    const vel = { x: 0, z: 0 };
    // 光
    const hemi = new THREE.HemisphereLight(0xbcc8ff, 0x3a2a24, 0.55);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffe2b0, 1.0);
    sun.castShadow = opts.shadows !== false;
    sun.shadow.mapSize.set(opts.shadowRes || 1024, opts.shadowRes || 1024);
    const sc = opts.shadowSize || 26;
    Object.assign(sun.shadow.camera, { left: -sc, right: sc, top: sc, bottom: -sc, near: 1, far: 120 });
    sun.shadow.bias = -0.0008;
    scene.add(sun); scene.add(sun.target);
    // 後から加える効果（光のにじみ・ミニチュア風のぼかし・周辺の暗さ）
    let composer = null, bloom = null, hTilt = null, vTilt = null, pixelPass = null, grade = null, impact = null;
    const pixel = opts.pixel !== false && THREE.Pass && THREE.FullScreenQuad && THREE.DepthTexture;
    if (!pixel) camera.layers.enableAll();          // ドットにしないときは、英雄の層も景色と一緒に描く
    if (opts.post !== false && THREE.EffectComposer) {
      composer = new THREE.EffectComposer(renderer);
      if (pixel) { pixelPass = new PixelRenderPass(scene, camera, opts.dots); composer.addPass(pixelPass); }
      else composer.addPass(new THREE.RenderPass(scene, camera));
      if (opts.bloom !== 0) { bloom = new THREE.UnrealBloomPass(new THREE.Vector2(256, 256), opts.bloom || 0.55, 0.45, 0.72); composer.addPass(bloom); }
      if (opts.tilt !== false && !pixel) {
        if (opts.tiltBand != null) {                                                 // 第36版: 帯つきのぼかし
          hTilt = new THREE.ShaderPass(tiltBandShader([1, 0])); vTilt = new THREE.ShaderPass(tiltBandShader([0, 1]));
          for (const p of [hTilt, vTilt]) { p.uniforms.r.value = opts.tiltCenter || 0.5; p.uniforms.band.value = opts.tiltBand; }
        } else {
          hTilt = new THREE.ShaderPass(THREE.HorizontalTiltShiftShader);
          vTilt = new THREE.ShaderPass(THREE.VerticalTiltShiftShader);
          hTilt.uniforms.r.value = vTilt.uniforms.r.value = opts.tiltCenter || 0.5;
        }
        composer.addPass(hTilt); composer.addPass(vTilt);
      }
      impact = new THREE.ShaderPass(ImpactShader); impact.enabled = false; composer.addPass(impact);   // 第78版: 出来事があるときだけ働く
      if (opts.grade) { grade = new THREE.ShaderPass(GradeShader); composer.addPass(grade); }
      const vig = new THREE.ShaderPass(THREE.VignetteShader);
      vig.uniforms.offset.value = 0.95; vig.uniforms.darkness.value = 0.75;
      composer.addPass(vig);
    }

    function updateCamera() {
      const now = performance.now();
      cam.dist += (cam.distGoal - cam.dist) * 0.16;
      cam.az += (cam.azGoal - cam.az) * 0.16;
      if (cam.targetGoal) { cam.target.lerp(cam.targetGoal, 0.12); if (cam.target.distanceTo(cam.targetGoal) < 0.05) cam.targetGoal = null; }
      else if (cam.follow && now > cam.pauseUntil) cam.target.lerp(cam.follow(), 0.1);
      if (!pointers.size && (Math.abs(vel.x) > 0.001 || Math.abs(vel.z) > 0.001)) {     // 離したあと少しすべる
        cam.target.x += vel.x; cam.target.z += vel.z; vel.x *= 0.9; vel.z *= 0.9; clampTarget();
      }
      if (opts.autoPitch) {                                                           // 遠いと真上寄り・近いと低い角度
        const k = Math.max(0, Math.min(1, (cam.dist - cam.minDist) / Math.max(1, cam.maxDist - cam.minDist)));
        cam.pol = opts.autoPitch[0] + (opts.autoPitch[1] - opts.autoPitch[0]) * k;
      }
      if (ortho) {                                                                    // 2D: 見える高さ = dist
        if (!ortho.rotate) cam.az = cam.azGoal = 0;               // 第34版: 塔の中の 2D 風は 90° ずつ回せる
        clampTarget();
        const hh = cam.dist / 2, hw = hh * aspect;
        Object.assign(camera, { left: -hw, right: hw, top: hh, bottom: -hh });
        camera.updateProjectionMatrix();
        camera.position.set(cam.target.x + Math.sin(cam.az) * Math.sin(cam.pol) * 300, cam.target.y + Math.cos(cam.pol) * 300, cam.target.z + Math.cos(cam.az) * Math.sin(cam.pol) * 300);
        camera.lookAt(cam.target);
        sun.target.position.copy(cam.target);
        sun.position.set(cam.target.x + sunDir.x * 40, cam.target.y + sunDir.y * 40, cam.target.z + sunDir.z * 40);
        return;
      }
      // 第115版: 連続攻撃のあいだだけ、カメラが寄って追う（cam.over）。ふだんの視点はそのまま残り、終わると戻る
      const O = cam.over, T = O ? cam.target.clone().lerp(new THREE.Vector3(O.x, O.y, O.z), O.k) : cam.target;
      const r = cam.dist * (cam.aspectK || 1) * (O ? 1 + (O.r - 1) * O.k : 1);
      if (opts.shadowFollow) {                                                       // 第36版: 引くと影の範囲も広げる
        const want = Math.max(sc, Math.round(r * 0.75));
        if (want !== sun.shadow.camera.right) { Object.assign(sun.shadow.camera, { left: -want, right: want, top: want, bottom: -want }); sun.shadow.camera.updateProjectionMatrix(); }
      }
      camera.position.set(T.x + Math.sin(cam.az) * Math.sin(cam.pol) * r, T.y + Math.cos(cam.pol) * r, T.z + Math.cos(cam.az) * Math.sin(cam.pol) * r);
      camera.lookAt(T);
      sun.target.position.copy(cam.target);
      sun.position.set(cam.target.x + sunDir.x * 40, cam.target.y + sunDir.y * 40, cam.target.z + sunDir.z * 40);
    }
    const sunDir = new THREE.Vector3(-0.5, 0.8, 0.35).normalize();

    // 時間帯（現実の時計に合わせる）: 昼・夕方・夜
    function setTimeOfDay(hour, extra) {
      const h = hour == null ? new Date().getHours() + new Date().getMinutes() / 60 : hour;
      let k;                 // 0 夜 〜 1 昼
      if (h >= 7 && h < 17) k = 1; else if (h >= 5 && h < 7) k = (h - 5) / 2; else if (h >= 17 && h < 19) k = 1 - (h - 17) / 2; else k = 0;
      const dusk = (h >= 16 && h < 19) || (h >= 5 && h < 7);
      const day = new THREE.Color(0xfff0d8), duskC = new THREE.Color(0xffa060), night = new THREE.Color(0x8a9ae8);
      const c = night.clone().lerp(dusk ? duskC : day, k);
      sun.color.copy(c);
      sun.intensity = 0.8 + 0.6 * k;
      hemi.intensity = 0.75 + 0.15 * k;
      hemi.color.set(k > 0.5 ? 0xbcc8ff : 0x8a96d8);
      const sky = new THREE.Color(0x0c0a1e).lerp(new THREE.Color(dusk ? 0x5a3a5a : 0x3a4a7a), k);
      scene.background = sky;
      scene.fog = ortho ? null : new THREE.Fog(sky, cam.dist * 1.6, cam.dist * 4);   // 2D は霧なし
      sunDir.set(-0.5, 0.45 + 0.4 * k, 0.35).normalize();
      if (bloom) bloom.strength = (opts.bloom || 0.55) + (1 - k) * 0.35;
      world.night = 1 - k;
      if (extra) extra(world.night);
    }

    function resize() {
      const w = container.clientWidth || 360, h = container.clientHeight || 640;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; aspect = w / h;
      // 縦長の画面では引いて、広く見えるようにする
      cam.aspectK = w / h < 1 ? Math.min(1.9, 1 / Math.max(0.45, w / h) * 0.95) : 1;
      camera.updateProjectionMatrix();
      if (composer) { composer.setSize(w, h); if (hTilt) { const k = (opts.tiltAmount || 0.9) * (cam.tiltK == null ? 1 : cam.tiltK); if (hTilt.uniforms.amount) { hTilt.uniforms.amount.value = k / w; vTilt.uniforms.amount.value = k / h; } else { hTilt.uniforms.h.value = k / w; vTilt.uniforms.v.value = k / h; } } }
    }

    // 操作: ドラッグで移動・ピンチ/ホイールで拡大・2本指でひねって回転。動かさずに離したらタップ
    const pointers = new Map();
    let downAt = null, moved = false, lastPinch = 0, lastAngle = 0, lastTap = 0;
    function clampTarget() {
      if (ortho && ortho.w) {                       // 2D: 絵の外が見えないように
        const hh = cam.dist / 2, hw = hh * aspect, cp = Math.cos(cam.pol);
        const mx = Math.max(0, ortho.w / 2 - hw), my = Math.max(0, ortho.h / 2 - hh);
        cam.target.x = Math.max(-mx, Math.min(mx, cam.target.x));
        const sy = Math.max(-my, Math.min(my, -cam.target.z * cp));
        cam.target.z = -sy / cp;
        return;
      }
      if (opts.clamp) opts.clamp(cam.target);
      else { const len = Math.hypot(cam.target.x, cam.target.z); if (len > cam.bounds) { cam.target.x *= cam.bounds / len; cam.target.z *= cam.bounds / len; } }
    }
    const raycaster = new THREE.Raycaster();
    raycaster.layers.enableAll();
    const ndc = new THREE.Vector2();
    function groundAt(clientX, clientY) {
      const r = canvas.getBoundingClientRect();
      ndc.set((clientX - r.left) / r.width * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const t = -raycaster.ray.origin.y / raycaster.ray.direction.y;
      if (!(t > 0)) return null;
      return raycaster.ray.origin.clone().addScaledVector(raycaster.ray.direction, t);
    }
    function pick(clientX, clientY, objects) {
      const r = canvas.getBoundingClientRect();
      ndc.set((clientX - r.left) / r.width * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      return raycaster.intersectObjects(objects, true);
    }
    canvas.addEventListener('pointerdown', (e) => {
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* つかめない指（テストの合成イベントなど）は無視 */ }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) { downAt = { x: e.clientX, y: e.clientY, t: performance.now(), button: e.button, shift: e.shiftKey }; moved = false; }
      if (pointers.size === 2) { const [a, b] = [...pointers.values()]; lastPinch = Math.hypot(a.x - b.x, a.y - b.y); lastAngle = Math.atan2(b.y - a.y, b.x - a.x); moved = true; }
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (pointers.size === 1) {
        if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 8) moved = true;
        if (!moved) return;
        if ((downAt.button === 2 || downAt.shift) && !ortho) { cam.az -= dx * 0.008; cam.azGoal = cam.az; }
        else {
          if (!opts.keepFollow) cam.follow = null;
          cam.pauseUntil = performance.now() + (opts.followResume || 3500);          // 少したつと、また追いかける
          cam.targetGoal = null;
          const s = cam.dist / 520;
          const ca = Math.cos(cam.az), sa = Math.sin(cam.az);
          // 横に動かすと右方向へ、縦に動かすと奥行き方向へ（カメラの向きに合わせる）
          const mx = -ca * dx * s - sa * dy * s, mz = sa * dx * s - ca * dy * s;
          cam.target.x += mx; cam.target.z += mz;
          vel.x = mx * 0.6; vel.z = mz * 0.6;
          clampTarget();
        }
      } else if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
        if (lastPinch) { cam.distGoal = Math.max(cam.minDist, Math.min(cam.maxDist, cam.distGoal * lastPinch / d)); cam.dist = cam.distGoal; }
        lastPinch = d; lastAngle = ang;                                           // 2本指は寄る・引くだけ（ひねっても回らない）
      }
    });
    const up = (e) => {
      const wasSingle = pointers.size === 1;
      pointers.delete(e.pointerId);
      if (wasSingle && downAt && !moved) {
        const now = performance.now();
        if (now - lastTap < 320 && opts.doubleTap !== false) {                     // ダブルタップ: 寄る（寄っていたら戻す）
          lastTap = 0;
          const g = groundAt(e.clientX, e.clientY);
          if (cam.distGoal > cam.minDist * 1.6) { cam.distGoal = Math.max(cam.minDist, cam.distGoal * 0.55); if (g && !cam.follow) cam.targetGoal = g; }
          else cam.distGoal = cam.home.dist;
          cam.pauseUntil = now + (opts.followResume || 3500);
        } else {
          lastTap = now;
          if (opts.onTap) opts.onTap({ x: e.clientX, y: e.clientY, pick: (objs) => pick(e.clientX, e.clientY, objs), ground: () => groundAt(e.clientX, e.clientY) });
        }
      }
      if (!pointers.size) { downAt = null; lastPinch = 0; }
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); downAt = null; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); cam.distGoal = Math.max(cam.minDist, Math.min(cam.maxDist, cam.distGoal * (e.deltaY > 0 ? 1.12 : 0.89))); }, { passive: false });

    // 第78版: 手ごたえの仕上げの状態（出来事で強め、時間で弱める）
    const fx = {
      ab: 0, flash: 0, heat: 0, rings: [], t: 0,
      step(dt) {
        fx.t += dt; fx.flash *= Math.exp(-7 * dt); fx.ab *= Math.exp(-6 * dt);
        for (const r of fx.rings) { r.r += 1.5 * dt; r.s *= Math.exp(-3.2 * dt); }
        fx.rings = fx.rings.filter(r => r.s > 0.0005);
        if (!impact) return;
        const u = impact.uniforms, on = fx.rings.length > 0 || fx.ab > 0.0005 || fx.flash > 0.004;
        impact.enabled = on || fx.heat > 0;
        u.aspect.value = aspect; u.time.value = fx.t; u.heat.value = fx.heat;
        u.ab.value = fx.ab > 0.0005 ? fx.ab : 0; u.flash.value = fx.flash > 0.004 ? fx.flash : 0;
        for (let i = 0; i < 4; i++) { const r = fx.rings[i]; if (r) u.rings.value[i].set(r.x, r.y, r.r, r.s * Math.min(1, r.r / 0.08)); else u.rings.value[i].set(0, 0, 0, 0); }   // 生まれた直後は弱く（真ん中の人がつぶれないように）
      },
    };
    let raf = 0, running = false, last = 0;
    const world = {
      THREE, canvas, renderer, scene, camera, cam, sun, hemi, night: 0, onFrame: null,
      resize, setTimeOfDay, groundAt, pick, updateCamera,
      start() { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(loop); },
      stop() { running = false; cancelAnimationFrame(raf); },
      render() {
        updateCamera();
        if (pixelPass && (++world.frame % 30 === 1)) lightAllLayers(scene);
        if (composer) composer.render(); else renderer.render(scene, camera);
      },
      frame: 0, pixel: !!pixelPass,
      /** ドットの細かさ（画面の短い辺あたりのドット数）を変える */
      setDots(n) { if (pixelPass) { pixelPass.dots = n; resize(); } },
      /** 3D の位置 → 画面の位置（CSS ピクセル） */
      toScreen(v) {
        const p = v.clone().project(camera);
        const r = canvas.getBoundingClientRect();
        return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height, visible: p.z < 1 };
      },
      rotate(d) { if (!ortho || ortho.rotate) cam.azGoal += d; },
      ortho: !!ortho,
      zoom(f) { cam.distGoal = Math.max(cam.minDist, Math.min(cam.maxDist, cam.distGoal * f)); },
      /** その場所へカメラを動かす */
      focus(x, z, dist) { cam.targetGoal = new THREE.Vector3(x, 0, z); if (dist) cam.distGoal = Math.max(cam.minDist, Math.min(cam.maxDist, dist)); cam.pauseUntil = performance.now() + 2500; },
      /** はじめの見え方に戻す */
      resetView() { cam.targetGoal = cam.home.target.clone(); cam.distGoal = cam.home.dist; cam.azGoal = cam.home.az; cam.pauseUntil = 0; },
      setDist(d) { cam.dist = cam.distGoal = d; },
      /** 第36版: 太陽（月）の向き（低いほど影が長い） */
      setSunDir(x, y, z) { sunDir.set(x, y, z).normalize(); },
      /** 第36版: 色味 { saturation, contrast, tint: [r,g,b], lift: [r,g,b] } */
      setGrade(g) { if (!grade || !g) return; const u = grade.uniforms; if (g.saturation != null) u.saturation.value = g.saturation; if (g.contrast != null) u.contrast.value = g.contrast; if (g.tint) u.tint.value.set(g.tint[0], g.tint[1], g.tint[2]); if (g.lift) u.lift.value.set(g.lift[0], g.lift[1], g.lift[2]); if (g.vignette != null) u.vignette.value = g.vignette; if (g.filmic != null) u.filmic.value = g.filmic; if (g.shadowTint) u.shadowTint.value.set(...g.shadowTint); if (g.highTint) u.highTint.value.set(...g.highTint); },
      setBloom(v) { if (bloom) bloom.strength = v; },
      /** 第78版: 3D の位置から衝撃波の波紋を出す（s は画面を押す強さ。0.011 小さい一撃〜0.03 大きい技〜0.05 ボスが倒れる） */
      shock(v, s) {
        if (!impact) return;
        const p = v.clone().project(camera);
        if (p.z > 1 || Math.abs(p.x) > 1.3 || Math.abs(p.y) > 1.3) return;
        fx.rings.push({ x: (p.x + 1) / 2, y: (p.y + 1) / 2, r: 0, s: s || 0.03 }); if (fx.rings.length > 4) fx.rings.shift();
      },
      /** 第78版: 色ずれ（ab）と画面の光（flash）を強める。重なったときは強いほう */
      kick(ab, flash) { if (ab) fx.ab = Math.max(fx.ab, ab); if (flash) fx.flash = Math.max(fx.flash, flash); },
      /** 第78版: 火の熱のゆらぎ（0 で止める） */
      setHeat(v) { fx.heat = v || 0; },
      impactStep(dt) { fx.step(dt); },
      /** 第79版: ぼかしの帯（くっきり見える横帯）の真ん中の高さ r（画面の下 0〜上 1）と、半分の幅 band。帯つきのぼかしのときだけ */
      setFocus(r, band) { for (const p of [hTilt, vTilt]) if (p && p.uniforms.band) { p.uniforms.r.value = r; p.uniforms.band.value = band; } },
      /** 第84版: ぼかしの強さの倍率（1 でふつう）。カメラを引いたときに弱める */
      setTiltScale(k) { cam.tiltK = k; const a = (opts.tiltAmount || 0.9) * k; if (hTilt && hTilt.uniforms.amount) { hTilt.uniforms.amount.value = a / (container.clientWidth || 360); vTilt.uniforms.amount.value = a / (container.clientHeight || 640); } },
      hasFocusBand() { return !!(hTilt && hTilt.uniforms.band); },   // テスト用: 仕上げの段の時間だけを進める
      impactState() { return { on: !!(impact && impact.enabled), rings: fx.rings.length, ab: +fx.ab.toFixed(4), flash: +fx.flash.toFixed(4), heat: fx.heat, has: !!impact }; },
      setTilt(k) { if (world._tilt0 === undefined) world._tilt0 = opts.tiltAmount; opts.tiltAmount = k == null ? world._tilt0 : k; resize(); },   // 第56版: ぼかしの強さ（null で元に戻す）
      dispose() { this.stop(); renderer.dispose(); canvas.remove(); },
    };
    // 第73版: スマホ（指で触る画面）では 30 fps で描く
    const SLOW = !!(root.matchMedia && root.matchMedia('(pointer: coarse)').matches);
    function loop(now) {
      if (!running) return;
      if (SLOW && now - last < 30) { raf = requestAnimationFrame(loop); return; }
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (world.onFrame) world.onFrame(dt);
      fx.step(world.hold ? 0 : dt);
      world.render();
      raf = requestAnimationFrame(loop);
    }
    resize();
    setTimeOfDay();
    updateCamera();
    root.addEventListener('resize', resize);
    return world;
  }

  // ---------- pixelfx のエフェクトを板にする ----------
  function fxBillboard(name, o) {
    o = o || {};
    const P = root.PixelFX;
    if (!P || !P.list.includes(name)) return null;
    const mod = P.fx[name];
    const meta = mod.meta || {};
    const size = meta.size || [64, 64];
    const origin = meta.origin || [size[0] / 2, size[1] / 2];
    const fx = P.core.createFx(mod, Object.assign({ x: origin[0], y: origin[1], seed: Math.floor(Math.random() * 1000) }, o.fx || {}));
    const frame = P.core.createFrame(size[0], size[1]);
    const c = document.createElement('canvas'); c.width = size[0]; c.height = size[1];
    const g = c.getContext('2d');
    const img = g.createImageData(size[0], size[1]);
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
    const sc = o.scale || (1 / 16);
    const geo = new THREE.PlaneGeometry(size[0] * sc, size[1] * sc);
    geo.translate((size[0] / 2 - origin[0]) * sc, (origin[1] - size[1] / 2) * sc, 0);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    mesh.renderOrder = 5;
    mesh.userData.billboard = true;
    mesh.layers.set(CRISP);
    let acc = 0;
    const draw = () => {
      P.core.clearFrame(frame);
      fx.draw(frame, 'back'); fx.draw(frame, 'front');
      img.data.fill(0);
      P.core.composite(frame, img.data, null);
      g.putImageData(img, 0, 0);
      tex.needsUpdate = true;
    };
    draw();
    return {
      mesh, loop: !!meta.loop,
      update(dt) { fx.update(dt); acc += dt; if (acc > 1 / 24) { acc = 0; draw(); } },
      done() { return !meta.loop && typeof fx.done === 'function' && fx.done(); },
      dispose() { geo.dispose(); mesh.material.dispose(); tex.dispose(); },
    };
  }

  // 第22版: 斬撃のスプライトシート（SlashFX）を板に貼って再生する。光を足し合わせて（加算合成）重ねる
  const sheetTex = {};
  function sheetTexture(key, variant) {
    const SF = root.SlashFX, f = SF.file(key, variant);
    if (sheetTex[f]) return sheetTex[f];
    const im = SF.image(key, variant);
    const tex = new THREE.Texture(im);
    const near = variant === 'dot';
    tex.magFilter = near ? THREE.NearestFilter : THREE.LinearFilter;
    tex.minFilter = near ? THREE.NearestFilter : THREE.LinearFilter;
    tex.generateMipmaps = false;
    const up = () => { tex.needsUpdate = true; };
    if (im.complete && im.naturalWidth) up(); else im.addEventListener('load', up, { once: true });
    sheetTex[f] = tex;
    return tex;
  }
  function sheetBillboard(key, variant, o) {
    o = o || {};
    const SF = root.SlashFX, i = SF && SF.info(key, variant);
    if (!i) return null;
    const tex = sheetTexture(key, variant);
    const W = (o.worldW || i.worldW), H = W * i.fh / i.fw;
    const geo = new THREE.PlaneGeometry(W, H);
    geo.translate((0.5 - i.ax / i.fw) * W, (i.ay / i.fh - 0.5) * H + i.lift * W / i.worldW, 0);     // 当たる点を原点に（少し上へ）
    const iw = i.cols * i.fw, ih = Math.ceil(i.frames / i.cols) * i.fh, uv = geo.attributes.uv;
    const setFrame = (f) => {
      const c = f % i.cols, r = Math.floor(f / i.cols);
      const u0 = c * i.fw / iw, u1 = (c + 1) * i.fw / iw, v1 = 1 - r * i.fh / ih, v0 = 1 - (r + 1) * i.fh / ih;
      uv.setXY(0, u0, v1); uv.setXY(1, u1, v1); uv.setXY(2, u0, v0); uv.setXY(3, u1, v0); uv.needsUpdate = true;
    };
    setFrame(0);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: i.normal ? THREE.NormalBlending : THREE.AdditiveBlending, opacity: i.normal ? 0.95 : (SF.GAME_GAIN || 1) });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 6;
    mesh.userData.billboard = true;
    mesh.layers.set(CRISP);
    if (o.flip) mesh.scale.x = -1;
    if (o.color != null) mat.color.set(o.color);          // 第71版: 技ごとに色を変える
    let t = 0, cur = 0, fin = false;
    return {
      mesh, loop: false, sheet: key,
      update(dt) {
        if (fin) return;
        t += dt;
        const f = Math.floor(t * SF.FPS);
        if (f >= i.frames) { fin = true; mesh.visible = false; return; }
        if (f !== cur) { cur = f; setFrame(f); }
      },
      done() { return fin; },
      dispose() { geo.dispose(); mat.dispose(); },
    };
  }

  /** 箱の形（テクスチャが伸びないように、面の大きさに合わせて模様をくり返す） */
  function boxGeo(w, h, d, density) {
    const g = new THREE.BoxGeometry(w, h, d);
    const k = density || 2;
    const uv = g.attributes.uv;
    const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const idx = f * 4 + i; uv.setXY(idx, uv.getX(idx) * dims[f][0] * k, uv.getY(idx) * dims[f][1] * k); }
    uv.needsUpdate = true;
    return g;
  }

  root.W3 = { createWorld, fxBillboard, sheetBillboard, boxGeo, TEX, mat, makeBillboard, setBillboardCanvas, canvasTexture, iconSprite, blobShadow, pixelTexture, crisp, CRISP };
})(window);
