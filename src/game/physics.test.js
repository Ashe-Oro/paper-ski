import { describe, it, expect } from 'vitest';
import { generateCourse, centreX, railX, featureHeight, RAMP_FOLD, EDGE, HALF_W } from './course.js';
import { createSkier, stepSkier, boostSkier, cancelJump, airPoints, trickPoints, grabName, PHYS, GRAB_POINTS, kmh, AIR_SCALE, BIG_AIR_TIME } from './physics.js';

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
  it.each([false, true])('checks the approach to the piste edge and the slide along it (airborne: %s)', airborne => {
    for (const [d, x] of [[1.48, EDGE - 0.1], [2.05, EDGE]]) {
      const rock = { d, x, r: 0.035, tall: 1, kind: 'rock' };
      const track = { ...groomer, obstacleCells: new Map([[0, [rock]]]) }, s = createSkier(1, EDGE - 0.4);
      Object.assign(s, { speed: 40, heading: 0.55, steer: 1, airborne, air: airborne ? 0.5 : 0 });
      expect(stepSkier(s, { steer: 1 }, track, 0.05).find(e => e.type === 'crash')).toMatchObject({ obstacle: rock });
      expect(s.d).toBeCloseTo(d - rock.r, 10);
      expect(Math.abs(s.x - x)).toBeLessThanOrEqual(rock.r);
      if (x === EDGE) expect(s.x).toBe(EDGE);
    }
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
  it('coasting drops from the ramp lip while a timed Space pop adds big air', () => {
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
    expect(plain.land.airTime).toBeLessThan(0.9);
    expect(airPoints(plain.land.airTime, true, false)).toBe(0);
    expect(pop.land.popped).toBe(true);
    expect(pop.land.airTime).toBeGreaterThan(plain.land.airTime + 0.7);
    expect(pop.s.d).toBeGreaterThan(p.d + p.len + 15);
  });
  it('charges while Space is held and spends the charge on release at the lip', () => {
    const p = course.ramps[0], s = createSkier(p.d - 24, p.x); s.speed = 20;
    let release = false, charge, launch, land;
    for (let i = 0; i < 600 && !land; i++) {
      const atLip = s.d >= p.d + p.len - 2;
      const released = atLip && !release;
      if (released) { release = true; charge = s.jumpCharge; }
      const ev = stepSkier(s, { jump: i === 0, jumpHeld: !release, jumpReleased: released }, course, DT);
      if (!release) expect(s.airborne).toBe(false);
      if (ev.some(e => e.type === 'jump')) launch = s.vy;
      land = ev.find(e => e.type === 'land');
    }
    expect(charge).toBe(1); expect(launch).toBeGreaterThan(PHYS.rampPop + PHYS.chargePop);
    expect(land).toMatchObject({ ramp: true, popped: true, flips: 0, spins: 0, grabs: 0 });
    expect(s.jumpCharge).toBe(0);
  });
  it('losing a held jump without a release drops the charge and ignores a later stale release', () => {
    const s = createSkier(); run(s, { jump: true, jumpHeld: true }, 0.6, {}, groomer);
    expect(s.jumpCharge).toBe(1);
    expect(stepSkier(s, { jumpHeld: false }, groomer, DT)).toEqual([]);
    expect(s).toMatchObject({ airborne: false, charging: false, jumpCharge: 0 });
    expect(stepSkier(s, { jumpReleased: true }, groomer, DT)).toEqual([]);
  });
  it('cancelling an armed lip pop clears the launch and flip before reaching the edge', () => {
    const p = course.ramps[0], s = createSkier(p.d + p.len - 3, p.x); s.speed = 16;
    stepSkier(s, { jump: true, jumpHeld: true, flip: true }, course, DT);
    expect(s.lipRamp).toBe(p); expect(s.lipImpulse).toBeGreaterThan(PHYS.rampPop); expect(s.lipFlip).toBe(true);
    cancelJump(s);
    expect(s).toMatchObject({ lipRamp: null, lipImpulse: 0, lipFlip: false, charging: false, jumpCharge: 0 });
    const ev = run(s, { jumpReleased: true }, 2, {}, course);
    expect(ev.find(e => e.type === 'land')).toMatchObject({ popped: false, flips: 0 });
  });
  it('launches from the lip only when the skis reach it before leaving the ramp sideways', () => {
    const ramp = { kind: 'kicker', d: 7, len: 3, x: 0, w: 1, h: 3 };
    const track = { ...groomer, rampCells: undefined, ramps: [ramp] };
    for (const [x, reachesLip] of [[0.3, true], [0.45, false]]) {
      const s = createSkier(9.8, x);
      Object.assign(s, { ground: featureHeight(track, s.d, x), heading: 0.55, steer: 1, speed: 40 });
      stepSkier(s, { steer: 1, jump: true }, track, 1 / 30);
      expect(s.x).toBeGreaterThan(ramp.w / 2);
      expect(s).toMatchObject({ airborne: true, popped: reachesLip, offRamp: reachesLip, lipRamp: null });
    }
  });
  it('riding over moguls at tuck speed cannot throw a big jump or start a trick', () => {
    const m = { d: 31, x: 0, r: 2, h: 0.75 };
    const bumps = { ...groomer, mogulCells: new Map([[0, [m]], [1, [m]]]) };
    const s = createSkier(27, 0); s.speed = 38;
    let peak = 0; const events = [];
    for (let i = 0; i < 72; i++) {
      events.push(...stepSkier(s, { tuck: true }, bumps, DT));
      peak = Math.max(peak, s.ground + s.air);
    }
    expect(peak).toBeLessThanOrEqual(m.h + 0.01);
    expect(events.some(e => ['spin', 'flip', 'grab', 'grind'].includes(e.type))).toBe(false);
  });
  it('crashes into a tree, tumbles, recovers with a moment of grace', () => {
    const o = course.obstacles.find((q) => Math.abs(q.x - centreX(q.d)) < HALF_W - 3);
    const s = createSkier(o.d - 8, o.x); s.speed = 12;
    const ev = run(s, {}, 1.0, {});
    expect(ev.find((e) => e.type === 'crash')).toMatchObject({ cause: `${o.kind.toUpperCase()} HIT` });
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
  it('resolves an obstacle before touchdown, a bad landing first, or a ground hit on the ride out', () => {
    for (const [rockD, spinA, cause] of [[0.1, Math.PI / 2, 'ROCK HIT'], [1, Math.PI / 2, 'BAD LANDING'], [1, 0, 'ROCK HIT']]) {
      const rock = { d: rockD, r: 0.01, x: 0, tall: 1, kind: 'rock' };
      const track = { ...groomer, obstacleCells: new Map([[0, [rock]]]) }, s = createSkier(0, 0);
      Object.assign(s, { airborne: true, popped: true, air: 0.25, airTime: 2, vy: -50, speed: 40, spinA });
      const out = stepSkier(s, {}, track, 1 / 30);
      expect(out.find(e => e.type === 'crash')).toMatchObject({ cause });
      expect(out.some(e => e.type === 'land' || e.type === 'grind')).toBe(false);
      if (cause === 'ROCK HIT') {
        expect(s.d).toBeCloseTo(rockD - rock.r, 10);
        expect(s.airborne).toBe(rockD === 0.1);
      } else expect(s.d).toBeLessThan(rockD - rock.r);
    }
  });
  it('only sweeps the vulnerable part of a recovery tick', () => {
    for (const [d, hit] of [[0.08, false], [0.3, true]]) {
      const rock = { d, r: 0.02, x: 0, tall: 1, kind: 'rock' };
      const track = { ...groomer, obstacleCells: new Map([[0, [rock]]]) }, s = createSkier(0, 0);
      Object.assign(s, { speed: 48, invuln: DT / 2 });
      expect(stepSkier(s, {}, track, DT).some(e => e.type === 'crash')).toBe(hit);
    }
  });
  it('lands on the curved edge and hits a rock before reaching the next ramp at 120 Hz', () => {
    const edgeX = d => centreX(d) + EDGE;
    const ramp = { kind: 'kicker', d: 700.23, len: 0.12, x: edgeX(700.23), w: 4, h: 3.835 };
    const rock = { kind: 'rock', d: 700.17, x: edgeX(700.17), r: 0.02, tall: 1 };
    const track = { ...groomer, ramps: [ramp], rampCells: undefined, obstacleCells: new Map() };
    const approach = () => Object.assign(createSkier(700, edgeX(700) - 0.01),
      { airborne: true, air: 0.014, vy: -8, airTime: 1, speed: 48, heading: 0.55, steer: 1 });
    const path = [];
    expect(stepSkier(approach(), { steer: 1 }, track, DT, { path }).some(e => e.type === 'land')).toBe(true);
    expect(path[1].d).toBeCloseTo(700.018, 3);
    const touchdown = path.find(p => p.height === 0), end = path.at(-1);
    expect(touchdown.d).toBeCloseTo(700.071, 3);
    const entry = rock.d - rock.r;
    expect(end.height * (entry - touchdown.d) / (end.d - touchdown.d)).toBeCloseTo(1.006, 3);
    expect(rock.d + rock.r).toBeLessThan(ramp.d);

    track.obstacleCells.set(70, [rock]);
    const s = approach(), events = stepSkier(s, { steer: 1 }, track, DT);
    expect(events).toEqual([{ type: 'crash', cause: 'ROCK HIT', obstacle: rock }]);
    expect(s.d).toBeCloseTo(entry, 10);
    expect(s.x).toBeCloseTo(edgeX(entry), 10);
    expect(s.ground + s.air).toBe(0);
  });
  it('hits the top of a fence in the low spot between overlapping moguls after touchdown', () => {
    const bumps = [0.04, 0.36].map(d => ({ d, x: 0, h: 2, r: 0.27 }));
    const fence = { kind: 'net', d: 0.2, x: 0, w: 0.25, zig: -1 };
    const track = { ...groomer, mogulCells: new Map([[0, bumps]]), obstacleCells: new Map([[0, [fence]]]) };
    const s = Object.assign(createSkier(0, 0), { airborne: true, air: 0.02, ground: featureHeight(track, 0, 0),
      airTime: 1, vy: -50, speed: 48 });
    expect(stepSkier(s, {}, track, DT)).toEqual([{ type: 'crash', cause: 'FENCE HIT', obstacle: fence }]);
    const descent = bumps[0].r * Math.sqrt(1 - Math.sqrt(1.4 / bumps[0].h));
    expect(s.d).toBeCloseTo(bumps[0].d + descent, 10);
    expect(s.ground + s.air).toBeCloseTo(1.4, 10);
  });
  it.each([false, true])('leaves the raised side of a ramp above a rock on the curved piste edge (arriving airborne: %s)', airborne => {
    const x = centreX(700) + EDGE;
    const ramp = { kind: 'kicker', d: 697, len: 4, h: 3, w: 2, x: x - 0.99 };
    const rock = { kind: 'rock', d: 700.17, x: centreX(700.17) + EDGE, r: 0.02, tall: 1 };
    const afterExit = { ...rock, d: 700.21, x: centreX(700.21) + EDGE, tall: 2.12 };
    const track = { ...groomer, ramps: [ramp], rampCells: undefined, obstacleCells: new Map([[70, [rock, afterExit]]]) };
    const s = Object.assign(createSkier(700, x), { speed: 48, steer: 1, heading: 0.55, ground: featureHeight(track, 700, x),
      airborne, air: airborne ? 0.0008 : 0, vy: airborne ? -8 : 0, airTime: airborne ? 1 : 0 });
    const path = [], events = stepSkier(s, { steer: 1 }, track, DT, { path });
    expect(events.map(e => e.type)).toEqual(airborne ? ['land', 'jump'] : ['jump']);
    const side = path.find(p => p.departingRamp === ramp);
    expect(side.x).toBeCloseTo(ramp.x + ramp.w / 2, 10);
    expect(side.d).toBeCloseTo(700.169, 3);
    expect(path.at(-1).t).toBe(1);
    expect(s.x).toBeCloseTo(centreX(s.d) + EDGE, 10);
    expect(s.airborne).toBe(true);
    expect(s.air).toBeCloseTo(2.1273, 4);
  });
  it('flies off the first lip over lower snow and rides a second rising panel in the same tick', () => {
    const first = { kind: 'kicker', d: 0, len: 0.18, h: 1.1, x: 0, w: 3 };
    const second = { ...first, d: 0.08, len: 0.45, h: 2.2 };
    const rock = { kind: 'rock', d: 0.22, x: 0, r: 0.02, tall: 1 };
    const track = { ...groomer, ramps: [first, second], rampCells: undefined, obstacleCells: new Map([[0, [rock]]]) };
    const s = Object.assign(createSkier(0.03, 0), { speed: 48, airborne: true, popped: true, airTime: 0.5,
      air: 0.02, vy: -6, ground: featureHeight(track, 0.03, 0) });
    const path = [], events = stepSkier(s, {}, track, DT, { path });
    expect(events.map(e => e.type)).toEqual(['land', 'jump']);
    const lip = path.find(p => p.departingRamp === first);
    expect(lip.d).toBeCloseTo(first.d + first.len, 10);
    expect(lip.height).toBe(first.h);
    const recontact = path.find(p => p.d > lip.d);
    expect(recontact.d).toBeCloseTo(0.370, 3);
    expect(recontact.height).toBeCloseTo(featureHeight(track, recontact.d, 0), 8);
    expect(s.d).toBeCloseTo(0.430, 3);
    expect(s).toMatchObject({ airborne: false, air: 0, ground: featureHeight(track, s.d, 0) });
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
  it('releasing after a partial spin lands cleanly without completing a free 360', () => {
    const r = fly((s) => (s.airTime < 0.45 ? 1 : 0), {});
    expect(r.crash).toBeUndefined(); expect(r.land.spins).toBe(0);
  });
  it('does not credit a 347° rotation that reverses and unwinds', () => {
    const s = createSkier(), a = 347 * Math.PI / 180;
    Object.assign(s, { airborne: true, popped: true, air: 8, airTime: 0.8, spinA: a, spinProgress: a, speed: 18 });
    const ev = [];
    for (let i = 0; i < 300 && s.airborne; i++) {
      ev.push(...stepSkier(s, { steer: s.spinA > 0.17 ? -1 : 0 }, groomer, DT));
    }
    expect(ev.some(e => e.type === 'spin')).toBe(false);
    expect(ev.find(e => e.type === 'land')).toMatchObject({ spins: 0 });
  });
  it('counts only the driven spin before contact when a tick crosses a kicker fold', () => {
    const d = p.d + p.len * RAMP_FOLD.t - 0.125;
    const halfTickFrom360 = 2 * Math.PI - PHYS.spinRate * DT / 2;
    for (const [air, spins] of [[0.005, 0], [0.024, 1]]) {
      const s = createSkier(d, p.x);
      Object.assign(s, { ground: featureHeight(course, d, p.x), speed: 30, air, vy: 4, airborne: true,
        popped: true, airTime: 0.5, spinA: halfTickFrom360, spinProgress: halfTickFrom360, spinV: PHYS.spinRate });
      const events = stepSkier(s, { steer: 1 }, course, DT);
      expect(events.filter(e => e.type === 'spin')).toHaveLength(spins);
      expect(events.find(e => e.type === 'land')).toMatchObject({ spins });
    }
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
  it('explicit mute and tail grabs each count once a flight and pay on clean landing', () => {
    const flyWith = (keys) => {
      const s = createSkier(p.d - 12, p.x); s.speed = 18; const ev = []; let popped = false, done = false;
      for (let t = 0; t < 6 && !done; t += DT) {
        const jump = !popped && s.d >= p.d + p.len - 1.2; if (jump) popped = true;
        const out = stepSkier(s, { jump, ...(s.airborne ? keys(s) : {}) }, course, DT, {}); ev.push(...out);
        done = out.some((e) => e.type === 'land' || e.type === 'crash');
      }
      return { s, ev, land: ev.find((e) => e.type === 'land'), grabs: ev.filter((e) => e.type === 'grab') };
    };
    const mute = flyWith(() => ({ grab: true })), tail = flyWith(() => ({ grab: 'tail' })), none = flyWith(() => ({ tuck: true }));
    expect(mute.grabs.map((e) => e.kind)).toEqual(['mute']); expect(tail.grabs.map((e) => e.kind)).toEqual(['tail']); expect(none.grabs).toEqual([]);
    expect(mute.land.grabs).toBe(1); expect(none.land.grabs).toBe(0);
    const both = flyWith((s) => ({ steer: 1, grab: s.airTime < 0.5 ? 'mute' : 'tail' }));
    expect(both.grabs.map((e) => e.kind)).toEqual(['mute', 'tail']); expect(both.land.grabs).toBe(2); expect(both.land.spins).toBeGreaterThanOrEqual(1);
    // a tap is not a grab; letting go and grabbing again does not count twice
    const tap = flyWith((s) => ({ grab: s.airTime > 0.2 && s.airTime < 0.2 + PHYS.grabHold * 0.6 })); expect(tap.grabs).toEqual([]);
    const twice = flyWith((s) => ({ grab: s.airTime < 0.5 || (s.airTime > 0.7 && s.airTime < 1.2) })); expect(twice.land.grabs).toBe(1);
    // the skier lets go before touchdown, and it is all reset on the snow
    expect(mute.s.grab).toBe(''); expect(mute.s.grabs).toBe(0);
    expect(airPoints(1.8, true, true, 0, 1) - airPoints(1.8, true, true, 0, 0)).toBe(GRAB_POINTS);
    expect(grabName('mute')).toBe('MUTE GRAB!'); expect(grabName('tail')).toBe('TAIL GRAB!');
  });
  it('tucking never initiates a grab', () => {
    const s = createSkier(30); s.speed = 14;
    const ev = run(s, { jump: true, tuck: true }, 1.5, {});
    expect(ev.some((e) => e.type === 'grab')).toBe(false);
  });
  it('accepts Q with room for a full flip and ignores late Q without a wipeout', () => {
    for (const remaining of [0.92, 0.6, 0.45, 0.3, 0.15]) {
      const s = createSkier();
      Object.assign(s, { airborne: true, popped: true, airTime: 0.6, vy: -1, air: remaining + PHYS.gravity * remaining ** 2 / 2 });
      const events = [...stepSkier(s, { flip: true }, groomer, DT), ...run(s, {}, 1, {}, groomer)];
      expect(events.some(e => e.type === 'toolow')).toBe(remaining < PHYS.flipTime);
      expect(events.find(e => e.type === 'land')).toMatchObject({ flips: remaining > PHYS.flipTime ? 1 : 0 });
      expect(events.some(e => e.type === 'crash')).toBe(false);
    }
  });
  it('refuses late Q as a charged hop straightens onto the Morning Glory side kicker', () => {
    const s = createSkier(5620, 20);
    s.speed = 28;
    for (let i = 0; i < 65; i++) {
      stepSkier(s, { jump: i === 0, jumpHeld: true, tuck: true, steer: i >= 47 ? -1 : 0 }, course, DT);
    }
    stepSkier(s, { jumpReleased: true, tuck: true }, course, DT);
    for (let i = 0; i < 4; i++) stepSkier(s, { tuck: true }, course, DT);
    expect(Math.round(s.d)).toBe(5638);
    expect(s).toMatchObject({ airborne: true, popped: true });

    const plain = { ...s };
    const baseline = run(plain, { tuck: true }, 0.45, {}, course);
    const landing = baseline.find(e => e.type === 'land');
    expect(landing.airTime - s.airTime).toBeLessThan(PHYS.flipTime);
    expect(plain.ground).toBeGreaterThan(1);

    expect(stepSkier(s, { tuck: true, flip: true }, course, DT)).toContainEqual({ type: 'toolow' });
    expect(s.flipActive).toBe(false);
    const events = run(s, { tuck: true }, 0.45, {}, course);
    expect(events).toContainEqual(landing);
    expect(events.some(e => e.type === 'crash' || e.type === 'flip')).toBe(false);
  });
  it('checks a late Q against a rail deck only when the skier can catch it', () => {
    const rail = { x: 0, endX: 0, d: 0, len: 40, h: 5 };
    const terrain = { ...groomer, rails: [rail] };
    for (const above of [true, false]) {
      const s = createSkier(1, rail.x);
      Object.assign(s, { airborne: true, popped: true, airTime: 0.6, vy: -1, speed: 16, air: rail.h + (above ? 0.1 : -0.1) });
      const press = stepSkier(s, { flip: true }, terrain, DT);
      expect(press.some(e => e.type === 'toolow')).toBe(above);
      const events = run(s, {}, 1, {}, terrain);
      expect(events.find(e => e.type === 'land')).toMatchObject({ onRail: above, flips: above ? 0 : 1 });
      expect(events.some(e => e.type === 'crash')).toBe(false);
    }
  });
  it.each([
    { d: 5, h: 8.5, aligned: false },
    { d: 8, h: 8, aligned: true },
  ])('checks pitch on an early rail catch during a second flip (aligned: $aligned)', ({ d, h, aligned }) => {
    const rail = { x: 0, endX: 0, d, len: 40, h };
    const terrain = { ...groomer, rails: [rail] };
    const s = createSkier(0, rail.x);
    Object.assign(s, { airborne: true, popped: true, air: 9, airTime: 0.8, speed: 16, flips: 1, flipA: 2 * Math.PI });
    stepSkier(s, { flip: true }, terrain, DT);
    expect(s.flipActive).toBe(true);
    boostSkier(s, PHYS.turboKick);
    const events = run(s, {}, 0.65, {}, terrain);
    expect(events.some(e => e.type === 'flip')).toBe(false);
    if (aligned) {
      expect(events).toContainEqual({ type: 'toolow' });
      expect(events.find(e => e.type === 'land')).toMatchObject({ onRail: true, flips: 1, spins: 0 });
      expect(s.rail).toBe(rail);
    } else {
      expect(events.find(e => e.type === 'crash')).toMatchObject({ cause: 'BAD LANDING' });
      expect(events.some(e => e.type === 'grind' || e.type === 'land')).toBe(false);
      expect(s.rail).toBeNull();
    }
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
    // seconds of air are worth what the 1.41x longer v1.6 flight was: 0.71 s now pays what 1.0 s did
    expect(airPoints(0.2, false, true)).toBe(0);
    expect(airPoints(0.5, false, true)).toBe(3);
    expect(airPoints(0.71, true, false)).toBe(0);
    expect(airPoints(0.71, true, true)).toBe(250);
    expect(airPoints(0.71, true, true, 2)).toBe(250 + trickPoints(2));
  });
});

describe('park features and landing forgiveness', () => {
  const rail = { x: 0, endX: 2, d: 12, len: 40, h: 0.43, kind: 'origami' };
  const park = { ...groomer, rails: [rail] };

  it('surges from cruising speed on the first second of tuck', () => {
    const s = createSkier(); s.speed = 19;
    run(s, { tuck: true }, 1, {}, groomer);
    expect(s.speed).toBeGreaterThan(29);
  });

  it('riding a rail line on the snow without Space earns no grind', () => {
    const s = createSkier(5, rail.x); s.speed = 16;
    const events = run(s, { tuck: true }, 3, {}, park);
    expect(s.d).toBeGreaterThan(rail.d + rail.len);
    expect(events.some(e => e.type === 'grind' || e.type === 'railpop')).toBe(false);
  });

  it('jumping onto the deck mounts a sloped rail and flags a timed manual exit', () => {
    for (const timed of [false, true]) {
      const s = createSkier(5, rail.x); s.speed = 16;
      let mount, exit;
      for (let i = 0; i < 600 && !exit; i++) {
        const jump = i === 0 || (timed && s.rail && s.d >= rail.d + rail.len - 3);
        const out = stepSkier(s, { jump }, park, DT);
        mount ||= out.find(e => e.type === 'grind'); exit = out.find(e => e.type === 'railpop');
        if (s.rail && s.grindDistance > 5) {
          expect(s.x).toBeCloseTo(railX(rail, s.d), 2);
          expect(s.ground).toBeCloseTo(rail.h, 2);
        }
      }
      expect(mount).toMatchObject({ name: '50-50', rail });
      expect(exit).toMatchObject({ timed });
      expect(s.airborne).toBe(true); expect(s.rail).toBeNull();
    }
  });

  it('an early Space pop on a log leaves without a timed bonus or immediate re-catch', () => {
    const log = { ...rail, kind: 'log', len: 95 }, course = { ...park, rails: [log] };
    const s = createSkier(5, log.x); s.speed = 16;
    const approach = run(s, { jump: true }, 1, {}, course);
    expect(approach.find(e => e.type === 'grind')).toMatchObject({ name: 'LOG RIDE' });
    expect(stepSkier(s, { jump: true }, course, DT).find(e => e.type === 'railpop')).toMatchObject({ timed: false });
    const after = run(s, {}, 1.5, {}, course);
    expect(s.d).toBeLessThan(log.d + log.len); expect(s.airborne).toBe(false);
    expect(after.some((e) => e.type === 'grind')).toBe(false);
  });

  it('requires a descending crossing from above, deliberate takeoff and lateral alignment', () => {
    const cross = (x, air, vy, popped = true) => {
      const s = createSkier(13, x);
      Object.assign(s, { popped, airborne: true, airTime: 0.5, air, vy, speed: 12, spinA: Math.PI / 2 });
      return stepSkier(s, {}, park, DT).find(e => e.type === 'grind');
    };
    expect(cross(0.2, rail.h + 0.01, -2)).toMatchObject({ name: 'BOARDSLIDE' });
    expect(cross(0.2, rail.h + 0.01, -2, false)).toBeUndefined();
    // the catch band: within 1.5 m of the deck line at deck height (1.4-1.6 m by the v1.7.0 brief; 0.78 m in v1.6)
    expect(PHYS.railReach).toBeGreaterThanOrEqual(1.4); expect(PHYS.railReach).toBeLessThanOrEqual(1.6);
    const deckX = railX(rail, 13);
    expect(cross(deckX + 1.39, rail.h + 0.01, -2)).toMatchObject({ rail });
    expect(cross(deckX - 1.39, rail.h + 0.01, -2)).toMatchObject({ rail });
    expect(cross(deckX + 1.61, rail.h + 0.01, -2)).toBeUndefined();
    expect(cross(deckX - 1.61, rail.h + 0.01, -2)).toBeUndefined();
    expect(cross(0.2, rail.h - 0.01, 2)).toBeUndefined();
    expect(cross(0.2, rail.h - 0.01, -2)).toBeUndefined();
    expect(cross(0.2, 3.5, -2)).toBeUndefined();
  });

  it('checks the rail footprint at deck height even when the tick ends in another spatial cell', () => {
    const vy = -2, air = 1 + (PHYS.gravity * DT - vy) * DT / 4;
    for (const [start, caught] of [[0, true], [10, false]]) {
      const deck = { d: start, len: 10, x: 0, endX: 0, h: 1 };
      const terrain = { ...groomer, railCells: new Map([[start / 10, [deck]]]) };
      const s = createSkier(9.85, 0);
      Object.assign(s, { airborne: true, popped: true, airTime: 0.5, vy, air, speed: 40 });
      const events = stepSkier(s, {}, terrain, DT);
      expect(events.some(e => e.type === 'grind')).toBe(caught);
      expect(s.airborne).toBe(true);
      if (caught) {
        const landing = events.find(e => e.type === 'land');
        expect(landing.airTime).toBeCloseTo(0.5 + DT / 4, 10);
        expect(landing.d).toBeCloseTo(9.9333, 4);
        expect(events.find(e => e.type === 'railpop')).toMatchObject({ rail: deck, timed: false });
        expect(s.d).toBeGreaterThan(deck.d + deck.len);
        expect(s.air).toBe(deck.h);
      }
    }
  });

  it('uses lateral reach at deck height as the starting offset for a slanted rail', () => {
    const deck = { d: 9, len: 2, x: -1, endX: 1, h: 1 };
    const terrain = { ...groomer, rails: [deck] };
    const vy = -2, air = 1 + (PHYS.gravity * DT - vy) * DT / 4;
    for (const [x, caught] of [[1.6, false], [-0.8, true]]) {
      const s = createSkier(9.85, x);
      Object.assign(s, { airborne: true, popped: true, airTime: 0.5, vy, air, speed: 40 });
      const events = stepSkier(s, {}, terrain, DT);
      expect(events.some(e => e.type === 'grind')).toBe(caught);
      if (caught) expect(s.railOffset).toBeCloseTo(-0.7333, 4);
    }
  });

  it('measures rail reach on the curved edge at the instant the skis reach deck height', () => {
    const s = createSkier(700, centreX(700) + EDGE);
    const dt = 1 / 30, vy = -2;
    Object.assign(s, { airborne: true, popped: true, airTime: 0.5, air: 1 + (PHYS.gravity * dt - vy) * dt / 2,
      vy, heading: 0.55, steer: 1, speed: 40 });
    const pass = { ...s };
    stepSkier(pass, { steer: 1 }, groomer, dt);
    const crossingX = centreX((s.d + pass.d) / 2) + EDGE;
    const x = crossingX - PHYS.railReach + 1e-6;
    const deck = { d: 700, len: 3, x, endX: x, h: 1 };
    const events = stepSkier(s, { steer: 1 }, { ...groomer, rails: [deck] }, dt);
    expect(events.find(e => e.type === 'grind')).toMatchObject({ rail: deck });
    expect(s.railOffset).toBeCloseTo(crossingX - x, 10);
  });

  it('uses the earlier of a mid-step kicker intersection and a rail catch for alignment', () => {
    const ramp = { kind: 'kicker', d: 9.81, len: 0.1, x: 0, w: 3, h: 2 };
    for (const [h, railFirst] of [[1.1, false], [1.48, true]]) {
      const deck = { d: 9, len: 3, x: 0, endX: 0, h };
      const terrain = { ...groomer, rampCells: undefined, ramps: [ramp], rails: [deck] };
      const s = createSkier(9.8, 0);
      Object.assign(s, { airborne: true, popped: true, airTime: 0.5, vy: -60, air: 1.5, speed: 40, spinA: Math.PI / 2 });
      const events = stepSkier(s, {}, terrain, DT);
      if (railFirst) expect(events.find(e => e.type === 'grind')).toMatchObject({ rail: deck, name: 'BOARDSLIDE' });
      else {
        expect(events.find(e => e.type === 'crash')).toMatchObject({ cause: 'BAD LANDING' });
        expect(events.some(e => e.type === 'grind' || e.type === 'land')).toBe(false);
      }
    }
  });

  it('sweeps the first step of a hop before allowing a launch-time flip', () => {
    const ramp = { kind: 'kicker', d: 9.6, len: 0.1, x: 0, w: 2, h: 1 };
    const terrain = { ...groomer, rampCells: undefined, ramps: [ramp] };
    const s = createSkier(9, 0);
    s.speed = 45;
    const events = stepSkier(s, { jump: true, flip: true }, terrain, 1 / 30);
    expect(events).toContainEqual({ type: 'toolow' });
    expect(s).toMatchObject({ airborne: true, popped: false, offRamp: true, flipActive: false, flips: 0 });
    expect(s.d).toBeGreaterThan(ramp.d + ramp.len);
    expect(s.air).toBeGreaterThan(ramp.h);
  });
  it.each([
    ['on the ground', {}],
    ['at straight-ski touchdown', { airborne: true, air: 0.2, vy: -50, airTime: 4 }],
  ])('hitting a trackside net %s gives the fence hit caption', (_, approach) => {
    const fence = course.decor.find(o => o.kind === 'net');
    const s = createSkier(fence.d - 0.05, fence.x);
    Object.assign(s, { speed: 16 }, approach);
    const events = stepSkier(s, {}, course, DT);
    expect(events.find(e => e.type === 'crash')).toMatchObject({ cause: 'FENCE HIT', obstacle: fence });
    expect(events.some(e => e.type === 'land')).toBe(false);
  });

  it.each([false, true])('absorbs a straight landing off a 100 m drop (lip pop: %s)', jump => {
    const drop = { kind: 'drop', d: 20, x: 0, h: 100, len: 30, w: 8 };
    const terrain = { ...groomer, ramps: [drop], rampCells: undefined };
    const s = createSkier(drop.d + drop.len, drop.x);
    s.ground = drop.h; s.speed = 20;
    const events = stepSkier(s, { jump }, terrain, DT);
    let descentSpeed = 0;
    for (let i = 0; s.airborne && i < 8 / DT; i++) {
      descentSpeed = -s.vy;
      events.push(...stepSkier(s, {}, terrain, DT));
    }
    expect(descentSpeed).toBeGreaterThan(45);
    const landings = events.filter(e => e.type === 'land');
    expect(landings).toHaveLength(1);
    expect(landings[0]).toMatchObject({ ramp: true, popped: jump });
    expect(landings[0].airTime).toBeGreaterThan(3.5);
    expect(events.some(e => e.type === 'crash')).toBe(false);
    expect(s).toMatchObject({ air: 0, vy: 0, airborne: false, crashT: 0 });
    expect(s.speed).toBeGreaterThan(15);
  });

  it.each([[-4, 0.7], [-50, 4]])('lands forward or switch and bails broadside or inverted at vy = %i', (vy, airTime) => {
    const land = (spinA, flipA, flipActive = false) => {
      const s = createSkier();
      Object.assign(s, { air: 0.015, airborne: true, popped: true, airTime, vy, spinA, flipA, flipActive });
      return stepSkier(s, {}, groomer, DT);
    };
    for (const angle of [0, Math.PI / 4, Math.PI, Math.PI * 1.25]) {
      expect(land(angle, 0).some((e) => e.type === 'land')).toBe(true);
    }
    for (const events of [land(Math.PI / 2, 0), land(0, Math.PI), land(0, Math.PI, true)]) {
      expect(events.find(e => e.type === 'crash')).toMatchObject({ cause: 'BAD LANDING', wipeout: true });
      expect(events.some(e => e.type === 'land')).toBe(false);
    }
    expect(land(0, Math.PI * 1.85).find((e) => e.type === 'land').flips).toBe(0);
  });
  it('trims a released spin square only inside the landable angle, and only as fast as a spin turns', () => {
    const vy = -10, offAxis = (a) => Math.abs(a - Math.round(a / Math.PI) * Math.PI);
    // released 60 degrees short of switch with a quarter second to fall: trimmed to switch, lands, no spin credit
    const near = createSkier();
    Object.assign(near, { air: 4, vy, spinA: Math.PI - 1.05, airborne: true, popped: true, airTime: 0.5 });
    let trimmed = 0; const events = [];
    while (near.airborne) { const before = near.spinA; events.push(...stepSkier(near, {}, groomer, DT)); if (near.airborne) trimmed = Math.max(trimmed, near.spinA - before); }
    expect(trimmed).toBeGreaterThan(0); expect(trimmed).toBeLessThanOrEqual(PHYS.spinRate * DT + 1e-9);
    expect(events.find(e => e.type === 'land')).toMatchObject({ spins: 0 });
    expect(events.some(e => e.type === 'crash' || e.type === 'spin')).toBe(false);
    // released a hair outside the landable angle: never touched, however long the fall
    for (const air of [0.05, 4, 40]) {
      const s = createSkier(), spinA = Math.PI - PHYS.spinSafe - 0.01;
      Object.assign(s, { air, vy, spinA, airborne: true, popped: true, airTime: 0.5 });
      const out = [];
      while (s.airborne && !s.crashT) { out.push(...stepSkier(s, {}, groomer, DT)); if (s.airborne) expect(offAxis(s.spinA)).toBeCloseTo(PHYS.spinSafe + 0.01, 9); }
      expect(out.find(e => e.type === 'crash')).toMatchObject({ cause: 'BAD LANDING', wipeout: true });
      expect(out.some(e => e.type === 'land')).toBe(false);
    }
  });
  it('credits a flip only if the turn finishes before reaching the rail deck', () => {
    const deck = { x: 0, endX: 0, d: 0, len: 40, h: 5 };
    const terrain = { ...groomer, rails: [deck] };
    const vy = -2, turn = 2 * Math.PI;
    for (const fraction of [0.25, 0.75]) {
      const s = createSkier(1, deck.x);
      const air = deck.h + (PHYS.gravity * DT - vy) * DT * fraction;
      Object.assign(s, { air, vy, airborne: true, popped: true, airTime: 0.5,
        flipActive: true, flipA: turn - turn * DT / (2 * PHYS.flipTime) });
      const events = stepSkier(s, {}, terrain, DT);
      const flips = fraction < 0.5 ? 0 : 1;
      expect(events.filter(e => e.type === 'flip')).toHaveLength(flips);
      expect(events.find(e => e.type === 'land')).toMatchObject({ onRail: true, flips });
    }
  });
  it('checks flip tolerance even on hops too short to score airtime', () => {
    const vy = -2, airDt = DT / 2;
    const air = (PHYS.gravity * DT - vy) * airDt;
    for (const offset of [-0.001, 0.001]) {
      const s = createSkier();
      const flipA = PHYS.flipSafe + offset - 2 * Math.PI * airDt / PHYS.flipTime;
      Object.assign(s, { air, vy, airborne: true, popped: true, airTime: 0.05, flipActive: true, flipA });
      const events = stepSkier(s, {}, groomer, DT);
      expect(events.some(e => e.type === 'crash')).toBe(offset > 0);
      expect(events.some(e => e.type === 'land' || e.type === 'flip')).toBe(false);
    }
  });
});

describe('the landing rule (v1.7.0): aligned skis never crash, broadside skis always do', () => {
  const offAxis = (a) => Math.abs(a - Math.round(a / Math.PI) * Math.PI);
  /** Fall from `air` metres with the given state and inputs until the snow; returns the events and the angle at the last airborne step. */
  const fall = (state, input = {}, opts = {}) => {
    const s = Object.assign(createSkier(), { airborne: true, popped: true, airTime: 0.4 }, state), events = [];
    let last = s.spinA;
    for (let i = 0; i < 20 / DT && s.airborne && !s.crashT; i++) { last = s.spinA; events.push(...stepSkier(s, input, groomer, DT, opts)); }
    return { s, events, last, land: events.find(e => e.type === 'land'), crash: events.find(e => e.type === 'crash') };
  };
  it('straight (0 degrees) and switch (180 degrees) landings absorb any drop height and any impact speed', () => {
    for (const air of [0.3, 3, 30, 300, 1500]) for (const vy of [4, -5, -40, -120]) for (const speed of [0, 12, 38, PHYS.maxSpeed]) {
      for (const spinA of [0, Math.PI, -Math.PI, 2 * Math.PI, -3 * Math.PI]) for (const popped of [true, false]) {
        const r = fall({ air, vy, speed, spinA, popped });
        expect(r.crash, `air ${air} vy ${vy} speed ${speed} spin ${spinA}`).toBeUndefined();
        expect(r.land).toMatchObject({ spins: 0, flips: 0 });
        expect(r.s).toMatchObject({ airborne: false, air: 0, vy: 0, crashT: 0 });
      }
    }
  });
  it('a held tuck, brake, grab or a finished flip does not turn an aligned landing into a crash', () => {
    for (const input of [{ tuck: true }, { brake: true }, { grab: true }, { grab: 'tail' }]) {
      for (const spinA of [0, Math.PI]) expect(fall({ air: 200, vy: -60, speed: 45, spinA }, input).crash).toBeUndefined();
    }
    expect(fall({ air: 200, vy: -60, speed: 45, flips: 1, flipA: 2 * Math.PI }).crash).toBeUndefined();
  });
  it('skis left broadside (90 degrees) bail with BAD LANDING: the last trim never rescues them', () => {
    for (const air of [0.02, 0.5, 5, 50]) for (const spinA of [Math.PI / 2, -Math.PI / 2, 1.5 * Math.PI, Math.PI / 2 + 0.3, Math.PI / 2 - 0.3]) {
      const r = fall({ air, vy: -3, speed: 20, spinA });
      expect(r.crash, `air ${air} spin ${spinA}`).toMatchObject({ cause: 'BAD LANDING', wipeout: true, obstacle: null });
      expect(r.land).toBeUndefined();
      expect(offAxis(r.last)).toBeCloseTo(offAxis(spinA), 9);   // untouched all the way down
      expect(r.s.crashT).toBe(PHYS.crashTime);
    }
  });
  it('a spin held into the snow keeps turning and lands at the angle it has: clean when aligned, a bail when sideways', () => {
    const outcomes = { land: 0, crash: 0 };
    for (let air = 1; air <= 9; air += 0.25) for (const steer of [-1, 1]) {
      const r = fall({ air, vy: 0, speed: 20 }, { steer });
      // the spin was still being driven on the last airborne step (no squaring up near the snow)
      const final = offAxis(r.last + Math.sign(steer) * PHYS.spinRate * DT / 2), margin = PHYS.spinRate * DT;
      if (Math.abs(final - PHYS.spinSafe) < margin) continue;   // within one step of the line: either is right
      if (final > PHYS.spinSafe) { expect(r.crash, `air ${air}`).toMatchObject({ cause: 'BAD LANDING' }); expect(r.land).toBeUndefined(); outcomes.crash++; }
      else { expect(r.crash, `air ${air}`).toBeUndefined(); expect(r.land).toBeTruthy(); outcomes.land++; }
    }
    expect(outcomes.land).toBeGreaterThan(8); expect(outcomes.crash).toBeGreaterThan(8);
  });
  it('a tapped flat hop with the spin held ends just short of a full turn: it lands, with no 360', () => {
    const s = createSkier(30); s.speed = 14; let last = 0; const ev = [];
    for (let i = 0; i < 150 && (i === 0 || s.airborne); i++) { last = s.spinA; ev.push(...stepSkier(s, { jump: i === 0, steer: 1 }, groomer, DT, {})); }
    expect(last).toBeGreaterThan(Math.PI * 1.7); expect(last).toBeLessThan(2 * Math.PI);
    expect(ev.find(e => e.type === 'land')).toMatchObject({ spins: 0 });
    expect(ev.some(e => e.type === 'crash' || e.type === 'spin')).toBe(false);
  });
  it('the same hop with the key let go at a quarter turn stays broadside and bails', () => {
    const s = createSkier(30); s.speed = 14; const ev = [];
    for (let i = 0; i < 150 && (i === 0 || s.airborne) && !s.crashT; i++) ev.push(...stepSkier(s, { jump: i === 0, steer: s.spinA < Math.PI / 2 ? 1 : 0 }, groomer, DT, {}));
    expect(ev.find(e => e.type === 'crash')).toMatchObject({ cause: 'BAD LANDING' });
    expect(ev.some(e => e.type === 'land')).toBe(false);
  });
  it('an unfinished flip still bails on its tilt, and invincible review runs never do', () => {
    expect(fall({ air: 3, vy: -5, flipA: Math.PI }).crash).toMatchObject({ cause: 'BAD LANDING' });
    expect(fall({ air: 3, vy: -5, spinA: Math.PI / 2 }, {}, { invincible: true }).crash).toBeUndefined();
  });
});

describe('active grinding (v1.7.0)', () => {
  const rail = { x: 0, endX: 0, d: 6, len: 60, h: 0.43, kind: 'origami' }, log = { ...rail, kind: 'log' };
  const mount = (deck, spinA = 0, steer = 0) => {
    const terrain = { ...groomer, rails: [deck] }, s = createSkier(7, 0.4);
    Object.assign(s, { airborne: true, popped: true, airTime: 0.4, air: deck.h + 0.01, vy: -2, speed: 14, spinA });
    const events = stepSkier(s, { steer }, terrain, DT);
    expect(events.find(e => e.type === 'grind')).toMatchObject({ rail: deck });
    return { s, terrain };
  };
  const tap = (s, terrain, steer, seconds = 0.05) => {
    const events = run(s, { steer }, seconds, {}, terrain);
    events.push(...run(s, {}, 0.05, {}, terrain));
    return events.filter(e => e.type === 'railswitch');
  };
  it('a fresh Left / Right press on the rail switches the stance: 50-50 <-> BOARDSLIDE', () => {
    const { s, terrain } = mount(rail);
    expect(s).toMatchObject({ grindName: '50-50', railStance: 0, railSwitches: 0 });
    run(s, {}, 0.3, {}, terrain);
    expect(tap(s, terrain, 1)).toEqual([{ type: 'railswitch', rail, name: 'BOARDSLIDE', n: 1, dir: 1 }]);
    expect(s).toMatchObject({ grindName: 'BOARDSLIDE', railStance: 1, railFace: 1, rail });
    run(s, {}, 0.3, {}, terrain);
    expect(tap(s, terrain, -1)).toEqual([{ type: 'railswitch', rail, name: '50-50', n: 2, dir: -1 }]);
    expect(s).toMatchObject({ grindName: '50-50', railStance: 0, railSwitches: 2 });
  });
  it('holding a key is one switch, a key held from the flight in is none, and two switches need a gap', () => {
    const held = mount(rail, 0, 1);
    expect(run(held.s, { steer: 1 }, 1, {}, held.terrain).some(e => e.type === 'railswitch')).toBe(false);
    const { s, terrain } = mount(rail);
    expect(run(s, { steer: -1 }, 1, {}, terrain).filter(e => e.type === 'railswitch')).toHaveLength(1);
    // straight from Right to Left inside the gap: the second waits for switchGap
    const quick = mount(rail);
    run(quick.s, {}, 0.3, {}, quick.terrain);
    expect(stepSkier(quick.s, { steer: 1 }, quick.terrain, DT).filter(e => e.type === 'railswitch')).toHaveLength(1);
    expect(run(quick.s, { steer: -1 }, PHYS.switchGap - 0.05, {}, quick.terrain).some(e => e.type === 'railswitch')).toBe(false);
    expect(run(quick.s, { steer: -1 }, 0.1, {}, quick.terrain).filter(e => e.type === 'railswitch')).toHaveLength(1);
  });
  it('a sideways arrival starts in a boardslide, a log has its own names, and leaving the rail resets the stance', () => {
    expect(mount(rail, Math.PI / 2).s).toMatchObject({ grindName: 'BOARDSLIDE', railStance: 1 });
    const { s, terrain } = mount(log, Math.PI / 2);
    expect(s).toMatchObject({ grindName: 'LOG RIDE', railStance: 0 });
    run(s, {}, 0.3, {}, terrain);
    expect(tap(s, terrain, 1)[0]).toMatchObject({ name: 'LOG SLIDE' });
    expect(stepSkier(s, { jump: true }, terrain, DT).find(e => e.type === 'railpop')).toMatchObject({ name: 'LOG SLIDE' });
    expect(s).toMatchObject({ rail: null, railStance: 0, grindName: '' });
  });
  describe('rolling off the end of a rail without a pop', () => {
    const DECKS = { log: 0.34, origami: 0.43, fence: 0.5, bridge: 0.58 };
    /** Ride the last metres of a rail and off its end with `input` held all the way to the snow. */
    const rollOff = (deck, terrain, input, { speed = 16, stance = 0, from = 4 } = {}) => {
      const d = deck.d + deck.len - from, s = createSkier(d, railX(deck, d)), events = [];
      Object.assign(s, { rail: deck, ground: deck.h, speed, railStance: stance, grindName: stance ? 'BOARDSLIDE' : '50-50' });
      let maxSpin = 0, left = false;
      for (let i = 0; i < 6 / DT && !s.crashT && !(left && !s.airborne); i++) {
        events.push(...stepSkier(s, typeof input === 'function' ? input(s) : input, terrain, DT, {}));
        left ||= !s.rail; maxSpin = Math.max(maxSpin, Math.abs(s.spinA));
      }
      return { s, events, maxSpin, pop: events.find(e => e.type === 'railpop'), land: events.find(e => e.type === 'land'), crash: events.find(e => e.type === 'crash') };
    };
    const decks = Object.entries(DECKS).flatMap(([kind, h]) => [0, 3, -3].map(endX => ({ x: 0, endX, d: 6, len: 60, h, kind })));

    it('the deck heights under test are the ones the mountains use', () => {
      const used = new Map();
      for (const seed of [1, 2, 3]) for (const r of generateCourse(seed).rails) used.set(r.kind, r.h);
      expect(Object.fromEntries(used)).toEqual(DECKS);
    });
    it('with no key held it lands clean on every kind of rail', () => {
      for (const deck of decks) for (const tuck of [false, true]) {
        const r = rollOff(deck, { ...groomer, rails: [deck] }, { tuck });
        expect(r.pop, deck.kind).toMatchObject({ rail: deck, timed: false });
        expect(r.crash, deck.kind).toBeUndefined();
        expect(r.land, deck.kind).toMatchObject({ fromRail: true, popped: false, spins: 0 });
        expect(r.s).toMatchObject({ airborne: false, crashT: 0, rail: null });
      }
    });
    it('with Left / Right held it lands clean too, with the skis square: every rail, speed, stance and tuck', () => {
      for (const deck of decks) for (const steer of [-1, 1, -0.4, 0.4]) for (const tuck of [false, true]) for (const speed of [6, 16, 38, PHYS.maxSpeed]) for (const stance of [0, 1]) {
        const label = `${deck.kind} endX ${deck.endX} steer ${steer} tuck ${tuck} speed ${speed} stance ${stance}`;
        const r = rollOff(deck, { ...groomer, rails: [deck] }, { steer, tuck }, { speed, stance });
        expect(r.pop, label).toMatchObject({ timed: false });
        expect(r.crash, label).toBeUndefined();
        expect(r.land, label).toMatchObject({ fromRail: true, popped: false, spins: 0 });
        expect(r.maxSpin, label).toBe(0);
        expect(r.events.some(e => e.type === 'spin'), label).toBe(false);
      }
    });
    it('a key pressed in the air after the roll-off, or swapped on the way down, does not spin it either', () => {
      for (const deck of decks) for (const steer of [-1, 1]) {
        const terrain = { ...groomer, rails: [deck] };
        for (const input of [(s) => ({ steer: s.rail ? 0 : steer }), (s) => ({ steer: s.rail ? -steer : steer }), (s) => ({ steer: s.air > deck.h / 2 ? steer : -steer })]) {
          const r = rollOff(deck, terrain, input);
          expect(r.crash, deck.kind).toBeUndefined(); expect(r.land, deck.kind).toBeTruthy(); expect(r.maxSpin).toBe(0);
        }
      }
    });
    it('the held key aims the landing instead: the skier drifts to that side', () => {
      const deck = decks.find(r => r.kind === 'bridge' && r.endX === 0), terrain = { ...groomer, rails: [deck] };
      const x = (steer) => { const r = rollOff(deck, terrain, (s) => ({ steer: s.rail ? 0 : steer })); run(r.s, { steer }, 0.01, {}, terrain); return r.s.heading; };
      expect(x(1)).toBeGreaterThan(0.01); expect(x(-1)).toBeLessThan(-0.01); expect(x(0)).toBeCloseTo(0, 6);
    });
    it('no rail on the three mountains ends in a BAD LANDING when rolled off with a key held', () => {
      let rolled = 0;
      for (const seed of [1, 2, 3]) {
        const mountain = generateCourse(seed);
        for (const deck of mountain.rails) for (const steer of [-1, 0, 1]) for (const tuck of [false, true]) {
          const r = rollOff(deck, mountain, { steer, tuck }, { speed: tuck ? 38 : 19, from: Math.min(4, deck.len / 2) });
          expect(r.pop, `seed ${seed} rail at ${deck.d}`).toBeTruthy();
          if (r.crash) expect(r.crash.cause, `seed ${seed} ${deck.kind} at ${deck.d} steer ${steer} tuck ${tuck}`).not.toBe('BAD LANDING');
          rolled++;
        }
      }
      expect(rolled).toBeGreaterThan(60);
    });
    it('a POPPED rail exit still spins with the key, and still bails if the skis are left broadside', () => {
      for (const deck of decks) for (const steer of [-1, 1]) {
        const terrain = { ...groomer, rails: [deck] };
        const pop = (s) => !!s.rail && s.d >= deck.d + deck.len - 2;
        const held = rollOff(deck, terrain, (s) => ({ jump: pop(s), steer: s.rail ? 0 : steer }));
        expect(held.pop).toMatchObject({ timed: true });
        expect(held.maxSpin).toBeGreaterThan(Math.PI);
        const quarter = rollOff(deck, terrain, (s) => ({ jump: pop(s), steer: !s.rail && Math.abs(s.spinA) < Math.PI / 2 ? steer : 0 }));
        expect(quarter.crash, deck.kind).toMatchObject({ cause: 'BAD LANDING', wipeout: true });
        expect(quarter.land).toBeUndefined();
      }
    });
  });
  it('steering on the snow beside a rail, with no jump, never grinds or switches', () => {
    const terrain = { ...groomer, rails: [rail] }, s = createSkier(0, 0.2); s.speed = 16;
    const events = run(s, { steer: 1 }, 0.4, {}, terrain);
    events.push(...run(s, { steer: -1 }, 0.4, {}, terrain), ...run(s, { tuck: true }, 4, {}, terrain));
    expect(s.d).toBeGreaterThan(rail.d + rail.len);
    expect(events.some(e => ['grind', 'railswitch', 'railpop'].includes(e.type))).toBe(false);
  });
});

describe('jump height (v1.7.0: half of v1.6)', () => {
  const apex = (input, hold = 0) => {
    const s = createSkier(30, 0); s.speed = 16; let peak = 0, land = null;
    if (hold) { run(s, { jump: true, jumpHeld: true }, hold, {}, groomer); stepSkier(s, { jumpHeld: false, jumpReleased: true }, groomer, DT); }
    else stepSkier(s, input, groomer, DT);
    for (let i = 0; i < 400 && !land; i++) { peak = Math.max(peak, s.air); land = stepSkier(s, {}, groomer, DT).find(e => e.type === 'land'); }
    return { peak, airTime: land.airTime };
  };
  it('launch speeds are the v1.6 ones times sqrt(1/2)', () => {
    const v16 = { jump: 5.8, chargePop: 1.3, rampPop: 10.5, popSpeed: 0.04, popTurbo: 0.7, coastPop: 1.1, railPop: 5.8 };
    for (const [key, was] of Object.entries(v16)) expect(PHYS[key] / was, key).toBeCloseTo(AIR_SCALE, 2);
    expect(AIR_SCALE).toBeCloseTo(Math.sqrt(0.5), 12);
  });
  it('a tapped hop peaks at half the old 1.29 m and a full charge at half the old 1.94 m', () => {
    const tapped = apex({ jump: true }), charged = apex({}, 0.6);
    expect(tapped.peak).toBeGreaterThan(0.6); expect(tapped.peak).toBeLessThan(0.7);
    expect(charged.peak).toBeGreaterThan(0.9); expect(charged.peak).toBeLessThan(1.02);
    expect(tapped.airTime).toBeGreaterThan(0.58); expect(tapped.airTime).toBeLessThan(0.68);
  });
  it('trick timings shrink with the air: a tapped hop still fits a flip and a grab, and big air is still beyond a charged hop', () => {
    const tapped = apex({ jump: true }), charged = apex({}, 0.6);
    expect(PHYS.flipTime).toBeLessThan(tapped.airTime); expect(PHYS.flipTime / 0.62).toBeCloseTo(AIR_SCALE, 1);
    expect(PHYS.grabHold / 0.3).toBeCloseTo(AIR_SCALE, 1);
    expect(2 * Math.PI / PHYS.spinRate / 0.78).toBeCloseTo(AIR_SCALE, 1);
    expect(BIG_AIR_TIME).toBeGreaterThan(charged.airTime); expect(BIG_AIR_TIME / 1.5).toBeCloseTo(AIR_SCALE, 1);
    const flip = createSkier(30, 0); flip.speed = 16;
    const events = [...stepSkier(flip, { jump: true, flip: true }, groomer, DT), ...run(flip, { grab: true }, 1, {}, groomer)];
    expect(events.find(e => e.type === 'land')).toMatchObject({ flips: 1, grabs: 1 });
    expect(events.some(e => e.type === 'crash')).toBe(false);
  });
  it('every rail deck on the three mountains is below a tapped hop', () => {
    const tapped = apex({ jump: true });
    for (const seed of [1, 2, 3]) for (const rail of generateCourse(seed).rails) expect(rail.h).toBeLessThan(tapped.peak - 0.05);
  });
});
