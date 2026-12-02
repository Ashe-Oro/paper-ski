import { describe, it, expect } from 'vitest';
import { generateCourse, setCourseShape, centreX, cellOf, nextGate, featureHeight, railX, EDGE, FINISH_HALF, GATE_HALF, NEAR_MISS } from './course.js';
import { createGame, formatTime, finishBonus, comboMult, gradeFor, gradeInfo, gatesFor, trickLabel, RULES } from './game.js';
import { GRAB_POINTS, PHYS } from './physics.js';
import { runGradeRoute } from '../../scripts/grade-routes.mjs';

const course = generateCourse(1);
const DT = 1 / 120;
const gateCourse = { ...course, rails: [], ramps: [], railCells: undefined, rampCells: new Map(), mogulCells: new Map(), obstacleCells: new Map() };
const stepFor = (g, seconds, input = {}) => { const ev = []; for (let t = 0; t < seconds; t += DT) ev.push(...g.step(DT, input)); return ev; };
/** Steer toward a target x. */
const seek = (g, x) => ({ steer: Math.max(-1, Math.min(1, (x - g.skier.x) * 0.5 - g.skier.heading * 1.5)) });

describe('phases', () => {
  it('title -> countdown -> run', () => {
    const g = createGame(course);
    expect(g.phase).toBe('title');
    stepFor(g, 1); expect(g.skier.d).toBe(0);
    g.start(); expect(g.phase).toBe('countdown');
    const ev = stepFor(g, RULES.countdown + 0.1);
    expect(ev.filter((e) => e.type === 'count').map((e) => e.n)).toEqual([2, 1]);
    expect(ev.some((e) => e.type === 'go')).toBe(true);
    expect(g.phase).toBe('run');
    expect(g.time).toBeLessThan(0.2);
  });
  it('skipCountdown enters the run at once; teleport centres the skier', () => {
    const g = createGame(course); g.start(); g.skipCountdown();
    expect(g.phase).toBe('run');
    g.teleport(300);
    expect(g.skier.d).toBe(300); expect(g.skier.heading).toBe(0); expect(g.skier.speed).toBeGreaterThanOrEqual(8);
    expect(g.nearestGate()).toBeGreaterThan(300); expect(g.nearestRamp()).toBeGreaterThan(300);
    expect(g.gatesMissed).toBe(0);
    stepFor(g, 0.5); expect(g.gatesMissed).toBe(0);
  });
  it.each(['restart', 'title', 'teleport', 'crash'])('%s clears a pending lip launch through recovery', action => {
    const c = { ...course, obstacleCells: new Map() }, g = createGame(c), ramp = c.ramps[0];
    g.skipCountdown(); g.teleport(ramp.d + ramp.len - 3, ramp.x);
    g.step(DT, { jump: true, jumpHeld: true, flip: true });
    expect(g.skier.lipRamp).toBe(ramp);
    if (action === 'restart') g.start();
    if (action === 'title') g.toTitle();
    if (action === 'teleport') g.teleport(15);
    if (action === 'crash') {
      const tree = { d: g.skier.d + 0.02, x: g.skier.x, r: 0.8, tall: 8, kind: 'tree' };
      c.obstacleCells.set(cellOf(tree.d), [tree]);
      expect(g.step(DT).some(e => e.type === 'crash')).toBe(true);
      stepFor(g, PHYS.crashTime + DT, { jumpHeld: true });
      expect(g.phase).toBe('run');
    }
    expect(g.skier).toMatchObject({ lipRamp: null, lipFlip: false, lipImpulse: 0, charging: false, jumpCharge: 0 });
    expect(g.step(DT, { jumpReleased: true }).some(e => e.type === 'jump' && g.skier.popped)).toBe(false);
  });
});

const line = centreX(0);
const gate = (d, x = line) => ({ d, x, half: GATE_HALF, color: 'red' });
const practice = (overrides = {}, options = {}) => {
  const game = createGame({ ...gateCourse, gates: [], checkpoints: [], ...overrides }, options);
  game.skipCountdown();
  game.skier.speed = 16;
  return game;
};
const until = (g, predicate, input = () => ({}), limit = 8) => {
  const events = [];
  for (let i = 0; i < Math.ceil(limit / DT) && !predicate(g, events); i++) events.push(...g.step(DT, input(g)));
  expect(predicate(g, events)).toBeTruthy();
  return events;
};
const has = type => (_, events) => events.some(e => e.type === type);

describe('Morning Glory rock clearance', () => {
  function tuckedHop(d) {
    const g = createGame(course);
    g.skipCountdown(); g.teleport(d, -6.8122); g.skier.speed = 24;
    g.step(DT, { tuck: true, jump: true });
    return g;
  }
  const rock = course.obstacles.find(o => o.kind === 'rock' && Math.abs(o.d - 241.29844) < 0.001);

  it('hits the leading edge at 0.989 m on tick 27 of the 234.85 m hop', () => {
    const g = tuckedHop(234.85);
    for (let tick = 1; tick < 27; tick++) g.step(DT, { tuck: true });
    const impact = g.step(DT, { tuck: true });
    expect(impact.find(e => e.type === 'crash')).toMatchObject({ cause: 'ROCK HIT', obstacle: rock });
    expect(g.skier.d).toBeCloseTo(rock.d - rock.r, 10);
    expect(g.skier.air).toBeCloseTo(0.989, 3);
    expect(stepFor(g, 1, { tuck: true }).some(e => e.type === 'bank')).toBe(false);
    expect(g).toMatchObject({ score: 0, crashes: 1 });
  });

  it('clears the trailing edge at 1.001 m on the 225.94844 m hop and banks the landing', () => {
    const g = tuckedHop(225.94844);
    for (let tick = 1; tick < 80; tick++) g.step(DT, { tuck: true });
    const { d, air } = g.skier;
    expect(g.step(DT, { tuck: true }).some(e => e.type === 'crash')).toBe(false);
    const exit = (rock.d + rock.r - d) / (g.skier.d - d);
    expect(exit).toBeGreaterThan(0); expect(exit).toBeLessThan(1);
    expect(air + (g.skier.air - air) * exit).toBeCloseTo(1.001, 3);
    expect(g.skier.air).toBeCloseTo(0.990, 3);
    expect(until(g, has('land'), () => ({ tuck: true }))).toContainEqual({ type: 'bank', points: 4, base: 4, mult: 1 });
    expect(g).toMatchObject({ score: 4, crashes: 0 });
  });
});

