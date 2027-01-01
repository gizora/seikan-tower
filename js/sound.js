/* 星喚の塔 — 音（第66版で作り直した）。音のファイルは使わず、波形を一度だけ計算して作る。
   前（第13版〜第65版）は「ピー（発振器）とザッ（雑音）をその場で鳴らす」作りだった。いまは、
   ・音の高さが落ちる低い打撃、火花のパチパチ、ガラスの鈴の倍音、うなる和音などを、波形の 1 点ずつ計算して作り、
   ・鳴らすたびに高さ（±3%）と左右（±0.25）を少し変えて、同じ音の繰り返しに聞こえないようにする。
   スマホは画面に触れるまで音が出せないので、最初のタップで準備し、そこから全部の音の波形を少しずつ作っておく。オン・オフは保存する。
   作り方の考え方は moth-lantern-game-vfx（MIT, Techartist）の src/sound.js を参考にした。
   第76版: 8 つの音（会心・矢・回復・技・魔物が倒れる・焼き入れ・泡・注ぐ）は、Mirli（Stable Audio 3.0 SFX）で作った AI の音のファイル（sfx/*.mp3）で鳴らす。
   ファイルが読めない間（開いた直後・file:// で開いたとき）は、これまでの計算で作る音で鳴らす。
   第77版: 斬る音（hit）も Mirli で作り直した音のファイルにした。 */
