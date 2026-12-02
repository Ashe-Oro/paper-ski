import { describe, it, expect } from 'vitest';
import { generateCourse, centreX, EDGE, HALF_W } from './course.js';
import { createSkier, stepSkier, airPoints, PHYS } from './physics.js';

const course = generateCourse(1);
const DT = 1 / 120;
const run = (s, input, seconds, opts = { invincible: true }) => {
  const events = [];
  for (let t = 0; t < seconds; t += DT) { events.push(...stepSkier(s, { ...input, jump: input.jump && t === 0 }, course, DT, opts)); }
  return events;
};

describe('skier physics', () => {
  it('slides downhill and reaches a terminal speed', () => {
    const s = createSkier(20); run(s, {}, 12);
    expect(s.d).toBeGreaterThan(100);
    expect(s.speed).toBeGreaterThan(14); expect(s.speed).toBeLessThan(19);
  });
  it('tuck is faster, snowplow is slower', () => {
    const a = createSkier(20), b = createSkier(20), c = createSkier(20);
    run(a, {}, 8); run(b, { tuck: true }, 8); run(c, { brake: true }, 8);
    expect(b.speed).toBeGreaterThan(a.speed + 3);
    expect(b.tuck).toBe(true);
    expect(c.speed).toBeLessThan(a.speed - 5); expect(c.brake).toBe(true);
    expect(c.speed).toBeGreaterThan(1);   // a crawl, never stuck
  });
  it('braking from speed sheds it quickly', () => {
    const s = createSkier(20); run(s, { tuck: true }, 6); const v = s.speed;
    run(s, { brake: true }, 1.5);
    expect(s.speed).toBeLessThan(v - 6);
  });
  it('steering right moves +x, left moves -x, and it straightens out', () => {
    const s = createSkier(40); s.speed = 12;
    const x0 = s.x; run(s, { steer: 1 }, 1.2);
    expect(s.steer).toBeGreaterThan(0.9); expect(s.heading).toBeGreaterThan(0.3); expect(s.x).toBeGreaterThan(x0 + 2);
    const x1 = s.x; run(s, { steer: -1 }, 1.4);
    expect(s.steer).toBeLessThan(-0.9); expect(s.x).toBeLessThan(x1);
    run(s, {}, 1.2);
    expect(Math.abs(s.heading)).toBeLessThan(0.02); expect(s.steer).toBe(0);
  });
  it('carving costs speed', () => {
    const a = createSkier(20), b = createSkier(20);
    run(a, {}, 6);
    for (let k = 0; k < 6; k++) run(b, { steer: k % 2 ? 1 : -1 }, 1);
    expect(b.speed).toBeLessThan(a.speed - 1);
  });
  it('stays inside the hard edge and is slowed by deep snow', () => {
    const s = createSkier(40); s.speed = 14; run(s, { steer: 1 }, 8);
    expect(Math.abs(s.x - centreX(s.d))).toBeLessThanOrEqual(EDGE + 1e-6);
    expect(Math.abs(s.x - centreX(s.d))).toBeGreaterThan(HALF_W);
    expect(s.speed).toBeLessThan(10);
  });
  it('Space jumps: airborne, then lands with an event', () => {
    const s = createSkier(30); s.speed = 12;
    const ev = run(s, { jump: true }, 0.2);
    expect(ev[0]).toMatchObject({ type: 'jump', ramp: false });
    expect(s.airborne).toBe(true); expect(s.air).toBeGreaterThan(0.3);
    const ev2 = run(s, {}, 1.2);
    expect(s.airborne).toBe(false);
    const land = ev2.find((e) => e.type === 'land');
    expect(land.airTime).toBeGreaterThan(0.5); expect(land.airTime).toBeLessThan(1.0);
  });
  it('a ramp throws the skier into the air; popping it with Space flies further', () => {
    const p = course.ramps[0];
    const fly = (jumpAt) => {
      const s = createSkier(p.d - 12, p.x); s.speed = 17; let land = null, popped = false;
      for (let t = 0; t < 5 && !land; t += DT) {
        const jump = jumpAt != null && !popped && s.d >= jumpAt; if (jump) popped = true;
        land = stepSkier(s, { jump }, course, DT, { invincible: true }).find((e) => e.type === 'land') || null;
      }
      return { land, s };
    };
    const plain = fly(null), pop = fly(p.d + p.len - 1.5);
    expect(plain.land.ramp).toBe(true); expect(plain.land.popped).toBe(false);
    expect(plain.land.airTime).toBeGreaterThan(0.6);
    expect(pop.land.popped).toBe(true);
    expect(pop.land.airTime).toBeGreaterThan(plain.land.airTime + 0.3);
    expect(pop.s.d).toBeGreaterThan(p.d + p.len + 15);
  });
  it('crashes into a tree, tumbles, recovers with a moment of grace', () => {
    const o = course.obstacles.find((q) => Math.abs(q.x - centreX(q.d)) < HALF_W - 3);
    const s = createSkier(o.d - 8, o.x); s.speed = 12;
    const ev = run(s, {}, 1.0, {});
    expect(ev.some((e) => e.type === 'crash')).toBe(true);
    expect(s.crashT).toBeGreaterThan(0); expect(s.speed).toBeLessThan(6);
    const ev2 = run(s, {}, PHYS.crashTime + 0.2, {});
    expect(ev2.some((e) => e.type === 'recover')).toBe(true);
    expect(s.crashT).toBe(0); expect(s.invuln).toBeGreaterThan(0); expect(s.speed).toBeGreaterThanOrEqual(PHYS.recoverSpeed - 1);
  });
  it('invincible ignores obstacles', () => {
    const o = course.obstacles.find((q) => Math.abs(q.x - centreX(q.d)) < HALF_W - 3);
    const s = createSkier(o.d - 8, o.x); s.speed = 12;
    expect(run(s, {}, 1.5, { invincible: true }).some((e) => e.type === 'crash')).toBe(false);
  });
  it('is stable with a coarse step', () => {
    const s = createSkier(20);
    for (let t = 0; t < 10; t += 1 / 30) stepSkier(s, { steer: Math.sin(t) }, course, 1 / 30, { invincible: true });
    expect(Number.isFinite(s.x + s.d + s.speed)).toBe(true); expect(s.speed).toBeLessThan(26);
  });
});

describe('air points', () => {
  it('needs real air, grows with time, ramps and pops pay more', () => {
    expect(airPoints(0.3, false, true)).toBe(0);
    expect(airPoints(0.7, false, true)).toBe(70);
    expect(airPoints(1.0, true, false)).toBe(150);
    expect(airPoints(1.0, true, true)).toBe(250);
  });
});
