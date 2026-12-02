import { describe, it, expect, afterAll } from 'vitest';
import { RUNS, LIGHTS, runById, pickRun, nextRun, parseBest, bestKey, lowQuality } from './runs.js';
import { generateCourse, setCourseShape, centreX, hitObstacle, SHAPES, HALF_W, POLE_CLEAR } from './course.js';
import { createGame } from './game.js';

const DT = 1 / 120;
afterAll(() => setCourseShape(1));

describe('the three runs', () => {
  it('three runs, each its own seed, meander and light', () => {
    expect(RUNS.length).toBe(3);
    expect(new Set(RUNS.map((r) => r.seed)).size).toBe(3); expect(new Set(RUNS.map((r) => r.shape)).size).toBe(3);
    expect(RUNS.map((r) => r.light)).toEqual(LIGHTS);
    for (const r of RUNS) { expect(SHAPES[r.shape]).toBeTruthy(); expect(r.name.length).toBeGreaterThan(3); expect(bestKey(r.seed)).toContain(String(r.seed)); }
    expect(bestKey(1)).toBe('paper-ski-best-v1.6-1');   // records for the full descent have their own key
  });
  it('every run builds a valid course: gates on the piste, a clear racing line, poles off it, ramps and moguls', () => {
    for (const r of RUNS) {
      setCourseShape(r.shape);
      const c = generateCourse(r.seed);
      expect(c.gates.length, r.name).toBeGreaterThanOrEqual(18); expect(c.ramps.length).toBeGreaterThanOrEqual(4); expect(c.moguls.length).toBeGreaterThan(20);
      c.gates.forEach((g, i) => { if (i) expect(g.d).toBeGreaterThan(c.gates[i - 1].d + 40); expect(Math.abs(g.x - centreX(g.d)) + g.half, `${r.name} gate ${i}`).toBeLessThan(HALF_W); });
      for (let d = 0; d < c.length; d += 0.5) expect(hitObstacle(c, d, d + 0.5, c.lineX(d), 0), `${r.name} line at ${d}`).toBeNull();
      for (let d = 0; d < c.length; d += 1) expect(Math.abs(c.lineX(d + 1) - c.lineX(d))).toBeLessThan(0.55);
      for (const p of c.poles) expect(Math.abs(p.x - c.lineX(p.d)), `${r.name} ${p.kind} at ${p.d}`).toBeGreaterThanOrEqual(POLE_CLEAR);
      for (let d = 0; d < c.length; d += 7) expect(Math.abs(centreX(d))).toBeLessThan(12);
      expect(Math.abs(centreX(0))).toBe(0); expect(Math.abs(centreX(25))).toBe(0);
    }
  });
  it('the meanders really differ, and so do the courses', () => {
    const at = (shape, d) => { setCourseShape(shape); return centreX(d); };
    let diff12 = 0, diff13 = 0;
    for (let d = 200; d < 1600; d += 50) { diff12 = Math.max(diff12, Math.abs(at(1, d) - at(2, d))); diff13 = Math.max(diff13, Math.abs(at(1, d) - at(3, d))); }
    expect(diff12).toBeGreaterThan(6); expect(diff13).toBeGreaterThan(6);
    const ramps = RUNS.map((r) => { setCourseShape(r.shape); return generateCourse(r.seed).ramps.map((p) => Math.round(p.d)).join(','); });
    expect(new Set(ramps).size).toBe(3);
  });
  it('a bot can follow the racing line cleanly through all five sectors of each run', () => {
    for (const r of RUNS) {
      setCourseShape(r.shape);
      const c = generateCourse(r.seed), g = createGame(c); g.start(); g.skipCountdown();
      let guard = 0;
      while (g.phase !== 'finished' && guard++ < 120 * 440) { const s = g.skier; g.step(DT, { steer: Math.max(-1, Math.min(1, (c.lineX(s.d + 9) - s.x) * 0.5 - s.heading * 1.5)) }); }
      expect(g.phase, r.name).toBe('finished');
      expect(g.result.gatesPassed, r.name).toBe(c.gates.length); expect(g.result.crashes, r.name).toBe(0);
      expect(g.result.time).toBeGreaterThan(175); expect(g.result.time).toBeLessThan(395);
    }
  });
});

describe('picking a run', () => {
  const P = (q) => new URLSearchParams(q);
  it('accepts either low-quality switch', () => {
    expect(lowQuality(P('low=1'))).toBe(true);
    expect(lowQuality(P('q=low'))).toBe(true);
    expect(lowQuality(P('low=0'))).toBe(false);
    expect(lowQuality(P(''))).toBe(false);
  });
  it('defaults to run 1, remembers the last run, and the URL wins', () => {
    expect(pickRun(P('')).id).toBe(1); expect(pickRun(P(''), 3).id).toBe(3); expect(pickRun(P('run=2'), 3).id).toBe(2);
    expect(pickRun(P('run=9')).id).toBe(1); expect(runById('2').name).toBe(RUNS[1].name);
  });
  it('test mode is always run 1 (a deterministic course) unless the URL names another', () => {
    expect(pickRun(P('test=1'), 3)).toMatchObject({ id: 1, seed: 1, shape: 1, light: 'morning' });
    expect(pickRun(P('test=1&run=3'), 1)).toMatchObject({ id: 3, seed: 3, light: 'snowfall' });
  });
  it('?seed= and ?light= override the course and the light', () => {
    expect(pickRun(P('seed=7'))).toMatchObject({ seed: 7, shape: 1 }); expect(pickRun(P('seed=2'))).toMatchObject({ seed: 2, shape: 2 });
    expect(pickRun(P('light=golden')).light).toBe('golden'); expect(pickRun(P('light=fog')).light).toBe('morning');
  });
  it('selects the shape from the normalized seed and falls back to the selected run for an invalid override', () => {
    for (const [raw, seed, shape] of [['2.5', 2, 2], ['-10', 0, 1], ['0', 0, 1], ['', 3, 3], ['Infinity', 3, 3], ['nope', 3, 3]]) {
      const picked = pickRun(P(`run=3&seed=${raw}`));
      expect(picked).toMatchObject({ seed, shape });
    }
  });
  it('left and right step through the runs and wrap', () => {
    expect(nextRun(1, 1)).toBe(2); expect(nextRun(3, 1)).toBe(1); expect(nextRun(1, -1)).toBe(3);
  });
  it('reads a stored best and shrugs off a broken one', () => {
    expect(parseBest('{"score":1200,"time":61.5}')).toEqual({ score: 1200, time: 61.5, fastest: 61.5 });
    expect(parseBest('{"score":1200,"time":61.5,"fastest":58}')).toEqual({ score: 1200, time: 61.5, fastest: 58 });
    expect(parseBest('nope')).toBeNull(); expect(parseBest(null)).toBeNull(); expect(parseBest('{"score":"x"}')).toBeNull();
  });
});
