/* 星喚の塔 — 音（第13版）。音のファイルは使わず、Web Audio でその場で作る。
   スマホは画面に触れるまで音が出せないので、最初のタップで準備する。オン・オフは保存する */
(function (root) {
  'use strict';
  let meter = null;
  let ctx = null, master = null, sfxBus = null, ambBus = null, noiseBuf = null;
  let muted = false;
  try { muted = root.localStorage && localStorage.getItem('seikan-sound') === 'off'; } catch (e) { muted = false; }
  const last = {};

  function init() {
    if (ctx) return ctx;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
    meter = ctx.createAnalyser(); meter.fftSize = 2048; master.connect(meter);     // テスト用: 音が出ているか測る
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(master);
    ambBus = ctx.createGain(); ambBus.gain.value = 0.5; ambBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return ctx;
  }
  function unlock() { if (init() && ctx.state === 'suspended') ctx.resume(); }
  root.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  root.addEventListener('keydown', unlock, { capture: true });

  const ok = () => ctx && ctx.state === 'running' && !muted;
  /** 音の高さが変わる音（f0 → f1）。type: sine / triangle / square / sawtooth */
  function tone(f0, f1, dur, vol, type, at, bus) {
    const t = ctx.currentTime + (at || 0);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus || sfxBus);
    o.start(t); o.stop(t + dur + 0.05);
  }
  /** ざっという音（フィルターで音色を変える） */
  function noise(dur, vol, type, f0, f1, at, q, bus) {
    const t = ctx.currentTime + (at || 0);
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type || 'lowpass'; f.Q.value = q || 0.8;
    f.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.03, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus || sfxBus);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  /** 鐘のような音（倍音を重ねる） */
  function bell(f, dur, vol, at) {
    tone(f, f, dur, vol, 'sine', at);
    tone(f * 2.01, f * 2.01, dur * 0.6, vol * 0.35, 'sine', at);
    tone(f * 3.02, f * 3.02, dur * 0.3, vol * 0.15, 'sine', at);
  }
  const arp = (notes, step, vol, type, dur) => notes.forEach((f, i) => tone(f, f, dur || 0.3, vol, type || 'triangle', i * step));

  const SFX = {
    tap() { tone(1250, 900, 0.05, 0.05, 'triangle'); },
    open() { tone(520, 760, 0.09, 0.04, 'sine'); },
    coin() { tone(1320, 1320, 0.08, 0.06, 'square'); tone(1760, 1760, 0.18, 0.05, 'square', 0.07); },
    // 召喚
    summonCharge() { noise(1.3, 0.12, 'bandpass', 250, 2400, 0, 2.5); tone(180, 620, 1.3, 0.06, 'sawtooth'); tone(90, 90, 1.3, 0.05, 'sine'); },
    summonPillar(tier) {
      const ch = { blue: [523, 659, 784], violet: [587, 740, 880, 1175], gold: [659, 831, 988, 1319, 1661] }[tier] || [523, 659, 784];
      ch.forEach((f, i) => bell(f, tier === 'gold' ? 1.8 : 1.2, tier === 'gold' ? 0.07 : 0.06, i * 0.06));
      noise(0.6, 0.08, 'highpass', 3000, 6000, 0, 0.7);
    },
    summonFlash() { noise(0.7, 0.25, 'lowpass', 5000, 200, 0, 0.7); tone(110, 40, 0.6, 0.25, 'sine'); },
    cardIn() { noise(0.5, 0.12, 'bandpass', 600, 3000, 0, 1.5); },
    cardFlip() { noise(0.08, 0.15, 'highpass', 2500, 2500); tone(1500, 2400, 0.12, 0.05, 'triangle', 0.02); },
    reveal() { arp([784, 988, 1175, 1568], 0.07, 0.06, 'triangle', 0.5); },
    // 戦い
    hit() { noise(0.07, 0.14, 'lowpass', 1800, 400); tone(190, 90, 0.08, 0.12, 'sine'); },
    crit() { noise(0.1, 0.2, 'lowpass', 3500, 500); tone(240, 70, 0.14, 0.18, 'square'); tone(1400, 700, 0.1, 0.05, 'sawtooth', 0.01); },
    shot() { noise(0.12, 0.08, 'bandpass', 2600, 900, 0, 3); },
    miss() { noise(0.14, 0.07, 'bandpass', 1800, 4200, 0, 2); },
    heal() { arp([660, 880, 1100], 0.06, 0.045, 'sine', 0.35); },
    skill() { noise(0.25, 0.12, 'bandpass', 900, 3200, 0, 1.2); tone(330, 990, 0.22, 0.06, 'triangle'); },
    death() { tone(260, 90, 0.6, 0.12, 'triangle'); noise(0.4, 0.06, 'lowpass', 800, 150); },
    heroDown() { tone(392, 196, 0.9, 0.1, 'sine'); tone(311, 155, 0.9, 0.07, 'sine', 0.08); },
    inspire() { bell(1319, 1.0, 0.08); bell(1760, 1.0, 0.06, 0.08); noise(0.5, 0.06, 'highpass', 4000, 8000, 0, 0.5); },
    levelup() { arp([523, 659, 784, 1047], 0.08, 0.07, 'square', 0.25); },
    victory() { arp([523, 659, 784], 0.13, 0.08, 'square', 0.18); tone(1047, 1047, 0.7, 0.09, 'square', 0.4); tone(523, 523, 0.8, 0.06, 'triangle', 0.4); tone(784, 784, 0.8, 0.05, 'triangle', 0.4); },
    defeat() { [392, 330, 262].forEach((f, i) => tone(f, f * 0.98, 0.6, 0.08, 'triangle', i * 0.4)); },
    promote() { arp([523, 659, 784, 1047, 1319], 0.09, 0.07, 'triangle', 0.6); bell(2093, 1.2, 0.05, 0.45); },
  };

  // ---------- 環境音（待機室: 昼は風と鳥、夜は虫） ----------
  let amb = null;
  function startAmbient(kind) {
    if (!ctx) return;
    stopAmbient();
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
    const g = ctx.createGain(); g.gain.value = 0.05;
    const lfo = ctx.createOscillator(), lg = ctx.createGain();
    lfo.frequency.value = 0.08; lg.gain.value = 0.03; lfo.connect(lg); lg.connect(g.gain);
    s.connect(f); f.connect(g); g.connect(ambBus); s.start(); lfo.start();
    amb = { kind, nodes: [s, lfo], timer: 0 };
    const chirp = () => {
      if (!amb || !ok()) return;
      const night = typeof amb.night === 'function' ? amb.night() : 0;
      if (amb.kind === 'room') {
        if (night > 0.5) { for (let i = 0; i < 3; i++) tone(4200, 4200, 0.04, 0.012, 'sine', i * 0.07, ambBus); }      // 虫
        else { const b = 2200 + Math.random() * 1500; tone(b, b * 1.3, 0.07, 0.02, 'sine', 0, ambBus); tone(b * 1.1, b * 0.9, 0.08, 0.016, 'sine', 0.1, ambBus); }  // 鳥
      }
    };
    amb.timer = setInterval(() => { if (Math.random() < 0.45) chirp(); }, 1800);
  }
  function stopAmbient() {
    if (!amb) return;
    clearInterval(amb.timer);
    for (const n of amb.nodes) { try { n.stop(); } catch (e) { /* 止まっている */ } }
    amb = null;
  }

  const Sound = {
    /** 効果音を鳴らす。同じ音は短い間に何度も鳴らさない */
    play(name, arg, gap) {
      if (!ok() || !SFX[name]) return;
      const now = performance.now();
      if (last[name] && now - last[name] < (gap == null ? 45 : gap)) return;
      last[name] = now;
      try { SFX[name](arg); } catch (e) { /* 音が出なくても遊べる */ }
    },
    /** 塔の中の出来事 → 音 */
    event(e, heroSide) {
      switch (e.type) {
        case 'hit':
          if (e.miss) this.play('miss', null, 120);
          else if (e.heal) this.play('heal', null, 200);
          else if (e.crit) this.play('crit', null, 80);
          else if (e.kind === 'shot') this.play('shot', null, 70);
          else this.play('hit', null, 70);
          break;
        case 'skill': this.play('skill', null, 150); break;
        case 'death': this.play(e.side === 'hero' ? 'heroDown' : 'death', null, 120); break;
        case 'inspire': this.play('inspire'); break;
        case 'relic': case 'clue': this.play('coin', null, 200); break;
        case 'end': this.play(e.win ? 'victory' : 'defeat'); break;
        default: break;
      }
    },
    ambient(kind, nightFn) { if (!ctx) { this._pending = [kind, nightFn]; return; } if (!kind) { stopAmbient(); return; } if (amb && amb.kind === kind) { amb.night = nightFn; return; } startAmbient(kind); if (amb) amb.night = nightFn; },
    get muted() { return muted; },
    setMuted(m) {
      muted = !!m;
      try { localStorage.setItem('seikan-sound', muted ? 'off' : 'on'); } catch (e) { /* 保存できなくても切り替える */ }
      unlock();
      if (master) master.gain.value = muted ? 0 : 0.8;
    },
    /** テスト用: いまの音の大きさ（0〜1） */
    _level() { if (!meter) return 0; const a = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(a); let m = 0; for (const v of a) m = Math.max(m, Math.abs(v)); return m; },
    _test() { return { ready: !!ctx, state: ctx ? ctx.state : 'none', muted, ambient: amb ? amb.kind : null }; },
  };
  // 最初のタップのあとで、待っていた環境音を始める
  root.addEventListener('pointerdown', () => { if (Sound._pending && ctx) { const p = Sound._pending; Sound._pending = null; Sound.ambient(p[0], p[1]); } }, { passive: true });
  root.Sound = Sound;
})(window);