(function (root) {
  'use strict';
  const SR = 32000, TAU = Math.PI * 2;

  // ---------- 波形を作る道具 ----------
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const R = rng(20261212);
  const op = (fc) => 1 - Math.exp(-TAU * Math.min(fc, SR * 0.45) / SR);   // 1 次のフィルターの係数
  const make = (secs) => new Float32Array(Math.round(secs * SR));
  const at0 = (at) => Math.round((at || 0) * SR);
  function norm(out, peak) { let m = 0; for (const v of out) m = Math.max(m, Math.abs(v)); if (m) for (let i = 0; i < out.length; i++) out[i] *= (peak || 1) / m; return out; }
  /** ループ用: 余分に作った終わりを頭に重ねて、つなぎ目を聞こえなくする */
  function seam(long, secs) {
    const n = Math.round(secs * SR), x = long.length - n, out = long.slice(0, n);
    for (let i = 0; i < x; i++) { const k = i / x; out[i] = out[i] * Math.sqrt(k) + long[n + i] * Math.sqrt(1 - k); }
    return out;
  }
  /** 低い打撃: 音の高さが f0 から f1 へすっと落ちる */
  function thump(out, { f0, f1, drop, dec, amp, at }) {
    const s0 = at0(at); let ph = 0;
    for (let i = 0; s0 + i < out.length; i++) {
      const t = i / SR, e = amp * Math.exp(-t / dec) * Math.min(1, i / 40);
      if (t > dec && e < 1e-4) break;
      ph += TAU * (f1 + (f0 - f1) * Math.exp(-t / drop)) / SR;
      out[s0 + i] += e * Math.sin(ph);
    }
  }
  /** 雑音の破裂: こもり具合が from から to へ下がる（hp で低い所を削る） */
  function burst(out, { from, to, fall, dec, amp, attack, at, hp }) {
    const s0 = at0(at), a = attack || 0.002; let l = 0, h = 0;
    for (let i = 0; s0 + i < out.length; i++) {
      const t = i / SR, e = amp * Math.min(1, t / a) * Math.exp(-t / dec);
      if (t > a && e < 1e-4) break;
      l += op(to + (from - to) * Math.exp(-t / fall)) * (R() * 2 - 1 - l);
      let v = l; if (hp) { h += op(hp) * (l - h); v = l - h; }
      out[s0 + i] += e * v;
    }
  }
  /** 鈴: [周波数, 大きさ, 消える速さ] を重ねる。少しゆらす（vib） */
  function bells(out, notes, o) {
    const s0 = at0(o && o.at), aN = ((o && o.attack) || 0.004) * SR, vib = o && o.vib != null ? o.vib : 0.05;
    for (const [f, amp, dec] of notes) {
      // sin(w·i) を「前の 2 つから次を出す」漸化式で作る（Math.sin を 1 点ずつ呼ぶより何倍も速い）
      const w = TAU * f / SR, c = 2 * Math.cos(w), wv = TAU * 5.3 / SR, cv = 2 * Math.cos(wv), k = Math.exp(-1 / (dec * SR));
      let p1 = -Math.sin(w), p2 = -Math.sin(2 * w), v1 = -Math.sin(wv), v2 = -Math.sin(2 * wv), e = amp;
      for (let i = 0; s0 + i < out.length; i++) {
        const y = c * p1 - p2; p2 = p1; p1 = y;
        const v = cv * v1 - v2; v2 = v1; v1 = v;
        if (i > aN && e < 1e-4) break;
        out[s0 + i] += e * (i < aN ? i / aN : 1) * y * (1 + vib * v);
        e *= k;
      }
    }
  }
  /** ガラスの鈴の倍音（1・2・2.76・5.4 倍） */
  const glass = (f, a, d) => [[f, a, d], [f * 2, a * 0.32, d * 0.5], [f * 2.76, a * 0.16, d * 0.3], [f * 5.4, a * 0.06, d * 0.11]];
  /** 風を切る音: 帯域の雑音が f0 → f1 へ動き、peakAt で一番大きくなる */
  function sweep(out, { dur, f0, f1, amp, at, q, peakAt }) {
    const s0 = at0(at), n = Math.round(dur * SR), pk = peakAt || 0.6; let l = 0, h = 0;
    for (let i = 0; i < n && s0 + i < out.length; i++) {
      const u = i / n, fc = f0 * Math.pow(f1 / f0, u);
      l += op(fc) * (R() * 2 - 1 - l); h += op(fc * (q || 0.25)) * (l - h);
      const e = u < pk ? Math.pow(u / pk, 2) : Math.pow((1 - u) / (1 - pk), 1.5);
      out[s0 + i] += amp * e * (l - h);
    }
  }
  /** 火花のパチパチ（小さな破裂をたくさん） */
  function pops(out, { count, span, amp, at, fmin, fmax }) {
    const s0 = at0(at);
    for (let k = 0; k < count; k++) {
      const u = Math.pow(R(), 1.6), a = amp * (0.2 + 0.8 * R()) * (1 - u * 0.85), dec = 0.0012 + R() * 0.003;
      const f = (fmin || 1500) + R() * ((fmax || 5500) - (fmin || 1500)), p0 = s0 + Math.round(u * span * SR), n = Math.round(dec * 7 * SR);
      for (let i = 0; i < n && p0 + i < out.length; i++) { const t = i / SR; out[p0 + i] += a * Math.exp(-t / dec) * ((R() * 2 - 1) * 0.7 + 0.5 * Math.sin(TAU * f * t)); }
    }
  }
  /** きらめき（高く小さな音が、少しずつ上がりながら消える） */
  function glints(out, { count, span, amp, at, fmin }) {
    const s0 = at0(at);
    for (let k = 0; k < count; k++) {
      const f = (fmin || 2300) * Math.pow(2, R() * 1.5), dec = 0.03 + 0.1 * R(), a = amp * Math.pow(R(), 1.4);
      const p0 = s0 + Math.round(R() * span * SR), n = Math.round(dec * 6 * SR); let ph = 0;
      for (let i = 0; i < n && p0 + i < out.length; i++) { const t = i / SR; ph += TAU * f * (1 + 0.04 * t / dec) / SR; out[p0 + i] += a * Math.exp(-t / dec) * Math.min(1, i / 30) * Math.sin(ph); }
    }
  }
  /** やわらかい音（倍音を少し足した正弦波）。f0 → f1 へ音の高さが動く */
  function voiceTone(out, { f0, f1, dur, amp, at, attack }) {
    const s0 = at0(at), n = Math.round(dur * SR), a = attack || 0.01; let ph = 0;
    for (let i = 0; i < n && s0 + i < out.length; i++) {
      const t = i / SR, u = i / n, e = amp * Math.min(1, t / a) * Math.pow(1 - u, 1.6);
      ph += TAU * (f0 * Math.pow((f1 || f0) / f0, u)) / SR;
      out[s0 + i] += e * (Math.sin(ph) + 0.28 * Math.sin(2 * ph) + 0.08 * Math.sin(3 * ph));
    }
  }
  /** 溜める音: 雑音の帯と音が一緒に上がっていき、最後にぷつっと切れる */
  function riser(out, { dur, amp, at }) {
    const s0 = at0(at), n = Math.round(dur * SR); let l = 0, h = 0, ph = 0;
    for (let i = 0; i < n && s0 + i < out.length; i++) {
      const u = i / n, fc = 350 * Math.pow(18, u), e = amp * Math.pow(u, 2.2) * Math.min(1, (1 - u) * 40);
      l += op(fc) * (R() * 2 - 1 - l); h += op(fc * 0.35) * (l - h);
      ph += TAU * 220 * Math.pow(4, u) / SR;
      out[s0 + i] += e * ((l - h) * 1.4 + 0.3 * Math.sin(ph) + 0.12 * Math.sin(ph * 1.5));
    }
  }
  /** 消える音: 息がすっと抜け、低い音が沈む */
  function snuff(out, { amp, at, dur }) {
    const s0 = at0(at), n = Math.round((dur || 1.2) * SR); let l = 0, ph = 0;
    for (let i = 0; i < n && s0 + i < out.length; i++) {
      const t = i / SR; l += op(150 + 2200 * Math.exp(-t / 0.3)) * (R() * 2 - 1 - l);
      ph += TAU * (90 + 150 * Math.exp(-t / 0.35)) / SR;
      out[s0 + i] += amp * Math.min(1, t / 0.04) * Math.exp(-t / 0.45) * (l * 1.2 + 0.35 * Math.sin(ph));
    }
  }
  const arpGlass = (out, notes, step, a, d, at) => notes.forEach((f, i) => bells(out, glass(f, a, d), { at: (at || 0) + i * step }));

  // ---------- 効果音（js/sound.js と同じ名前） ----------
  // 音の高さは D の長調（レ・ミ・ファ#・ラ・シ）にそろえ、続けて鳴っても濁らないようにした
  const BUILD = {
    slash() { const o = make(0.32); sweep(o, { dur: 0.24, f0: 900, f1: 5200, amp: 1, peakAt: 0.35 }); bells(o, [[2637, 0.18, 0.09]], { at: 0.05, vib: 0 }); return norm(o); },
    thud() { const o = make(0.7); thump(o, { f0: 170, f1: 42, drop: 0.05, dec: 0.22, amp: 1 }); burst(o, { from: 5200, to: 500, fall: 0.05, dec: 0.08, amp: 0.7 }); return norm(o); },
    growl() { const o = make(1.1); const n = o.length; let ph = 0, l = 0; for (let i = 0; i < n; i++) { const t = i / SR, u = i / n, e = Math.min(1, t / 0.12) * Math.pow(1 - u, 0.8); ph += TAU * (62 + 26 * Math.sin(Math.PI * u)) / SR; l += op(420 + 500 * Math.sin(Math.PI * u)) * ((R() * 2 - 1) - l); o[i] += e * (0.6 + 0.4 * Math.sin(TAU * 27 * t)) * (0.7 * Math.sin(ph) + 0.35 * Math.sin(2 * ph) + 0.25 * Math.sin(3 * ph) + 1.1 * l); } return norm(o); },
    beam() { const o = make(1.2); thump(o, { f0: 140, f1: 38, drop: 0.08, dec: 0.5, amp: 0.9 }); const n = o.length; let l = 0, ph = 0; for (let i = 0; i < n; i++) { const t = i / SR, e = Math.min(1, t / 0.02) * (t < 0.55 ? 1 : Math.exp(-(t - 0.55) / 0.16)); l += op(2600 - 1500 * Math.min(1, t)) * ((R() * 2 - 1) - l); ph += TAU * (196 - 60 * t) / SR; o[i] += e * (0.8 * l + 0.22 * Math.sin(ph) + 0.14 * Math.sin(ph * 1.503)); } return norm(o); },
    tap() { const o = make(0.09); burst(o, { from: 5000, to: 1600, fall: 0.01, dec: 0.007, amp: 0.7, hp: 900 }); bells(o, [[2349, 0.2, 0.025]], { vib: 0 }); return norm(o); },
    open() { const o = make(0.4); sweep(o, { dur: 0.2, f0: 700, f1: 2600, amp: 1, peakAt: 0.5 }); bells(o, glass(1175, 0.35, 0.22), { at: 0.05 }); return norm(o); },
    coin() { const o = make(0.9); bells(o, glass(1568, 1, 0.3)); bells(o, glass(2093, 0.85, 0.42), { at: 0.07 }); glints(o, { count: 10, span: 0.3, amp: 0.25, fmin: 3000 }); return norm(o); },
    summonCharge() { const o = make(1.35); riser(o, { dur: 1.3, amp: 1 }); thump(o, { f0: 70, f1: 50, drop: 0.5, dec: 0.9, amp: 0.35 }); glints(o, { count: 22, span: 0.5, amp: 0.25, at: 0.75 }); return norm(o); },
    summonPillar(tier) {
      const o = make(tier === 'gold' ? 2.8 : 2.0);
      const ch = { blue: [587.3, 740, 880], violet: [587.3, 740, 880, 1174.7], gold: [659.3, 830.6, 987.8, 1318.5, 1661.2] }[tier] || [587.3, 740, 880];
      ch.forEach((f, i) => bells(o, glass(f, 0.5, tier === 'gold' ? 1.6 : 1.0), { at: i * 0.06, attack: 0.01 }));
      burst(o, { from: 7000, to: 2500, fall: 0.3, dec: 0.5, amp: 0.25, attack: 0.05, hp: 2000 });
      if (tier === 'gold') { thump(o, { f0: 90, f1: 36, drop: 0.12, dec: 0.9, amp: 0.6 }); glints(o, { count: 40, span: 1.6, amp: 0.25 }); }
      else glints(o, { count: 14, span: 0.9, amp: 0.18 });
      return norm(o);
    },
    summonFlash() {
      const o = make(2.6);
      thump(o, { f0: 120, f1: 40, drop: 0.05, dec: 0.4, amp: 0.9 });
      burst(o, { from: 9000, to: 400, fall: 0.18, dec: 0.32, amp: 1.2 });
      bells(o, [[587.3, 0.3, 1.4], [880, 0.26, 1.2], [1174.7, 0.2, 1.0], [1480, 0.14, 0.8], [1760, 0.12, 0.7], [2349.3, 0.08, 0.5]], { attack: 0.01 });
      return norm(o);
    },
    cardIn() { const o = make(0.55); sweep(o, { dur: 0.5, f0: 380, f1: 3000, amp: 1, peakAt: 0.7 }); return norm(o); },
    cardFlip() { const o = make(0.45); burst(o, { from: 6000, to: 2500, fall: 0.02, dec: 0.025, amp: 0.8, hp: 1800 }); bells(o, glass(1760, 0.45, 0.16), { at: 0.02 }); return norm(o); },
    reveal() { const o = make(1.2); arpGlass(o, [784, 987.8, 1174.7, 1568], 0.07, 0.5, 0.45); glints(o, { count: 12, span: 0.5, amp: 0.2, at: 0.2 }); return norm(o); },
    // 第72版: 鍛冶のミニゲーム。金床を打つ音（金属の鳴りは倍音が整数倍でない）・外れの鈍い音・焼き入れのジュッ・火入れのごうっ
    anvil() { const o = make(0.9); thump(o, { f0: 260, f1: 110, drop: 0.015, dec: 0.05, amp: 0.8 }); burst(o, { from: 9000, to: 2500, fall: 0.01, dec: 0.012, amp: 0.9, hp: 1200 });
      bells(o, [[1480, 0.55, 0.5], [2093, 0.3, 0.32], [3328, 0.22, 0.2], [4410, 0.12, 0.12], [5920, 0.06, 0.07]], { vib: 0, attack: 0.001 }); pops(o, { count: 14, span: 0.18, amp: 0.3, fmin: 3000, fmax: 7000 }); return norm(o); },
    anvilGood() { const o = make(0.6); thump(o, { f0: 220, f1: 100, drop: 0.015, dec: 0.05, amp: 0.9 }); burst(o, { from: 7000, to: 1800, fall: 0.01, dec: 0.012, amp: 0.8, hp: 900 });
      bells(o, [[1318.5, 0.4, 0.3], [1980, 0.2, 0.18], [3100, 0.1, 0.1]], { vib: 0, attack: 0.001 }); pops(o, { count: 6, span: 0.1, amp: 0.2, fmin: 2500 }); return norm(o); },
    anvilMiss() { const o = make(0.35); thump(o, { f0: 150, f1: 60, drop: 0.02, dec: 0.08, amp: 1 }); burst(o, { from: 1800, to: 300, fall: 0.02, dec: 0.04, amp: 0.7 }); bells(o, [[620, 0.12, 0.08], [913, 0.06, 0.05]], { vib: 0 }); return norm(o); },
    quench() { const o = make(1.6); burst(o, { from: 9000, to: 3500, fall: 0.5, dec: 0.45, amp: 1, attack: 0.01, hp: 2200 }); pops(o, { count: 60, span: 1.1, amp: 0.35, fmin: 2500, fmax: 8000 }); thump(o, { f0: 120, f1: 60, drop: 0.03, dec: 0.12, amp: 0.4 }); return norm(o); },
    forgeFire() { const o = make(0.8); sweep(o, { dur: 0.7, f0: 300, f1: 1400, amp: 1, peakAt: 0.35, q: 0.3 }); pops(o, { count: 18, span: 0.6, amp: 0.25 }); return norm(o); },
    // 第74版: 錬金のミニゲーム。大釜の泡・刻む音・瓶の音・注ぐ音・うまくいった音・外れの音
    bubble() { const o = make(0.7); pops(o, { count: 14, span: 0.6, amp: 0.6, fmin: 180, fmax: 700 }); thump(o, { f0: 140, f1: 90, drop: 0.05, dec: 0.08, amp: 0.3, at: 0.1 }); return norm(o); },
    chop() { const o = make(0.25); thump(o, { f0: 240, f1: 120, drop: 0.01, dec: 0.03, amp: 1 }); burst(o, { from: 5000, to: 1500, fall: 0.01, dec: 0.02, amp: 0.6, hp: 900 }); return norm(o); },
    grab() { const o = make(0.22); thump(o, { f0: 320, f1: 150, drop: 0.01, dec: 0.03, amp: 0.6 }); burst(o, { from: 3800, to: 900, fall: 0.012, dec: 0.03, amp: 1, hp: 500 }); return norm(o); },      // 第116版: 手をつかむ・宝箱が開く
    chest() { const o = make(1.3); thump(o, { f0: 190, f1: 90, drop: 0.02, dec: 0.06, amp: 0.7 }); burst(o, { from: 1800, to: 600, fall: 0.12, dec: 0.09, amp: 0.5 }); arpGlass(o, [784, 988, 1175, 1568], 0.08, 0.5, 0.5); return norm(o); },
    clink() { const o = make(0.6); bells(o, glass(2093, 0.4, 0.3), { attack: 0.001 }); return norm(o); },
    pourL() { const o = make(0.9); burst(o, { from: 1600, to: 700, fall: 0.6, dec: 0.5, amp: 0.8, attack: 0.08 }); pops(o, { count: 30, span: 0.8, amp: 0.25, fmin: 500, fmax: 1800 }); return norm(o); },
    brewGood() { const o = make(0.7); arpGlass(o, [1046.5, 1318.5, 1568], 0.05, 0.35, 0.45); return norm(o); },
    brewMiss() { const o = make(0.4); thump(o, { f0: 130, f1: 70, drop: 0.03, dec: 0.1, amp: 1 }); pops(o, { count: 6, span: 0.2, amp: 0.4, fmin: 200, fmax: 500 }); return norm(o); },
    // 戦い（何度も鳴るので、短く・低めに）
    hit() { const o = make(0.22); thump(o, { f0: 170, f1: 70, drop: 0.02, dec: 0.07, amp: 1 }); burst(o, { from: 4000, to: 600, fall: 0.02, dec: 0.035, amp: 0.7 }); pops(o, { count: 5, span: 0.05, amp: 0.25 }); return norm(o); },
    crit() { const o = make(0.6); thump(o, { f0: 210, f1: 50, drop: 0.03, dec: 0.14, amp: 1 }); burst(o, { from: 7000, to: 700, fall: 0.05, dec: 0.09, amp: 0.9 }); pops(o, { count: 30, span: 0.35, amp: 0.4 }); bells(o, glass(1318.5, 0.2, 0.22), { vib: 0 }); return norm(o); },
    shot() { const o = make(0.28); sweep(o, { dur: 0.14, f0: 3500, f1: 1200, amp: 0.9, peakAt: 0.3, q: 0.4 }); thump(o, { f0: 300, f1: 120, drop: 0.015, dec: 0.03, amp: 0.5, at: 0.12 }); return norm(o); },
    miss() { const o = make(0.28); sweep(o, { dur: 0.22, f0: 1200, f1: 4200, amp: 0.8, peakAt: 0.5 }); return norm(o); },
    heal() { const o = make(1.0); arpGlass(o, [880, 1108.7, 1318.5], 0.06, 0.4, 0.5); glints(o, { count: 14, span: 0.6, amp: 0.22, fmin: 3000 }); return norm(o); },
    skill() { const o = make(0.7); sweep(o, { dur: 0.3, f0: 700, f1: 3200, amp: 0.8, peakAt: 0.75 }); voiceTone(o, { f0: 330, f1: 990, dur: 0.25, amp: 0.25 }); bells(o, glass(1318.5, 0.4, 0.28), { at: 0.24 }); return norm(o); },
    death() { const o = make(0.9); thump(o, { f0: 140, f1: 45, drop: 0.08, dec: 0.25, amp: 0.8 }); snuff(o, { amp: 0.55, dur: 0.85 }); return norm(o); },
    heroDown() { const o = make(1.9); [587.3, 466.2, 392].forEach((f, i) => bells(o, glass(f, 0.5, 0.7 + i * 0.25), { at: i * 0.24, attack: 0.01 })); snuff(o, { amp: 0.35, at: 0.3, dur: 1.5 }); return norm(o); },
    inspire() {
      const o = make(1.8);
      burst(o, { from: 3000, to: 300, fall: 0.3, dec: 0.5, amp: 0.45, attack: 0.04 });
      bells(o, [[587.3, 0.25, 1.2], [880, 0.22, 1.1], [1174.7, 0.2, 1.0], [1480, 0.12, 0.8]], { attack: 0.03 });
      glints(o, { count: 26, span: 1.0, amp: 0.2 });
      return norm(o);
    },
    levelup() { const o = make(1.3); arpGlass(o, [587.3, 659.3, 740, 880, 987.8, 1174.7], 0.055, 0.45, 0.4); glints(o, { count: 14, span: 0.5, amp: 0.2, at: 0.3 }); return norm(o); },
    victory() {
      const o = make(2.6);
      arpGlass(o, [587.3, 740, 880], 0.12, 0.45, 0.45);
      thump(o, { f0: 110, f1: 55, drop: 0.08, dec: 0.5, amp: 0.5, at: 0.38 });
      bells(o, [[587.3, 0.3, 1.6], [740, 0.24, 1.5], [880, 0.24, 1.4], [1174.7, 0.2, 1.2], [1480, 0.12, 1.0]], { at: 0.38, attack: 0.015 });
      glints(o, { count: 30, span: 1.4, amp: 0.2, at: 0.4 });
      return norm(o);
    },
    /** 第86版: 警告（低い方へ落ちる 2 音を 2 回） */
    warning() {
      const o = make(1.0);
      [0, 0.36].forEach(at => { voiceTone(o, { f0: 880, f1: 860, dur: 0.17, amp: 0.7, at, attack: 0.004 }); voiceTone(o, { f0: 622, f1: 600, dur: 0.24, amp: 0.7, at: at + 0.15, attack: 0.004 }); });
      thump(o, { f0: 120, f1: 45, drop: 0.05, dec: 0.3, amp: 0.7 });
      return norm(o);
    },
    defeat() {
      const o = make(2.4);
      [587.3, 523.3, 440, 349.2].forEach((f, i) => bells(o, glass(f, 0.45, 0.9), { at: i * 0.38, attack: 0.02, vib: 0.03 }));
      voiceTone(o, { f0: 73.4, f1: 65.4, dur: 2.3, amp: 0.25, attack: 0.3 });
      snuff(o, { amp: 0.3, at: 1.2, dur: 1.2 });
      return norm(o);
    },
    promote() {
      const o = make(3.6);
      thump(o, { f0: 90, f1: 34, drop: 0.12, dec: 0.9, amp: 0.9 });
      burst(o, { from: 3000, to: 220, fall: 0.4, dec: 0.7, amp: 0.8, attack: 0.04 });
      bells(o, [[146.8, 0.3, 2.4], [293.7, 0.3, 2.2], [370, 0.22, 2.0], [440, 0.24, 2.1], [587.3, 0.2, 1.8], [659.3, 0.14, 1.6], [880, 0.12, 1.4], [1174.7, 0.08, 1.0]], { attack: 0.06 });
      glints(o, { count: 40, span: 2.2, amp: 0.2, at: 0.2 });
      return norm(o);
    },
  };
  // 大きさ（いまの音と同じくらいの聞こえ方になるよう合わせた）・鳴らすたびに変えるか
  // （いまの音の一番大きい所の 1.4 倍くらい。いまの音が小さすぎるものは 0.05 にそろえた。tests/scenario-sound66.json で測った）
  const MIX = {
    tap: [0.056, 1], open: [0.056, 1], coin: [0.062], summonCharge: [0.45], summonPillar: [0.3], summonFlash: [0.46], cardIn: [0.055], cardFlip: [0.18], reveal: [0.092],
    hit: [0.106, 1], crit: [0.2, 1], shot: [0.056, 1], miss: [0.057, 1], heal: [0.062, 1], skill: [0.061, 1], death: [0.135, 1], heroDown: [0.124],
    inspire: [0.18], levelup: [0.076], victory: [0.18], defeat: [0.096], warning: [0.12], promote: [0.14],
    anvil: [0.14, 1], anvilGood: [0.11, 1], anvilMiss: [0.1, 1], quench: [0.09], forgeFire: [0.07],   // 第72版: 鍛冶のミニゲーム
    bubble: [0.06, 1], chop: [0.09, 1], clink: [0.07, 1], grab: [0.12, 1], chest: [0.12], pourL: [0.06], brewGood: [0.07, 1], brewMiss: [0.08, 1],   // 第74版: 錬金のミニゲーム
  };
  // 第76版: 音のファイルで鳴らす音とその大きさ（いまの音と、いちばん大きい 80ms の強さがそろうように計算した）
  const FILES = { hit: 0.149, crit: 0.124, shot: 0.05, heal: 0.065, skill: 0.073, death: 0.189, quench: 0.124, bubble: 0.076, pourL: 0.084 };
  const fileBufs = {};
  let filesAsked = false;
  function loadFiles() {
    if (filesAsked || !ctx || typeof fetch !== 'function') return; filesAsked = true;
    for (const name of Object.keys(FILES)) {
      fetch('sfx/' + name + '.mp3')
        .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then(a => new Promise((ok, ng) => { const p = ctx.decodeAudioData(a, ok, ng); if (p && p.catch) p.catch(ng); }))
        .then(b => { fileBufs[name] = b; })
        .catch(() => { /* 読めなければ計算で作る音のまま */ });
    }
  }

  // ---------- 環境音（待機室: 昼は風と鳥、夜は虫・遠い和音・灯のパチパチ） ----------
  const AMB = {
    air() { const l = make(4.4); let a = 0; for (let i = 0; i < l.length; i++) { a += op(420) * (R() * 2 - 1 - a); l[i] = a; } return norm(seam(l, 4.1)); },
    crickets() {   // 遠くの虫: 一定の速さのトリルが、ふくらんだりしぼんだりする（ループの中に区切りがちょうど入る長さ）
      const mk = (f, hz, secs, swell) => {
        const n = Math.round(SR / hz), len = Math.round(secs * hz) * n, out = new Float32Array(len), loops = Math.max(1, Math.round(len / SR / swell));
        const env = new Float32Array(n);                     // 1 回の「ジッ」の山の形（何度も同じなので表にしておく）
        for (let i = 0; i < n; i++) { const ph = i / n, e = ph < 0.6 ? Math.sin(Math.PI * ph / 0.6) : 0; env[i] = e * e; }
        const w = TAU * f / SR, c = 2 * Math.cos(w), ws = TAU * loops / len, cs = 2 * Math.cos(ws);
        let p1 = -Math.sin(w), p2 = -Math.sin(2 * w), q1 = -Math.sin(ws), q2 = -Math.sin(2 * ws);
        for (let i = 0; i < len; i++) {
          const y = c * p1 - p2; p2 = p1; p1 = y;
          const z = cs * q1 - q2; q2 = q1; q1 = z;
          out[i] = env[i % n] * (0.55 + 0.45 * z) * y;
        }
        return out;
      };
      const a = mk(3050, 43, 11.7, 5.8), b = mk(4870, 57, 11.7, 3.9);
      for (let i = 0; i < a.length && i < b.length; i++) a[i] = a[i] * 0.7 + b[i] * 0.35;
      return norm(a);
    },
    chord() { const st = chordSteps(); let r; for (const fn of st) r = fn(); return r; },
    fire() {       // 灯のパチパチ
      const secs = 3.7, long = make(secs + 0.3), len = long.length; let l = 0, l2 = 0;
      for (let i = 0; i < len; i++) { l += op(240) * (R() * 2 - 1 - l); l2 += op(0.7) * (R() - l2); long[i] = l * (0.55 + 0.9 * l2) * 0.9; }
      for (let k = 0; k < secs * 30; k++) {
        const big = R() < 0.1, amp = big ? 0.5 + 0.5 * R() : 0.06 + 0.24 * R() * R(), dec = (big ? 0.0035 : 0.0012) + R() * 0.0025;
        const f = 1400 + R() * 4200, s0 = Math.round(R() * secs * SR), n = Math.round(dec * 7 * SR);
        for (let i = 0; i < n; i++) { const t = i / SR; long[(s0 + i) % len] += amp * Math.exp(-t / dec) * ((R() * 2 - 1) * 0.75 + 0.45 * Math.sin(TAU * f * t)); }
      }
      return norm(seam(long, secs));
    },
    bird(k) {      // 鳥のさえずり: 短い音が 2〜5 回、上がったり下がったり（4 種類）
      const o = make(0.9), syl = 2 + (k % 4), base = 2600 + k * 380;
      for (let s = 0; s < syl; s++) {
        const at = s * (0.09 + 0.03 * (k % 2)), up = (s + k) % 2 === 0, f0 = base * (up ? 0.85 : 1.25), f1 = base * (up ? 1.3 : 0.8), n = Math.round(0.06 * SR), s0 = at0(at); let ph = 0;
        for (let i = 0; i < n && s0 + i < o.length; i++) { const u = i / n; ph += TAU * (f0 + (f1 - f0) * u + 180 * Math.sin(TAU * 38 * i / SR)) / SR; o[s0 + i] += Math.sin(Math.PI * u) * Math.sin(ph); }
      }
      return norm(o);
    },
  };

  /** 低くあたたかい和音（D・A・D・F#・A・E）。どの音もループの長さにちょうど収まる。
      重いので声部ごとの 6 つの手順に分け、間をあけて作れるようにした（最後の手順が波形を返す） */
  function chordSteps() {
    const secs = 8, out = make(secs), q = 1 / secs;
    const osc = (freq, phase) => { const w = TAU * freq / SR; return { c: 2 * Math.cos(w), p1: Math.sin(phase - w), p2: Math.sin(phase - 2 * w) }; };
    const step = (o) => { const y = o.c * o.p1 - o.p2; o.p2 = o.p1; o.p1 = y; return y; };
    const steps = [[73.42, 0.9], [110, 0.7], [146.83, 0.55], [185, 0.35], [220, 0.3], [329.63, 0.14]].map(([f0, a], v) => () => {
      const f = Math.round(f0 / q) * q, sw = osc(1 / secs, TAU * v * 0.17);
      const parts = [];
      for (const d of [-q, q]) parts.push([osc(f + d, 0), 1], [osc(2 * (f + d), 0), 0.28], [osc(3 * (f + d), 0), 0.08]);
      for (let i = 0; i < out.length; i++) {
        let x = 0; for (const [o, m] of parts) x += m * step(o);
        out[i] += a * (0.6 + 0.4 * step(sw)) * x;
      }
    });
    steps.push(() => norm(out));
    return steps;
  }

  // ---------- 鳴らす仕組み ----------
  let ctx = null, master = null, sfxBus = null, ambBus = null, meter = null;
  let muted = false;
  try { muted = root.localStorage && localStorage.getItem('seikan-sound') === 'off'; } catch (e) { muted = false; }
  const bufs = {}, last = {};
  function init() {
    if (ctx) return ctx;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();        // 打撃が重なっても音が割れないように
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8;
    master.connect(comp); comp.connect(ctx.destination);
    meter = ctx.createAnalyser(); meter.fftSize = 2048; comp.connect(meter);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 1; sfxBus.connect(master);
    ambBus = ctx.createGain(); ambBus.gain.value = 1; ambBus.connect(master);
    return ctx;
  }
  function unlock() { if (!init()) return; if (ctx.state === 'suspended') ctx.resume(); loadFiles(); warm(); }   // 最初のタップで、すべての音を少しずつ作り始める
  root.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  root.addEventListener('keydown', unlock, { capture: true });
  const ok = () => ctx && ctx.state === 'running' && !muted;
  /** 波形を作って Web Audio の入れ物にする（はじめて鳴らすときに 1 回だけ） */
  function buffer(key, fn) {
    if (bufs[key]) return bufs[key];
    const d = fn(), b = ctx.createBuffer(1, d.length, SR);
    b.copyToChannel ? b.copyToChannel(d, 0) : b.getChannelData(0).set(d);
    return (bufs[key] = b);
  }
  function prepAmb(name, cb) {
    const key = 'amb:' + name;
    if (bufs[key]) { cb(); return; }
    const steps = name === 'chord' ? chordSteps() : [() => AMB[name]()];
    let d = null;
    const run = () => { d = steps.shift()(); if (steps.length) setTimeout(run, 16); else { buffer(key, () => d); cb(); } };
    run();
  }
  function voice(b, gain, pan, rate, bus) {
    const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate || 1;
    const g = ctx.createGain(); g.gain.value = gain;
    let node = g;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan || 0)); g.connect(p); node = p; }
    s.connect(g); node.connect(bus || sfxBus); s.start();
    return s;
  }
  function fire(name, arg) {
    const [gain, vary] = MIX[name] || [0.25];
    const fb = !arg && fileBufs[name];
    if (fb) { voice(fb, FILES[name], vary ? (R() - 0.5) * 0.5 : 0, vary ? 1 + (R() - 0.5) * 0.06 : 1); return; }
    const key = arg ? name + ':' + arg : name;
    const b = buffer(key, () => BUILD[name](arg));
    voice(b, gain, vary ? (R() - 0.5) * 0.5 : 0, vary ? 1 + (R() - 0.5) * 0.06 : 1);
  }
  /** 使う前に、よく鳴る音の波形を少しずつ作っておく（最初の 1 回で詰まらないように） */
  let warmed = false;
  function warm() {
    if (warmed || !ctx) return; warmed = true;
    const list = ['tap', 'hit', 'crit', 'shot', 'miss', 'heal', 'skill', 'death', 'coin', 'open', 'levelup', 'heroDown', 'inspire', 'victory', 'defeat', 'promote',
      'summonCharge', 'summonPillar:blue', 'summonPillar:violet', 'summonPillar:gold', 'summonFlash', 'cardIn', 'cardFlip', 'reveal'];
    const step = () => { const k = list.shift(); if (!k) return; const [n, a] = k.split(':'); buffer(k, () => BUILD[n](a)); setTimeout(step, 40); };
    setTimeout(step, 200);
  }

  let amb = null;
  function startAmbient(kind) {
    if (!ctx) return;
    stopAmbient();
    const loop = (name, filt) => {
      const s = ctx.createBufferSource(); s.buffer = buffer('amb:' + name, AMB[name]); s.loop = true;
      const g = ctx.createGain(); g.gain.value = 0;
      let node = s; if (filt) { const f = ctx.createBiquadFilter(); f.type = filt[0]; f.frequency.value = filt[1]; s.connect(f); node = f; }
      node.connect(g); g.connect(ambBus); s.start(0, R() * s.buffer.duration);
      return { s, g };
    };
    const me = amb = { kind, night: null, live: {}, timer: 0 };
    // 4 つの音を一度に作ると画面が止まるので、1 つずつ間をあけて作り、できたものから静かに鳴らし始める
    const want = [['air'], ['fire', ['highpass', 90]], ['crickets', ['lowpass', 5600]], ['chord']];
    const next = () => {
      if (amb !== me) return;
      const w = want.shift(); if (!w) return;
      prepAmb(w[0], () => { if (amb !== me) return; me.live[w[0]] = loop(w[0], w[1]); me.mixNow(false, true); setTimeout(next, 40); });
    };
    const mixNow = (first, noBird) => {      // first: すぐ合わせる・noBird: 鳥を鳴らさない（新しい音を足したとき）
      if (!amb) return;
      const n = typeof amb.night === 'function' ? Math.max(0, Math.min(1, amb.night())) : 0, L = amb.live, t = ctx.currentTime, k = first ? 0.05 : 1.2;
      const set = (name, v) => { if (L[name]) L[name].g.gain.setTargetAtTime(v, t, k); };
      set('air', 0.024 - 0.007 * n);
      set('crickets', 0.01 * n);
      set('chord', 0.004 + 0.01 * n);
      set('fire', 0.0055 * n);
      if (!first && !noBird && n < 0.5 && ok() && R() < 0.22) {     // 昼だけ、ときどき鳥
        const k2 = Math.floor(R() * 4);
        voice(buffer('amb:bird' + k2, () => AMB.bird(k2)), 0.014 + R() * 0.01, (R() - 0.5) * 1.4, 0.9 + R() * 0.25, ambBus);
      }
    };
    me.mixNow = mixNow;
    me.timer = setInterval(() => mixNow(false), 900);
    next();
  }
  function stopAmbient() {
    if (!amb) return;
    clearInterval(amb.timer);
    const live = amb.live; amb = null;
    for (const v of Object.values(live)) { try { v.g.gain.setTargetAtTime(0, ctx.currentTime, 0.2); v.s.stop(ctx.currentTime + 1); } catch (e) { /* 止まっている */ } }
  }

  const Sound = {
    /** 効果音を鳴らす。同じ音は短い間に何度も鳴らさない */
    play(name, arg, gap) {
      if (!ok() || !BUILD[name]) return;
      const now = performance.now();
      if (last[name] && now - last[name] < (gap == null ? 45 : gap)) return;
      last[name] = now;
      try { fire(name, arg); } catch (e) { /* 音が出なくても遊べる */ }
      warm();
    },
    /** 第120版: 大きさ・高さ・始まるまでの秒を決めて鳴らす（鍛冶のミニゲーム）。続けて打つほど高くなる音などに使う */
    tone(name, vol, rate, at) {
      if (!ok() || !BUILD[name]) return;
      const go = () => { try { const fb = fileBufs[name]; voice(fb || buffer(name, () => BUILD[name]()), (fb ? FILES[name] : (MIX[name] || [0.25])[0]) * (vol == null ? 1 : vol), 0, rate || 1); } catch (e) { /* 音が出なくても遊べる */ } };
      if (at) setTimeout(() => { if (ok()) go(); }, at * 1000); else go();
    },
    /** 塔の中の出来事 → 音（js/sound.js と同じ割り当て） */
    event(e) {
      switch (e.type) {
        case 'hit':
          if (e.miss) this.play('miss', null, 120);
          else if (e.heal) this.play('heal', null, 200);
          else if (e.crit) this.play('crit', null, 80);
          else if (e.kind === 'shot') this.play('shot', null, 70);
          else this.play('hit', null, 70);
          break;
        case 'parry': this.play('clink', null, 90); break;      // 第92版
        case 'dodge': this.play('miss', null, 120); break;
        case 'windup': if (e.heavy) this.play('shot', null, 200); break;
        case 'skill': this.play('skill', null, 150); break;
        case 'launch': this.play('thud', null, 300); break;      // 第115版: 打ち上げ・駆け抜け・急降下・召喚・光線
        case 'airPass': this.play('slash', null, 60); break;
        case 'airFin': this.play('thud', null, 60); break;
        case 'call': this.play('growl'); break;
        case 'beam': this.play('beam'); break;
        case 'death': this.play(e.side === 'hero' ? 'heroDown' : 'death', null, 120); break;
        case 'inspire': this.play('inspire'); break;
        case 'relic': case 'clue': this.play('coin', null, 200); break;
        case 'end': this.play(e.win ? 'victory' : 'defeat'); break;
        default: break;
      }
    },
    ambient(kind, nightFn) {
      if (!ctx) { this._pending = [kind, nightFn]; return; }
      if (!kind) { stopAmbient(); return; }
      if (amb && amb.kind === kind) { amb.night = nightFn; return; }
      startAmbient(kind); if (amb) { amb.night = nightFn; amb.mixNow(true); }
    },
    get muted() { return muted; },
    setMuted(m) {
      muted = !!m;
      try { localStorage.setItem('seikan-sound', muted ? 'off' : 'on'); } catch (e) { /* 保存できなくても切り替える */ }
      unlock();
      if (master) master.gain.value = muted ? 0 : 0.8;
    },
    names: Object.keys(BUILD),
    /** テスト用: いまの音の大きさ（0〜1）・波形を作る時間 */
    _level() { if (!meter) return 0; const a = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(a); let m = 0; for (const v of a) m = Math.max(m, Math.abs(v)); return m; },
    _test() { return { ready: !!ctx, state: ctx ? ctx.state : 'none', muted, ambient: amb ? amb.kind : null, built: Object.keys(bufs).length, files: Object.keys(fileBufs).sort() }; },
    _buildAll() { const t0 = performance.now(); let secs = 0; for (const n of Object.keys(BUILD)) { const d = n === 'summonPillar' ? BUILD[n]('gold') : BUILD[n](); secs += d.length / SR; } for (const n of ['air', 'crickets', 'chord', 'fire']) secs += AMB[n]().length / SR; return { ms: Math.round(performance.now() - t0), secs: Math.round(secs * 10) / 10 }; },
  };
  root.addEventListener('pointerdown', () => { if (Sound._pending && ctx) { const p = Sound._pending; Sound._pending = null; Sound.ambient(p[0], p[1]); } }, { passive: true });
  root.Sound = Sound;
})(window);
