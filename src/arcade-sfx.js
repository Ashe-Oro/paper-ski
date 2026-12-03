// Paper Ski: punchy synthesized arcade sound (WebAudio, no samples). One-shots: landing thump, gate clack, callout
// sting, countdown beep, turbo roar, air whoosh, spin swish, edge scrape, crash. Continuous beds that follow the run:
// a carve hiss that scales with edge angle x speed, a soft wind that scales with speed, a turbo rumble. They sit on
// top of the kit's soft paper flaps (paper-sound.js) and share its audio context and mute. Silent until the context
// has been unlocked by a key or a tap.

/** Which sound each game event plays: event type (or type:variant) -> [method, ...args]. Pure data (arcade-sfx.test.js). */
export const EVENT_SOUNDS = {
  count: [['beep', 0]],
  go: [['beep', 1]],
  'gate:pass': [['clack', 0.7], ['sting', 2]],
  'gate:smash': [['clack', 1.2], ['snapwood'], ['sting', 3]],
  'gate:miss': [['buzz']],
  'gate:broken': [['clack', 1.3], ['thud']],   // a miss that broke a combo: the clack of the gate, then the chain hits the floor
  nearmiss: [['zip', 1.2], ['sting', 2]],
  combo: [['sting', 4]],
  bank: [['sting', 3]],
  toolow: [['buzz']],
  turbo: [['roar']],
  turbofull: [['ready']],
  grab: [['snap'], ['sting', 3]],
  jump: [['hop']],
  'jump:ramp': [['whoosh', 1]],
  grind: [['railTap']],
  railswitch: [['railTap'], ['swish']],
  railpop: [['snap'], ['whoosh', 1.3]],
  flip: [['swish']],
  spin: [['swish']],
  land: [['thump']],
  'land:boost': [['thump'], ['whoosh', 1.15]],
  checkpoint: [['sting', 3]],
  edge: [['scrape']],
  crash: [['crash']],
  recover: [['hop']],
  finish: [['fanfare']],
};
/** The key into EVENT_SOUNDS for a game event. */
export function soundKey(e) {
  if (e.type === 'gate') return e.passed ? (e.smash ? 'gate:smash' : 'gate:pass') : e.broke > 0 ? 'gate:broken' : 'gate:miss';
  if (e.type === 'jump') return e.ramp ? 'jump:ramp' : 'jump';
  if (e.type === 'land' && e.boosted) return 'land:boost';
  return e.type;
}
/** The sound calls for a game event: [[method, ...args]], [] when it is silent. */
export function soundsFor(e) { return EVENT_SOUNDS[soundKey(e)] || []; }

/**
 * getCtx: () => AudioContext | null (null or suspended = silent). getOut: () => AudioNode to play into (default: the
 * context's destination).
 */
