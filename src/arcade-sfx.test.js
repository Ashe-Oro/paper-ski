import { describe, it, expect } from 'vitest';
import { createArcadeSfx, EVENT_SOUNDS, soundKey, soundsFor } from './arcade-sfx.js';
import { generateCourse } from './game/course.js';
import { createGame } from './game/game.js';

// every kind of event the run can emit, as the game sends it
const EVENTS = [
  { type: 'count', n: 2 }, { type: 'go' },
  { type: 'gate', passed: true, smash: false }, { type: 'gate', passed: true, smash: true }, { type: 'gate', passed: false }, { type: 'gate', passed: false, broke: 3 },
  { type: 'bank', points: 100 }, { type: 'toolow' }, { type: 'nearmiss' }, { type: 'combo', mult: 2 }, { type: 'turbo' }, { type: 'turbofull' }, { type: 'grab', kind: 'mute' },
  { type: 'jump', ramp: false }, { type: 'jump', ramp: true }, { type: 'spin', n: 1 }, { type: 'land', airTime: 1.2 },
  { type: 'edge', dir: 1 }, { type: 'crash' }, { type: 'recover' }, { type: 'finish' },
];

describe('arcade sound map', () => {
  it('every game event maps to at least one sound function that exists', () => {
    const sfx = createArcadeSfx(() => null);
    for (const e of EVENTS) {
      const list = soundsFor(e);
      expect(list.length, soundKey(e)).toBeGreaterThan(0);
      for (const [name] of list) expect(typeof sfx[name], `${soundKey(e)} -> ${name}`).toBe('function');
    }
    for (const [key, list] of Object.entries(EVENT_SOUNDS)) for (const [name] of list) expect(typeof sfx[name], key).toBe('function');
  });
  it('the sounds the brief asks for are all there: carve hiss, gate clack, turbo roar, landing thump, callout sting, countdown beep', () => {
    const sfx = createArcadeSfx(() => null);
    expect(soundsFor({ type: 'gate', passed: true }).map((s) => s[0])).toContain('clack');
    expect(soundsFor({ type: 'turbo' }).map((s) => s[0])).toContain('roar');
    expect(soundsFor({ type: 'land' }).map((s) => s[0])).toContain('thump');
    expect(soundsFor({ type: 'combo' }).map((s) => s[0])).toContain('sting');
    expect(soundsFor({ type: 'count' }).map((s) => s[0])).toContain('beep'); expect(soundsFor({ type: 'go' })[0]).toEqual(['beep', 1]);
    // the carve hiss is a bed, not an event: it follows edge angle x speed and is silent in the air
    expect(sfx.update({ edge: 0, speed: 20 }).carve).toBe(0);
    const soft = sfx.update({ edge: 0.4, speed: 20 }).carve, hard = sfx.update({ edge: 1, speed: 20 }).carve, slow = sfx.update({ edge: 1, speed: 6 }).carve;
    expect(soft).toBeGreaterThan(0); expect(hard).toBeGreaterThan(soft * 2); expect(slow).toBeLessThan(hard);
    expect(sfx.update({ edge: 1, speed: 20, airborne: true }).carve).toBe(0);
    expect(sfx.update({ edge: 0, speed: 26, turbo: true }).turbo).toBe(1); expect(sfx.update({ edge: 1, speed: 26, active: false })).toEqual({ carve: 0, wind: 0, turbo: 0, grind: 0 });
  });
  it('winds up at tuck speed and switches from snow hiss to rail scrape on contact', () => {
    const sfx = createArcadeSfx(() => null);
    const cruise = sfx.update({ speed: 19 }).wind;
    expect(sfx.update({ speed: 38 }).wind).toBeGreaterThan(cruise * 3);
    expect(sfx.update({ speed: 25, grind: true, edge: 1 })).toMatchObject({ carve: 0, grind: expect.any(Number) });
    expect(sfx.levels.grind).toBeGreaterThan(0.8);
    expect(sfx.update({ speed: 25, airborne: true }).grind).toBe(0);
    for (const type of ['grind', 'railpop', 'flip', 'checkpoint']) expect(sfx.event({ type }).length).toBeGreaterThan(0);
    expect(sfx.event({ type: 'land', boosted: true })).toEqual(['thump', 'whoosh']);
  });
  it('a miss that breaks a combo is a clack and a thud (not the plain buzz); a pole clip snaps', () => {
    expect(soundKey({ type: 'gate', passed: false, broke: 3 })).toBe('gate:broken'); expect(soundKey({ type: 'gate', passed: false, broke: 0 })).toBe('gate:miss'); expect(soundKey({ type: 'gate', passed: false })).toBe('gate:miss');
    expect(soundsFor({ type: 'gate', passed: false, broke: 2 }).map((s) => s[0])).toEqual(['clack', 'thud']);
    expect(soundsFor({ type: 'gate', passed: false }).map((s) => s[0])).toEqual(['buzz']);
    expect(soundsFor({ type: 'gate', passed: true, smash: true }).map((s) => s[0])).toContain('snapwood');
    const sfx = createArcadeSfx(() => null);
    expect(sfx.event({ type: 'gate', passed: false, broke: 4 })).toEqual(['clack', 'thud']); expect(sfx.calls.thud).toBe(1);
  });
  it('is silent and safe without an audio context, and counts what was asked for', () => {
    const sfx = createArcadeSfx(() => null);
    for (const e of EVENTS) expect(() => sfx.event(e)).not.toThrow();
    expect(sfx.calls.clack).toBe(3); expect(sfx.calls.beep).toBe(2); expect(sfx.calls.thump).toBe(1); expect(sfx.calls.roar).toBe(1);
    expect(sfx.thump(1)).toBe(false);
    sfx.setMuted(true); expect(sfx.muted).toBe(true); expect(sfx.clack()).toBe(false);
  });
  it('plays into a running context and M mutes it', () => {
    const made = [];
    const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime(v) { this.value = v; } });
    const node = (kind) => { const n = { kind, connect() {}, start() {}, stop() {}, gain: param(), frequency: param(), Q: param(), type: '' }; made.push(n); return n; };
    const ctx = { state: 'running', currentTime: 1, sampleRate: 8000, destination: {}, createOscillator: () => node('osc'), createGain: () => node('gain'), createBiquadFilter: () => node('filter'),
      createBufferSource: () => node('src'), createBuffer: (c, len, sr) => ({ sampleRate: sr, getChannelData: () => new Float32Array(len) }) };
    const sfx = createArcadeSfx(() => ctx);
    expect(sfx.clack()).toBe(true); expect(made.length).toBeGreaterThan(3);
    sfx.update({ edge: 1, speed: 22 });
    const bedGains = made.filter((n) => n.kind === 'gain' && n.gain.value > 0);
    expect(bedGains.length).toBeGreaterThanOrEqual(2);   // carve hiss and wind are sounding
    sfx.setMuted(true);
    expect(bedGains.every((n) => n.gain.value === 0)).toBe(true);
    const before = made.length; expect(sfx.thump()).toBe(false); sfx.update({ edge: 1, speed: 22 }); expect(made.length).toBe(before);
    sfx.setMuted(false); expect(sfx.thump()).toBe(true);
  });
  it('a real run only emits events the map knows', () => {
    const course = generateCourse(1), g = createGame(course), seen = new Set();
    g.start();
    for (let i = 0; i < 120 * 40; i++) for (const e of g.step(1 / 120, { steer: Math.sin(i / 90), jump: i % 500 === 499, tuck: true })) seen.add(soundKey(e));
    expect(seen.size).toBeGreaterThan(4);
    for (const key of seen) expect(EVENT_SOUNDS[key], key).toBeTruthy();
  });
});