describe.each([
  ['first kicker', course.ramps[0]], ['opening rail', course.rails[0]],
])('Morning Glory %s touchdown just before the end at 120 Hz', (_, support) => {
  const tip = support.d + support.len, x = support.x;
  const rail = support === course.rails[0];
  function approach({ obstacles = [], gates = [], length = course.length } = {}) {
    const g = practice({ ...course, gates, length, obstacleCells: new Map([[cellOf(tip), obstacles]]) });
    g.teleport(tip - 0.2, x);
    Object.assign(g.skier, { speed: 48, airborne: true, popped: true, airTime: 1, vy: -10, air: rail ? support.h + 0.007 : 0.02 });
    return g;
  }

  it('crosses a gate and hits a tree beyond the support before banking', () => {
    const tree = { d: tip + 0.10, x, r: 0.02, tall: 5, kind: 'tree' };
    const g = approach({ obstacles: [tree], gates: [gate(tip + 0.05, x), gate(tip + 0.15, x)] });
    const ev = g.step(DT);
    expect(ev.find(e => e.type === 'gate')).toMatchObject({ passed: true });
    expect(ev.at(-1)).toMatchObject({ type: 'crash', cause: 'TREE HIT', obstacle: tree });
    expect(g.skier.d).toBeCloseTo(tip + 0.08, 10);
    expect(g.skier.air).toBeGreaterThanOrEqual(support.h);
    expect(ev.some(e => ['bank', 'land', 'grind'].includes(e.type))).toBe(false);
    expect(g).toMatchObject({ score: 0, combo: 0, gatesPassed: 1, gateIndex: 1, phase: 'crashed' });
  });

  it('settles a missed gate in the remaining flight on the landing tick', () => {
    const g = approach({ gates: [gate(tip + 0.10, x + 10)] }), ev = g.step(DT);
    const landing = ev.find(e => e.type === 'land');
    expect(landing).toMatchObject({ onRail: rail, points: 0 });
    expect(landing.d).toBeCloseTo(tip - (rail ? 0.167 : 0.170), 3);
    expect(ev.find(e => e.type === 'gate')).toMatchObject({ passed: false });
    expect(ev.some(e => e.type === 'bank')).toBe(false);
    expect(g).toMatchObject({ gatesMissed: 1, score: 0, combo: 0 });
    expect(g.skier).toMatchObject({ airborne: true, rail: null, fromRail: rail });
    expect(g.skier.d).toBeCloseTo(tip + 0.200, 3);
  });

  it('credits a flip completed on approach at its flat-hop value', () => {
    const g = approach();
    Object.assign(g.skier, { flipActive: true, flipA: 2 * Math.PI - 0.001 });
    const ev = g.step(DT);
    expect(ev.find(e => e.type === 'flip')).toMatchObject({ points: 16 });
    expect(ev.find(e => e.type === 'land')).toMatchObject({ flips: 1, points: 20 });
    expect(g.skier).toMatchObject({ airborne: true, popped: false, fromRail: rail, offRamp: !rail });
  });

  it('sweeps the height of the skis against a fence beyond the support', () => {
    const fence = { kind: 'net', d: tip + 0.12, x, w: 0.08, zig: 1 };
    const g = approach({ obstacles: [fence] }), ev = g.step(DT);
    if (rail) {
      expect(ev.at(-1)).toMatchObject({ type: 'crash', obstacle: fence, cause: 'FENCE HIT' });
      expect(g.skier.d).toBeGreaterThan(tip);
      expect(g.skier.d).toBeLessThan(fence.d);
      expect(g.skier.air).toBe(support.h);
      expect(g.score).toBe(0);
    } else {
      expect(g.skier.d).toBeGreaterThan(fence.d + fence.w / 2);
      expect(g).toMatchObject({ crashes: 0, score: 4 });
    }
  });

  it('counts a near miss and finishes in the remaining flight before a later tree', () => {
    const shave = { d: tip + 0.04, x: x + 1, r: 0.02, tall: 5, kind: 'tree' };
    const tree = { ...shave, d: tip + 0.17, x };
    const g = approach({ obstacles: [shave, tree], length: tip + 0.1 });
    const ev = g.step(DT);
    expect(ev.find(e => e.type === 'land')).toMatchObject({ onRail: rail, points: 4 });
    expect(ev.some(e => e.type === 'railpop')).toBe(rail);
    expect(ev.find(e => e.type === 'nearmiss')).toMatchObject({ obstacle: shave });
    expect(ev.at(-1).type).toBe('finish');
    expect(g.skier.d).toBe(g.course.length);
    expect(g.skier.air).toBeCloseTo(support.h + (rail ? 0 : PHYS.coastPop * 0.1 / g.skier.speed), 10);
    expect(g).toMatchObject({ phase: 'finished', crashes: 0, nearMisses: 1 });
  });
});

describe('automatic exit from Morning Glory rail 3 at 120 Hz', () => {
  const rail = course.rails[3], tip = rail.d + rail.len;
  function grind(gates, obstacles = []) {
    const g = practice({ ...course, gates, obstacleCells: new Map([[cellOf(tip), obstacles]]) });
    g.teleport(tip - 0.2, railX(rail, tip - 0.2));
    Object.assign(g.skier, { speed: 48, ground: rail.h, rail, grindName: '50-50', grindDistance: 4 });
    return g;
  }
  it('hits the tree where the slanted deck enters its footprint before the tip', () => {
    const entry = tip - 0.02;
    const tree = { d: entry, x: railX(rail, entry) + 0.05, r: 0.05, tall: 5, kind: 'tree' };
    const g = grind([], [tree]), ev = g.step(DT);
    expect(ev.find(e => e.type === 'crash')).toMatchObject({ cause: 'TREE HIT', obstacle: tree });
    expect(ev.some(e => e.type === 'railpop')).toBe(false);
    expect(g.skier.d).toBeCloseTo(472.365, 3);
    expect(g.skier.x).toBeCloseTo(railX(rail, entry), 10);
  });
  it('passes narrow gates on the deck, at the tip, and along the exit heading', () => {
    const slope = (rail.endX - rail.x) / rail.len;
    const gates = [-0.02, 0, 0.12].map(offset => ({ d: tip + offset, x: rail.endX + offset * slope, half: 1e-7 }));
    const g = grind(gates), ev = g.step(DT);
    expect(ev.find(e => e.type === 'railpop')).toMatchObject({ rail, timed: false });
    expect(g).toMatchObject({ gatesPassed: 3, gatesMissed: 0 });
    expect(g.skier).toMatchObject({ airborne: true, rail: null, fromRail: true });
    expect(g.skier.x).toBeCloseTo(rail.endX + slope * (g.skier.d - tip), 10);
  });
  it('carries a mid-step catch offset from deck-height contact through the tip and into flight', () => {
    const start = tip - 0.2, speed = 48, vy = -10, offset = 0.3;
    const travel = (speed + (PHYS.pull * PHYS.airPull - PHYS.airDrag * speed) * DT) * DT;
    const contact = start + travel / 4, slope = (rail.endX - rail.x) / rail.len;
    const gateD = tip + 0.12;
    const g = grind([{ d: gateD, x: rail.endX + offset + slope * (gateD - tip), half: 1e-7 }]);
    g.teleport(start, railX(rail, contact) + offset);
    Object.assign(g.skier, { speed, vy, airborne: true, airTime: 1, popped: true, air: rail.h + (PHYS.gravity * DT - vy) * DT / 4 });
    const ev = g.step(DT);
    expect(ev.find(e => e.type === 'land')).toMatchObject({ onRail: true });
    expect(ev.find(e => e.type === 'grind')).toMatchObject({ rail });
    expect(ev.find(e => e.type === 'railpop').distance).toBeCloseTo(tip - contact, 10);
    expect(g).toMatchObject({ gatesPassed: 1, gatesMissed: 0, grinds: 1 });
    expect(g.skier.x).toBeCloseTo(rail.endX + offset + slope * (g.skier.d - tip), 10);
  });
});

