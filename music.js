'use strict';
/*
  Chip: a tiny NES-style sound chip in WebAudio.
  Two pulse channels (lead + chord stabs as fast arpeggios), a triangle bass, a noise drum channel.
  The tune "Steel-Plated Booty" is an ORIGINAL P-Funk-flavoured groove in E (slap-bass vamp, horn-stab
  chords, pentatonic hook) written for this app. It is not a transcription of any recorded song.
*/
window.Chip = (() => {
  let ctx = null, master, musicBus, sfxBus, analyser, noiseBuf, waves = {};
  let playing = false, timer = null, nextTime = 0, step = 0, barIdx = 0, volume = 0.55;

  const BPM = 106, STEP = 60 / BPM / 4, SWING = 0.028, AHEAD = 0.12;
  const f = m => 440 * Math.pow(2, (m - 69) / 12);

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    musicBus = ctx.createGain(); musicBus.gain.value = volume * 0.5;
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.35;
    analyser = ctx.createAnalyser(); analyser.fftSize = 64;
    musicBus.connect(analyser); musicBus.connect(master); sfxBus.connect(master); master.connect(comp); comp.connect(ctx.destination);
    // pulse waves with NES duty cycles
    for (const d of [0.125, 0.25, 0.5]) {
      const n = 48, re = new Float32Array(n), im = new Float32Array(n);
      for (let k = 1; k < n; k++) re[k] = 2 * Math.sin(k * Math.PI * d) / (k * Math.PI);
      waves[d] = ctx.createPeriodicWave(re, im);
    }
    // 4-bit-ish triangle (stepped like the NES triangle channel)
    { const n = 32, re = new Float32Array(n), im = new Float32Array(n); for (let k = 1; k < n; k += 2) im[k] = 8 / (Math.PI * Math.PI * k * k) * ((k - 1) / 2 % 2 ? -1 : 1); waves.tri = ctx.createPeriodicWave(re, im); }
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0); let lfsr = 1;
    for (let i = 0; i < data.length; i++) { // NES-style 15-bit LFSR noise, held for a few samples
      if (i % 3 === 0) { const bit = (lfsr ^ (lfsr >> 1)) & 1; lfsr = (lfsr >> 1) | (bit << 14); }
      data[i] = (lfsr & 1) ? 0.9 : -0.9;
    }
  }

  /* ---------- voices ---------- */
  function tone(bus, wave, freq, t, dur, vol, o = {}) {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.setPeriodicWave(wave);
    if (o.slideFrom) { osc.frequency.setValueAtTime(o.slideFrom, t); osc.frequency.exponentialRampToValueAtTime(freq, t + (o.slideTime || 0.05)); }
    else osc.frequency.setValueAtTime(freq, t);
    if (o.slideTo) osc.frequency.exponentialRampToValueAtTime(o.slideTo, t + dur);
    if (o.arp) { let k = 0; for (let tt = t; tt < t + dur; tt += 0.028) osc.frequency.setValueAtTime(o.arp[k++ % o.arp.length], tt); }
    if (o.vib && dur > 0.25) { const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 5.5; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(freq * 0.012, t + 0.25); lfo.connect(lg); lg.connect(osc.frequency); lfo.start(t); lfo.stop(t + dur + 0.05); }
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.004);
    if (o.decay) g.gain.setTargetAtTime(vol * o.decay, t + 0.01, 0.06);
    g.gain.setValueAtTime(o.decay ? vol * o.decay : vol, Math.max(t + 0.01, t + dur - 0.025));
    g.gain.linearRampToValueAtTime(0, t + dur);
    osc.connect(g); g.connect(bus); osc.start(t); osc.stop(t + dur + 0.02);
  }
  function noise(bus, t, dur, vol, type, freq, q = 1) {
    const s = ctx.createBufferSource(), flt = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; s.loop = true; flt.type = type; flt.frequency.value = freq; flt.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(flt); flt.connect(g); g.connect(bus); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }
  function kick(t) { tone(musicBus, waves.tri, 50, t, 0.16, 0.95, { slideFrom: 170, slideTime: 0.09 }); }
  function snare(t, v = 0.5) { noise(musicBus, t, 0.14, v, 'bandpass', 2200, 0.7); tone(musicBus, waves[0.5], 190, t, 0.05, v * 0.35, { slideTo: 120 }); }
  function hat(t, open) { noise(musicBus, t, open ? 0.16 : 0.035, open ? 0.16 : 0.12, 'highpass', 7500); }

  /* ---------- the tune (16 steps per bar, null = hold/nothing, 0 = note off) ---------- */
  const _ = null;
  const BASS = {
    E1: [40, 0, 52, 0, 0, 40, 0, 43, 45, 0, 40, 0, 47, 0, 45, 43],
    E2: [40, 0, 52, 40, 0, 0, 38, 0, 40, 0, 0, 43, 44, 45, 0, 47],
    A1: [45, 0, 57, 0, 0, 45, 0, 48, 50, 0, 45, 0, 52, 0, 50, 48],
    A2: [45, 0, 57, 45, 0, 0, 43, 0, 45, 0, 0, 48, 49, 50, 0, 52],
    T:  [47, 0, 59, 0, 47, 0, 45, 0, 43, 0, 42, 0, 40, 0, 42, 43],
    BK: [40, 0, 0, 0, 0, 0, 0, 0, 40, 0, 0, 43, 0, 0, 40, 0],
  };
  const CH = { E9: [56, 62, 66, 59], A9: [61, 67, 71, 64], B7: [63, 69, 74, 66] };
  const STAB = { s1: [_, _, 1, _, _, _, 1, _, _, _, _, 1, _, _, 1, _], s2: [_, _, 1, _, _, 1, _, _, _, _, 1, _, _, _, _, _], st: [1, _, _, 1, _, _, 1, _, _, _, _, _, _, _, _, _] };
  const LEAD = {
    a1: [0, _, _, _, 71, _, 74, 0, 76, _, 74, 71, 0, 69, _, 67],
    a2: [64, _, _, _, _, _, 0, 67, 69, 71, 0, _, 69, 67, 64, 0],
    a3: [0, _, 76, 0, 79, _, 76, 0, 74, 0, 76, _, 74, 71, 0, 69],
    a4: [71, _, _, _, _, _, _, 0, 0, _, 74, 0, 76, _, _, 0],
    b1: [0, _, _, _, 76, _, 73, 0, 76, _, 79, _, 81, _, 79, 76],
    b2: [74, _, _, _, 0, _, 73, 74, 76, _, 0, _, _, _, _, _],
    t:  [78, _, 0, 78, 79, _, 78, 0, 76, _, 74, 0, 71, _, 0, _],
  };
  const DR = { main: 'K...S..gK.K.S..g', alt: 'K..KS..gK...S.gK', fill: 'K...S..gK.SSS.SS', bk: 'K.......K..K....', in: 'K...S...K...S...' };
  const HAT = { std: 'h.h.h.h.h.h.h.o.', busy: 'hhh.hhh.hhh.hho.', none: '................' };
  const bar = (b, l, c, s, d, h) => ({ b, l, c, s, d, h });
  const SONG = [
    bar('E1', _, _, _, 'in', 'std'), bar('E2', _, _, _, 'in', 'std'),                       // intro
    bar('E1', _, 'E9', 's1', 'main', 'std'), bar('E2', _, 'E9', 's2', 'alt', 'std'),        // groove
    bar('E1', _, 'E9', 's1', 'main', 'std'), bar('E2', _, 'E9', 's2', 'fill', 'busy'),
    bar('E1', 'a1', 'E9', 's1', 'main', 'std'), bar('E2', 'a2', 'E9', 's2', 'alt', 'std'),  // hook
    bar('E1', 'a3', 'E9', 's1', 'main', 'std'), bar('E2', 'a4', 'E9', 's2', 'alt', 'busy'),
    bar('A1', 'b1', 'A9', 's1', 'main', 'std'), bar('A2', 'b2', 'A9', 's2', 'alt', 'std'),  // bridge
    bar('T', 't', 'B7', 'st', 'fill', 'busy'),
    bar('E1', 'a3', 'E9', 's1', 'main', 'std'), bar('E2', 'a4', 'E9', 's2', 'alt', 'std'),  // hook again
    bar('E1', 'a1', 'E9', 's1', 'main', 'std'), bar('E2', 'a2', 'E9', 's2', 'fill', 'busy'),
    bar('BK', _, _, _, 'bk', 'none'), bar('BK', _, 'E9', 'st', 'bk', 'std'),                 // breakdown
  ];
  const LOOP_TO = 2;

  function scheduleStep(t) {
    const B = SONG[barIdx];
    const bass = BASS[B.b][step];
    if (bass) {
      if (bass >= 50) tone(musicBus, waves[0.25], f(bass), t, 0.07, 0.22);                   // slap "pop"
      else tone(musicBus, waves.tri, f(bass), t, STEP * 1.6, 0.62, { slideFrom: f(bass) * 1.06, slideTime: 0.02 });
    }
    if (B.c && B.s && STAB[B.s][step]) tone(musicBus, waves[0.125], f(CH[B.c][0]), t, 0.11, 0.17, { arp: CH[B.c].map(f) });
    if (B.l) {
      const pat = LEAD[B.l], n = pat[step];
      if (n) {
        let len = 1; while (step + len < 16 && pat[step + len] === null) len++;
        tone(musicBus, waves[0.5], f(n), t, STEP * len * 0.96, 0.13, { vib: true, decay: 0.75 });
        tone(musicBus, waves[0.25], f(n) * 1.004, t + 0.012, STEP * len * 0.9, 0.04, { decay: 0.7 });  // echo/chorus
      }
    }
    const dch = DR[B.d][step];
    if (dch === 'K') kick(t); else if (dch === 'S') snare(t); else if (dch === 'g') snare(t, 0.14);
    const hch = HAT[B.h][step];
    if (hch === 'h') hat(t, false); else if (hch === 'o') hat(t, true);
  }
  function tick() {
    while (nextTime < ctx.currentTime + AHEAD) {
      const swing = step % 2 ? SWING : 0;
      scheduleStep(nextTime + swing);
      nextTime += STEP;
      if (++step >= 16) { step = 0; if (++barIdx >= SONG.length) barIdx = LOOP_TO; }
    }
  }
  function play() {
    if (!ctx) return; init();
    if (playing) return;
    playing = true; step = 0; barIdx = 0; nextTime = ctx.currentTime + 0.08;
    musicBus.gain.cancelScheduledValues(ctx.currentTime); musicBus.gain.setValueAtTime(volume * 0.5, ctx.currentTime);
    timer = setInterval(tick, 25); tick();
  }
  function stop() {
    if (!ctx || !playing) return;
    playing = false; clearInterval(timer);
    const now = ctx.currentTime; musicBus.gain.setValueAtTime(musicBus.gain.value, now); musicBus.gain.linearRampToValueAtTime(0, now + 0.15);
    // restore the bus after the scheduled tail has faded out
    setTimeout(() => { if (!playing) { musicBus.gain.cancelScheduledValues(ctx.currentTime); musicBus.gain.setValueAtTime(0, ctx.currentTime); } }, 400);
  }
  function setVolume(v) { volume = v; if (ctx && playing) musicBus.gain.setTargetAtTime(v * 0.5, ctx.currentTime, 0.05); }

  /* ---------- sound effects ---------- */
  function sfx(name) {
    if (!ctx) return; if (ctx.state === 'suspended') ctx.resume();
    const t = ctx.currentTime + 0.005, P = waves[0.5], Q = waves[0.25], E = waves[0.125];
    switch (name) {
      case 'blip': tone(sfxBus, Q, 990, t, 0.05, 0.35, { slideTo: 1480 }); break;
      case 'tick': tone(sfxBus, E, 1760 + Math.random() * 400, t, 0.025, 0.18); break;
      case 'stop': tone(sfxBus, P, 220, t, 0.09, 0.45, { slideTo: 110 }); noise(sfxBus, t, 0.06, 0.25, 'lowpass', 900); break;
      case 'coin': tone(sfxBus, Q, f(79), t, 0.07, 0.4); tone(sfxBus, Q, f(86), t + 0.07, 0.3, 0.4, { decay: 0.5 }); break;
      case 'win': [64, 68, 71, 76, 80, 83, 88].forEach((m, i) => tone(sfxBus, i % 2 ? Q : P, f(m), t + i * 0.06, i === 6 ? 0.35 : 0.08, 0.32)); break;
      case 'pour': tone(sfxBus, waves.tri, 900, t, 0.22, 0.5, { slideTo: 300 }); noise(sfxBus, t, 0.2, 0.08, 'bandpass', 3000, 2); break;
      case 'shake': for (let i = 0; i < 8; i++) noise(sfxBus, t + i * 0.085, 0.06, 0.3, 'bandpass', i % 2 ? 4200 : 2600, 1.5); break;
      case 'stir': for (let i = 0; i < 6; i++) tone(sfxBus, waves.tri, 2400 + (i % 3) * 300, t + i * 0.11, 0.04, 0.25); break;
      case 'drop': tone(sfxBus, P, 660, t, 0.3, 0.35, { slideTo: 80 }); break;
    }
  }
  function levels() {
    if (!analyser || !playing) return null;
    const d = new Uint8Array(analyser.frequencyBinCount); analyser.getByteFrequencyData(d);
    const bands = [1, 2, 4, 7, 11, 16];
    return bands.map(b => d[b] / 255);
  }
  return { init, play, stop, setVolume, sfx, levels, get playing() { return playing; } };
})();
