import { describe, it, expect } from 'vitest';
import { generateCourse, centreX, baseY, featureHeight, hitObstacle, nearMiss, nextGate, nextRamp, rampAt, railX, zoneAt, rampProfile, RAMP_FOLD, HALF_W, EDGE, GATE_HALF, SLOPE, POLE_CLEAR, SHAVE_GAP, NEAR_MISS } from './course.js';

describe('course generation', () => {
  const c = generateCourse(1);
  it('is deterministic for a seed', () => {
    const b = generateCourse(1);
    expect(b.gates).toEqual(c.gates); expect(b.obstacles.length).toBe(c.obstacles.length); expect(b.ramps).toEqual(c.ramps);
    expect(generateCourse(2).gates).not.toEqual(c.gates);
  });
  it.each([[1.5, 1], [-10, 0], [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER]])(
    'builds rails with valid kinds and heights for seed %s', (raw, expectedSeed) => {
      const run = generateCourse(raw);
      expect(run.seed).toBe(expectedSeed);
      for (const rail of run.rails) {
        expect(['origami', 'fence', 'log', 'bridge']).toContain(rail.kind);
        expect(Number.isFinite(rail.h)).toBe(true);
      }
      if (raw !== expectedSeed) expect(run.rails).toEqual(generateCourse(expectedSeed).rails);
    });
  it('has a sane length, gates, ramps and moguls', () => {
    expect(c.length).toBeGreaterThan(900);
    expect(c.gates.length).toBeGreaterThanOrEqual(14);
    expect(c.ramps.length).toBeGreaterThanOrEqual(3);
    expect(c.moguls.length).toBeGreaterThan(20);
  });
  it('quadruples the 1,680 m descent and clocks every zone boundary', () => {
    expect(c.length).toBe(4 * 1680);
    expect(c.zones.map((z) => z.id)).toEqual(['summit', 'forest', 'park', 'gorge', 'schuss']);
    expect(c.zones[0].d).toBe(0);
    expect(c.zones.at(-1).end).toBe(c.length);
    expect(c.checkpoints).toEqual(c.zones.slice(1));
    c.zones.forEach((z, i) => {
      if (i) expect(z.d).toBe(c.zones[i - 1].end);
      expect(zoneAt(z.d).id).toBe(z.id);
      expect(zoneAt(z.end - 0.01).id).toBe(z.id);
    });
  });
  it('offers both main and side lines, with the densest feature park mid-mountain', () => {
    for (const seed of [1, 2, 3]) {
      const run = generateCourse(seed), features = [...run.ramps, ...run.rails];
      const densities = run.zones.map((z) => {
        const local = features.filter((p) => p.d >= z.d && p.d < z.end);
        expect(local.filter((p) => p.line === 'main').length).toBeGreaterThanOrEqual(3);
        expect(local.filter((p) => p.line === 'side').length).toBeGreaterThanOrEqual(3);
        return local.length / (z.end - z.d);
      });
      expect(densities[2]).toBe(Math.max(...densities));
      expect(new Set(run.ramps.map((p) => p.kind))).toEqual(new Set(['kicker', 'hip', 'drop']));
      expect(new Set(run.rails.map((p) => p.kind))).toEqual(new Set(['origami', 'log', 'fence', 'bridge']));
      expect(run.ramps.length).toBeGreaterThan(30); expect(run.rails.length).toBeGreaterThan(30);
      expect(run.rails[0].d).toBeLessThan(70); expect(run.ramps[0].d).toBeLessThan(150);
    }
  });
  it('matches the pressed deck to the banked hip and the shallower ledge atop the cliff', () => {
    const hip = c.ramps.find((p) => p.kind === 'hip'), lip = hip.d + hip.len;
    expect(featureHeight(c, lip, hip.x + hip.side * hip.w * 0.45)).toBeGreaterThan(featureHeight(c, lip, hip.x - hip.side * hip.w * 0.45) + 1);
    const cliff = c.ramps.find((p) => p.kind === 'drop');
    expect(featureHeight(c, cliff.d + cliff.len - 0.02, cliff.x)).toBeCloseTo(cliff.h, 1);
    expect(featureHeight(c, cliff.d + cliff.len + 0.02, cliff.x)).toBe(0);
  });
  it('gates alternate colour, run in order and sit on the piste', () => {
    c.gates.forEach((g, i) => {
      if (i) { expect(g.d).toBeGreaterThan(c.gates[i - 1].d + 40); expect(g.color).not.toBe(c.gates[i - 1].color); }
      expect(Math.abs(g.x - centreX(g.d)) + g.half).toBeLessThan(HALF_W);
      expect(g.half).toBe(GATE_HALF);
    });
    expect(c.gates[0].d).toBeGreaterThan(60);
    expect(c.gates.at(-1).d).toBeLessThan(c.length - 30);
  });
  it('keeps the racing line and the landing zones clear of obstacles', () => {
    for (const o of c.obstacles) {
      const onPiste = Math.abs(o.x - centreX(o.d)) < HALF_W;
      if (!onPiste) continue;
      expect(Math.abs(o.x - c.lineX(o.d))).toBeGreaterThan(o.r + 2);
      for (const p of c.ramps) {
        if (o.d > p.d - 20 && o.d < p.d + p.len + 90) expect(Math.abs(o.x - p.x)).toBeGreaterThan(p.w / 2 + o.r + 1);
      }
      for (const rail of c.rails) {
        if (o.d > rail.d - 10 && o.d < rail.d + rail.len + 40) expect(Math.abs(o.x - railX(rail, o.d))).toBeGreaterThan(o.r + 2);
      }
      for (const g of c.gates) expect(Math.abs(o.d - g.d)).toBeGreaterThan(6);
    }
  });
  it('a skier on the racing line through every gate hits nothing', () => {
    for (let d = 0; d < c.length; d += 0.5) expect(hitObstacle(c, d, d + 0.5, c.lineX(d), 0)).toBeNull();
  });
  it('the racing line runs through every gate, straight over every main-line ramp, and is carvable', () => {
    for (const seed of [1, 2, 3, 4]) {
      const k = generateCourse(seed);
      for (const g of k.gates) expect(Math.abs(k.lineX(g.d) - g.x)).toBeLessThan(1e-6);
      for (const p of k.ramps.filter((p) => p.line === 'main')) for (const d of [p.d, p.d + p.len / 2, p.d + p.len, p.d + p.len + 30]) expect(Math.abs(k.lineX(d) - p.x)).toBeLessThan(1e-6);
      for (let d = 0; d < k.length; d += 1) expect(Math.abs(k.lineX(d + 1) - k.lineX(d))).toBeLessThan(0.55);   // well inside a full carve (tan 0.62 = 0.71)
    }
  });
  it('every standing pole (gates, pennants, lift, bunting, markers, nets) keeps 4 m off the racing line', () => {
    expect(POLE_CLEAR).toBeGreaterThanOrEqual(4);
    for (const seed of [1, 2, 3, 4]) {
      const k = generateCourse(seed);
      expect(k.poles.length).toBeGreaterThan(k.gates.length * 2 + 40);
      for (const kind of ['gate', 'pennant', 'rampflag', 'tower', 'bunting', 'post', 'net']) expect(k.poles.some((p) => p.kind === kind)).toBe(true);
      for (const p of k.poles) expect(Math.abs(p.x - k.lineX(p.d))).toBeGreaterThanOrEqual(POLE_CLEAR);
    }
  });
  it('close shaves: a pine or rock stands just beside the racing line between gates, with a partner to thread', () => {
    for (const seed of [1, 2, 3]) {
      const k = generateCourse(seed), near = k.obstacles.filter((o) => o.shave === 'near'), far = k.obstacles.filter((o) => o.shave === 'far');
      expect(near.length, `seed ${seed}`).toBeGreaterThanOrEqual(8); expect(far.length).toBeGreaterThanOrEqual(5);
      for (const o of near) {
        const gap = Math.abs(o.x - k.lineX(o.d)) - o.r;
        expect(gap).toBeCloseTo(SHAVE_GAP, 6); expect(gap).toBeGreaterThan(NEAR_MISS);             // on the line: safe, and no free shave
        expect(nearMiss(k, o.d - 0.2, o.d + 0.2, k.lineX(o.d), 0)).toBeNull();
        const lean = k.lineX(o.d) + Math.sign(o.x - k.lineX(o.d)) * 1.0;                              // lean in a metre: NEAR MISS
        expect(nearMiss(k, o.d - 0.2, o.d + 0.2, lean, 0)).toBe(o);
        for (const g of k.gates) expect(Math.abs(o.d - g.d)).toBeGreaterThan(20);                    // never in a gate's approach
        expect(o.d).toBeGreaterThan(k.gates[1].d);                                                   // the first two gates are a clean warm-up
      }
      for (const o of far) {
        const mate = near.find((n) => Math.abs(n.d - o.d) < 6 && Math.sign(n.x - k.lineX(n.d)) === Math.sign(o.x - k.lineX(o.d)));
        const clear = Math.abs(o.x - mate.x - (k.lineX(o.d) - k.lineX(mate.d))) - o.r - mate.r;
        expect(clear).toBeGreaterThanOrEqual(3.0 - 1e-6); expect(clear).toBeLessThanOrEqual(2 * NEAR_MISS);   // room to thread, and both sides count
        expect(o.d).toBeGreaterThan(mate.d + 2);                                                     // staggered: two shaves, one after the other
      }
    }
  });
  it('the first stretch is free for the start', () => {
    expect(c.obstacles.filter((o) => o.d < 60 && Math.abs(o.x - centreX(o.d)) < HALF_W)).toEqual([]);
  });
});