describe('tree clearance along the curved left edge at 120 Hz', () => {
  it.each([
    { run: 'Morning Glory', seed: 1, d: 2864.878030624, x: -22.010467997, speed: 41.585623, tick: 238, treeD: 2945.533, hit: false },
    { run: 'Golden Gulch', seed: 2, d: 2047.672974783, x: -22.105430803, speed: 38.919300, tick: 236, treeD: 2122.326, hit: true },
  ])('$run resolves the tree on tick $tick (hit: $hit)', ({ seed, d, x, speed, tick, treeD, hit }) => {
    try {
      setCourseShape(seed);
      const c = generateCourse(seed), g = createGame(c);
      const tree = c.obstacles.find(o => o.kind === 'tree' && Math.abs(o.d - treeD) < 0.001);
      g.skipCountdown(); g.teleport(d, x);
      Object.assign(g.skier, { speed, heading: -0.54, steer: -1, charging: true, jumpCharge: 1 });
      for (let i = 0; i < tick; i++) g.step(DT, { steer: -1, tuck: true, jumpReleased: i === 0 });
      expect(g.crashes).toBe(0);
      expect(g.skier.air).toBeGreaterThan(tree.tall);
      const events = g.step(DT, { steer: -1, tuck: true });
      expect(g.crashes).toBe(hit ? 1 : 0);
      expect(g.skier.x).toBeCloseTo(centreX(g.skier.d) - EDGE, 10);
      if (hit) {
        expect(events.find(e => e.type === 'crash')).toMatchObject({ cause: 'TREE HIT', obstacle: tree });
        expect(g.skier.air).toBeCloseTo(tree.tall, 9);
        expect(g.skier.x - tree.x).toBeLessThan(tree.r);
      } else {
        expect(g.skier.air).toBeLessThan(tree.tall);
        expect(g.skier.x - tree.x).toBeGreaterThan(tree.r);
      }
    } finally { setCourseShape(1); }
  });
});

it('wipes out on the Morning Glory kicker when the spin is still outside switch tolerance at contact', () => {
  const g = createGame(course);
  g.skipCountdown();
  g.teleport(301.10, course.ramps[1].x);
  g.skier.speed = 30;
  expect(g.step(DT, { tuck: true, jump: true })).toContainEqual({ type: 'jump', ramp: false });
  const events = until(g, g => !g.skier.airborne, () => ({ tuck: true, steer: 1 }));
  expect(events.find(e => e.type === 'crash')).toMatchObject({ cause: 'BAD LANDING', wipeout: true });
  expect(events.some(e => ['land', 'spin', 'bank'].includes(e.type))).toBe(false);
  expect(g).toMatchObject({ crashes: 1, score: 0, spins: 0, bestSkillBank: 0 });
});

describe('flip and turbo timing', () => {
  function firstKickerHop() {
    const g = createGame(course);
    g.skipCountdown(); g.teleport(126.49, course.ramps[0].x); g.skier.speed = 4.10;
    return g;
  }

  it('refuses Q on tick 32 of the 126.49 m Morning Glory hop and lands on the lip', () => {
    const g = firstKickerHop(), events = [];
    for (let tick = 0; tick <= 84; tick++) {
      const out = g.step(DT, { tuck: true, jump: tick === 0, flip: tick === 32 });
      if (tick === 32) expect(out).toContainEqual({ type: 'toolow' });
      if (tick < 84) expect(g.skier.airborne).toBe(true);
      events.push(...out);
    }
    const landing = events.find(e => e.type === 'land');
    expect(landing.d).toBeCloseTo(129.968943, 6);
    expect(g.skier.d).toBeCloseTo(130.002082, 6);
    expect(g.skier.airborne).toBe(true);
    expect(landing).toMatchObject({ flips: 0, trick: 0, points: 3 });
    expect(g).toMatchObject({ crashes: 0, flips: 0, bestSkillBank: 0, score: 3 });
  });

  it('checks a committed flip at 253° on the same lip crossing, before it can advance over lower snow', () => {
    const g = firstKickerHop();
    for (let tick = 0; tick < 84; tick++) g.step(DT, { tuck: true, jump: tick === 0 });
    // Replay the live attitude produced by the original accepted Q, independently of the forecast.
    const rate = 2 * Math.PI / PHYS.flipTime, pitch = (84 - 32) * DT * rate;
    const before = g.skier.airTime;
    Object.assign(g.skier, { flipActive: true, flipA: pitch });
    const events = g.step(DT, { tuck: true });
    expect(g.skier.d).toBeCloseTo(129.968943, 6);
    expect((pitch + rate * (g.skier.airTime - before)) * 180 / Math.PI).toBeCloseTo(253, 0);
    expect(events.find(e => e.type === 'crash')).toMatchObject({ cause: 'BAD LANDING' });
    expect(events.some(e => ['land', 'flip', 'bank'].includes(e.type))).toBe(false);
    expect(g).toMatchObject({ crashes: 1, flips: 0, bestSkillBank: 0, score: 0 });
  });

  function straightHop(course, { flipTick, turboTick, approach = 10, offsetX = 0, speed = 20 }) {
    const ramp = course.ramps.find(r => r.d > 1000 && r.line === 'side');
    const g = createGame(course);
    g.skipCountdown();
    g.teleport(ramp.d - approach, ramp.x + offsetX);
    g.skier.speed = speed;
    g.turbo = 1;
    const events = [];
    let committed = false, qDistance, touchdownPitch;
    for (let tick = 0; tick < 240; tick++) {
      const flip = tick === flipTick;
      if (flip) qDistance = g.skier.d;
      const { d, ground, air, vy, airTime, flipA, flipActive } = g.skier;
      events.push(...g.step(DT, { tuck: true, jump: tick === 0, flip, turbo: tick === turboTick }));
      if (flip) committed = g.skier.flipActive;
      if (!g.skier.airborne || g.crashes) {
        const airDt = g.skier.airTime - airTime;
        // A crash stops at contact. A clean landing rides out the rest of the tick.
        const contactD = g.crashes ? g.skier.d : d + (g.skier.d - d) * airDt / DT;
        expect(ground + air + (vy - PHYS.gravity * DT) * airDt).toBeCloseTo(featureHeight(course, contactD, g.skier.x), 8);
        const turn = 2 * Math.PI;
        touchdownPitch = flipActive ? Math.min(turn, flipA + turn * airDt / PHYS.flipTime) : flipA;
        break;
      }
    }
    return { g, events, committed, qDistance, touchdownPitch, land: events.find(e => e.type === 'land') };
  }

  it('lands an unfinished Morning Glory flip without credit when the pitch is within tolerance', () => {
    const plainFlip = straightHop(course, { flipTick: 6 });
    expect(plainFlip.qDistance).toBeCloseTo(1239.93, 2);
    expect(plainFlip.land).toMatchObject({ flips: 1 });

    const shifted = straightHop(course, { flipTick: 6, turboTick: 20 });
    const turboOnly = straightHop(course, { turboTick: 20 });
    expect(shifted.committed).toBe(true);
    expect(shifted.touchdownPitch * 180 / Math.PI).toBeCloseTo(306, 0);
    expect(shifted.g).toMatchObject({ crashes: 0, turbos: 1, flips: 0, spins: 0, bestSkillBank: 0 });
    expect(shifted.events.filter(e => ['toolow', 'flip', 'spin'].includes(e.type))).toEqual([{ type: 'toolow' }]);
    expect(shifted.land).toEqual(turboOnly.land);
    expect(shifted.land.airTime).toBeLessThan(plainFlip.land.airTime);
  });

  it('wipes out when the Morning Glory hop from 1,242.93 m enters its last tick at 271 degrees', () => {
    const { g, events, committed, touchdownPitch, land } = straightHop(course, { approach: 6, speed: 15, flipTick: 3, turboTick: 4 });
    expect(committed).toBe(true);
    expect(touchdownPitch * 180 / Math.PI).toBeCloseTo(275, 0);
    expect(events.find(e => e.type === 'crash')).toMatchObject({ cause: 'BAD LANDING', wipeout: true });
    expect(land).toBeUndefined();
    expect(events.some(e => e.type === 'flip' || e.type === 'bank')).toBe(false);
    expect(g).toMatchObject({ score: 0, flips: 0, bestTrick: null, bestSkillBank: 0 });
  });

  it.each([
    [1, { approach: 10, speed: 20 }],
    [2, { approach: 12, offsetX: 1, speed: 26 }],
    [3, { approach: 10, speed: 20 }],
  ])('uses touchdown pitch across Q and Shift offsets on mountain %i', (seed, approach) => {
    try {
      setCourseShape(seed);
      const terrain = generateCourse(seed), outcomes = new Set();
      for (let flipTick = 0; flipTick <= 20; flipTick++) {
        for (let turboTick = 0; turboTick <= 72; turboTick++) {
          const { g, land, committed, touchdownPitch, events } = straightHop(terrain, { ...approach, flipTick, turboTick });
          const timing = `Q tick ${flipTick}, Shift tick ${turboTick}`;
          expect(g.turbos, timing).toBe(1);
          if (Math.acos(Math.cos(touchdownPitch)) > PHYS.flipSafe) {
            expect(events.find(e => e.type === 'crash'), timing).toMatchObject({ cause: 'BAD LANDING' });
            expect(land, timing).toBeUndefined();
            expect(g.bestSkillBank, timing).toBe(0);
            outcomes.add('wipeout');
          } else {
            expect(g.crashes, timing).toBe(0);
            expect(land, timing).toMatchObject({ popped: true, spins: 0, flips: touchdownPitch >= 2 * Math.PI ? 1 : 0 });
            outcomes.add(land.flips ? 'completed' : committed ? 'aborted' : 'refused');
          }
        }
      }
      expect(outcomes).toEqual(new Set(['completed', 'aborted', 'refused', 'wipeout']));
    } finally { setCourseShape(1); }
  });
});

