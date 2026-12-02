import { describe, it, expect } from 'vitest';
import { burstShards } from './hud.js';
import { THEMES, themeFor } from './themes.js';
import { RUNS } from './game/runs.js';
import { contrast } from './callouts.js';

describe('the turbo starburst (it replaced a full-screen white flash)', () => {
  const shards = burstShards();
  const inCentre = (x, y) => x > 20 && x < 80 && y > 20 && y < 80;
  it('is a ring of shards on all four sides and in all four corners', () => {
    expect(shards.length).toBeGreaterThanOrEqual(20);
    const touches = (test) => shards.some((q) => q.pts.some(test));
    expect(touches(([, y]) => y === 0)).toBe(true); expect(touches(([, y]) => y === 100)).toBe(true);
    expect(touches(([x]) => x === 0)).toBe(true); expect(touches(([x]) => x === 100)).toBe(true);
    for (const [cx, cy] of [[0, 0], [100, 0], [0, 100], [100, 100]]) expect(shards.some((q) => q.pts.some(([x, y]) => x === cx && y === cy))).toBe(true);
  });
  it('never covers the middle 60 % of the frame: every point of every shard is in the outer fifth', () => {
    for (const q of shards) {
      const [a, b, c] = q.pts;
      for (let u = 0; u <= 1; u += 0.05) for (let v = 0; u + v <= 1 + 1e-9; v += 0.05) {
        const x = a[0] + (b[0] - a[0]) * u + (c[0] - a[0]) * v, y = a[1] + (b[1] - a[1]) * u + (c[1] - a[1]) * v;
        expect(inCentre(x, y), `${JSON.stringify(q.pts)} at ${x.toFixed(1)},${y.toFixed(1)}`).toBe(false);
      }
    }
  });
  it('every shard flies outward, far enough to leave the frame', () => {
    for (const q of shards) {
      const cx = (q.pts[0][0] + q.pts[1][0] + q.pts[2][0]) / 3 - 50, cy = (q.pts[0][1] + q.pts[1][1] + q.pts[2][1]) / 3 - 50;
      expect(q.dx * cx + q.dy * cy).toBeGreaterThan(0);
      const out = q.pts.every(([x, y]) => x + q.dx <= 0 || x + q.dx >= 100 || y + q.dy <= 0 || y + q.dy >= 100);
      expect(out, JSON.stringify(q)).toBe(true);
    }
  });
  it('is card, not light: white and yellow inks only, hard edges (no alpha)', () => {
    for (const q of shards) expect(q.ink).toMatch(/^#(ff|fe)[0-9a-f]{4}$/);
  });
});

describe('the light of each run', () => {
  it('every run has its theme, and the three skies are clearly different papers', () => {
    for (const r of RUNS) { const t = themeFor(r.light); expect(t).toBe(THEMES[r.light]); expect(t.ridges.length).toBe(4); expect(t.keyDir.length).toBe(3); expect(t.keyIntensity).toBeGreaterThan(1.5); }
    expect(contrast(THEMES.morning.sky, THEMES.golden.sky)).toBeGreaterThan(1.3);
    expect(contrast(THEMES.morning.sky, THEMES.snowfall.sky)).toBeGreaterThan(1.25);
    expect(themeFor('nope')).toBe(THEMES.morning);
  });
  it('only the snowfall run has paper flakes; golden hour has a low sun (long shadows)', () => {
    expect(THEMES.snowfall.flakes).toBeGreaterThan(100); expect(THEMES.morning.flakes).toBe(0); expect(THEMES.golden.flakes).toBe(0);
    const elev = (d) => Math.atan2(d[1], Math.hypot(d[0], d[2])) * 180 / Math.PI;
    expect(elev(THEMES.golden.keyDir)).toBeLessThan(35); expect(elev(THEMES.morning.keyDir)).toBeGreaterThan(40);
    expect(THEMES.golden.sun.y).toBeLessThan(THEMES.morning.sun.y); expect(THEMES.golden.sun.scale).toBeGreaterThan(1.3);
  });
});
