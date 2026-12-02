import { describe, it, expect } from 'vitest';
import { generateCourse, centreX, railX, EDGE, HALF_W } from './course.js';
import { createSkier, stepSkier, airPoints, trickPoints, grabName, PHYS, GRAB_POINTS, kmh } from './physics.js';

const course = generateCourse(1);
const DT = 1 / 120;
const groomer = { ...course, ramps: [], rails: [], railCells: undefined, rampCells: new Map(), mogulCells: new Map(), obstacleCells: new Map() };
const run = (s, input, seconds, opts = { invincible: true }, terrain = course) => {
  const events = [];
  for (let t = 0; t < seconds; t += DT) { events.push(...stepSkier(s, { ...input, jump: input.jump && t === 0 }, terrain, DT, opts)); }
  return events;
};

describe('skier physics', () => {
  it('slides downhill and reaches a terminal speed', () => {
    const s = createSkier(20); run(s, {}, 12);
    expect(s.d).toBeGreaterThan(100);
    expect(s.speed).toBeGreaterThan(17.5); expect(s.speed).toBeLessThan(20);
  });
  it('cruises at 70–90 km/h, tucks past 160 and turbos past 195', () => {
    const a = createSkier(20), b = createSkier(20), c = createSkier(20);
    run(a, {}, 8, {}, groomer); run(b, { tuck: true }, 8, {}, groomer);
    expect(kmh(a.speed)).toBeGreaterThanOrEqual(70); expect(kmh(a.speed)).toBeLessThanOrEqual(90);
    expect(kmh(b.speed)).toBeGreaterThan(160); expect(kmh(b.speed)).toBeLessThan(175);
    run(c, { tuck: true }, 6, {}, groomer); c.turboT = PHYS.turboTime; c.speed += PHYS.turboKick; run(c, { tuck: true }, PHYS.turboTime - 0.05, {}, groomer);
    expect(kmh(c.speed)).toBeGreaterThan(195); expect(kmh(c.speed)).toBeLessThan(210);
    // and it gets there quickly: 60 km/h on the dial within 2.5 s of the start
    const d = createSkier(20); run(d, {}, 2.5); expect(kmh(d.speed)).toBeGreaterThan(60);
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
    expect(Number.isFinite(s.x + s.d + s.speed)).toBe(true); expect(s.speed).toBeLessThan(30);
  });
});