describe('banking and losses', () => {
  it('gates grow the unbanked tally; 3.5 seconds without another action banks the whole chain once', () => {
    const g = practice({ gates: [gate(1), gate(4)] });
    until(g, g => g.gatesPassed === 2);
    expect(g).toMatchObject({ score: 0, chainPoints: 220, combo: 2, mult: 2, turbo: 0 });
    stepFor(g, 3.4, { steer: 1, tuck: true });
    expect(g.score).toBe(0);
    const ev = stepFor(g, 0.3, { steer: -1, tuck: true });
    expect(ev.filter(e => e.type === 'bank')).toEqual([{ type: 'bank', base: 220, mult: 2, points: 440 }]);
    expect(g).toMatchObject({ score: 440, chainPoints: 0, combo: 0, mult: 1, turbo: 0, bestCombo: 2 });
  });
  it('jumping just before expiry cannot extend a gate chain through an empty flight', () => {
    const g = practice({ gates: [gate(1)] });
    until(g, g => g.gatesPassed === 1);
    stepFor(g, 3.25);
    g.step(DT, { jump: true });
    const events = stepFor(g, 0.3);
    expect(g.skier.airborne).toBe(true);
    expect(events.find(e => e.type === 'bank')).toMatchObject({ base: 100, mult: 1, points: 100 });
    expect(g.chainPoints).toBe(0);
  });
  it('a missed gate loses every unbanked point and resets the streak; a new gate starts at x1', () => {
    const g = practice({ gates: [gate(1), gate(3), gate(5, line + 12), gate(8)] });
    const ev = until(g, g => g.gateIndex === 4);
    expect(ev.find(e => e.type === 'gate' && !e.passed)).toMatchObject({ bailed: 440, penalty: 2, broke: 2, streak: 2 });
    expect(g).toMatchObject({ score: 0, chainPoints: 100, mult: 1, combo: 1, penalty: 2, streak: 1, bestStreak: 2 });
  });
  it('a miss with no chain loses zero', () => {
    const g = practice({ gates: [gate(1, line + 12)] });
    expect(until(g, has('gate')).find(e => e.type === 'gate')).toMatchObject({ passed: false, bailed: 0, broke: 0 });
  });
  it('a wipeout loses the chain, keeps banked points, halves the charged meter and recovers', () => {
    const tree = { d: 11, x: line, r: 0.8, tall: 6, kind: 'tree' };
    const g = practice({ gates: [gate(1), gate(4)], obstacleCells: new Map([[cellOf(tree.d), [tree]]]) });
    g.score = 525; g.turbo = 0.8;
    expect(until(g, has('crash')).find(e => e.type === 'crash')).toMatchObject({ bailed: 440, obstacle: tree });
    expect(g).toMatchObject({ phase: 'crashed', crashes: 1, score: 525, combo: 0, turbo: 0.4 });
    until(g, has('recover'));
    expect(g.phase).toBe('run');
  });
  it('passing a gate between the poles earns the chain; a nearby ground pass outside the pole misses', () => {
    for (const side of [-1, 1]) {
      const g = practice({ gates: [gate(18)] }); g.skier.x = line + side * (GATE_HALF + 0.5);
      expect(until(g, has('gate')).find(e => e.type === 'gate').passed).toBe(false);
    }
  });
  it('counts gates crossed before an impact and forfeits their points at impact', () => {
    const rock = { d: 0.22, x: line, r: 0.02, tall: 1, kind: 'rock' };
    const g = practice({ gates: [gate(0.1), gate(0.3)], obstacleCells: new Map([[0, [rock]]]) });
    g.skier.speed = 48;
    const ev = g.step(DT);
    expect(ev.map(e => e.type)).toEqual(['gate', 'crash']);
    expect(ev[0]).toMatchObject({ passed: true, points: 100 });
    expect(ev[1]).toMatchObject({ bailed: 100, obstacle: rock });
    expect(g).toMatchObject({ score: 0, gatesPassed: 1, gatesMissed: 0, gateIndex: 1 });
  });
  it('samples gates and near misses on the flight and on the slanted rail mounted mid-step', () => {
    const rail = { d: 8, len: 5, x: -2, endX: 3, h: 1, kind: 'origami' };
    const rock = { d: 10.18, x: -2.2, r: 0.5, tall: 1.05, kind: 'rock' };
    const gates = [{ d: 10.18, x: 0, half: 0.03 }, { d: 10.8, x: 0.47, half: 0.04 }];
    const g = practice({ rails: [rail], gates, obstacleCells: new Map([[1, [rock]]]) });
    const dt = 1 / 30, vy = -2;
    Object.assign(g.skier, { d: 10, x: 0, airborne: true, popped: true, speed: 40, vy, air: 1 + (PHYS.gravity * dt - vy) * dt / 4 });
    const ev = g.step(dt);
    expect(ev.find(e => e.type === 'grind')).toMatchObject({ rail });
    expect(ev.find(e => e.type === 'nearmiss')).toMatchObject({ obstacle: rock, side: -1 });
    expect(g).toMatchObject({ gatesPassed: 2, gatesMissed: 0, crashes: 0 });
  });
  it('rides a mogul over a rock and across the finish after landing earlier in the tick', () => {
    const mogul = { d: 0.24, x: 0, r: 0.12, h: 2 };
    const rock = { kind: 'rock', d: 0.24, x: 0, r: 0.02, tall: 1 };
    const shave = { ...rock, d: 0.23, x: 0.6 };
    const g = practice({ length: mogul.d, gates: [gate(0.23)], mogulCells: new Map([[0, [mogul]]]),
      obstacleCells: new Map([[0, [rock, shave]]]) });
    Object.assign(g.skier, { airborne: true, popped: true, air: 0.01, airTime: 1, vy: -10, speed: 48 });
    const events = g.step(DT);
    expect(events.some(e => e.type === 'land')).toBe(true);
    expect(g).toMatchObject({ phase: 'finished', gatesPassed: 1, nearMisses: 0, crashes: 0 });
    expect(g.skier.d).toBe(mogul.d);
    expect(g.skier.ground).toBe(mogul.h);
  });
  it('uses the mounted rail deck for clearance above the snow all the way to the stripe', () => {
    const rail = { kind: 'origami', d: 0, len: 2, x: 0, endX: 0, h: 1 };
    const mogul = { d: 0.24, x: 0, r: 0.1, h: 0.7 };
    const rock = { kind: 'rock', d: 0.2, x: 0, r: 0.02, tall: 0.9 };
    const g = practice({ rails: [rail], length: mogul.d, mogulCells: new Map([[0, [mogul]]]),
      obstacleCells: new Map([[0, [rock]]]) });
    Object.assign(g.skier, { airborne: true, popped: true, air: 1.01, airTime: 1, vy: -10, speed: 48 });
    expect(g.step(DT).some(e => e.type === 'grind')).toBe(true);
    expect(g).toMatchObject({ phase: 'finished', crashes: 0 });
    expect(g.skier.ground).toBe(rail.h);
  });
  it.each([false, true])('samples a gate and close shave after reaching the curved right edge (airborne: %s)', airborne => {
    const d = 700.18, x = centreX(d) + EDGE;
    const rock = { d, r: 0.5, x: x - 0.5 - NEAR_MISS + 1e-6, kind: 'rock', tall: 1 };
    const g = practice({ gates: [{ d, x, half: 1e-7 }], obstacleCells: new Map([[cellOf(d), [rock]]]) });
    g.teleport(700, centreX(700) + EDGE - 0.01);
    Object.assign(g.skier, { speed: 48, steer: 1, heading: 0.55, airborne, air: airborne ? 0.5 : 0 });
    const events = g.step(DT, { steer: 1 });
    expect(events.find(e => e.type === 'gate')).toMatchObject({ passed: true });
    expect(events.find(e => e.type === 'nearmiss')).toMatchObject({ obstacle: rock, side: -1 });
  });
  it('keeps near misses and threads small, flat and outside the combo and turbo meter', () => {
    const far = course.obstacles.find(o => o.shave === 'far');
    const near = course.obstacles.find(o => o.shave === 'near' && Math.abs(o.d - far.d) < 6);
    const g = createGame(course); g.skipCountdown();
    g.teleport(near.d - 8, (near.x + far.x) / 2); g.skier.speed = 16;
    const ev = until(g, g => g.nearMisses === 2).filter(e => e.type === 'nearmiss');
    expect(ev[0].points).toBe(RULES.nearMissPoints);
    expect(ev[1]).toMatchObject({ thread: true, points: 2 * RULES.nearMissPoints });
    expect(g).toMatchObject({ combo: 0, turbo: 0, threads: 1 });
    expect(g.score).toBe(RULES.nearMissPoints * 3);
  });
});

