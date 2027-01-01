/* 星喚の塔 — 画面（待機室だけを映す。建物や英雄をタップして、それぞれの機能に入る） */
(function () {
  'use strict';
  const D = window.GameData;
  const E = window.BattleEngine;
  const SP = window.Sprites;
  const Room = window.Room;
  const Field = window.Field;
  const { Game, expToNext, floorGold, firstClearGems, firstClearShards, repeatShards, traitSlots, isBossFloor } = window.GameCore;

  // ---------- 小さな道具 ----------
  const $ = (sel, root) => (root || document).querySelector(sel);
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (n) => Number(n).toLocaleString('ja-JP');
  const S = () => Game.state;
  // 第49版: 倒れて定義が消えた英雄でも、名前が読めずに画面が止まらないように
  const nameOf = (id) => { const d = D.heroById[id] || (Game.state && Game.state.heroDefs && Game.state.heroDefs[id]) || (window.__deadNames && window.__deadNames[id]); if (!d) { (window.__badNames = window.__badNames || []).push(String(id)); return '？？？'; } return typeof d === 'string' ? d : d.name; };
  const pct = (v) => Math.round(v * 1000) / 10;
  const ACT_NAME = { train: '訓練中', social: '広場で過ごしている', rest: '休んでいる', wander: '歩き回っている', work: '働いている' };
  const actName = (o) => o.activity === 'work' && o.work && D.BUILDINGS[o.work] ? `${D.BUILDINGS[o.work].name}で働いている` : (ACT_NAME[o.activity] || '');
  const LACK = { gold: '金貨', shards: '星のかけら', armory: '鍛冶場のレベル', smith: '鍛冶の腕', matcount: '魔物の素材', storage: '倉庫のレベル', alchemy: '錬金場のレベル' };   // 第54版・第74版
  const lackName = (r) => LACK[r] || (D.RESOURCES[r] && D.RESOURCES[r].name) || (D.MATERIALS[r] && D.MATERIALS[r].name) || '';
  const lackText = (r) => lackName(r) ? `${lackName(r)}が足りません` : r === 'nosmith' ? '鍛冶のできる英雄がいません' : r === 'noalch' ? 'ポーションを作れる英雄がいません' : r === 'cap' ? 'これ以上持てません' : r === 'mat' ? '「＋α」の魔物の素材を選んでください' : r === 'floor' ? 'まだ解放されていません' : r === 'wall' ? '城壁のレベルを上げてください' : r === 'max' ? '最大です' : 'できません';
  const resNum = (k) => Math.floor(S().res[k] || 0);
  // 第58版: 物資・お金・素材・ポーションの絵（img/items.webp。並びは D.ITEM_ICONS）。絵のないものは絵文字
  const ICON_AT = {}; D.ITEM_ICONS.keys.forEach((k, i) => { ICON_AT[k] = i; });
  const ICON_EMOJI = { gold: '金貨', shards: '星のかけら', gems: '魔晶石' };
  function ic(k) {
    if (ICON_AT[k] === undefined) return ICON_EMOJI[k] || (D.RESOURCES[k] || D.MATERIALS[k] || D.POTIONS[k] || {}).icon || '';
    return D.itemIcon(k);
  }
  /** 報酬の表（gold / gems / shards / 物資）を短い文にする */
  /** 第61版: 費用・報酬を絵のアイコンと数で（前は絵文字の文字 costText だった） */
  function costHTML(cost, empty) {
    const out = [];
    const add = (k, v, name) => out.push(`<span class="ci" title="${esc(name || '')}">${ic(k)}${num(v)}</span>`);
    if (cost) {
      if (cost.gold) add('gold', cost.gold, '金貨');
      if (cost.gems) add('gems', cost.gems, '魔晶石');
      if (cost.shards) add('shards', cost.shards, '星のかけら');
      for (const k of D.RES_KEYS) if (cost[k]) add(k, cost[k], D.RESOURCES[k].name);
      for (const k of Object.keys(D.MATERIALS)) if (cost[k]) add(k, cost[k], D.MATERIALS[k].name);
    }
    return out.length ? `<span class="cis">${out.join('')}</span>` : (empty == null ? '無料' : empty);
  }
  // 第61版: 曜日のダンジョンの印（報酬の絵）と、施設の絵（飛行船発着場など）の小さいアイコン
  const DAILY_ICON = { 0: 'gold', 1: 'food', 2: 'ore', 3: 'mana', 4: 'wood', 5: 'shards', 6: 'party' };
  const dailyIcon = (d) => (DAILY_ICON[d.day] ? ic(DAILY_ICON[d.day]) : d.icon);
  const facIcon = (key, lv) => `<img class="fac-ic" src="img/base/fac_${key}_${Math.max(1, Math.min(5, lv || 1))}.webp" alt="" aria-hidden="true">`;
  // ---------- 武器（第7版） ----------
  // 第74版: 等級（E- 〜 S+）。印の色は頭の文字（E〜S）で決まる
  const gradeOf = (it) => D.itemGrade(it, it && it.kind === 'armor' ? 'armor' : 'weapon');
  const gradeTag = (g) => `<i class="wrank rk-${D.GRADES[g][0]}" aria-label="等級${D.GRADES[g]}">${D.GRADES[g]}</i>`;
  const gradeBadge = (g) => `<i class="gbadge gr-${D.GRADES[g][0]}">${D.GRADES[g]}</i>`;
  const weaponPct = (w) => Math.round((D.gradeAtk(D.itemGrade(w, 'weapon')) + (w.bonus || 0)) * 100);
  /** 第54版: 装備の質と「＋α」の効き目の短い文（「良質・会心+2%」） */
  function itemNote(it) {
    if (!it) return '';
    const out = [];
    if (it.method && D.FORGE_METHODS[it.method]) out.push(D.FORGE_METHODS[it.method].name);   // 第74版: 鍛冶の方法（鍛造は書かない）
    const fxT = fxText(it.fx);
    if (fxT) out.push(fxT);
    else { const M = it.mat && D.MATERIALS[it.mat]; if (M && M.fam) out.push(D.MAT_FAMS[M.fam].text(M.grade)); }
    return out.join('・');
  }
  /** 第72版: 効き目の短い文（「会心+4%・速さ+3%」） */
  const FX_NAME = { atk: ['攻撃+', 1], hp: ['HP+', 1], def: ['守り+', 1], spd: ['速さ+', 1], crit: ['会心+', 1], cd: ['技の待ち時間-', 1] };
  function fxText(fx) {
    if (!fx) return '';
    return Object.keys(FX_NAME).filter(k => fx[k]).map(k => FX_NAME[k][0] + (Math.round(fx[k] * 1000) / 10) + '%').join('・');
  }
  /** 第54版: 魔物の素材の短い説明（「牙・爪 / 会心+1%」） */
  const matNote = (k) => { const M = D.MATERIALS[k]; return M && M.fam ? `${D.MAT_FAMS[M.fam].name}・${D.MAT_FAMS[M.fam].text(M.grade)}` : ''; };
  /** 第74版: 装備の等級の印（E-〜S+）。武器も防具も */
  const rankTag = (it) => it && (it.kind === 'armor' ? it.tier : D.WEAPON_TIERS[it.tier]) ? gradeTag(gradeOf(it)) : '';
  /** 第120版: 装備の名前。S級は特別な名前を金色で見せ、読みがなも付ける */
  function nameHTML(it) {
    const e = D.epithet(it);
    return e ? `<span class="epi">${esc(e.rank)}${e.read ? `「<ruby>${esc(e.name)}<rt>${esc(e.read)}</rt></ruby>」` : `<span class="epi-k">「${esc(e.name)}」</span>`}</span>` : esc(Game.itemName(it));
  }
  const descHTML = (it) => D.itemDesc(it).map(t => `<span>${esc(t)}</span>`).join('');
  const rankTier = (tier) => gradeTag(D.GRADE_BASE_W[tier] || 0);
  function fitTag(id, w) {
    if (!w) return '<small class="wt bad">素手・スキルなし</small>';
    return Game.weaponFits(id, w) ? '<small class="wt ok">合う</small>' : '<small class="wt bad">合わない・スキルなし</small>';
  }
  const SYS_LOG = new Set(['n-task', 'n-down', 'n-fear', 'n-bleed', 'n-cold', 'n-hunger']);   // 第93版: 塔の中のシステムウインドウに出すのは、任務と英雄の状態だけ（起きた出来事の説明は出さない）
  const SYS_ALERT = new Set(['n-down']);
  // 第93版: 名前の小窓のまわりに重ねる WARNING！の場所（左から %・上から %・大きさ）。真ん中の敵にはかぶせない
  const WARN_AT = [[24, 6, 1], [77, 0, .85], [16, 32, .75], [83, 37, .78], [21, 62, .9], [79, 67, .95], [50, 104, .8]];
  /** 第52版: 防具の効き目（素材 tier・種類 type）の短い文 */
  function armorEffect(tier, type, g) {   // 第74版: g = 等級（なければ素材のもとの等級）
    const A = D.ARMORS[type] || D.ARMORS.mail, m = A.mod, G = D.gradeArmor(g == null ? (D.GRADE_BASE_A[tier] || 0) : g);
    const out = [`守り+${Math.round(G.def * (m.def || 1) * 100)}%`, `体力+${Math.round(G.hp * (m.hp || 1) * 100)}%`];
    if (m.spd) out.push(`速さ${m.spd > 1 ? '+' : ''}${Math.round((m.spd - 1) * 100)}%`);
    if (m.evade) out.push(`回避+${Math.round(m.evade * 100)}%`);
    if (m.cd) out.push(`技の間隔-${Math.round((1 - m.cd) * 100)}%`);
    if (m.heal) out.push(`回復+${Math.round((m.heal - 1) * 100)}%`);
    return out.join('・');
  }
  /** 第52版: 武器の種類のくせ（攻撃・速さなど）の短い文 */
  function weaponModText(type) {
    const m = D.WEAPONS[type].mod || {}, out = [];
    const p = (v) => (v > 1 ? '+' : '') + Math.round((v - 1) * 100) + '%';
    if (m.atk) out.push('攻撃' + p(m.atk));
    if (m.def) out.push('守り' + p(m.def));
    if (m.spd) out.push('速さ' + p(m.spd));
    if (m.crit) out.push(`会心+${Math.round(m.crit * 100)}%`);
    if (m.heal) out.push('回復' + p(m.heal));
    if (m.reach) out.push('間合いが長い');
    return out.join('・') || '癖なし';
  }
  const armorTabs = (sel, action, extra) => `<div class="wtypes atypes" role="tablist">${D.ARMOR_ORDER.map(k => `<button type="button" class="wtype ${k === sel ? 'on' : ''}" role="tab" aria-selected="${k === sel}" data-action="${action}" data-type="${k}" ${extra || ''}>${SP.armorImg(k, Math.max(1, Math.min(5, Game.buildingLv('armory'))), 'sm')}${esc(D.ARMORS[k].name)}</button>`).join('')}</div>`;

  let toastTimer = null;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }
  let lastWallet = {};
  function renderWallet() {
    for (const k of ['gems', 'gold', 'shards']) {
      const el = $('#' + k);
      el.textContent = num(S()[k]);
      if (lastWallet[k] != null && lastWallet[k] !== S()[k]) { const c = el.parentElement; c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); }
      lastWallet[k] = S()[k];
    }
    $('#world-name').textContent = S().base.name;
    const cap = Game.resCap();
    const prodRate = Game.productionPerHour();
    const bi = $('#base-info');
    if (bi) bi.innerHTML = `<span title="英雄の数 / 宿舎で暮らせる数">英雄 <b>${Object.keys(S().heroes).length}</b>/${D.DORM_CAP[Game.buildingLv('dorm')]}</span><span title="物資をためておける量（倉庫のレベルで増える）">上限 ${num(cap)}</span><span id="bi-clock" class="bi-clock" title="待機室の時刻（現実の 1 分でゲームの 1 時間進む。夜は英雄が宿舎で寝る）">${Room.clockText ? Room.clockText() : ''}</span>`;
    $('#res-bar').innerHTML = D.RES_KEYS.map(k => {
      const v = resNum(k);
      const rate = Math.round(prodRate[k] || 0);
      return `<span class="res ${v >= cap ? 'full' : ''} ${k === 'food' && S().hungry ? 'empty' : ''}" title="${D.RESOURCES[k].name}（1時間に ${rate >= 0 ? '+' : ''}${rate}）"><span aria-hidden="true">${ic(k)}</span><span class="sr-only">${D.RESOURCES[k].name}</span><b>${num(v)}</b><em class="rate ${rate < 0 ? 'neg' : ''}">${rate >= 0 ? '+' : ''}${rate}/時</em><i style="--p:${Math.min(1, v / cap)}"></i></span>`;
    }).join('');
    // 第58版: 物資の列が 2 段に折り返すと「英雄 n/12」の行に重なるので、重なるときは下へずらす
    const wl = document.querySelector('.wallet');
    if (bi && wl) {
      bi.style.top = '';
      const a = wl.getBoundingClientRect(), b = bi.getBoundingClientRect();
      if (a.height && b.height && b.top < a.bottom + 14 && b.left < a.right && a.left < b.right) bi.style.top = Math.round(a.bottom + 16) + 'px';
    }
  }

  // ---------- モーダル（パネル） ----------
  let modalReturnFocus = null, modalOnClose = null, modalBack = null;
  function openModal(html, opts) {
    opts = opts || {};
    const m = $('#modal');
    if (!opts.under && window.ForgeHD) ForgeHD.abort();      // 第120版: ほかの画面が開くときは、鍛冶のミニゲームと完成の画面をたたむ
    if (m.hidden) modalReturnFocus = document.activeElement;
    modalBack = opts.back || null;
    $('#modal-body').innerHTML = (modalBack ? '<button type="button" class="back" data-action="back" aria-label="戻る">‹ 戻る</button>' : '') + html;
    m.hidden = false;
    m.dataset.locked = opts.locked ? '1' : '';
    modalOnClose = opts.onClose || null;
    const target = (opts.focus && $(opts.focus, m)) || $('.btn-gold:not(:disabled), button:not(:disabled)', m);
    if (target) target.focus({ preventScroll: true });
    $('#modal-body', m).scrollTop = 0;
    if (window.SeikanCard) window.SeikanCard.bindTilt($('#modal-body', m));   // 第21版: カードは触ると傾き、光が反射する
  }
  function closeModal() {
    const m = $('#modal');
    if (m.hidden) return;
    m.hidden = true;
    $('#modal-body').innerHTML = '';
    const cb = modalOnClose;
    modalOnClose = null; modalBack = null;
    if (cb) cb();
    Room.clearSelection();
    if (modalReturnFocus && document.body.contains(modalReturnFocus) && !modalReturnFocus.closest('[hidden]')) modalReturnFocus.focus({ preventScroll: true });
    modalReturnFocus = null;
  }
  const close = '<div class="modal-actions"><button type="button" class="btn btn-small" data-action="close">閉じる</button></div>';

  function faceHTML(id, extra) {
    if (!id) return `<span class="face empty ${extra || ''}" aria-hidden="true"></span>`;
    const h = Game.owned(id);
    return `<span class="face r${h ? h.star : 1} ${extra || ''}" aria-hidden="true">${SP.faceImg(id)}</span>`;
  }

  // ---------- 待機室 ----------
  function quarrelOf(id) {
    const q = S().quarrels.find(x => x.a === id || x.b === id);
    return q ? (q.a === id ? q.b : q.a) : null;
  }
  function mountRoom() {
    Room.mount($('#scene'), {
      getFort: () => S().fort,
      getHeroes: () => Object.keys(S().heroes).map(id => ({ id, activity: S().heroes[id].activity, work: S().heroes[id].work, injured: S().heroes[id].injured > 0, proposal: S().proposals.some(p => p.heroId === id), quarrel: quarrelOf(id) })),
      getBuildings: () => D.BUILDING_ORDER.map(key => ({ key, lv: Game.buildingLv(key) })),
      fallenCount: () => S().fallen.length,
      onHero: (id) => heroCard(id),
      onBuilding: (key) => (key === 'dorm' && Game.buildingLv('dorm') ? openDorm() : key === 'armory' && Game.buildingLv('armory') ? openSmithy() : key === 'alchemy' && Game.buildingLv('alchemy') ? openRoom(window.AlchRoom, key, '錬金場') : key === 'storage' && Game.buildingLv('storage') ? openRoom(window.StoreRoom, key, '倉庫') : key === 'mine' && Game.buildingLv('mine') ? openRoom(window.MineRoom, key, '採掘場') : key === 'fort' ? fortModal() : key === 'rift' ? buildingModal('strategy') : buildingModal(key)),
      onMemorial: () => memorialModal(),
    });
    syncViewBtn();
  }
  /** 第110版: 鍛冶場の中の画面 */
  function openSmithy() { if (window.Smithy) window.Smithy.open({ title: () => '鍛冶場 <small>Lv' + Game.buildingLv('armory') + '</small>', name: nameOf, face: (id) => SP.faceImg(id), onHero: heroCard }); }
  /** 第111版: 錬金場・倉庫の中の画面 */
  function openRoom(R, key, name) { if (R) R.open({ key, title: () => name + ' <small>Lv' + Game.buildingLv(key) + '</small>', name: nameOf, face: (id) => SP.faceImg(id), onHero: heroCard }); }
  const ROOMS = () => [window.Dorm, window.Smithy, window.AlchRoom, window.StoreRoom, window.MineRoom].filter(Boolean);
  /** 第109版: 宿舎の中の画面 */
  function openDorm() { if (window.Dorm) window.Dorm.open({ title: () => '宿舎 <small>Lv' + Game.buildingLv('dorm') + '</small>', name: nameOf, face: (id) => SP.faceImg(id), onHero: heroCard, heal: healState }); }
  /** 第110版: けがの治りぐあい { k: 0〜1 }。けがをしていなければ null */
  function healState(id) {
    const s = S(), h = s.heroes[id]; if (!h || !(h.injured > 0)) return null;
    const left = Math.max(0, h.injured - Math.max(0, Math.min(1, (Date.now() - s.clock.last) / D.TICK_MS)));
    return { k: Math.max(0, Math.min(.99, 1 - left / D.INJURY_TICKS)) };
  }
  function renderNotices() {
    const s = S();
    const list = [];
    for (const q of s.quarrels) list.push(`<button type="button" class="notice quarrel" data-action="quarrel" data-qid="${q.id}">${faceHTML(q.a)}${faceHTML(q.b)}<span>${esc(nameOf(q.a))}と${esc(nameOf(q.b))}が喧嘩しています</span></button>`);
    if (s.proposals.length) list.push(`<button type="button" class="notice prop" data-action="building" data-key="plaza"><span class="badge">${s.proposals.length}</span><span>提案があります</span></button>`);
    if (!Object.keys(s.heroes).length && Game.unsummonedCount() > 0) list.push(`<button type="button" class="notice summon" data-action="gacha"><span>${ic('summon')} 英雄がいない。召喚で呼ぼう${s.freePull ? '（はじめの1回は無料）' : ''}</span></button>`);
    const inj = Object.keys(s.heroes).filter(id => s.heroes[id].injured > 0);
    const bare = Object.keys(s.heroes).filter(id => Game.canClaimStarter(id));
    if (bare.length) list.push(`<button type="button" class="notice bare" data-action="weapon" data-id="${bare[0]}"><span>${bare.map(nameOf).map(esc).slice(0, 3).join('・')}${bare.length > 3 ? ' ほか' : ''}は素手。はじめの武器を受け取ろう</span></button>`);
    if (inj.length) list.push(`<span class="notice inj"><span>けが ${inj.map(nameOf).map(esc).join('・')}</span></span>`);
    if (s.hungry) list.push('<button type="button" class="notice hunger" data-action="building" data-key="farm"><span>食料が尽きた。英雄たちが空腹になっている</span></button>');
    else if (D.RES_KEYS.some(k => resNum(k) >= Game.resCap())) list.push('<button type="button" class="notice full" data-action="building" data-key="storage"><span>物資がいっぱい。倉庫を大きくするとたくさんためられる</span></button>');
    // 第61版: お知らせは画面に並べず、ログアウトの横のボタン（件数つき）から一覧で見る（スマホでほかの表示と重なっていた）
    noticeHTML = list.join('');
    const n = list.length, btn = $('#notice-btn');
    if (btn) {
      const c = btn.querySelector('.nb-count');
      c.textContent = n > 9 ? '9+' : String(n); c.hidden = !n;
      btn.setAttribute('aria-label', n ? `お知らせ（${n}件）` : 'お知らせ（なし）');
      btn.classList.toggle('has', n > 0);
      if (n > lastNoticeCount) { btn.classList.remove('ping'); void btn.offsetWidth; btn.classList.add('ping'); }
    }
    lastNoticeCount = n;
    const open = $('#modal-body .notice-list');
    if (open && !$('#modal').hidden) open.innerHTML = noticeHTML || NO_NOTICE;
  }
  let noticeHTML = '', lastNoticeCount = 0;
  const NO_NOTICE = '<p class="muted center">お知らせはない</p>';
  function noticesModal() {
    openModal(`<h2 id="modal-title">お知らせ</h2>${miraSay(noticeHTML ? 0 : 1, noticeHTML ? 'お知らせだよ。タップすると、その場所へ案内するね' : 'いまは、お知らせはないよ')}<div class="notice-list">${noticeHTML || NO_NOTICE}</div>${close}`);   // 第64版: ミラがひとこと
  }
  function syncSoundBtn() {
    const b = $('.sound-btn');
    if (b && window.Sound) { b.textContent = window.Sound.muted ? '✕' : '♪'; b.setAttribute('aria-pressed', window.Sound.muted ? 'false' : 'true'); b.setAttribute('aria-label', window.Sound.muted ? '音を出す' : '音を消す'); }
  }
  function syncViewBtn() {
    syncSoundBtn();
    document.body.classList.add('view-2d');
  }
  /** 第36版: 塔の中の画質のボタン（今の画質を表示） */
  function syncFieldViewBtn() {
    const b = $('.view-btn');
    if (b) { b.textContent = Field.qualityName(); b.setAttribute('aria-label', '画質: ' + Field.qualityName() + '（押すと切り替わる）'); }
  }
  function refreshHome() { renderWallet(); renderNotices(); Room.refresh(); checkWorldLost(); }
  /** 英雄が一人もおらず、もう誰も来ない → 世界は滅びた（はじめからやり直す） */
  function checkWorldLost() {
    if (!Game.worldLost() || !$('#modal').hidden && $('#modal').querySelector('[data-action=new-world]')) return;
    setTimeout(() => {
      if (!Game.worldLost() || !$('#expedition').hidden) return;
      openModal(`<h2 id="modal-title" class="center">世界は滅びた</h2>
        <p class="center">英雄たちは、もう誰もいない。${esc(S().base.name)}の灯りは消えた。</p>
        <p class="muted center">新しい世界で、はじめからやり直す。</p>
        <div class="modal-actions"><button type="button" class="btn btn-gold" data-action="new-world">はじめから</button></div>`, { focus: '[data-action="new-world"]' });
    }, 1500);
  }

  // 喧嘩の仲裁
  function quarrelModal(qid) {
    const q = S().quarrels.find(x => x.id === qid);
    if (!q) { renderNotices(); return; }
    const r = Game.rel(q.a, q.b);
    const left = q.at ? Math.max(0, Math.ceil((D.QUARREL.timeoutMs - (Date.now() - q.at)) / 1000)) : null;
    openModal(`
      <h2 id="modal-title">喧嘩を仲裁する</h2>
      <div class="vs">${faceHTML(q.a, 'big')}<span>✕</span>${faceHTML(q.b, 'big')}</div>
      <p class="center">${esc(nameOf(q.a))}と${esc(nameOf(q.b))}が喧嘩しています</p>
      <p class="muted center">仲 ${r}${r <= D.QUARREL.murderLine ? '・殺し合いになりそうだ' : ''}${left != null ? `・あと${left}秒で手がつけられなくなる` : ''}</p>
      <div class="modal-actions">
        <button type="button" class="btn" data-action="mediate" data-qid="${qid}" data-side="a">${esc(nameOf(q.a))}の味方</button>
        <button type="button" class="btn" data-action="mediate" data-qid="${qid}" data-side="b">${esc(nameOf(q.b))}の味方</button>
      </div>
      <div class="modal-actions"><button type="button" class="btn btn-gold" data-action="mediate" data-qid="${qid}" data-side="both">二人を叱る（仲直りさせる）</button></div>
      ${Game.subMaster() ? `<p class="muted small center">マスターが見ていないあいだは、サブマスターの${esc(nameOf(Game.subMaster()))}が仲裁する</p>` : '<p class="note">サブマスターがいないので、マスターが見ていないあいだの喧嘩は放っておかれる</p>'}
      ${close}`);
  }

  // ---------- 施設 ----------
  function buildingEffect(key, lv) {
    if (lv <= 0) return '未建設';
    switch (key) {
      case 'gate': return `★3 ${Math.round(D.GATE_RATE3[lv] * 100)}%`;
      case 'dorm': return `${D.DORM_CAP[lv]}人`;
      case 'dock': return lv ? `物資 ×${D.DOCK_MULT[lv]}・1日${D.DOCK_TRIES[lv]}回` : '飛行船なし';
      case 'plaza': return `提案 ${Math.round(D.PLAZA_CHANCE[lv] * 100)}%・仲が深まる`;
      case 'training': return `訓練の効果 ×${(1 + 0.2 * (lv - 1)).toFixed(1)}`;
      case 'strategy': return `命令 ${D.CMD_COST[lv]}秒`;
      case 'storage': return `物資 ${num(D.RES_CAP[lv])}まで`;
      case 'armory': return `${D.EQUIP_TIERS[lv].name}まで`;
      case 'alchemy': return `ポーション ${D.POTION_CAP[lv]}個・${Object.values(D.POTIONS).filter(p => p.lv <= lv).map(p => p.name.replace('ポーション', '')).join('・')}`;
      case 'farm': case 'lumber': case 'mine': return Object.entries(D.PRODUCTION[key]).filter(([, p]) => !p.min || lv >= p.min).map(([r, p]) => `${ic(r)}+${Math.round(p.base * lv * 60 * 10) / 10}/時`).join(' ') + (key === 'mine' ? ` ${ic('gems')}+${Math.round(D.MINE_GEMS.base * lv * 60 * 10) / 10}/時` : '');
      default: return '';
    }
  }
  function upgradeHTML(key) {
    const lv = Game.buildingLv(key);
    const info = Game.buildInfo(key);
    if (info.reason === 'max') return '<div class="upgrade max"><span>レベル最大</span></div>';
    // 第61版: 施設の画面の右上に。必要な素材だけを出す（足りないものは赤）。次の効果はボタンの説明（title）に
    const lock = info.reason === 'floor' ? info.req + '階クリアで解放' : info.reason === 'wall' ? '城壁Lv' + info.next + 'が必要' : '';
    const need = Object.entries(info.price || {}).filter(([, v]) => v > 0);
    const chips = lock ? `<span class="up-lock">${lock}</span>` : need.length ? need.map(([k, v]) => `<span class="up-c ${haveOf(k) >= v ? '' : 'lack'}" title="${esc(nameOfThing(k))} ${num(haveOf(k))} / ${num(v)}">${ic(k)}${num(v)}</span>`).join('') : '<span class="up-c">無料</span>';
    const next = String(buildingEffect(key, info.next)).replace(/<[^>]*>/g, '');
    return `<div class="upgrade"><button type="button" class="btn btn-small up-btn ${info.can ? 'btn-gold' : ''}" data-action="build" data-key="${key}" ${info.can ? '' : 'disabled'} title="${esc((lv ? 'Lv' + info.next + 'にする: ' : '建てる: ') + next)}"><b>${lv ? '▲ Lv' + info.next : '建てる'}</b><span class="up-cost">${chips}</span></button></div>`;
  }

  function buildingModal(key, note) {
    const def = D.BUILDINGS[key];
    const lv = Game.buildingLv(key);
    let body = '';
    if (key === 'gate') body = `<div class="big-actions"><button type="button" class="btn btn-gold big" data-action="gacha">${ic('summon')} 英雄を召喚する<small>${S().freePull ? 'はじめの1回は無料' : '召喚石 ' + ic('gems') + num(S().gems)}</small></button></div>
      <p class="muted center small">★3 の英雄が出る確率 ${Math.round(D.GATE_RATE3[Math.max(1, lv)] * 100)}%・英雄 ${Object.keys(S().heroes).length} / ${Game.dormCap ? Game.dormCap() : D.DORM_CAP[Game.buildingLv('dorm')]}人</p>`;
    else if (key === 'dock') { const dd = Game.dailyToday(); body = lv ? `<div class="big-actions"><button type="button" class="btn btn-gold big dock-go" data-action="daily"><span class="big-l">飛行船で出発</span><small>${D.DAY_NAMES[new Date().getDay()]}曜日・${dailyIcon(dd)}${esc(dd.name)}・今日あと${Game.dailyTriesLeft()}回</small></button></div>
      <p class="muted center small">持ち帰る物資 ×${D.DOCK_MULT[lv]}</p>` : '<p class="muted center">建てると、飛行船で別の島へ渡れる（曜日のダンジョン）</p>'; }
    else if (D.BUILDINGS[key].prod) body = prodHTML(key);
    else if (key === 'dorm') body = heroListHTML();
    else if (key === 'strategy') body = `<div class="big-actions"><button type="button" class="btn btn-gold big" data-action="tower">${ic('tower')} 塔へ<small>${S().cleared} / ${D.FLOORS.length}階</small></button></div>
      <div class="big-actions">${lv ? `<button type="button" class="btn big" data-action="party">${ic('party')} 編成と作戦</button>` : `<button type="button" class="btn big" data-action="party">${ic('party')} 編成</button>`}</div>${lv ? '' : '<p class="muted center">作戦の間を建てると、細かい作戦が使える</p>'}`;
    else if (key === 'plaza') body = plazaHTML();
    else if (key === 'training') body = trainingHTML();
    else if (key === 'armory' && lv) body = armoryHTML();
    else if (key === 'alchemy' && lv) body = alchemyHTML();
    else if (key === 'storage') body = storageHTML();
    openModal(`
      <div class="bhead"><div class="bhead-t"><h2 id="modal-title">${key === 'strategy' ? ic('rift') + ' 時空の隙間' : (key === 'gate' ? ic('summon') + ' ' : key === 'dock' ? '' : '') + '<span class="bname">' + (key === 'dock' ? facIcon('dock', lv) : '') + esc(def.name) + '</span>'} <span class="muted">${key === 'strategy' ? (lv ? '作戦の間 Lv' + lv : '作戦の間 未建設') : lv ? 'Lv' + lv : '未建設'}</span></h2>
      <p class="muted small bdesc">${esc(def.desc)}</p></div>${upgradeHTML(key)}</div>
      ${note ? `<p class="note">${esc(note)}</p>` : ''}
      ${body}
      ${close}`);
  }

  // ---------- 第54版: 鍛冶場（鍛冶）・倉庫。第74版: 種類・形態・方法・材料と 8 つの難易度、等級 E-〜S+ ----------
  // 選んでいるもの。最初は空欄（null）。open = いま開いている欄。続けて作るときは前の選択が残る
  const forgeSel = { kind: null, type: null, method: null, tier: null, mat: null, alloy: [], smith: null, diff: null, open: null };   // alloy = 第120版: 混ぜる鉱石（なくてもよい）
  const brewSel = { key: null, extra: undefined, alch: null, diff: null, open: null };   // extra: undefined = まだ選んでいない・'' = 薬草だけ
  /** 第74版: 選ぶ欄。最初は空欄で、タップするとその欄の選択肢だけが開く */
  function pickRow(scope, step, n, title, value, open, lockText, body) {
    return `<div class="pick${open ? ' open' : ''}${value ? ' done' : ''}">
      <button type="button" class="pick-row" data-action="${scope}-open" data-step="${step}" aria-expanded="${open ? 'true' : 'false'}" ${lockText ? 'disabled' : ''}>
        <i class="pk-n">${n}</i><span class="pk-t">${title}</span>
        <span class="pk-v">${value || `<span class="pk-empty">${lockText ? esc(lockText) : '未選択'}</span>`}</span>
        <span class="pk-ar" aria-hidden="true">${open ? '▲' : '▼'}</span></button>
      ${open && body ? `<div class="pick-body">${body()}</div>` : ''}</div>`;
  }
  const missingText = (list) => `まだ選んでいない: ${list.join('・')}`;
  /** 選んだあとで描き直す（開いていた位置を保ち、フォーカスを次に使う所へ移す） */
  function pickRerender(key, focusSel) {
    const top = $('#modal-body') ? $('#modal-body').scrollTop : 0;
    buildingModal(key);
    $('#modal-body').scrollTop = top;
    const op = $('#modal .pick.open');
    if (op) op.scrollIntoView({ block: 'nearest' });
    const fEl = focusSel && $(focusSel);
    if (fEl) fEl.focus({ preventScroll: true });
  }
  function picked(scope, step) {
    const sel = scope === 'forge' ? forgeSel : brewSel;
    sel.open = null;
    pickRerender(scope === 'forge' ? 'armory' : 'alchemy', `#modal [data-action=${scope}-open][data-step="${step}"]`);
  }
  /** 第74版: 作る英雄の腕でミニゲームがどれだけ楽になるか */
  function craftAssist(P) {
    return P ? `当たりの幅 ${Math.round(P.wide * 100)}%・動きの速さ ${Math.round(100 / P.slow)}%・点 +${Math.round(D.FORGE_SKILL.points * P.skill)}` : '';
  }
  /** 第74版: 等級の効き目の表（等級が高いほど素材の強さ・＋α の効き目が上がる） */
  function gradeTable(kind) {
    const rows = [0, 3, 6, 9, 12, 15, 17].map(g => {
      const ex = D.GRADE_EXTRA.filter(E => g >= E.g).pop();
      const main = kind === 'weapon' ? `攻撃 +${Math.round(D.gradeAtk(g) * 100)}%` : `守り +${Math.round(D.gradeArmor(g).def * 100)}%・体力 +${Math.round(D.gradeArmor(g).hp * 100)}%`;
      return `<tr><th>${gradeBadge(g)}</th><td>${esc(main)}${ex ? '・特別: ' + esc(fxText(ex[kind === 'weapon' ? 'weapon' : 'armor'])) : ''}</td></tr>`;
    }).reverse().join('');
    return `<table><tbody>${rows}</tbody></table>`;
  }
  /** 難易度の 8 つのボタン（最高の等級つき） */
  function diffButtons(action, sel, maxOf) {
    return `<div class="diffs8" role="group" aria-label="ミニゲームの難易度">${D.CRAFT_DIFF.map((C, i) => `<button type="button" class="d${i}" style="--i:${i};--r:${i >> 1}" data-action="${action}" data-diff="${i}" aria-pressed="${i === sel}"><b>${esc(C.name)}</b><small>${i + 1}工程${maxOf(i) != null ? '・' + D.GRADES[maxOf(i)] + 'まで' : ''}</small></button>`).join('')}</div>`;
  }
  /** ミニゲームの工程ごとの点の表 */
  function partsTable(res, total) {
    return `<table class="fr-score"><tbody>${res.parts.map((p, i) => `<tr><th>${'①②③④⑤⑥⑦⑧'[i]} ${esc(p.name)}</th><td><i class="fr-hit ${p.score >= 90 ? 'pf' : p.score >= 60 ? 'gd' : 'ms'}">${p.score >= 90 ? '◎' : p.score >= 60 ? '○' : '×'}</i> ${p.score}点</td></tr>`).join('')}
      <tr class="fr-total"><th>出来</th><td><b>${res.score}点</b> <small class="muted">${total}</small></td></tr></tbody></table>`;
  }
  /** 第120版: S級の条件（いまの選び方で満たせるものは光る） */
  function sRuleHTML(diff, mat) {
    const ok = (R) => diff >= R.diff && (!R.boss || !!(D.MATERIALS[mat] || {}).boss);
    return `<div class="s-rule" role="list" aria-label="S級の条件">${D.S_RULE.map(R => `<p role="listitem" class="${ok(R) ? 'on' : ''}">${gradeTag(R.g)}<span class="${diff >= R.diff ? 'ok' : ''}">${esc(D.CRAFT_DIFF[R.diff].name)}以上</span><span>Excellent</span>${R.awase ? '<span>合わせ打ち</span>' : ''}${R.boss ? `<span class="${(D.MATERIALS[mat] || {}).boss ? 'ok' : ''}">ボスの素材</span>` : ''}</p>`).join('')}</div>`;
  }
  const autoRange = (g0) => { const a = D.GRADES[Math.max(0, Math.min(D.EPI_G - 1, g0 - 1))], b = D.GRADES[Math.min(D.EPI_G - 1, g0 + 1)]; return a === b ? a : a + '〜' + b; };
  const raiseText = (r, diff) => r.raise >= D.CRAFT_DIFF[diff].raise ? 'この難易度の最高の出来！' : r.raise >= 4 ? '見事な出来！' : r.raise >= 1 ? 'いい出来' : r.raise === 0 ? 'ふつうの出来' : '粗い出来…';
  const RANK_NAME = (r) => (r >= 0 ? D.ART_RANKS[r].name : '覚えかけ');
  function smithText(id) { const R = Game.smithRank(id); return R.r >= 0 ? `${D.ART_RANKS[R.r].name}鍛冶 Lv${R.lv}` : `鍛冶 覚えかけ ${R.progress || 0}/${D.ART_LEARN}`; }
  // 第56版: 見やすく ── 要るものを「持っている数 / 要る数」のチップで（足りないものは赤）
  const haveOf = (k) => k === 'gold' ? S().gold : k === 'shards' ? S().shards : k === 'gems' ? S().gems : D.RES_KEYS.includes(k) ? resNum(k) : Game.matCount(k);
  const iconOf = ic;   // 第58版: 絵
  const nameOfThing = (k) => k === 'gold' ? '金貨' : k === 'shards' ? '星のかけら' : k === 'gems' ? '魔晶石' : D.RESOURCES[k] ? D.RESOURCES[k].name : D.MATERIALS[k] ? D.MATERIALS[k].name : k;
  function costChips(need) {
    return `<div class="cost-chips">${Object.entries(need).filter(([, v]) => v > 0).map(([k, v]) => {
      const have = haveOf(k), ok = have >= v;
      return `<span class="cchip ${ok ? '' : 'lack'}" title="${esc(nameOfThing(k))}"><i>${iconOf(k)}</i><span class="cn">${esc(nameOfThing(k))}</span><b>${num(have)}<small>/${num(v)}</small></b></span>`;
    }).join('')}</div>`;
  }
  const stepH = (n, title, extra) => `<h3 class="fstep"><i>${n}</i>${title}${extra ? `<span class="muted">${extra}</span>` : ''}</h3>`;
  /** 第72版: 鍛冶のミニゲーム。第74版: 方法で工程の順が変わり、難易度の数だけ工程を遊ぶ。終わったら作って等級を見せる */
  function forgeGameModal() {
    const kind = forgeSel.kind, type = forgeSel.type, method = forgeSel.method;
    if (!kind || !type || !method || forgeSel.tier == null || forgeSel.smith == null || forgeSel.diff == null) { toast('まだ選んでいない欄があります'); return; }
    const block = Game.forgeBlock(kind, type, forgeSel.tier, forgeSel.mat, forgeSel.smith, method, forgeSel.alloy);
    if (block) { toast(lackText(block)); return; }
    const sid = forgeSel.smith || Game.smiths()[0];
    const P = Game.forgeGameParams(forgeSel.diff, sid, method);
    const N = Game.forgeNeed(kind, type, forgeSel.tier, method, forgeSel.alloy), mix = forgeSel.alloy.slice();
    openModal('<p class="note">鍛冶のミニゲーム</p>', { locked: true, under: true });      // 後ろに開いておくと、ほかの知らせが割り込まない
    ForgeHD.start(P, { hero: sid, item: { kind, type, tier: forgeSel.tier, mat: N.mats ? forgeSel.mat : null, alloy: D.cleanAlloy(forgeSel.tier, mix) },   // 第120版: 画面いっぱい・文字なし（js/forge_hd.js）
      onDone: (res) => {
        const r = Game.forgeItem(kind, type, forgeSel.tier, forgeSel.mat, sid, null, { diff: forgeSel.diff, score: res.score, awase: res.awase }, method, mix);
        if (!r.ok) { openModal(`<p class="note">${esc(lackText(r.reason))}</p>${close}`); return; }
        renderWallet();
        forgeResult(r);
      } });
  }
  /** 完成の画面。第120版: 絵・等級・評価・名前・説明だけ（効き目と工程の点は、持ち物で見られる・読み上げ用に残す） */
  function forgeResult(r) {
    const it = r.item, g = r.g, ep = D.epithet(it), desc = D.itemDesc(it);
    const up = r.smithUp ? (r.smithUp.learned ? '鍛冶を覚えた' : r.smithUp.evolved ? r.smithUp.name + 'になった' : '鍛冶の腕が上がった') : '';
    openModal('<p class="note">完成</p>', { under: true });
    ForgeHD.result({ item: it, onClose: closeModal, grade: D.GRADES[g], eval: r.eval || 'Good', name: it.name, ep, plain: Game.plainName(it), desc,
      html: `<div class="forge-result" aria-live="polite"><p>${gradeBadge(g)} ${esc(r.eval || '')}</p>${ep && ep.title ? `<p>${esc(ep.title)}</p>` : ''}<b class="fr-name">${nameHTML(it)}</b><p class="fr-desc">${descHTML(it)}</p></div>`,
      buttons: '<button type="button" class="btn btn-gold" data-action="forge-again">続けて作る</button><button type="button" class="btn" data-action="inventory">持ち物</button><button type="button" class="btn" data-action="close">閉じる</button>' });
    if (up) setTimeout(() => toast(`${nameOf(r.smith)}: ${up}`), ep ? 4600 : 3200);
  }
  function armoryHTML() {
    const lv = Game.buildingLv('armory');
    const smiths = Game.smiths();
    const sel = forgeSel;
    if (sel.smith && !smiths.includes(sel.smith)) sel.smith = null;
    const kind = sel.kind, type = sel.type, method = sel.method, M = method ? D.FORGE_METHODS[method] : null, mUse = method || 'forge';
    const tiers = kind === 'armor' ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5, 6];
    if (sel.tier != null && !tiers.includes(sel.tier)) sel.tier = null;
    sel.alloy = D.cleanAlloy(sel.tier, sel.alloy) || [];
    const mix = sel.alloy, alloyFor = D.alloyOf(sel.tier, mix);
    const mats = Game.forgeMats();
    if (sel.mat && !mats.includes(sel.mat)) sel.mat = null;
    const tierName = (t) => kind === 'armor' ? D.EQUIP_TIERS[t].name : D.WEAPON_TIERS[t].name;
    const baseG = (t, al) => Math.max(0, Game.forgeBase(kind, t, al) + ((M && M.grade) || 0));
    const Nt = kind && type && sel.tier != null ? Game.forgeNeed(kind, type, sel.tier, mUse, mix) : null;
    const matsDone = !!Nt && (!Nt.mats || !!sel.mat);
    const missing = [!kind && '種類', !type && '形態', !method && '方法', !matsDone && '材料', !sel.smith && '作る英雄', sel.diff == null && '難易度'].filter(Boolean);
    const typeImg = (t) => kind === 'armor' ? SP.armorImg(t, Math.max(1, Math.min(5, lv)), 'sm') : SP.weaponImg({ type: t, tier: Math.min(Math.max(1, lv), 5) }, 'sm');
    const typeName = (t) => kind === 'armor' ? D.ARMORS[t].name : D.WEAPONS[t].name;
    const tierBtn = (t) => {
      const n = Game.forgeNeed(kind, type, t, mUse);
      const why = lv < n.armory ? `鍛冶場Lv${n.armory}` : sel.smith && Game.smithRank(sel.smith).r < n.smith ? `${RANK_NAME(n.smith)}鍛冶` : '';
      return `<button type="button" class="tcard ${t === sel.tier ? 'on' : ''} ${why ? 'off' : ''}" data-action="forge-tier" data-tier="${t}" aria-pressed="${t === sel.tier}">${gradeTag(baseG(t))}<b>${tierName(t)}</b><small>${why ? why + 'が必要' : '作れる'}</small></button>`;
    };
    const methodBtn = (k) => {
      const Mk = D.FORGE_METHODS[k], lock = lv < Mk.lv;
      return `<button type="button" class="mcard ${k === method ? 'on' : ''} ${lock ? 'off' : ''}" data-action="forge-method" data-m="${k}" aria-pressed="${k === method}"><b>${esc(Mk.name)}</b><small>${lock ? '鍛冶場Lv' + Mk.lv + 'が必要' : esc(Mk.note)}</small></button>`;
    };
    /** 混ぜる鉱石の 1 枚。いま足すと相性のいい合金になるなら、その名前も出す */
    const alloyTile = (t) => {
      const O = D.ALLOY_ORE[t], on = mix.includes(t), full = !on && mix.length >= D.ALLOY_MAX, n = Game.forgeNeed(kind, type, sel.tier, mUse, [t]), have = haveOf(O.key), want = n.need[O.key];
      const why = lv < n.armory ? `鍛冶場Lv${n.armory}が必要` : sel.smith && Game.smithRank(sel.smith).r < n.smith ? `${RANK_NAME(n.smith)}鍛冶が必要` : '';
      const A = on || full ? null : D.alloyOf(sel.tier, mix.concat(t)), hit = A && A !== alloyFor ? A.name : '';
      return `<button type="button" class="mtile ${on ? 'on' : ''}" data-action="forge-alloy" data-tier="${t}" aria-pressed="${on}" ${!on && (full || why || have < want) ? 'disabled' : ''}><i>${ic(O.key)}</i><b>${esc(D.WEAPON_TIERS[t].name)}</b><span class="mn">${num(have)}<small>/${want}</small></span><small>${why ? esc(why) : esc(fxText(O.fx)) + (hit ? `<em class="al-hit">◆${esc(hit)}</em>` : '')}</small></button>`;
    };
    const o = sel.open;
    const rows = [
      pickRow('forge', 'kind', '1', '種類', kind ? (kind === 'weapon' ? '武器' : '防具') : '', o === 'kind', '', () =>
        `<div class="seg" role="group" aria-label="作るものの種類"><button type="button" data-action="forge-kind" data-kind="weapon" aria-pressed="${kind === 'weapon'}">武器</button><button type="button" data-action="forge-kind" data-kind="armor" aria-pressed="${kind === 'armor'}">防具</button></div>`),
      pickRow('forge', 'type', '2', '形態', type ? typeImg(type) + esc(typeName(type)) : '', o === 'type', kind ? '' : '先に種類を選ぶ', () =>
        kind === 'weapon' ? `<div class="wtypes" role="group">${D.WEAPON_ORDER.map(t => `<button type="button" class="wtype ${t === type ? 'on' : ''}" aria-pressed="${t === type}" data-action="armory-type" data-type="${t}">${typeImg(t)}${esc(D.WEAPONS[t].name)}</button>`).join('')}</div>${type ? `<p class="fnote">${esc(D.WEAPON_NOTES[type] || '')}</p>` : ''}`
          : `${armorTabs(type, 'armory-atype')}${type ? `<p class="fnote">${esc(D.ARMORS[type].note)}</p>` : ''}`),
      pickRow('forge', 'method', '3', '方法', M ? esc(M.name) : '', o === 'method', '', () =>
        `<p class="pk-help">工程の順と、できあがりのくせが変わる</p><div class="mcards">${D.FORGE_METHOD_ORDER.map(methodBtn).join('')}</div>`),
      pickRow('forge', 'mat', '4', '材料', sel.tier != null && Nt ? `${gradeTag(baseG(sel.tier))}${esc(tierName(sel.tier))}${Nt.mats ? (sel.mat ? `・${ic(sel.mat)}${esc(D.MATERIALS[sel.mat].name)}` : '・<span class="pk-empty">魔物の素材を選ぶ</span>') : ''}` : '', o === 'mat', type ? '' : '先に形態を選ぶ', () =>
        `<p class="sub-h">鉱石 </p><div class="tcards">${tiers.map(tierBtn).join('')}</div>
        ${Nt && Nt.mats ? `<p class="sub-h">魔物の素材 <span class="muted">${Nt.mats}個つかう・種類で＋α の効き目がつく</span></p>
        ${mats.length ? `<div class="mtiles">${mats.map(k => { const Mt = D.MATERIALS[k], n = Game.matCount(k); return `<button type="button" class="mtile ${k === sel.mat ? 'on' : ''}" data-action="forge-mat" data-mat="${k}" aria-pressed="${k === sel.mat}" ${n < Nt.mats ? 'disabled' : ''}><i>${ic(k)}</i><b>${esc(Mt.name)}</b><span class="mn">×${n}</span><small>${esc(D.MAT_FAMS[Mt.fam].text(Mt.grade))}</small></button>`; }).join('')}</div>`
          : '<p class="note">魔物の素材がない（塔の中で魔物を倒すと手に入る）</p>'}` : ''}`),
      pickRow('forge', 'alloy', '5', '混ぜる鉱石', mix.length ? `${mix.map(t => ic(D.ALLOY_ORE[t].key) + esc(D.WEAPON_TIERS[t].name)).join('・')}${alloyFor ? `<small>${esc(alloyFor.name)}になる</small>` : ''}` : sel.tier ? '<span class="muted">なし</span>' : '', o === 'alloy', sel.tier == null ? '先に材料を選ぶ' : sel.tier ? '' : '木には混ぜられない', () =>
        `<p class="pk-help">2つまで・なくてもよい。主な鉱石より格上の鉱石を混ぜると、もとの等級が1つ上がる</p><div class="mtiles">${Object.keys(D.ALLOY_ORE).map(Number).filter(t => t !== sel.tier).map(alloyTile).join('')}</div>`),
      pickRow('forge', 'smith', '6', '作る英雄', sel.smith ? `${SP.faceImg(sel.smith)}${esc(nameOf(sel.smith))}<small>${esc(smithText(sel.smith))}</small>` : '', o === 'smith', smiths.length ? '' : '鍛冶のできる英雄がいない', () =>
        `<p class="pk-help">腕がいいほどミニゲームが楽になる</p><div class="seg smiths" role="group" aria-label="鍛冶をする英雄">${smiths.map(id => `<button type="button" data-action="forge-smith" data-id="${id}" aria-pressed="${id === sel.smith}">${SP.faceImg(id)}${esc(nameOf(id))}<small>${esc(smithText(id))}</small></button>`).join('')}</div>`),
      pickRow('forge', 'diff', '7', '難易度', sel.diff != null ? `${esc(D.CRAFT_DIFF[sel.diff].name)}<small>${sel.diff + 1}工程</small>` : '', o === 'diff', '', () =>
        `<p class="pk-help">難しいほど工程が増え、等級を上まで上げられる</p>${diffButtons('forge-diff', sel.diff, (i) => Nt ? Game.forgeMaxGrade(kind, sel.tier, i, mUse, Nt.mats && sel.mat ? sel.mat : undefined, mix) : null)}`),
    ].join('');
    const foot = `<div class="modal-actions"><button type="button" class="btn" data-action="inventory">武器と防具</button><button type="button" class="btn" data-action="weapon-list" data-from="armory">種類の一覧</button></div>`;
    if (!smiths.length) return `<div class="picks">${rows}</div><p class="note">鍛冶のできる英雄がいない。英雄が鍛冶場で働くと、鍛冶を覚えていく</p>${foot}`;
    if (missing.length) {
      return `<div class="picks">${rows}</div>
      <div class="forge-card pending"><div class="fc-icon">${kind && type ? (kind === 'weapon' ? SP.weaponImg({ type, tier: sel.tier == null ? 1 : sel.tier, mat: Nt && Nt.mats ? sel.mat : null }, 'big') : SP.armorImg(type, sel.tier, 'big', Nt && Nt.mats ? sel.mat : null)) : '<span class="fc-q">？</span>'}</div>
        <div class="fc-body"><b class="fc-name">${kind && type && sel.tier != null ? esc(Game.equipName(kind, type, sel.tier, Nt && Nt.mats ? sel.mat : null, null, mix)) : '作るものを選ぶ'}</b></div>
        <button type="button" class="btn btn-gold fc-go" data-action="forge-go" disabled>鍛える<small>${esc(missingText(missing))}</small></button></div>${foot}`;
    }
    const block = Game.forgeBlock(kind, type, sel.tier, sel.mat, sel.smith, method, mix);
    const preview = Game.equipName(kind, type, sel.tier, Nt.mats ? sel.mat : null, null, mix);
    const need = Object.assign({}, Nt.need);
    if (Nt.mats && sel.mat) need[sel.mat] = Nt.mats;
    const g0 = baseG(sel.tier, mix), gMax = Game.forgeMaxGrade(kind, sel.tier, sel.diff, method, Nt.mats ? sel.mat : null, mix), gLow = Math.max(0, Math.min(g0, gMax));
    const effect = kind === 'weapon' ? `攻撃 +${Math.round(D.gradeAtk(gLow) * 100)}〜${Math.round(D.gradeAtk(gMax) * 100)}%` : armorEffect(sel.tier, type, gLow) + ' から';
    const bonus = Nt.mats && sel.mat ? D.MAT_FAMS[D.MATERIALS[sel.mat].fam].text(D.MATERIALS[sel.mat].grade) : '';
    const fits = kind === 'weapon' ? D.WEAPONS[type].classes : D.ARMORS[type].fits;
    const P = Game.forgeGameParams(sel.diff, sel.smith, method);
    return `<div class="picks">${rows}</div>
      <div class="forge-card">
        <div class="fc-icon">${kind === 'weapon' ? SP.weaponImg({ type, tier: sel.tier, mat: Nt.mats ? sel.mat : null }, 'big') : SP.armorImg(type, sel.tier, 'big', Nt.mats ? sel.mat : null)}</div>
        <div class="fc-body"><b class="fc-name">${esc(preview)}</b>
          <p class="fc-grade">等級 ${gradeTag(Math.max(0, Math.min(g0 - 2, gMax)))}〜${gradeTag(gMax)} <small class="muted">もとは ${D.GRADES[g0]}</small></p>
          <p class="fc-eff">${esc(effect)}${bonus ? `<em>＋${esc(bonus)}</em>` : ''}</p>
          ${mix.length ? `<p class="fc-eff fc-mix"><em>${alloyFor ? esc(alloyFor.name) : '混ぜた鉱石'}: ${esc(fxText(Game.alloyFx(sel.tier, mix)))}</em></p>` : ''}
          <p class="fc-fit">${esc(M.name)}・合う職業: ${fits.map(c => esc(D.CLASSES[c].name)).join('・')}</p></div>
        ${g0 + D.CRAFT_DIFF[sel.diff].raise >= D.EPI_G ? sRuleHTML(sel.diff, Nt.mats ? sel.mat : null) : ''}
        ${costChips(need)}
        ${P ? `<p class="fc-assist">${SP.faceImg(sel.smith)}<span><b>${esc(nameOf(sel.smith))}</b>が手伝う（${esc(smithText(sel.smith))}）<br>${esc(craftAssist(P))}</span></p>` : ''}
        <button type="button" class="btn btn-gold fc-go" data-action="forge-go" ${block ? 'disabled' : ''}>鍛える<small>${block ? esc(lackText(block)) : `ミニゲーム・${esc(D.CRAFT_DIFF[sel.diff].name)}・工程 ${sel.diff + 1}・最高 ${D.GRADES[gMax]}`}</small></button>
        <button type="button" class="btn btn-small fc-auto" data-action="forge-auto" ${block ? 'disabled' : ''}>おまかせで作る<small>ミニゲームなし・腕と運で ${autoRange(g0)}</small></button>
        <details class="fc-ranks"><summary>等級と効き目</summary>
          ${gradeTable(kind)}
          <p class="muted small">等級は、鉱石のもとの等級に、ミニゲームの点と作る英雄の腕の分を足して決まる。難しい難易度ほど、よくない鉱石でも上の等級まで上げられる。S- からは条件があり、満たさなければ A+ で止まる（おまかせも A+ まで）</p></details>
      </div>${foot}`;
  }

  // ---------- 第74版: 錬金場（ポーション作り）。種類・材料（薬草）・作る英雄・難易度で、等級と作れる数が決まる ----------
  function alchText(id) { const R = Game.alchRank(id); return R.r >= 0 ? `${D.ART_RANKS[R.r].name}錬金 Lv${R.lv}` : R.r === -1 ? `錬金 覚えかけ ${R.progress || 0}/${D.ART_LEARN}` : '錬金 はじめて'; }
  const healPct = (key, g) => Math.round(D.potionHeal(key, g) * 100);
  function potionStock() {
    return Object.entries(D.POTIONS).filter(([k]) => S().potions[k] > 0).map(([k, p]) => {
      const gs = (S().potionG && S().potionG[k]) || [];
      const groups = [];
      for (const g of gs) { const last = groups[groups.length - 1]; if (last && last.g === g) last.n++; else groups.push({ g, n: 1 }); }
      return `<span class="pstock">${ic(k)}${esc(p.name)} ${S().potions[k]}<small>${groups.map(x => gradeTag(x.g) + (x.n > 1 ? '×' + x.n : '')).join(' ')}</small></span>`;
    }).join('');
  }
  function alchemyHTML() {
    const alchs = Game.alchemists();
    const sel = brewSel;
    if (sel.alch && !alchs.includes(sel.alch)) sel.alch = null;
    if (sel.key && !Game.canBrew(sel.key)) sel.key = null;
    if (sel.extra && !(Game.matCount(sel.extra) > 0)) sel.extra = undefined;
    const key = sel.key, Pt = key ? D.POTIONS[key] : null;
    const H = sel.extra ? D.MATERIALS[sel.extra] : null;
    const missing = [!key && '種類', sel.extra === undefined && '材料', !sel.alch && '作る英雄', sel.diff == null && '難易度'].filter(Boolean);
    const shown = alchs.slice(0, 8);
    if (sel.alch && !shown.includes(sel.alch)) shown.push(sel.alch);
    const potBtn = (k) => {
      const p = D.POTIONS[k], lock = !Game.canBrew(k);
      return `<button type="button" class="mcard pcard ${k === key ? 'on' : ''} ${lock ? 'off' : ''}" data-action="brew-key" data-key="${k}" aria-pressed="${k === key}" ${lock ? 'disabled' : ''}><span class="mc-i">${ic(k)}</span><b>${esc(p.name)}</b><small>${lock ? '錬金場Lv' + p.lv + 'が必要' : `${gradeTag(D.POTION_BASE_G[k])}HP ${healPct(k)}% 回復・薬草 ${D.POTION_HERB[k]}`}</small></button>`;
    };
    const herbTile = (k) => {
      if (!k) return `<button type="button" class="mtile ${sel.extra === '' ? 'on' : ''}" data-action="brew-extra" data-mat="" aria-pressed="${sel.extra === ''}"><i>${ic('herb')}</i><b>薬草だけ</b><span class="mn"></span><small>足さない</small></button>`;
      const Mt = D.MATERIALS[k], n = Game.matCount(k);
      return `<button type="button" class="mtile ${k === sel.extra ? 'on' : ''}" data-action="brew-extra" data-mat="${k}" aria-pressed="${k === sel.extra}" ${n < 1 ? 'disabled' : ''}><i>${ic(k)}</i><b>＋${esc(Mt.name)}</b><span class="mn">×${n}</span><small>${esc(Mt.note)}</small></button>`;
    };
    const o = sel.open;
    const rows = [
      pickRow('brew', 'key', '1', '種類', Pt ? `${ic(key)}${esc(Pt.name)}${gradeTag(D.POTION_BASE_G[key])}` : '', o === 'key', '', () => `<div class="mcards">${Object.keys(D.POTIONS).map(potBtn).join('')}</div>`),
      pickRow('brew', 'extra', '2', '材料', key && sel.extra !== undefined ? `${ic('herb')}薬草 ${D.POTION_HERB[key]}${H ? ` ＋ ${ic(sel.extra)}${esc(H.name)}` : ''}` : '', o === 'extra', key ? '' : '先に種類を選ぶ', () =>
        `<p class="pk-help">薬草を ${D.POTION_HERB[key]}つかう（持っている ${Game.matCount('herb')}・農場で採れる）。めずらしい薬草を 1 つ足すと強くなる</p>
        <div class="mtiles">${[''].concat(Game.herbs()).map(herbTile).join('')}</div>`),
      pickRow('brew', 'alch', '3', '作る英雄', sel.alch ? `${SP.faceImg(sel.alch)}${esc(nameOf(sel.alch))}<small>${esc(alchText(sel.alch))}</small>` : '', o === 'alch', shown.length ? '' : '作れる英雄がいない（けがをしている）', () =>
        `<p class="pk-help">だれでも作れる。作るほど錬金の腕が上がる</p><div class="seg smiths" role="group" aria-label="ポーションを作る英雄">${shown.map(id => `<button type="button" data-action="brew-alch" data-id="${id}" aria-pressed="${id === sel.alch}">${SP.faceImg(id)}${esc(nameOf(id))}<small>${esc(alchText(id))}</small></button>`).join('')}</div>`),
      pickRow('brew', 'diff', '4', '難易度', sel.diff != null ? `${esc(D.CRAFT_DIFF[sel.diff].name)}<small>${sel.diff + 1}工程</small>` : '', o === 'diff', '', () =>
        `<p class="pk-help">難しいほど工程が増え、等級を上まで上げられる</p>${diffButtons('brew-diff', sel.diff, (i) => key ? Game.brewMaxGrade(key, sel.extra || null, i) : null)}`),
    ].join('');
    const head = `<p class="pstocks"><b>持っている</b> ${potionStock() || '<span class="muted">まだない</span>'} <span class="muted">${Game.potionTotal()} / ${Game.potionCap()}</span></p>`;
    if (missing.length) {
      return `${head}<div class="picks">${rows}</div>
      <div class="forge-card alch-card pending"><div class="fc-icon pot-icon">${key ? ic(key) : '<span class="fc-q">？</span>'}</div>
        <div class="fc-body"><b class="fc-name">${Pt ? esc(Pt.name) : '作るものを選ぶ'}</b></div>
        <button type="button" class="btn btn-gold fc-go brew-go" data-action="brew-go" disabled>調合する<small>${esc(missingText(missing))}</small></button></div>`;
    }
    const block = Game.brewBlock(key, sel.extra || null, sel.alch);
    const need = Game.brewNeed(key, sel.extra || null);
    const g0 = D.POTION_BASE_G[key] + (H && H.g || 0), gMax = Game.brewMaxGrade(key, sel.extra || null, sel.diff);
    const P = Game.brewParams(sel.diff, sel.alch);
    const room = Game.potionCap() - Game.potionTotal();
    return `${head}<div class="picks">${rows}</div>
      <div class="forge-card alch-card">
        <div class="fc-icon pot-icon">${ic(key)}</div>
        <div class="fc-body"><b class="fc-name">${esc(Pt.name)}${H ? `<small class="muted">＋${esc(H.name)}</small>` : ''}</b>
          <p class="fc-grade">等級 ${gradeTag(Math.max(0, g0 - 2))}〜${gradeTag(gMax)} <small class="muted">もとは ${D.GRADES[g0]}</small></p>
          <p class="fc-eff">HP ${healPct(key, Math.max(0, g0 - 2))}〜${healPct(key, gMax)}% 回復<em>作れる数 1〜${Math.max(1, Math.min(room, 3 + (H && H.n || 0)))}</em></p>
          <p class="fc-fit">戦いの中で英雄が自分で使う（強い等級のものから）</p></div>
        ${costChips(need)}
        <p class="fc-assist">${SP.faceImg(sel.alch)}<span><b>${esc(nameOf(sel.alch))}</b>が作る（${esc(alchText(sel.alch))}）<br>${esc(craftAssist(P))}</span></p>
        <button type="button" class="btn btn-gold fc-go brew-go" data-action="brew-go" ${block ? 'disabled' : ''}>調合する<small>${block ? esc(lackText(block)) : `ミニゲーム・${esc(D.CRAFT_DIFF[sel.diff].name)}・工程 ${sel.diff + 1}・最高 ${D.GRADES[gMax]}`}</small></button>
        <button type="button" class="btn btn-small fc-auto brew-auto" data-action="brew-auto" ${block ? 'disabled' : ''}>おまかせで作る<small>ミニゲームなし・腕と運で ${D.GRADES[Math.max(0, g0 - 1)]}〜${D.GRADES[Math.min(D.GRADE_MAX, g0 + 1)]}</small></button>
        <details class="fc-ranks"><summary>等級と作れる数</summary>
          <p class="muted small">等級は、ポーションのもとの等級に、ミニゲームの点と作る英雄の腕の分、めずらしい薬草の分を足して決まる。等級が 1 つ上がるごとに回復が 4% 多い。ミニゲームで 60 点以上なら 2 つ、90 点以上なら 3 つできる</p></details>
      </div>`;
  }
  function brewGameModal() {
    const key = brewSel.key, aid = brewSel.alch;
    if (!key || brewSel.extra === undefined || !aid || brewSel.diff == null) { toast('まだ選んでいない欄があります'); return; }
    const block = Game.brewBlock(key, brewSel.extra || null, aid);
    if (block) { toast(lackText(block)); return; }
    const P = Game.brewParams(brewSel.diff, aid);
    openModal(`<div class="bhead"><div class="bhead-t"><h2 id="modal-title">調合 <span class="muted">${esc(D.POTIONS[key].name)}</span></h2></div></div>
      <div id="forge-game"></div>`, { locked: true, focus: '.fg-act', onClose: () => { if (window.CraftGame && CraftGame.current) CraftGame.current.stop(); } });
    const host = $('#forge-game');
    CraftGame.start(host, P, { scene: 'alchemy', kind: key, tint: { lesser: 0.05, mid: 0.4, high: 0.8 }[key],
      helper: `${SP.faceImg(aid)}<span><b>${esc(nameOf(aid))}</b>が作る（${esc(alchText(aid))}）・${esc(craftAssist(P))}</span>`,
      onDone: (res) => {
        const r = Game.brewPotion(key, brewSel.extra || null, aid, { diff: brewSel.diff, score: res.score });
        if (!r.ok) { openModal(`<p class="note">${esc(lackText(r.reason))}</p>${close}`); return; }
        renderWallet();
        brewResult(r, res);
      } });
    const b = $('.fg-act', host); if (b) b.focus({ preventScroll: true });
  }
  function brewResult(r, res) {
    const diff = brewSel.diff, p = D.POTIONS[r.key];
    const up = r.alchUp ? (r.alchUp.learned ? '錬金を覚えた' : r.alchUp.evolved ? r.alchUp.name + 'になった' : '錬金の腕が上がった') : '';
    const top = Game.brewMaxGrade(r.key, r.extra, diff);
    if (window.Sound) window.Sound.play(r.raise >= 4 ? 'promote' : r.raise >= 1 ? 'reveal' : 'cardFlip');
    openModal(`<div class="forge-result gr-${D.GRADES[r.g][0]}">
        <p class="fr-rank">${gradeBadge(r.g)}<span>${raiseText(r, diff)}</span></p>
        <div class="fr-item"><div class="fc-icon pot-icon">${ic(r.key)}</div><div><b class="fr-name">${esc(p.name)} ×${r.n}</b>
          <p class="fr-eff">HP ${healPct(r.key, r.g)}% 回復</p>
          <p class="muted small">もとの等級 ${D.GRADES[D.POTION_BASE_G[r.key]]} → ${r.raise >= 0 ? '+' : ''}${r.raise}${r.extra ? `・${esc(D.MATERIALS[r.extra].name)}` : ''}</p></div></div>
        ${partsTable(res, `（${esc(D.CRAFT_DIFF[diff].name)}・${esc(nameOf(r.alch))}の腕 +${Math.round(D.FORGE_SKILL.points * Game.alchSkill(r.alch))}）`)}
        ${r.g >= top && diff < D.CRAFT_DIFF.length - 1 ? `<p class="note">この難易度の最高の等級。もっと上は「${esc(D.CRAFT_DIFF[diff + 1].name)}」から</p>` : ''}
        ${up ? `<p class="note">${esc(nameOf(r.alch))}: ${esc(up)}</p>` : ''}
      </div>
      <div class="modal-actions"><button type="button" class="btn btn-gold" data-action="brew-again">続けて作る</button><button type="button" class="btn btn-small" data-action="close">閉じる</button></div>`);
  }
  function storageHTML() {
    const lv = Game.buildingLv('storage');
    const cap = D.RES_CAP[Math.max(1, lv)];
    const synth = Object.entries(D.SYNTH).map(([k, R]) => {
      const max = Game.synthMax(k), M = D.MATERIALS[k];
      return `<div class="recipe ${Game.canSynth(k) ? '' : 'off'}">
        <div class="rc-out"><i>${ic(k)}</i><b>${esc(M.name)}</b><small>持っている ${Game.matCount(k)}</small></div>
        <div class="rc-in"><p class="rc-desc">${esc(R.desc)}</p>${costChips(R.from)}</div>
        ${Game.canSynth(k) ? `<div class="rc-btns"><button type="button" class="btn btn-small btn-gold" data-action="synth" data-key="${k}" data-n="1" ${max >= 1 ? '' : 'disabled'}>1つ作る</button><button type="button" class="btn btn-small" data-action="synth" data-key="${k}" data-n="${Math.max(1, max)}" ${max >= 2 ? '' : 'disabled'}>まとめて ${max}</button></div>` : `<span class="rc-lock">倉庫Lv${R.lv}が必要</span>`}
      </div>`;
    }).join('');
    const mats = Object.keys(D.MATERIALS).filter(k => D.MATERIALS[k].fam && Game.matCount(k) > 0).sort((a, b) => D.MATERIALS[a].grade - D.MATERIALS[b].grade);
    const res = D.RES_KEYS.map(k => { const v = resNum(k); return `<div class="rtile ${v >= cap ? 'full' : ''}"><i>${ic(k)}</i><b>${esc(D.RESOURCES[k].name)}</b><span>${num(v)}<small>/${num(cap)}</small></span><s style="--p:${Math.min(100, v / cap * 100)}%"></s></div>`; }).join('');
    return `<h3 class="fstep">合成</h3><div class="recipes">${synth}</div>
      <h3 class="fstep">魔物の素材<span class="muted">装備の「＋α」に使う</span></h3>
      ${mats.length ? `<div class="mtiles">${mats.map(k => { const M = D.MATERIALS[k]; return `<div class="mtile"><i>${ic(k)}</i><b>${esc(M.name)}</b><span class="mn">×${Game.matCount(k)}</span><small>${esc(D.MAT_FAMS[M.fam].text(M.grade))}</small></div>`; }).join('')}</div>` : '<p class="note">まだない。塔で魔物を倒すと手に入る</p>'}
      <h3 class="fstep">薬草<span class="muted">農場で採れる・ポーションの材料</span></h3>
      <div class="mtiles">${['herb'].concat(Game.herbs()).map(k => { const M = D.MATERIALS[k]; return `<div class="mtile"><i>${ic(k)}</i><b>${esc(M.name)}</b><span class="mn">×${Game.matCount(k)}</span><small>${esc(M.note || 'ポーションの材料')}</small></div>`; }).join('')}</div>
      <h3 class="fstep">物資<span class="muted">種類ごとに ${num(cap)} までためておける</span></h3>
      <div class="rtiles">${res}</div>`;
  }
  /** 第56版: 持っている武器と防具（画面下の「武器」）。倉庫の物は英雄に持たせられる */
  let invTab = 'weapon', invPick = null;
  function inventoryModal(tab) {
    if (tab) invTab = tab;
    const s = S();
    const heroIds = Object.keys(s.heroes);
    const list = [];
    if (invTab === 'weapon') {
      for (const id of heroIds) { const w = Game.owned(id).weapon; if (w) list.push({ it: w, holder: id }); }
      for (const it of Game.weaponItems()) list.push({ it });
    } else {
      for (const id of heroIds) { const a = Game.armorOf(id); if (a) list.push({ it: a, holder: id }); }
      for (const it of s.items.filter(x => x.kind === 'armor')) list.push({ it });
    }
    list.sort((a, b) => b.it.tier - a.it.tier || (b.it.q || 0) - (a.it.q || 0));
    const card = ({ it, holder }) => {
      const w = invTab === 'weapon';
      const ep = D.epithet(it);
      const eff = w ? `攻撃 +${weaponPct(it)}%` : armorEffect(it.tier, it.type || 'mail', gradeOf(it));
      const note = itemNote(it);
      const picking = !holder && invPick === it.uid;
      const who = holder ? `<span class="inv-who">${SP.faceImg(holder)}${esc(nameOf(holder))}が装備中</span>` : '<span class="inv-who store">倉庫</span>';
      const heroes = picking ? `<div class="inv-heroes">${heroIds.map(id => `<button type="button" class="chip" data-action="inv-give" data-id="${id}" data-uid="${it.uid}">${SP.faceImg(id)}${esc(nameOf(id))}${w ? (Game.weaponFits(id, it) ? '<small class="wt ok">合う</small>' : '<small class="wt bad">合わない</small>') : (D.ARMORS[it.type || 'mail'].fits.includes(D.heroById[id].cls) ? '<small class="wt ok">向いている</small>' : '')}</button>`).join('')}</div>` : '';
      return `<li class="inv-item ${holder ? 'held' : ''}"><div class="inv-icon">${w ? SP.weaponImg(it, 'big') : SP.armorImg(it.type || 'mail', it.tier, 'big', it.mat)}</div>
        <div class="inv-body"><b class="inv-name">${rankTag(it)}${nameHTML(it)}</b>${ep ? `<p class="inv-lore">${ep.title ? esc(ep.title) + '。' : ''}${esc(D.itemDesc(it)[0])}<small>${esc(Game.plainName(it))}</small></p>` : ''}<p class="inv-eff">${esc(eff)}${note ? `<em>${esc(note)}</em>` : ''}</p>
          <p class="inv-meta">${who}${it.smith ? `<span class="muted">${esc(it.smith)}作</span>` : ''}</p>${heroes}</div>
        ${holder ? '' : `<button type="button" class="btn btn-small" data-action="inv-pick" data-uid="${it.uid}" aria-expanded="${picking}">${picking ? 'やめる' : '持たせる'}</button>`}</li>`;
    };
    openModal(`<h2 id="modal-title">武器と防具 </h2>
      <div class="seg" role="tablist" aria-label="種類"><button type="button" data-action="inv-tab" data-tab="weapon" aria-pressed="${invTab === 'weapon'}">武器</button><button type="button" data-action="inv-tab" data-tab="armor" aria-pressed="${invTab === 'armor'}">防具</button></div>
      ${list.length ? `<ul class="inv-list">${list.map(card).join('')}</ul>` : `<p class="note">まだ${invTab === 'weapon' ? '武器' : '防具'}を持っていない。鍛冶場で鍛冶の英雄が作る</p>`}
      ${Game.buildingLv('armory') ? '<div class="modal-actions"><button type="button" class="btn" data-action="building" data-key="armory">鍛冶場へ</button></div>' : ''}
      ${close}`);
  }

  // ---------- 第6版: 物資の施設・陣地・物資の一覧 ----------
  function prodHTML(key) {
    const lv = Game.buildingLv(key);
    const per = D.PRODUCTION[key];
    if (!lv) return `<p class="muted">建てると${Object.keys(per).map(r => D.RESOURCES[r].name).join('と')}を作れる</p>`;
    const workers = Game.workersAt(key);
    const cap = Game.resCap();
    const rows = Object.entries(per).map(([r, p]) => `<div class="prod-row ${p.min && lv < p.min ? 'locked' : ''}"><span class="pi">${ic(r)}</span><span>${D.RESOURCES[r].name}<b>${num(resNum(r))}</b><small>/ ${num(cap)}</small></span>
      <i class="meter"><b style="width:${Math.min(100, resNum(r) / cap * 100)}%"></b></i><em>${p.min && lv < p.min ? `Lv${p.min}から` : `+${Math.round((p.base * lv + p.worker * workers.length) * 60 * 10) / 10}/時`}</em></div>`).join('')
      + (key === 'mine' ? `<div class="prod-row"><span class="pi">${ic('gems')}</span><span>魔晶石（召喚の石）<b>${num(S().gems)}</b></span><i class="meter"></i><em>+${Math.round((D.MINE_GEMS.base * lv + D.MINE_GEMS.worker * workers.length) * 60 * 10) / 10}/時</em></div>` : '');
    return `<div class="prod">${rows}</div>
      <p class="muted">働いている英雄 ${workers.length ? workers.map(id => faceHTML(id)).join('') : 'なし'}</p>
      <p class="muted">城壁 Lv${Game.fortLv('wall')} まで上げられる</p>
      <div class="modal-actions"><button type="button" class="btn btn-small" data-action="fort">陣地を広げる</button><button type="button" class="btn btn-small" data-action="supplies">物資の一覧</button></div>`;
  }
  function fortEffect(k, lv) {
    if (k === 'wall') return `畑・製材所・採掘場 Lv${lv}まで`;
    if (!lv) return 'なし';
    return `偵察 +${lv * 1.5}マス${lv >= 3 ? '・手掛かり' : ''}${lv >= 5 ? '・巣' : ''}`;
  }
  function fortModal(note) {
    const row = (k) => {
      const def = D.FORT[k], lv = Game.fortLv(k), info = Game.fortInfo(k);
      const btn = info.reason === 'max' ? '<p class="muted center">レベル最大</p>' : `<div class="upgrade"><span>${esc(fortEffect(k, lv))} → <b>${esc(fortEffect(k, info.next))}</b></span>
        <button type="button" class="btn btn-small ${info.can ? 'btn-gold' : ''}" data-action="fort-build" data-key="${k}" ${info.can ? '' : 'disabled'}>Lv${info.next}<small>${info.reason === 'floor' ? info.req + '階クリア' : costHTML(info.cost)}</small></button></div>`;
      return `<section class="fort-row"><h3>${def.name} <span class="muted">Lv${lv}</span></h3><p class="muted">${esc(def.desc)}</p>${btn}</section>`;
    };
    openModal(`<h2 id="modal-title">陣地</h2>
      ${note ? `<p class="note">${esc(note)}</p>` : ''}
      
      ${row('wall')}${row('tower')}${close}`);
  }
  function suppliesModal() {
    const cap = Game.resCap();
    const ph = Game.productionPerHour();
    const rows = D.RES_KEYS.map(k => `<div class="prod-row"><span class="pi">${ic(k)}</span><span>${D.RESOURCES[k].name}<b>${num(resNum(k))}</b><small>/ ${num(cap)}</small></span>
      <i class="meter"><b style="width:${Math.min(100, resNum(k) / cap * 100)}%"></b></i><em class="${ph[k] < 0 ? 'neg' : ''}">${ph[k] >= 0 ? '+' : ''}${Math.round(ph[k])}/時</em></div>`).join('');
    openModal(`<h2 id="modal-title">物資</h2>
      ${S().hungry ? '<p class="note">食料が尽きている。英雄は空腹で、訓練しても伸びず、信頼度が下がっていく</p>' : ''}
      <div class="prod">${rows}</div>
      
      <div class="big-actions">${D.PROD_BUILDINGS.map(k => `<button type="button" class="btn" data-action="building" data-key="${k}">${D.BUILDINGS[k].name}<small>${Game.buildingLv(k) ? 'Lv' + Game.buildingLv(k) : '未建設'}</small></button>`).join('')}</div>
      <div class="modal-actions"><button type="button" class="btn" data-action="building" data-key="storage">倉庫</button><button type="button" class="btn" data-action="fort">陣地</button></div>${close}`);
  }

  function doBuild(key) {
    const r = Game.build(key);
    if (!r.ok) { toast(r.reason === 'floor' ? `${r.req}階クリアで解放` : lackText(r.reason)); return; }
    renderWallet();
    Room.refresh();
    modalOnClose = null;
    buildingModal(key, r.isNew ? '建てた' : 'Lv' + r.lv + ' になった');
  }

  function plazaHTML() {
    const s = S();
    const pp = (p) => ({ food: p.data.food || 0, mana: p.data.mana || 0 });   // 第57版: 金貨は使わない
    const props = s.proposals.map(p => `<li>${faceHTML(p.heroId)}<span class="pt">${esc(Game.proposalText(p))}${p.data.mana || p.data.food ? ` <small>${costHTML(pp(p), '')}</small>` : ''}</span>
      <button type="button" class="btn btn-small btn-gold" data-action="prop-yes" data-pid="${p.id}" ${Game.lack(pp(p)) ? 'disabled' : ''}>受ける</button>
      <button type="button" class="btn btn-small" data-action="prop-no" data-pid="${p.id}">断る</button></li>`).join('');
    const quarrels = s.quarrels.map(q => `<li><button type="button" class="btn btn-small" data-action="quarrel" data-qid="${q.id}">${esc(nameOf(q.a))}と${esc(nameOf(q.b))}の喧嘩を仲裁する</button></li>`).join('');
    const bad = Game.badPairs().slice(0, 5).map(b => `<li>${faceHTML(b.a)}${faceHTML(b.b)}<span>${esc(nameOf(b.a))}・${esc(nameOf(b.b))}</span><b class="rel-bad">仲 ${b.rel}</b></li>`).join('');
    const log = s.log.slice(-6).reverse().map(l => `<li class="lg-${l.kind}">${esc(l.text)}</li>`).join('');
    return `${props ? `<h3>提案</h3><ul class="props">${props}</ul>` : '<p class="muted">提案はない</p>'}
      ${quarrels ? `<h3>喧嘩</h3><ul class="plain">${quarrels}</ul>` : ''}
      ${bad ? `<h3>仲の悪い英雄</h3><ul class="pairs">${bad}</ul><p class="muted">仲がとても悪いと、塔の中で裏切ることがある</p>` : ''}
      ${log ? `<h3>最近の出来事</h3><ul class="log-list">${log}</ul>` : ''}`;
  }

  function trainingHTML() {
    const ids = Game.ownedList();
    const rows = ids.map(id => {
      const h = Game.owned(id), tal = Game.talents(id);
      return `<li class="${h.activity === 'train' ? 'on' : ''}">${faceHTML(id)}<span class="tn">${esc(nameOf(id))}<small>${h.activity === 'train' ? '訓練中' : esc(actName(h))}</small></span>
        ${D.STAT_KEYS.map(k => `<span class="tal t${tal[k]}" title="${D.STAT_NAMES[k]}: 才能 ${D.TALENT_NAMES[tal[k]]}・+${pct(h.bonus[k] || 0)}%（上限 ${pct(Game.bonusCap(id, k))}%）">${D.STAT_NAMES[k].slice(0, 1)}<b>${D.TALENT_NAMES[tal[k]]}</b><i>+${pct(h.bonus[k] || 0)}</i></span>`).join('')}</li>`;
    }).join('');
    return `<p class="muted">才能のない能力（—）は伸びない</p><ul class="train-list">${rows}</ul>`;
  }

  function memorialModal() {
    const list = S().fallen.slice().reverse();
    const cause = (f) => f.cause === 'murder' ? `${esc(f.by)}に殺された` : f.cause === 'betrayal' ? `${f.floor}階で${esc(f.by)}に裏切られた` : `${f.floor}階`;
    openModal(`<h2 id="modal-title">慰霊碑</h2>
      <ul class="memorial">${list.map(f => `<li>${SP.faceImg(f.id, 'mono')}<span><b>${esc(f.name)}</b> ★${f.star} Lv${f.lv}<br><small>${cause(f)}</small></span></li>`).join('')}</ul>${close}`);
  }

  // ---------- 塔（次元の門から）: 1階から積み上がっていく塔 ----------
  let towerSeen = null;          // 前に塔を見たときのクリア階数（新しく積み上がった階を光らせる）
  function towerModal() {
    const s = S();
    const N = D.FLOORS.length;
    const fresh = towerSeen != null && s.cleared > towerSeen ? [towerSeen, s.cleared] : null;
    towerSeen = s.cleared;
    let rows = '';
    for (let i = N - 1; i >= 0; i--) {
      const zi = Math.floor(i / D.FLOORS_PER_ZONE);
      const cleared = i < s.cleared, current = i === s.cleared, locked = i > s.cleared;
      const w = Math.round(100 - (i / (N - 1)) * 38);
      if ((i + 1) % D.FLOORS_PER_ZONE === 0) rows += `<div class="tz ${Game.zoneCleared(zi) ? 'done' : ''} ${locked && !current ? 'fog' : ''}" style="--w:${w}%"><span>${zi * 10 + 1}–${zi * 10 + 10}階</span><b>${esc(D.ZONES[zi].name)}</b>${D.STORY && D.STORY[zi] ? `<small class="tz-ch">${esc(D.STORY[zi].title)}</small>` : ''}${Game.zoneCleared(zi) ? '<em>取り戻した</em>' : ''}</div>`;
      const just = fresh && i >= fresh[0] && i < fresh[1];
      rows += `<button type="button" class="tf ${cleared ? 'cleared' : ''} ${current ? 'current' : ''} ${locked ? 'locked' : ''} ${isBossFloor(i) ? 'boss' : ''} ${just ? 'just' : ''}" style="--w:${w}%;--d:${just ? (i - fresh[0]) * 0.12 : 0}s" data-action="floor" data-floor="${i}" ${locked ? 'disabled' : ''} aria-label="${i + 1}階${cleared ? ' クリア済み' : current ? ' 次の階' : ''}">
        <span class="tn">${i + 1}</span><span class="tw" aria-hidden="true"></span>${(() => { const m = !locked || current ? missionOf(i) : null; return m ? `<span class="tm ${m.known ? '' : 'unknown'}">${m.known ? esc(m.name) : '？'}</span>` : ''; })()}${isBossFloor(i) ? '<span class="tb" aria-hidden="true">ボス</span>' : ''}${current ? '<em>次の階</em>' : ''}</button>`;
    }
    // 第34版: 区域の大地図（試作）
    const regionBtns = Object.entries(D.REGIONS).map(([key, R]) => {
      const open = Game.regionOpen(key), st = (S().regions || {})[key];
      return `<button type="button" class="btn region-btn" data-action="region" data-key="${key}" ${open ? '' : 'disabled'}>${esc(D.ZONES[R.zone].name)}の大地図<small>${open ? `試作・探索 ${st ? st.pct : 0}%` : `${R.req}階クリアで解放`}</small></button>`;
    }).join('');
    openModal(`
      <h2 id="modal-title">${ic('tower')} 塔 <span class="muted">${s.cleared} / ${N}階</span></h2>
      <div class="region-row">${regionBtns}</div>
      <div class="tower-wrap">
        <div class="tower-meter" aria-hidden="true"><i style="height:${s.cleared / N * 100}%"></i><span style="bottom:${s.cleared / N * 100}%">${s.cleared}</span></div>
        <div class="tower-stack" id="tower-stack">
          <div class="tspire ${s.worldSaved ? 'lit' : ''}" aria-hidden="true"><i></i></div>
          ${rows}
          <div class="tbase"><span><i class="tb-isle" aria-hidden="true"></i>待機室「${esc(s.base.name)}」</span></div>
        </div>
      </div>${close}`, { back: () => buildingModal('gate'), focus: '.tf.current, .tf.cleared' });
    const stack = $('#tower-stack');
    const cur = $('.tf.current', stack) || $('.tf.cleared', stack);
    if (stack && cur) {
      const target = Math.max(0, cur.offsetTop - stack.clientHeight * 0.55);
      stack.scrollTop = fresh ? target + 160 : target;
      if (fresh) requestAnimationFrame(() => stack.scrollTo({ top: target, behavior: 'smooth' }));
    }
  }
  /** 第49版: 階の画面の物語（章のはじめの階は章の話。任務は、1〜10階とクリアした階はわかる。上の階は塔で手掛かりを集めてわかる） */
  /** 第56版: 任務の名前（わからなければ null） */
  function missionOf(i) {
    const st = D.floorStory && D.floorStory(i);
    if (!st) return null;
    const known = i < S().cleared || D.clueNeedAt(i) === 0;
    return { st, known, name: D.MISSIONS[st.kind].name, need: D.clueNeedAt(i) };
  }
  // ---------- 第64版: 案内役「灯守のミラ」（img/guide/）。表情は 0 ふつう・1 笑顔・2 驚き・3 心配・4 すねる・5 真剣 ----------
  const miraFace = (f) => `<i class="mira-face" style="--f:${f}" aria-hidden="true"></i>`;
  const miraSay = (f, html) => `<div class="mira-say">${miraFace(f)}<p class="mira-bubble">${html}</p></div>`;
  const CH_FACE = [0, 3, 3, 4, 5, 3, 5, 3, 2, 5];          // 章の始まりのミラの表情（章ごと）
  /** 第49版: 階の画面の物語。第56版: 長いので、たたんでおき、開くと読める */
  function storyBoxHTML(i) {
    const m = missionOf(i);
    if (!m) return '';
    const st = m.st, cleared = i < S().cleared;
    return `<details class="story-box">
      <summary>${esc(st.chapter.title)} </summary>
      ${st.k === 0 ? `<div class="mira-line">${miraFace(CH_FACE[Math.floor(i / D.FLOORS_PER_ZONE)] || 0)}<p class="story-intro">${esc(st.chapter.intro)}</p></div>` : ''}
      ${m.known ? `<div class="mira-line">${miraFace(st.kind === 'boss' ? 5 : 0)}<p class="story-brief">${esc(st.brief)}</p></div><p class="story-mission">${esc(D.missionDesc(st.kind, st.names))}</p>` : `<div class="mira-line">${miraFace(3)}<p class="story-mission muted">任務はまだわからない（上の階ほど、任務は隠されている）</p></div>`}
      ${cleared ? `<div class="mira-line">${miraFace(1)}<p class="story-done">${esc(st.done)}</p></div>` : ''}
    </details>`;
  }
  function floorInfo(i) {
    const f = D.FLOORS[i];
    const enemies = [];
    for (const w of f.waves) for (const k of w) if (!enemies.includes(k)) enemies.push(k);
    const bossKey = enemies.find(k => D.ENEMIES[k].boss);
    const first = i >= S().cleared;
    const rm = Game.difficulty().reward;
    const ids = Game.partyIds();
    const injured = S().party.filter(id => id && Game.isInjured(id));
    openModal(`
      <h2 id="modal-title">${i + 1}階 <span class="muted">${esc(f.name)}</span></h2>
      ${(() => { const m = missionOf(i); return `<div class="ftags"><span class="ftag mission ${m && m.known ? '' : 'unknown'}">任務：${m && m.known ? esc(m.name) : '？？？'}</span>${m && !m.known ? `<span class="ftag">手掛かり ${m.need} 点でわかる</span>` : ''}${bossKey ? '<span class="ftag boss">ボス</span>' : ''}${D.CLIFF_FLOORS.includes(i) || D.GATE_FLOORS.includes(i) ? '<span class="ftag">協力の階</span>' : ''}<span class="ftag">敵 Lv${f.lv}</span>${i < S().cleared ? '<span class="ftag done">クリア済み</span>' : ''}</div>`; })()}
      ${storyBoxHTML(i)}
      ${i >= D.ABYSS.from ? `<p class="note abyss-note">${esc(D.ABYSS.name)}: <b>覚醒した英雄</b>と<b>S ランクの武器</b>でないと、攻撃がほとんど通らない</p>` : ''}
      ${D.GATE_FLOORS.includes(i) ? '<p class="note">紋章の扉が2つある。<b>だれかが石板に残って扉を開け、先に通った仲間が裏の石板に乗る</b>と、全員で進める（2人以上で挑む）</p>' : ''}
      ${D.CLIFF_FLOORS.includes(i) ? '<p class="note">崖が2つある。<b>仲間を踏み台にして登り、上から引き上げないと先へ進めない</b>（2人以上で挑む）</p>' : ''}
      <p class="rewards">報酬　${ic('gold')}${num(Math.round(floorGold(i) * rm))}　${ic('shards')}${Math.round((first ? firstClearShards(i) : repeatShards(i)) * rm)}${first ? `　${ic('gems')}${Math.round(firstClearGems(i) * rm / 10) * 10}` : ''}</p>
      ${partyBoxHTML()}
      <div class="modal-actions">
        <button type="button" class="btn" data-action="party">編成</button>
        <button type="button" class="btn btn-gold" data-action="start" data-floor="${i}" ${ids.length >= (D.CLIFF_FLOORS.includes(i) || D.GATE_FLOORS.includes(i) ? 2 : 1) ? '' : 'disabled'}>挑戦</button>
      </div>`, { back: towerModal, focus: ids.length ? '[data-action="start"]' : '[data-action="party"]' });
  }
  /** 第34版: 区域の大地図に出かける前の画面 */
  function regionModal(key, msg) {
    const R = D.REGIONS[key], z = D.ZONES[R.zone];
    const st = Game.regionState(key);
    const ids = Game.partyIds();
    const ops = Game.regionOutposts(key);
    // 第35版: 出かける場所（入口か拠点）と、拠点の守り
    const startBtn = (id, label) => `<button type="button" class="chip start-chip ${st.startAt === id ? 'on' : ''}" data-action="region-from" data-key="${key}" data-id="${id == null ? '' : id}" aria-pressed="${st.startAt === id}">${label}</button>`;
    const buildRow = (op) => Object.entries(D.REGION_BUILD).map(([k, def]) => {
      const lv = op.b[k], info = Game.regionBuildInfo(key, op.id, k);
      return `<button type="button" class="btn btn-small build-btn" data-action="region-build" data-key="${key}" data-id="${op.id}" data-kind="${k}" ${info.can ? '' : 'disabled'} title="${esc(def.desc)}">${esc(def.name)} Lv${lv}${lv >= 3 ? '' : `<small>${costHTML(info.cost)}</small>`}</button>`;
    }).join('');
    openModal(`
      <h2 id="modal-title">${esc(z.name)} <span class="muted">大地図</span></h2>
      <p>英雄たちが霧の中を進み、魔物の巣を潰し、物資の箱を集める。潰した巣にはかがり火を灯して<b>拠点</b>にする。時間の制限はなく、右上の<b>「帰還」</b>でいつでも待機室へ戻れる。</p>
      <p class="muted">かがり火が消えると拠点を奪われる。</p>
      <p class="rewards">探索 ${st.pct}%　拠点 ${st.cleared.length}/12　物資の箱 ${st.taken.length}/${R.caches}　出かけた回数 ${st.runs}</p>
      ${msg ? `<p class="note gold">${esc(msg)}</p>` : ''}
      ${st.renewed && !st.runs ? '<p class="note">地図が新しくなり、探索は最初からになった。拠点の守りに使った物資は、すべて返ってくる。</p>' : ''}
      ${Object.keys(S().refund || {}).length ? `<p class="note">倉庫に空きができると届く物資 ${costHTML(S().refund)}</p>` : ''}
      <h3 class="sub">出かける場所</h3>
      <div class="start-row">${startBtn(null, '入口')}${ops.map(op => startBtn(op.id, '' + esc(op.name))).join('')}</div>
      ${ops.length ? `<h3 class="sub">拠点の守り</h3>
      <div class="outpost-list">${ops.map(op => `<details class="outpost" ${st.startAt === op.id ? 'open' : ''}><summary>${esc(op.name)}<span class="muted">柵${op.b.fence}・見張り台${op.b.tower}・罠${op.b.trap}</span></summary><div class="build-row">${buildRow(op)}</div></details>`).join('')}</div>`
      : '<p class="muted">まだ拠点がない。魔物の巣を潰すと、そこが拠点になる。</p>'}
      ${partyBoxHTML()}
      <div class="modal-actions">
        <button type="button" class="btn" data-action="party">編成</button>
        <button type="button" class="btn btn-gold" data-action="region-start" data-key="${key}" ${ids.length ? '' : 'disabled'}>出かける</button>
      </div>`, { back: towerModal, focus: ids.length ? '[data-action="region-start"]' : '[data-action="party"]' });
  }
  /** 出かける編成と、持っていく食料 */
  function partyBoxHTML() {
    const ids = Game.partyIds();
    const injured = S().party.filter(id => id && Game.isInjured(id));
    const need = ids.length * D.RATION_PER_HERO;
    return `<div class="party-faces">${S().party.map(id => faceHTML(id, id && Game.isInjured(id) ? 'inj' : '')).join('')}<span class="power">戦力 ${num(Game.partyPower())}</span></div>
      <p class="muted">持っていく食料 ${ic('food')}${need}${resNum('food') < need ? '　<span class="rel-bad">足りない（空腹で戦う・能力 -15%）</span>' : ''}${Game.fortLv('tower') ? `・見張り塔の偵察 Lv${Game.fortLv('tower')}` : ''}</p>
      ${injured.length ? `<p class="muted">けがをしている ${injured.map(nameOf).map(esc).join('・')} は行けない</p>` : ''}`;
  }
  // ---------- 第6版: 曜日のダンジョン ----------
  function dailyModal() {
    const def = Game.dailyToday();
    const left = Game.dailyTriesLeft();
    const today = new Date().getDay();
    const ids = Game.partyIds();
    const week = D.DAILY.map(d => `<span class="wd ${d.day === today ? 'on' : ''}" title="${esc(d.name)}"><b>${D.DAY_NAMES[d.day]}</b><span aria-hidden="true">${dailyIcon(d)}</span></span>`).join('');
    const tiers = D.DAILY_TIERS.map((t, i) => {
      const open = Game.dailyTierOpen(i);
      const rw = Game.dailyReward(def, i, true, 0);
      return `<button type="button" class="btn tier ${open ? '' : 'lock'}" data-action="daily-start" data-tier="${i}" ${open && left > 0 && ids.length ? '' : 'disabled'}>
        <span class="tt">${t.name}<small>Lv${t.lv}</small></span><small>${open ? costHTML(rw, '') + (def.reward.exp ? `・経験値×${def.reward.exp}` : '') : t.req + '階クリアで解放'}</small></button>`;
    }).join('');
    openModal(`
      <h2 id="modal-title">${dailyIcon(def)} ${esc(def.name)} <span class="muted">${D.DAY_NAMES[today]}曜日</span></h2>
      <div class="week" role="list" aria-label="曜日ごとのダンジョン">${week}</div>
      <p class="muted">${esc(def.desc)}</p>
      <p class="tries">今日あと <b>${left}</b> / ${Game.dailyTries()} 回</p>
      <div class="tiers">${tiers}</div>
      ${partyBoxHTML()}
      <div class="modal-actions"><button type="button" class="btn btn-small" data-action="party">編成</button></div>`, { back: () => buildingModal('gate') });
  }

  // ---------- 召喚 ----------
  function gachaModal() {
    const s = S();
    const r = Game.gachaRates();
    openModal(`
      <h2 id="modal-title">${ic('summon')} 召喚</h2>
      <div class="portal-card"><div class="summon-art" aria-hidden="true"><span class="sa-glow"></span><img class="sa-base" src="img/summon_base.webp" alt=""><span class="sa-gemglow"></span><img class="sa-gem" src="img/summon_gem.webp" alt=""><span class="sa-motes">${'<b></b>'.repeat(7)}</span></div>
        ${s.freePull ? `<div class="pull-row one"><button type="button" class="btn btn-gold big free-pull" data-action="pull" data-n="1">はじめての召喚<small>無料</small></button></div>` : ''}
        <div class="pull-row" ${s.freePull ? 'hidden' : ''}>
          <button type="button" class="btn" data-action="pull" data-n="1" ${s.gems < D.GACHA.cost1 ? 'disabled' : ''}>1回<small>${ic('gems')}${D.GACHA.cost1}</small></button>
          <button type="button" class="btn btn-gold" data-action="pull" data-n="10" ${s.gems < D.GACHA.cost10 ? 'disabled' : ''}>10回<small>${ic('gems')}${num(D.GACHA.cost10)}</small></button>
        </div>
        <p class="gacha-info">${D.HANDMADE_ONLY ? `まだ会っていない英雄 ${Game.unsummonedCount()}人` : `★3 ${Math.round(r[3] * 100)}%・天井まで ${Game.pityLeft()}`}・宿舎 ${Object.keys(s.heroes).length}/${Game.dormCap()}</p>
      </div>
      <p class="muted">同じ英雄は二度と現れない。${D.HANDMADE_ONLY ? '新しい英雄がいないときは、武器や物資が届く。' : ''}</p>
      ${Game.roomLeft() <= 0 ? '<p class="note">宿舎がいっぱい（新しい英雄は帰ってしまう）</p>' : ''}${close}`, { back: () => buildingModal('gate'), focus: s.freePull ? '.free-pull' : undefined });
  }
  function doPull(n) {
    const res = Game.pull(n);
    if (!res) { toast('召喚石が足りません'); return; }
    renderWallet();
    renderNotices();
    Room.refresh();
    const fresh = res.filter(r => r.isNew).map(r => r.id);
    closeModal();
    summonFX(res, () => {
      if (fresh.length && !doPull.shown) { doPull.shown = true; cardModal(fresh, () => { doPull.shown = false; showPull(res, n); }); return; }
      showPull(res, n);
    });
  }
  function showPull(res, n) {
    const best = Math.max(...res.map(r => r.rarity || 0));
    const cards = res.map((r, i) => {
      if (r.material) {
        const body = r.material === 'weapon' ? SP.weaponImg(r.item, 'big') : r.material === 'res' ? `<span class="mat">${ic(r.res)}</span>` : `<span class="mat">${ic('shards')}</span>`;
        const name = r.material === 'weapon' ? r.name : r.material === 'res' ? `${D.RESOURCES[r.res].name} +${num(r.amount)}` : `星のかけら +${num(r.amount)}`;
        return `<div class="pull-card mat-card ${r.material === 'weapon' && r.item.name ? 'r3' : 'r1'}" style="animation-delay:${i * 0.1}s"><span class="tag mt">${r.material === 'weapon' ? '武器' : '物資'}</span><span class="pe">${body}</span><span class="pn">${esc(name)}</span></div>`;
      }
      const tag = r.isNew ? (D.heroById[r.id] && D.heroById[r.id].special ? '<span class="tag sp">特別</span>' : '<span class="tag">新しい英雄</span>') : `<span class="tag aw">帰還 ${ic('shards')}${r.shards}</span>`;
      return `<div class="pull-card r${r.rarity} ${r.isNew ? '' : 'gone'}" style="animation-delay:${i * 0.1}s">${tag}<span class="pe">${r.isNew ? SP.heroImg(r.id) : '<span class="ghost">?</span>'}</span><span class="pn">${esc(r.name)}</span><span class="ps">${'★'.repeat(r.rarity)}</span></div>`;
    }).join('');
    const again = S().gems >= (n === 10 ? D.GACHA.cost10 : D.GACHA.cost1);
    openModal(`
      <h2 id="modal-title" class="center">${best === 3 ? '★3' : '召喚'}</h2>
      <div class="pull-grid ${n === 1 ? 'one' : ''}">${cards}</div>
      ${res.some(r => r.material) && D.HANDMADE_ONLY ? '<p class="muted center">新しい英雄はいなかった。代わりに物資や星のかけらが届いた</p>' : ''}
      ${res.some(r => !r.isNew && !r.material) ? '<p class="note">宿舎がいっぱいで、何人かは門の向こうへ帰っていった（二度と会えない）</p>' : ''}
      <div class="modal-actions">
        <button type="button" class="btn" data-action="close">閉じる</button>
        <button type="button" class="btn btn-gold" data-action="pull" data-n="${n}" ${again ? '' : 'disabled'}>もう一度</button>
      </div>`, { back: gachaModal, focus: again ? '[data-action="pull"]' : '[data-action="close"]' });
  }

  // ---------- 第10版: カード（手に入れたとき・英雄の画面から） ----------
  // 第21版: カードは額縁の絵（★1〜★6）。いまの★の額縁・星・名前・英字・二つ名
  function cardHTML(id) {
    const h = D.heroById[id], o = Game.owned(id);
    const art = SP.cardUrl && SP.cardUrl(id);
    const img = art || SP.heroCanvasWide(id, 'idle0').toDataURL();     // 絵のない英雄はドット絵
    return window.SeikanCard.html({ img, rarity: o.star, name: h.name, en: h.en, title: h.title, cls: (art ? '' : 'px') + (o.awakened ? ' awk' : '') });
  }
  // ---------- 召喚の演出（第12版） ----------
  // 暗くなる → 魔法陣が描かれ光の粒が集まる → 光の柱（結果で色が変わる。英雄なら青から金へ）→ 白く光る → カードの裏が回って表へ
  // タップで飛ばせる。動きを減らす設定では短い光だけ
  function summonTier(res) {
    if (res.some(r => r.isNew)) return 'gold';
    if (res.some(r => r.material === 'weapon' && r.item && r.item.name)) return 'violet';
    return 'blue';
  }
  function summonFX(res, done) {
    const el = $('#summon-fx');
    const tier = summonTier(res);
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    let finished = false, raf = 0;
    const timers = [];
    const finish = () => {
      if (finished) return;
      finished = true;
      timers.forEach(clearTimeout);
      cancelAnimationFrame(raf);
      el.classList.add('out');
      setTimeout(() => { el.hidden = true; el.className = 'summon-fx'; el.innerHTML = ''; }, 260);
      done();
    };
    const runes = '✦◇☽✧⟡◈☼✶◆✷⟐✹';
    let ring = '';
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * Math.PI * 2;
      ring += `<text x="${(100 + Math.cos(a) * 80).toFixed(1)}" y="${(100 + Math.sin(a) * 80).toFixed(1)}" transform="rotate(${(a * 180 / Math.PI + 90).toFixed(0)} ${(100 + Math.cos(a) * 80).toFixed(1)} ${(100 + Math.sin(a) * 80).toFixed(1)})">${runes[i % runes.length]}</text>`;
    }
    const star = (r, k) => { let p = ''; for (let i = 0; i < k; i++) { const a = -Math.PI / 2 + i / k * Math.PI * 2; p += (i ? 'L' : 'M') + (100 + Math.cos(a) * r).toFixed(1) + ' ' + (100 + Math.sin(a) * r).toFixed(1); } return p + 'Z'; };
    el.className = 'summon-fx t-' + tier + (reduce ? ' reduce' : '') + (res.length > 1 ? ' multi' : '');
    el.innerHTML = `
      <div class="sfx-bg"></div>
      <canvas class="sfx-dots"></canvas>
      <svg class="sfx-circle" viewBox="0 0 200 200" aria-hidden="true">
        <g class="spin"><circle class="d" cx="100" cy="100" r="94"/><circle class="d thin" cx="100" cy="100" r="88"/><g class="runes">${ring}</g><circle class="d thin" cx="100" cy="100" r="72"/></g>
        <g class="spin2"><path class="d" d="${star(70, 3)}"/><path class="d" d="${star(70, 3)}" transform="rotate(180 100 100)"/><circle class="d thin" cx="100" cy="100" r="36"/><path class="d thin" d="${star(36, 6)}"/></g>
      </svg>
      <div class="sfx-pillar"><i></i></div>
      <div class="sfx-flash"></div>
      <div class="sfx-card"><div class="sfx-back"><span class="em" aria-hidden="true"></span><b>${res.length > 1 ? '×' + res.length : '召喚'}</b></div></div>
      <p class="sfx-skip">タップで飛ばす</p>`;
    el.hidden = false;
    el.onclick = finish;
    if (reduce) { timers.push(setTimeout(finish, 450)); return; }
    // 光の粒: 外から渦を巻いて魔法陣の中心へ集まる
    const cv = el.querySelector('.sfx-dots');
    const W = cv.width = el.clientWidth * Math.min(2, devicePixelRatio || 1), H = cv.height = el.clientHeight * Math.min(2, devicePixelRatio || 1);
    const g = cv.getContext('2d');
    const cx = W / 2, cy = H * 0.46, R = Math.hypot(W, H) * 0.55;
    const COL = { blue: [140, 210, 255], violet: [200, 160, 255], gold: [255, 222, 120] };
    const dots = Array.from({ length: 140 }, (_, i) => ({ a: Math.random() * Math.PI * 2, r: R * (0.6 + Math.random() * 0.6), v: 0.5 + Math.random() * 0.9, s: 1 + Math.random() * 2.4, d: Math.random() * 900 }));
    const t0 = performance.now();
    const step = (now) => {
      const t = now - t0;
      g.clearRect(0, 0, W, H);
      const c = t > 1900 ? COL[tier] : COL.blue;
      g.globalCompositeOperation = 'lighter';
      for (const p of dots) {
        const k = Math.max(0, t - p.d) / 1500;
        if (k <= 0) continue;
        const r = p.r * Math.max(0, 1 - Math.pow(Math.min(1, k * p.v), 1.6));
        const a = p.a + k * 2.2;
        const al = r < 6 ? 0 : Math.min(1, k * 3) * (t > 2300 ? Math.max(0, 1 - (t - 2300) / 300) : 1);
        g.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},${al.toFixed(3)})`;
        g.beginPath(); g.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.55, p.s, 0, Math.PI * 2); g.fill();
      }
      if (t < 2700) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    // 時間の流れ（CSS の段階を切り替える）
    const S = window.Sound || { play() {} };
    const at = (ms, cls, snd) => timers.push(setTimeout(() => { el.classList.add(cls); if (snd) snd(); }, ms));
    at(30, 's1', () => S.play('summonCharge'));                  // 暗くなる・魔法陣
    at(1300, 's2', () => S.play('summonPillar', 'blue'));        // 光の柱（はじめは青）
    if (tier !== 'blue') at(1950, 's3', () => S.play('summonPillar', tier, 0));   // 色が変わる（紫・金）
    at(2450, 's4', () => S.play('summonFlash'));                 // 白く光る
    at(2650, 's5', () => S.play('cardIn'));                      // カードの裏が回って現れる
    at(3500, 's6', () => S.play('cardFlip'));                    // 表に返る
    timers.push(setTimeout(finish, 3800));
  }
  /** カードを順に見せる（queue: 英雄の id の並び）。最後に done を呼ぶ */
  function cardModal(queue, done, title) {
    queue = queue.slice();
    const id = queue.shift();
    if (!id) { if (done) done(); return; }
    if (window.Sound) window.Sound.play('reveal');
    openModal(`<h2 id="modal-title" class="center">${esc(title || '新しい英雄')}</h2>${cardHTML(id)}
      <div class="modal-actions"><button type="button" class="btn btn-gold" data-action="card-next">${queue.length ? '次へ' : 'とじる'}</button></div>`,
      { focus: '[data-action="card-next"]', onClose: () => { if (!cardModal.skip) setTimeout(() => cardModal(queue, done, title), 0); cardModal.skip = false; } });
  }

  // ---------- 第15版: 図鑑（手に入れた英雄のカードを、召喚のときと同じ見た目でいつでも見られる） ----------
  function zukanModal() {
    const own = Object.keys(S().heroes).filter(id => D.heroById[id]);
    const unmet = D.HANDMADE_ONLY ? D.ROSTER.filter(r => !S().heroes[r.id]).length : 0;
    const cards = own.map(id => `<button type="button" class="zk-card" data-action="card" data-from="zukan" data-id="${id}" aria-label="${esc(D.heroById[id].name)}のカードを見る">${cardHTML(id)}</button>`).join('');
    const empty = Array.from({ length: unmet }, () => '<div class="zk-card zk-none" aria-label="まだ会っていない英雄"><span>？</span></div>').join('');
    openModal(`<h2 id="modal-title" class="center">図鑑</h2>
      <p class="muted center small">手に入れた英雄 ${own.length}人${unmet ? `・まだ会っていない英雄 ${unmet}人` : ''}</p>
      ${own.length || unmet ? `<div class="zukan">${cards}${empty}</div>` : '<p class="muted center">まだ英雄がいない</p>'}
      ${close}`);
  }

  // ---------- 第52版: 武器と防具の一覧（種類ごとの術・合う職業・くせ・素材ごとの強さ） ----------
  function weaponListModal(from) {
    const own = {};
    for (const it of Game.weaponItems()) own[it.type] = (own[it.type] || 0) + 1;
    for (const id of Object.keys(S().heroes)) { const w = Game.owned(id).weapon; if (w) own[w.type] = (own[w.type] || 0) + 1; }
    const lv = Game.buildingLv('armory');
    const rows = D.WEAPON_ORDER.map(t => {
      const W = D.WEAPONS[t];
      return `<li class="wl-item">
        <div class="wl-icon">${SP.weaponImg({ type: t, tier: 3 }, 'big')}</div>
        <div class="wl-body"><b class="wl-name">${esc(W.name)}</b><span class="wl-art">${D.skillIcon(D.WEAPON_ART[t])}${esc(D.ARTS[D.WEAPON_ART[t]].name)}</span>${own[t] ? `<span class="wl-own">所持 ${own[t]}</span>` : ''}
          <p class="wl-note">${esc(D.WEAPON_NOTES[t] || '')}</p>
          <p class="wl-meta"><span>合う職業 ${W.classes.map(c => esc(D.CLASSES[c].name)).join('・')}</span><span>${esc(weaponModText(t))}</span></p></div></li>`;
    }).join('');
    const tiers = D.WEAPON_TIERS.map((T, i) => `<span class="wl-tier">${rankTier(i)}${esc(T.name)}<b>+${Math.round(T.atk * 100)}%</b></span>`).join('');
    const armors = D.ARMOR_ORDER.map(k => { const A = D.ARMORS[k]; return `<li class="wl-item"><div class="wl-icon">${SP.armorImg(k, Math.max(1, Math.min(5, Game.buildingLv('armory') || 2)), 'big')}</div>
      <div class="wl-body"><b class="wl-name">${esc(A.name)}</b><p class="wl-note">${esc(A.note)}</p>
        <p class="wl-meta"><span>向いている職業 ${A.fits.map(c => esc(D.CLASSES[c].name)).join('・')}</span><span>星鉄で ${esc(armorEffect(5, k))}</span></p></div></li>`; }).join('');
    openModal(`<h2 id="modal-title" class="center">武器と防具の一覧</h2>
      
      <h3>武器 <span class="muted">${D.WEAPON_ORDER.length}種類</span></h3><ul class="wlist">${rows}</ul>
      <h3>素材ごとの攻撃</h3><div class="wl-tiers">${tiers}</div>
      <h3>防具 <span class="muted">${D.ARMOR_ORDER.length}種類</span></h3><ul class="wlist">${armors}</ul>
      ${close}`, { back: from === 'armory' ? () => buildingModal('armory') : from === 'zukan' ? zukanModal : null });
  }

  // ---------- 英雄 ----------
  function heroCardHTML(id, opts) {
    opts = opts || {};
    const o = Game.owned(id);
    const h = D.heroById[id];
    const inP = Game.inParty(id);
    const prop = S().proposals.some(p => p.heroId === id);
    return `<button type="button" class="hero-card r${o.star} ${inP ? 'in-party' : ''} ${o.injured ? 'inj' : ''}" data-action="${opts.action || 'hero'}" data-id="${id}"
      aria-label="${esc(h.name)} ★${o.star} Lv${o.lv}${inP ? ' 編成中' : ''}${o.injured ? ' けが' : ''}">
      ${prop && !opts.action ? '<span class="dot" aria-hidden="true">!</span>' : ''}
      <span class="he">${opts.face ? SP.faceImg(id) : SP.heroImg(id)}</span>
      <span class="hn">${esc(h.name)}</span>
      <span class="hl">${'★'.repeat(o.star)} ${o.lv}</span>
    </button>`;
  }
  function heroListHTML() {
    const owned = Game.ownedList();
    return `${subBarHTML()}<p class="muted">${owned.length} / ${Game.dormCap()}人</p><div class="hero-grid">${owned.map(id => heroCardHTML(id)).join('')}</div>`;
  }
  function landHTML(id) {
    const h = D.heroById[id];
    if (Game.memoryCount(id) < 2) return '？';
    const land = D.LANDS.find(l => l.id === h.land);
    return land ? `${esc(land.name)}${Game.landFreed(h.land) ? '（取り戻した）' : ''}` : '？';
  }
  /** 第39版: 保有スキルの一覧（術は Lv、技はランクと Lv。Lv10 からは進化までの目盛り） */
  /** 第57版: 術の説明（どの武器で伸びて、何に効くか） */
  function artDesc(art) {
    if (art === 'smith') return '武器と防具を作る腕。鍛冶場で作るほど伸び、上がるほど質のよい装備ができる';
    if (art === 'alchemy') return 'ポーションを作る腕。錬金場で作るほど伸び、上がるほど等級の高いポーションができる';
    const ws = Object.keys(D.WEAPON_ART).filter(w => D.WEAPON_ART[w] === art && D.WEAPONS[w]).map(w => D.WEAPONS[w].name);
    if (art === 'fist') return '素手・' + ws.join('・') + 'で戦うと伸びる。上がるほど攻撃が強くなる';
    return (ws.length ? ws.join('・') + 'で' : '') + '戦うと伸びる。上がるほど攻撃が強くなる';
  }
  function skillListHTML(id) {
    // 第58版: 説明はふだん閉じておき、スキルをタップすると開く
    const TAP = 'data-action="sk-toggle" role="button" tabindex="0" aria-expanded="false"';
    const desc = (t) => t ? `<small class="sk-desc">${esc(t)}</small>` : '';
    const bar = (p, cls) => `<i class="sk-bar ${cls || ''}"><b style="width:${Math.round(p * 100)}%"></b></i>`;
    const gift = (art) => Game.skillGifted(id, art) ? '<em class="sk-gift" title="この術に使う能力の才能が S。スキルが速く伸びる">才能 S</em>' : '';   // 第52版
    const arts = Game.arts(id).map(a => a.rank < 0
      ? `<li class="sk art learning" ${TAP}>${D.skillIcon(a.art)}<span class="sk-n">${esc(a.name)}${gift(a.art)}</span><span class="sk-lv muted">覚えかけ ${Math.floor(a.exp)}/${a.next}</span>${desc(artDesc(a.art))}${bar(a.exp / a.next)}</li>`
      : `<li class="sk art" ${TAP}>${D.skillIcon(a.art)}<span class="sk-n">${esc(a.name)}${gift(a.art)}</span><span class="sk-lv">Lv${a.lv}${a.max ? '<em>MAX</em>' : ''}</span>${desc(artDesc(a.art))}${a.max && !a.top ? bar(a.over, 'over') + `<small class="sk-note">修行を続けるか、極限の戦いで覚醒すると進化</small>` : bar(a.max ? 1 : a.p)}</li>`).join('');
    const techs = Game.techs(id).map(t => `<li class="sk tech" ${TAP}>${D.skillIcon(t.id)}<span class="sk-r r${t.rank}">${t.rank}</span><span class="sk-n">${esc(t.name)}</span><span class="sk-lv">Lv${t.lv}${t.max ? '<em>MAX</em>' : ''}</span>${desc(t.desc)}${t.max && !t.top ? bar(t.over, 'over') + `<small class="sk-note">使い続けるか、極限の戦いで覚醒するとランクが上がる</small>` : bar(t.max ? 1 : t.p)}</li>`).join('');
    return `<ul class="skill-list">${arts}${techs}</ul>`;
  }
  /** 第39版: 英雄をタップしたときの画面（イラスト・レベル・能力値・保有スキルだけ。ほかは「くわしく」） */
  function heroCard(id, note) {
    const h = D.heroById[id];
    const o = Game.owned(id);
    if (!o) { closeModal(); return; }
    const st = Game.stats(id);
    const maxLv = Game.maxLv(id);
    const atMax = o.lv >= maxLv;
    const c = D.CLASSES[h.cls];
    const art = SP.cardUrl(id) ? `<img class="hs-img${SP.isIllust(id) ? ' illust' : ''}" src="${SP.cardUrl(id)}" alt="">` : SP.heroImg(id);
    openModal(`
      <div class="hero-sheet" data-hero-detail="${id}" data-hero-sheet="1">
        <div class="hs-art r${o.star}">${art}</div>
        <h2 id="modal-title" class="center">${esc(h.name)} <span class="muted">${esc(c.name)}</span>${o.awakened ? '<span class="awk-badge">覚醒</span>' : ''}</h2>
        <div class="hc-lv center"><span class="stars">${'★'.repeat(o.star)}</span> <b>Lv${o.lv}</b><span class="muted">/${maxLv}</span></div>
        <div class="expbar" aria-label="経験値"><i style="width:${atMax ? 100 : Math.floor(o.exp / expToNext(o.lv) * 100)}%"></i></div>
      </div>
      ${note ? `<p class="note">${note}</p>` : ''}
      <h3 class="sub">能力値</h3>
      <div class="stat-row">${D.STAT_KEYS.map(k => `<span>${D.STAT_NAMES[k]}<b>${Math.round(st.attrs[k])}</b></span>`).join('')}</div>
      <h3 class="sub">保有スキル</h3>
      ${skillListHTML(id)}
      <div class="modal-actions"><button type="button" class="btn" data-action="hero-more" data-id="${id}">くわしく<small>武器・昇級など</small></button></div>
      ${close}`, { focus: '[data-action="close"]', onClose: () => Room.clearSelection() });
  }
  function heroDetail(id, note) {
    const h = D.heroById[id];
    const o = Game.owned(id);
    if (!o) { closeModal(); return; }
    const st = Game.stats(id);
    const maxLv = Game.maxLv(id);
    const atMax = o.lv >= maxLv;
    const inP = Game.inParty(id);
    const full = !inP && !S().party.includes(null);
    const c = D.CLASSES[h.cls];
    const pi = Game.promoteInfo(id);
    const tier = D.TRUST_TIERS[Game.trustTier(id)];
    const prop = S().proposals.find(p => p.heroId === id);
    const tal = Game.talents(id);
    const eqBtn = (kind) => `<button type="button" class="eq" data-action="equip" data-id="${id}" data-kind="${kind}">${o.equip[kind] ? SP.armorImg(o.equip.armorType, o.equip[kind], 'sm', o.equip.armorMat) + ' ' + nameHTML(Game.armorOf(id)) : D.EQUIP_KINDS[kind].icon + ' —'}</button>`;
    openModal(`
      <div class="detail-head" data-hero-detail="${id}">
        <div class="detail-face r${o.star}">${SP.cardUrl(id) ? `<img class="art-thumb${SP.isIllust(id) ? ' illust' : ''}" src="${SP.cardUrl(id)}" alt="">` : SP.heroImg(id)}</div>
        <div class="dh">
          <h2 id="modal-title">${esc(h.name)} <span class="muted">${esc(c.name)}</span>${o.awakened ? '<span class="awk-badge">覚醒</span>' : ''}</h2>
          <div class="muted">${esc(h.title || '')}</div>
          <div><span class="stars">${'★'.repeat(o.star)}</span> <b>Lv${o.lv}</b><span class="muted">/${maxLv}</span> <span class="act">${o.injured ? 'けが' : esc(actName(o))}</span></div>
          <div class="trust" title="${esc(tier.desc)}">♥ ${o.trust} <span class="muted">${esc(tier.name)}</span><i class="bar"><b style="width:${o.trust}%"></b></i></div>
          <div class="expbar" aria-label="経験値"><i style="width:${atMax ? 100 : Math.floor(o.exp / expToNext(o.lv) * 100)}%"></i></div>
        </div>
      </div>
      ${note ? `<p class="note">${note}</p>` : ''}
      ${prop ? `<div class="prop-inline">${esc(Game.proposalText(prop))}${prop.data.mana || prop.data.food ? ` <small>${costHTML({ mana: prop.data.mana, food: prop.data.food }, '')}</small>` : ''}
        <span><button type="button" class="btn btn-small btn-gold" data-action="prop-yes" data-pid="${prop.id}" ${Game.lack({ mana: prop.data.mana || 0, food: prop.data.food || 0 }) ? 'disabled' : ''}>受ける</button>
        <button type="button" class="btn btn-small" data-action="prop-no" data-pid="${prop.id}">断る</button></span></div>` : ''}
      <div class="stat-row">${D.STAT_KEYS.map(k => `<span>${D.STAT_NAMES[k]}<b>${Math.round(st.attrs[k])}</b><em class="tal t${tal[k]}">才能 ${D.TALENT_NAMES[tal[k]]}${o.bonus[k] ? ` +${pct(o.bonus[k])}%` : ''}</em></span>`).join('')}</div>
      <div class="chips skills-row"><span class="lbl">保有スキル</span>${Game.arts(id).filter(a => a.rank >= 0).map(a => `<span class="sk-tile">${D.skillIcon(a.art)}<b>${esc(a.name)}</b><small>Lv${a.lv}</small></span>`).join('')}${Game.techs(id).map(t => `<span class="sk-tile" title="${esc(t.desc)}">${D.skillIcon(t.id)}<b>${esc(t.name)}</b><small>${t.rank}${t.lv}</small></span>`).join('')}<button type="button" class="btn btn-small" data-action="card" data-id="${id}">カード</button></div>
      <div class="eq-row"><button type="button" class="eq weq ${o.weapon ? '' : 'unarmed'}" data-action="weapon" data-id="${id}">${SP.weaponImg(o.weapon)}<span>${rankTag(o.weapon)}${o.weapon ? nameHTML(o.weapon) : '素手'}${Game.canClaimStarter(id) ? '<em>はじめの武器をもらえる</em>' : ''}</span>${fitTag(id, o.weapon)}</button>${eqBtn('armor')}</div>
      <div class="chips"><span class="trait pers" title="${esc(D.PERSONALITIES[h.pers].desc)}">${esc(D.PERSONALITIES[h.pers].name)}</span></div>
      <details class="mem"><summary>記憶 ${Game.memoryCount(id)}/4・故郷 ${landHTML(id)}</summary>
        <ol>${h.memories.map((m, i) => i < Game.memoryCount(id) ? `<li>${esc(m)}</li>` : `<li class="locked">★${i + 2}</li>`).join('')}</ol></details>
      <div class="modal-actions">
        ${o.star >= D.MAX_STAR ? awakenBtn(id) : `<button type="button" class="btn ${pi.can ? 'btn-gold' : ''}" data-action="promote" data-id="${id}" ${pi.can || pi.reason === 'materials' ? '' : 'disabled'}>昇級<small>${pi.reason === 'level' ? 'Lv' + pi.needLv : pi.reason === 'materials' ? '素材が足りない' : pi.reason === 'injured' ? 'けが' : '試練へ'}</small></button>`}
        <button type="button" class="btn" data-action="toggle-party" data-id="${id}" data-from="detail" ${full ? 'disabled' : ''}>${inP ? '外す' : '編成'}<small>${inP ? '編成中' : full ? '満員' : ''}</small></button>
        <button type="button" class="btn" data-action="farewell" data-id="${id}">送り出す<small>${ic('shards')}${Game.farewellShards(id)}</small></button>
      </div>
      <div class="modal-actions">${S().sub.id === id ? '<button type="button" class="btn btn-small" data-action="sub">サブマスター（任命中）</button>' : `<button type="button" class="btn btn-small" data-action="sub-set" data-id="${id}" data-from="detail" ${o.injured ? 'disabled' : ''}>サブマスターに任命</button>`}</div>
      ${close}`, { focus: '[data-action="close"]', back: () => heroCard(id), onClose: () => Room.clearSelection() });
  }
  function weaponModal(id) {
    const o = Game.owned(id);
    const h = D.heroById[id];
    const w = o.weapon;
    const fits = Game.fitTypes(id);
    const items = Game.weaponItems().slice().sort((a, b) => (Game.weaponFits(id, b) - Game.weaponFits(id, a)) || b.tier - a.tier || (b.bonus || 0) - (a.bonus || 0));
    const lv = Game.buildingLv('armory');
    const itemBtn = (it) => `<button type="button" class="btn btn-small wbtn" data-action="equip-set" data-id="${id}" data-uid="${it.uid}">${SP.weaponImg(it)}<span><b class="wn">${rankTag(it)}${nameHTML(it)}</b><small>攻撃+${weaponPct(it)}%${itemNote(it) ? '・' + esc(itemNote(it)) : ''}${Game.weaponFits(id, it) ? '' : '・合わない'}</small></span></button>`;
    openModal(`
      <h2 id="modal-title">${esc(h.name)}の武器</h2>
      <div class="wcur">${SP.weaponImg(w, 'big')}<div><b>${rankTag(w)}${w ? nameHTML(w) : '素手'}</b> ${fitTag(id, w)}${w ? `<p class="fr-desc">${descHTML(w)}</p>` : ''}
        <p class="muted">${w ? `攻撃 +${weaponPct(w)}%${itemNote(w) ? '・' + esc(itemNote(w)) : ''}${Game.weaponFits(id, w) ? '・スキルが使える' : '（合わないので武器の強さは6割・攻撃も少し下がる）'}` : '攻撃が4割下がり、スキルも使えない'}</p></div></div>
      <p class="muted">${esc(D.CLASSES[h.cls].name)}に合う武器: ${fits.map(t => esc(D.WEAPONS[t].name)).join('・')}</p>
      ${Game.canClaimStarter(id) ? `<h3>はじめの武器（無料・1回だけ）</h3><div class="forge"><div class="frow">${fits.map(t => `<button type="button" class="btn btn-small btn-gold wbtn" data-action="starter" data-id="${id}" data-type="${t}">${SP.weaponImg({ type: t, tier: 0 })}<span>木の${esc(D.WEAPONS[t].name)}</span></button>`).join('')}</div></div>` : ''}
      <h3>倉庫の武器 <span class="muted">${items.length}本</span></h3>
      ${items.length ? `<div class="forge"><div class="frow">${items.map(itemBtn).join('')}</div></div>` : '<p class="muted">倉庫にない（鍛冶場で鍛冶の英雄が作る）</p>'}
      ${lv ? `<div class="modal-actions"><button type="button" class="btn" data-action="forge-for" data-kind="weapon" data-type="${esc(w && Game.weaponFits(id, w) ? w.type : fits[0] || 'sword')}">鍛冶場で作る</button></div>` : '<p class="muted">鍛冶場を建てると作れる</p>'}
      ${w ? `<div class="modal-actions"><button type="button" class="btn" data-action="unequip" data-id="${id}" data-kind="weapon">外す</button></div>` : ''}`, { back: () => heroDetail(id) });
  }
  function equipModal(id, kind, type) {
    const o = Game.owned(id);
    const fit = Game.armorFor(id);
    const items = S().items.filter(it => it.kind === kind).sort((a, b) => ((b.type === fit) - (a.type === fit)) || b.tier - a.tier);
    const cur = o.equip[kind];
    const sel = D.ARMORS[type] ? type : (cur ? o.equip.armorType || 'mail' : fit);
    openModal(`
      <h2 id="modal-title">${esc(nameOf(id))}の${D.EQUIP_KINDS[kind].name}</h2>
      <p class="effect">いま: <b>${cur ? nameHTML(Game.armorOf(id)) : 'なし'}</b>${cur ? ` <small class="muted">${esc(armorEffect(cur, o.equip.armorType || 'mail', D.itemGrade(Game.armorOf(id), 'armor')))}${itemNote(Game.armorOf(id)) ? '・' + esc(itemNote(Game.armorOf(id))) : ''}</small>` : ''}</p>
      <p class="muted">${esc(D.CLASSES[D.heroById[id].cls].name)}に向いている防具: ${D.ARMOR_ORDER.filter(k => D.ARMORS[k].fits.includes(D.heroById[id].cls)).map(k => esc(D.ARMORS[k].name)).join('・')}</p>
      <h3>倉庫の防具 <span class="muted">${items.length}個</span></h3>
      <div class="forge"><div class="frow">${items.length ? items.map(it => `<button type="button" class="btn btn-small" data-action="equip-set" data-id="${id}" data-uid="${it.uid}">${SP.armorImg(it.type, it.tier, 'sm', it.mat)}${rankTag(it)}${nameHTML(it)}<small>${esc(armorEffect(it.tier, it.type || 'mail', gradeOf(it)))}${itemNote(it) ? '・' + esc(itemNote(it)) : ''}</small></button>`).join('') : '<span class="muted">倉庫にない（鍛冶場で鍛冶の英雄が作る）</span>'}</div></div>
      ${Game.buildingLv('armory') ? `<div class="modal-actions"><button type="button" class="btn" data-action="forge-for" data-kind="armor" data-type="${sel}">鍛冶場で作る</button></div>` : '<p class="muted">鍛冶場を建てると作れる</p>'}
      ${cur ? `<div class="modal-actions"><button type="button" class="btn" data-action="unequip" data-id="${id}" data-kind="${kind}">外す</button></div>` : ''}`, { back: () => heroDetail(id) });
  }
  /** 昇級の試練: その英雄ひとりで特別な階に挑む。勝てば昇級（素材を払う）。負けてもけがで済む */
  // ---------- 第16版: 覚醒 ----------
  function awakenBtn(id) {
    const ai = Game.awakenInfo(id);
    if (ai.reason === 'done') return `<button type="button" class="btn awk-on" data-action="awaken" data-id="${id}">覚醒<small>${esc(ai.power.name)}</small></button>`;
    const sub = ai.reason === 'level' ? 'Lv' + ai.needLv : ai.can ? '試練へ' : ai.reason === 'injured' ? 'けが' : ai.canSpeak ? '言葉をかける' : `努力 ${ai.effort}/${ai.effortNeed}`;
    return `<button type="button" class="btn ${ai.can || ai.canSpeak ? 'btn-gold' : ''}" data-action="awaken" data-id="${id}">覚醒<small>${sub}</small></button>`;
  }
  function awakenModal(id, note) {
    const o = Game.owned(id), h = D.heroById[id], ai = Game.awakenInfo(id), A = D.AWAKEN;
    const pw = ai.power;
    if (ai.reason === 'done') {
      openModal(`<h2 id="modal-title" class="center">覚醒</h2>
        <p class="center"><span class="awk-badge big">覚醒</span></p>
        <p class="center">${esc(h.name)}は覚醒している。</p>
        <p class="effect center">HP・攻撃 ×${A.mult.hp}・防御 ×${A.mult.def}・速さ ×${A.mult.spd}<br>性格の力「${esc(pw.name)}」: ${esc(pw.desc)}</p>`, { back: () => heroDetail(id) });
      return;
    }
    const pct = (a, b) => Math.min(100, Math.round(a / b * 100));
    const words = ai.canSpeak ? Game.awakenWords(id) : null;
    openModal(`<h2 id="modal-title" class="center">覚醒</h2>
      
      ${note ? `<p class="note">${note}</p>` : ''}
      <div class="awk-path ${o.understood ? 'done' : ''}">
        <h3>マスターの理解</h3>
        <p class="small">信頼が「絆」（${A.trustNeed}）以上で話せる。合わない言葉は信頼を下げる</p>
        ${o.understood ? '<p class="ok-line">言葉が届いた</p>' : words ? `<div class="awk-words">${words.map(w => `<button type="button" class="btn awk-word" data-action="awaken-word" data-id="${id}" data-key="${w.key}">「${esc(w.text)}」</button>`).join('')}</div>`
          : `<p class="muted small">信頼 ${o.trust} / ${A.trustNeed}${o.star < D.MAX_STAR ? '' : ''}</p><i class="awk-bar"><b style="width:${pct(o.trust, A.trustNeed)}%"></b></i>`}
      </div>
      <div class="awk-path ${o.effort >= A.effortNeed ? 'done' : ''}">
        <h3>英雄の努力</h3>
        <p class="small">★${D.MAX_STAR}になってから、勝った戦い（61階から上は多め）・MVP・閃いた技で積み重なる</p>
        <p class="muted small">努力 ${o.effort} / ${A.effortNeed}</p><i class="awk-bar"><b style="width:${pct(o.effort, A.effortNeed)}%"></b></i>
      </div>
      <p class="effect">覚醒すると: HP・攻撃 ×${A.mult.hp}・防御 ×${A.mult.def}・速さ ×${A.mult.spd}<br>性格（${esc(D.PERSONALITIES[h.pers].name)}）の力「${esc(pw.name)}」: ${esc(pw.desc)}</p>
      <p class="muted small">覚醒の試練: ひとりで ${A.trial + 1}階 に挑む。倒れても死なない（負けたら、けがで少し休む）</p>
      <div class="modal-actions"><button type="button" class="btn btn-gold" data-action="trial-start" data-id="${id}" ${ai.can ? '' : 'disabled'}>覚醒の試練に挑む<small>${ai.reason === 'level' ? 'Lv' + ai.needLv + 'になってから' : ai.reason === 'injured' ? 'けがが治ってから' : ai.can ? '' : '道がまだ開いていない'}</small></button></div>`, { back: () => heroDetail(id) });
  }
  function trialModal(id) {
    const o = Game.owned(id), pi = Game.promoteInfo(id);
    const st = D.STARS[o.star];
    openModal(`<h2 id="modal-title">昇級の試練 <span class="muted">★${o.star} → ★${o.star + 1}</span></h2>
      <p>${esc(nameOf(id))}がひとりで <b>${st.trial + 1}階</b>（試練の間）に挑む。魔物の巣をすべて潰せば、★${o.star + 1}に昇級する。</p>
      <p class="effect">素材: ${costHTML(st.cost)}（昇級したときに払う）・Lv上限 ${st.maxLv} → ${D.STARS[o.star + 1].maxLv}</p>
      <p class="muted">試練では倒れても死なない（負けたら、けがで少し休む）</p>
      ${pi.reason === 'materials' ? `<p class="note">素材が足りない（${esc(lackText(pi.lack))}）</p>` : ''}
      <div class="modal-actions"><button type="button" class="btn btn-gold" data-action="trial-start" data-id="${id}" ${pi.can ? '' : 'disabled'}>試練に挑む</button></div>`, { back: () => heroDetail(id) });
  }
  function farewellModal(id) {
    const h = D.heroById[id];
    if (!Game.ownedList().some(x => x !== id)) { toast('最後の一人は送り出せません'); return; }
    openModal(`
      <h2 id="modal-title">${esc(h.name)}を送り出す <span class="muted">${ic('shards')}+${Game.farewellShards(id)}</span></h2>
      <p class="muted">二度と戻らない。装備は倉庫に戻る。星のかけらを残していく（倉庫で昇級石にできる）。</p>
      <div class="modal-actions"><button type="button" class="btn btn-gold" data-action="fw-do" data-id="${id}">送り出す</button></div>`, { back: () => heroDetail(id) });
  }

  // ---------- 編成・作戦（戦略室から） ----------
  function tacticsHTML() {
    const t = S().tactics;
    const order = Object.keys(D.TACTICS).sort((a, b) => D.TACTIC_UNLOCK[a] - D.TACTIC_UNLOCK[b]);
    return order.map(key => {
      const def = D.TACTICS[key];
      if (!Game.tacticUnlocked(key)) return `<div class="tactic locked"><span class="tl">${def.label}</span><span class="muted">作戦の間Lv${D.TACTIC_UNLOCK[key]}で解放</span></div>`;
      return `<div class="tactic" role="group" aria-label="${def.label}"><span class="tl">${def.label}</span>
        <div class="seg">${def.options.map(o => `<button type="button" data-action="tactic" data-key="${key}" data-value="${o.value}" aria-pressed="${o.value === t[key]}" title="${esc(o.desc)}">${o.name}</button>`).join('')}</div></div>`;
    }).join('');
  }
  function heroTargetsHTML() {
    if (!Game.tacticUnlocked('perHero')) return '';
    return Game.partyIds().map(id => {
      const cur = Game.heroTarget(id);
      return `<div class="tactic per-hero">${SP.faceImg(id)}<div class="seg" role="group" aria-label="${esc(nameOf(id))}の狙う敵">
        <button type="button" data-action="hero-target" data-id="${id}" data-value="" aria-pressed="${!cur}">全体</button>
        ${D.TACTICS.target.options.map(o => `<button type="button" data-action="hero-target" data-id="${id}" data-value="${o.value}" aria-pressed="${cur === o.value}">${o.name}</button>`).join('')}</div></div>`;
    }).join('');
  }
  // ---------- 第72版: サブマスター（マスターが見ていないあいだ、待機室の管理を任せる英雄） ----------
  const SUB_ICON = { mediate: '', nurse: '', work: '', food: '', explore: '' };
  const aptMark = (v) => v >= 0.85 ? '◎' : v >= 0.65 ? '○' : v >= 0.5 ? '△' : '×';
  /** 編成・宿舎の画面に出す、サブマスターの欄 */
  function subBarHTML() {
    const id = S().sub.id, ok = Game.subMaster();
    return `<button type="button" class="sub-bar ${id ? '' : 'none'}" data-action="sub">${id ? SP.faceImg(id) : ''}
      <span><b>サブマスター</b>${id ? `${esc(nameOf(id))}${ok ? '' : '（けがで休み中）'}` : '未任命'}${id && S().sub.explore ? '<small>探索オン</small>' : ''}</span><i aria-hidden="true">›</i></button>`;
  }
  // 第74版: 説明を減らして短く。腕は「🤝○ 🩹△ …」の 1 行、行き先は探索がオンのときだけ
  const SUB_SHORT = { mediate: '仲裁', nurse: '看病', work: '割り振り', food: '食料', explore: '探索' };
  const aptLine = (id) => Object.keys(D.SUB.duties).map(k => `<span title="${esc(D.SUB.duties[k])}">${SUB_ICON[k]}${SUB_SHORT[k]}<b>${aptMark(Game.subApt(id, k))}</b></span>`).join('');
  function subModal(note) {
    const s = S(), id = s.sub.id, sb = s.sub;
    if (note) toast(note);
    const duties = Object.keys(D.SUB.duties);
    const cur = id ? `<div class="sub-cur">${faceHTML(id, 'big')}<div><b class="sub-name">${esc(nameOf(id))}</b>${Game.subMaster() ? '' : ' <span class="muted">（けがで休み中）</span>'}
        <p class="sub-apt">${aptLine(id)}</p></div></div>`
      : '<p class="note">いないと、見ていないあいだの喧嘩が殺し合いになることがある</p>';
    const cands = Game.ownedList().map(h => {
      const best = duties.filter(k => ((D.SUB.apt[D.heroById[h].pers] || {})[k] || 0) >= 0.85).map(k => SUB_ICON[k]).join('');
      return `<button type="button" class="sub-cand" data-action="sub-set" data-id="${h}" aria-pressed="${h === id}" ${Game.isInjured(h) ? 'disabled' : ''}>${SP.faceImg(h)}<span><b>${esc(nameOf(h))}</b><small class="sub-good">${Game.isInjured(h) ? 'けが' : best ? '得意 ' + best : ''}</small></span></button>`;
    }).join('');
    openModal(`
      <h2 id="modal-title">サブマスター</h2>
      ${cur}
      ${id ? `<div class="modal-actions"><button type="button" class="btn ${sb.explore ? 'btn-gold' : ''}" data-action="sub-explore" aria-pressed="${sb.explore}">留守のあいだに探索: ${sb.explore ? 'オン' : 'オフ'}</button></div>
      ${sb.explore ? `<div class="seg" role="group" aria-label="探索に行く所">${[['tower', '塔'], ['daily', '曜日のダンジョン'], ['both', '両方']].map(([k, n]) => `<button type="button" data-action="sub-target" data-t="${k}" aria-pressed="${sb.target === k}">${n}</button>`).join('')}</div>` : ''}` : ''}
      <h3>英雄を選ぶ</h3>
      <div class="sub-cands">${cands}</div>
      ${id ? '<div class="modal-actions"><button type="button" class="btn btn-small" data-action="sub-set" data-id="">任命を解く</button></div>' : ''}
      ${close}`);
  }
  /** マスターが見ていないあいだにサブマスターがしたことの報告 */
  function subReportHTML(r) {
    const nm = (id) => esc(nameOf(id) || '（もういない英雄）');
    // 第100版: 手に入れたものは、全部の探索の合計を上にまとめ、絵の下に名前を小さく出す
    const sumUp = (list) => { const o = {}; for (const q of list) for (const [k, v] of Object.entries(q || {})) if (v) o[k] = (o[k] || 0) + v; return o; };
    const itemName = (k) => k === 'gold' ? '金貨' : k === 'shards' ? '星のかけら' : (D.RESOURCES[k] || D.MATERIALS[k] || {}).name || k;
    const grid = (o) => `<div class="got-grid">${Object.entries(o).map(([k, v]) => `<span class="got-it">${ic(k)}<small>${esc(itemName(k))}</small><em>×${num(Math.round(v))}</em></span>`).join('')}</div>`;
    const runs = r.runs || [], out = [];
    const got = sumUp([...runs.map(x => ({ gold: x.gold, shards: x.shards })), ...runs.map(x => x.supplies), ...runs.map(x => x.drops)]);
    if (Object.keys(got).length) out.push(`<h4>手に入れたもの</h4>${grid(got)}`);
    if (runs.length) out.push(`<h4>探索 ${runs.length}回</h4><ul class="sr-runs">${runs.map(x => {
      const note = [x.levelUps ? `レベルアップ ${x.levelUps}人` : '', x.injured && x.injured.length ? `けが ${x.injured.map(nm).join('・')}` : ''].filter(Boolean).join('、');
      return `<li><b>${esc(x.label)}</b><b class="${x.win ? 'win' : 'lose'}">${x.win ? '勝利' : '撤退'}</b><span>${note}</span></li>`;
    }).join('')}</ul>`);
    const work = Object.fromEntries(Object.entries(r.work || {}).filter(([, v]) => v >= 1));
    if (Object.keys(work).length) out.push(`<h4>仕事の割り振りで増えた物資</h4>${grid(work)}`);
    const rows = [];
    if (r.mediated && r.mediated.length) rows.push(`喧嘩を仲裁した: ${r.mediated.map(m => `${nm(m.a)}と${nm(m.b)}`).join('、')}`);
    if (r.guarded && r.guarded.length) rows.push(`ひどくなった喧嘩に割って入った: ${r.guarded.map(m => `${nm(m.a)}と${nm(m.b)}（${nm(m.loser)}がけが）`).join('、')}`);
    if (r.nursed) rows.push(`看病で、けがが のべ ${r.nursed}分 早く治った`);
    if (r.fed) rows.push(`食料が少ないので、英雄を のべ ${r.fed}分 農場で働かせた`);
    if (rows.length) out.push(`${out.length ? '<h4>そのほか</h4>' : ''}<ul>${rows.map(x => `<li>${x}</li>`).join('')}</ul>`);
    if (!out.length) return '';
    const by = r.by && S().heroes[r.by] ? r.by : S().sub.id;
    return `<div class="sub-report"><h3>${by ? SP.faceImg(by) : ''}サブマスター${by ? esc(nameOf(by)) : ''}の報告</h3>${out.join('')}</div>`;
  }
  function showSubReport(r) {
    r = r || Game.takeSubReport();
    if (!r) return false;
    const html = subReportHTML(r);
    if (!html) return false;
    renderWallet();
    openModal(`<h2 id="modal-title">留守のあいだに</h2>${html}${close}`);
    return true;
  }
  function partyModal() {
    const s = S();
    const slots = s.party.map((id, i) => {
      if (!id) return `<div class="slot">${faceHTML(null)}</div>`;
      const row = Game.rowOf(id);
      const lead = Game.leader() === id;
      return `<div class="slot"><button type="button" class="face r${Game.owned(id).star} ${Game.isInjured(id) ? 'inj' : ''}" data-action="slot-remove" data-i="${i}" aria-label="${esc(nameOf(id))}を外す">${SP.faceImg(id)}</button>
        <button type="button" class="rowbtn ${row}" data-action="row" data-id="${id}" aria-label="${esc(nameOf(id))}: ${row === 'front' ? '前衛' : '後衛'}">${row === 'front' ? '前' : '後'}</button>
        <button type="button" class="leadbtn ${lead ? 'on' : ''}" data-action="leader" data-id="${id}" aria-pressed="${lead}" aria-label="${esc(nameOf(id))}をリーダーにする">リーダー</button></div>`;
    }).join('');
    const pots = Object.entries(D.POTIONS).filter(([k]) => s.potions[k] > 0).map(([k]) => `${ic(k)}${s.potions[k]}`);
    const bad = Game.badPairs().filter(b => s.party.includes(b.a) && s.party.includes(b.b) && b.rel <= D.QUARREL.betrayLine);
    openModal(`
      <h2 id="modal-title">${ic('party')} 編成 <span class="muted">戦力 ${num(Game.partyPower())}</span></h2>
      <div class="slots">${slots}</div>
      ${subBarHTML()}
      ${Game.leader() ? `<p class="muted">リーダー: <b>${esc(nameOf(Game.leader()))}</b>（${esc(D.PERSONALITIES[D.heroById[Game.leader()].pers].name)}）</p>` : ''}
      ${bad.length ? `<p class="note">${bad.map(b => `${esc(nameOf(b.a))}と${esc(nameOf(b.b))}`).join('、')}はとても仲が悪い（裏切りに注意）</p>` : ''}
      <div class="modal-actions"><button type="button" class="btn btn-small" data-action="auto-party">おまかせ</button></div>
      ${pots.length ? `<p class="muted">持っていく薬 ${pots.join(' ')}</p>` : ''}
      <div class="roster">${Game.ownedList().map(id => heroCardHTML(id, { action: 'toggle-party', face: true })).join('')}</div>
      <h3>作戦</h3>
      <div class="tactics" id="tactics-box">${tacticsHTML()}</div>
      <div id="hero-targets">${heroTargetsHTML()}</div>${close}`, { back: () => buildingModal('strategy') });
  }
  function setTactic(key, raw) {
    const opt = D.TACTICS[key].options.find(o => String(o.value) === raw);
    if (!opt || !Game.tacticUnlocked(key)) return;
    S().tactics[key] = opt.value;
    Game.save();
    for (const box of document.querySelectorAll('#tactics-box, #battle-tactics-box')) {
      box.innerHTML = tacticsHTML();
      const b = box.querySelector(`[data-key="${key}"][data-value="${raw}"]`);
      if (b) b.focus();
    }
  }

  // ---------- 塔の中（マスターが見る映像） ----------
  const EX = {
    ex: null, floorIndex: 0, partyIds: [], raf: 0, last: 0, acc: 0, paused: false, ending: false, cmd: null, orderMode: false,

    start(floorIndex, dailyTier, trialId, regionKey) {
      let party = Game.partyForBattle().filter(p => !Game.isInjured(p.def.id));
      this.trialId = trialId || null;
      if (trialId) party = [{ def: D.heroById[trialId], owned: Game.owned(trialId) }];
      if (!party.length) { toast('塔に行ける英雄がいません'); return; }
      if (dailyTier == null && !trialId && !regionKey && (D.CLIFF_FLOORS.includes(floorIndex) || D.GATE_FLOORS.includes(floorIndex)) && party.length < 2) { toast('協力の階には、けがをしていない英雄が2人以上必要'); return; }
      let extra = {};
      this.daily = null;
      if (dailyTier != null) {
        const r = Game.dailyStart(dailyTier);
        if (!r.ok) { toast(r.reason === 'tries' ? '今日はもう入れません（また明日）' : r.reason === 'floor' ? `${r.req}階クリアで解放` : '入れません'); return; }
        extra = r.opts;
        this.daily = { def: r.def, tier: dailyTier };
        floorIndex = r.opts.floorIndex;
      }
      if (trialId) extra = Object.assign({}, Game.trialOptions(trialId), { leader: trialId });
      this.region = null;
      if (regionKey) {                      // 第34版: 区域の大地図
        const r = Game.regionStart(regionKey);
        if (!r.ok) { toast(r.reason === 'floor' ? r.req + '階クリアで解放' : '入れません'); return; }
        extra = r.opts; floorIndex = r.opts.floorIndex; this.region = regionKey;
      }
      const bare = party.filter(p => !p.owned.weapon);
      if (bare.length) setTimeout(() => toast(`${bare.map(p => p.def.name).join('・')}は素手のまま（攻撃が弱く、スキルが使えない）`), 900);
      const hungry = Game.takeRations(party.length);
      closeModal();
      this.floorIndex = floorIndex;
      this.partyIds = party.map(p => p.def.id);
      this.ex = new E.Expedition(Object.assign({ party, floorIndex, tactics: S().tactics }, Game.battleOptions(), extra, { hungry }));
      if (window.Poster) { this.ex.cutins = this.partyIds.filter(Poster.has); this.ex.cutins.forEach(Poster.load); }   // 第114版: 合成技のカットイン。絵は先に読んでおく
      this.cutQ = [];
      if (hungry) toast('食料が足りない。英雄たちは空腹のまま出かけた');
      this.paused = false; this.ending = false; this.cmd = null; this.orderMode = false; this.placeMode = null; this.prepKey = ''; Field.placing = null;
      for (const v of ROOMS()) v.close(true);
      Room.stop(); unwatched = true;   // 第72版: 塔の中にいるあいだ、待機室はサブマスターに任せる
      $('#scene').hidden = true;
      $('#hud').hidden = true;
      $('#expedition').hidden = false;
      document.body.classList.add('in-tower');
      $('#x-floor').textContent = this.ex.label;
      $('#x-retreat').textContent = this.ex.region ? '帰還' : '撤退';    // 第42版
      $('#x-log').innerHTML = ''; $('#x-sys').hidden = true; $('#x-dodge').hidden = true; this.dodgeSlow = this.dodgeRest = 0;
      { const bn = $('#x-banner'); bn.className = 'banner'; bn.innerHTML = ''; }   // 第44版: 前の「勝利」「撤退」が入り直すと再生されていた
      $('#x-warn').innerHTML = ''; this.menaced = new Set(); this.menace = []; this.menaceAt = 0;
      $('#x-proposal').hidden = true;
      Field.mount($('#field'), { onTapUnit: (uid) => this.tapUnit(uid), onTapGround: (x, y) => this.tapGround(x, y), onTapLedge: () => this.tapLedge(), onTapGate: (k) => this.tapGate(k) });
      Field.load(this.ex); Field.transferIn();
      syncFieldViewBtn();
      this.renderList();
      this.updateTop();
      this.updateSpeed();
      this.updateOrderMode();
      this.logTask();
      Field.start();
      this.last = performance.now(); this.acc = 0; this.focusUntil = 0; Field.hold(false);
      cancelAnimationFrame(this.raf);
      this.raf = requestAnimationFrame(t => this.loop(t));
      $('#x-retreat').focus({ preventScroll: true });
    },
    stop() {
      this.cutQ = [];
      if (this.cutting) this.cutting();
      if (this.fusing) this.fusing();
      cancelAnimationFrame(this.raf);
      Field.stop();
      const back = this.partyIds ? this.partyIds.filter(id => S().heroes[id]) : [];
      const won = !!this.lastWin;
      this.ex = null; this.placeMode = null; Field.placing = null; $('#x-prep').hidden = true;
      setTimeout(() => { if (back.length || Object.keys(S().heroes).length) Room.welcomeBack(back, won); }, 300);
      this.closeCmd();
      $('#expedition').hidden = true;
      $('#scene').hidden = false;
      $('#hud').hidden = false;
      document.body.classList.remove('in-tower');
      Room.resize(); Room.start();
      refreshHome();
    },
    loop(now) {
      const dt = Math.min(0.1, (now - this.last) / 1000);
      this.last = now;
      if (this.ex && !this.paused && !this.ending) {
        Field.rate = S().speed * (this.cmd ? 0.3 : this.dodgeSlow > now ? 0.4 : 1);
        this.acc += dt * S().speed * (Field.frozen() ? 0.06 : 1) * (this.focusUntil > now || Field.transferring() ? 0 : this.cmd ? 0.3 : this.dodgeSlow > now ? 0.4 : 1);
        let n = 0;
        while (this.acc >= 0.1 && n++ < 12 && this.ex.state === 'running' && !(this.focusUntil > performance.now())) { this.acc -= 0.1; this.handle(this.ex.step(0.1)); }
        this.updateDodge(now);
        if (Math.floor(now / 250) !== this.loop.k) { this.loop.k = Math.floor(now / 250); this.updateList(); this.updateTop(); }
        if (this.ex && !this.ending && this.ex.state !== 'running' && this.ex.result) this.onEnd(Object.assign({ type: 'end' }, this.ex.result));   // 第49版: 終わりの知らせを取りこぼしても結果へ
      }
      if (this.ex) this.raf = requestAnimationFrame(t => this.loop(t));
    },
    /** 第92版: 大技の範囲に、気づいていない英雄がいる間だけ「よけろ」を出す。押せるように、出た直後は少しゆっくりになる（続けては遅くしない） */
    updateDodge(now) {
      const b = $('#x-dodge'), L = this.ex && !this.ending && this.ex.state === 'running' && Field.dangerSeen() ? this.ex.dodgeNeeded() : [], on = L.length > 0;
      if (on && b.hidden && !(this.dodgeRest > now)) { this.dodgeSlow = now + 1300; this.dodgeRest = now + 9000; }
      if (!on) this.dodgeSlow = 0;
      if (b.hidden === on) { if (on) { Field.alertUnits(L); } for (const h of this.ex.heroes) { const c = document.getElementById('hr-' + h.id); if (c) c.classList.toggle('danger', L.includes(h)); } if (on) { b.style.setProperty('--list-h', $('#x-list').offsetHeight + 'px'); b.style.setProperty('--sys-h', $('#x-sys').offsetHeight + 'px'); } b.hidden = !on; }
    },
    orderDodge() {
      if (!this.ex) return;
      const r = this.ex.orderDodge();
      this.dodgeSlow = 0;
      $('#x-dodge').hidden = true; $('#x-order').focus({ preventScroll: true });
      if (r.ok) { this.handle(this.ex.events.splice(0)); this.updateList(); }
    },
    /** テスト用: 一気に最後まで進める */
    runFast(seconds) {
      if (!this.ex) return;
      let n = 0;
      while (this.ex && this.ex.state === 'running' && n++ < (seconds || 600) * 10) this.handle(this.ex.step(0.1));
    },
    handle(events) {
      // 第49版: 画面の演出でエラーが出ても、戦いの終わり（結果の画面）までは必ず進める
      try { Field.events(events); } catch (err) { console.warn('Field.events', err); }
      for (const e of events) {
        if (e.type === 'note') { if (e.kind !== 'down') this.log(e.text, 'n-' + e.kind); }
        else if (e.type === 'status' && e.status === 'down') { const u = this.ex && this.ex.unitById(e.id); if (u) this.log(u.name + 'が戦闘不能', 'n-down'); }
        else if (e.type === 'proposal') { this.showProposal(e.proposal); if (e.proposal.kind === 'sense' && !this.menaced.has(e.proposal.enemyId)) { this.menaced.add(e.proposal.enemyId); this.menace.push(e.proposal.enemyId); } }
        else if (e.type === 'proposalExpired') $('#x-proposal').hidden = true;
        else if (e.type === 'mission' || e.type === 'exit') { this.updateTop(); if (e.type === 'mission') this.logTask(); }
        else if (e.type === 'area') this.banner('' + e.name);
        else if (e.type === 'fusion') this.fusion(e);
        else if (e.type === 'cutin') this.cutQ.push(e);
        else if (e.type === 'skillAwaken') this.banner(e.name + ' 覚醒');
        else if (e.type === 'raid') this.banner('防衛');
        else if (e.type === 'raidEnd') this.banner(e.ok ? '守りきった' : this.ex && this.ex.region ? '拠点を奪われた' : '守りきれなかった', !e.ok);
        else if (e.type === 'outpost') this.banner('拠点');
        else if (e.type === 'end') this.onEnd(e);
      }
      this.nextCut();
      this.watchMenace();
      if (this.cmd) { const u = this.ex && this.ex.unitById(this.cmd.uid); if (!u || !u.alive) this.closeCmd(); }
    },
    /** 第93版: 任務の行。わからないうちは「不明」 */
    logTask() { const m = this.ex.mission; if (!this.ex.region) this.log(m.revealed ? `任務: ${D.MISSIONS[m.kind].name}（${D.missionDesc(m.kind, m.names)}）` : '任務: 不明', 'n-task'); },
    /** 第86版: ボスと群れの隊長が、はじめて画面に見えたときに知らせる（見え方の決まりは field.js と同じ）。第93版: 1体につき1回だけ、カメラを寄せて名前とレベルを見せる */
    watchMenace() {
      const x = this.ex;
      if (!x || x.state !== 'running') return;
      for (const u of x.enemies) {
        if (!(u.boss || u.captain) || !u.alive || u.hidden || this.menaced.has(u.id)) continue;
        if (x.explored[Math.round(u.y) * x.map.w + Math.round(u.x)] !== 1) continue;
        this.menaced.add(u.id); this.menace.push(u.id);
      }
      const now = performance.now();
      while (this.menace.length && now >= this.menaceAt && !this.fusing && !this.cutting) { const u = x.unitById(this.menace.shift()); if (u && u.alive) { this.menaceAt = now + 3200; this.warning(u); } }
    },
    /** 第93版: 強い敵にカメラを寄せ、赤い小窓を重ねてレベルと名前を見せ、すぐ元の画角に戻す。小窓が消えるまで、塔の中の時間は止まる */
    warning(u) {
      const box = $('#x-warn'), x = this.ex, ms = 1700, frame = '<div class="sw-frame mini"><i class="sw-c tl"></i><i class="sw-c tr"></i><i class="sw-c bl"></i><i class="sw-c br"></i></div>';
      Field.spotlight(u.id, ms);
      this.focusUntil = performance.now() + ms + 420; Field.hold(true);
      box.innerHTML = `<div class="x-warn-win main">${frame}<small>WARNING！</small><span><i>Lv${u.lv}</i>${esc(u.name)}</span></div>`
        + WARN_AT.map(([l, top, k], i) => `<div class="x-warn-win" style="left:${l}%;top:${top}%;--k:${k};animation-delay:${120 + i * 80}ms">${frame}<b>WARNING！</b></div>`).join('');
      const list = [...box.children];
      list.forEach((el, i) => setTimeout(() => el.classList.add('out'), ms + i * 25));
      setTimeout(() => { list.forEach(el => el.remove()); if (this.ex === x) Field.hold(false); }, ms + 420);
      if (window.Sound) window.Sound.play('warning');
    },
    /** 第114版: 合成技のカットイン。終わるまで塔の中の時間を止める（詠唱も技も、そのあとに始まる）。重なったら順に見せる */
    nextCut() {
      const x = this.ex;
      if (!x || this.cutting || this.fusing || !this.cutQ.length) return;
      if (this.ending || x.state !== 'running') { this.cutQ = []; return; }
      const e = this.cutQ.shift(), u = x.unitById(e.from);
      if (!u || !u.alive) { this.nextCut(); return; }
      const end = Poster.cut($('#expedition'), u.heroId, u.name, D.TECHS[e.tech].name, () => {
        this.cutting = null;
        if (this.ex !== x) return;
        this.focusUntil = 0; Field.hold(false);
        this.nextCut();
      });
      if (!end) { this.nextCut(); return; }            // 絵がまだ読めていないときは、出さずに進める
      this.cutting = end;
      this.focusUntil = performance.now() + Poster.SAFE_MS + 200; Field.hold(true);          // 終わったら、上の done がすぐ動かし直す
      if (window.Sound) window.Sound.play('cardFlip');
    },
    /** 第94版: スキルの合成。時間を止めて、2つの技の絵が引き合い、ひびが入って砕け、1つの新しい絵になるまでを見せる（タップで飛ばす） */
    fusion(e) {
      const x = this.ex, T = D.TECHS[e.tech], [a, b] = e.from, box = $('#expedition');
      if (this.fusing) this.fusing();
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, ms = calm ? 2000 : 4700;
      const shards = (k) => Array.from({ length: 6 }, (_, i) => `<i class="fz-sh" style="--i:${i};--a:${i * 60 + 30}deg">${D.skillIcon(k)}</i>`).join('');
      const side = (k, c) => `<div class="fz-old ${c}"><div class="fz-whole">${D.skillIcon(k)}<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M50 50 38 30 44 18 36 4M50 50 72 40 78 24 92 22M50 50 60 70 52 82 60 98M50 50 28 62 14 58 4 70"/></svg></div>${shards(k)}<b>${esc(D.TECHS[k].name)}</b></div>`;
      const el = document.createElement('button');
      el.type = 'button'; el.id = 'x-fuse'; el.className = 'x-fuse k-' + e.tech + (calm ? ' calm' : ''); el.setAttribute('aria-label', `「${D.TECHS[a].name}」と「${D.TECHS[b].name}」が合わさり、「${T.name}」が生まれた`);
      el.innerHTML = `<canvas class="fz-fx" aria-hidden="true"></canvas><div class="fz-stage"><i class="fz-aura"></i>${side(a, 'l')}${side(b, 'r')}<i class="fz-flash"></i><i class="fz-ring"></i><i class="fz-ring two"></i><div class="fz-new">${D.skillIcon(e.tech)}</div></div><strong class="fz-name">${esc(T.name)}</strong>`;
      const back = document.activeElement;
      Field.spotlight(e.unit, ms + 900);                      // 黒い画面が明けたとき、技を放つ英雄が映っているように
      this.focusUntil = performance.now() + ms; Field.hold(true);
      const timers = [];
      const end = () => {
        if (this.fusing !== end) return;
        this.fusing = null; timers.forEach(clearTimeout); setTimeout(() => this.nextCut(), 0); el.classList.add('out'); setTimeout(() => { if (fx) fx.stop(); el.remove(); }, 260);
        if (this.ex === x) { this.focusUntil = 0; Field.hold(false); if (back && back.isConnected && back !== document.body) back.focus({ preventScroll: true }); }
      };
      this.fusing = end;
      el.addEventListener('click', end);
      box.appendChild(el); el.focus({ preventScroll: true });
      const fx = window.FuseFX ? FuseFX.start(el.querySelector('.fz-fx'), e.tech, { still: calm ? 4200 : null, y: () => el.querySelector('.fz-stage').offsetTop }) : null;
      el.fx = fx;
      const snd = (n, t) => timers.push(setTimeout(() => window.Sound && window.Sound.play(n), t));
      if (!calm) { snd('skill', 1500); snd('crit', 2050); }
      snd('promote', calm ? 200 : 2950);
      timers.push(setTimeout(end, ms));
    },
    /** 第49版: 戦いが終わった。結果の画面でエラーが出ても、簡単な結果の画面で待機室へ戻れるようにする */
    onEnd(e) {
      if (this.ending) return;
      this.ending = true; this.endAt = Date.now(); $('#x-dodge').hidden = true;
      const x = this.ex;
      // 第99版: 生きている英雄は、粒になって転送される。文字は消えてから
      let wait = 0; try { if (x.aliveHeroes().length) wait = Field.transferOut() * 1000; } catch (err) { console.warn('transfer', err); }
      setTimeout(() => { if (this.ex === x) this.banner(e.reason === 'return' ? '帰還' : e.win ? '勝利' : e.reason === 'retreat' ? '撤退' : e.reason === 'timeout' ? '時間切れ' : e.reason === 'lost' ? '防衛失敗' : '全滅', !e.win); }, Math.max(0, wait - 350));
      try { this.closeCmd(); $('#x-proposal').hidden = true; this.updateList(); } catch (err) { console.warn('end', err); }
      setTimeout(() => {
        if (this.ex !== x) return;
        try { this.showResult(e); }
        catch (err) {
          console.error('showResult', err);
          openModal(`<p class="result-title ${e.win ? 'win' : 'lose'}" id="modal-title">${e.win ? '勝利' : e.reason === 'retreat' ? '撤退' : '終了'}</p>
            <p class="muted center">結果の表示に失敗しました（報酬は受け取り済みのことがあります）</p>
            <div class="modal-actions"><button type="button" class="btn btn-gold" data-action="result-home">待機室へ</button></div>`, { locked: true, onClose: () => { if (this.ex === x) this.stop(); } });
        }
      }, wait + 800);
    },
    /** 第49版: 終わったのに結果の画面が出ていないとき、待機室へ戻す（撤退ボタンからの安全装置） */
    rescueExit() {
      const x = this.ex;
      if (!x) return false;
      if (!this.ending && x.state !== 'running' && x.result) { this.onEnd(Object.assign({ type: 'end' }, x.result)); return true; }
      if (this.ending && $('#modal').hidden && Date.now() - (this.endAt || 0) > 5000) { this.stop(); return true; }
      return false;
    },
    /** 第52版: 塔の中のログはシステムウインドウ。任務と英雄の異常（倒れた・裏切り・恐怖・出血・凍え・空腹・気配）だけを出す */
    log(text, cls) {
      if (!SYS_LOG.has(cls)) return;
      const ol = $('#x-log');
      const li = document.createElement('li');
      li.textContent = text;
      li.className = cls + (SYS_ALERT.has(cls) ? ' alert' : '');
      ol.appendChild(li);
      while (ol.children.length > 3) ol.firstChild.remove();
      $('#x-sys').hidden = false;
    },
    banner(text, bad) {
      const el = $('#x-banner');
      el.className = 'banner' + (bad ? ' bad' : '');
      el.innerHTML = `<span>${esc(text)}</span>`;
      void el.offsetWidth;
      el.classList.add('show');
    },
    updateTop() {
      const x = this.ex;
      if (!x) return;
      const m = x.mission;
      const md = D.MISSIONS[m.kind];
      let text = m.revealed ? `${md.name}: ${D.missionDesc(m.kind, m.names)}` : `任務: ？？？（手掛かり ${m.clues}/${x.clueNeed || D.CLUE_NEED}）`;
      if (m.revealed && (m.kind === 'rescue' || m.kind === 'purify')) text += `（${m.progress}/${x.spots.length}）`;
      if (m.revealed && m.kind === 'defend' && x.defense && x.defense.started && !x.defense.done) text = `「${x.defense.o.name}」を守れ あと${Math.max(0, Math.ceil(x.defense.left))}秒・${x.fort && x.fort.castle ? '体力' : x.fort ? '砦' : '耐久'} ${Math.max(0, Math.ceil(x.defense.o.hp))}/${x.defense.o.maxHp}${x.fort && x.fort.castle ? `・門 ${x.fort.sides[0].broken ? '破られた' : Math.ceil(x.fort.sides[0].hp) + '/' + x.fort.sides[0].maxHp}` : x.fort ? `・城壁 ${x.fort.sides.filter(sd => !sd.broken).length}/4` : ''}`;   // 第50版: 城は城主の体力と門の耐久   // 第50版: 城壁の残り
      if (m.kind === 'defend' && x.defense && x.defense.town && !x.defense.done) {   // 第62版: 町の防衛は、準備の残り時間 → 波と門の耐久
        const d = x.defense, g = x.fort.sides[0];
        if (!d.started) { const l = Math.max(0, Math.ceil(d.prep)); text = `準備 あと${Math.floor(l / 60)}:${String(l % 60).padStart(2, '0')}・英雄の配置と、門の前に柵と罠`; }
        else text = `第${d.wave}/${d.waves}波・魔物 ${x.aliveEnemies().filter(e => e.raid === d.o).length}体・門 ${g.broken ? '破られた！「' + d.o.name + '」を守れ' : Math.ceil(g.hp) + '/' + g.maxHp}`;
      }
      this.renderPrep();
      if (m.revealed && m.kind === 'hunt') text += `（${m.progress}/${x.camps.length}）`;
      if (m.revealed && m.kind === 'relic') text += `（${m.progress}/3）`;
      if (m.revealed && m.kind === 'survive' && m.surviveStarted && !m.done) text += `（あと${Math.ceil(m.surviveLeft)}秒）`;
      if (x.caches.length && !m.exitOpen) text += `・物資の箱 ${x.caches.filter(c => c.taken).length}/${x.caches.length}`;
      if (m.exitOpen) text = '任務達成';
      if (x.region) text = `${x.areaName || ''}・魔物の巣 ${x.camps.filter(c => c.cleared).length}/${x.camps.length}・物資の箱 ${x.caches.filter(c => c.taken).length}/${x.caches.length}`;
      if (x.region && x.raid) { const o = x.raid.o; text = x.raid.started ? '防衛中「' + o.name + '」かがり火 ' + Math.ceil(o.hp) + '/' + o.maxHp : '「' + o.name + '」に襲撃まで ' + Math.max(0, Math.ceil(x.raid.at - x.time)) + '秒'; }
      $('#x-mission').textContent = text;
      $('#x-mission').classList.toggle('known', m.revealed || m.exitOpen);
      Field.drawMap($('#x-map'));
      const left = x.timeLimit ? Math.max(0, Math.ceil(x.timeLimit - x.time)) : Math.floor(x.time);   // 第40版: 時間制限のない階は、かかった時間を出す
      $('#x-time').textContent = `${x.timeLimit ? 'のこり' : '経過'} ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      const g = $('#x-gauge');
      const ready = x.canCommand();
      g.classList.toggle('ready', ready);
      g.style.setProperty('--p', String(Math.min(1, x.cmdCharge / x.cmdCost)));
      g.setAttribute('aria-label', ready ? '命令できる' : '命令の準備中');
    },
    updateSpeed() { $('#x-speed').textContent = '×' + S().speed; },
    planMenu() {
      const x = this.ex;
      if (!x) return;
      const L = x.leader();
      const many = x.aliveHeroes().length > 1;
      const P = [['together', 'まとまって進む', '全員で同じ道を探す'], ['split', '二手に分かれる', '2人ずつに分かれ、別の組が離れた場所を探す。任務がわかったあとも手分けして進む'], ['scout', '偵察を出す', 'いちばん速い仲間が先に行って探す'], ['hold', '守りを固める', 'その場で構えて待つ']];
      this.cmd = null;
      const box = $('#x-cmd');
      box.innerHTML = `<div class="cmd-head">${esc(L ? L.name : '')}の指示 <span class="muted">いま: ${esc((P.find(p => p[0] === x.plan) || P[0])[1])}</span></div>
        <div class="cmd-btns">${P.map(([k, n, d]) => `<button type="button" class="btn btn-small ${x.plan === k ? 'btn-gold' : ''}" data-action="plan-set" data-plan="${k}" title="${esc(d)}" ${!many && (k === 'split' || k === 'scout') ? 'disabled' : ''}>${n}</button>`).join('')}</div>
        ${many ? '' : '<p class="muted">仲間がいないので、分かれられない</p>'}<button type="button" class="btn btn-small" data-action="x-cancel">閉じる</button>`;
      box.hidden = false;
    },
    setPlan(plan) {
      if (!this.ex) return;
      if (!this.ex.setPlan(plan)) { toast('いまは、その指示は出せない'); return; }
      Field.events(this.ex.events.splice(0));
      $('#x-cmd').hidden = true;
      this.updateTop();
    },
    updateOrderMode() { $('#x-order').classList.toggle('on', this.orderMode); $('#x-order').setAttribute('aria-pressed', String(this.orderMode)); $('#expedition').classList.toggle('order-mode', this.orderMode); },

    // 英雄の一覧（誰が何をしているか）
    renderList() {
      $('#x-list').innerHTML = this.ex.heroes.map(u => `<button type="button" class="hrow r${u.star}" id="hr-${u.id}" data-action="x-unit" data-uid="${u.id}" aria-label="${esc(u.name)}">
        ${SP.faceImg(u.heroId)}<span class="hn">${esc(u.name)}</span><span class="ha"></span><span class="hs"></span><i class="hb"><b></b></i></button>`).join('');
      const rows = Math.ceil(this.ex.heroes.length / 2);
      $('#expedition').style.setProperty('--rows', rows); $('#expedition').dataset.rows = rows;   // 第100版: 視点のボタンを、一覧の上に置くため
      this.updateList();
    },
    updateList() {
      if (!this.ex) return;
      const ACT = D.ACTIONS;
      for (const u of this.ex.heroes) {
        const el = document.getElementById('hr-' + u.id);
        if (!el) continue;
        const r = u.hp / u.maxHp;
        const bar = el.querySelector('.hb b');
        bar.style.width = (r * 100) + '%';
        bar.className = r < 0.25 ? 'crit' : r < 0.5 ? 'low' : '';
        const act = u.alive ? (u.guardT > 0 && u.action !== 'skill' ? 'guard' : u.action) : 'down';
        const a = el.querySelector('.ha');
        a.textContent = ACT[act] || '';
        a.className = 'ha a-' + act;
        const st = [u.alive && this.ex.plan !== 'together' && (u.group || 'A') !== 'A' && (u.group === 'S' ? '偵察' : '別の組'), u.fear > 0 && '恐怖', u.bleed > 0 && '出血', u.hungry && '空腹', u.order && '命令中'].filter(Boolean).join('・');
        el.querySelector('.hs').textContent = st;
        const cst = this.cmd && this.cmd.uid === u.id && $('#x-cmd .cmd-st');   // 第89版: 命令の欄にも、HP と状態を出す（カードは隠れている）
        if (cst) { cst.textContent = st; const c = $('#x-cmd .cmd-hp'); c.querySelector('b').style.width = (r * 100) + '%'; c.querySelector('b').className = bar.className; c.lastElementChild.textContent = `${Math.ceil(u.hp)}/${u.maxHp}`; }
        el.classList.toggle('dead', !u.alive);
        el.classList.toggle('slack', u.alive && act === 'slack');
        el.classList.toggle('picked', !!this.cmd && this.cmd.uid === u.id);
      }
    },
    showProposal(p) {
      const el = $('#x-proposal');
      const u = this.ex.unitById(p.unit);
      // 第52版: 気配察知の英雄が、とても強い敵に気づいて撤退を勧める
      if (p.kind === 'sense') el.innerHTML = `${SP.faceImg(u.heroId)}<span>${esc(u.name)}「……この気配、「${esc(p.enemy || '')}」はとても強い。マスター、ここは退きましょう」</span>
        <button type="button" class="btn btn-small btn-gold" data-action="xprop-yes">撤退する</button><button type="button" class="btn btn-small" data-action="xprop-no">戦い続ける</button>`;
      else el.innerHTML = `${SP.faceImg(u.heroId)}<span>${esc(u.name)}が${esc(D.BATTLE_PROPOSALS[p.kind].name)}を提案しています</span>
        <button type="button" class="btn btn-small btn-gold" data-action="xprop-yes">受ける</button><button type="button" class="btn btn-small" data-action="xprop-no">断る</button>`;
      el.classList.toggle('sense', p.kind === 'sense');
      el.hidden = false;
    },
    answerProposal(yes) {
      if (!this.ex) return;
      $('#x-proposal').hidden = true;
      const r = this.ex.answerProposal(yes);
      if (!r.ok) return;
      if (r.kind === 'sense' && !yes) this.log(`マスターは戦い続けることを選んだ`, 'n-sense');
      if (r.ended) this.handle(this.ex.step(0));
    },

    // 命令
    tapUnit(uid) {
      const x = this.ex;
      if (!x || this.ending) return;
      const u = x.unitById(uid);
      if (!u) return;
      if (this.cmd && this.cmd.mode === 'target' && u.side === 'enemy') { this.issue('target', uid); return; }
      if (u.side === 'hero') this.openCmd(uid);
    },
    /** 第116版: 崖をタップ → 「あの崖を登れ」 */
    tapLedge() {
      const x = this.ex; if (!x || this.ending || (this.cmd && this.cmd.mode)) return;
      const r = x.climbOrder(), msg = { few: 'ひとりでは登れない。2人以上いるときに登れる', foes: '近くに敵がいる。戦いが終わってから登れる', tired: 'いまは登れない。傷が癒えて落ち着くのを待とう', left: 'この段に、まだやることが残っている', now: 'もう登りはじめている' }[r.reason];
      if (r.ok) toast('崖を登るように指示した'); else if (msg) toast(msg);
    },
    /** 第118版: 石板・扉をタップ → 「石板を使って通れ」（英雄を選んでいれば、その英雄が石板に残る）。近道は、かんぬきを外しに行く */
    tapGate(k) {
      const x = this.ex; if (!x || this.ending || (this.cmd && this.cmd.mode) || this.orderMode || this.placeMode) return false;
      const id = this.cmd ? this.cmd.uid : null, u = id && x.unitById(id);
      if (k === 'short') { const r = x.shortOrder(id), msg = { bar: '向こう側から閉まっている。回り込めば、かんぬきを外せる', foes: '近くに敵がいる。戦いが終わってから開けられる', now: 'もう開けに向かっている' }[r.reason]; if (r.ok) toast(`${x.unitById(r.id).name}に、かんぬきを外すように指示した`); else if (msg) toast(msg); return true; }
      const r = x.gateOrder(id), msg = { foes: '近くに敵がいる。戦いが終わってから扉へ向かう', tired: 'いまは進めない。傷が癒えて落ち着くのを待とう', left: 'この部屋に、まだやることが残っている', now: 'もう扉へ向かっている' }[r.reason];
      if (r.ok) toast(u ? `${u.name}を石板に残すように指示した` : x.aliveHeroes().length > 1 ? '石板を使って、扉を通るように指示した' : '石像を押すように指示した'); else if (msg) toast(msg);
      return true;
    },
    tapGround(tx, ty) {
      const x = this.ex;
      if (!x || this.ending) return;
      if (this.cmd && this.cmd.mode === 'move') { this.issue('move', { x: tx, y: ty }); return; }
      if (this.placeMode) { this.placeWork(tx, ty); return; }
      if (this.orderMode) {
        const r = x.partyMove(tx, ty);
        if (!r.ok) { toast(r.reason === 'charge' ? '命令の準備中' : '行けない場所'); return; }
        Field.showMoveTarget(tx, ty);
        this.updateTop();
      }
    },
    /** 第62版: 町の防衛の準備（柵・罠のボタンと準備完了）。準備のあいだだけ出す */
    renderPrep() {
      const x = this.ex, box = $('#x-prep');
      const d = x && x.defense && x.defense.town && !x.defense.started && !x.defense.done ? x.defense : null;
      if (!d) { if (!box.hidden) { box.hidden = true; box.innerHTML = ''; this.prepKey = ''; } if (this.placeMode) { this.placeMode = null; Field.placing = null; } return; }
      const cnt = (k) => d.works.filter(w => w.kind === k).length;
      const key = [this.placeMode, cnt('fence'), cnt('trap'), Game.lack(d.workDef.fence.cost), Game.lack(d.workDef.trap.cost)].join('|');
      if (key === this.prepKey && !box.hidden) return;
      this.prepKey = key;
      const btn = (k) => { const w = d.workDef[k], n = cnt(k), full = n >= w.max; return `<button type="button" class="btn btn-small${this.placeMode === k ? ' on' : ''}" data-action="x-work" data-kind="${k}" aria-pressed="${this.placeMode === k}" ${full ? 'disabled' : ''}>${w.name} ${costHTML(w.cost)} <small>${n}/${w.max}</small></button>`; };
      box.innerHTML = `<span class="ph">${this.placeMode ? '光っている地面をタップして' + d.workDef[this.placeMode].name + 'を置く' : '準備: 「指示」で英雄を配置・柵は魔物の足を止め、罠は踏むと弾ける'}</span>
        ${btn('fence')}${btn('trap')}
        <button type="button" class="btn btn-small btn-gold" data-action="x-ready">準備完了</button>`;
      box.hidden = false;
    },
    toggleWork(kind) {
      const x = this.ex;
      if (!x || !x.defense || x.defense.started) return;
      this.placeMode = this.placeMode === kind ? null : kind;
      if (this.placeMode && this.orderMode) { this.orderMode = false; this.updateOrderMode(); }
      Field.placing = this.placeMode;
      this.renderPrep();
    },
    placeWork(tx, ty) {
      const x = this.ex, d = x && x.defense, w = d && d.workDef && d.workDef[this.placeMode];
      if (!w) return;
      const lack = Game.lack(w.cost);
      if (lack) { toast(`${(D.RESOURCES[lack] || D.MATERIALS[lack] || { name: lack }).name}が足りない`); return; }
      const r = x.placeWork(this.placeMode, tx, ty);
      if (!r.ok) { toast({ place: '門の外の、光っている場所に置ける', taken: 'そこにはもう置いてある', max: 'もう置けない', time: 'もう準備の時間は終わった' }[r.reason] || '置けない'); return; }
      Game.pay(w.cost); Game.save();
      if (d.works.filter(k => k.kind === this.placeMode).length >= w.max) { this.placeMode = null; Field.placing = null; }
      this.renderPrep();
    },
    readyTown() {
      const x = this.ex;
      if (!x || !x.startTown()) return;
      this.placeMode = null; Field.placing = null;
      this.handle(x.step(0));
      this.updateTop();
    },
    openCmd(uid) {
      const x = this.ex;
      const u = x.unitById(uid);
      if (!u || !u.alive) return;
      Field.follow(uid);
      if (!x.canCommand()) { toast('命令の準備中'); this.cmd = null; Field.setPicked(uid); return; }
      this.cmd = { uid, mode: 'menu' };
      this.renderCmd();
    },
    renderCmd() {
      const box = $('#x-cmd');
      if (!this.cmd || !this.ex) { box.hidden = true; return; }
      const u = this.ex.unitById(this.cmd.uid);
      Field.setTargeting(this.cmd.mode === 'target');
      Field.setPicked(u.id);
      if (this.cmd.mode === 'target') box.innerHTML = `<span class="ch">${esc(u.name)}: 狙う敵をタップ</span><button type="button" class="btn btn-small" data-action="x-cancel">やめる</button>`;
      else if (this.cmd.mode === 'move') box.innerHTML = `<span class="ch">${esc(u.name)}: 行き先をタップ</span><button type="button" class="btn btn-small" data-action="x-cancel">やめる</button>`;
      else box.innerHTML = `<div class="cmd-top"><span class="ch">${SP.faceImg(u.heroId)}${esc(u.name)}${u.trust < 45 ? ' <small>♥' + u.trust + '</small>' : ''}</span><span class="cmd-hp"><i><b></b></i><span></span></span><span class="cmd-st"></span>
        <button type="button" class="btn btn-small cmd-x" data-action="x-cancel" aria-label="やめる">✕</button></div><div class="cmd-row">
        <button type="button" class="btn btn-small" data-action="x-order" data-type="target">狙え</button>
        <button type="button" class="btn btn-small" data-action="x-order" data-type="skill" ${u.skillT > 0 || !u.skill ? 'disabled' : ''}>スキル</button>
        <button type="button" class="btn btn-small" data-action="x-order" data-type="guard">守れ</button>
        <button type="button" class="btn btn-small" data-action="x-order" data-type="move">ここへ</button>
        <button type="button" class="btn btn-small" data-action="x-order" data-type="flee">逃げろ</button></div>`;
      box.hidden = false;
      this.updateList();
    },
    closeCmd() {
      this.cmd = null;
      const box = $('#x-cmd');
      if (box) { box.hidden = true; box.innerHTML = ''; }
      Field.setTargeting(false);
      Field.setPicked(null);
      if (this.ex) this.updateList();
    },
    chooseOrder(type) {
      if (!this.cmd) return;
      if (type === 'target' || type === 'move') { this.cmd.mode = type; this.renderCmd(); return; }
      this.issue(type, null);
    },
    issue(type, arg) {
      const uid = this.cmd.uid;
      const r = this.ex.command(uid, type, arg);
      this.closeCmd();
      if (!r.ok) { toast(r.reason === 'charge' ? '命令の準備中' : r.reason === 'cd' ? 'スキルはまだ使えない' : r.reason === 'tile' ? '行けない場所' : '命令できない'); return; }
      if (type === 'move' && r.obeyed) Field.showMoveTarget(arg.x, arg.y);
      S().stats.commands = (S().stats.commands || 0) + 1;
      this.updateTop();
    },

    showResult(e) {
      const rg0 = e.region || null;
      this.lastWin = !!e.win;
      const x = this.ex;
      const win = e.win;
      const daily = this.daily;
      const reward = Game.applyBattleResult(this.floorIndex, win, this.partyIds, e.fallen, e.reason, daily ? Object.assign({}, e, { daily: { def: daily.def, tier: daily.tier, caches: e.caches } }) : e);
      renderWallet();
      const fi = this.floorIndex;
      const hasNext = !daily && !rg0 && !e.trial && win && fi + 1 < D.FLOORS.length && Game.isUnlocked(fi + 1);
      const dailyLeft = daily ? Game.dailyTriesLeft() : 0;
      const sup = {};
      for (const k of D.RES_KEYS) if (reward.supplies && reward.supplies[k]) sup[k] = reward.supplies[k];
      const mvpSt = e.heroStats.find(h => h.heroId === e.mvp);
      const vArt = win && e.mvp && !e.fallen.includes(e.mvp) && SP.victoryUrl ? SP.victoryUrl(e.mvp) : null;   // 第13版: 勝ったら MVP は勝利の絵
      const mvp = e.mvp ? `<div class="mvp${vArt ? ' mvp-art' : ''}">${vArt ? `<img class="mvp-v" src="${vArt}" alt="">` : SP.heroImg(e.mvp)}<span><small>MVP</small><b>${esc(nameOf(e.mvp))}</b>${mvpSt ? `<span class="muted">与えた ${num(mvpSt.dmg)}・回復 ${num(mvpSt.heal)}</span>` : ''}</span></div>` : '';
      const ups = reward.levelUps.filter(l => !l.training);
      const awk = reward.awakened && window.Poster && Poster.has(reward.awakened.id) ? reward.awakened : null;   // 第114版: ポスターのある英雄は、結果の前に覚醒の演出（音もその中で鳴らす）
      if (window.Sound && !awk) { if (reward.promoted || reward.awakened) setTimeout(() => window.Sound.play('promote'), 1200); else if (ups.length) setTimeout(() => window.Sound.play('levelup'), 1100); }
      const upsHTML = ups.length ? `<ul class="ups">${ups.map(l => `<li>${SP.faceImg(l.id)}<span>${esc(nameOf(l.id))}<b>Lv${l.from}→${l.to}</b></span></li>`).join('')}</ul>` : '';
      const grow = Object.entries(reward.growth || {}).map(([id, g]) => `${esc(nameOf(id))} ${Object.entries(g).map(([k, v]) => D.STAT_NAMES[k] + '+' + pct(v) + '%').join(' ')}`);
      const lost = reward.fallen.length ? `<ul class="ups lost">${reward.fallen.map(f => `<li>${SP.faceImg(f.id, 'mono')}<span>${esc(f.name)}<b>${f.cause === 'betrayal' ? esc(f.by) + 'に殺された' : '戦死'}</b></span></li>`).join('')}</ul>` : '';
      const slackers = e.heroStats.filter(h => h.slack > 0).map(h => `${nameOf(h.heroId)} ${h.slack}回`);
      const md = D.MISSIONS[e.mission.kind];
      const title = e.reason === 'return' ? '帰還' : win ? '勝利' : e.reason === 'retreat' ? '撤退' : e.reason === 'timeout' ? '時間切れ' : e.reason === 'lost' ? '防衛失敗' : '全滅';
      const rg = e.region || null;
      openModal(`
        <p class="result-title ${win ? 'win' : 'lose'}" id="modal-title">${title}</p>
        ${rg ? `<p class="muted center">${esc(x.label)}・探索 ${rg.pct}%・潰した巣 +${rg.newCamps}（${rg.cleared.length}/${rg.camps}）・物資の箱 +${rg.newCaches}（${rg.taken.length}/${rg.caches}）</p>
          <p class="muted center">拠点 ${rg.outposts}${rg.raidsWon || rg.raidsLost ? `・防衛 ${rg.raidsWon}勝 ${rg.raidsLost}敗` : ''}</p>
          ${(rg.lost || []).length ? `<p class="note">奪われた拠点: ${rg.lost.map(esc).join('・')}（巣に戻った。潰せば取り返せる）</p>` : ''}` : ''}
        <p class="muted center" ${rg ? 'hidden' : ''}>${esc(x.label)}・任務「${esc(md.name)}」${e.mission.done ? '達成' : e.mission.revealed ? '未達成' : 'は不明のまま'}${reward.firstClear ? '・初クリア' : ''}${daily ? `・物資の箱 ${e.caches}/3` : e.clues ? `・手掛かり ${e.clues}` : ''}${e.chest ? '・崖の宝箱' : ''}</p>
        ${e.story && win && e.mission.done ? `<p class="story-done result-story">${esc(e.story.done)}</p>` : ''}
        ${reward.worldSaved ? `<p class="note gold">世界「${esc(S().base.name)}」を救った</p>` : ''}
        ${reward.freedZone && !reward.worldSaved ? `<p class="note gold">${esc(reward.freedZone.name)}を取り戻した${reward.freedZone.natives.length ? `（${reward.freedZone.natives.map(nameOf).join('・')} ♥+10）` : ''}</p>` : ''}
        ${(e.betrayals || []).length ? `<p class="note">${e.betrayals.map(b => `${esc(nameOf(b.by))}が${esc(nameOf(b.victim))}を裏切った`).join('、')}</p>` : ''}
        ${mvp}${lost}${upsHTML}
        ${grow.length ? `<p class="muted center grow">成長: ${grow.join(' / ')}</p>` : ''}
        <p class="rewards center">${reward.gold ? ic('gold') + '+' + num(reward.gold) + '　' : ''}${reward.shards ? ic('shards') + '+' + num(reward.shards) + '　' : ''}${reward.gems ? ic('gems') + '+' + num(reward.gems) : ''}</p>
        ${reward.awakened ? `<p class="note gold awk-note">${esc(nameOf(reward.awakened.id))}は覚醒した。性格の力「${esc(reward.awakened.power.name)}」（${esc(reward.awakened.power.desc)}）</p>` : ''}
        ${Object.keys(reward.effort || {}).length ? `<p class="rewards center sup">努力 ${Object.entries(reward.effort).map(([hid, n]) => `${esc(nameOf(hid))} +${n}`).join('・')}</p>` : ''}
        ${reward.promoted ? `<p class="note gold">${esc(nameOf(reward.promoted.id))}は ★${reward.promoted.star} に昇級した（Lv上限 ${reward.promoted.maxLv}）${reward.promoted.memory ? `<br><span class="memory-flash">記憶がよみがえった。「${esc(reward.promoted.memory)}」</span>` : ''}</p>` : ''}
        ${e.trial && !win ? '<p class="note">試練は突破できなかった。けがが治ったら、また挑める</p>' : ''}
        ${(reward.learned || []).length ? `<p class="note gold">閃き: ${reward.learned.map(l => `${esc(nameOf(l.heroId))}が技${D.skillIcon(l.tech)}「${esc(D.TECHS[l.tech].name)}」を覚えた（${esc(D.INSPIRE_NAMES[l.cond])}）`).join('、')}</p>` : ''}
        ${(reward.fusions || []).map(f => `<p class="note gold">合成: ${esc(nameOf(f.heroId))}の${f.from.map(k => `「${esc(D.TECHS[k].name)}」`).join('と')}が、${D.skillIcon(f.tech)}「${esc(D.TECHS[f.tech].name)}」になった</p>`).join('')}
        ${(reward.artUps || []).length ? `<p class="muted center">術: ${reward.artUps.map(a => `${esc(nameOf(a.id))}${a.training ? '（修行）' : ''}が「${esc(a.name)}」${a.learned ? 'を覚えた' : a.evolved ? (a.awakened ? 'に覚醒した' : 'に進化した') : ' Lv' + a.lv + 'になった'}`).join('・')}</p>` : ''}
        ${(reward.techUps || []).length ? `<p class="muted center">技: ${reward.techUps.map(t => `${esc(nameOf(t.id))}の「${esc(t.name)}」${t.evolved ? `が${t.rank}ランクに${t.awakened ? '覚醒した' : '進化した'}` : `が ${t.rank} Lv${t.lv}になった`}`).join('・')}</p>` : ''}
        ${Object.keys(reward.drops || {}).length ? `<div class="loot-grid" aria-label="手に入れた素材"><p class="lg-title">手に入れた素材</p>${Object.entries(reward.drops).map(([k, n]) => `<span class="lg-it">${ic(k)}<b>${esc(D.MATERIALS[k].name)}</b><em>×${n}</em></span>`).join('')}</div>` : ''}
        ${Object.keys(sup).length ? `<p class="rewards center sup">持ち帰った物資 ${D.RES_KEYS.filter(k => sup[k]).map(k => ic(k) + '+' + num(sup[k])).join('　')}</p>` : ''}
        ${slackers.length ? `<p class="muted center">サボり: ${esc(slackers.join('・'))}</p>` : ''}
        ${reward.newcomer ? `<p class="note">流れ者の英雄「${esc(nameOf(reward.newcomer))}」が来た</p>` : ''}
        <div class="modal-actions">
          ${e.trial ? '' : hasNext ? `<button type="button" class="btn btn-gold" data-action="start" data-floor="${fi + 1}">次へ ${fi + 2}階</button>` : ''}
          ${rg0 ? `<button type="button" class="btn btn-gold" data-action="region-start" data-key="${esc(rg0.key)}" ${Game.partyIds().length ? '' : 'disabled'}>もう一度</button>` : e.trial ? '' : daily ? `<button type="button" class="btn btn-gold" data-action="daily-start" data-tier="${daily.tier}" ${dailyLeft > 0 && Game.partyIds().length ? '' : 'disabled'}>もう一度<small>今日あと${dailyLeft}回</small></button>`
            : `<button type="button" class="btn ${hasNext ? '' : 'btn-gold'}" data-action="start" data-floor="${fi}" ${Game.partyIds().length ? '' : 'disabled'}>${win ? 'もう一度' : '再挑戦'}</button>`}
          <button type="button" class="btn" data-action="result-home">待機室へ</button>
        </div>`, { locked: true, onClose: () => { if (this.ex === x) this.stop(); } });
      if (awk) { const h = D.heroById[awk.id]; Poster.awaken(awk.id, { title: h.title, name: h.name, power: awk.power.name, desc: awk.power.desc }); }
    },
    openTactics() {
      if (!this.ex || this.ending) return;
      this.closeCmd();
      this.paused = true;
      openModal(`<h2 id="modal-title">作戦</h2><div class="tactics" id="battle-tactics-box">${tacticsHTML()}</div>
        <div class="modal-actions"><button type="button" class="btn btn-gold" data-action="close">戻る</button></div>`, { onClose: () => { this.paused = false; this.last = performance.now(); } });
    },
    retreat() {
      if (this.rescueExit()) return;
      if (!this.ex || this.ending) return;
      this.closeCmd();
      this.paused = true;
      if (this.ex.region) {                    // 第42版: 大地図は「帰還」（負けではない・持ち帰れる）
        openModal(`<h2 id="modal-title">待機室へ帰る？</h2><p class="muted">見つけた物資・潰した巣・見た場所は、そのまま持ち帰る。</p>
          <div class="modal-actions"><button type="button" class="btn" data-action="close">続ける</button><button type="button" class="btn btn-gold" data-action="return-yes">帰還</button></div>`, { onClose: () => { this.paused = false; this.last = performance.now(); } });
        return;
      }
      openModal(`<h2 id="modal-title">撤退する？</h2><p class="muted">報酬はなし。生きている英雄は帰れる。</p>
        <div class="modal-actions"><button type="button" class="btn" data-action="close">続ける</button><button type="button" class="btn btn-gold" data-action="retreat-yes">撤退</button></div>`, { onClose: () => { this.paused = false; this.last = performance.now(); } });
    },
  };

  // ---------- 待機室の時間（現実の時間で進む） ----------
  // 第64版: 留守のあいだに伸びた能力値を「前 → 今 ▲伸び」で、伸びた英雄を上に。何をして過ごしたか（分）も添える
  const ACT_NAMES = { manage: '待機室の見回り', train: '訓練', social: '広場で話す', rest: '休む', wander: '散歩', injured: 'けがの手当て', hungry: '空腹で訓練にならない' };
  const awayActName = (k) => k.startsWith('work:') ? ((D.BUILDINGS[k.slice(5)] || {}).name || '仕事') + 'で働く' : (ACT_NAMES[k] || k);
  const fmt1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
  /** 第64版: 留守のあいだの記録を足し合わせる（アプリを裏に回していたあいだも、少しずつ時間が進むので） */
  function mergeAway(a, b) {
    if (!b) return a; if (!a) return b;
    a.ticks += b.ticks;
    for (const [id, g] of Object.entries(b.gains || {})) { const t = a.gains[id] = a.gains[id] || {}; for (const [k, v] of Object.entries(g)) t[k] = (t[k] || 0) + v; }
    for (const [id, g] of Object.entries(b.acts || {})) { const t = a.acts[id] = a.acts[id] || {}; for (const [k, v] of Object.entries(g)) t[k] = (t[k] || 0) + v; }
    return a;
  }
  function awayModal(sum) {
    const subRep = Game.takeSubReport();   // 第72版: サブマスターの報告
    if (!sum || sum.ticks < 3) { if (subRep) { showSubReport(subRep); return true; } return false; }
    const info = Game.ownedList().map((id) => {
      const at = Game.attrs(id), b = Game.owned(id).bonus || {}, g = (sum.gains || {})[id] || {};
      let total = 0;
      const cells = D.STAT_KEYS.map(k => {
        const up = g[k] ? at[k] * g[k] / (1 + (b[k] || 0)) : 0;                // 伸びた分（今の値から逆算）
        total += up / Math.max(1, at[k]);
        if (up < 0.05) return `<span class="st">${D.STAT_NAMES[k]}<b>${fmt1(at[k])}</b></span>`;
        return `<span class="st up">${D.STAT_NAMES[k]}<b>${fmt1(at[k] - up)}<em>→</em>${fmt1(at[k])}</b><i>▲${fmt1(up)}</i></span>`;
      }).join('');
      const acts = Object.entries((sum.acts || {})[id] || {}).sort((p, q) => q[1] - p[1]).slice(0, 3).map(([k, v]) => `${awayActName(k)} ${v}分`).join('・');
      return { id, total, html: `<li class="${total > 0 ? 'grew' : ''}">${faceHTML(id)}<span><span class="away-name">${esc(nameOf(id))}${total > 0 ? '<small class="away-up">能力アップ</small>' : ''}</span><span class="away-stats">${cells}</span>${acts ? `<span class="away-acts">${acts}</span>` : ''}</span></li>` };
    }).sort((p, q) => q.total - p.total);
    const grew = info.filter(x => x.total > 0).length;
    const h = Math.floor(sum.ticks / 60), m = sum.ticks % 60;
    const note = grew ? `<p class="away-sum">訓練で <b>${grew}人</b> の能力値が上がった</p>`
      : `<p class="away-sum muted">能力値が上がった英雄はいなかった${Game.buildingLv('training') > 0 ? '' : '（訓練所を建てると、英雄が勝手に訓練する）'}</p>`;
    openModal(`
      <h2 id="modal-title">留守のあいだに</h2>
      <p class="muted">${h ? h + '時間' : ''}${m}分</p>
      ${note}
      ${subRep ? subReportHTML(subRep) : ''}
      ${info.length ? `<ul class="ups list away-list">${info.map(x => x.html).join('')}</ul>` : ''}
      ${close}`);
    return true;
  }
  let awayAcc = null;        // 第64版: アプリを裏に回していたあいだの記録
  let unwatched = false;     // 第72版: 塔の中・裏に回した・ログアウトのあいだ（次の時計の分は「見ていなかった」として進める）
  /** 第72版: マスターが待機室を見ているか（裏に回した・塔の中・途中で閉じられない画面のあいだは見ていない） */
  const watchingRoom = () => !document.hidden && !unwatched && $('#expedition').hidden && $('#bye').hidden && !($('#modal').dataset.locked && !$('#modal').hidden);
  function clockTick() {
    if (!$('#expedition').hidden || !$('#bye').hidden) return null;
    const watching = watchingRoom();
    if (!document.hidden) unwatched = false;
    const sum = Game.advance(Date.now(), true, watching);
    if (sum && document.hidden && awayAcc) mergeAway(awayAcc, sum);
    { const r = Game.state.sub.report;   // 第72版: 塔から戻ったとき・ミニゲームのあとなど。仲裁・割って入った・探索があればすぐ見せる（小さなことは次の「留守のあいだに」へ）
      if (r && watching && $('#modal').hidden && ((r.mediated && r.mediated.length) || (r.guarded && r.guarded.length) || (r.runs && r.runs.length))) showSubReport(); }      // 第64版: 裏に回っているあいだの伸びもためておく
    const escalated = Game.updateQuarrels(Date.now(), true, watching);
    for (const r of escalated || []) {
      if (r.kind === 'murder') { Room.refresh(); renderNotices(); openModal(`<h2 id="modal-title">殺し合い</h2><p class="center">${esc(r.text)}</p><p class="muted center">仲裁が間に合わなかった。待機室の英雄たちのマスターへの信頼が下がった。</p>${Game.subMaster() ? '' : '<p class="note">サブマスターを選んでおくと、マスターが見ていないあいだの喧嘩を任せられる</p><div class="modal-actions"><button type="button" class="btn btn-gold" data-action="sub">サブマスターを選ぶ</button></div>'}${close}`); }
      else toast(r.text);
    }
    if (sum || (escalated && escalated.length)) { renderWallet(); renderNotices(); Room.refresh(); }
    else if (S().quarrels.length) renderNotices();
    return sum;
  }

  // ---------- ログアウト（保存して、アプリを閉じる） ----------
  function logout() {
    unwatched = true;
    Game.save();
    closeModal();
    Room.stop();
    $('#app').classList.add('closed');
    $('#bye').hidden = false;
    $('#bye button').focus({ preventScroll: true });
    // ホーム画面のアプリやスクリプトで開いた窓なら閉じられる。閉じられなければ「おつかれさまでした」の画面のまま
    try { window.close(); } catch (e) { /* ブラウザが閉じるのを止めた */ }
  }

  // ---------- 遊び方 ----------
  function showIntro() {
    const s = S();
    openModal(`
      <h2 id="modal-title">${esc(s.base.name)}</h2>
      <div class="mira-intro"><img class="mira-stand" src="img/guide/mira_stand.webp" alt="灯守のミラ"><div class="mira-bubble"><b>灯守のミラ</b><span>「わたしは灯守のミラ。ここは、滅びかけた世界「${esc(s.base.name)}」の待機室。塔の<b>100階</b>まで登れば、世界を救える。……消えた国の灯を、いっしょに取り戻して」</span></div></div>
      <ul class="intro">
        <li>まずは召喚で英雄を呼ぶ（はじめの1回は無料）</li>
        <li>建物や英雄をタップ（次元の門 → 塔・召喚）</li>
        <li>ドラッグで見回す・ピンチで寄り引き・ダブルタップで寄る。⟲⟳で45°ずつ回し、⌂で元の見え方に戻る</li>
        <li>待機室の時間は現実と同じ。英雄は勝手に訓練し、喧嘩もする。仲裁はマスターの役目</li>
        <li>英雄はみんな★1から。レベルの上限まで育てたら、素材をそろえて「試練」に挑み、★6 Lv99 まで昇級できる</li>
        <li>技は戦いの中で閃く（ピンチほど閃きやすい）。術は使うほど上達する</li>
        <li>編成でリーダーを決める。リーダーは塔の中で仲間に指示を出し、二手に分かれて探すこともできる</li>
        <li>英雄は素手で呼ばれる。英雄をタップして、はじめの武器（無料）を受け取ろう。武器と防具は鍛冶場で鍛冶の英雄が作る</li>
        <li>塔の中は英雄まかせ。一緒に探索し、手掛かりを調べると任務がわかる。英雄をタップで命令</li>
        <li>畑・石切り場・鉱山で物資を作る。城壁を広げて陣地を大きくする</li>
        <li>次元の門から曜日のダンジョンへ（曜日ごとに手に入る物資が変わる）</li>
        <li>英雄の声は聞こえない。提案に答えて信頼を深める</li>
      </ul>
      <p class="note">倒れた英雄は二度と戻らない。同じ英雄が現れることもない</p>
      <p class="muted center">難易度 ${esc(Game.difficulty().name)}</p>
      <div class="modal-actions"><button type="button" class="btn btn-gold" data-action="close">はじめる</button></div>
      <div class="modal-actions"><button type="button" class="btn btn-small" data-action="reset">最初からやり直す</button></div>
      <details class="credits muted"><summary>クレジット</summary>
        <p>VFX: KanaWorks_AI (@KanaWorks_AI)<br>— 拠点のかがり火の炎（KanaWorks SAKUGA VFX）<br><a href="https://github.com/kanaworksai-hue/kanaworks-sakuga-vfx" target="_blank" rel="noopener">github.com/kanaworksai-hue/kanaworks-sakuga-vfx</a></p>
        <p>拠点の部品: Graveyard Kit by Kenney（kenney.nl・CC0）<br>防衛の砦の石垣の質感: 使用ツール: トーン・マテリアルガチャ（MIYADAIKU）<br>防衛の城（7階）の形と色: 使用ツール: 背景ガチャ（oyasumi-gamedev.com）<br>敵のモデル: Quaternius（CC0）<br>斬撃・魔法のエフェクト: vfx.lab で作成<br>three.js・pixelfx（MIT）</p>
      </details>`,
    { onClose: () => {
      if (S().seenIntro) return;
      S().seenIntro = true; Game.save();
      // 第11版: 英雄は召喚で手に入れる（はじめの1回は無料）
      setTimeout(() => { if (!Game.ownedList().length) gachaModal(); else cardModal(Game.ownedList().slice(0, 1), null, 'はじめの英雄'); }, 0);
    } });
  }

  // ---------- 操作 ----------
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled) return;
    const a = el.dataset.action;
    if (window.Sound && a !== 'sound') window.Sound.play('tap');
    const id = el.dataset.id;
    switch (a) {
      case 'close': closeModal(); break;
      case 'sk-toggle': { const open = el.classList.toggle('open'); el.setAttribute('aria-expanded', String(open)); break; }   // 第58版
      case 'back': { const b = modalBack; if (b) b(); break; }
      case 'help': showIntro(); break;
      case 'logout':
        openModal(`<h2 id="modal-title">ログアウト</h2><p>保存して、アプリを閉じますか？</p><p class="muted">待機室の時間は、閉じているあいだも進みます（最大4時間）。</p>
          <div class="modal-actions"><button type="button" class="btn" data-action="close">やめる</button><button type="button" class="btn btn-gold" data-action="logout-yes">ログアウト</button></div>`, { focus: '[data-action="close"]' });
        break;
      case 'logout-yes': logout(); break;
      case 'bye-back': $('#bye').hidden = true; $('#app').classList.remove('closed'); clockTick(); Room.start(); refreshHome(); $('#logout').focus({ preventScroll: true }); break;
      case 'supplies': suppliesModal(); break;
      case 'fort': fortModal(); break;
      case 'fort-build': { const r = Game.buildFort(el.dataset.key); if (!r.ok) { toast(r.reason === 'floor' ? `${r.req}階クリアで解放` : lackText(r.reason)); break; } renderWallet(); Room.refresh(); renderNotices(); fortModal(`${D.FORT[el.dataset.key].name}が Lv${r.lv} になった`); break; }
      case 'daily': dailyModal(); break;
      case 'notices': noticesModal(); break;
      case 'daily-start': {
        const tier = Number(el.dataset.tier);
        if (EX.ex) { modalOnClose = null; $('#modal').hidden = true; EX.stop(); }
        EX.start(0, tier);
        break;
      }
      case 'region': regionModal(el.dataset.key); break;
      case 'region-from': { const id = el.dataset.id === '' ? null : Number(el.dataset.id); Game.regionSetStart(el.dataset.key, id); regionModal(el.dataset.key); break; }
      case 'region-build': {
        const key = el.dataset.key, id = Number(el.dataset.id), kind = el.dataset.kind;
        const r = Game.regionBuild(key, id, kind);
        if (!r.ok) { toast(lackText(r.reason)); break; }
        renderWallet();
        regionModal(key, `${D.REGION_BUILD[kind].name}を Lv${r.lv} にした`);
        const box = $(`#modal details.outpost [data-id="${id}"]`); if (box) box.closest('details').open = true;
        break;
      }
      case 'region-start': {
        if (EX.ex) { modalOnClose = null; $('#modal').hidden = true; EX.stop(); }
        if (!S().seenDeathWarning) {
          openModal(`<h2 id="modal-title">倒れた英雄は二度と戻らない</h2><p class="muted">危ないときは「撤退」。</p>
            <div class="modal-actions"><button type="button" class="btn" data-action="close">やめる</button><button type="button" class="btn btn-gold" data-action="region-confirmed" data-key="${esc(el.dataset.key)}">出かける</button></div>`);
        } else EX.start(0, null, null, el.dataset.key);
        break;
      }
      case 'region-confirmed': S().seenDeathWarning = true; Game.save(); EX.start(0, null, null, el.dataset.key); break;
      // 第34版: 塔の中の見え方（2D風 ⇔ 3D）
      case 'quality': { const order = ['low', 'mid', 'high']; const q = Field.setQuality(order[(order.indexOf(Field.quality()) + 1) % 3]); syncFieldViewBtn(); toast('画質: ' + Field.qualityName(q) + (q === 'low' ? '（軽い・影とぼかしなし）' : q === 'high' ? '（きれい・重い）' : '')); break; }
      case 'building': buildingModal(el.dataset.key); break;
      case 'dorm-close': window.Dorm.close(); break;
      case 'smithy-close': window.Smithy.close(); break;
      case 'alchroom-close': window.AlchRoom.close(); break;
      case 'storeroom-close': window.StoreRoom.close(); break;
      case 'mineroom-close': window.MineRoom.close(); break;
      case 'build': doBuild(el.dataset.key); break;
      case 'quarrel': quarrelModal(Number(el.dataset.qid)); break;
      case 'mediate': { const r = Game.mediate(Number(el.dataset.qid), el.dataset.side); if (r.ok) { closeModal(); toast(r.text); refreshHome(); } break; }
      case 'tower': towerModal(); break;
      case 'gacha': gachaModal(); break;
      case 'party': partyModal(); break;
      case 'sub': subModal(); break;
      case 'sub-set': { const sid = el.dataset.id || null; Game.setSubMaster(sid); if (el.dataset.from === 'detail') { heroDetail(sid, `${esc(nameOf(sid))}をサブマスターに任命した`); break; } subModal(sid ? `${nameOf(sid)}をサブマスターに任命した` : '任命を解いた'); break; }
      case 'sub-explore': Game.setSubOptions({ explore: !S().sub.explore }); subModal(); break;
      case 'sub-target': Game.setSubOptions({ target: el.dataset.t }); subModal(); break;
      case 'zone': towerZone = Number(el.dataset.z); towerModal(); break;
      case 'floor': floorInfo(Number(el.dataset.floor)); break;
      case 'start': {
        const fi = Number(el.dataset.floor);
        if (EX.ex) { modalOnClose = null; $('#modal').hidden = true; EX.stop(); }
        if (!S().seenDeathWarning) {
          openModal(`<h2 id="modal-title">倒れた英雄は二度と戻らない</h2><p class="muted">危ないときは「撤退」。</p>
            <div class="modal-actions"><button type="button" class="btn" data-action="close">やめる</button><button type="button" class="btn btn-gold" data-action="start-confirmed" data-floor="${fi}">挑戦する</button></div>`);
        } else EX.start(fi);
        break;
      }
      case 'start-confirmed': S().seenDeathWarning = true; Game.save(); EX.start(Number(el.dataset.floor)); break;
      case 'pull': doPull(Number(el.dataset.n)); break;
      case 'sound': window.Sound.setMuted(!window.Sound.muted); syncSoundBtn(); if (!window.Sound.muted) window.Sound.play('coin'); toast(window.Sound.muted ? '音を消しました' : '音を出します'); break;
      // 第22版: 斬撃の見た目（新しい斬撃なめらか → ドット → 前のエフェクト）
      case 'fx-style': { const SF = window.SlashFX; if (!SF) break; const s = SF.nextStyle(); if (s !== 'old') SF.preload(s); el.dataset.style = s; toast('斬撃: ' + SF.LABEL[s]); break; }
      // 第19版: 確認用（URL に ?debug を付けたときだけ出る）
      case 'dbg-res': { const cap = Game.resCap(); for (const k of D.RES_KEYS) S().res[k] = cap; S().gold += 100000; S().gems += 3000; Game.save(); refreshHome(); toast('物資を補充しました（確認用）'); break; }
      case 'dbg-lv': { const v = el.dataset.lv === 'off' ? null : Number(el.dataset.lv); Room.previewLevels(v); toast(v == null ? '実際のレベルに戻しました' : `全施設を Lv${v} で表示中（見るだけ・保存しない）`); break; }
      case 'dbg-demo': { Room._demo = !Room._demo; Room.setDemo(Room._demo); toast(Room._demo ? '見本の英雄を歩かせています（保存しない）' : '見本の英雄を戻しました'); break; }
      case 'hero': heroCard(id); break;
      case 'hero-more': heroDetail(id); break;
      case 'prop-yes': case 'prop-no': {
        const pid = Number(el.dataset.pid);
        const p = S().proposals.find(x => x.id === pid);
        const r = Game.answerProposal(pid, a === 'prop-yes');
        if (!r.ok) { toast(lackText(r.reason)); break; }
        toast(r.accepted ? `${nameOf(p.heroId)}の提案を受けた（♥+${r.trust}）` : `${nameOf(p.heroId)}の提案を断った（♥${r.trust}）`);
        renderWallet(); renderNotices(); Room.refresh();
        if ($('#modal [data-hero-detail]')) heroDetail(p.heroId); else buildingModal('plaza');
        break;
      }
      case 'forge-open': case 'brew-open': {   // 第74版: 欄を開く・閉じる
        const sel = a === 'forge-open' ? forgeSel : brewSel, step = el.dataset.step;
        sel.open = sel.open === step ? null : step;
        pickRerender(a === 'forge-open' ? 'armory' : 'alchemy', sel.open ? '#modal .pick.open .pick-body button:not(:disabled)' : `#modal [data-action=${a}][data-step="${step}"]`);
        break;
      }
      case 'brew-key': brewSel.key = el.dataset.key; picked('brew', 'key'); break;
      case 'brew-extra': brewSel.extra = el.dataset.mat || ''; picked('brew', 'extra'); break;
      case 'brew-alch': brewSel.alch = el.dataset.id; picked('brew', 'alch'); break;
      case 'brew-diff': brewSel.diff = Number(el.dataset.diff) || 0; picked('brew', 'diff'); break;
      case 'brew-go': brewGameModal(); break;
      case 'brew-again': buildingModal('alchemy'); break;
      case 'brew-auto': {
        if (!brewSel.key || brewSel.extra === undefined || !brewSel.alch) { toast('まだ選んでいない欄があります'); break; }
        const r = Game.brewPotion(brewSel.key, brewSel.extra || null, brewSel.alch, null);
        if (!r.ok) { toast(lackText(r.reason)); break; }
        renderWallet();
        buildingModal('alchemy', `${nameOf(r.alch)}が${D.POTIONS[r.key].name}（等級 ${D.GRADES[r.g]}）を ${r.n}つ作った${r.alchUp ? `（${r.alchUp.learned ? '錬金を覚えた' : r.alchUp.evolved ? r.alchUp.name + 'になった' : '錬金の腕が上がった'}）` : ''}`);
        break;
      }
      case 'equip': equipModal(id, el.dataset.kind); break;
      case 'leader': if (Game.setLeader(id)) { toast(`${nameOf(id)}をリーダーにした`); Room.say && Room.say(id, 'start'); } partyModal(); break;
      case 'x-plan': EX.planMenu(); break;
      case 'plan-set': EX.setPlan(el.dataset.plan); break;
      case 'new-world': { try { localStorage.removeItem('seikan-tower-save-v1'); } catch (e) { /* 保存できない環境 */ } location.reload(); break; }
      case 'weapon': weaponModal(id); break;
      case 'armory-type': case 'armory-atype': forgeSel.type = el.dataset.type; picked('forge', 'type'); break;
      case 'forge-kind': if (forgeSel.kind !== el.dataset.kind) { forgeSel.type = null; forgeSel.tier = null; } forgeSel.kind = el.dataset.kind; picked('forge', 'kind'); break;
      case 'forge-tier': {   // 鉱石を選んだあと、魔物の素材も要るなら欄を開いたままにする
        forgeSel.tier = Number(el.dataset.tier);
        const Nt = Game.forgeNeed(forgeSel.kind, forgeSel.type, forgeSel.tier, forgeSel.method || 'forge');
        if (Nt && Nt.mats && !forgeSel.mat) pickRerender('armory', '#modal .pick.open [data-action=forge-mat]:not(:disabled)');
        else picked('forge', 'mat');
        break;
      }
      case 'forge-mat': forgeSel.mat = el.dataset.mat; if (forgeSel.tier != null) picked('forge', 'mat'); else pickRerender('armory', '#modal .pick.open [data-action=forge-tier]'); break;
      case 'forge-alloy': {   // 押すたびに入れたり外したりする。欄は開いたまま
        const t = Number(el.dataset.tier), a = forgeSel.alloy; forgeSel.alloy = a.includes(t) ? a.filter(x => x !== t) : a.concat(t).slice(0, D.ALLOY_MAX);
        pickRerender('armory', `#modal [data-action=forge-alloy][data-tier="${t}"]`); break;
      }
      case 'forge-smith': forgeSel.smith = el.dataset.id; picked('forge', 'smith'); break;
      case 'forge-for': if (forgeSel.kind !== el.dataset.kind) forgeSel.tier = null; forgeSel.kind = el.dataset.kind; forgeSel.type = el.dataset.type; forgeSel.open = null; buildingModal('armory'); break;
      case 'forge-method': forgeSel.method = el.dataset.m; picked('forge', 'method'); break;
      case 'forge-diff': forgeSel.diff = Number(el.dataset.diff) || 0; picked('forge', 'diff'); break;
      case 'forge-go': forgeGameModal(); break;
      case 'forge-again': buildingModal('armory'); break;
      case 'forge-auto': {
        if (!forgeSel.kind || !forgeSel.type || !forgeSel.method || forgeSel.tier == null || !forgeSel.smith) { toast('まだ選んでいない欄があります'); break; }
        const r = Game.forgeItem(forgeSel.kind, forgeSel.type, forgeSel.tier, forgeSel.mat, forgeSel.smith, null, null, forgeSel.method, forgeSel.alloy);
        if (!r.ok) { toast(lackText(r.reason)); break; }
        renderWallet();
        buildingModal('armory', `${nameOf(r.smith)}が${D.epithet(r.item) ? Game.itemName(r.item) : `「${r.item.name}」`}（等級 ${D.GRADES[r.g]}）を作った${r.smithUp ? `（${r.smithUp.learned ? '鍛冶を覚えた' : r.smithUp.evolved ? r.smithUp.name + 'になった' : '鍛冶の腕が上がった'}）` : ''}`);
        break;
      }
      case 'synth': {
        const r = Game.synth(el.dataset.key, Number(el.dataset.n));
        if (!r.ok) { toast(lackText(r.reason)); break; }
        renderWallet();
        buildingModal('storage', `${D.MATERIALS[r.key].name}を ${r.n}個 作った`);
        break;
      }
      case 'equip-atype': equipModal(id, el.dataset.kind, el.dataset.type); break;
      case 'weapon-list': weaponListModal(el.dataset.from); break;
      case 'inventory': invPick = null; inventoryModal(); break;   // 第56版
      case 'inv-tab': invPick = null; inventoryModal(el.dataset.tab); break;
      case 'inv-pick': { const u = Number(el.dataset.uid); invPick = invPick === u ? null : u; inventoryModal(); break; }
      case 'inv-give': { Game.equip(el.dataset.id, Number(el.dataset.uid)); invPick = null; refreshHome(); toast(nameOf(el.dataset.id) + 'に持たせました'); inventoryModal(); break; }
      case 'starter': {
        if (Game.claimStarter(id, el.dataset.type)) { toast(`${nameOf(id)}が木の${D.WEAPONS[el.dataset.type].name}を受け取った`); refreshHome(); }
        heroDetail(id);
        break;
      }
      case 'equip-set': Game.equip(id, Number(el.dataset.uid)); refreshHome(); heroDetail(id); break;
      case 'unequip': Game.unequip(id, el.dataset.kind); refreshHome(); heroDetail(id); break;
      case 'promote': trialModal(id); break;
      case 'awaken': awakenModal(id); break;
      case 'awaken-word': {
        const r = Game.speakToHero(id, el.dataset.key);
        if (!r.ok) break;
        if (r.reached) { if (window.Sound) window.Sound.play('inspire'); awakenModal(id, `言葉が届いた。${esc(nameOf(id))}の目に、静かな光が宿った。覚醒の試練に挑める`); }
        else awakenModal(id, `言葉は届かなかった……（信頼 ${r.trust}）。${esc(nameOf(id))}のことを、もう少し知る必要がある`);
        refreshHome();
        break;
      }
      case 'trial-start': closeModal(); EX.start(Game.trialOptions(id).floorIndex, null, id); break;
      case 'card': cardModal.skip = false; openModal(`<h2 id="modal-title" class="center">カード</h2>${cardHTML(id)}`, { back: el.dataset.from === 'zukan' ? zukanModal : () => heroDetail(id) }); break;
      case 'zukan': zukanModal(); break;
      case 'card-next': closeModal(); break;
      case 'farewell': farewellModal(id); break;
      case 'fw-do': {
        const name = nameOf(id);
        const r = Game.farewell(id);
        if (!r.ok) { toast(r.reason === 'gold' ? '金貨が足りません' : r.reason === 'last' ? '最後の一人は送り出せません' : '送り出せません'); break; }
        modalOnClose = null; closeModal(); refreshHome();
        toast(`${name}は故郷へ帰った（星のかけら +${r.shards}）`);
        break;
      }
      case 'toggle-party': {
        const r = Game.togglePartyMember(id);
        if (r === 'full') toast('編成がいっぱい（5人まで）');
        if (el.dataset.from === 'detail') heroDetail(id); else partyModal();
        break;
      }
      case 'slot-remove': Game.removeFromSlot(Number(el.dataset.i)); partyModal(); break;
      case 'row': Game.toggleRow(id); partyModal(); break;
      case 'auto-party': Game.autoParty(); partyModal(); break;
      case 'tactic': setTactic(el.dataset.key, el.dataset.value); break;
      case 'hero-target': Game.setHeroTarget(id, el.dataset.value || null); $('#hero-targets').innerHTML = heroTargetsHTML(); break;
      case 'reset': if (confirm('保存データをすべて消して、最初からやり直しますか？（元に戻せません）')) { Game.reset(); window.location.reload(); } break;
      case 'result-home': closeModal(); break;
      case 'return-yes': modalOnClose = null; closeModal(); EX.paused = false; if (EX.ex) { EX.ex.returnHome(); EX.handle(EX.ex.step(0)); } break;
      case 'retreat-yes': modalOnClose = null; closeModal(); EX.paused = false; if (EX.ex) { EX.ex.retreat(); EX.handle(EX.ex.step(0)); } break;
      case 'x-unit': EX.tapUnit(el.dataset.uid); break;
      case 'x-order': EX.chooseOrder(el.dataset.type); break;
      case 'x-dodge': EX.orderDodge(); break;
      case 'x-work': EX.toggleWork(el.dataset.kind); break;          // 第62版: 町の防衛の準備
      case 'x-ready': EX.readyTown(); break;
      case 'x-cancel': EX.closeCmd(); break;
      case 'xprop-yes': EX.answerProposal(true); break;
      case 'xprop-no': EX.answerProposal(false); break;
      case 'cam': {                       // 第11版: 回すのは 45° ずつ・⌂ ではじめの見え方に戻す
        const v = el.dataset.v; const target = EX.ex ? Field : Room;
        if (v === 'l') target.rotate(Math.PI / 4); else if (v === 'r') target.rotate(-Math.PI / 4);
        else if (v === 'in') target.zoom(0.78); else if (v === 'out') target.zoom(1.28);
        else if (v === 'all' && EX.ex) Field.follow(null);
        else if (v === 'home' && !EX.ex) Room.resetView();
        break;
      }
      default: break;
    }
  });
  $('#x-speed').addEventListener('click', () => { S().speed = S().speed >= 4 ? 1 : S().speed * 2; Game.save(); EX.updateSpeed(); toast(S().speed === 1 ? 'ふつうの速さ（英雄と一緒に歩く速さ）' : `${S().speed}倍の速さ`); });
  $('#x-tactics').addEventListener('click', () => EX.openTactics());
  $('#x-retreat').addEventListener('click', () => EX.retreat());
  $('#x-order').addEventListener('click', () => { EX.orderMode = !EX.orderMode; if (EX.orderMode && EX.placeMode) { EX.placeMode = null; Field.placing = null; EX.renderPrep(); } EX.updateOrderMode(); toast(EX.orderMode ? '指示: 地面をタップすると全員がそこへ向かう' : 'おまかせ: 英雄が自分で動く'); });
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches && e.target.matches('[data-action=sk-toggle]')) { e.preventDefault(); e.target.click(); return; }   // 第58版: スキルの説明を開く
    if (e.key === 'Escape' && EX.cmd && $('#modal').hidden) { e.preventDefault(); EX.closeCmd(); return; }
    if (e.key === 'Escape' && $('#modal').hidden) { const v = ROOMS().find(o => o.isOpen()); if (v) { e.preventDefault(); v.close(); return; } }
    if (e.key === 'Escape' && !$('#modal').hidden) { if ($('#modal').dataset.locked) return; e.preventDefault(); closeModal(); }
  });
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' && !$('#modal').dataset.locked) closeModal(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { Room.stop(); awayAcc = { ticks: 0, gains: {}, acts: {} }; unwatched = true; }
    else if ($('#expedition').hidden && $('#bye').hidden) {
      const tot = mergeAway(awayAcc, clockTick()); awayAcc = null;
      if (tot && $('#modal').hidden) awayModal(tot);        // 第64版: 戻ってきたら、留守のあいだの伸びを見せる（前は起動したときだけだった）
      Room.start();
    } else awayAcc = null;
  });

  // ---------- 起動 ----------
  Game.init();
  SP.setWeaponSource((id) => Game.weaponOf(id));
  if (S().speed !== 1 && S().speed !== 2 && S().speed !== 4) S().speed = 1;
  const away = Game.advance(Date.now(), false);
  renderWallet();
  mountRoom();
  renderNotices();
  if (!S().seenIntro) showIntro(); else awayModal(away);
  setInterval(clockTick, 5000);

  if (/[?&]debug/.test(location.search) && $('#dbg')) $('#dbg').hidden = false;   // 第19版: 確認用のボタン
  window.__game = { Game, EX, D, Room, Field, renderNotices, clockTick, heroDetail, heroCard, buildingModal, inventoryModal };

  if (/^https?:$/.test(location.protocol)) {
    const link = document.createElement('link');
    link.rel = 'manifest';
    link.href = 'manifest.webmanifest';
    document.head.appendChild(link);
    if ('serviceWorker' in navigator) window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
  }
})();