describe('terrain', () => {
  const c = generateCourse(1);
  it('the slope descends and banks rise beside the piste', () => {
    expect(baseY(200, centreX(200))).toBeLessThan(baseY(100, centreX(100)));
    expect(baseY(100, centreX(100)) - baseY(600, centreX(600))).toBeCloseTo(SLOPE * 500, -1);
    expect(baseY(300, centreX(300) + 60)).toBeGreaterThan(baseY(300, centreX(300)) + 5);
    expect(baseY(300, centreX(300) + HALF_W - 1)).toBeCloseTo(baseY(300, centreX(300)), 6);
  });
  it('the centre line starts straight and meanders within reason', () => {
    expect(centreX(0)).toBe(0); expect(centreX(20)).toBe(0);
    for (let d = 0; d < 1500; d += 7) expect(Math.abs(centreX(d))).toBeLessThan(10);
  });
  it('ramps rise to their lip and stop; plain snow is flat', () => {
    const p = c.ramps[0];
    expect(featureHeight(c, p.d + p.len * 0.5, p.x)).toBeCloseTo(p.h * rampProfile(0.5), 5);
    // a folded wedge: a gentle panel, then a steeper kicker after the fold
    expect(rampProfile(0)).toBe(0); expect(rampProfile(1)).toBe(1); expect(rampProfile(RAMP_FOLD.t)).toBeCloseTo(RAMP_FOLD.h, 9);
    expect((1 - RAMP_FOLD.h) / (1 - RAMP_FOLD.t)).toBeGreaterThan(RAMP_FOLD.h / RAMP_FOLD.t * 1.5);
    expect(featureHeight(c, p.d + p.len - 0.01, p.x)).toBeCloseTo(p.h, 1);
    expect(featureHeight(c, p.d + p.len + 0.2, p.x)).toBe(0);
    expect(featureHeight(c, p.d + 3, p.x + p.w)).toBe(0);
    expect(rampAt(c, p.d + 3, p.x)).toBe(p); expect(rampAt(c, p.d - 20, p.x)).toBeNull();
    expect(featureHeight(c, 30, 0)).toBe(0);
  });
  it('moguls are bumps', () => {
    const m = c.moguls[3];
    expect(featureHeight(c, m.d, m.x)).toBeGreaterThanOrEqual(m.h - 1e-9);
    expect(featureHeight(c, m.d, m.x)).toBeLessThan(1.2);
  });
});