describe('big air and the spin trick', () => {
  const p = course.ramps[0];
  /** Ride the first ramp, pop it at the lip, steer with steerAt(s) while in the air. */
  const fly = (steerAt = () => 0, opts = { invincible: true }, speed = 18) => {
    const s = createSkier(p.d - 12, p.x); s.speed = speed; const ev = []; let popped = false, done = false;
    for (let t = 0; t < 6 && !done; t += DT) {
      const jump = !popped && s.d >= p.d + p.len - 1.2; if (jump) popped = true;
      const out = stepSkier(s, { jump, steer: s.airborne ? steerAt(s) : 0 }, course, DT, opts); ev.push(...out);
      done = out.some((e) => e.type === 'land' || e.type === 'crash');
    }
    return { s, ev, land: ev.find((e) => e.type === 'land'), crash: ev.find((e) => e.type === 'crash') };
  };
  it('a popped ramp jump hangs for 1.5-2.5 s and stays a sane height', () => {
    for (const v of [12, 18, 25]) {
      let peak = 0; const s = createSkier(p.d - 12, p.x); s.speed = v; let popped = false, land = null;
      for (let t = 0; t < 6 && !land; t += DT) {
        const jump = !popped && s.d >= p.d + p.len - 1.2; if (jump) popped = true;
        land = stepSkier(s, { jump }, course, DT, { invincible: true }).find((e) => e.type === 'land') || null; peak = Math.max(peak, s.air);
      }
      expect(land.airTime).toBeGreaterThan(1.5); expect(land.airTime).toBeLessThan(2.5);
      expect(peak).toBeGreaterThan(5); expect(peak).toBeLessThan(11);
    }
  });
  it('holding Left or Right in the air spins; a spin scores more than a plain jump', () => {
    const plain = fly(), right = fly(() => 1), left = fly(() => -1);
    expect(plain.land.spins).toBe(0);
    expect(right.land.spins).toBeGreaterThanOrEqual(1); expect(left.land.spins).toBe(right.land.spins);
    expect(right.ev.filter((e) => e.type === 'spin').map((e) => e.n)).toEqual(Array.from({ length: right.land.spins }, (_, i) => i + 1));
    const pts = (r) => airPoints(r.land.airTime, r.land.ramp, r.land.popped, r.land.spins);
    expect(pts(right)).toBeGreaterThan(pts(plain) + 200); expect(pts(left)).toBe(pts(right));
    expect(Math.abs(right.s.x - plain.s.x)).toBeLessThan(9);   // spinning barely steers
  });
  it('letting go finishes the turn: one tap of spin lands a clean 360', () => {
    const r = fly((s) => (s.airTime < 0.45 ? 1 : 0), {});
    expect(r.crash).toBeUndefined(); expect(r.land.spins).toBe(1);
  });
  it('holding all the way down still squares up for the landing (no unfair wipeout)', () => {
    for (const v of [10, 14, 18, 22, 26]) { const r = fly(() => 1, {}, v); expect(r.crash).toBeUndefined(); expect(r.land.spins).toBeGreaterThanOrEqual(1); }
  });
  it('a steer held through a flat hop spins and squares up for the landing', () => {
    const s = createSkier(30); s.speed = 14;
    const ev = run(s, { jump: true, steer: 1 }, 1.5, {});
    expect(ev.some((e) => e.type === 'crash')).toBe(false);
    expect(ev.find((e) => e.type === 'land').spins).toBe(1);
  });
  it('Space just after rolling off the lip still pops the jump', () => {
    const s = createSkier(p.d - 12, p.x); s.speed = 18; let late = false, land = null, lipAt = null;
    for (let t = 0; t < 6 && !land; t += DT) {
      const jump = !late && lipAt != null && s.airTime > 0.15; if (jump) late = true;
      const out = stepSkier(s, { jump }, course, DT, { invincible: true });
      if (out.some((e) => e.type === 'jump' && e.lip)) lipAt = s.d;
      land = out.find((e) => e.type === 'land') || null;
    }
    expect(late).toBe(true); expect(land.popped).toBe(true); expect(land.airTime).toBeGreaterThan(1.5);
  });
  it('grabs: hold Up for a mute grab, Down for a tail grab; each counts once a flight and pays on a clean landing', () => {
    const flyWith = (keys) => {
      const s = createSkier(p.d - 12, p.x); s.speed = 18; const ev = []; let popped = false, done = false;
      for (let t = 0; t < 6 && !done; t += DT) {
        const jump = !popped && s.d >= p.d + p.len - 1.2; if (jump) popped = true;
        const out = stepSkier(s, { jump, ...(s.airborne ? keys(s) : {}) }, course, DT, {}); ev.push(...out);
        done = out.some((e) => e.type === 'land' || e.type === 'crash');
      }
      return { s, ev, land: ev.find((e) => e.type === 'land'), grabs: ev.filter((e) => e.type === 'grab') };
    };
    const mute = flyWith(() => ({ tuck: true })), tail = flyWith(() => ({ brake: true })), none = flyWith(() => ({}));
    expect(mute.grabs.map((e) => e.kind)).toEqual(['mute']); expect(tail.grabs.map((e) => e.kind)).toEqual(['tail']); expect(none.grabs).toEqual([]);
    expect(mute.land.grabs).toBe(1); expect(none.land.grabs).toBe(0);
    // both in one flight, with a spin: Up for half a second, then Down
    const both = flyWith((s) => ({ steer: 1, tuck: s.airTime < 0.5, brake: s.airTime >= 0.5 && s.airTime < 1.0 }));
    expect(both.grabs.map((e) => e.kind)).toEqual(['mute', 'tail']); expect(both.land.grabs).toBe(2); expect(both.land.spins).toBeGreaterThanOrEqual(1);
    // a tap is not a grab; letting go and grabbing again does not count twice
    const tap = flyWith((s) => ({ tuck: s.airTime > 0.2 && s.airTime < 0.2 + PHYS.grabHold * 0.6 })); expect(tap.grabs).toEqual([]);
    const twice = flyWith((s) => ({ tuck: s.airTime < 0.5 || (s.airTime > 0.7 && s.airTime < 1.2) })); expect(twice.land.grabs).toBe(1);
    // the skier lets go before touchdown, and it is all reset on the snow
    expect(mute.s.grab).toBe(''); expect(mute.s.grabs).toBe(0);
    expect(airPoints(1.8, true, true, 0, 1) - airPoints(1.8, true, true, 0, 0)).toBe(GRAB_POINTS);
    expect(grabName('mute')).toBe('MUTE GRAB!'); expect(grabName('tail')).toBe('TAIL GRAB!');
  });
  it('Up alone keeps its original tuck shortcut on a flat hop', () => {
    const s = createSkier(30); s.speed = 14;
    const ev = run(s, { jump: true, tuck: true }, 1.5, {});
    expect(ev.some((e) => e.type === 'grab')).toBe(false);
  });
  it('the touch tail-grab control works on flat air and releases on landing', () => {
    const s = createSkier(); s.speed = 14;
    const ev = run(s, { jump: true, grab: 'tail' }, 1.0, {}, groomer);
    expect(ev.find((e) => e.type === 'grab')).toMatchObject({ kind: 'tail', n: 1 });
    expect(ev.find((e) => e.type === 'land')).toMatchObject({ grabs: 1, grabMask: 2 });
    expect(s.grab).toBe(''); expect(s.airborne).toBe(false); expect(s.rail).toBeNull();
  });
  it('trick points grow with every extra turn', () => {
    expect(trickPoints(0)).toBe(0); expect(trickPoints(1)).toBe(250); expect(trickPoints(2)).toBe(750); expect(trickPoints(3)).toBe(1500);
  });
});

