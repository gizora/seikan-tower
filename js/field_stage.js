/* 星喚の塔 — 塔の中のフィールド（第46版）: 区域ごとのステージを、同じ作り方で描く
   第45版の氷の国（暗いステージを、光る物・灯り・英雄のまわりの明かりで見せる）を、全部の区域に広げたもの。
   区域ごとの違いは THEMES（地面の絵の色・光る物・灯り・飾り・粒・群れ・霧・光の筋・光の色）だけ。
   ・地面と崖はドットで描いた絵（キャンバスに描く。素材ファイルなし）。段差は FieldNecro.buildBlocks
   ・第46版で足した技法: 低い所にたまる霧 / 根もとの影 / 光の筋 / 群れ（鳥・こうもり・魚）/ 色の整え（field.js・world3d.js）
   field.js から FieldStage.build(api, key) で呼ぶ。返り値: { terrainMesh, terrainCols, tileIndex, ambient, theme } */
(function (root) {
  'use strict';
  const FN = () => root.FieldNecro;
  const E = root.BattleEngine;   // 第80版: 段と坂（LV_H・rampDir）
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const h2 = (x, y, k) => { let n = (x * 374761393 + y * 668265263 + (k || 0) * 2147483647) | 0; n = (n ^ (n >>> 13)) * 1274126177 | 0; return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };

  // ---------- 区域ごとの設定 ----------
  // atlas: 9 つの絵（floor 床 / floor2 床の変わり種 / path 道 / top1・top2 崖の上 / cliff 崖 / wall 石積み / liquid 水など / slab 一段高い床）
  // glow: 光る物のかたまり（crystal 結晶 / mushroom きのこ） / lamp: 灯り（pillar 石の灯籠 / post 柱のランタン / brazier かがり火）
  // deco: 崖の上や壁ぎわの飾り [形, 割合] / wisps: 浮かぶ光の玉 / rise・fall: 立ちのぼる粒・降る粒 / boids: 群れ / mist: 低い霧 / shafts: 光の筋
  const THEMES = {
    meadow: {   // 緑の王国（1〜10階）: 夕暮れの森。蛍の黄緑
      atlas: {
        floor: { type: 'grass', pal: ['#3d5a2c', '#446332', '#4b6b37', '#38542a'], blade: '#5c7e40', dark: '#2c4220', flowers: [] },
        floor2: { type: 'grass', pal: ['#40602e', '#476834', '#4e7039'], blade: '#62864a', dark: '#2e4622', flowers: ['#e8d870', '#f0eef4', '#d890b8', '#a8b8f0'] },
        path: { type: 'patchy', base: '#5e4a34', hi: '#74604a', thr: 0.5, sp: '#8a7a64', rate: 0.01 },
        top1: { type: 'grass', pal: ['#2a4020', '#2f4624', '#344c28'], blade: '#3e5a2e', dark: '#1e3016', flowers: [] },
        top2: { type: 'patchy', base: '#4a4a44', hi: '#3c5a2e', thr: 0.45, sp: '#6a6a62', rate: 0.004 },
        cliff: { type: 'cliff', pal: ['#3e3022', '#46362a', '#38291c', '#4c3c2c'], vein: '#5a4630', veinHi: '#6e8a44', veins: 3 },
        wall: { type: 'bricks', top: '#7a7a74', bot: '#5a5a54', edge: '#8aa060', mortar: '#2a2a26' },
        liquid: { type: 'liquid', base: '#1a3a5a', light: '#2a5a7e', crack: '#7ab8e0', sparkle: '#e8f6ff', cracks: 3 },
        slab: { type: 'stones', pal: ['#6a6a62', '#72726a', '#62625a'], mortar: '#2e2e2a', split: 0.2, crack: 0.2, speck: 0.005, fr: '#7a9a5a', patches: 3 },
      },
      liquidMat: { color: 0x4a8ac0, opacity: 0.4, shininess: 140 },
      glow: { shape: 'mushroom', color: 0xd8ff8a, emissive: 0x9ad040, rim: 0xd8ff90, pool: [200, 255, 120], n: 0.7 },
      lamp: { kind: 'post', color: 0xffd890, light: 0xffb860, power: 2.2 },
      deco: [['tree', 0.45], ['pine', 0.35], ['rock', 0.2]], decoRate: 0.5, rock: 0x55554c, tuft: 'grass', tuftRate: 0.22, bushTuft: 'tall',
      wisps: { color: 0xe4ff70, n: 26, size: 0.07 }, rise: null, fall: null,
      boids: { kind: 'bird', color: 0x1a1a22, n: 12 },
      mist: { color: '#b8c4dc', opacity: 0.22 }, shafts: { color: 0xffc890, n: 5, opacity: 0.14 },
      light: { bg: 0x2a3048, near: 20, far: 56, sun: 0xffb27a, sunI: 1.05, sunDir: [-0.7, 0.45, 0.4], hemi: 0x8a96c4, hemiG: 0x2a2a1a, hemiI: 0.85, hero: 0xffe4c0, heroI: 1.0 },
      grade: { saturation: 1.08, contrast: 1.08, tint: [1.03, 1.0, 0.96], lift: [0.02, 0.018, 0.03], vignette: 0.4, filmic: 0.6, shadowTint: [0.92, 0.96, 1.1], highTint: [1.08, 1.0, 0.9] },
      selfLit: 0.14, rimColor: 0xffe0b0,
    },
    necro: {    // 骨の帝国（11〜20階）: 夜の墓地。青白い魂の火
      atlas: {
        floor: { type: 'stones', pal: ['#2c2a32', '#312e37', '#36333d', '#29272e'], mortar: '#131217', split: 0.35, crack: 0.3, speck: 0.004, fr: '#5a6a5e', patches: 2 },
        floor2: { type: 'stones', pal: ['#2e2b31', '#333036', '#38343b'], mortar: '#141317', split: 0.4, crack: 0.35, speck: 0.004, fr: '#cfc6ae', bones: 10 },
        path: { type: 'stones', pal: ['#3e3b44', '#44414b', '#4a4752'], mortar: '#1a1920', split: 0.1, crack: 0.15, speck: 0.003 },
        top1: { type: 'patchy', base: '#24232a', hi: '#2e3a2c', thr: 0.5, sp: '#cfc6ae', rate: 0.003 },
        top2: { type: 'patchy', base: '#2a2830', hi: '#3a3842', thr: 0.55, sp: '#4a4852', rate: 0.004 },
        cliff: { type: 'cliff', pal: ['#1e1c24', '#24222a', '#1a1820', '#28262e'], vein: '#2e3a34', veinHi: '#5ac8a0', veins: 2 },
        wall: { type: 'bricks', top: '#4a4652', bot: '#34313a', edge: '#6a6676', mortar: '#121116' },
        liquid: { type: 'liquid', base: '#13221e', light: '#1d322c', crack: '#4a8a74', sparkle: '#9affd8', cracks: 2 },
        slab: { type: 'stones', pal: ['#46424e', '#4c4854', '#423e4a'], mortar: '#1c1a20', split: 0.1, crack: 0.3, speck: 0.003 },
      },
      liquidMat: { color: 0x2a5a4a, opacity: 0.35, shininess: 120, emissive: 0x06140f },
      glow: { shape: 'mushroom', color: 0x9affe0, emissive: 0x2ab890, rim: 0x9affe0, pool: [120, 255, 210], n: 0.8 },
      lamp: { kind: 'brazier', color: 0xa8ffe8, light: 0x6affd0, power: 2.4 },
      deco: [['grave', 0.45], ['deadtree', 0.3], ['rock', 0.25]], decoRate: 0.42, rock: 0x3a3842, tuft: 'ghost', tuftRate: 0.12, bushTuft: 'ghost',
      wisps: { color: 0xa8ffe0, n: 18, size: 0.09 }, rise: { color: 0x9affd8, n: 40, size: 0.05 }, fall: null,
      boids: { kind: 'bat', color: 0x0c0a10, n: 9 },
      mist: { color: '#7a9a8e', opacity: 0.26 }, shafts: { color: 0xb8c8ff, n: 3, opacity: 0.1 },
      light: { bg: 0x10141a, near: 18, far: 48, sun: 0xa8c4d0, sunI: 0.75, sunDir: [0.5, 0.65, -0.45], hemi: 0x5a6a82, hemiG: 0x14140e, hemiI: 0.6, hero: 0xdce4ff, heroI: 1.5 },
      grade: { saturation: 1.02, contrast: 1.1, tint: [0.98, 1.0, 1.04], lift: [0.012, 0.016, 0.022], vignette: 0.55, filmic: 0.5, shadowTint: [0.9, 1.0, 1.08], highTint: [1.0, 1.04, 1.0] },
      selfLit: 0.3, rimColor: 0x9affd8,
    },
    frost: {    // 氷の国（21〜30階）: 夜の氷の洞窟（第45版）
      atlas: {
        floor: { type: 'patchy', base: '#2b3850', hi: '#465a78', thr: 0.52, sp: '#cfe0f4', rate: 0.004 },     // 第81版: 石畳をやめて、雪と氷の床に
        floor2: { type: 'patchy', base: '#34455f', hi: '#6d86a6', thr: 0.42, sp: '#e6f2ff', rate: 0.012 },
        path: { type: 'stones', pal: ['#343e52', '#394459', '#3e4a60'], mortar: '#181e2b', split: 0.15, crack: 0.12, speck: 0.004, fr: '#8fb6da' },
        top1: { type: 'patchy', base: '#3a4660', hi: '#64758f', thr: 0.36, sp: '#cfe0f4', rate: 0.006 },
        top2: { type: 'patchy', base: '#20283a', hi: '#566580', thr: 0.58, sp: '#cfe0f4', rate: 0.006 },
        cliff: { type: 'cliff', pal: ['#1b2230', '#212a3a', '#182030', '#262f40'], vein: '#3d8cc0', veinHi: '#86d4fa', veins: 4 },
        wall: { type: 'bricks', top: '#3a6286', bot: '#22405c', edge: '#7cc0e6', mortar: '#0d1726', glint: '#9ad6f4' },
        liquid: { type: 'liquid', base: '#113246', light: '#1d4a62', crack: '#9fd2ee', sparkle: '#e6f6ff', cracks: 10 },
        slab: { type: 'stones', pal: ['#40607e', '#46668a', '#3a5878'], mortar: '#1a2a3e', split: 0.1, crack: 0.35, speck: 0.03, fr: '#8fb6da' },
      },
      liquidMat: { color: 0x3a7aa0, opacity: 0.32, shininess: 150 },
      glow: { shape: 'crystal', color: 0x8ccff2, emissive: 0x2a86c8, rim: 0x7fd8ff, pool: [120, 200, 255], n: 1 },
      lamp: { kind: 'pillar', color: 0xc8f2ff, light: 0x7cc8ff, power: 2.4 },
      deco: [['ice', 0.7], ['rock', 0.3]], decoRate: 0.36, decoColor: { ice: 0x5e8cb4 }, rock: 0x323b4f, tuft: 'frost', tuftRate: 0.12, bushTuft: 'frost',
      wisps: null, rise: { color: 0x8fdcff, n: 45, size: 0.06 }, fall: { color: 0xdbe8ff, n: 130, size: 0.07 },
      boids: null,
      mist: { color: '#8aa8d0', opacity: 0.2 }, shafts: { color: 0xa8dcff, n: 3, opacity: 0.1 },
      light: { bg: 0x0a1120, near: 17, far: 46, sun: 0x8ea8ff, sunI: 0.6, sunDir: [0.45, 0.7, -0.4], hemi: 0x56649a, hemiG: 0x0c1018, hemiI: 0.45, hero: 0xdce8ff, heroI: 1.7 },
      grade: { saturation: 1.08, contrast: 1.1, tint: [0.98, 1.0, 1.04], lift: [0.01, 0.014, 0.028], vignette: 0.55, filmic: 0.5, shadowTint: [0.92, 0.98, 1.08], highTint: [1.0, 1.02, 1.04] },
      selfLit: 0.32, rimColor: 0x9fdcff,
    },
    garm: {     // 獣の大陸ガルム（31〜40階）: 夕焼けの赤い谷。かがり火と琥珀
      atlas: {
        floor: { type: 'patchy', base: '#5c3c29', hi: '#6b4831', thr: 0.55, sp: '#8a6444', rate: 0.012 },     // 第82版: 石畳をやめて、土と砂利の地面に
        floor2: { type: 'patchy', base: '#4e3022', hi: '#60402c', thr: 0.5, sp: '#94704e', rate: 0.03 },
        path: { type: 'patchy', base: '#94764e', hi: '#a88a5e', thr: 0.55, sp: '#c4a878', rate: 0.012 },
        top1: { type: 'grass', pal: ['#6a5430', '#745c36', '#7e663c'], blade: '#a08848', dark: '#4a3a20', flowers: [] },
        top2: { type: 'patchy', base: '#5a3424', hi: '#6e4230', thr: 0.5, sp: '#8a5a40', rate: 0.004 },
        cliff: { type: 'cliff', pal: ['#7a4228', '#a06240', '#5a2e1c', '#b07448'], vein: '#a0643a', veinHi: '#d89a5a', veins: 2 },
        wall: { type: 'bricks', top: '#7a5a44', bot: '#5a4030', edge: '#9a7a5a', mortar: '#24180e' },
        liquid: { type: 'liquid', base: '#3a2a1a', light: '#4a3a24', crack: '#7a6040', sparkle: '#c8b088', cracks: 2 },
        slab: { type: 'stones', pal: ['#7a5a40', '#826048', '#72523a'], mortar: '#2a1c12', split: 0.1, crack: 0.25, speck: 0.004 },
      },
      liquidMat: { color: 0x6a5030, opacity: 0.4, shininess: 80 },
      glow: { shape: 'crystal', color: 0xffc070, emissive: 0xc06a20, rim: 0xffc070, pool: [255, 180, 90], n: 0.55 },
      lamp: { kind: 'brazier', color: 0xffc070, light: 0xff9040, power: 2.6 },
      deco: [['bone', 0.35], ['stalag', 0.4], ['rock', 0.25]], decoRate: 0.38, decoColor: { stalag: 0x7a4a30 }, rock: 0x6a4834, tuft: 'tall', tuftRate: 0.07, bushTuft: 'tall',
      wisps: null, rise: { color: 0xffc890, n: 40, size: 0.05 }, fall: null,
      boids: { kind: 'bird', color: 0x1a1210, n: 8 },
      mist: { color: '#c09070', opacity: 0.16 }, shafts: { color: 0xffb070, n: 4, opacity: 0.12 },
      light: { bg: 0x2e1c18, near: 19, far: 52, sun: 0xff9a5a, sunI: 1.05, sunDir: [-0.7, 0.42, 0.45], hemi: 0x9a7268, hemiG: 0x2a1a10, hemiI: 0.62, hero: 0xffe0c0, heroI: 1.1 },
      grade: { saturation: 1.1, contrast: 1.1, tint: [1.05, 0.99, 0.94], lift: [0.03, 0.016, 0.01], vignette: 0.45, filmic: 0.6, shadowTint: [0.95, 0.94, 1.06], highTint: [1.1, 1.0, 0.86] },
      selfLit: 0.16, rimColor: 0xffc890,
    },
    nox: {      // 影の都ノクス（41〜50階）: 夜の廃都。紫の結晶
      atlas: {
        floor: { type: 'stones', pal: ['#2a2434', '#2f283a', '#342c40', '#26202f'], mortar: '#100c16', split: 0.2, crack: 0.3, speck: 0.003 },
        floor2: { type: 'stones', pal: ['#2c2636', '#31293c'], mortar: '#110d17', split: 0.3, crack: 0.5, speck: 0.004, fr: '#8a5ad0', patches: 4 },
        path: { type: 'stones', pal: ['#3c3448', '#423950', '#483e56'], mortar: '#18121e', split: 0.5, crack: 0.1, speck: 0.003 },
        top1: { type: 'patchy', base: '#221c2a', hi: '#2e2638', thr: 0.5, sp: '#4a3e58', rate: 0.006 },
        top2: { type: 'patchy', base: '#2a2432', hi: '#3a3244', thr: 0.6, sp: '#5a4e6a', rate: 0.004 },
        cliff: { type: 'cliff', pal: ['#1c1824', '#221c2a', '#18141e', '#262030'], vein: '#5a3a8a', veinHi: '#b080ff', veins: 3 },
        wall: { type: 'bricks', top: '#4a3e5a', bot: '#2e2638', edge: '#7a6a90', mortar: '#0e0a12' },
        liquid: { type: 'liquid', base: '#1a1028', light: '#2a1a40', crack: '#8a5ad0', sparkle: '#d0b0ff', cracks: 4 },
        slab: { type: 'stones', pal: ['#463c54', '#4c425a', '#40364e'], mortar: '#1a1420', split: 0.1, crack: 0.3, speck: 0.003 },
      },
      liquidMat: { color: 0x5a3a9a, opacity: 0.36, shininess: 140, emissive: 0x140828 },
      glow: { shape: 'crystal', color: 0xc0a0ff, emissive: 0x7040d0, rim: 0xc090ff, pool: [180, 130, 255], n: 0.9 },
      lamp: { kind: 'post', color: 0xd8b8ff, light: 0xa070ff, power: 2.3 },
      deco: [['column', 0.5], ['deadtree', 0.2], ['rock', 0.3]], decoRate: 0.36, rock: 0x3a3244, tuft: 'dark', tuftRate: 0.06, bushTuft: 'ghost',
      wisps: { color: 0xc8a8ff, n: 14, size: 0.08 }, rise: { color: 0xb080ff, n: 40, size: 0.05 }, fall: null,
      boids: { kind: 'bat', color: 0x0a0810, n: 10 },
      mist: { color: '#6a4a9a', opacity: 0.24 }, shafts: { color: 0xc8b0ff, n: 3, opacity: 0.09 },
      light: { bg: 0x0e0a18, near: 17, far: 46, sun: 0xa898ff, sunI: 0.85, sunDir: [0.5, 0.66, -0.4], hemi: 0x6a5c9a, hemiG: 0x181420, hemiI: 0.85, hero: 0xe8dcff, heroI: 1.5 },
      grade: { saturation: 1.06, contrast: 1.1, tint: [1.0, 0.97, 1.06], lift: [0.018, 0.01, 0.03], vignette: 0.55, filmic: 0.5, shadowTint: [0.96, 0.92, 1.1], highTint: [1.04, 1.0, 1.04] },
      selfLit: 0.3, rimColor: 0xc8a8ff,
    },
    volcano: {  // 灼熱の山脈（51〜60階）: 溶岩の洞窟。赤い光
      atlas: {
        floor: { type: 'patchy', base: '#4a4240', hi: '#5a5250', thr: 0.54, sp: '#7e7470', rate: 0.014 },
        floor2: { type: 'stones', pal: ['#2c2422', '#302826'], mortar: '#ff6a20', split: 0.45, crack: 0.2, speck: 0.003, glowMortar: true },
        path: { type: 'patchy', base: '#6a5e58', hi: '#7a6e66', thr: 0.5, sp: '#a89888', rate: 0.01 },
        top1: { type: 'patchy', base: '#1e1a1a', hi: '#2c2422', thr: 0.5, sp: '#ff7a30', rate: 0.004 },
        top2: { type: 'patchy', base: '#141214', hi: '#24202a', thr: 0.55, sp: '#4a4250', rate: 0.004 },
        cliff: { type: 'cliff', pal: ['#1c1818', '#221c1c', '#181414', '#262020'], vein: '#c04010', veinHi: '#ffa040', veins: 4 },
        wall: { type: 'bricks', top: '#3a3230', bot: '#241e1c', edge: '#5a4a44', mortar: '#0a0606' },
        liquid: { type: 'liquid', base: '#c03a08', light: '#ff7a18', crack: '#ffd060', sparkle: '#fff0a0', cracks: 6 },
        slab: { type: 'stones', pal: ['#6a5a54', '#74625c', '#60504a'], mortar: '#140e0c', split: 0.1, crack: 0.3, speck: 0.003 },
      },
      liquidMat: { color: 0xff7a30, opacity: 0.5, shininess: 40, emissive: 0xff4a10, lava: true },
      glow: { shape: 'crystal', color: 0xff8a50, emissive: 0xd03a10, rim: 0xff9a50, pool: [255, 120, 60], n: 0.7 },
      lamp: { kind: 'brazier', color: 0xffb060, light: 0xff7030, power: 1.3 },
      deco: [['obsidian', 0.6], ['rock', 0.4]], decoRate: 0.36, decoColor: { obsidian: 0x1a1620 }, rock: 0x2a2424, tuft: null, tuftRate: 0, bushTuft: 'dark',
      wisps: null, rise: { color: 0xff8a40, n: 70, size: 0.06 }, fall: { color: 0x6a5a58, n: 60, size: 0.05 },
      boids: null,
      mist: { color: '#7a4a3a', opacity: 0.2 }, shafts: { color: 0xff9050, n: 3, opacity: 0.1 },
      light: { bg: 0x1e0c08, near: 17, far: 46, sun: 0xff8a5a, sunI: 0.8, sunDir: [0.4, 0.7, -0.4], hemi: 0x8a5a4e, hemiG: 0x2a0a04, hemiI: 0.8, hero: 0xffe0d0, heroI: 1.3 },
      grade: { saturation: 1.1, contrast: 1.12, tint: [1.04, 0.98, 0.95], lift: [0.03, 0.01, 0.005], vignette: 0.55, filmic: 0.6, shadowTint: [0.96, 0.92, 1.04], highTint: [1.1, 1.0, 0.86] },
      selfLit: 0.24, rimColor: 0xffb080,
    },
    sea: {      // 沈んだ海の都（61〜70階）: 水の底の遺跡。さんごと光の筋
      atlas: {
        floor: { type: 'stones', pal: ['#3e5e56', '#44665c', '#4a6e64', '#38564e'], mortar: '#14241f', split: 0.25, crack: 0.2, speck: 0.006, fr: '#5a8a7a', patches: 4 },
        floor2: { type: 'patchy', base: '#b89c68', hi: '#cdb27c', thr: 0.5, sp: '#ecdcae', rate: 0.01 },
        path: { type: 'stones', pal: ['#3a5a56', '#40625e', '#466a66'], mortar: '#142422', split: 0.1, crack: 0.12, speck: 0.004 },
        top1: { type: 'patchy', base: '#3a4a40', hi: '#2a6a4a', thr: 0.5, sp: '#ff90b8', rate: 0.004 },
        top2: { type: 'patchy', base: '#2a3a3a', hi: '#3a5050', thr: 0.55, sp: '#5a7a78', rate: 0.004 },
        cliff: { type: 'cliff', pal: ['#1c3432', '#223a38', '#182e2c', '#26403e'], vein: '#c05a8a', veinHi: '#ff9ac8', veins: 3 },
        wall: { type: 'bricks', top: '#4a6a62', bot: '#2e4a44', edge: '#6aa080', mortar: '#0c1a18' },
        liquid: { type: 'liquid', base: '#0a2438', light: '#12344e', crack: '#4a9ac0', sparkle: '#c0f0ff', cracks: 3 },
        slab: { type: 'stones', pal: ['#4a6a66', '#50706c', '#44625e'], mortar: '#162826', split: 0.1, crack: 0.25, speck: 0.004 },
      },
      liquidMat: { color: 0x2a6a9a, opacity: 0.4, shininess: 150 },
      glow: { shape: 'crystal', color: 0xff9ac8, emissive: 0xc03a80, rim: 0xffa0d0, pool: [255, 140, 200], n: 0.8 },
      lamp: { kind: 'pillar', color: 0xb8fff4, light: 0x60e8d8, power: 1.2 },
      deco: [['column', 0.4], ['stalag', 0.3], ['rock', 0.3]], decoRate: 0.36, decoColor: { stalag: 0x3a6a5a }, rock: 0x34504c, tuft: 'dark', tuftRate: 0.14, bushTuft: 'dark',
      wisps: { color: 0x8ff0ff, n: 16, size: 0.1 }, rise: { color: 0xc8f4ff, n: 60, size: 0.06 }, fall: null,
      boids: { kind: 'fish', color: 0x8fd8e8, n: 16 },
      mist: { color: '#3a8a9a', opacity: 0.08 }, shafts: { color: 0x9af0ff, n: 6, opacity: 0.1 },
      light: { bg: 0x04161e, near: 17, far: 46, sun: 0x8ae0ff, sunI: 0.85, sunDir: [0.2, 0.9, 0.2], hemi: 0x4a9ab0, hemiG: 0x082020, hemiI: 0.62, hero: 0xd8f8ff, heroI: 1.2 },
      grade: { saturation: 1.08, contrast: 1.14, tint: [0.94, 1.02, 1.04], lift: [0.0, 0.012, 0.016], vignette: 0.5, filmic: 0.5, shadowTint: [0.9, 1.0, 1.06], highTint: [1.0, 1.04, 1.04] },
      selfLit: 0.22, rimColor: 0x9af0ff,
    },
    sky: {      // 天空の回廊（71〜80階）: 雲の上の白い回廊。昼・金の光
      atlas: {
        floor: { type: 'patchy', base: '#6f8f58', hi: '#86a566', thr: 0.52, sp: '#d8e0a8', rate: 0.01 },
        floor2: { type: 'stones', pal: ['#a4a098', '#aca8a0'], mortar: '#8a7a4a', split: 1.0, crack: 0.2, speck: 0.002 },
        path: { type: 'stones', pal: ['#b8ac90', '#beb298', '#b2a68a'], mortar: '#8a6a30', split: 0.5, crack: 0.05, speck: 0.002 },
        top1: { type: 'patchy', base: '#9aa0b0', hi: '#c4c8d4', thr: 0.4, sp: '#ffffff', rate: 0.004 },
        top2: { type: 'patchy', base: '#8c92a2', hi: '#b0b4c2', thr: 0.5, sp: '#f0f0f8', rate: 0.004 },
        cliff: { type: 'cliff', pal: ['#7a7680', '#84808a', '#726e78', '#8c8892'], vein: '#c8a050', veinHi: '#ffe090', veins: 3 },
        wall: { type: 'bricks', top: '#b4b0a8', bot: '#86828a', edge: '#ffe8a8', mortar: '#8a7a5a' },
        liquid: { type: 'liquid', base: '#9ab8e0', light: '#c0d8f4', crack: '#ffffff', sparkle: '#ffffff', cracks: 2 },
        slab: { type: 'stones', pal: ['#b8b4ac', '#c0bcb4', '#b0aca4'], mortar: '#c0a868', split: 0.1, crack: 0.1, speck: 0.002 },
      },
      liquidMat: { color: 0xdce8ff, opacity: 0.5, shininess: 60, emissive: 0x6a7a9a },
      glow: { shape: 'crystal', color: 0xffe8a0, emissive: 0xc09030, rim: 0xffe8a0, pool: [255, 220, 140], n: 0.6 },
      lamp: { kind: 'pillar', color: 0xfff0c0, light: 0xffd890, power: 0.5 },
      deco: [['column', 0.7], ['rock', 0.3]], decoRate: 0.3, decoColor: { column: 0xc8c4bc }, rock: 0x9a96a0, tuft: 'flower', tuftRate: 0.06, bushTuft: 'flower',
      wisps: { color: 0xfff0b0, n: 12, size: 0.08 }, rise: { color: 0xffe8a0, n: 40, size: 0.05 }, fall: { color: 0xffffff, n: 30, size: 0.06 },
      boids: { kind: 'bird', color: 0xf0f0f4, n: 12 },
      mist: { color: '#e8d8c8', opacity: 0.05 }, shafts: { color: 0xfff0c8, n: 5, opacity: 0.1 },
      light: { bg: 0x6a6e9a, near: 22, far: 60, sun: 0xffd8a8, sunI: 1.1, sunDir: [-0.7, 0.45, 0.4], hemi: 0xa8b4e0, hemiG: 0x4a4458, hemiI: 0.7, hero: 0xffe8d0, heroI: 0.6 },
      grade: { saturation: 1.06, contrast: 1.12, tint: [1.03, 1.0, 0.97], lift: [0.015, 0.012, 0.025], vignette: 0.4, filmic: 0.55, shadowTint: [0.94, 0.97, 1.08], highTint: [1.04, 1.01, 0.96] },
      selfLit: 0, rimColor: 0xffe8b0,
    },
    astra: {    // 星の海アストラ（81〜90階）: 星空の床。星の結晶
      atlas: {
        floor: { type: 'stones', pal: ['#544e66', '#5a546e', '#625c76', '#4e4860'], mortar: '#1c1828', split: 0.2, crack: 0.1, speck: 0.002, fr: '#e0e0ff' },
        floor2: { type: 'stones', pal: ['#6e6484', '#766c8c'], mortar: '#201c30', split: 0.3, crack: 0.1, speck: 0.004, fr: '#ff9ae0', patches: 6 },
        path: { type: 'stones', pal: ['#8e88a0', '#9892aa', '#847e96'], mortar: '#d8c078', split: 0.0, crack: 0.05, speck: 0 },
        top1: { type: 'patchy', base: '#16162c', hi: '#2a2050', thr: 0.5, sp: '#ffffff', rate: 0.012 },
        top2: { type: 'patchy', base: '#1a1830', hi: '#2c2a50', thr: 0.55, sp: '#c0c0ff', rate: 0.01 },
        cliff: { type: 'cliff', pal: ['#14142a', '#181830', '#121226', '#1c1c34'], vein: '#6a5ad0', veinHi: '#e0d8ff', veins: 4 },
        wall: { type: 'bricks', top: '#2e2c5a', bot: '#1c1a3a', edge: '#e0c070', mortar: '#08081a' },
        liquid: { type: 'liquid', base: '#0a0820', light: '#1a1440', crack: '#6a5ad0', sparkle: '#ffffff', cracks: 2, stars: true },
        slab: { type: 'stones', pal: ['#b6aeb0', '#c0b8b8', '#aca4a8'], mortar: '#8a7850', split: 0.1, crack: 0.1, speck: 0, fr: '#ffffff' },
      },
      liquidMat: { color: 0x4a3a9a, opacity: 0.35, shininess: 150, emissive: 0x100a30 },
      glow: { shape: 'crystal', color: 0xb8b0ff, emissive: 0x6a5ae0, rim: 0xff9ae8, pool: [170, 150, 255], n: 1 },
      lamp: { kind: 'pillar', color: 0xfff4d0, light: 0xc0b0ff, power: 1.4 },
      deco: [['ice', 0.6], ['rock', 0.4]], decoRate: 0.34, decoColor: { ice: 0x6a5ab0 }, rock: 0x24224a, tuft: null, tuftRate: 0, bushTuft: 'ghost',
      wisps: { color: 0xffffff, n: 14, size: 0.08 }, rise: { color: 0xd8d8ff, n: 70, size: 0.05 }, fall: null,
      boids: null,
      mist: { color: '#5a4aa0', opacity: 0.22 }, shafts: { color: 0xc8b8ff, n: 3, opacity: 0.1 },
      light: { bg: 0x08081c, near: 17, far: 46, sun: 0xb0a8ff, sunI: 0.55, sunDir: [0.4, 0.7, -0.4], hemi: 0x4a4a9a, hemiG: 0x0a0a18, hemiI: 0.48, hero: 0xe8e4ff, heroI: 1.5 },
      grade: { saturation: 1.1, contrast: 1.1, tint: [0.99, 0.98, 1.06], lift: [0.012, 0.01, 0.035], vignette: 0.55, filmic: 0.5, shadowTint: [0.94, 0.92, 1.12], highTint: [1.04, 1.0, 1.04] },
      selfLit: 0.3, rimColor: 0xd8d0ff,
    },
    abyss: {    // 終焉の深淵（91〜100階）: 黒と紅。絶望の結晶
      atlas: {
        floor: { type: 'stones', pal: ['#46403f', '#4c4544', '#524a48', '#403a3a'], mortar: '#140c0c', split: 0.3, crack: 0.3, speck: 0.003 },   // 第87版: 迷宮の通路が見えるよう明るく
        floor2: { type: 'stones', pal: ['#423a3a', '#484040'], mortar: '#d81c2c', split: 0.35, crack: 0.3, speck: 0.003, glowMortar: true },
        path: { type: 'stones', pal: ['#685c5a', '#706462', '#625654'], mortar: '#241616', split: 0.1, crack: 0.2, speck: 0.003 },
        top1: { type: 'patchy', base: '#3a2022', hi: '#4a2a2a', thr: 0.5, sp: '#ff4a3a', rate: 0.004 },
        top2: { type: 'patchy', base: '#361e20', hi: '#442628', thr: 0.55, sp: '#5a3030', rate: 0.004 },
        cliff: { type: 'cliff', pal: ['#140c10', '#1a1014', '#100a0c', '#1e1418'], vein: '#a01620', veinHi: '#ff4a3a', veins: 4 },
        wall: { type: 'bricks', top: '#3a262e', bot: '#22161a', edge: '#b03038', mortar: '#0a0406' },
        liquid: { type: 'liquid', base: '#2a0408', light: '#4a080e', crack: '#ff3a2a', sparkle: '#ffb8a0', cracks: 6 },
        slab: { type: 'stones', pal: ['#5c5050', '#645858', '#564a4a'], mortar: '#1c1010', split: 0.1, crack: 0.3, speck: 0.003 },
      },
      liquidMat: { color: 0x8a1418, opacity: 0.45, shininess: 120, emissive: 0x3a0406 },
      glow: { shape: 'crystal', color: 0xff4a50, emissive: 0xb01018, rim: 0xff5a58, pool: [255, 50, 50], n: 0.9 },
      lamp: { kind: 'brazier', color: 0xff8a5a, light: 0xff5a38, power: 2.4 },
      deco: [['obsidian', 0.6], ['bone', 0.2], ['rock', 0.2]], decoRate: 0.36, decoColor: { obsidian: 0x1a0c14 }, rock: 0x241a1e, tuft: null, tuftRate: 0, bushTuft: 'dark',
      wisps: { color: 0xff7a60, n: 12, size: 0.08 }, rise: { color: 0xff5a40, n: 60, size: 0.05 }, fall: { color: 0x3a2a30, n: 50, size: 0.05 },
      boids: null,
      mist: { color: '#4a1618', opacity: 0.24 }, shafts: { color: 0xff7a68, n: 2, opacity: 0.08 },
      light: { bg: 0x0e0408, near: 17, far: 46, sun: 0xffdccc, sunI: 0.85, sunDir: [0.4, 0.7, -0.4], hemi: 0x968a88, hemiG: 0x2a1212, hemiI: 0.8, hero: 0xffe8e0, heroI: 1.5 },
      grade: { saturation: 0.96, contrast: 1.12, tint: [1.02, 0.98, 1.0], lift: [0.03, 0.006, 0.008], vignette: 0.6, filmic: 0.55, shadowTint: [1.04, 0.94, 0.96], highTint: [1.08, 0.98, 1.0] },
      selfLit: 0.3, rimColor: 0xff9080,
    },
  };
  const ZONE_THEME = ['meadow', 'necro', 'frost', 'garm', 'nox', 'volcano', 'sea', 'sky', 'astra', 'abyss'];

  // ---------- 地面の絵（3×3・1 つ 128 ドット = 4×4 マス） ----------
  const ORDER = ['floor', 'floor2', 'path', 'top1', 'top2', 'cliff', 'wall', 'liquid', 'slab'];
  const CELL = {}; ORDER.forEach((k, i) => { CELL[k] = i; });
  const atlasCache = {};
  function paintAtlas(key) {
    if (atlasCache[key]) return atlasCache[key];
    const spec = THEMES[key].atlas;
    const S = 128, WW = S * 3;
    const add = (c, k) => [c[0] + k, c[1] + k, c[2] + k];
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    let seed = 1;
    const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const glowPx = new Uint8Array(WW * WW);       // 光る線（溶岩のすき間など）は凹凸を付けない
    const cells = [];
    for (let k = 0; k < 9; k++) cells.push(new Array(S * S));
    const C = (k) => ({ set: (x, y, c, gl) => { const i = ((y + S) % S) * S + ((x + S) % S); cells[k][i] = c; if (gl) glowPx[i + k * S * S] = 1; }, get: (x, y) => cells[k][((y + S) % S) * S + ((x + S) % S)] || [0, 0, 0] });
    // くり返しても継ぎ目が出ないノイズ
    const pn = (x, y, P, k) => {
      const hh = (i, j) => h2(((i % P) + P) % P, ((j % P) + P) % P, k);
      const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
      const a = hh(xi, yi), b = hh(xi + 1, yi), c = hh(xi, yi + 1), dd = hh(xi + 1, yi + 1);
      return a + (b - a) * su + (c - a) * sv + (a - b - c + dd) * su * sv;
    };
    const noise = (x, y, k) => pn(x / 16, y / 16, 8, k) * 0.62 + pn(x / 8, y / 8, 16, k + 5) * 0.28 + pn(x / 4, y / 4, 32, k + 9) * 0.1;
    const P = {
      // 石の床（1 マス = 32 ドット。大きい石 1 枚・横長 2 枚・小さい石 4 枚）
      stones(k, o) {
        const cc = C(k), pal = o.pal.map(hex), mortar = hex(o.mortar);
        for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 4; tx++) {
          const ox = tx * 32, oy = ty * 32;
          const rects = rnd() < (o.split || 0) ? [[0, 0, 16, 16], [16, 0, 16, 16], [0, 16, 16, 16], [16, 16, 16, 16]] : rnd() < 0.3 ? [[0, 0, 32, 16], [0, 16, 32, 16]] : [[0, 0, 32, 32]];
          for (const [rx, ry, rw, rh] of rects) {
            const base = pal[Math.floor(rnd() * pal.length)];
            for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
              const px = ox + rx + x, py = oy + ry + y;
              if (x === rw - 1 || y === rh - 1) { cc.set(px, py, o.glowMortar ? add(mortar, (rnd() - 0.5) * 30) : mortar, o.glowMortar); continue; }
              let c = add(base, (rnd() - 0.5) * 9);
              if (x === 0 || y === 0) c = add(c, 13); else if (x === rw - 2 || y === rh - 2) c = add(c, -12);
              cc.set(px, py, c);
            }
            if (rnd() < (o.crack || 0)) {
              let x = rx + 3 + Math.floor(rnd() * (rw - 6)), y = ry + 3 + Math.floor(rnd() * (rh - 6));
              const len = 5 + Math.floor(rnd() * 10);
              for (let i = 0; i < len; i++) { cc.set(ox + x, oy + y, o.glowMortar ? mortar : add(base, -24), o.glowMortar); x += Math.round(rnd() * 2 - 1); y += rnd() < 0.6 ? 1 : 0; if (x < rx + 1 || x > rx + rw - 3 || y > ry + rh - 3) break; }
            }
          }
        }
        if (o.fr) {
          const fr = hex(o.fr);
          for (let i = 0; i < S * S * (o.speck || 0); i++) { const x = Math.floor(rnd() * S), y = Math.floor(rnd() * S); cc.set(x, y, mix(cc.get(x, y), fr, 0.7)); }
          for (let i = 0; i < (o.patches || 0); i++) {
            const cx = rnd() * S, cy = rnd() * S, R = 4 + rnd() * 9;
            for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
              const d = Math.hypot(x, y) / R; if (d > 1 || rnd() < d * 0.8) continue;
              const px = Math.round(cx + x), py = Math.round(cy + y);
              cc.set(px, py, mix(cc.get(px, py), fr, 0.35 * (1 - d) + 0.12));
            }
          }
        }
        for (let i = 0; i < (o.bones || 0); i++) {     // 骨のかけら
          const bx = Math.floor(rnd() * S), by = Math.floor(rnd() * S), len = 3 + Math.floor(rnd() * 4), hz = rnd() < 0.5, bc = hex('#cfc6ae');
          for (let j = 0; j < len; j++) cc.set(bx + (hz ? j : 0), by + (hz ? 0 : j), add(bc, j === 0 || j === len - 1 ? 14 : 0));
          cc.set(bx + (hz ? len : 1), by + (hz ? 1 : len), add(bc, -40));
        }
      },
      // むらのある地面（雪・土・苔）
      patchy(k, o) {
        const cc = C(k), base = hex(o.base), hi = hex(o.hi), sp = hex(o.sp);
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
          const n = noise(x, y, k * 7 + 3);
          let c = add(base, (rnd() - 0.5) * 10);
          if (n > o.thr) { c = add(hi, (n - o.thr) * 60 + (rnd() - 0.5) * 6); if (n < o.thr + 0.03) c = add(c, -10); }
          if (rnd() < (o.rate || 0)) c = sp;
          cc.set(x, y, c);
        }
      },
      // 草（色むら＋短い葉）
      grass(k, o) {
        const cc = C(k), pal = o.pal.map(hex), blade = hex(o.blade), dark = hex(o.dark);
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const n = noise(x, y, k * 5 + 1); cc.set(x, y, add(pal[Math.min(pal.length - 1, Math.floor(n * pal.length * 1.2))], (rnd() - 0.5) * 8)); }
        for (let i = 0; i < 900; i++) { const x = Math.floor(rnd() * S), y = Math.floor(rnd() * S), len = 2 + Math.floor(rnd() * 3); for (let j = 0; j < len; j++) cc.set(x, y - j, j === 0 ? dark : blade); }
        for (let i = 0; i < 40 && o.flowers.length; i++) { const x = Math.floor(rnd() * S), y = Math.floor(rnd() * S), fc = hex(o.flowers[Math.floor(rnd() * o.flowers.length)]); cc.set(x, y, fc); cc.set(x + 1, y, fc); cc.set(x, y + 1, add(fc, -30)); }
      },
      // 崖（横の地層・縦のひび・光る筋）
      cliff(k, o) {
        const cc = C(k), pal = o.pal.map(hex);
        let band = pal[0];
        for (let y = 0; y < S; y++) {
          if (y % 6 === 0) band = pal[Math.floor(rnd() * pal.length)];
          for (let x = 0; x < S; x++) cc.set(x, y, add(band, (rnd() - 0.5) * 10 + (y % 6 === 0 ? 9 : 0)));
        }
        for (let i = 0; i < 9; i++) { let x = Math.floor(rnd() * S); const y0 = Math.floor(rnd() * S), len = 8 + Math.floor(rnd() * 22); for (let y = y0; y < y0 + len; y++) { cc.set(x, y, add(band, -30)); if (rnd() < 0.3) x += rnd() < 0.5 ? -1 : 1; } }
        const v = hex(o.vein), vh = hex(o.veinHi);
        for (let i = 0; i < (o.veins || 0); i++) {
          let x = Math.floor(rnd() * S), y = Math.floor(rnd() * S);
          for (let j = 0; j < 40; j++) { cc.set(x, y, v); cc.set(x + 1, y, mix(v, hex(o.pal[0]), 0.5)); if (rnd() < 0.18) cc.set(x, y, vh); x += Math.round(rnd() * 2 - 1); y += 1; }
        }
      },
      // 石積み
      bricks(k, o) {
        const cc = C(k), top = hex(o.top), bot = hex(o.bot), edge = hex(o.edge), mortar = hex(o.mortar);
        for (let row = 0; row < 8; row++) {
          const off = row % 2 ? 16 : 0;
          for (let bx = -1; bx < 4; bx++) {
            const shift = (rnd() - 0.5) * 14;
            for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) {
              const px = bx * 32 + x + off, py = row * 16 + y;
              if (x === 31 || y === 15) { cc.set(px, py, mortar); continue; }
              let c = add(mix(top, bot, y / 15), shift + (rnd() - 0.5) * 7);
              if (y === 0) c = edge; else if (y === 1 && rnd() < 0.5) c = add(c, 18);
              if (x === 0) c = add(c, 10);
              cc.set(px, py, c);
            }
            if (o.glint && rnd() < 0.5) { const sx = bx * 32 + off + 6 + Math.floor(rnd() * 18), sy = row * 16 + 4 + Math.floor(rnd() * 6); for (let i = 0; i < 5; i++) cc.set(sx + i, sy - Math.floor(i / 2), hex(o.glint)); }
          }
        }
      },
      // 水・溶岩・星の海など
      liquid(k, o) {
        const cc = C(k), base = hex(o.base), lt = hex(o.light);
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) cc.set(x, y, add(mix(base, lt, noise(x, y, k + 40) * 0.8), (rnd() - 0.5) * 8));
        for (let i = 0; i < (o.cracks || 0); i++) {
          let x = rnd() * S, y = rnd() * S; const a = rnd() * 6.3, len = 10 + rnd() * 26;
          for (let j = 0; j < len; j++) { cc.set(Math.round(x), Math.round(y), hex(o.crack)); x += Math.cos(a + (rnd() - 0.5) * 0.8); y += Math.sin(a + (rnd() - 0.5) * 0.8); }
        }
        for (let i = 0; i < (o.stars ? 160 : 40); i++) cc.set(Math.floor(rnd() * S), Math.floor(rnd() * S), hex(o.sparkle));
      },
    };
    ORDER.forEach((name, k) => { const o = spec[name]; P[o.type](k, o); });
    const data = new Uint8ClampedArray(WW * WW * 4);
    for (let k = 0; k < 9; k++) {
      const ox = (k % 3) * S, oy = Math.floor(k / 3) * S;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const c = cells[k][y * S + x] || [0, 0, 0], i = ((oy + y) * WW + ox + x) * 4; data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255; }
    }
    // 明るさを高さとみなして凹凸（法線）を作る
    const lum = new Float32Array(WW * WW);
    for (let k = 0; k < 9; k++) {
      const ox = (k % 3) * S, oy = Math.floor(k / 3) * S;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (oy + y) * WW + ox + x; lum[i] = glowPx[k * S * S + y * S + x] ? 0.1 : (data[i * 4] * 0.3 + data[i * 4 + 1] * 0.55 + data[i * 4 + 2] * 0.15) / 255; }
    }
    const nd = new Uint8ClampedArray(WW * WW * 4);
    const L = (x, y) => lum[Math.min(WW - 1, Math.max(0, y)) * WW + Math.min(WW - 1, Math.max(0, x))];
    for (let y = 0; y < WW; y++) for (let x = 0; x < WW; x++) {
      const dx = (L(x + 1, y) - L(x - 1, y)) * 3.2, dy = (L(x, y + 1) - L(x, y - 1)) * 3.2;
      const l = Math.hypot(dx, dy, 1), i = (y * WW + x) * 4;
      nd[i] = (-dx / l * 0.5 + 0.5) * 255; nd[i + 1] = (dy / l * 0.5 + 0.5) * 255; nd[i + 2] = (1 / l * 0.5 + 0.5) * 255; nd[i + 3] = 255;
    }
    // 光る線だけを描いた絵（自分で光る）
    const em = new Uint8ClampedArray(WW * WW * 4);
    let anyGlow = false;
    for (let k = 0; k < 9; k++) {
      const ox = (k % 3) * S, oy = Math.floor(k / 3) * S;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = ((oy + y) * WW + ox + x) * 4; const g = glowPx[k * S * S + y * S + x] || (ORDER[k] === 'liquid' && THEMES[key].liquidMat.lava); if (g) { anyGlow = true; em[i] = data[i]; em[i + 1] = data[i + 1]; em[i + 2] = data[i + 2]; } em[i + 3] = 255; }
    }
    const mk = (arr, srgb) => {
      const c = document.createElement('canvas'); c.width = c.height = WW;
      c.getContext('2d').putImageData(new ImageData(arr, WW, WW), 0, 0);
      const t = new THREE.CanvasTexture(c);
      t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
      if (srgb) { if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace; else t.encoding = THREE.sRGBEncoding; }
      return t;
    };
    atlasCache[key] = { map: mk(data, true), normal: mk(nd, false), emissive: anyGlow ? mk(em, true) : null };
    return atlasCache[key];
  }

  // ---------- 光のにじみの絵 ----------
  const texCache = {};
  function radial(key, stops, size) {
    if (texCache[key]) return texCache[key];
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'), gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (const [p, col] of stops) gr.addColorStop(p, col);
    g.fillStyle = gr; g.fillRect(0, 0, size, size);
    return (texCache[key] = new THREE.CanvasTexture(c));
  }
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  /** 光の筋（縦長・上下と左右がぼける） */
  function beamTex() {
    if (texCache.beam) return texCache.beam;
    const c = document.createElement('canvas'); c.width = 32; c.height = 128;
    const g = c.getContext('2d');
    for (let y = 0; y < 128; y++) for (let x = 0; x < 32; x++) {
      const v = y / 127, u = x / 31;
      const a = Math.pow(Math.sin(Math.PI * u), 2) * Math.pow(Math.sin(Math.PI * v), 1.2) * (0.6 + 0.4 * v);
      g.fillStyle = `rgba(255,255,255,${a.toFixed(3)})`; g.fillRect(x, y, 1, 1);
    }
    return (texCache.beam = new THREE.CanvasTexture(c));
  }
  /** 霧の絵（くり返せるむら） */
  function mistTex() {
    if (texCache.mist) return texCache.mist;
    const N = 128, c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d'), img = g.createImageData(N, N);
    const pn = (x, y, P, k) => { const hh = (i, j) => h2(((i % P) + P) % P, ((j % P) + P) % P, k); const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v); const a = hh(xi, yi), b = hh(xi + 1, yi), cc = hh(xi, yi + 1), d = hh(xi + 1, yi + 1); return a + (b - a) * su + (cc - a) * sv + (a - b - cc + d) * su * sv; };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const n = pn(x / 32, y / 32, 4, 3) * 0.6 + pn(x / 16, y / 16, 8, 7) * 0.3 + pn(x / 8, y / 8, 16, 11) * 0.1;
      const a = Math.max(0, Math.min(1, (n - 0.35) * 2.2));
      const i = (y * N + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = a * 255;
    }
    g.putImageData(img, 0, 0);
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return (texCache.mist = t);
  }

  // ---------- 形 ----------
  const geoCache = {};
  function merged(parts) { const g = FN().concatGeo(parts); g.computeVertexNormals(); return g; }
  /** 部品ごとに素材を分ける形（groups: [[部品…], [部品…]]） */
  function groupedGeo(groups) {
    const all = [], ranges = [];
    let start = 0;
    for (const parts of groups) { const g = merged(parts); all.push(g); ranges.push([start, g.attributes.position.count]); start += g.attributes.position.count; }
    const out = FN().concatGeo(all);
    out.computeVertexNormals();
    ranges.forEach(([s, n], i) => out.addGroup(s, n, i));
    return out;
  }
  const tr = (g, x, y, z) => { g.translate(x, y, z); return g; };
  function clusterGeo(seed) {
    const r = root.Scenery.rng(seed);
    const parts = [];
    const n = 4 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const main = i === 0;
      const rad = main ? 0.13 : 0.06 + r() * 0.06, h = main ? 0.85 : 0.25 + r() * 0.45, tip = rad * 2.4;
      const body = tr(new THREE.CylinderGeometry(rad * 0.82, rad, h, 6), 0, h / 2, 0);
      const cone = tr(new THREE.ConeGeometry(rad * 0.82, tip, 6), 0, h + tip / 2, 0);
      const M = new THREE.Matrix4().makeTranslation(main ? 0 : (r() - 0.5) * 0.36, 0, main ? 0 : (r() - 0.5) * 0.36)
        .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(main ? (r() - 0.5) * 0.2 : (r() - 0.5) * 1.1, 0, main ? (r() - 0.5) * 0.2 : (r() - 0.5) * 1.1)))
        .multiply(new THREE.Matrix4().makeRotationY(r() * 6.3));
      for (const g of [body, cone]) { g.applyMatrix4(M); parts.push(g); }
    }
    return merged(parts);
  }
  function mushroomGeo(seed) {   // [柄, かさ]
    const r = root.Scenery.rng(seed);
    const stems = [], caps = [];
    const n = 3 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const main = i === 0, h = main ? 0.42 : 0.14 + r() * 0.2, cr = main ? 0.2 : 0.07 + r() * 0.08;
      const x = main ? 0 : (r() - 0.5) * 0.5, z = main ? 0 : (r() - 0.5) * 0.5, lean = (r() - 0.5) * 0.3;
      const M = new THREE.Matrix4().makeTranslation(x, 0, z).multiply(new THREE.Matrix4().makeRotationZ(lean));
      const st = tr(new THREE.CylinderGeometry(cr * 0.28, cr * 0.36, h, 5), 0, h / 2, 0); st.applyMatrix4(M); stems.push(st);
      const cp = new THREE.SphereGeometry(cr, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2); cp.scale(1, 0.62, 1); tr(cp, 0, h - 0.01, 0); cp.applyMatrix4(M); caps.push(cp);
    }
    return groupedGeo([stems, caps]);
  }
  function decoGeo(shape) {
    if (geoCache[shape]) return geoCache[shape];
    let g;
    if (shape === 'ice' || shape === 'stalag' || shape === 'obsidian') {
      const sets = shape === 'stalag' ? [[0, 0, 0.9, 0.22], [0.22, 0.1, 0.5, 0.14], [-0.14, 0.18, 0.4, 0.12]] : [[0, 0, 0.75, 0.15], [0.17, 0.08, 0.45, 0.1], [-0.1, 0.15, 0.35, 0.08]];
      g = merged(sets.map(([x, z, h, rr]) => tr(new THREE.ConeGeometry(rr, h, shape === 'stalag' ? 6 : 5), x, h / 2, z)));
    } else if (shape === 'pine') {
      g = groupedGeo([[tr(new THREE.CylinderGeometry(0.07, 0.1, 0.5, 5), 0, 0.25, 0)], [tr(new THREE.ConeGeometry(0.55, 0.8, 7), 0, 0.75, 0), tr(new THREE.ConeGeometry(0.44, 0.7, 7), 0, 1.15, 0), tr(new THREE.ConeGeometry(0.3, 0.6, 7), 0, 1.5, 0)]]);
    } else if (shape === 'tree') {
      g = groupedGeo([[tr(new THREE.CylinderGeometry(0.08, 0.12, 0.8, 5), 0, 0.4, 0)], [tr(new THREE.IcosahedronGeometry(0.55, 0), 0, 1.15, 0), tr(new THREE.IcosahedronGeometry(0.4, 0), 0.32, 0.95, 0.12), tr(new THREE.IcosahedronGeometry(0.38, 0), -0.26, 1.0, -0.2), tr(new THREE.IcosahedronGeometry(0.34, 0), 0.05, 1.55, 0.05)]]);
    } else if (shape === 'deadtree') {
      const parts = [tr(new THREE.CylinderGeometry(0.06, 0.11, 1.2, 5), 0, 0.6, 0)];
      for (const [a, y, l] of [[0.8, 0.8, 0.5], [-0.9, 0.95, 0.45], [2.4, 1.1, 0.4], [-2.2, 0.6, 0.35]]) { const b = tr(new THREE.CylinderGeometry(0.02, 0.045, l, 4), 0, l / 2, 0); b.rotateZ(0.9); b.rotateY(a); tr(b, 0, y, 0); parts.push(b); }
      g = merged(parts);
    } else if (shape === 'bone') {   // あばら骨のような曲がった骨
      const parts = [];
      for (let i = 0; i < 5; i++) { const c = tr(new THREE.ConeGeometry(0.05, 0.9 - i * 0.1, 4), 0, (0.9 - i * 0.1) / 2, 0); c.rotateZ(-0.5); tr(c, 0.2, 0, -0.3 + i * 0.15); parts.push(c); }
      const sp = new THREE.CylinderGeometry(0.06, 0.06, 0.8, 5); sp.rotateX(Math.PI / 2); tr(sp, 0.18, 0.06, 0); parts.push(sp);
      g = merged(parts);
    } else if (shape === 'grave') {
      const s = new THREE.BoxGeometry(0.42, 0.55, 0.12); tr(s, 0, 0.275, 0);
      const top = new THREE.CylinderGeometry(0.21, 0.21, 0.12, 8, 1, false, 0, Math.PI); top.rotateX(Math.PI / 2); top.rotateZ(Math.PI / 2); top.rotateY(Math.PI / 2); tr(top, 0, 0.55, 0);
      const base = tr(new THREE.BoxGeometry(0.52, 0.08, 0.22), 0, 0.04, 0);
      g = merged([s, top, base]);
    } else if (shape === 'seat') {   // 第87版: 終焉の玉座。3 段の台、高い背もたれ、とがった飾り
      const b = (w, h, d, x, y, z) => tr(new THREE.BoxGeometry(w, h, d), x, y, z), sp = (r, h, x, y, z) => { const c = new THREE.ConeGeometry(r, h, 4); c.rotateY(Math.PI / 4); return tr(c, x, y, z); };
      g = groupedGeo([[b(3, 0.24, 1.5, 0, 0.12, 0.1), b(2.3, 0.24, 1.2, 0, 0.36, 0), b(1.3, 0.45, 0.8, 0, 0.7, 0), b(1.5, 2.6, 0.24, 0, 1.75, -0.42), b(0.24, 0.42, 0.8, -0.72, 1.05, 0), b(0.24, 0.42, 0.8, 0.72, 1.05, 0),
        b(0.3, 3.1, 0.34, -0.9, 1.9, -0.42), b(0.3, 3.1, 0.34, 0.9, 1.9, -0.42), sp(0.26, 0.9, -0.9, 3.9, -0.42), sp(0.26, 0.9, 0.9, 3.9, -0.42), sp(0.36, 1.3, 0, 3.7, -0.42), sp(0.2, 0.8, -0.48, 3.4, -0.42), sp(0.2, 0.8, 0.48, 3.4, -0.42)],
        [b(1.05, 0.08, 0.66, 0, 0.95, 0.04), b(0.8, 1.7, 0.04, 0, 1.95, -0.28), b(0.16, 0.16, 0.1, -0.9, 3.0, -0.24), b(0.16, 0.16, 0.1, 0.9, 3.0, -0.24)]]);
    } else if (MARKS[shape]) {
      g = MARKS[shape]();
    } else if (shape === 'column') {
      g = merged([tr(new THREE.BoxGeometry(0.5, 0.14, 0.5), 0, 0.07, 0), tr(new THREE.CylinderGeometry(0.17, 0.19, 1.1, 8), 0, 0.69, 0), tr(new THREE.CylinderGeometry(0.2, 0.17, 0.1, 8), 0, 1.27, 0)]);
    } else if (shape === 'rock') {
      g = new THREE.DodecahedronGeometry(0.32, 0); g.scale(1, 0.7, 1); g.translate(0, 0.16, 0);
    }
    return (geoCache[shape] = g);
  }
  // 第89版: 大地図の目印。[石や骨の部品, 光る部品]。1 マス = 1、正面は +z
  const bx = (w, h, d, x, y, z, ry) => { const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); return tr(g, x, y, z); };
  const cone = (r, h, x, y, z, n) => { const g = new THREE.ConeGeometry(r, h, n || 4); if (!n) g.rotateY(Math.PI / 4); return tr(g, x, y, z); };
  /** 曲がった骨: 点の列を、だんだん細くなる短い角柱でつなぐ */
  const bone = (pts, r0, r1) => pts.slice(1).map((q, i) => {
    const p = pts[i], a = new THREE.Vector3(...p), b = new THREE.Vector3(...q), v = b.clone().sub(a), L = v.length(), n = pts.length - 1;
    const g = new THREE.CylinderGeometry(r0 + (r1 - r0) * (i + 1) / n, r0 + (r1 - r0) * i / n, L * 1.12, 6);
    g.applyMatrix4(new THREE.Matrix4().compose(a.add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()), new THREE.Vector3(1, 1, 1)));
    return g;
  });
  const MARKS = {
    // 丸太の杭の柵（1 マス）
    stakes: () => groupedGeo([[-0.36, -0.12, 0.12, 0.36].flatMap((x, i) => [tr(new THREE.CylinderGeometry(0.09, 0.11, 0.9 + (i % 2) * 0.2, 5), x, 0.45, 0), cone(0.1, 0.25, x, 1.02 + (i % 2) * 0.1, 0, 5)]).concat([bx(1.0, 0.1, 0.08, 0, 0.55, 0.1)]), [bx(0.02, 0.02, 0.02, 0, 0, 0)]]),
    // 砦のかがり火（1 マス）
    bonfire: () => groupedGeo([[0, 1.05, 2.1].map(q => { const g = new THREE.CylinderGeometry(0.09, 0.09, 1.1, 5); g.rotateZ(Math.PI / 2 - 0.35); g.rotateY(q); return tr(g, 0, 0.25, 0); }), [cone(0.34, 0.95, 0, 0.75, 0, 5), cone(0.2, 0.6, 0.2, 0.55, 0.12, 5), cone(0.18, 0.5, -0.2, 0.5, 0.1, 5)]]),
    // 闇の階段の下り口（5×3）: 石の枠の中へ、段が下りていくように見える
    descent: () => groupedGeo([[...[-1, 1].flatMap(q => [bx(0.8, 2.6, 2.8, q * 2.05, 1.3, 0), bx(1.0, 0.25, 3.0, q * 2.05, 2.7, 0), cone(0.45, 1.1, q * 2.05, 3.35, 1.0)]), bx(4.9, 0.7, 1.2, 0, 2.9, -0.8), bx(3.4, 2.6, 0.2, 0, 1.3, -1.3), ...[0, 1, 2, 3].map(i => bx(3.3, 0.62 - i * 0.16, 0.42, 0, (0.62 - i * 0.16) / 2, 1.2 - i * 0.42))], [bx(3.2, 2.1, 0.05, 0, 1.3, -1.15), bx(3.2, 0.05, 1.0, 0, 0.06, -0.6)]]),
    // 巨大な肋骨のアーチ（足もとは x = ±3）
    ribs: () => { const P = []; for (const s of [-1, 1]) P.push(...bone([[s * 3, 0, 0], [s * 3.25, 1.1, 0], [s * 3.0, 2.2, 0.05], [s * 2.3, 3.1, 0.1], [s * 1.3, 3.65, 0.15], [s * 0.45, 3.75, 0.2]], 0.26, 0.08)); return groupedGeo([P, [bx(0.02, 0.02, 0.02, 3, 0, 0)]]); },
    // 霊廟（5×3）
    tomb: () => groupedGeo([[bx(5, 0.25, 3, 0, 0.12, 0), bx(4.4, 1.5, 2.3, 0, 0.98, -0.1), bx(4.8, 0.2, 2.8, 0, 1.8, 0), (() => { const g = new THREE.CylinderGeometry(1.35, 1.35, 4.6, 3, 1); g.rotateZ(Math.PI / 2); g.rotateX(-Math.PI / 6); g.scale(1, 0.5, 1); return tr(g, 0, 2.2, 0); })(), ...[-1.9, -0.75, 0.75, 1.9].map(x => bx(0.26, 1.5, 0.26, x, 1.0, 1.2))], [bx(0.8, 1.05, 0.06, 0, 0.78, 1.07)]]),
    // 砦の塔（3×3）
    watch: () => groupedGeo([[bx(2.9, 0.4, 2.9, 0, 0.2, 0), bx(2.4, 3.2, 2.4, 0, 1.8, 0), bx(2.8, 0.3, 2.8, 0, 3.4, 0), ...[-1.15, 0, 1.15].flatMap(a => [bx(0.5, 0.5, 0.4, a, 3.75, 1.2), bx(0.5, 0.5, 0.4, a, 3.75, -1.2), bx(0.4, 0.5, 0.5, 1.2, 3.75, a), bx(0.4, 0.5, 0.5, -1.2, 3.75, a)])], [bx(0.26, 0.6, 0.04, 0, 2.2, 1.21), bx(0.04, 0.6, 0.26, 1.21, 2.2, 0)]]),
    obelisk: () => groupedGeo([[bx(0.9, 0.3, 0.9, 0, 0.15, 0), (() => { const g = new THREE.CylinderGeometry(0.2, 0.42, 2.6, 4); g.rotateY(Math.PI / 4); return tr(g, 0, 1.55, 0); })()], [cone(0.22, 0.4, 0, 3.05, 0), bx(0.1, 0.8, 0.04, 0, 1.5, 0.27)]]),
    // 枯れた噴水（3×3）
    fountain: () => groupedGeo([[tr(new THREE.CylinderGeometry(1.5, 1.6, 0.45, 8), 0, 0.22, 0), tr(new THREE.CylinderGeometry(0.28, 0.4, 1.3, 6), 0, 0.95, 0), tr(new THREE.CylinderGeometry(0.8, 0.35, 0.3, 8), 0, 1.6, 0), cone(0.2, 0.8, 0, 2.1, 0)], [tr(new THREE.CylinderGeometry(1.25, 1.25, 0.03, 8), 0, 0.46, 0), tr(new THREE.CylinderGeometry(0.62, 0.62, 0.03, 8), 0, 1.76, 0)]]),
    // 城門（足もとは x = ±3、奥行き 3）
    gatehouse: () => groupedGeo([[...[-1, 1].flatMap(s => [bx(1.7, 4.4, 3.2, s * 3.35, 2.2, 0), bx(2.0, 0.3, 3.5, s * 3.35, 4.5, 0), cone(1.3, 1.8, s * 3.35, 5.5, 0), bx(0.5, 0.9, 0.5, s * 2.35, 3.1, 1.0, 0.7)]), bx(5.2, 1.3, 2.2, 0, 3.95, 0), ...[-2, -1, 0, 1, 2].map(x => bx(0.55, 0.5, 2.3, x, 4.8, 0)), ...[-2, -1.2, -0.4, 0.4, 1.2, 2].map((x, i) => bx(0.1, [1.3, 0.8, 1.1, 0.5, 1.2, 0.9][i], 0.1, x, 3.35 - [1.3, 0.8, 1.1, 0.5, 1.2, 0.9][i] / 2, 0.6))], [...[-1, 1].flatMap(s => [bx(0.3, 0.8, 0.04, s * 3.35, 3.2, 1.62), bx(0.3, 0.5, 0.04, s * 3.35, 1.6, 1.62)])]]),
    // 鐘のない鐘楼（5×3）
    belfry: () => groupedGeo([[bx(5, 0.5, 3, 0, 0.25, 0), bx(3.0, 4.2, 2.6, 0, 2.5, 0), bx(3.5, 0.3, 3.0, 0, 4.7, 0), ...[-1, 1].flatMap(s => [bx(0.5, 1.9, 0.5, s * 1.3, 5.7, 1.0), bx(0.5, 1.9, 0.5, s * 1.3, 5.7, -1.0), bx(0.9, 2.0, 1.6, s * 1.9, 1.4, 0)]), bx(3.5, 0.3, 3.0, 0, 6.75, 0), cone(2.2, 2.4, 0, 8.05, 0), bx(0.12, 0.9, 0.12, 0, 6.2, 0)], [bx(0.9, 1.5, 0.04, 0, 1.3, 1.32), tr(new THREE.CylinderGeometry(0.55, 0.55, 0.05, 10).rotateX(Math.PI / 2), 0, 3.6, 1.31)]]),
    // 骨の竜（11×3）: とぐろを巻く背骨・肋骨・頭の骨。前に石の玉座
    dragon: () => {
      const P = [], G = [];
      // 石の玉座（まん中。3 段の台）
      P.push(bx(5, 0.3, 2.9, 0, 0.15, 0.3), bx(3.8, 0.3, 2.3, 0, 0.45, 0.2), bx(2.6, 0.3, 1.7, 0, 0.75, 0.1), bx(1.8, 0.7, 1.0, 0, 1.2, 0.1), bx(2.0, 3.0, 0.3, 0, 2.5, -0.5), bx(0.35, 0.6, 1.1, -0.95, 1.8, 0.1), bx(0.35, 0.6, 1.1, 0.95, 1.8, 0.1), cone(0.36, 1.2, -0.95, 4.5, -0.5), cone(0.36, 1.2, 0.95, 4.5, -0.5), cone(0.45, 1.6, 0, 4.7, -0.5));
      G.push(bx(1.1, 1.7, 0.04, 0, 2.6, -0.33));
      // 背骨: 右の地面から玉座の後ろを上り、左へ首をのばす
      P.push(...bone([[5.3, 0.3, 0.9], [5.0, 0.9, -0.4], [3.8, 2.2, -1.1], [2.2, 3.9, -1.3], [0.4, 5.2, -1.3], [-1.4, 5.7, -1.0], [-2.8, 5.5, -0.3], [-3.6, 5.0, 0.6]], 0.16, 0.42));
      for (const [x, y, k] of [[3.9, 2.1, 1.0], [3.0, 3.1, 1.25], [2.0, 4.1, 1.35]]) for (const q of [-1, 1]) P.push(...bone([[x, y, -1.15], [x + 0.2, y - 0.1, -1.15 + q * 0.9 * k], [x + 0.3, y - 1.1 * k, -1.15 + q * 1.15 * k], [x + 0.1, Math.max(0.1, y - 2.0 * k), -1.15 + q * 0.7 * k]], 0.17, 0.06));
      // 翼の骨: 玉座の後ろから左右へ高く開く
      for (const q of [-1, 1]) { P.push(...bone([[q * 0.5, 4.6, -1.3], [q * 2.2, 6.9, -1.5], [q * 4.6, 7.9, -1.5]], 0.28, 0.15)); for (const [ex, ey] of [[5.6, 4.6], [4.5, 4.2], [3.3, 4.2]]) P.push(...bone([[q * 4.6, 7.9, -1.5], [q * (ex + 0.25), 6.2, -1.45], [q * ex, ey, -1.4]], 0.13, 0.04)); }
      // 頭: 後ろが広く先が細いくさび形。上あごと下あごの間を開け、牙をならべる
      const wedge = (r0, r1, L, h, x, y, z, rx) => { const g = new THREE.CylinderGeometry(r1, r0, L, 4, 1); g.rotateY(Math.PI / 4); g.scale(1, 1, h); g.rotateX(Math.PI / 2 + (rx || 0)); return tr(g, x, y, z); };
      const hx = -3.7;
      P.push(wedge(0.95, 0.62, 1.1, 0.75, hx, 4.95, 1.1, 0.12), wedge(0.62, 0.3, 1.5, 0.6, hx, 4.72, 2.3, 0.12), wedge(0.6, 0.24, 2.0, 0.3, hx, 3.95, 1.9, 0.42));
      for (const q of [-1, 1]) {
        P.push(...bone([[hx + q * 0.5, 5.4, 0.7], [hx + q * 0.95, 6.1, 0.0], [hx + q * 1.0, 6.9, -0.9]], 0.2, 0.03));
        for (let i = 0; i < 4; i++) { const g = new THREE.ConeGeometry(0.09, 0.42, 4); g.rotateX(Math.PI); P.push(tr(g, hx + q * (0.42 - i * 0.07), 4.3 - i * 0.05, 1.7 + i * 0.35)); }
        G.push(bx(0.26, 0.24, 0.3, hx + q * 0.58, 5.05, 1.45));
      }
      return groupedGeo([P, G]);
    },
  };
  function lampGeo(kind) {     // [台, 光る部分]
    const key = 'lamp_' + kind;
    if (geoCache[key]) return geoCache[key];
    const box = (w, h, d, y) => tr(new THREE.BoxGeometry(w, h, d), 0, y, 0);
    let g;
    if (kind === 'post') g = groupedGeo([[box(0.12, 1.5, 0.12, 0.75), box(0.36, 0.06, 0.06, 1.44), box(0.05, 0.12, 0.05, 1.38)], [box(0.16, 0.2, 0.16, 1.22)]]);
    else if (kind === 'brazier') g = groupedGeo([[box(0.44, 0.12, 0.44, 0.06), tr(new THREE.CylinderGeometry(0.1, 0.14, 0.6, 6), 0, 0.42, 0), tr(new THREE.CylinderGeometry(0.3, 0.16, 0.22, 7), 0, 0.82, 0)], [tr(new THREE.ConeGeometry(0.2, 0.32, 6), 0, 1.06, 0)]]);
    else g = groupedGeo([[box(0.5, 0.18, 0.5, 0.09), box(0.3, 1.0, 0.3, 0.68), box(0.44, 0.12, 0.44, 1.24), box(0.12, 0.1, 0.12, 1.33)], [(() => { const o = new THREE.OctahedronGeometry(0.13); o.scale(1, 1.5, 1); return tr(o, 0, 1.55, 0); })()]]);
    return (geoCache[key] = g);
  }
  const LAMP_Y = { pillar: 1.55, post: 1.22, brazier: 1.02 };

  /** 第85版: 島の下に広がる空。浮島は雲海（下の層と、うすい上の層）、星の海は星雲と星。くり返してもつながる絵 */
  function makeSky(clouds, abyss) {
    const S = 256, rnd = root.Scenery ? root.Scenery.rng(clouds ? 71 : 81) : Math.random;
    const paint = (bg, blobs) => {
      const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
      if (bg) { g.fillStyle = bg; g.fillRect(0, 0, S, S); }
      const at = (x, y, f) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { if (x + ox < -70 || x + ox > S + 70 || y + oy < -70 || y + oy > S + 70) continue; g.save(); g.translate(x + ox, y + oy); f(g); g.restore(); } };
      blobs(at); return c;
    };
    const puff = (at, n, rgb, a, r0, r1, hard) => { for (let i = 0; i < n; i++) { const r = r0 + rnd() * (r1 - r0), k = 0.5 + rnd() * 0.25; at(rnd() * S, rnd() * S, (g) => { g.scale(1, k); const q = g.createRadialGradient(0, 0, 0, 0, 0, r); q.addColorStop(0, `rgba(${rgb},${a})`); q.addColorStop(hard || 0.55, `rgba(${rgb},${a * (hard ? 0.9 : 0.6)})`); q.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = q; g.fillRect(-r, -r, r * 2, r * 2); }); } };
    const bank = (at, n, rgb0, a, r0, r1) => { const sh = rgb0.split(',').map((v, i) => Math.round(v * [0.6, 0.7, 0.84][i])).join(','); for (let i = 0; i < n; i++) { const x = rnd() * S, y = rnd() * S, m = 5 + Math.floor(rnd() * 5), ps = Array.from({ length: m }, (_, j) => [(j - m / 2) * r0 * 1.1, (rnd() - 0.5) * r0, r0 + rnd() * (r1 - r0)]); for (const [rgb, oy, rk] of [[sh, r0 * 0.6, 1], [rgb0, 0, 0.85]]) for (const [dx, dy, rr] of ps) { const r = rr * rk; at(x + dx, y + dy + oy, (g) => { const q = g.createRadialGradient(0, 0, 0, 0, 0, r); q.addColorStop(0, `rgba(${rgb},${a})`); q.addColorStop(0.7, `rgba(${rgb},${a * 0.85})`); q.addColorStop(1, `rgba(${rgb},0)`); g.fillStyle = q; g.fillRect(-r, -r, r * 2, r * 2); }); } } };   // もくもくした雲のかたまり
    const layer = (canvas, y, tile, opacity, order) => {
      const tex = new THREE.CanvasTexture(canvas); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(260 / tile, 260 / tile); if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      const geo = new THREE.PlaneGeometry(260, 260); geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, color: clouds && opacity < 1 ? 0xb4bccc : 0xffffff, transparent: opacity < 1, opacity, fog: !clouds, depthWrite: opacity >= 1 })); m.position.y = y; m.renderOrder = order; m.frustumCulled = false; return m;
    };
    if (clouds) return [
      layer(paint('#2f68b8', (at) => { puff(at, 12, '86,140,206', 0.6, 24, 60); bank(at, 9, '128,168,216', 0.75, 10, 22); }), -7, 40, 1, -3),
      layer(paint(null, (at) => { bank(at, 7, '206,218,238', 0.85, 6, 15); }), -3.2, 30, 0.9, -2),
    ];
    if (abyss) return [layer(paint('#0a0206', (at) => {   // 第87版: 奈落。紅い渦の雲と火の粉
      puff(at, 9, '110,14,40', 0.4, 26, 66); puff(at, 7, '60,8,48', 0.45, 24, 60); puff(at, 4, '220,50,60', 0.2, 14, 40);
      for (let i = 0; i < 150; i++) { const b = rnd(); at(Math.floor(rnd() * S), Math.floor(rnd() * S), (g) => { g.fillStyle = b > 0.85 ? '#ffb0a0' : 'rgba(255,80,100,0.5)'; g.fillRect(0, 0, b > 0.95 ? 2 : 1, 1); }); }
    }), -5, 24, 1, -3)];
    return [layer(paint('#05040f', (at) => {
      puff(at, 9, '70,40,130', 0.35, 26, 66); puff(at, 6, '30,60,140', 0.35, 24, 60); puff(at, 4, '150,50,120', 0.22, 16, 44);
      for (let i = 0; i < 260; i++) { const b = rnd(), s = b > 0.95 ? 2 : 1; at(Math.floor(rnd() * S), Math.floor(rnd() * S), (g) => { g.fillStyle = b > 0.8 ? '#ffffff' : b > 0.5 ? 'rgba(200,200,255,0.7)' : 'rgba(160,160,230,0.4)'; g.fillRect(0, 0, s, s); }); }
    }), -5, 24, 1, -3)];
  }

  function build(api, key) {
    const th = THEMES[key];
    const { world, map, T, toWorld, SC, trailPaths } = api;
    const W = map.w, Hh = map.h, M = 4, TW = W + M * 2, TH = Hh + M * 2;
    const big = W * Hh > 2500, CH = 20;
    const isles = map.shape === 'isles', stars = map.shape === 'stars', abyss = map.shape === 'void', maze = map.shape === 'maze', sky = isles || stars || abyss;   // 第85版: 床のない所が空の区域
    const tileAt = (x, y) => (x < 0 || y < 0 || x >= W || y >= Hh) ? (sky ? T.WATER : T.WALL) : map.tiles[y * W + x];
    const passable = (t) => t !== T.WALL && t !== T.WATER;
    const seed = map.tiles.reduce((a, v, i) => (a + v * (i % 89)) % 100000, 23);
    const r = SC.rng(seed);
    const trails = trailPaths(map);
    const onPath = new Set();
    for (const tp of trails) for (const p of tp) onPath.add(p.y * W + p.x);
    const isPath = (tx, ty) => tx >= 0 && ty >= 0 && tx < W && ty < Hh && onPath.has(ty * W + tx);
    const depth = new Uint8Array(TW * TH).fill(255);
    {
      const q = [];
      for (let ty = -M; ty < Hh + M; ty++) for (let tx = -M; tx < W + M; tx++) if (tileAt(tx, ty) !== T.WALL) { const i = (ty + M) * TW + tx + M; depth[i] = 0; q.push(i); }
      for (let k = 0; k < q.length; k++) {
        const i = q[k], x = i % TW, y = (i / TW) | 0;
        if (depth[i] >= 6) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= TW || ny >= TH) continue; const j = ny * TW + nx; if (depth[j] === 255) { depth[j] = depth[i] + 1; q.push(j); } }
      }
    }
    const depthAt = (tx, ty) => (tx < -M || ty < -M || tx >= W + M || ty >= Hh + M) ? 9 : depth[(ty + M) * TW + tx + M];
    const H_WALL = [0, 1.0, 1.7, 2.3];
    // 第80版: 段（map.lv）と坂（map.ramp）。壁は、まわりの床でいちばん高い段の上に立てる
    const LVH = (E && E.LV_H) || 0.5;
    const inMap = (x, y) => x >= 0 && y >= 0 && x < W && y < Hh;
    const lvAt = (x, y) => (map.lv && inMap(x, y) ? map.lv[y * W + x] : 0);
    const wallBase = (tx, ty) => { if (!map.lv) return 0; let b = lvAt(tx, ty); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (tileAt(tx + dx, ty + dy) !== T.WALL) b = Math.max(b, lvAt(tx + dx, ty + dy)); return b * LVH; };
    const dim = !!map.shape && map.shape !== 'elde', dusk = map.shape === 'garm', lava = !!th.liquidMat.lava, sunken = map.shape === 'sunken', mine = map.shape === 'mine';   // 第82版: 谷（夕暮れ）と運河の廃都も。谷は明るいので、線と段の明るさは控えめ
    const DEEP = { necro: 0x06120f, frost: 0x030a16, garm: 0x2c5a52, nox: 0x14546e, sunken: 0x0c3a86 }, DEEP_GLOW = { garm: 0x0e2826, nox: 0x063048, sunken: 0x041c48 };   // 第82版: 谷は緑に濁った川、廃都は青い運河（床と色を分ける）
    //   // 第81版: 夜の区域は、段の境目・水ぎわ・坂が見えるように
    const isProp = (x, y) => !!(map.prop && inMap(x, y) && map.prop[y * W + x]);   // 第81版: 低い置き物（墓石・氷の柱）
    const isFord = (x, y) => !!(map.ford && inMap(x, y) && map.ford[y * W + x]), isHouse = (x, y) => !!(map.house && inMap(x, y) && map.house[y * W + x]);   // 第82版: 浅瀬・家
    const isIce = (x, y) => !!(map.ice && inMap(x, y) && map.ice[y * W + x]);
    const isLedge = (x, y) => !!(map.ledge && inMap(x, y) && map.ledge.tiles.includes(y * W + x));   // 第116版: 登れる崖
    const heightOf = (tx, ty) => { const t = tileAt(tx, ty); if (isLedge(tx, ty)) return map.ledge.lv * LVH + E.LEDGE.H; if (isProp(tx, ty)) return (sky ? 0 : 0.03) + lvAt(tx, ty) * LVH; if (isHouse(tx, ty)) return 1.15 + lvAt(tx, ty) * LVH; if (t === T.WALL) return (map.shape === 'mine' ? [0, 0.8, 1.05, 1.3] : maze ? [0, 0.95, 1.05, 1.4] : H_WALL)[Math.min(3, depthAt(tx, ty))] + wallBase(tx, ty); if (t === T.WATER) return sky ? -3 : (dim ? -0.34 : -0.18) + lvAt(tx, ty) * LVH; return (t === T.HIGH ? 0.5 : 0) + lvAt(tx, ty) * LVH; };
    // 坂のマスの四すみの高さ [x0z0, x1z0, x0z1, x1z1]（上る向きの側が 1 段上）
    const cornerH = (tx, ty) => {
      if (!map.ramp || !inMap(tx, ty)) return null;
      const d = E.rampDir(map.ramp[ty * W + tx]); if (!d) return null;
      const lo = heightOf(tx, ty), hi = lo + LVH;
      return [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([cx, cz]) => (cx * d[0] + cz * d[1] > 0 ? hi : lo));
    };
    const stairOf = (tx, ty) => (map.ramp && inMap(tx, ty) && (mine || map.ramp[ty * W + tx] > 4) ? E.rampDir(map.ramp[ty * W + tx]) : null);   // 第81版: 石の階段
    const isRamp = (tx, ty) => !!(map.ramp && inMap(tx, ty) && map.ramp[ty * W + tx]);
    const nearWall = (tx, ty) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => tileAt(tx + dx, ty + dy) === T.WALL);
    const SIDE4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const shardAt = (x, y) => (map.shard && inMap(x, y) ? map.shard[y * W + x] : 0);
    const SHARD = [null, [0.7, 2.6, 0.5], [0.8, 1.7, 1.4], [1.4, 2.9, 3.8], [2.6, 1.7, 0.55], [1.15, 0.95, 3.0], [2.9, 0.65, 0.28], [0.4, 2.4, 2.2], [2.3, 2.9, 2.8], [0.7, 1.15, 3.4]];   // 第87版: 世界のかけらの色（緑・骨・氷・獣・影・溶岩・海・空・星）
    const SHARD_DECO = [null, 'pine', 'grave', 'ice', 'bone', 'column', 'obsidian', 'column', 'tree', 'ice'];
    const topCell = (tx, ty, t) => {
      if (stairOf(tx, ty)) return CELL.slab;
      if (isles && isFord(tx, ty)) return CELL.slab;   // 白い石の橋
      if (stars && isFord(tx, ty)) return CELL.path;
      if (shardAt(tx, ty)) return CELL.slab;
      if (abyss && isFord(tx, ty)) return CELL.path;
      if (maze && t === T.WALL && !isProp(tx, ty)) return depthAt(tx, ty) <= 2 && h2(tx, ty, 1) < 0.2 ? CELL.top1 : CELL.top2;   // 壁の上は黒い土（床の石と見分ける）
      if (isProp(tx, ty)) return mine || sunken || sky || maze ? CELL.floor : CELL.floor2;
      if (map.shape === 'frost' && isRamp(tx, ty)) return CELL.top1;   // 氷の国の坂は雪の面
      if (isIce(tx, ty)) return CELL.liquid;
      if (isFord(tx, ty)) return sunken ? CELL.floor2 : CELL.path;
      if (t === T.WALL && map.brick && depthAt(tx, ty) <= 1 && inMap(tx, ty)) return CELL.slab;
      if (t === T.WALL) return depthAt(tx, ty) <= 1 ? (h2(tx, ty, 1) < 0.55 ? CELL.top2 : CELL.top1) : CELL.top1;
      if (t === T.WATER) return CELL.liquid;
      if (t === T.HIGH) return CELL.slab;
      if (map.road) return map.road[ty * W + tx] || isRamp(tx, ty) ? CELL.path : CELL.floor;   // 第89版: 大地図は大通りだけ石畳
      if (isPath(tx, ty) || isRamp(tx, ty)) return CELL.path;
      if (isles) return map.boss === 'sanctum' && lvAt(tx, ty) && tx > 13 && tx < 35 ? CELL.slab : CELL.floor;   // 大神殿は白い石の床
      if (stars && map.boss && Math.abs(tx - map.exit.x) < 6 && Math.abs(ty - map.exit.y) < 6 && Math.abs((tx - map.exit.x) * (ty - map.exit.y)) <= 2) return CELL.path;   // ボスの足もとの星の紋章
      if (stars) return (Math.floor(Math.hypot(tx - W / 2, ty - Hh / 2)) % 3) ? CELL.floor : CELL.floor2;   // 輪のもよう
      if (maze || abyss) return Math.max(Math.abs(tx - (map.bossAt || map.exit).x), Math.abs(ty - (map.bossAt || map.exit).y)) === (map.boss ? 3 : 2) || h2(tx >> 1, ty >> 1, 5) < 0.16 ? CELL.floor2 : CELL.floor;   // 第87版: 紅く光る割れ目
      if (mine || sunken) return CELL.floor;   // 第83版: 坑道は灰の地面だけ（溶岩の岸は lvShade でこがす）。遺跡の砂の色は浅瀬だけに使う
      return nearWall(tx, ty) && h2(tx, ty, 2) < 0.5 ? CELL.floor2 : h2(tx, ty, 3) < 0.15 ? CELL.floor2 : CELL.floor;
    };
    const sideCell = (tx, ty, t) => {
      if (sunken && isFord(tx, ty)) return CELL.floor2;
      if (isles && isFord(tx, ty)) return CELL.wall;
      if (map.brick && (t !== T.WALL || depthAt(tx, ty) <= 1)) return CELL.wall;
      if (t === T.WALL) return depthAt(tx, ty) >= 2 ? CELL.cliff : (h2(tx, ty, 4) < 0.45 ? CELL.wall : CELL.cliff);
      if (t === T.HIGH) return CELL.wall;
      return CELL.cliff;
    };
    const nox = map.shape === 'nox';
    const lvS = (x, y) => (map.cliffs ? lvAt(x, y) / 8 : lvAt(x, y));      // 第116版: 協力の階は段が高いので、明るさの差をおさえる
    const lvShade = isles ? (tx, ty) => 0.8 + (isFord(tx, ty) || isRamp(tx, ty) ? 0.12 : 0.17) * lvS(tx, ty) : mine ? (tx, ty) => (tileAt(tx, ty) === T.WATER ? 1.8 : (0.95 + 0.5 * lvS(tx, ty)) * (SIDE4.some(([dx, dy]) => tileAt(tx + dx, ty + dy) === T.WATER) ? 0.72 : 1)) : dim ? (tx, ty) => (nox ? 1.35 : maze || abyss ? 1.5 : map.region ? 2.1 : 1) * (tileAt(tx, ty) === T.WATER ? (lava || maze ? 1.8 : dusk || nox || sunken ? 0.7 : 0.2) : isFord(tx, ty) ? (lava ? 1.3 : sunken ? 1.25 : 1.8) : isIce(tx, ty) ? 1.7 : isRamp(tx, ty) ? (dusk ? 1.45 : 1.9) : 1 + (dusk ? 0.16 : maze || abyss ? 0.22 : 0.35) * lvS(tx, ty)) : null, edgeTrim = dim ? { cell: CELL.slab, k: isles ? 1.25 : dusk ? 1.7 : mine ? 3.4 : 2.6, e: mine ? 0.14 : 0.09 } : null;
    const atlas = paintAtlas(key);
    const terrainMat = new THREE.MeshPhongMaterial({ map: atlas.map, normalMap: atlas.normal, normalScale: new THREE.Vector2(0.6, 0.6), vertexColors: true, shininess: 26, specular: 0x1c2638 });
    if (atlas.emissive) { terrainMat.emissiveMap = atlas.emissive; terrainMat.emissive = new THREE.Color(0xffffff); terrainMat.emissiveIntensity = 0.9; }
    const blocks = FN().buildBlocks({ W, Hh, M, TW, TH, T, tileAt, heightOf, depthAt, isPath, map, toWorld, r, topCell, sideCell, cornerH, stairOf, stepH: LVH, lvShade, edgeTrim, propFloor: map.region ? isProp : null, wallTrim: maze || !!map.region, wallTop: maze ? 3 : map.region ? 1.5 : 0, wallK: mine ? 1.9 : map.region ? 2.2 : 1, footShade: mine ? 0.42 : isles ? 0.22 : 0, stairNose: isles ? 1.35 : stars || abyss || maze ? 1.7 : 0, tint: map.shard ? (tx, ty) => SHARD[shardAt(tx, ty)] : null, hang: sky ? (tx, ty, vx, vy) => lvAt(tx, ty) * LVH - (isFord(tx, ty) || isRamp(tx, ty) ? 0.3 : stars ? 0.6 : 0.55 + lvAt(tx, ty) * 0.35 + h2(vx, vy, 9) * h2(vx, vy, 9) * 1.5) : null, material: terrainMat });
    const terrainMesh = blocks.mesh, terrainCols = blocks.cols;
    world.scene.add(terrainMesh);
    const skyPlane = sky ? makeSky(isles, abyss) : null;
    if (skyPlane) for (const m of skyPlane) world.scene.add(m);

    // ---------- 置くもの ----------
    const lists = {};            // 'kind|かたまり' → [item]
    const lights = [];
    let startLit = false;
    const put = (kind, tx, ty, it) => {
      it.tile = (tx >= 0 && ty >= 0 && tx < W && ty < Hh) ? ty * W + tx : -1;
      const k = big ? kind + '|' + Math.floor((tx + M) / CH) + '_' + Math.floor((ty + M) / CH) : kind + '|';
      (lists[k] = lists[k] || []).push(it);
      return it;
    };
    const SIDE = [[0, 1], [0, -1], [1, 0], [-1, 0]];
    const pickDeco = () => { let k = r(), s = 0; for (const [name, w] of th.deco) { s += w; if (k < s) return name; } return th.deco[th.deco.length - 1][0]; };
    const glowN = th.glow.n;
    const LMAX = big ? 40 : 12, LGAP = big ? 7 : 5.5;
    // 第81版: 坂と階段の上り口の両わきに、灯りを 1 対（夜の区域の「上れる所」の印）
    const gateLamp = new Set();
    if (dim) for (let i = 0; i < W * Hh; i++) {
      const d = E.rampDir(map.ramp[i]); if (!d) continue;
      for (const s of [-1, 1]) {
        const x = i % W + d[1] * s, y = ((i / W) | 0) + d[0] * s, j = y * W + x;
        if (!inMap(x, y) || map.tiles[j] !== T.FLOOR || map.ramp[j] || isIce(x, y) || map.lv[j] !== map.lv[i] || gateLamp.has(j)) continue;
        gateLamp.add(j);
        const p = toWorld(x, y, map), hy = heightOf(x, y), lx = p.x + d[0] * 0.2 + d[1] * s * 0.1, lz = p.z + d[1] * 0.2 + d[0] * s * 0.1;
        put('lamp', x, y, { x: lx, z: lz, y: hy, s: 0.8, ry: 0 });
        lights.push({ tx: x, ty: y, x: lx, y: hy + LAMP_Y[th.lamp.kind] * 0.8, z: lz, tile: j, power: th.lamp.power, kind: 'lamp', gate: true });
      }
    }
    for (const [x0, y0, x1, y1] of map.houses || []) { const a = toWorld(x0, y0, map), b = toWorld(x1, y1, map), sx = x1 - x0 + 1.24, sz = y1 - y0 + 1.24; put('roof', (x0 + x1) >> 1, (y0 + y1) >> 1, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, y: heightOf(x0, y0), sx, sz, sy: 0.5 + Math.min(sx, sz) * 0.16 }); }
    for (const m of map.marks || []) { const p = toWorld(m.x, m.y, map), hy = lvAt(m.x, m.y) * LVH; put(m.kind, m.x, m.y, { x: p.x, z: p.z, y: hy, s: m.s, ry: m.ry }); if (m.kind === 'belfry' || m.kind === 'fountain' || m.kind === 'dragon' || m.kind === 'gatehouse') lights.push({ x: p.x, y: hy + (m.kind === 'fountain' ? 1.2 : 2.4), z: p.z + 1.5, tile: m.y * W + m.x, power: 1.6, kind: 'glow' }); }   // 第89版: 大地図の目印
    const lampCount = () => lights.filter(l => l.kind === 'lamp' && !l.gate).length;
    for (let ty = -M; ty < Hh + M; ty++) for (let tx = -M; tx < W + M; tx++) {
      const t = tileAt(tx, ty), p = toWorld(tx, ty, map);
      const jx = (r() - 0.5) * 0.45, jz = (r() - 0.5) * 0.45;
      if (map.seat && ty === map.seat.y && Math.abs(tx - map.seat.x) <= 1) { if (tx === map.seat.x) put('seat', tx, ty, { x: p.x, z: p.z, y: heightOf(tx, ty), s: 1, ry: 0 }); continue; }
      if (isProp(tx, ty) && map.prop[ty * W + tx] === 2) continue;   // 第89版: 大地図の目印の足もと（形は下でまとめて置く）
      if (isProp(tx, ty)) { const kind = abyss ? 'column' : th.deco[0][0]; put(kind, tx, ty, { x: p.x, z: p.z, y: heightOf(tx, ty), s: (0.95 + r() * 0.3) * (sunken && map.boss && lvAt(tx, ty) >= 2 || abyss ? 1.7 : 1), ry: kind === 'grave' ? Math.PI / 4 + (r() - 0.5) * 0.3 : r() * 6.3 }); continue; }
      if (isHouse(tx, ty)) {   // 第82版: 家の壁に窓（ところどころ灯りがつく）と戸口
        for (const [dx, dy] of SIDE) {
          if (!passable(tileAt(tx + dx, ty + dy))) continue;
          const k = r(), kind = k < 0.2 ? 'door' : k < 0.42 ? 'windowLit' : k < 0.8 ? 'window' : null; if (!kind) continue;
          put(kind, tx, ty, { x: p.x + dx * 0.51, z: p.z + dy * 0.51, y: lvAt(tx, ty) * LVH + (kind === 'door' ? 0.36 : 0.66), ry: Math.atan2(dx, dy) });
        }
        continue;
      }
      if (isLedge(tx, ty)) continue;
      if (map.noDeco && t !== T.WATER && inMap(tx, ty) && map.noDeco[ty * W + tx]) continue;      // 第118版: 石板・扉・近道のまわりには置かない
      if (t === T.WALL) {
        const wy = heightOf(tx, ty), dep = depthAt(tx, ty);
        const open = SIDE.filter(([dx, dy]) => passable(tileAt(tx + dx, ty + dy)));
        const k = r();
        if (open.length) {
          if (k < 0.12 * glowN) put('glow', tx, ty, { x: p.x - open[0][0] * 0.18 + jx * 0.4, z: p.z - open[0][1] * 0.18 + jz * 0.4, y: wy, s: 0.9 + r() * 0.5, ry: r() * 6.3, v: Math.floor(r() * 3) });
          else if (k < 0.12 * glowN + th.decoRate * 0.6) { const d = pickDeco(); put(d, tx, ty, { x: p.x + jx, z: p.z + jz, y: wy, s: (d === 'tree' || d === 'pine' ? 1.05 : 0.8) + r() * 0.5, ry: d === 'grave' || d === 'column' ? Math.floor(r() * 4) * Math.PI / 2 + (r() - 0.5) * 0.3 : r() * 6.3 }); }
        } else if (dep <= 3) {
          if (k < 0.08 * glowN) { const it = put('glowBig', tx, ty, { x: p.x + jx, z: p.z + jz, y: wy, s: 1.7 + r() * 0.9, ry: r() * 6.3, v: Math.floor(r() * 3) }); if (lights.length < LMAX * 2) lights.push({ x: it.x, y: wy + 1.0, z: it.z, tile: it.tile, power: 1.5, kind: 'glow' }); }
          else if (k < 0.08 * glowN + th.decoRate) { const d = pickDeco(); put(d, tx, ty, { x: p.x + jx, z: p.z + jz, y: wy, s: (d === 'tree' || d === 'pine' ? 1.2 : 1.0) + r() * 0.7, ry: d === 'grave' || d === 'column' ? Math.floor(r() * 4) * Math.PI / 2 : r() * 6.3 }); }
        } else if (k < (big ? 0.04 : 0.08) * (th.deco[0][0] === 'tree' || th.deco[0][0] === 'pine' ? 3 : 1)) { const d = pickDeco(); put(d, tx, ty, { x: p.x + jx, z: p.z + jz, y: wy, s: 1.2 + r() * 0.8, ry: r() * 6.3 }); }
        continue;
      }
      if (t === T.WATER && sky) continue;
      if (t === T.WATER) { put(dim && !lava && !maze ? 'deep' : 'liquid', tx, ty, { x: p.x, z: p.z, y: (sunken ? -0.06 : dim ? -0.26 : -0.05) + lvAt(tx, ty) * LVH }); continue; }
      if (isIce(tx, ty)) { put('liquid', tx, ty, { x: p.x, z: p.z, y: heightOf(tx, ty) + 0.012 }); continue; }   // 凍った湖: 氷の面に光をのせる
      if (sunken && isFord(tx, ty)) { put('liquid', tx, ty, { x: p.x, z: p.z, y: heightOf(tx, ty) + 0.03 }); continue; }   // 第83版: 浅瀬は、砂の上にうすい水
      const y = heightOf(tx, ty) + (isRamp(tx, ty) ? LVH / 2 : 0);
      if (isRamp(tx, ty)) continue;   // 第80版: 坂の上には何も置かない
      if (t === T.BUSH) { for (let i = 0; i < 3; i++) put('bush', tx, ty, { x: p.x + (r() - 0.5) * 0.7, z: p.z + (r() - 0.5) * 0.7, y, s: 1.0 + r() * 0.4, ry: r() * 6.3, tint: 1.0 + r() * 0.2 }); continue; }
      if (map.road ? map.road[ty * W + tx] && r() < 0.8 : isPath(tx, ty) || sky && isFord(tx, ty)) continue;
      if (shardAt(tx, ty) && r() < 0.42 && SIDE.some(([dx, dy]) => tileAt(tx + dx, ty + dy) === T.WATER)) { put(SHARD_DECO[shardAt(tx, ty)], tx, ty, { x: p.x, z: p.z, y, s: 0.8 + r() * 0.4, ry: r() * 6.3 }); continue; }
      const nW = SIDE.filter(([dx, dy]) => { const q = tileAt(tx + dx, ty + dy); return q === T.WALL || sky && q === T.WATER; }).length;
      const nearStart = !startLit && Math.hypot(tx - map.start.x, ty - map.start.y) < 4.5;
      if (nW >= 1 && !(sky && [-2, -1, 0, 1, 2].some(a => [-2, -1, 0, 1, 2].some(b => isProp(tx + a, ty + b)))) && lampCount() < LMAX && (nearStart || r() < 0.14) && lights.every(l => l.kind !== 'lamp' || Math.hypot(l.tx - tx, l.ty - ty) > LGAP)) {
        if (nearStart) startLit = true;
        const it = put('lamp', tx, ty, { x: p.x + jx * 0.4, z: p.z + jz * 0.4, y, s: 1, ry: Math.floor(r() * 4) * Math.PI / 2 });
        lights.push({ tx, ty, x: it.x, y: y + LAMP_Y[th.lamp.kind], z: it.z, tile: it.tile, power: th.lamp.power, kind: 'lamp' });
        continue;
      }
      if (gateLamp.has(ty * W + tx)) continue;
      const k = r();
      if (nW >= 1 && k < 0.05 * glowN) put('glow', tx, ty, { x: p.x + jx, z: p.z + jz, y, s: 0.6 + r() * 0.35, ry: r() * 6.3, v: Math.floor(r() * 3) });
      else if (nW >= 1 && k < 0.05 * glowN + (sky ? 0.02 : 0.05)) { const d = pickDeco(); put(d, tx, ty, { x: p.x + jx, z: p.z + jz, y, s: (d === 'tree' || d === 'pine' ? 0.8 : 0.55) + r() * 0.3, ry: r() * 6.3 }); }
      else if (k < 0.13) put('rock', tx, ty, { x: p.x + jx, z: p.z + jz, y, s: 0.45 + r() * 0.3, ry: r() * 6.3 });
      if (th.tuft && r() < th.tuftRate) put('tuft', tx, ty, { x: p.x + (r() - 0.5) * 0.9, z: p.z + (r() - 0.5) * 0.9, y, s: 0.7 + r() * 0.3, ry: r() * 6.3, tint: 0.95 + r() * 0.2 });
    }

    // ---------- 形ごとにまとめて描く（まだ見ていない場所は field.js の updateFog が暗くする） ----------
    const tileIndex = new Array(W * Hh);
    const DARK = new THREE.Color(0.3, 0.32, 0.4);
    const groups = {};
    const groupOf = (ck) => {
      if (!groups[ck]) { const g = new THREE.Group(); const [cx, cy] = ck ? ck.split('_').map(Number) : [0, 0]; g.userData.cx = (cx + 0.5) * CH - M - W / 2; g.userData.cz = (cy + 0.5) * CH - M - Hh / 2; groups[ck] = g; world.scene.add(g); }
      return groups[ck];
    };
    const register = (mesh, list, ck) => {
      mesh.frustumCulled = false;
      list.forEach((it, i) => { const b = it.tint == null ? 1 : it.tint; if (it.tile >= 0) (tileIndex[it.tile] = tileIndex[it.tile] || []).push({ mesh, index: i, base: b }); else mesh.setColorAt(i, DARK.clone().multiplyScalar(b)); });
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      groupOf(ck).add(mesh);
    };
    const d = new THREE.Object3D();
    const instanced = (geo, mat, list, place) => {
      const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
      m.count = list.length;
      list.forEach((it, i) => { d.position.set(it.x, it.y, it.z); d.rotation.set(0, it.ry || 0, 0); d.scale.setScalar(it.s || 1); if (place) place(d, it); d.updateMatrix(); m.setMatrixAt(i, d.matrix); m.setColorAt(i, new THREE.Color(1, 1, 1)); });
      m.instanceMatrix.needsUpdate = true;
      return m;
    };
    const G = th.glow;
    const glowMat = new THREE.MeshPhongMaterial({ color: G.color, emissive: G.emissive, emissiveIntensity: 1.0, specular: 0xffffff, shininess: 110, transparent: true, opacity: 0.86, flatShading: true });
    const rimMat = new THREE.MeshBasicMaterial({ color: G.rim, side: THREE.BackSide, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
    const stemMat = new THREE.MeshLambertMaterial({ color: 0xb8b4a8, flatShading: true });
    const glowGeos = G.shape === 'mushroom' ? [mushroomGeo(11), mushroomGeo(29), mushroomGeo(47)] : [clusterGeo(11), clusterGeo(29), clusterGeo(47)];
    // 第90版: 大地図では、英雄（と近くの見えている敵）の手前に来た大きな物を、網目状に抜いて姿が見えるようにする
    const SEE_N = 10, see = map.region ? { uSee: { value: Array.from({ length: SEE_N }, () => new THREE.Vector4(0, 0, -1, 1)) }, uSeeAsp: { value: 1 } } : null;
    const seeThrough = (mat) => {
      if (!see) return mat;
      for (const m of [].concat(mat)) {
        const prev = m.onBeforeCompile;
        m.onBeforeCompile = function (sh, rd) {
          if (prev) prev.call(this, sh, rd);
          Object.assign(sh.uniforms, see);
          sh.vertexShader = 'varying vec4 vSeeClip;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vSeeClip = gl_Position;');
          sh.fragmentShader = ['varying vec4 vSeeClip;', 'uniform vec4 uSee[' + SEE_N + '];', 'uniform float uSeeAsp;', ''].join('\n') + sh.fragmentShader.replace('void main() {', [
            'void main() {',
            '  { float hid = 0.0; vec2 q = vSeeClip.xy / vSeeClip.w;',            // uSee: 画面の x・y、奥行き、まるの半径
            '    for (int i = 0; i < ' + SEE_N + '; i++) { vec4 s = uSee[i]; if (vSeeClip.w > s.z - 0.5) continue; vec2 e = (q - s.xy) * vec2(uSeeAsp, 0.85) / s.w; hid = max(hid, 1.0 - smoothstep(0.65, 1.0, length(e))); }',
            '    vec2 c = mod(floor(gl_FragCoord.xy), 2.0); float b = c.x < 0.5 ? (c.y < 0.5 ? 0.0 : 0.5) : (c.y < 0.5 ? 0.75 : 0.25);',
            '    if (hid * 0.72 > b) discard; }'].join('\n'));
        };
        m.customProgramCacheKey = () => 'see90' + (prev ? prev.toString().length : 0);
      }
      return mat;
    };
    const decoMats = {};
    const decoMat = (shape) => {
      if (decoMats[shape]) return decoMats[shape];
      const c = (th.decoColor && th.decoColor[shape]) || null;
      let m;
      if (shape === 'ice') m = new THREE.MeshPhongMaterial({ color: c || 0x5e8cb4, emissive: new THREE.Color(c || 0x5e8cb4).multiplyScalar(0.18), specular: 0xaad8ff, shininess: 60, flatShading: true });
      else if (shape === 'obsidian') m = new THREE.MeshPhongMaterial({ color: c || 0x1a1620, specular: 0x8a7aa0, shininess: 90, flatShading: true });
      else if (shape === 'stalag') m = new THREE.MeshLambertMaterial({ color: c || 0x5a5048, flatShading: true });
      else if (shape === 'pine') m = [new THREE.MeshLambertMaterial({ color: 0x4a3626, flatShading: true }), SC.windify(new THREE.MeshLambertMaterial({ color: 0x2c4a30, flatShading: true }), 0.05, 0.7)];
      else if (shape === 'tree') m = [new THREE.MeshLambertMaterial({ color: 0x4e3a28, flatShading: true }), SC.windify(new THREE.MeshLambertMaterial({ color: 0x3c6030, flatShading: true }), 0.06, 0.6)];
      else if (shape === 'deadtree') m = new THREE.MeshLambertMaterial({ color: c || 0x3a3036, flatShading: true });
      else if (shape === 'bone') m = new THREE.MeshLambertMaterial({ color: c || 0xcfc6ae, flatShading: true });
      else if (shape === 'grave') m = new THREE.MeshLambertMaterial({ color: c || 0x6a6874, flatShading: true });
      else if (MARKS[shape]) m = [new THREE.MeshLambertMaterial({ color: shape === 'ribs' ? 0x6e6858 : shape === 'dragon' ? 0x8a8370 : shape === 'stakes' || shape === 'bonfire' ? 0x4a3a2c : 0x3a3d48, flatShading: true }), new THREE.MeshBasicMaterial({ color: shape === 'bonfire' ? new THREE.Color(0xff7a28) : shape === 'descent' ? new THREE.Color(0x4a2a90) : new THREE.Color(th.glow.color).multiplyScalar(0.42) })];
      else if (shape === 'seat') m = [new THREE.MeshLambertMaterial({ color: 0x6a5c5e, flatShading: true }), new THREE.MeshBasicMaterial({ color: 0xc01c24 })];
      else if (shape === 'column') m = new THREE.MeshLambertMaterial({ color: c || 0x5a5664, flatShading: true });
      else m = new THREE.MeshLambertMaterial({ color: th.rock, flatShading: true });
      return (decoMats[shape] = seeThrough(m));
    };
    const lampBase = new THREE.MeshLambertMaterial({ color: th.lamp.kind === 'post' ? 0x3a2e26 : 0x4a556e, flatShading: true });
    const lampGlow = new THREE.MeshBasicMaterial({ color: th.lamp.color });
    const liquidMat = new THREE.MeshPhongMaterial({ color: th.liquidMat.color, transparent: true, opacity: th.liquidMat.opacity, shininess: th.liquidMat.shininess, specular: 0xffffff, depthWrite: false, emissive: th.liquidMat.emissive || 0x000000 });
    const poolTex = radial('pool_' + key, [[0, rgba(G.pool, 0.55)], [0.35, rgba(G.pool.map(v => v * 0.6 | 0), 0.22)], [1, rgba(G.pool.map(v => v * 0.35 | 0), 0)]], 64);
    const lampPoolTex = radial('lpool_' + key, [[0, rgba(new THREE.Color(th.lamp.light).toArray().map(v => v * 255 | 0), 0.5)], [0.4, rgba(new THREE.Color(th.lamp.light).toArray().map(v => v * 150 | 0), 0.18)], [1, 'rgba(0,0,0,0)']], 64);
    const poolGeo = new THREE.PlaneGeometry(1, 1); poolGeo.rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const lampPoolMat = new THREE.MeshBasicMaterial({ map: lampPoolTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const byKind = {};
    for (const [fullKey, list] of Object.entries(lists)) {
      const [kind, ck] = fullKey.split('|');
      (byKind[kind] = byKind[kind] || []).push(...list);
      if (kind === 'glow' || kind === 'glowBig') {
        for (let v = 0; v < 3; v++) {
          const sub = list.filter(it => it.v === v);
          if (!sub.length) continue;
          const core = instanced(glowGeos[v], G.shape === 'mushroom' ? [stemMat, glowMat] : glowMat, sub);
          core.castShadow = true; register(core, sub, ck);
          if (G.shape !== 'mushroom') { const rim = instanced(glowGeos[v], rimMat, sub, (o, it) => o.scale.setScalar((it.s || 1) * 1.07)); rim.renderOrder = 2; register(rim, sub, ck); }
        }
        const pools = list.map(it => ({ x: it.x, z: it.z, y: it.y + 0.02, s: it.s * 2.3, tile: it.tile }));
        const pm = instanced(poolGeo, poolMat, pools); pm.renderOrder = 1; register(pm, pools, ck);
      } else if (kind === 'lamp') {
        const lm = instanced(lampGeo(th.lamp.kind), [lampBase, lampGlow], list); lm.castShadow = true; register(lm, list, ck);
        const pools = list.map(it => ({ x: it.x, z: it.z, y: it.y + 0.02, s: 3.6, tile: it.tile }));
        const pm = instanced(poolGeo, lampPoolMat, pools); pm.renderOrder = 1; register(pm, pools, ck);
      } else if (kind === 'deep') {   // 第81版: 通れない深い水。ほぼ黒く、灯りだけを映す
        const lg = new THREE.PlaneGeometry(1, 1); lg.rotateX(-Math.PI / 2);
        const lm = instanced(lg, new THREE.MeshPhongMaterial({ color: DEEP[map.shape] || 0x030a16, emissive: DEEP_GLOW[map.shape] || 0x000000, transparent: true, opacity: DEEP_GLOW[map.shape] ? 0.72 : 0.82, shininess: 160, specular: sunken ? 0x1c3448 : 0x9fc8d8, depthWrite: false }), list); register(lm, list, ck);
      } else if (kind === 'roof') {   // 第82版: 廃都の家の屋根・窓・戸口
        const rg = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4); rg.rotateY(Math.PI / 4); rg.translate(0, 0.5, 0);
        const rm = instanced(rg, seeThrough(new THREE.MeshLambertMaterial({ color: map.region ? 0x15171d : 0x2a2640, emissive: map.region ? 0x05070a : 0x0a0814, flatShading: true })), list, (o, it) => o.scale.set(it.sx, it.sy, it.sz)); rm.castShadow = true; rm.receiveShadow = true; register(rm, list, ck);
      } else if (kind === 'window' || kind === 'windowLit' || kind === 'door') {
        const wg = kind === 'door' ? new THREE.PlaneGeometry(0.42, 0.72) : new THREE.PlaneGeometry(0.26, 0.36);
        register(instanced(wg, new THREE.MeshBasicMaterial({ color: kind === 'windowLit' ? 0xffc070 : kind === 'door' ? 0x0c0814 : 0x181028 }), list), list, ck);
      } else if (kind === 'liquid') {
        const lg = new THREE.PlaneGeometry(1, 1); lg.rotateX(-Math.PI / 2);
        const lm = instanced(lg, liquidMat, list); lm.receiveShadow = true; register(lm, list, ck);
      } else if (kind === 'tuft' || kind === 'bush') {
        register(SC.tuft(kind === 'tuft' ? th.tuft : th.bushTuft, list), list, ck);
      } else {
        const dm = instanced(decoGeo(kind), decoMat(kind), list); dm.castShadow = true; dm.receiveShadow = true; register(dm, list, ck);
      }
    }
    // 根もとの影（第46版の技法: 接地の影）
    const AO_R = { glow: 0.5, glowBig: 0.5, lamp: 0.5, rock: 0.55, tree: 0.9, pine: 0.8, deadtree: 0.5, grave: 0.45, column: 0.5, stalag: 0.6, ice: 0.5, obsidian: 0.5, bone: 0.6 };
    const aoLists = {};
    for (const [fullKey, list] of Object.entries(lists)) {
      const [kind, ck] = fullKey.split('|');
      if (!AO_R[kind]) continue;
      for (const it of list) (aoLists[ck] = aoLists[ck] || []).push({ x: it.x, z: it.z, y: it.y + 0.015, s: AO_R[kind] * (kind === 'lamp' ? 1 : Math.min(1.6, it.s || 1)), tile: it.tile });
    }
    for (const [ck, list] of Object.entries(aoLists)) register(FN().aoDecals(list), list, ck);

    // ---------- 明かり ----------
    const ambient = [];
    const explored = (tile) => tile < 0 || !api.ex.explored || api.ex.explored[tile] === 1 || api.ex.explored[tile] === true;
    const cam = () => world.cam.target;
    const nearCam = (x, z, R) => { const c = cam(); return Math.abs(x - c.x) < R && Math.abs(z - c.z) < R; };
    const lampRGB = new THREE.Color(th.lamp.light).toArray().map(v => v * 255 | 0);
    const glowTexL = radial('glowL_' + key, [[0, 'rgba(255,255,255,0.9)'], [0.25, rgba(lampRGB, 0.45)], [1, rgba(lampRGB, 0)]], 64);
    const glowTexG = radial('glowG_' + key, [[0, 'rgba(255,255,255,0.8)'], [0.25, rgba(G.pool, 0.4)], [1, rgba(G.pool, 0)]], 64);
    const glows = lights.map((l, i) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: l.kind === 'lamp' ? glowTexL : glowTexG, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      const gs = isles ? 0.7 : l.kind === 'lamp' ? (th.lamp.kind === 'brazier' ? 1.3 : 1.1) : 1.6;
      sp.scale.set(gs, gs, 1); sp.position.set(l.x, l.y + (l.kind === 'lamp' ? 0.05 : -0.2), l.z); sp.renderOrder = 5;
      world.scene.add(sp);
      return { l, i, sp, gs, on: false };
    });
    const pls = [];
    for (let k = 0; k < Math.min(5, lights.length); k++) { const pl = new THREE.PointLight(th.lamp.light, 0, 8, 2); world.scene.add(pl); pls.push(pl); }
    const heroLight = new THREE.PointLight(th.light.hero, th.light.heroI, 10, 1.2);
    world.scene.add(heroLight);
    const flicker = th.lamp.kind === 'brazier' ? 1 : 0;
    let lt = 0, assigned = [];
    const glowCol = new THREE.Color(G.color);
    ambient.push({
      update(dt, tt) {
        lt -= dt;
        if (lt <= 0) {
          lt = 0.4;
          const R = big ? 26 : 30;
          for (const g of glows) { g.on = explored(g.l.tile) && nearCam(g.l.x, g.l.z, R); g.sp.visible = g.on; }
          const c = cam();
          assigned = glows.filter(g => g.on).sort((p, q) => Math.hypot(p.l.x - c.x, p.l.z - c.z) / p.l.power - Math.hypot(q.l.x - c.x, q.l.z - c.z) / q.l.power).slice(0, pls.length);
          pls.forEach((pl, k) => { const g = assigned[k]; if (g) { pl.position.set(g.l.x, g.l.y + 0.3, g.l.z); pl.color.set(g.l.kind === 'lamp' ? th.lamp.light : glowCol); } });
        }
        for (const g of glows) if (g.on) { const f = flicker && g.l.kind === 'lamp' ? Math.sin(tt * 9 + g.i) * 0.1 + Math.sin(tt * 23 + g.i * 3) * 0.05 : Math.sin(tt * 1.7 + g.i * 1.3) * 0.08; const k = g.gs * (1 + f); g.sp.scale.set(k, k, 1); }
        pls.forEach((pl, k) => { const g = assigned[k]; pl.intensity = g ? g.l.power * (1 + (flicker && g.l.kind === 'lamp' ? Math.sin(tt * 9 + g.i) * 0.1 : Math.sin(tt * 1.7 + g.i * 1.3) * 0.06)) : 0; });
        if (api.center) { const p = api.center(), cc = world.cam; heroLight.position.set(p.x + Math.sin(cc.az) * 2.6, 2.6, p.z + Math.cos(cc.az) * 2.6); }
        glowMat.emissiveIntensity = 0.92 + Math.sin(tt * 1.1) * 0.1;
        if (skyPlane) skyPlane.forEach((m, i) => { m.material.map.offset.set(tt * (0.0012 + i * 0.0016), tt * 0.0008); });   // 雲と星がゆっくり流れる
        if (th.liquidMat.lava) liquidMat.emissiveIntensity = 0.85 + Math.sin(tt * 0.9) * 0.15;
      },
      dispose() { if (skyPlane) for (const m of skyPlane) { world.scene.remove(m); m.geometry.dispose(); m.material.map.dispose(); m.material.dispose(); } for (const g of glows) { world.scene.remove(g.sp); g.sp.material.dispose(); } for (const pl of pls) world.scene.remove(pl); world.scene.remove(heroLight); for (const g of Object.values(groups)) world.scene.remove(g); },
    });
    if (big) {   // かたまりごとに、カメラの近くだけ描く
      let gt = 0;
      ambient.push({ update(dt) { gt -= dt; if (gt > 0) return; gt = 0.3; for (const g of Object.values(groups)) g.visible = nearCam(g.userData.cx, g.userData.cz, 26 + CH * 0.75); }, dispose() {} });
    }

    // ---------- 粒（降る・立ちのぼる）と、浮かぶ光の玉 ----------
    const particles = (o, mode) => {
      const N = o.n, pos = new Float32Array(N * 3), seeds = [];
      for (let i = 0; i < N; i++) seeds.push({ x: (r() - 0.5) * 36, z: (r() - 0.5) * 36, y0: r() * 5, sp: (mode === 'fall' ? 0.35 : mode === 'wisp' ? 0.05 : 0.1) + r() * (mode === 'fall' ? 0.3 : 0.15), ph: r() * 6.3, amp: (mode === 'wisp' ? 0.8 : 0.2) + r() * 0.4 });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const m = new THREE.PointsMaterial({ color: o.color, size: o.size, transparent: true, opacity: mode === 'fall' ? 0.75 : 0.85, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
      const pts = new THREE.Points(g, m); pts.frustumCulled = false; world.scene.add(pts);
      ambient.push({
        update(dt, tt) {
          const c = cam();
          const wrap = (v, oo) => oo + ((((v - oo + 18) % 36) + 36) % 36) - 18;
          for (let i = 0; i < N; i++) {
            const s = seeds[i];
            const y = mode === 'fall' ? 5 - ((s.y0 + tt * s.sp) % 5) : mode === 'wisp' ? 0.5 + (s.y0 % 1.6) + Math.sin(tt * 0.8 + s.ph) * 0.3 : (s.y0 + tt * s.sp) % 3;
            pos[i * 3] = wrap(s.x + Math.sin(tt * (mode === 'wisp' ? 0.35 : 0.6) + s.ph) * s.amp + (mode === 'fall' ? tt * 0.12 : 0), c.x);
            pos[i * 3 + 1] = 0.1 + y;
            pos[i * 3 + 2] = wrap(s.z + Math.cos(tt * (mode === 'wisp' ? 0.3 : 0.45) + s.ph) * s.amp, c.z);
          }
          g.attributes.position.needsUpdate = true;
          if (mode === 'wisp') m.opacity = 0.7 + Math.sin(tt * 2.1) * 0.2;
        },
        dispose() { world.scene.remove(pts); g.dispose(); m.dispose(); },
      });
    };
    if (th.fall) particles(th.fall, 'fall');
    if (th.rise) particles(th.rise, 'rise');
    if (th.wisps) particles(th.wisps, 'wisp');

    // ---------- 第46版の技法: 低い所にたまる霧（2 枚の霧の板がカメラについてくる・ゆっくり流れる） ----------
    if (th.mist && !map.cliffs) {      // 協力の階は段が高く、低い霧が膜のように切れて見えるので、出さない
      const mats = [], planes = [];
      for (let i = 0; i < 2; i++) {
        const tx = mistTex().clone(); tx.needsUpdate = true; tx.repeat.set(3, 3); tx.wrapS = tx.wrapT = THREE.RepeatWrapping;
        const mm = new THREE.MeshBasicMaterial({ map: tx, color: new THREE.Color(th.mist.color), transparent: true, opacity: (th.mist.opacity * (dim ? 0.45 : 1)) * (i ? 0.7 : 1), depthWrite: false, fog: false });
        const pg = new THREE.PlaneGeometry(44, 44); pg.rotateX(-Math.PI / 2);
        const pl = new THREE.Mesh(pg, mm); pl.position.y = i ? 0.55 : 0.22; pl.renderOrder = 3;
        world.scene.add(pl); mats.push(mm); planes.push(pl);
      }
      ambient.push({
        update(dt, tt) {
          const c = cam();
          planes.forEach((pl, i) => {
            pl.position.x = c.x; pl.position.z = c.z;
            // 板が動いても霧の模様は地面に止まって見えるよう、カメラの位置だけ模様をずらす（＋ゆっくり流れる）
            pl.material.map.offset.set((c.x / 44) * 3 + tt * (i ? 0.006 : 0.01), (-c.z / 44) * 3 + tt * (i ? 0.004 : 0.003));
          });
        },
        dispose() { for (const pl of planes) { world.scene.remove(pl); pl.geometry.dispose(); pl.material.map.dispose(); pl.material.dispose(); } },
      });
    }
    // ---------- 第46版の技法: 光の筋（上から差す光。カメラの近くの床に置き、ゆっくり明滅する） ----------
    if (th.shafts && th.shafts.n) {
      const floors = [];
      for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) if (passable(tileAt(x, y))) floors.push([x, y]);
      const sun = new THREE.Vector3(...th.light.sunDir).normalize();
      const beams = [];
      for (let i = 0; i < th.shafts.n; i++) {
        const mm = new THREE.MeshBasicMaterial({ map: beamTex(), color: th.shafts.color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
        const bg = new THREE.PlaneGeometry(1.3 + r() * 1.2, 8); bg.translate(0, 4, 0);
        const b = new THREE.Mesh(bg, mm); b.renderOrder = 6;
        world.scene.add(b);
        beams.push({ b, mm, life: 0, age: 1, ph: r() * 6.3 });
      }
      const placeBeam = (bm) => {
        const c = cam();
        const near = floors.filter(([x, y]) => { const p = toWorld(x, y, map); return Math.abs(p.x - c.x) < 11 && Math.abs(p.z - c.z) < 11 && explored(y * W + x); });
        if (!near.length) { bm.b.visible = false; bm.age = bm.life = 1; return; }
        const [x, y] = near[Math.floor(Math.random() * near.length)], p = toWorld(x, y, map);
        bm.b.position.set(p.x, heightOf(x, y), p.z);
        bm.b.visible = true; bm.age = 0; bm.life = 7 + Math.random() * 6;
      };
      ambient.push({
        update(dt, tt) {
          for (const bm of beams) {
            bm.age += dt;
            if (bm.age >= bm.life) placeBeam(bm);
            const k = bm.age / bm.life;
            bm.mm.opacity = th.shafts.opacity * Math.sin(Math.PI * Math.min(1, k)) * (0.8 + 0.2 * Math.sin(tt * 0.7 + bm.ph));
            // 太陽の向きへ傾け、カメラのほうへ向ける
            bm.b.rotation.set(0, world.cam.az, 0);
            bm.b.rotateOnWorldAxis(new THREE.Vector3(Math.cos(world.cam.az), 0, -Math.sin(world.cam.az)), -Math.atan2(Math.hypot(sun.x, sun.z), sun.y) * 0.35);
          }
        },
        dispose() { for (const bm of beams) { world.scene.remove(bm.b); bm.b.geometry.dispose(); bm.mm.dispose(); } },
      });
    }
    // ---------- 第46版の技法: 群れ（鳥・こうもり・魚。まとまる・そろう・離れるの 3 つの決まりで動く） ----------
    if (th.boids && th.boids.n) {
      const B = th.boids, N = B.n;
      const bg = new THREE.BufferGeometry();
      const wing = B.kind === 'fish' ? [0, 0, 0.18, -0.06, 0, -0.08, 0.06, 0, -0.08, 0, 0, 0.18, 0, 0.05, -0.08, 0, -0.05, -0.08] : [0, 0, 0.07, -0.15, 0, -0.04, 0, 0, -0.04, 0, 0, 0.07, 0.15, 0, -0.04, 0, 0, -0.04];
      bg.setAttribute('position', new THREE.Float32BufferAttribute(wing, 3)); bg.computeVertexNormals();
      const bm = new THREE.MeshBasicMaterial({ color: B.color, side: THREE.DoubleSide, fog: true, transparent: true, opacity: B.kind === 'fish' ? 0.7 : 0.8, depthWrite: false });
      const mesh = new THREE.InstancedMesh(bg, bm, N); mesh.frustumCulled = false; world.scene.add(mesh);
      const c0 = cam();
      const agents = [];
      for (let i = 0; i < N; i++) agents.push({ p: new THREE.Vector3(c0.x + (r() - 0.5) * 8, (B.kind === 'fish' ? 2.2 : 4.5) + r() * 1.5, c0.z + (r() - 0.5) * 8), v: new THREE.Vector3(r() - 0.5, 0, r() - 0.5).normalize().multiplyScalar(1.5), ph: r() * 6.3 });
      const tmp = new THREE.Vector3(), coh = new THREE.Vector3(), ali = new THREE.Vector3(), sep = new THREE.Vector3();
      const home = new THREE.Vector3(); let homeT = 0;
      const H0 = B.kind === 'fish' ? 2.4 : 6.5;
      ambient.push({
        update(dt, tt) {
          dt = Math.min(dt, 0.05);
          homeT -= dt;
          if (homeT <= 0) { homeT = 6; const c = cam(); home.set(c.x + (Math.random() - 0.5) * 14, H0, c.z + (Math.random() - 0.5) * 14); }
          for (const a of agents) {
            coh.set(0, 0, 0); ali.set(0, 0, 0); sep.set(0, 0, 0); let n = 0;
            for (const b of agents) {
              if (a === b) continue;
              const dd = a.p.distanceTo(b.p);
              if (dd < 3) { coh.add(b.p); ali.add(b.v); n++; if (dd < 0.7) sep.add(tmp.copy(a.p).sub(b.p).divideScalar(dd * dd + 0.01)); }
            }
            if (n) { coh.divideScalar(n).sub(a.p).multiplyScalar(0.6); ali.divideScalar(n).sub(a.v).multiplyScalar(0.8); }
            a.v.addScaledVector(coh, dt).addScaledVector(ali, dt).addScaledVector(sep, dt * 1.6).addScaledVector(tmp.copy(home).sub(a.p).multiplyScalar(0.12), dt);
            a.v.y *= 0.96;
            const sp = a.v.length(), want = B.kind === 'bat' ? 2.4 : 1.8;
            a.v.multiplyScalar((sp + (want - sp) * dt * 2) / (sp || 1));
            a.p.addScaledVector(a.v, dt);
            d.position.copy(a.p);
            d.lookAt(tmp.copy(a.p).add(a.v));
            const flap = B.kind === 'fish' ? 1 : 0.35 + 0.65 * Math.abs(Math.sin(tt * (B.kind === 'bat' ? 14 : 8) + a.ph));
            d.scale.set(B.kind === 'fish' ? 1 : flap, 1, 1);
            if (B.kind === 'fish') d.rotateY(Math.sin(tt * 9 + a.ph) * 0.25);
            d.updateMatrix();
            mesh.setMatrixAt(agents.indexOf(a), d.matrix);
          }
          mesh.instanceMatrix.needsUpdate = true;
        },
        dispose() { world.scene.remove(mesh); bg.dispose(); bm.dispose(); },
      });
    }

    if (see) {   // 透かす相手（英雄と、英雄の近くの見えている敵）の画面の位置を、毎フレーム渡す
      const v = new THREE.Vector3(), ex = api.ex;
      ambient.push({
        update() {
          const c = world.camera; if (!c || !ex.heroes) return;
          c.updateMatrixWorld(); see.uSeeAsp.value = c.aspect || 1;
          const hs = ex.heroes.filter(u => u.alive);
          const es = ex.enemies.filter(u => u.alive && !u.hidden && ex.explored[Math.round(u.y) * W + Math.round(u.x)] && hs.some(h => Math.abs(h.x - u.x) + Math.abs(h.y - u.y) < 9));
          const list = hs.concat(es);
          for (let i = 0; i < SEE_N; i++) {
            const u = list[i], s = see.uSee.value[i]; if (!u) { s.set(0, 0, -1, 1); continue; }
            const p = toWorld(u.x, u.y, map); v.set(p.x, E.groundH(map, u.x, u.y) + 0.75, p.z).applyMatrix4(c.matrixWorldInverse);
            const depth = -v.z; v.applyMatrix4(c.projectionMatrix); s.set(v.x, v.y, depth, 1.35 * c.projectionMatrix.elements[5] / Math.max(1, depth));
          }
        },
        dispose() {},
      });
    }

    // ---------- 光と霧 ----------
    const Lt = th.light;
    world.setTimeOfDay(key === 'sky' ? 17 : key === 'meadow' || key === 'garm' ? 18 : 22);
    const fog = new THREE.Color(Lt.bg);
    world.scene.background = fog;
    world.scene.fog = new THREE.Fog(fog, Lt.near, Lt.far);
    world.scene.fog.base = { near: Lt.near, far: Lt.far };   // 第82版: 引いたぶんだけ、かすみも遠くへ（field.js の fitFog）
    world.sun.color.set(Lt.sun); world.sun.intensity = Lt.sunI;
    world.hemi.color.set(Lt.hemi); world.hemi.groundColor.set(Lt.hemiG); world.hemi.intensity = Lt.hemiI;
    if (map.region) { world.hemi.color.set(0x7088a8); world.hemi.groundColor.set(0x1c2024); world.hemi.intensity = Lt.hemiI * 1.9; }   // 第90版: 大地図は広く、灯りの間が遠いので、空の明かりを強める
    return { terrainMesh, terrainCols, tileIndex, ambient, theme: th };
  }

  root.FieldStage = { build, THEMES, ZONE_THEME, themeFor: (zone) => ZONE_THEME[zone] || null };
})(window);