describe('lookups', () => {
  const c = generateCourse(1);
  it('nextGate / nextRamp look ahead', () => {
    expect(nextGate(c, 0)).toBe(c.gates[0]);
    expect(nextGate(c, c.gates[0].d + 0.1)).toBe(c.gates[1]);
    expect(nextGate(c, c.length)).toBeNull();
    expect(nextRamp(c, 0)).toBe(c.ramps[0]);
    expect(nextRamp(c, c.length)).toBeNull();
  });
  it('hitObstacle finds a tree in the way, and clears it with enough air', () => {
    const o = c.obstacles.find((q) => q.kind === 'rock' && Math.abs(q.x - centreX(q.d)) < HALF_W);
    expect(hitObstacle(c, o.d - 0.3, o.d + 0.1, o.x, 0)).toBe(o);
    expect(hitObstacle(c, o.d - 0.3, o.d + 0.1, o.x, o.tall + 0.1)).toBeNull();
    expect(hitObstacle(c, o.d - 0.3, o.d + 0.1, o.x + o.r + 0.2, 0)).not.toBe(o);
  });
  it('the forest edge can be hit', () => {
    expect(c.obstacles.some((o) => Math.abs(o.x - centreX(o.d)) > HALF_W && Math.abs(o.x - centreX(o.d)) < EDGE + 2)).toBe(true);
  });
});
