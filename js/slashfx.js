/* 星喚の塔 — 斬撃・魔法・回復のエフェクト（第22版で斬撃、第23版で魔法と回復）。
   vfx.lab（MIT License, © 2026 Spellbound Labs — https://github.com/spellbound-labs/vfx.lab）のエフェクトを
   色を変えてスプライトシートに焼き、1/3 に縮めてドットにしたもの（img/fx/*_dot.webp）。
   絵は「黒い背景に足した光」を透明度つきにしたもの。光を足し合わせて（加算合成で）重ねると、元の見た目になる。
   第23版でユーザーがドットに決めた。✦ボタンで dot（ドット）と old（前の pixelfx）を切り替えられる。 */
(function (root) {
  'use strict';
  const BASE = 'img/fx/';
  // [コマ数, 列数, コマの幅, コマの高さ, 当たる点のx, 当たる点のy]（焼いた絵の 1/3 の大きさ）
  const SHEETS = {
    slash_normal: { dot: [16, 4, 75, 63, 37.3, 29] },       // Crescent Slash・白銀
    slash_skill: { dot: [23, 5, 86, 74, 42.7, 34] },        // Crescent Slash・青
    slash_crit: { dot: [23, 5, 86, 74, 42.7, 34] },         // Crescent Slash・金
    slash_multi: { dot: [36, 6, 85, 69, 42, 26.3] },        // Triple Slash・青
    slash_betray: { dot: [36, 6, 85, 69, 42, 26.3] },       // Triple Slash・赤
    magic_hit: { dot: [24, 5, 86, 86, 42.7, 42.7] },        // Arcane Comet（弾が飛んできて当たる）
    magic_fire: { dot: [41, 7, 86, 86, 42.7, 63.1] },       // Flame Pillar（業火）
    magic_thunder: { dot: [30, 6, 86, 86, 42.7, 66.3] },    // Thunder Strike（雷撃）
    magic_star: { dot: [40, 7, 86, 86, 37.6, 62.2] },       // Meteor Strike・紫（星くず）
    magic_blast: { dot: [28, 6, 86, 80, 42.7, 50.9] },      // Toon Blast（ほかの範囲魔法）
    heal: { dot: [43, 7, 86, 76, 42.7, 48.2] },             // Mending Aura・短く（回復・薬）
    heal_all: { dot: [62, 8, 86, 76, 42.7, 48.2] },         // Mending Aura（全体回復）
  };
  // 地面に置くエフェクト（当たる点 = 地面の中心）
  const GROUND = { magic_fire: 1, magic_thunder: 1, magic_star: 1, magic_blast: 1, heal: 1, heal_all: 1 };
  // 光を足さずに色をそのまま重ねるもの（炎や煙は、草の緑と混ざって黄色くならないように）
  const NORMAL_BLEND = { magic_fire: 1, magic_blast: 1 };
  const FPS = 24;
  // 世界の中での幅（コマ全体の幅。field.js の単位）
  const WORLD_W = { slash_normal: 2.6, slash_skill: 3.9, slash_crit: 4.3, slash_multi: 4.4, slash_betray: 4.8,
    magic_hit: 2.6, magic_fire: 5.4, magic_thunder: 5.4, magic_star: 6.0, magic_blast: 5.6, heal: 2.6, heal_all: 5.0 };
  // 当たる点から上へずらす量（コマの幅に対する割合）。vfx.lab のカメラは上から見下ろすので、軌跡が注視点より下に描かれる
  const LIFT = { slash_normal: 0.15, slash_skill: 0.135, slash_crit: 0.13, slash_multi: 0.075, slash_betray: 0.075 };
  // ゲームの中での光の強さ（戦闘画面は光のにじみが強いので、少し弱める）
  const GAME_GAIN = 0.72;
  const STYLES = ['dot', 'old'];
  const LABEL = { dot: '新しいエフェクト（ドット）', old: '前のエフェクト' };
  const KEY = 'seikan-tower-fx';
  const imgs = {};

  function style() { try { const s = localStorage.getItem(KEY); return STYLES.includes(s) ? s : 'dot'; } catch (e) { return 'dot'; } }
  function setStyle(s) { try { localStorage.setItem(KEY, s); } catch (e) { /* 保存できなくても今回は切り替わる */ } api._style = s; }
  function nextStyle() { const s = STYLES[(STYLES.indexOf(style()) + 1) % STYLES.length]; setStyle(s); return s; }
  function file(key, variant) { return BASE + key + '_' + variant + '.webp'; }
  /** シートの画像（一度だけ読む） */
  function image(key, variant) {
    const f = file(key, variant);
    if (!imgs[f]) { const im = new Image(); im.decoding = 'async'; im.src = f; imgs[f] = im; }
    return imgs[f];
  }
  function info(key, variant) {
    const s = SHEETS[key] && SHEETS[key][variant];
    if (!s) return null;
    return { frames: s[0], cols: s[1], fw: s[2], fh: s[3], ax: s[4], ay: s[5], dur: s[0] / FPS, worldW: WORLD_W[key], lift: (LIFT[key] || 0) * WORLD_W[key], ground: !!GROUND[key], normal: !!NORMAL_BLEND[key] };
  }
  /** t 秒のコマの番号（終わったら -1） */
  function frameAt(key, variant, t) { const i = info(key, variant); if (!i) return -1; const f = Math.floor(t * FPS); return f >= i.frames ? -1 : Math.max(0, f); }
  /** 2D のキャンバスに描く（当たる点を x, y に。幅は w ピクセル） */
  function draw(ctx, key, variant, t, x, y, w) {
    const i = info(key, variant), im = image(key, variant), f = frameAt(key, variant, t);
    if (!i || f < 0 || !im.complete || !im.naturalWidth) return f >= 0;
    const k = w / i.fw, sx = (f % i.cols) * i.fw, sy = Math.floor(f / i.cols) * i.fh;
    y -= i.lift * w / i.worldW;
    ctx.save();
    ctx.globalCompositeOperation = i.normal ? 'source-over' : 'lighter';
    ctx.imageSmoothingEnabled = variant !== 'dot';
    ctx.drawImage(im, sx, sy, i.fw, i.fh, x - i.ax * k, y - i.ay * k, i.fw * k, i.fh * k);
    ctx.restore();
    return true;
  }
  /** 前もって読み込んでおく（戦闘が始まるとき） */
  function preload(variant) { for (const k in SHEETS) image(k, variant || style()); }

  const api = { SHEETS, GROUND, FPS, WORLD_W, LIFT, GAME_GAIN, STYLES, LABEL, style, setStyle, nextStyle, file, image, info, frameAt, draw, preload };
  root.SlashFX = api;
})(typeof window !== 'undefined' ? window : globalThis);