describe('landed tricks and manual turbo', () => {
  const flatGrab = 8;
  const hop = () => {
    const g = practice({ obstacleCells: new Map() }); g.step(DT, { jump: true });
    return g;
  };
  it('a flat-hop grab banks a small score and meter credit on landing', () => {
    const g = hop();
    until(g, has('grab'), () => ({ grab: true }));
    expect(g).toMatchObject({ score: 0, chainPoints: flatGrab, grabs: 0, turbo: 0 });
    const ev = until(g, has('land')), bank = ev.find(e => e.type === 'bank');
    expect(ev.find(e => e.type === 'land')).toMatchObject({ grabs: 1, trick: flatGrab, boosted: false });
    expect(bank.mult).toBe(2);
    expect(g.score).toBe(bank.base * bank.mult);
    expect(g).toMatchObject({ grabs: 1, combo: 0, bestCombo: 2, bestSkillBank: 2 * flatGrab });
    expect(g.turbo).toBeCloseTo(2 * flatGrab / RULES.fullTurboPoints);
    expect(g.bestTrick.name).toBe('MUTE GRAB');
  });
  it('a gate missed during a grab discards the provisional trick, including its boost', () => {
    const g = hop();
    until(g, has('grab'), () => ({ grab: true }));
    g.course.gates.push(gate(g.skier.d + 0.01, line + 12));
    expect(g.step(DT).find(e => e.type === 'gate')).toMatchObject({ passed: false, bailed: flatGrab });
    const ev = until(g, has('land'));
    expect(ev.find(e => e.type === 'land')).toMatchObject({ trick: 0, boosted: false });
    expect(g.turbo).toBe(0);
    expect(g.bestSkillBank).toBe(0);
    expect(g.grabs).toBe(0); expect(g.bestTrick).toBeNull();
  });
  it('credits a grab at full value on landing genuine big air away from a kicker', () => {
    const g = hop();
    g.skier.air += 8; // extra clearance from a drop below the takeoff
    const ev = until(g, has('land'), () => ({ grab: true }));
    expect(ev.find(e => e.type === 'land')).toMatchObject({ big: true, ramp: false, boosted: true, trick: GRAB_POINTS });
    expect(g.bestSkillBank).toBe(2 * GRAB_POINTS);
  });
  it('a gate miss on the very step a kicker trick lands forfeits its kick, bank and finish stats', () => {
    const ramp = course.ramps.find(r => r.line === 'main');
    const fly = gates => {
      const g = practice({ ramps: [ramp], rampCells: course.rampCells, gates });
      g.teleport(ramp.d + ramp.len - 2, ramp.x);
      g.step(DT, { jump: true });
      let ev;
      for (let i = 0; i < 4 / DT; i++) {
        ev = g.step(DT, { grab: true });
        if (ev.some(e => e.type === 'land')) return { g, ev };
      }
      throw Error('Expected a trick landing');
    };
    const clean = fly([]);
    expect(clean.ev.find(e => e.type === 'land')).toMatchObject({ trick: GRAB_POINTS, boosted: true });
    expect(clean.g.bestTrick.name).toBe('MUTE GRAB');
    const { g, ev } = fly([gate(clean.g.skier.d, ramp.x + 15)]);
    expect(ev.find(e => e.type === 'gate')).toMatchObject({ passed: false, bailed: clean.g.score });
    expect(ev.find(e => e.type === 'land')).toMatchObject({ points: 0, trick: 0, boosted: false });
    expect(ev.some(e => e.type === 'bank')).toBe(false);
    expect(clean.g.skier.speed - g.skier.speed).toBeCloseTo(PHYS.trickKick, 8);
    expect(g.skier.boostT).toBe(0);
    expect(g).toMatchObject({ score: 0, chainPoints: 0, turbo: 0, grabs: 0, bestTrick: null, bestSkillBank: 0 });
  });
  it('bailing a provisional grab gives no score or boost', () => {
    const g = hop();
    until(g, has('grab'), () => ({ grab: true }));
    const tree = { d: g.skier.d + 0.2, x: g.skier.x, r: 0.8, tall: 8, kind: 'tree' };
    g.course.obstacleCells.set(cellOf(tree.d), [tree]);
    expect(until(g, has('crash')).find(e => e.type === 'crash')).toMatchObject({ bailed: flatGrab });
    expect(g).toMatchObject({ score: 0, turbo: 0, combo: 0, grabs: 0, bestSkillBank: 0 });
  });
  it('speed, carving, a held tuck, and a tuck overlapping the brake cannot charge or spend turbo', () => {
    const g = practice();
    stepFor(g, 4, { steer: 0.4, tuck: true });
    expect(g).toMatchObject({ score: 0, combo: 0, turbo: 0 });
    g.turbo = 1;
    stepFor(g, 3, { tuck: true });
    stepFor(g, 0.2, { tuck: true, brake: true, turbo: true });
    expect(g).toMatchObject({ turbos: 0, turbo: 1 });
    expect(g.skier.brake).toBe(true);
    const before = g.skier.speed;
    expect(g.step(DT, { turbo: true })).toContainEqual({ type: 'turbo' });
    expect(g.skier.speed - before).toBeGreaterThan(PHYS.turboKick - 0.5);
    expect(g).toMatchObject({ turbos: 1, turbo: 0 });
    stepFor(g, PHYS.turboTime + DT); expect(g.skier.turboT).toBe(0);
  });
  it('announces a freshly filled meter exactly once', () => {
    const g = hop(); g.turbo = 0.999;
    const ev = until(g, has('land'), () => ({ grab: true }));
    expect(ev.filter(e => e.type === 'turbofull')).toHaveLength(1);
    expect(g.turbo).toBe(1);
    expect(stepFor(g, 4).some(e => e.type === 'turbofull' || e.type === 'turbo')).toBe(false);
  });
});