describe('edge grip', () => {
  it('snapping from a hard carve one way to the other bites: an event and a short speed bleed', () => {
    const a = createSkier(40), b = createSkier(40); a.speed = b.speed = 16;
    run(a, { steer: 1 }, 0.9); run(b, { steer: 1 }, 0.9);
    const ev = run(a, { steer: -1 }, 0.7); const evB = run(b, { steer: 0 }, 0.7);
    const edge = ev.filter((e) => e.type === 'edge');
    expect(edge.length).toBe(1); expect(edge[0].dir).toBe(-1);
    expect(evB.some((e) => e.type === 'edge')).toBe(false);
    // a slow, lazy change of direction does not bite
    const c = createSkier(40); c.speed = 16; run(c, { steer: 1 }, 0.9); run(c, {}, 1.0);
    expect(run(c, { steer: -1 }, 0.9).some((e) => e.type === 'edge')).toBe(false);
  });
});

describe('air points', () => {
  it('needs real air, grows with time, ramps and pops pay more', () => {
    expect(airPoints(0.3, false, true)).toBe(0);
    expect(airPoints(0.7, false, true)).toBe(70);
    expect(airPoints(1.0, true, false)).toBe(150);
    expect(airPoints(1.0, true, true)).toBe(250);
    expect(airPoints(1.0, true, true, 2)).toBe(250 + trickPoints(2));
  });
});

describe('park features and landing forgiveness', () => {
  const rail = { x: 0, endX: 2, d: 12, len: 40, h: 0.85, kind: 'origami' };
  const park = { ...groomer, rails: [rail] };

  it('surges from cruising speed on the first second of tuck', () => {
    const s = createSkier(); s.speed = 19;
    run(s, { tuck: true }, 1, {}, groomer);
    expect(s.speed).toBeGreaterThan(29);
  });

  it('magnetizes a ride-in, settles onto the sloped rail and boosts off the end', () => {
    const s = createSkier(11.95, 2); s.speed = 16;
    const entry = stepSkier(s, {}, park, DT);
    expect(entry).toContainEqual({ type: 'grind', name: '50-50', rail });
    expect(s.x).toBeCloseTo(2); // the first step keeps the arrival position
    run(s, {}, 0.42, {}, park);
    expect(s.x).toBeCloseTo(railX(rail, s.d), 2);
    expect(s.ground).toBeCloseTo(rail.h, 2);
    let pop, before;
    for (let i = 0; i < 500 && !pop; i++) {
      before = s.speed; pop = stepSkier(s, {}, park, DT).find((e) => e.type === 'railpop');
    }
    expect(pop.distance).toBeGreaterThan(rail.len - 0.2);
    expect(s.speed - before).toBeGreaterThan(5); expect(s.boostT).toBeGreaterThan(0);
    expect(s.airborne).toBe(true); expect(s.rail).toBeNull();
  });

  it('Space pops a log early and it cannot immediately re-catch the skier', () => {
    const log = { ...rail, kind: 'log', len: 95 };
    const course = { ...park, rails: [log] }, s = createSkier(12, 0);
    s.speed = 15;
    expect(stepSkier(s, {}, course, DT)).toContainEqual({ type: 'grind', name: 'LOG RIDE', rail: log });
    const out = stepSkier(s, { jump: true }, course, DT);
    expect(out.find((e) => e.type === 'railpop')).toMatchObject({ boosted: true });
    expect(s.speed).toBeGreaterThan(20); expect(s.airborne).toBe(true);
    const after = run(s, {}, 1.5, {}, course);
    expect(s.d).toBeLessThan(log.d + log.len); expect(s.airborne).toBe(false);
    expect(after.some((e) => e.type === 'grind')).toBe(false);
  });

  it('catches a sideways descending skier even outside the deck and lets high fliers pass over', () => {
    const s = createSkier(13, 2.6);
    Object.assign(s, { airborne: true, airTime: 0.5, air: 3.5, vy: -2, speed: 12, spinA: Math.PI / 2 });
    expect(stepSkier(s, {}, park, DT)).toEqual([]);
    s.air = 1.17;
    const landed = stepSkier(s, {}, park, DT);
    expect(landed.find((e) => e.type === 'land')).toMatchObject({ onRail: true });
    expect(landed.find((e) => e.type === 'grind')).toMatchObject({ name: 'BOARDSLIDE' });
    expect(s.crashT).toBe(0);
  });

  it('lands forward or switch within a forgiving angle and bails broadside or inverted', () => {
    const land = (spinA, flipA) => {
      const s = createSkier();
      Object.assign(s, { air: 0.015, airborne: true, airTime: 0.7, vy: -4, spinA, flipA });
      return stepSkier(s, {}, groomer, DT);
    };
    for (const angle of [0, Math.PI / 4, Math.PI, Math.PI * 1.25]) {
      expect(land(angle, 0).some((e) => e.type === 'land')).toBe(true);
    }
    expect(land(Math.PI / 2, 0).some((e) => e.wipeout)).toBe(true);
    expect(land(0, Math.PI).some((e) => e.wipeout)).toBe(true);
    expect(land(0, Math.PI * 1.85).find((e) => e.type === 'land').flips).toBe(1);
  });
});
