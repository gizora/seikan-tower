/* 星喚の塔 — 英雄のカード（第21版）。
   額縁は作者が用意した★1〜★6の額縁の絵（img/frames/frame_N.webp。絵が入る窓は透明）。
   SeikanCard.html({ img, rarity, name, en, title }) を渡すだけで、レアリティの額縁・星・名前のカードになる。
   名前・英字・二つ名・光の反射・★6の光の粒は HTML と CSS で重ねる（拡大しても文字はにじまない）。 */
(function (root) {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // カタカナ → ローマ字（英字表記がない英雄の名前に使う）
  const KANA = {
    ア: 'A', イ: 'I', ウ: 'U', エ: 'E', オ: 'O', カ: 'KA', キ: 'KI', ク: 'KU', ケ: 'KE', コ: 'KO', サ: 'SA', シ: 'SHI', ス: 'SU', セ: 'SE', ソ: 'SO',
    タ: 'TA', チ: 'CHI', ツ: 'TSU', テ: 'TE', ト: 'TO', ナ: 'NA', ニ: 'NI', ヌ: 'NU', ネ: 'NE', ノ: 'NO', ハ: 'HA', ヒ: 'HI', フ: 'FU', ヘ: 'HE', ホ: 'HO',
    マ: 'MA', ミ: 'MI', ム: 'MU', メ: 'ME', モ: 'MO', ヤ: 'YA', ユ: 'YU', ヨ: 'YO', ラ: 'RA', リ: 'RI', ル: 'RU', レ: 'RE', ロ: 'RO', ワ: 'WA', ヲ: 'O', ン: 'N',
    ガ: 'GA', ギ: 'GI', グ: 'GU', ゲ: 'GE', ゴ: 'GO', ザ: 'ZA', ジ: 'JI', ズ: 'ZU', ゼ: 'ZE', ゾ: 'ZO', ダ: 'DA', ヂ: 'JI', ヅ: 'ZU', デ: 'DE', ド: 'DO',
    バ: 'BA', ビ: 'BI', ブ: 'BU', ベ: 'BE', ボ: 'BO', パ: 'PA', ピ: 'PI', プ: 'PU', ペ: 'PE', ポ: 'PO', ヴ: 'VU',
    ァ: 'A', ィ: 'I', ゥ: 'U', ェ: 'E', ォ: 'O',
  };
  const YOON = { ャ: 'YA', ュ: 'YU', ョ: 'YO' };
  function romaji(name) {
    let out = '';
    const s = String(name || '');
    for (let i = 0; i < s.length; i++) {
      const c = s[i], n = s[i + 1];
      if (c === 'ッ') { const nx = KANA[n]; if (nx) out += nx[0]; continue; }
      if (c === 'ー') { const v = out.slice(-1); if (/[AIUEO]/.test(v)) out += v; continue; }
      if (YOON[n] && KANA[c]) { const base = KANA[c]; out += (base === 'SHI' ? 'SH' : base === 'CHI' ? 'CH' : base === 'JI' ? 'J' : base.slice(0, -1) + 'Y') + YOON[n].slice(1); i++; continue; }
      if (/[ァィゥェォ]/.test(n) && KANA[c]) { out += KANA[c].slice(0, -1) + KANA[n]; i++; continue; }
      out += KANA[c] || c;
    }
    return out;
  }
  // レアリティごとの名前の位置（カードの高さに対する割合）と大きさ（カードの幅に対する割合）
  const LAYOUT = {
    1: { name: 0.842, sub: 0.886, size: 10.5 },
    2: { name: 0.858, sub: 0.928, size: 13.5 },
    3: { name: 0.858, sub: 0.928, size: 13.5 },
    4: { name: 0.892, sub: 0.94, size: 9.6 },
    5: { name: 0.862, sub: 0.916, size: 7.6 },
    6: { name: 0.868, sub: 0.922, size: 7.4 },
  };
  const FRAME_BASE = (root.SEIKAN_ASSET_BASE || '') + 'img/frames/frame_';
  /**
   * カードの HTML。opts: { img（絵の URL。なければ額縁だけ）, rarity（1〜6）, name, en（英字。なければカタカナから作る）, title（二つ名）,
   *   pos（絵の object-position）, cls（追加のクラス）, empty（名前も出さない額縁だけ） }
   */
  function html(opts) {
    opts = opts || {};
    const r = Math.max(1, Math.min(6, Math.round(opts.rarity || 1)));
    const L = LAYOUT[r];
    const en = opts.en || romaji(opts.name);
    const sub = [en, opts.title].filter(Boolean).join(' / ');
    const parts = [];
    for (let i = 0; i < 14; i++) parts.push(`<i style="--x:${(8 + (i * 61) % 84)}%;--d:${(i * 0.37) % 3}s;--s:${0.6 + (i % 4) * 0.25}"></i>`);
    return `<div class="scard r${r}${opts.cls ? ' ' + esc(opts.cls) : ''}" data-rarity="${r}" style="--name-y:${L.name * 100}%;--sub-y:${L.sub * 100}%;--name-size:${L.size}cqw">
      <div class="sc-tilt">
        <div class="sc-bg" aria-hidden="true"></div>
        ${opts.img ? `<img class="sc-art" src="${esc(opts.img)}" alt="${esc(opts.name || '')}のイラスト" style="${opts.pos ? 'object-position:' + esc(opts.pos) : ''}" draggable="false">` : ''}
        <div class="sc-shade" aria-hidden="true"></div>
        <img class="sc-frame" src="${FRAME_BASE}${r}.webp" alt="" aria-hidden="true" draggable="false">
        ${r >= 6 ? '<div class="sc-starglow" aria-hidden="true"></div>' : ''}
        ${!opts.empty && opts.name ? `<div class="sc-name"><b>${esc(opts.name)}</b></div><div class="sc-sub">${esc(sub)}</div>` : ''}
        <div class="sc-holo" aria-hidden="true"></div>
        ${r >= 6 ? `<div class="sc-particles" aria-hidden="true">${parts.join('')}</div>` : ''}
        <span class="sr-only">★${r}</span>
      </div>
    </div>`;
  }
  /** マウス・指の位置でカードを少し傾け、光の反射を動かす（el の中の .scard すべて） */
  function bindTilt(el) {
    const cards = el.matches && el.matches('.scard') ? [el] : [...el.querySelectorAll('.scard')];
    for (const c of cards) {
      if (c.__tilt) continue;
      c.__tilt = true;
      c.classList.add('tilt');
      const t = c.querySelector('.sc-tilt');
      const move = (e) => {
        const r = c.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        t.style.transform = `rotateY(${(x - 0.5) * 16}deg) rotateX(${(0.5 - y) * 14}deg)`;
        c.style.setProperty('--mx', (x * 100).toFixed(1) + '%'); c.style.setProperty('--my', (y * 100).toFixed(1) + '%');
        c.classList.add('hover');
      };
      const leave = () => { t.style.transform = ''; c.classList.remove('hover'); };
      c.addEventListener('pointermove', move);
      c.addEventListener('pointerleave', leave);
      c.addEventListener('pointercancel', leave);
    }
  }
  root.SeikanCard = { html, bindTilt, romaji, LAYOUT };
})(typeof window !== 'undefined' ? window : globalThis);
