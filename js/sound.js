// Sound effects and battle music, synthesized with the Web Audio API so no audio files are needed.
// Nothing plays until init() runs, which must happen inside a click or tap (browsers require it).
const Sound = (() => {
  // wanted: the game expects sound right now (not paused). checkTimer paces the health check.
  let wanted = false, checkTimer = 0, recoveries = 0, stuckFor = 0;
  // Low power (phones, Low graphics): fewer voices at once, no reverb or distortion, distant sounds skipped.
  let lowPower = false, active = 0;
  const diag = { interruptions: 0, rebuilds: 0, stalls: 0, musicGaps: 0, last: '', lastClock: -1 };
  let driveCurve = null, ctx = null, master, comp, limiter, duckGain, duckLevel = 0, booms = 0, analyser, musicBus, sfxBus, reverbIn, noiseBuf, tokens = 30, timer = null, nextTime = 0, step = 0;
  const prefs = { music: true, sfx: true };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem('sound') || '{}')); } catch (e) { /* storage blocked */ }
  const state = { intensity: 0.3, listener: { x: 0, z: 0, yaw: Math.PI } };
  const MUSIC_LEVEL = 0.5;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12);
  const save = () => { try { localStorage.setItem('sound', JSON.stringify(prefs)); } catch (e) { /* storage blocked */ } };

  function build(c) {
    ctx = c;
    // Phones (iPhones especially) pause web audio for notifications, calls, screenshots or app switches,
    // and never resume it on their own. Ask for it back whenever that happens mid-battle.
    ctx.onstatechange = () => {
      if (ctx !== c) return;
      if (wanted && c.state !== 'running') { diag.interruptions++; diag.last = `paused by device (${c.state})`; }
      ensureRunning();
    };
    // Effects get their own compressor, so a wall of explosions squashes the effects and not the music.
    // Music runs beside it through a gentle duck, and both meet in a final limiter that only catches peaks.
    comp = ctx.createDynamicsCompressor(); // keeps a crowded battle from clipping
    comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.004; comp.release.value = 0.2;
    master = ctx.createGain(); master.gain.value = 0.85;
    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3; limiter.knee.value = 2; limiter.ratio.value = 12; limiter.attack.value = 0.003; limiter.release.value = 0.15;
    analyser = ctx.createAnalyser(); analyser.fftSize = 1024;
    master.connect(limiter); limiter.connect(analyser); limiter.connect(ctx.destination);
    duckGain = ctx.createGain(); duckGain.gain.value = 1; duckGain.connect(master); duckLevel = 0;
    musicBus = ctx.createGain(); musicBus.gain.value = prefs.music ? MUSIC_LEVEL : 0; musicBus.connect(duckGain);
    sfxBus = ctx.createGain(); sfxBus.gain.value = prefs.sfx ? 1 : 0; sfxBus.connect(comp); comp.connect(master);

    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

    // Soft clipping thickens big sounds so they hit with weight instead of thin clicks.
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) curve[i] = Math.tanh(((i / 1023) * 2 - 1) * 2.2);
    driveCurve = curve;

    // A dark room reverb made from decaying noise, shared by the big sounds.
    const ir = ctx.createBuffer(2, ctx.sampleRate * 1.8, ctx.sampleRate);
    for (let c2 = 0; c2 < 2; c2++) {
      const d = ir.getChannelData(c2);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.4);
    }
    const conv = ctx.createConvolver();
    conv.buffer = ir;
    reverbIn = ctx.createGain(); reverbIn.gain.value = 1;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1800;
    reverbIn.connect(conv); conv.connect(lp); lp.connect(sfxBus);
  }
  function ensureRunning() {
    if (!ctx || !wanted || ctx.state === 'running' || ctx.state === 'closed' || !ctx.resume) return;
    try { const r = ctx.resume(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* the next tap will try again */ }
  }
  // Some devices only allow resuming from a tap or key press, so try again on every one.
  for (const ev of ['pointerdown', 'touchstart', 'touchend', 'click', 'keydown']) window.addEventListener(ev, ensureRunning, true);

  // A single invalid number reaching the compressor silences everything for good. Check the output now and
  // then; if it has gone bad, throw the audio graph away and build a fresh one.
  function healthy() {
    if (!analyser || !analyser.getFloatTimeDomainData) return true;
    const buf = new Float32Array(analyser.fftSize);
    analyser.getFloatTimeDomainData(buf);
    for (let i = 0; i < buf.length; i++) if (!isFinite(buf[i])) return false;
    return true;
  }
  // Rebuild the mix inside the same audio context, so it comes straight back without waiting for a tap.
  function rebuild() {
    const hadMusic = !!timer;
    stopMusic();
    try { comp.disconnect(); master.disconnect(); limiter.disconnect(); duckGain.disconnect(); } catch (e) { /* already detached */ }
    build(ctx);
    recoveries++; diag.rebuilds++; diag.last = 'mix rebuilt';
    ensureRunning();
    if (hadMusic) startMusic();
  }

  function init() {
    wanted = true;
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    build(new AC());
    return true;
  }

  // ---------- building blocks ----------
  function out(vol, pan, wet = 0, drive = false) {
    const g = ctx.createGain();
    g.gain.value = vol;
    let node = g;
    if (lowPower) { drive = false; wet = 0; }
    if (drive) { const sh = ctx.createWaveShaper(); sh.curve = driveCurve; sh.oversample = 'none'; g.connect(sh); node = sh; }
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; node.connect(p); node = p; }
    node.connect(sfxBus);
    if (wet) { const w = ctx.createGain(); w.gain.value = wet; node.connect(w); w.connect(reverbIn); }
    return g;
  }
  function tone(dest, type, f0, f1, t, dur, vol = 1, attack = 0.008) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.03);
  }
  // An energy-weapon zap: two slightly detuned saws swept down through a closing filter, so it is full and rounded, not shrill.
  function zap(dest, t, f0, f1, dur, vol, cut0, cut1) {
    for (const det of [1, 1.012]) {
      const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f0 * det, t); o.frequency.exponentialRampToValueAtTime(f1 * det, t + dur);
      f.type = 'lowpass'; f.Q.value = 3;
      f.frequency.setValueAtTime(cut0, t); f.frequency.exponentialRampToValueAtTime(cut1, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(f); f.connect(g); g.connect(dest);
      o.start(t); o.stop(t + dur + 0.03);
    }
  }
  // A blaster bolt in the classic "pew" style: the pitch falls very fast, an FM "ring" gives it a metallic sheen
  // that fades as it drops, a sawtooth adds bite, and a low thump gives it weight. No noise, so nothing pops.
  function blaster(dest, t, f0, f1, dur, vol) {
    const sweep = (osc, a, b) => { osc.frequency.setValueAtTime(a, t); osc.frequency.exponentialRampToValueAtTime(Math.max(20, b), t + dur); };
    const lp = ctx.createBiquadFilter(), body = ctx.createGain();
    lp.type = 'lowpass'; lp.Q.value = 1.5; lp.frequency.setValueAtTime(7000, t); lp.frequency.exponentialRampToValueAtTime(1200, t + dur);
    body.gain.setValueAtTime(0.0001, t);
    body.gain.exponentialRampToValueAtTime(vol, t + 0.003);
    body.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.15);
    lp.connect(body); body.connect(dest);
    // FM voice: a modulator at 1.5 times the carrier, strong at first and fading out
    const car = ctx.createOscillator(), mod = ctx.createOscillator(), depth = ctx.createGain();
    car.type = 'sine'; mod.type = 'sine';
    sweep(car, f0, f1); sweep(mod, f0 * 1.5, f1 * 1.5);
    depth.gain.setValueAtTime(f0 * 0.9, t);
    depth.gain.exponentialRampToValueAtTime(Math.max(5, f1 * 0.1), t + dur);
    mod.connect(depth); depth.connect(car.frequency);
    const fmGain = ctx.createGain(); fmGain.gain.value = 0.8;
    car.connect(fmGain); fmGain.connect(lp);
    // Bite
    const saw = ctx.createOscillator(), sawGain = ctx.createGain();
    saw.type = 'sawtooth'; sweep(saw, f0 * 0.5, f1 * 0.5); sawGain.gain.value = 0.28;
    saw.connect(sawGain); sawGain.connect(lp);
    for (const o of [car, mod, saw]) { o.start(t); o.stop(t + dur * 1.15 + 0.05); }
    // Punch
    tone(dest, 'sine', 210, 70, t, dur * 0.7, vol * 0.7, 0.004);
  }
  // Filtered noise with a soft start and a long fade. Highpass is avoided for effects: it makes thin, popping clicks.
  function noise(dest, t, dur, type, f0, f1, vol = 1, q = 0.8, attack = 0.012) {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf;
    f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + Math.min(attack, dur * 0.4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t, Math.random() * 1.5, dur + 0.05);
  }
  // A blast: a deep thump, a roaring body that sweeps down, a rumbling tail, a soft mid-range crack,
  // and a few slow grains of debris. All of it is low and long, so it rumbles instead of popping.
  function boom(d, t, dur, f, vol = 1) {
    tone(d, 'sine', 72, 26, t, dur * 0.95, vol * 1.2, 0.012);
    tone(d, 'triangle', 150, 46, t, dur * 0.5, vol * 0.5, 0.01);
    noise(d, t, dur, 'lowpass', f * 0.6, 110, vol * 0.9, 0.8, 0.03);
    noise(d, t + 0.05, dur * 1.7, 'lowpass', 320, 50, vol * 0.55, 0.7, 0.1);
    noise(d, t, 0.14, 'bandpass', 1100, 480, vol * 0.4, 0.8, 0.01);
    for (let i = 0, n = Math.round(dur * 3); i < n; i++) {
      const r = Math.random();
      noise(d, t + dur * 0.2 + Math.random() * dur * 0.8, 0.2 + r * 0.25, 'lowpass', 700 + r * 900, 200, vol * 0.14, 0.7, 0.06);
    }
  }

  // ---------- the sounds ----------
  // Each has a base volume, optional reverb amount, and a recipe.
  const DEFS = {
    // Gunfire: a clear tone with a soft start, a low body, and a tail.
    // Blue and red blasters differ a little: blue is brighter, red is lower and a touch longer.
    'fire-bot':       { vol: 0.2, wet: 0.12, play: (d, t, o) => (o.team ? blaster(d, t, 1900, 150, 0.24, 0.8) : blaster(d, t, 2700, 230, 0.2, 0.8)) },
    'fire-turret':    { vol: 0.3, wet: 0.2, play: (d, t) => blaster(d, t, 1500, 90, 0.34, 0.9) },
    'fire-gunship':   { vol: 0.14, play: (d, t) => { noise(d, t, 0.13, 'bandpass', 1100, 700, 0.7, 1, 0.01); tone(d, 'square', 200, 120, t, 0.12, 0.45, 0.008); tone(d, 'sine', 110, 60, t, 0.13, 0.55, 0.008); } },
    'fire-rocket':    { vol: 0.3, wet: 0.1, play: (d, t) => { noise(d, t, 0.55, 'bandpass', 350, 1600, 0.9, 1.5, 0.07); noise(d, t, 0.5, 'lowpass', 500, 120, 0.7, 0.8, 0.03); tone(d, 'sine', 110, 50, t, 0.3, 0.8, 0.012); } },
    'fire-tank':      { vol: 0.55, wet: 0.25, drive: true, play: (d, t) => { tone(d, 'sine', 100, 34, t, 0.6, 1.1, 0.01); tone(d, 'triangle', 210, 70, t, 0.28, 0.5, 0.01); noise(d, t, 0.55, 'lowpass', 1300, 140, 0.9, 0.8, 0.015); noise(d, t, 0.12, 'bandpass', 900, 450, 0.45, 0.9, 0.01); } },
    'fire-artillery': { vol: 0.75, wet: 0.4, drive: true, play: (d, t) => { tone(d, 'sine', 78, 24, t, 0.95, 1.2, 0.015); tone(d, 'triangle', 160, 50, t, 0.45, 0.5, 0.012); noise(d, t, 1, 'lowpass', 800, 90, 1, 0.8, 0.03); noise(d, t + 0.05, 1.3, 'lowpass', 300, 50, 0.5, 0.7, 0.12); } },
    'fire-commander': { vol: 0.85, wet: 0.5, drive: true, play: (d, t) => { tone(d, 'sawtooth', 240, 40, t, 1.2, 0.7, 0.02); tone(d, 'sine', 66, 22, t, 1.4, 1, 0.02); noise(d, t, 1.3, 'lowpass', 1800, 110, 0.8, 0.8, 0.03); } },
    'fire-laser':     { vol: 0.8, wet: 0.5, drive: true, play: (d, t) => { // a rising charge, then the beam
      tone(d, 'sawtooth', 220, 1900, t, 0.28, 0.4, 0.05); zap(d, t + 0.26, 2200, 160, 0.8, 0.8, 3500, 400);
      tone(d, 'sine', 80, 26, t + 0.26, 0.9, 1, 0.02); noise(d, t + 0.26, 0.8, 'lowpass', 2200, 140, 0.7, 0.8, 0.02); } },
    // Impacts
    'hit-laser':      { vol: 0.16, play: (d, t) => { noise(d, t, 0.24, 'bandpass', 1800, 900, 0.8, 2, 0.02); tone(d, 'sine', 200, 90, t, 0.18, 0.7, 0.01); } },
    'hit-rocket':     { vol: 0.45, wet: 0.15, drive: true, play: (d, t) => boom(d, t, 0.6, 2400) },
    'hit-tank':       { vol: 0.6, wet: 0.2, drive: true, play: (d, t) => boom(d, t, 0.8, 2200) },
    'hit-artillery':  { vol: 0.85, wet: 0.3, drive: true, play: (d, t) => { boom(d, t, 1.2, 2000); tone(d, 'sine', 55, 22, t, 1.3, 0.8, 0.02); } },
    'hit-commander':  { vol: 1.0, wet: 0.5, drive: true, play: (d, t) => { boom(d, t, 1.9, 1800); tone(d, 'sine', 48, 20, t, 2.1, 1, 0.03); } },
    // Things blowing up
    'boom-bot':       { vol: 0.34, drive: true, play: (d, t) => boom(d, t, 0.42, 2000, 0.8) },
    'boom-rocket':    { vol: 0.5, drive: true, play: (d, t) => boom(d, t, 0.6, 2300) },
    'boom-tank':      { vol: 0.8, wet: 0.3, drive: true, play: (d, t) => boom(d, t, 1.1, 2400) },
    'boom-artillery': { vol: 0.9, wet: 0.35, drive: true, play: (d, t) => { boom(d, t, 1.3, 2000); boom(d, t + 0.35, 0.7, 2400, 0.7); } },
    'boom-gunship':   { vol: 0.7, wet: 0.2, drive: true, play: (d, t) => { boom(d, t, 1, 2400); tone(d, 'sawtooth', 700, 70, t, 0.7, 0.25, 0.04); boom(d, t + 0.6, 0.7, 2000, 0.8); } },
    'boom-commander': { vol: 1.2, wet: 0.6, drive: true, play: (d, t) => { boom(d, t, 2.5, 1800); boom(d, t + 0.25, 1.3, 2200, 0.8); boom(d, t + 0.5, 1.3, 2200, 0.8); } },
    'boom-factory':   { vol: 1.1, wet: 0.6, drive: true, play: (d, t) => { for (let i = 0; i < 4; i++) boom(d, t + i * 0.22, 1.2, 2200, 0.9); noise(d, t, 2.6, 'lowpass', 400, 60, 0.6, 0.7, 0.15); } },
    'boom-small':     { vol: 0.55, wet: 0.15, drive: true, play: (d, t) => boom(d, t, 0.7, 2200) },
    // Nukes
    'nuke-siren':     { vol: 0.5, play: (d, t) => { for (let i = 0; i < 3; i++) { tone(d, 'sawtooth', 520, 920, t + i * 0.7, 0.35, 0.5, 0.03); tone(d, 'sawtooth', 920, 520, t + i * 0.7 + 0.35, 0.35, 0.5, 0.03); } } },
    'nuke-launch':    { vol: 0.9, wet: 0.4, drive: true, play: (d, t) => { noise(d, t, 2.8, 'lowpass', 180, 1400, 0.9, 1, 0.4); tone(d, 'sine', 45, 95, t, 2.6, 1, 0.3); } },
    'nuke':           { vol: 1.4, wet: 0.7, drive: true, play: (d, t) => { boom(d, t, 4, 1500, 1.3); noise(d, t + 0.1, 6, 'lowpass', 260, 40, 0.8, 0.7, 0.3); tone(d, 'sine', 42, 17, t, 3.5, 1.2, 0.03); } },
    'nuke-ready':     { vol: 0.45, play: (d, t) => { [57, 64, 69].forEach((m, i) => tone(d, 'triangle', hz(m), hz(m), t + i * 0.1, 0.45, 0.6, 0.01)); } },
    // Rewards
    'kill':           { vol: 0.22, play: (d, t) => { tone(d, 'triangle', 520, 780, t, 0.1, 0.7, 0.006); } },
    'hitmark':        { vol: 0.12, play: (d, t) => tone(d, 'sine', 1700, 1400, t, 0.06, 0.6, 0.004) },
    'streak':         { vol: 0.45, wet: 0.3, play: (d, t) => { for (const [i, ch] of [[0, [57, 64, 69]], [1, [60, 67, 72]]]) for (const m of ch) tone(d, 'sawtooth', hz(m), hz(m), t + i * 0.13, 0.32, 0.25, 0.01); } },
    // Everything else
    'mex':            { vol: 0.3, play: (d, t) => { tone(d, 'sine', 880, 880, t, 0.16, 0.8, 0.008); tone(d, 'sine', 1320, 1320, t + 0.08, 0.22, 0.6, 0.008); } },
    'heal':           { vol: 0.12, play: (d, t) => { tone(d, 'sine', 880, 1320, t, 0.25, 0.6, 0.02); tone(d, 'sine', 1320, 1760, t + 0.1, 0.22, 0.3, 0.02); } },
    'dodge':          { vol: 0.3, play: (d, t) => noise(d, t, 0.26, 'bandpass', 500, 1800, 0.9, 1.2, 0.05) },
    'hurt':           { vol: 0.6, play: (d, t) => { tone(d, 'sine', 130, 55, t, 0.28, 1, 0.01); noise(d, t, 0.24, 'lowpass', 700, 150, 0.8, 0.8, 0.012); } },
    'died':           { vol: 0.8, wet: 0.2, play: (d, t) => { tone(d, 'sawtooth', 380, 48, t, 0.9, 0.5, 0.02); noise(d, t, 0.9, 'lowpass', 1400, 100, 0.6, 0.8, 0.03); tone(d, 'sine', 70, 28, t, 0.8, 0.9, 0.02); } },
    'switch':         { vol: 0.33, play: (d, t) => { tone(d, 'sine', 520, 1040, t, 0.1, 0.8, 0.01); tone(d, 'sine', 780, 1560, t + 0.07, 0.14, 0.5, 0.01); } },
    'bounty':         { vol: 0.55, play: (d, t) => { tone(d, 'triangle', 1318, 1318, t, 0.1, 0.6, 0.008); tone(d, 'triangle', 1760, 1760, t + 0.08, 0.3, 0.6, 0.008); } },
    // Mission sounds: a shimmer when fire stops at the shield dome, the Juggernaut's horn, the fortress cannon, lava sizzle.
    'shield-hit':     { vol: 0.22, wet: 0.3, play: (d, t) => { tone(d, 'sine', 1400, 700, t, 0.22, 0.5, 0.004); tone(d, 'triangle', 2100, 1500, t, 0.16, 0.25, 0.004); noise(d, t, 0.12, 'bandpass', 3000, 1800, 0.25, 2); } },
    'boss':           { vol: 1, wet: 0.6, drive: true, play: (d, t) => { for (const f of [55, 58.3, 82.4]) tone(d, 'sawtooth', f, f * 0.94, t, 2.4, 0.4, 0.3); boom(d, t + 0.1, 1.6, 50, 0.6); } },
    'cannon':         { vol: 0.9, wet: 0.5, drive: true, play: (d, t) => { boom(d, t, 1.4, 60, 1); tone(d, 'sine', 90, 35, t, 0.5, 0.8, 0.004); } },
    'shell-whistle':  { vol: 0.35, wet: 0.3, play: (d, t) => { tone(d, 'sine', 1800, 500, t, 2.6, 0.35, 0.4); } },
    'sizzle':         { vol: 0.2, play: (d, t) => { noise(d, t, 0.35, 'highpass', 3500, 2500, 0.6, 0.7, 0.02); } },
    'rally':          { vol: 1, wet: 0.5, play: (d, t) => { for (const f of [110, 165, 220]) tone(d, 'sawtooth', f, f * 0.98, t, 1.6, 0.3, 0.25); } },
    'overtime':       { vol: 0.45, play: (d, t) => { for (let i = 0; i < 4; i++) tone(d, 'square', i % 2 ? 660 : 880, i % 2 ? 660 : 880, t + i * 0.18, 0.16, 0.35, 0.01); } },
    'click':          { vol: 0.2, play: (d, t) => tone(d, 'sine', 900, 700, t, 0.06, 0.6, 0.006) },
    'victory':        { vol: 0.7, wet: 0.4, play: (d, t) => { [57, 61, 64, 69, 73, 76].forEach((m, i) => { tone(d, 'sawtooth', hz(m), hz(m), t + i * 0.12, 0.9, 0.3, 0.015); tone(d, 'square', hz(m + 12), hz(m + 12), t + i * 0.12, 0.5, 0.12, 0.015); }); } },
    'defeat':         { vol: 0.7, wet: 0.5, play: (d, t) => { [69, 65, 62, 57, 50].forEach((m, i) => tone(d, 'sawtooth', hz(m), hz(m) * 0.97, t + i * 0.28, 1.1, 0.3, 0.03)); } },
  };

  // Where a sound is relative to the listener: quieter with distance, panned left or right.
  function spatial(x, z) {
    if (x === undefined) return { vol: 1, pan: 0 };
    if (!isFinite(x) || !isFinite(z)) return { vol: 0, pan: 0 }; // a bad position plays nothing rather than poisoning the mix
    const L = state.listener, dx = x - L.x, dz = z - L.z, dist = Math.hypot(dx, dz);
    const rx = -Math.cos(L.yaw), rz = Math.sin(L.yaw); // the listener's right-hand direction
    return { vol: Math.pow(Math.max(0, 1 - dist / 170), 1.6), pan: clamp((dx * rx + dz * rz) / 55, -1, 1) * 0.85 };
  }
  function play(name, x, z, o = {}) {
    if (!ctx || !prefs.sfx || ctx.state !== 'running') return;
    const def = DEFS[name], sp = spatial(x, z);
    if (!def || sp.vol < (lowPower ? 0.06 : 0.015)) return;
    // Cap voices so the audio thread never falls behind: an overloaded one stutters the music too.
    // Near the cap, only sounds close to you still play.
    const cap = lowPower ? 12 : 24;
    if (active >= cap || (active >= cap * 0.6 && sp.vol < 0.25 && !o.mine)) return;
    const big = name.startsWith('boom') || (name.startsWith('hit') && name !== 'hit-laser');
    if (big && booms >= (lowPower ? 3 : 6) && !name.startsWith('nuke')) return; // explosions are the costly ones
    const cost = big ? 2 : 1;
    if (tokens < cost) return; // a crowded battle can only voice so many sounds at once
    tokens -= cost;
    active++; if (big) booms++;
    const len = name.startsWith('nuke') ? 6 : big ? 2.5 : 0.7;
    setTimeout(() => { active--; if (big) booms--; }, len * 1000);
    const d = out(def.vol * sp.vol * (o.mine ? 1.25 : 1), sp.pan, def.wet || 0, !!def.drive);
    try { def.play(d, ctx.currentTime + (o.delay || 0), o); } catch (e) { /* one bad sound must never stop the game */ }
  }

  // ---------- music ----------
  // A minor, 150 beats a minute. Four bars: Am, F, G, Em. Layers join as the battle gets more intense.
  // Each mission has its own key and tempo: Frontline A minor 150, Magma Rift G minor 160, Kessel E minor 138.
  let STEP = 60 / 150 / 4, SHIFT = 0;
  const ROOTS = [45, 41, 43, 40];
  const CHORDS = [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 55, 59]];
  const LEAD = [[[0, 81], [3, 84], [6, 88], [10, 86]], [[0, 84], [3, 81], [6, 86], [10, 84]], [[0, 83], [3, 86], [6, 91], [10, 88]], [[0, 83], [2, 81], [4, 79], [8, 76], [12, 80]]];
  let arpDelay = null;

  function note(type, midi, t, dur, vol, cutoff = 2400, dest = null) {
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = type; o.frequency.value = hz(midi);
    f.type = 'lowpass'; f.frequency.setValueAtTime(cutoff, t); f.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff * 0.25), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(dest || musicBus);
    o.start(t); o.stop(t + dur + 0.03);
  }
  const mNoise = (t, dur, type, f0, f1, vol, q) => noise(musicBus, t, dur, type, f0, f1, vol, q);
  function kick(t) { tone(musicBus, 'sine', 150, 44, t, 0.26, 1.1, 0.004); }
  function snare(t, v = 1) { mNoise(t, 0.16, 'highpass', 1800, 900, 0.55 * v, 0.7); tone(musicBus, 'triangle', 260, 150, t, 0.1, 0.4 * v, 0.002); }
  function hat(t, open, v) { mNoise(t, open ? 0.14 : 0.04, 'highpass', 7000, 9000, 0.16 * v, 0.7); }
  function taiko(t) { tone(musicBus, 'sine', 120, 48, t, 0.4, 0.75, 0.003); mNoise(t, 0.05, 'lowpass', 900, 200, 0.3, 0.7); }

  function playStep(s, t) {
    const bar = s >> 4, i = s & 15, k = state.intensity;
    const root = ROOTS[bar] + SHIFT, chord = CHORDS[bar].map((m) => m + SHIFT);
    if (i % 4 === 0) kick(t);
    else if (i === 10 && bar % 2 && k > 0.5) kick(t);
    if (i === 4 || i === 12) snare(t, 0.7 + k * 0.4);
    if (k > 0.7 && bar === 3 && i >= 13) snare(t, 0.5 + (i - 12) * 0.12); // a roll into the next phrase
    if (k > 0.15 && i % 2 === 0) hat(t, false, 0.8);
    if (k > 0.5 && i % 2 === 1) hat(t, false, 0.5);
    if (i === 6 || i === 14) { if (k > 0.3) hat(t, true, 0.7); }
    if ((i === 6 || i === 14) && k > 0.35) taiko(t);
    // Driving bass, thinner when the battle is quiet.
    const bassSteps = k > 0.35 ? [0, 2, 3, 6, 8, 10, 11, 14] : [0, 8];
    if (bassSteps.includes(i)) note('sawtooth', root + (i === 3 || i === 11 ? 12 : 0), t, STEP * 1.8, 0.36, 900);
    if (i === 0) for (const m of chord) { note('sawtooth', m, t, STEP * 15, 0.1, 1100); note('sawtooth', m + 0.07, t, STEP * 15, 0.08, 900); } // strings pad
    if (k > 0.4) { // arpeggio
      const arp = [chord[0], chord[1], chord[2], chord[1] + 12, chord[2], chord[1]];
      note('square', arp[i % 6] + 12, t, STEP * 0.9, 0.09, 3200, arpDelay);
    }
    if (k > 0.6 && (i === 0 || i === 10)) for (const m of chord) note('sawtooth', m + 12, t, STEP * 3, 0.1, 2600); // brass stab
    if (k > 0.75) for (const [at, m0] of LEAD[bar]) if (at === i) { const m = m0 + SHIFT; note('sawtooth', m, t, STEP * 2.6, 0.09, 3400, arpDelay); note('square', m, t, STEP * 2.6, 0.04, 3000, arpDelay); }
  }
  function schedule() {
    if (!ctx || ctx.state !== 'running') { nextTime = ctx ? ctx.currentTime + 0.1 : 0; return; }
    // If the page stalled past the notes already queued, skip the missed beats instead of playing them all at once.
    if (nextTime < ctx.currentTime - 0.05) {
      const missed = Math.ceil((ctx.currentTime - nextTime) / STEP);
      step = (step + missed) % 64; nextTime += missed * STEP; diag.musicGaps++;
    }
    // Queue a full second ahead, so a slow frame or a busy moment never leaves a hole in the music.
    while (nextTime < ctx.currentTime + 1.0) { playStep(step, nextTime); nextTime += STEP; step = (step + 1) % 64; }
  }
  function startMusic() {
    if (!ctx || timer) return;
    arpDelay = ctx.createGain(); // arpeggio and lead share a quiet stereo echo
    arpDelay.gain.value = 1;
    const dl = ctx.createDelay(1), fb = ctx.createGain(), wet = ctx.createGain();
    dl.delayTime.value = STEP * 3; fb.gain.value = 0.35; wet.gain.value = 0.4;
    arpDelay.connect(musicBus); arpDelay.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(musicBus);
    step = 0; nextTime = ctx.currentTime + 0.1;
    timer = setInterval(schedule, 100);
  }
  function stopMusic() { if (timer) { clearInterval(timer); timer = null; } }

  // ---------- public ----------
  return {
    init,
    get ready() { return !!ctx && ctx.state === 'running'; },
    get musicOn() { return !!timer; },
    prefs,
    startMusic, stopMusic,
    pause() { wanted = false; stopMusic(); if (ctx) ctx.suspend(); },
    resume() { wanted = true; if (ctx) ctx.resume().then(() => startMusic(), () => startMusic()); },
    setMusic(on) { prefs.music = on; save(); if (musicBus) musicBus.gain.setTargetAtTime(on ? MUSIC_LEVEL : 0, ctx.currentTime, 0.05); },
    setSfx(on) { prefs.sfx = on; save(); if (sfxBus) sfxBus.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.05); },
    setListener(x, z, yaw) { if (isFinite(x) && isFinite(z) && isFinite(yaw)) { state.listener.x = x; state.listener.z = z; state.listener.yaw = yaw; } },
    setIntensity(v) { state.intensity += (clamp(v, 0, 1) - state.intensity) * 0.05; },
    tick(dt) {
      tokens = Math.min(lowPower ? 16 : 30, tokens + dt * (lowPower ? 70 : 140));
      if (timer) schedule(); // the timer can run late in a busy battle; topping up every frame as well keeps the beat steady
      // Ducking: big hits dip the music briefly. One smooth level, eased every frame, never a pile of jumps.
      if (ctx && duckGain) {
        const was = duckLevel;
        duckLevel = Math.max(0, duckLevel - dt * 0.9);
        if (Math.abs(was - duckLevel) > 0.002 || duckLevel === 0 && duckGain.gain.value < 0.999) duckGain.gain.setTargetAtTime(1 - duckLevel, ctx.currentTime, 0.04);
      }
      checkTimer -= dt;
      if (checkTimer > 0 || !ctx) return;
      checkTimer = 1.5;
      // An audio clock that stops moving while 'running' means the device stalled the sound.
      if (ctx.state === 'running' && diag.lastClock >= 0 && ctx.currentTime === diag.lastClock && wanted) { diag.stalls++; diag.last = 'audio clock stalled'; }
      diag.lastClock = ctx.currentTime;
      if (ctx.state === 'running' && !healthy()) rebuild();
      else ensureRunning();
      stuckFor = wanted && ctx.state !== 'running' ? stuckFor + 1.5 : 0;
    },
    // True when sound should be playing but the device is holding it back; the game asks for a tap.
    get blocked() { return stuckFor >= 3; },
    get recoveries() { return recoveries; },
    setLowPower(on) { lowPower = !!on; },
    // One line for the pause menu, so a dropout can be described exactly.
    diag() {
      if (!ctx) return 'Audio: not started';
      const bits = [`Audio: ${ctx.state}`, lowPower ? 'low power' : 'full', `${active} playing`];
      if (diag.interruptions) bits.push(`${diag.interruptions} device pause${diag.interruptions > 1 ? 's' : ''}`);
      if (diag.stalls) bits.push(`${diag.stalls} stall${diag.stalls > 1 ? 's' : ''}`);
      if (diag.rebuilds) bits.push(`${diag.rebuilds} rebuild${diag.rebuilds > 1 ? 's' : ''}`);
      if (diag.musicGaps) bits.push(`${diag.musicGaps} slow-frame skip${diag.musicGaps > 1 ? 's' : ''}`);
      if (diag.last) bits.push(`last: ${diag.last}`);
      return bits.join(' · ');
    },
    debug: { ctx: () => ctx, master: () => master },
    // Big hits briefly push the music down so they can be heard.
    // Scaled by how close the blast is; distant ones barely touch the music, and only a nuke dips it past half.
    duck(amount, x, z) {
      if (!ctx || !duckGain || !prefs.music) return;
      const near = x === undefined ? 1 : spatial(x, z).vol;
      const want = Math.min(amount >= 0.85 ? 0.75 : 0.45, amount * near);
      if (want > duckLevel + 0.02) { duckLevel = want; duckGain.gain.setTargetAtTime(1 - duckLevel, ctx.currentTime, 0.02); }
    },
    play,
    setTheme({ bpm = 150, shift = 0 } = {}) { STEP = 60 / bpm / 4; SHIFT = shift; },
    ui(name) { play(name); },
    jingle(won) { play(won ? 'victory' : 'defeat'); },
    // Render one sound offline and describe it, so a recipe can be checked without listening.
    async render(name, seconds = 3, opts = { team: 0 }) {
      const def = DEFS[name];
      if (!def) return null;
      const saved = { ctx, master, comp, limiter, duckGain, analyser, musicBus, sfxBus, reverbIn, noiseBuf, driveCurve };
      const off = new OfflineAudioContext(2, Math.ceil(44100 * seconds), 44100);
      build(off);
      def.play(out(def.vol, 0, def.wet || 0, !!def.drive), 0.05, opts);
      const buf = await off.startRendering();
      ({ ctx, master, comp, limiter, duckGain, analyser, musicBus, sfxBus, reverbIn, noiseBuf, driveCurve } = saved);
      if (opts.fast) { // just check every sample is a real number
        let bad = 0, pk = 0;
        for (let c2 = 0; c2 < buf.numberOfChannels; c2++) { const d = buf.getChannelData(c2); for (let i = 0; i < d.length; i++) { if (!isFinite(d[i])) bad++; else if (Math.abs(d[i]) > pk) pk = Math.abs(d[i]); } }
        return { nonFinite: bad, peak: pk };
      }
      const x = buf.getChannelData(0), sr = buf.sampleRate, win = Math.round(sr * 0.01);
      let peak = 0, loud = 0, loudAt = 0;
      const env = [];
      for (let i = 0; i + win <= x.length; i += win) {
        let sum = 0;
        for (let k = 0; k < win; k++) { const v = x[i + k]; sum += v * v; if (Math.abs(v) > peak) peak = Math.abs(v); }
        const r = Math.sqrt(sum / win);
        env.push(r);
        if (r > loud) { loud = r; loudAt = i; }
      }
      let start = env.findIndex((r) => r > loud * 0.03), above = 0, attack = 0;
      for (const r of env) if (r > loud * 0.01) above++;
      for (let i = Math.max(0, start); i < env.length; i++) if (env[i] >= loud * 0.9) { attack = (i - start) * 0.01; break; }
      // Spectral centroid around the loudest moment, by a direct transform of 1024 samples.
      const N = 1024; let num = 0, den = 0;
      for (let b = 1; b < N / 2; b += 2) {
        let re = 0, im = 0;
        for (let n = 0; n < N; n++) { const v = (x[loudAt + n] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * n) / N)); re += v * Math.cos((2 * Math.PI * b * n) / N); im -= v * Math.sin((2 * Math.PI * b * n) / N); }
        const m = Math.hypot(re, im), f = (b * sr) / N; num += f * m; den += m;
      }
      // The strongest pitch every 20 ms right after the start, to show how a sound moves.
      const pitch = [];
      for (let at = 0.05; at < 0.05 + 0.26; at += 0.04) {
        let best = 0, bestM = 0;
        for (let b = 2; b < 300; b++) {
          let re = 0, im = 0;
          for (let n = 0; n < N; n++) { const v = (x[Math.round(at * sr) + n] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * n) / N)); re += v * Math.cos((2 * Math.PI * b * n) / N); im -= v * Math.sin((2 * Math.PI * b * n) / N); }
          const m = Math.hypot(re, im);
          if (m > bestM) { bestM = m; best = b; }
        }
        pitch.push(Math.round((best * sr) / N));
      }
      let nonFinite = 0;
      for (let c2 = 0; c2 < buf.numberOfChannels; c2++) { const d = buf.getChannelData(c2); for (let i = 0; i < d.length; i++) if (!isFinite(d[i])) nonFinite++; }
      return { nonFinite, peak: +peak.toFixed(3), lengthMs: above * 10, attackMs: Math.round(attack * 1000), centroidHz: Math.round(den ? num / den : 0), pitchEvery40msHz: pitch };
    },
    level() { // output loudness, 0 to 1, for checking that audio is flowing
      if (!analyser) return 0;
      const buf = new Uint8Array(analyser.fftSize);
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (const v of buf) sum += (v - 128) ** 2;
      return Math.sqrt(sum / buf.length) / 128;
    },
  };
})();