describe('finish and record book', () => {
  it('stops at the first of an impact and an in-flags finish, even on a touchdown tick', () => {
    for (const [rockD, finished] of [[0.06, false], [0.2, true]]) {
      const rock = { d: rockD, r: 0.01, x: 0, tall: 1, kind: 'rock' };
      const g = practice({ length: 0.1, obstacleCells: new Map([[0, [rock]]]) });
      Object.assign(g.skier, { airborne: true, popped: true, airTime: 1, air: 0.25, vy: -50, spinA: Math.PI / 2, speed: 40 });
      const events = g.step(1 / 30);
      expect(g.phase).toBe(finished ? 'finished' : 'crashed');
      expect(g.crashes).toBe(finished ? 0 : 1);
      expect(g.skier.d).toBeCloseTo(finished ? 0.1 : rockD - rock.r, 10);
      expect(events.some(e => e.type === 'land')).toBe(false);
    }
  });
  it('uses active wall time for splits and the finish bonus when a half-second frame simulates 250 ms', () => {
    const shortRun = { length: 6, checkpoints: [{ name: 'Park', d: 3.3 }] };
    const regular = practice(shortRun), capped = practice(shortRun);
    for (let frame = 0; frame < 2; frame++) {
      for (let tick = 0; tick < 30; tick++) {
        regular.step(DT);
        capped.step(DT, {}, 0.5 / 30);
      }
      if (frame === 0) expect(capped.clock).toBeCloseTo(0.5, 9);
    }
    expect(capped.runTime).toBe(regular.runTime);
    expect(capped.splits[0].time).toBeCloseTo(regular.splits[0].time * 2, 9);
    expect(capped.result.time).toBeCloseTo(regular.result.time * 2, 9);
    expect(capped.result.bonus).toBe(finishBonus(regular.result.time * 2));
    expect(capped.result.time).toBeLessThan(1);
  });
  it('banks any open gate chain at the stripe', () => {
    const g = practice({ gates: [gate(1), gate(4)], length: 8 });
    const ev = until(g, has('finish'));
    expect(ev.find(e => e.type === 'bank')).toMatchObject({ base: 220, mult: 2, points: 440 });
    expect(g.result.score).toBe(g.result.bonus + 440); expect(g.result.finishBank).toBe(440);
  });
  it('banks crossed gates at an airborne finish and drops tricks that have yet to land', () => {
    const g = practice({ gates: [gate(1)], length: 9 });
    g.step(DT, { jump: true });
    const ev = until(g, has('finish'), () => ({ grab: true }));
    expect(ev.some(e => e.type === 'grab')).toBe(true);
    expect(g.skier.airborne).toBe(true);
    expect(g.result).toMatchObject({ grabs: 0, bestSkillBank: 0, bestTrick: '', gatesPassed: 1, isBest: true });
    expect(g.result.score).toBe(RULES.gatePoints + g.result.bonus);
    expect(g.best.score).toBe(g.score);
    stepFor(g, 4);
    expect(g.score).toBe(g.best.score);
  });
  it('a wide crossing waits at the stripe until the skier steers inside the arch', () => {
    const g = practice({ length: 2 }); g.skier.x = centreX(2) + FINISH_HALF + 3;
    stepFor(g, 0.7);
    expect(g.phase).toBe('run'); expect(g.skier.d).toBe(2);
    until(g, has('finish'), () => ({ steer: -1 }));
    expect(Math.abs(g.skier.x - centreX(2))).toBeLessThanOrEqual(FINISH_HALF);
  });
  it('tracks the fastest finish independently of the best score', () => {
    const g = practice({ length: 0.01 }, { best: { score: 2000, time: 350 } });
    g.clock = 320; g.step(DT);
    expect(g.result).toMatchObject({ isBest: false, isFastest: true });
    const fastest = g.result.time;
    g.start(); g.skipCountdown(); g.clock = 340; g.score = 5000; g.step(DT);
    expect(g.result).toMatchObject({ isBest: true, isFastest: false });
    expect(g.best).toEqual({ score: 5000, time: g.result.time, fastest });
  });
  it('test mode, teleport and a toggled-off invincibility flag each isolate the entire run', () => {
    for (const mode of ['test', 'teleport', 'invincible']) {
      const best = { score: 10, time: 900, fastest: 900 };
      const g = practice({ length: 4 }, { testMode: mode === 'test', best });
      if (mode === 'teleport') g.teleport(3);
      if (mode === 'invincible') { g.invincible = true; g.invincible = false; }
      until(g, has('finish'));
      expect(g.result).toMatchObject({ debugRun: true, isBest: false, isFastest: false }); expect(g.best).toBe(best);
      g.start(); expect(g.debugRun).toBe(mode === 'test');
    }
  });
});

