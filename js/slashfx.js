/* 星喚の塔 — 斬撃のエフェクト（第22版）。
   vfx.lab（MIT License, © 2026 Spellbound Labs — https://github.com/spellbound-labs/vfx.lab）の
   「Crescent Slash」「Triple Slash」を、色を変えてスプライトシートに焼いたもの（img/fx/slash_*.webp）。
   絵は「黒い背景に足した光」を透明度つきにしたもの。光を足し合わせて（加算合成で）重ねると、元の見た目になる。
   見た目は3つから選べる: smooth（なめらか）/ dot（ドット）/ old（前の pixelfx のまま）。 */
(function (root) {
  'use strict';
  const BASE = 'img/fx/';
  // [コマ数, 列数, コマの幅, コマの高さ, 当たる点のx, 当たる点のy]（ドット版は 1/3 の大きさ）
  const SHEETS = {
    slash_normal: { smooth: [16, 4, 224, 189, 112, 87], dot: [16, 4, 75, 63, 37.3, 29] },
    slash_skill: { smooth: [23, 5, 256, 222, 128, 102], dot: [23, 5, 86, 74, 42.7, 34] },
    slash_crit: { smooth: [23, 5, 256, 222, 128, 102], dot: [23, 5, 86, 74, 42.7, 34] },
    slash_multi: { smooth: [36, 6, 254, 207, 126, 79], dot: [36, 6, 85, 69, 42, 26.3] },
    slash_betray: { smooth: [36, 6, 254, 207, 126, 79], dot: [36, 6, 85, 69, 42, 26.3] },
  };
  const FPS = 24;
  // 世界の中での幅（コマ全体の幅。field.js の単位）
  const WORLD_W = { slash_normal: 2.6, slash_skill: 3.9, slash_crit: 4.3, slash_multi: 4.4, slash_betray: 4.8 };
  // 当たる点から上へずらす量（コマの幅に対する割合）。vfx.lab のカメラは上から見下ろすので、軌跡が注視点より下に描かれる
  const LIFT = { slash_normal: 0.15, slash_skill: 0.135, slash_crit: 0.13, slash_multi: 0.075, slash_betray: 0.075 };
  // ゲームの中での光の強さ（戦闘画面は光のにじみが強いので、少し弱める）
  const GAME_GAIN = 0.72;
  const STYLES = ['smooth', 'dot', 'old'];
  const LABEL = { smooth: '新しい斬撃（なめらか）', dot: '新しい斬撃（ドット）', old: '前のエフェクト' };
  const KEY = 'seikan-tower-fx';
  const imgs = {};

  function style() { try { const s = localStorage.getItem(KEY); return STYLES.includes(s) ? s : 'smooth'; } catch (e) { return 'smooth'; } }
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
    return { frames: s[0], cols: s[1], fw: s[2], fh: s[3], ax: s[4], ay: s[5], dur: s[0] / FPS, worldW: WORLD_W[key], lift: (LIFT[key] || 0) * WORLD_W[key] };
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
    ctx.globalCompositeOperation = 'lighter';
    ctx.imageSmoothingEnabled = variant !== 'dot';
    ctx.drawImage(im, sx, sy, i.fw, i.fh, x - i.ax * k, y - i.ay * k, i.fw * k, i.fh * k);
    ctx.restore();
    return true;
  }
  /** 前もって読み込んでおく（戦闘が始まるとき） */
  function preload(variant) { for (const k in SHEETS) image(k, variant || style()); }

  const api = { SHEETS, FPS, WORLD_W, LIFT, GAME_GAIN, STYLES, LABEL, style, setStyle, nextStyle, file, image, info, frameAt, draw, preload };
  root.SlashFX = api;
})(typeof window !== 'undefined' ? window : globalThis);
