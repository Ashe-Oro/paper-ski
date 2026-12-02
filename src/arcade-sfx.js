// Paper Ski: punchy synthesized arcade sound effects (WebAudio, no samples): landing thump, gate clack, callout sting,
// turbo roar, air whoosh. Short and percussive; they sit on top of the kit's soft paper flaps. Silent until the
// audio context has been unlocked by a key or a tap.
export function createArcadeSfx(getCtx) {
  let muted = false, noise = null;
  const env = (g, t, attack, decay, peak) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay); };
  const noiseSrc = (ctx) => {
    if (!noise || noise.sampleRate !== ctx.sampleRate) { noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); let s = 1234567; for (let i = 0; i < d.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; d[i] = s / 2147483648 - 1; } }
    const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true; return src;
  };
  const play = (fn) => { if (muted) return; try { const ctx = getCtx(); if (!ctx || ctx.state !== 'running') return; fn(ctx, ctx.currentTime + 0.005); } catch { /* audio is optional */ } };
  const tone = (ctx, t, type, f0, f1, dur, peak) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); env(g, t, 0.006, dur, peak); o.connect(g); g.connect(ctx.destination); o.start(t); o.stop(t + dur + 0.05); };
  const hiss = (ctx, t, type, f0, f1, q, dur, peak) => { const n = noiseSrc(ctx), f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); env(g, t, dur * 0.2, dur * 0.8, peak); n.connect(f); f.connect(g); g.connect(ctx.destination); n.start(t); n.stop(t + dur + 0.05); };
  return {
    setMuted(m) { muted = !!m; },
    thump(power = 1) { play((ctx, t) => { tone(ctx, t, 'sine', 160, 40, 0.28, 0.55 * power); hiss(ctx, t, 'lowpass', 900, 200, 0.7, 0.16, 0.22 * power); }); },
    clack() { play((ctx, t) => { hiss(ctx, t, 'bandpass', 2100, 1500, 3, 0.07, 0.4); tone(ctx, t, 'triangle', 880, 660, 0.06, 0.16); }); },
    sting(n = 3) { play((ctx, t) => { [523.25, 659.25, 783.99, 1046.5].slice(0, n).forEach((f, i) => tone(ctx, t + i * 0.065, 'triangle', f, f * 1.01, 0.16, 0.2)); }); },
    roar() { play((ctx, t) => { hiss(ctx, t, 'lowpass', 300, 2600, 1.2, 0.9, 0.4); tone(ctx, t, 'sawtooth', 70, 190, 0.7, 0.12); }); },
    whoosh() { play((ctx, t) => { hiss(ctx, t, 'bandpass', 500, 1900, 1.5, 0.3, 0.22); }); },
    crash() { play((ctx, t) => { hiss(ctx, t, 'lowpass', 1800, 250, 0.8, 0.4, 0.5); tone(ctx, t, 'square', 110, 45, 0.3, 0.18); }); },
  };
}