describe('helpers', () => {
  it('formats the clock and awards points only under par', () => {
    expect(formatTime(0)).toBe('0:00.00'); expect(formatTime(83.456)).toBe('1:23.46');
    expect(finishBonus(RULES.parTime - 10)).toBe(10 * RULES.timePoints); expect(finishBonus(RULES.parTime + 30)).toBe(0);
    expect(comboMult(0)).toBe(1); expect(comboMult(2)).toBe(2); expect(comboMult(99)).toBe(5);
  });
});

describe('gates are fair', () => {
  /** A simple bot: proportional steering straight at the next gate's centre, nothing else. */
  const bot = (seed, extra = {}) => {
    const c = generateCourse(seed), g = createGame(c); g.start(); g.skipCountdown();
    let guard = 0;
    while (g.phase !== 'finished' && guard++ < 120 * 520) {
      const s = g.skier, q = nextGate(c, s.d);
      g.step(DT, { steer: Math.max(-1, Math.min(1, ((q ? q.x : centreX(c.length)) - s.x) * 0.5 - s.heading * 1.5)), ...extra });
    }
    return g.result;
  };
  it('a bot steering straight at the next gate passes at least 9 in 10 (cruising and tucked)', () => {
    for (const seed of [1, 2, 3]) for (const extra of [{}, { tuck: true }]) {
      const r = bot(seed, extra);
      expect(r.gates).toBeGreaterThanOrEqual(18);
      expect(r.gatesPassed).toBeGreaterThanOrEqual(Math.ceil(r.gates * 16 / 18));
    }
  });
  it('the gap is wide (4.5 m each side of the centre)', () => { expect(GATE_HALF).toBeGreaterThanOrEqual(4.5); });
});

describe('the pole clip (GATE SMASH)', () => {
  it('brushing a pole inside the gap is a smash: bonus chain points, and the event names the side', () => {
    for (const side of [-1, 1]) {
      const g = createGame(course); g.start(); g.skipCountdown(); g.invincible = true;
      const g0 = course.gates[0];
      g.teleport(g0.d - 20, g0.x + side * (g0.half - 0.4));
      const pass = stepFor(g, 3).find((e) => e.type === 'gate');
      expect(pass).toMatchObject({ passed: true, smash: true, side, streak: 1 });
      expect(pass.points).toBe(RULES.gatePoints + RULES.smashPoints); expect(g.smashes).toBe(1);
    }
    const clean = createGame(course); clean.start(); clean.skipCountdown(); clean.invincible = true;
    clean.teleport(course.gates[0].d - 20, course.gates[0].x);
    expect(stepFor(clean, 3).find((e) => e.type === 'gate')).toMatchObject({ passed: true, smash: false }); expect(clean.smashes).toBe(0);
  });
});