export function createArcadeSfx(getCtx, getOut = null) {
  let muted = false, noise = null, beds = null;
  const calls = {};   // how often each sound was asked for (the test hook reads this; it counts even when silent)
  const env = (g, t, attack, decay, peak) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay); };
  const out = (ctx) => (getOut && getOut()) || ctx.destination;
  const noiseSrc = (ctx) => {
    if (!noise || noise.sampleRate !== ctx.sampleRate) { noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const d = noise.getChannelData(0); let s = 1234567; for (let i = 0; i < d.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = s / 2147483648 - 1; } }
    const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true; return src;
  };
  const live = () => { try { const ctx = getCtx(); return ctx && ctx.state === 'running' ? ctx : null; } catch { return null; } };
  const play = (name, fn) => { calls[name] = (calls[name] || 0) + 1; if (muted) return false; const ctx = live(); if (!ctx) return false; try { fn(ctx, ctx.currentTime + 0.005); return true; } catch { return false; } };
  const tone = (ctx, t, type, f0, f1, dur, peak) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); env(g, t, 0.006, dur, peak); o.connect(g); g.connect(out(ctx)); o.start(t); o.stop(t + dur + 0.05); };
  const hiss = (ctx, t, type, f0, f1, q, dur, peak) => { const n = noiseSrc(ctx), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); env(g, t, dur * 0.2, dur * 0.8, peak); n.connect(f); f.connect(g); g.connect(out(ctx)); n.start(t, (t * 0.37) % 1.5); n.stop(t + dur + 0.05); };
  // the continuous beds: built once the context runs, then only their gains and filters move
  const bed = (ctx, type, freq, q) => { const n = noiseSrc(ctx), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0; n.connect(f); f.connect(g); g.connect(out(ctx)); n.start(); return { f, g }; };
  const ensureBeds = (ctx) => {
    if (beds && beds.ctx === ctx) return beds;
    beds = { ctx, carve: bed(ctx, 'bandpass', 3200, 0.9), wind: bed(ctx, 'lowpass', 500, 0.4), turbo: bed(ctx, 'bandpass', 180, 1.4), grind: bed(ctx, 'bandpass', 1400, 3) };
    return beds;
  };
  const level = { carve: 0, wind: 0, turbo: 0, grind: 0 };
  const sfx = {
    calls,
    setMuted(m) { muted = !!m; if (muted && beds) for (const k of Object.keys(level)) { try { beds[k].g.gain.setTargetAtTime(0, beds.ctx.currentTime, 0.02); } catch { /* optional */ } } },
    get muted() { return muted; },
    /** The beds' current targets (0..1): carve hiss, wind, turbo rumble. */
    get levels() { return { ...level }; },
    /**
     * Every frame. edge 0..1 (how hard the skis are on edge), speed in m/s, turbo / airborne / active (in the run) flags.
     * The carve hiss is edge angle x speed; it also sharpens (the filter opens) as the edge bites.
     */
    update({ edge = 0, speed = 0, turbo = false, grind = false, airborne = false, active = true } = {}) {
      const v = Math.min(1, speed / 26);
      const rush = Math.min(1, speed / 42);
      level.carve = active && !airborne && !grind ? Math.min(1, edge) * (0.25 + 0.75 * v) : 0;
      level.wind = active ? Math.min(1, rush * rush * (airborne ? 1.25 : 1)) : 0;
      level.turbo = active && turbo ? 1 : 0;
      level.grind = active && grind ? 0.4 + 0.6 * v : 0;
      if (muted) return level;
      const ctx = live(); if (!ctx) return level;
      try {
        const b = ensureBeds(ctx), t = ctx.currentTime;
        b.carve.g.gain.setTargetAtTime(level.carve * 0.16, t, 0.05); b.carve.f.frequency.setTargetAtTime(1900 + level.carve * 3600, t, 0.06);
        b.wind.g.gain.setTargetAtTime(level.wind * 0.31, t, 0.09); b.wind.f.frequency.setTargetAtTime(260 + rush * rush * 2100, t, 0.09);
        b.turbo.g.gain.setTargetAtTime(level.turbo * 0.3, t, 0.08); b.turbo.f.frequency.setTargetAtTime(150 + v * 160, t, 0.1);
        b.grind.g.gain.setTargetAtTime(level.grind * 0.20, t, 0.025); b.grind.f.frequency.setTargetAtTime(800 + v * 1150, t, 0.04);
      } catch { /* audio is optional */ }
      return level;
    },
    thump(power = 1) { return play('thump', (ctx, t) => { tone(ctx, t, 'sine', 170, 38, 0.3, 0.6 * power); tone(ctx, t, 'triangle', 90, 45, 0.16, 0.25 * power); hiss(ctx, t, 'lowpass', 1100, 180, 0.7, 0.2, 0.26 * power); }); },
    clack(power = 1) { return play('clack', (ctx, t) => { hiss(ctx, t, 'bandpass', 2300, 1500, 3, 0.07, 0.4 * power); tone(ctx, t, 'triangle', 920, 640, 0.06, 0.18 * power); tone(ctx, t + 0.045, 'triangle', 700, 520, 0.05, 0.1 * power); }); },
    sting(n = 3) { return play('sting', (ctx, t) => { [523.25, 659.25, 783.99, 1046.5].slice(0, n).forEach((f, i) => tone(ctx, t + i * 0.06, 'triangle', f, f * 1.01, 0.16, 0.2)); }); },
    /** The countdown: a low beep for 3, 2, 1 (go = 0), a long high one for GO (go = 1). */
    beep(go = 0) { return play('beep', (ctx, t) => { if (go) { tone(ctx, t, 'square', 880, 884, 0.42, 0.14); tone(ctx, t, 'triangle', 1320, 1326, 0.42, 0.12); } else tone(ctx, t, 'square', 440, 441, 0.13, 0.13); }); },
    roar() { return play('roar', (ctx, t) => { hiss(ctx, t, 'lowpass', 300, 2800, 1.2, 0.9, 0.42); tone(ctx, t, 'sawtooth', 70, 210, 0.75, 0.13); tone(ctx, t + 0.02, 'square', 140, 420, 0.5, 0.05); }); },
    /** A close shave: something whips past the ear (a bright band of noise and a tone, both falling fast). */
    zip(power = 1) { return play('zip', (ctx, t) => { hiss(ctx, t, 'bandpass', 5200, 600, 2.6, 0.2, 0.42 * power); tone(ctx, t, 'sawtooth', 1250, 300, 0.17, 0.09 * power); hiss(ctx, t + 0.03, 'highpass', 3800, 1800, 0.7, 0.13, 0.16 * power); }); },
    /** The turbo meter is full: two quick rising pips. */
    ready() { return play('ready', (ctx, t) => { tone(ctx, t, 'square', 660, 664, 0.07, 0.1); tone(ctx, t + 0.09, 'square', 990, 996, 0.13, 0.11); tone(ctx, t + 0.09, 'triangle', 1485, 1490, 0.13, 0.08); }); },
    /** A grab: a mitt slaps the ski. */
    snap() { return play('snap', (ctx, t) => { hiss(ctx, t, 'bandpass', 1700, 2600, 2.4, 0.06, 0.34); tone(ctx, t, 'triangle', 420, 760, 0.07, 0.16); }); },
    railTap() { return play('railTap', (ctx, t) => { tone(ctx, t, 'triangle', 740, 510, 0.1, 0.18); hiss(ctx, t, 'highpass', 3400, 1100, 0.8, 0.09, 0.32); }); },
    whoosh(power = 1) { return play('whoosh', (ctx, t) => { hiss(ctx, t, 'bandpass', 440, 3600, 1.4, 0.22, 0.36 * power); hiss(ctx, t + 0.12, 'lowpass', 2100, 280, 0.8, 0.24, 0.24 * power); }); },
    /** One full turn in the air: a rising swish, a step higher for every turn. */
    swish(n = 1) { return play('swish', (ctx, t) => { const k = 1 + (Math.max(1, n) - 1) * 0.26; hiss(ctx, t, 'bandpass', 700 * k, 3200 * k, 2.2, 0.22, 0.26); tone(ctx, t + 0.08, 'triangle', 660 * k, 990 * k, 0.14, 0.16); }); },
    scrape(power = 1) { return play('scrape', (ctx, t) => { hiss(ctx, t, 'highpass', 2600, 5200, 0.8, 0.16, 0.24 * power); hiss(ctx, t, 'bandpass', 900, 500, 2, 0.1, 0.14 * power); }); },
    hop() { return play('hop', (ctx, t) => { tone(ctx, t, 'triangle', 260, 520, 0.09, 0.12); }); },
    /** The combo breaks: a dull, falling thud (the chain hits the floor) and a short low rattle after it. */
    thud() { return play('thud', (ctx, t) => { tone(ctx, t + 0.07, 'sine', 150, 46, 0.26, 0.5); tone(ctx, t + 0.07, 'square', 98, 52, 0.2, 0.11); hiss(ctx, t + 0.07, 'lowpass', 700, 140, 0.8, 0.22, 0.3); tone(ctx, t + 0.24, 'sawtooth', 82, 58, 0.16, 0.08); }); },
    /** A gate pole snaps: a dry crack and a spray of splinters. */
    snapwood() { return play('snapwood', (ctx, t) => { hiss(ctx, t, 'highpass', 2600, 5200, 0.9, 0.05, 0.42); tone(ctx, t, 'square', 1500, 420, 0.05, 0.14); hiss(ctx, t + 0.04, 'bandpass', 3400, 1200, 1.6, 0.16, 0.2); }); },
    buzz() { return play('buzz', (ctx, t) => { tone(ctx, t, 'sawtooth', 150, 110, 0.24, 0.13); tone(ctx, t + 0.02, 'square', 104, 78, 0.22, 0.07); }); },
    crash() { return play('crash', (ctx, t) => { hiss(ctx, t, 'lowpass', 2000, 240, 0.8, 0.45, 0.5); tone(ctx, t, 'square', 120, 42, 0.32, 0.18); hiss(ctx, t + 0.12, 'bandpass', 1600, 700, 2, 0.2, 0.2); }); },
    fanfare() { return play('fanfare', (ctx, t) => { [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(ctx, t + i * 0.1, 'triangle', f, f, i === 4 ? 0.5 : 0.18, 0.2)); tone(ctx, t + 0.4, 'square', 523.25, 523.25, 0.5, 0.05); }); },
    /** Play what EVENT_SOUNDS lists for a game event; scale(method, args) may adjust the arguments. Returns the methods called. */
    event(e, scale = null) {
      const done = [];
      for (const [name, ...args] of soundsFor(e)) { const a = scale ? scale(name, args, e) || args : args; sfx[name](...a); done.push(name); }
      return done;
    },
  };
  return sfx;
}
