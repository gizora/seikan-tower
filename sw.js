/* 星喚の塔 — オフラインでも遊べるようにファイルを保存しておく */
const CACHE = 'seikan-tower-v120';
const FILES = [
  './', './index.html', './css/style.css',
  './js/lib/three.min.js', './js/lib/Pass.js', './js/lib/CopyShader.js', './js/lib/LuminosityHighPassShader.js', './js/lib/HorizontalTiltShiftShader.js',
  './js/lib/VerticalTiltShiftShader.js', './js/lib/VignetteShader.js', './js/lib/EffectComposer.js', './js/lib/RenderPass.js', './js/lib/ShaderPass.js',
  './js/lib/UnrealBloomPass.js', './js/lib/pixelfx.js',
  './js/story.js', './js/data.js', './js/herogen.js', './js/castles.js', './js/battle.js', './js/weapon_art.js', './js/hero_art.js', './js/enemy_art.js', './js/sprites.js', './js/game.js', './js/sound.js', './sfx/hit.mp3', './sfx/crit.mp3', './sfx/shot.mp3', './sfx/heal.mp3', './sfx/skill.mp3', './sfx/death.mp3', './sfx/quench.mp3', './sfx/bubble.mp3', './sfx/pourL.mp3', './js/slashfx.js', './js/world3d.js', './js/scenery.js', './js/base_art.js', './js/base_map.js', './js/interior.js', './js/dorm.js', './js/smithy.js', './js/alchemy_room.js', './js/storage_room.js', './js/mine_room.js', './img/mineroom/day.webp', './img/mineroom/night.webp', './img/mineroom/pile_day.webp', './img/mineroom/pile_night.webp', './img/mineroom/base_day.webp', './img/mineroom/base_night.webp', './img/mineroom/tub0_day.webp', './img/mineroom/tub0_night.webp', './img/mineroom/tub1_day.webp', './img/mineroom/tub1_night.webp', './img/mineroom/tub2_day.webp', './img/mineroom/tub2_night.webp', './img/mineroom/tub3_day.webp', './img/mineroom/tub3_night.webp', './img/alchroom/day.webp', './img/alchroom/night.webp', './img/alchroom/pot_day.webp', './img/alchroom/pot_night.webp', './img/alchroom/ribs_day.webp', './img/alchroom/ribs_night.webp', './img/alchroom/crys_day.webp', './img/alchroom/crys_night.webp', './img/alchroom/mortar_day.webp', './img/alchroom/mortar_night.webp', './img/alchroom/flask_day.webp', './img/alchroom/flask_night.webp', './img/storeroom/day.webp', './img/storeroom/night.webp', './img/storeroom/box_day.webp', './img/storeroom/box_night.webp', './img/smithy/day.webp', './img/smithy/night.webp', './img/smithy/barrel_day.webp', './img/smithy/barrel_night.webp', './img/smithy/bell0_day.webp', './img/smithy/bell0_night.webp', './img/smithy/bell1_day.webp', './img/smithy/bell1_night.webp', './img/smithy/bell2_day.webp', './img/smithy/bell2_night.webp', './img/dorm/day.webp', './img/dorm/night.webp', './img/dorm/table_day.webp', './img/dorm/table_night.webp', './img/dorm/blanket_day.webp', './img/dorm/blanket_night.webp', './img/base/island.webp', './img/guide/mira_stand.webp', './img/guide/mira_faces.webp', './img/items.webp', './img/skills.webp', './img/diffs.webp', './img/summon_base.webp', './img/summon_gem.webp', './img/base/fac_dorm_1.webp', './img/base/fac_dorm_2.webp', './img/base/fac_dorm_3.webp', './img/base/fac_dorm_4.webp', './img/base/fac_dorm_5.webp', './img/base/fac_gate_1.webp', './img/base/fac_gate_2.webp', './img/base/fac_gate_3.webp', './img/base/fac_gate_4.webp', './img/base/fac_gate_5.webp', './img/base/fac_storage_1.webp', './img/base/fac_storage_2.webp', './img/base/fac_storage_3.webp', './img/base/fac_storage_4.webp', './img/base/fac_storage_5.webp', './img/base/fac_armory_1.webp', './img/base/fac_armory_2.webp', './img/base/fac_armory_3.webp', './img/base/fac_armory_4.webp', './img/base/fac_armory_5.webp', './img/base/fac_training_1.webp', './img/base/fac_training_2.webp', './img/base/fac_training_3.webp', './img/base/fac_training_4.webp', './img/base/fac_training_5.webp', './img/base/fac_dock_1.webp', './img/base/fac_dock_2.webp', './img/base/fac_dock_3.webp', './img/base/fac_dock_4.webp', './img/base/fac_dock_5.webp', './img/base/fac_alchemy_1.webp', './img/base/fac_alchemy_2.webp', './img/base/fac_alchemy_3.webp', './img/base/fac_alchemy_4.webp', './img/base/fac_alchemy_5.webp', './img/base/fac_mine_1.webp', './img/base/fac_mine_2.webp', './img/base/fac_mine_3.webp', './img/base/fac_mine_4.webp', './img/base/fac_mine_5.webp', './js/kenney_graveyard.js', './js/field_necro.js', './js/field_stage.js', './js/transfer.js', './img/fx/field_fire_aura_01.webp', './img/fort/ishigaki.png', './img/castle/castle1.bin', './img/castle/castle1.webp', './js/summon.js', './js/techfx.js', './js/incant.js', './js/fusefx.js', './js/gate_fx.js', './js/field.js', './js/forge_game.js', './js/forge_hd.js', './js/card.js', './js/ui.js', './css/card.css', './img/frames/frame_1.webp', './img/frames/frame_2.webp', './img/frames/frame_3.webp', './img/frames/frame_4.webp', './img/frames/frame_5.webp', './img/frames/frame_6.webp',
  './js/poster.js', './img/poster/shiel.webp', './img/poster/iris.webp', './img/poster/valen.webp', './img/poster/karina.webp',
  './manifest.webmanifest', './icons/icon-64.png', './icons/apple-touch-icon.png', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// まずネットから最新を取り、つながらなければ保存しておいたものを使う
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request)
      .then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.url.includes('/js/hd/') ? Response.error() : caches.match('./index.html'))))
  );
});