describe('the finish grade', () => {
  const complete = { time: RULES.sTime, crashes: RULES.sMaxCrashes, bestSkillBank: RULES.sSkillBank, gatesPassed: course.gates.length, gates: course.gates.length };
  it('grades against score and the gate count of the actual course', () => {
    for (const [grade, score] of RULES.grades) {
      const minimum = gatesFor(grade, complete.gates);
      expect(gradeFor({ ...complete, score, gatesPassed: minimum })).toBe(grade);
      expect(gradeFor({ ...complete, score, gatesPassed: minimum - 1 })).not.toBe(grade);
      expect(gradeFor({ ...complete, score: score - 1 })).not.toBe(grade);
    }
    const score = RULES.grades[0][1];
    expect(gradeInfo({ ...complete, score, gatesPassed: 1 })).toMatchObject({
      grade: 'C', byScore: 'S', capped: true, next: 'B', need: gatesFor('B', complete.gates),
    });
  });
  it('S requires a fast time, few crashes and a big bank of intentional tricks or grinds', () => {
    const run = { ...complete, score: RULES.grades[0][1] };
    expect(gradeFor(run)).toBe('S');
    for (const extra of [{ time: RULES.sTime + 0.1 }, { crashes: RULES.sMaxCrashes + 1 }, { bestSkillBank: RULES.sSkillBank - 1 }]) {
      expect(gradeFor({ ...run, ...extra })).toBe('A');
    }
  });
  it('a full racing-line tuck earns B, and a cruising run earns C or B without tricks', () => {
    try {
      for (const seed of [1, 2, 3]) for (const tuck of [true, false]) {
        setCourseShape(seed);
        const c = generateCourse(seed), g = createGame(c); g.skipCountdown();
        for (let i = 0; i < 520 / DT && !g.result; i++) {
          const steer = Math.max(-1, Math.min(1, (c.lineX(g.skier.d + 12) - g.skier.x) * 0.5));
          g.step(DT, { tuck, steer });
        }
        expect(g.result).toMatchObject({ grinds: 0, spins: 0, grabs: 0, flips: 0, bestSkillBank: 0, isBest: true });
        expect(tuck ? ['B'] : ['C', 'B']).toContain(g.result.grade);
        expect(g.result.time).toBeLessThan(425); expect(g.result.gatesPassed).toBe(c.gates.length);
        expect(g.best.score).toBe(g.score);
        stepFor(g, 6); expect(g.skier.speed).toBeLessThan(0.5);
      }
    } finally { setCourseShape(1); }
  });
  it('a crash-free tuck through every gate still needs freestyle for a top stamp', () => {
    const g = createGame(course); g.skipCountdown();
    for (let i = 0; i < 240 / DT && !g.result; i++) {
      const s = g.skier, look = 0.3 * s.speed + 1;
      const steer = Math.atan2(course.lineX(s.d + look) - s.x, look) / PHYS.maxHeading;
      g.step(DT, { steer, tuck: true });
    }
    expect(g.result).toMatchObject({ grade: 'B', crashes: 0, bestSkillBank: 0, gatesPassed: course.gates.length });
    expect(g.result.time).toBeLessThan(RULES.sTime);
  });
  it.each([[1, 'A'], [2, 'B'], [3, 'B']])('reserves S for freestyle over repeated flat combos on mountain %i', (seed, flatGrade) => {
    try {
      setCourseShape(seed);
      const c = generateCourse(seed);
      const flat = runGradeRoute(c, 'flat-hop');
      expect(flat).toMatchObject({ lipPops: 0, grinds: 0, debugRun: false });
      expect(flat.flatPops).toBeGreaterThan(20);
      expect(flat.flips).toBeGreaterThan(20);
      expect(flat.grabs).toBeGreaterThanOrEqual(2 * flat.flips);
      expect(flat.grade).toBe(flatGrade);
      expect(flat.score).toBeLessThan(RULES.grades[0][1]);
      expect(flat.bestSkillBank).toBeLessThan(RULES.sSkillBank);
      expect(flat.turbos).toBeLessThanOrEqual(2);
      const free = runGradeRoute(c, 'freestyle');
      expect(free).toMatchObject({ grade: 'S', debugRun: false });
      expect(free.lipPops).toBeGreaterThan(0); expect(free.grinds).toBeGreaterThan(0);
    } finally { setCourseShape(1); }
  });
  it('names the best trick of the run for the finish card', () => {
    expect(trickLabel(0, 0)).toBe(''); expect(trickLabel(2, 0)).toBe('720'); expect(trickLabel(0, 2)).toBe('TAIL GRAB');
    expect(trickLabel(3, 3)).toBe('1080 MUTE + TAIL GRAB'); expect(trickLabel(1, 1)).toBe('360 MUTE GRAB');
    const g = createGame(course); g.start(); g.skipCountdown(); g.invincible = true;
    const p = course.ramps[0]; g.teleport(p.d - 30, p.x); g.skier.speed = 22;
    let popped = false, landed = null, guard = 0;
    while (!landed && guard++ < 120 * 12) {
      const s = g.skier, jump = !popped && !s.airborne && s.d > p.d + p.len - 1.2; if (jump) popped = true;
      landed = g.step(DT, { jump, steer: s.airborne && s.offRamp ? 1 : 0, grab: s.airborne && s.airTime > 0.1 && s.airTime < 0.7 }).find((e) => e.type === 'land' && e.airTime > 1) || null;
    }
    expect(landed.spins).toBeGreaterThanOrEqual(1); expect(landed.grabMask & 1).toBe(1);
    expect(g.bestTrick.name).toBe(trickLabel(landed.spins, landed.grabMask)); expect(g.bestTrick.name).toMatch(/^\d+ MUTE GRAB$/);
  });
  it('the result carries the grade and the clear stats the finish card prints', () => {
    const g = createGame(course); g.start(); g.skipCountdown(); g.invincible = true;
    let fin = null, guard = 0;
    while (!fin && guard++ < 120 * 520) fin = g.step(DT, { ...seek(g, course.lineX(g.skier.d + 9)), tuck: true }).find((e) => e.type === 'finish') || null;
    const r = fin.result;
    expect(['S', 'A', 'B', 'C']).toContain(r.grade); expect(r.grade).toBe(gradeFor(r));
    for (const k of ['bestAir', 'bestSpin', 'bestCombo', 'bestMult', 'nearMisses', 'gatesPassed', 'gates', 'topSpeed']) expect(Number.isFinite(r[k])).toBe(true);
    expect(r.bestMult).toBe(comboMult(r.bestCombo)); expect(r.topSpeed).toBeGreaterThan(25);
  });
});

describe('park lines and sectors', () => {
  it.each([false, true])('credits a timed rail pop and its best trick only when banked (bail: %s)', bail => {
    const rail = { d: 4, x: line, endX: line, len: 26, h: 0.55, kind: 'origami' };
    const g = practice({ rails: [rail], obstacleCells: new Map() }); g.step(DT, { jump: true });
    until(g, has('grind'), () => ({ grab: true }));
    expect(g.score).toBe(0); expect(g.turbo).toBe(0); expect(g.skier.rail).toBe(rail);
    const mount = g.chainPoints;
    const exit = until(g, has('railpop'), () => ({ jump: rail.d + rail.len - g.skier.d < 2 }));
    expect(exit.find(e => e.type === 'railpop')).toMatchObject({ timed: true, boosted: true, points: RULES.timedPopPoints });
    expect(g.skier.boostT).toBe(PHYS.boostTime);
    expect(g.chainPoints).toBeGreaterThan(mount + RULES.timedPopPoints); expect(g.score).toBe(0);
    expect(g.bestTrick).toBeNull();
    if (bail) {
      const tree = { d: g.skier.d + 0.2, x: g.skier.x, r: 0.8, tall: 8, kind: 'tree' };
      g.course.obstacleCells.set(cellOf(tree.d), [tree]);
      expect(until(g, has('crash')).find(e => e.type === 'crash')).toMatchObject({ cause: 'TREE HIT' });
      expect(g).toMatchObject({ bestTrick: null, score: 0, bestSkillBank: 0 });
    } else {
      const landed = until(g, has('bank'));
      expect(landed.find(e => e.type === 'land')).toMatchObject({ fromRail: true });
      expect(g.bestTrick.name).toBe('50-50');
      expect(g.grinds).toBe(1); expect(g.score).toBeGreaterThan(0); expect(g.turbo).toBeGreaterThan(0);
    }
  });
  it('loses the timed rail exit reward when the pop crosses a missed gate', () => {
    const rail = { d: 4, x: line, endX: line, len: 26, h: 0.55, kind: 'origami' };
    const g = practice({ rails: [rail] });
    g.step(DT, { jump: true });
    until(g, g => g.skier.rail && g.skier.d > rail.d + rail.len - 2);
    g.course.gates.push(gate(g.skier.d + 0.01, line + 12));
    const ev = g.step(DT, { jump: true });
    expect(ev.find(e => e.type === 'gate')).toMatchObject({ passed: false });
    expect(ev.find(e => e.type === 'railpop')).toMatchObject({ timed: true, boosted: false, points: 0 });
    expect(g.skier.boostT).toBe(0);
    expect(g).toMatchObject({ score: 0, turbo: 0, bestTrick: null, bestSkillBank: 0 });
  });

  it('records each crossed checkpoint once, times each sector and clears splits on restart', () => {
    const checkpoints = [{ d: 1, name: 'Timberline' }, { d: 3, name: 'Park' }];
    const g = createGame({ ...gateCourse, checkpoints });
    g.skipCountdown(); g.skier.speed = 12;
    const ev = stepFor(g, 0.4).filter((e) => e.type === 'checkpoint');
    expect(ev.map((e) => e.name)).toEqual(['Timberline', 'Park']);
    expect(g.splits.map((e) => e.index)).toEqual([1, 2]); expect(g.checkpointIndex).toBe(2);
    expect(g.splits[0].time).toBeCloseTo(g.splits[0].split);
    expect(g.splits[1].time).toBeCloseTo(g.splits[0].split + g.splits[1].split);
    expect(g.splits[1].split).toBeGreaterThan(g.splits[0].split);
    g.start(); expect(g.splits).toEqual([]); expect(g.checkpointIndex).toBe(0);
  });
});
