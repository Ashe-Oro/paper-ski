import { describe, it, expect } from 'vitest';
import { generateCourse, nextGate, GATE_HALF } from './course.js';
import { createGame, formatTime, finishBonus, comboMult, gradeFor, gradeInfo, gatesFor, trickLabel, steerAssist, RULES } from './game.js';
import { createSkier, PHYS } from './physics.js';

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
});

describe('gates and score', () => {
  it('passing between the flags scores with a streak bonus; missing costs time', () => {
    const g = createGame(gateCourse); g.start(); g.skipCountdown(); g.invincible = true;
    const [g0, g1, g2] = course.gates;
    const ev = [];
    while (g.skier.d < g1.d + 1) ev.push(...g.step(DT, seek(g, g.skier.d < g0.d ? g0.x : g1.x)));
    const passes = ev.filter((e) => e.type === 'gate');
    expect(passes.map((e) => e.passed)).toEqual([true, true]);
    expect(passes[0].points).toBe(RULES.gatePoints); expect(passes[1].points).toBe(RULES.gatePoints + RULES.streakPoints);
    expect(g.gatesPassed).toBe(2); expect(g.score - g.style).toBe(2 * RULES.gatePoints + RULES.streakPoints);   // style points tick on top
    // miss the third on purpose: go round the wrong side
    const wrong = g2.x + (g2.x > g1.x ? -1 : 1) * (g2.half + 3);
    const t0 = g.time, c0 = g.clock;
    while (g.skier.d < g2.d + 1) ev.push(...g.step(DT, seek(g, wrong)));
    expect(g.gatesMissed).toBe(1); expect(g.streak).toBe(0);
    expect((g.time - t0) - (g.clock - c0)).toBeCloseTo(RULES.missPenalty, 6);
  });
  it('the full mountain can be skied on the printed racing line', () => {
    const g = createGame(course); g.start(); g.skipCountdown();
    let guard = 0, finish = null;
    while (!finish && guard++ < 120 * 520) {
      finish = g.step(DT, seek(g, course.lineX(g.skier.d + 9))).find((e) => e.type === 'finish') || null;
    }
    expect(g.phase).toBe('finished');
    expect(finish.result.gatesPassed).toBe(course.gates.length);
    expect(finish.result.crashes).toBe(0);
    expect(finish.result.time).toBeGreaterThan(190); expect(finish.result.time).toBeLessThan(390);
    expect(finish.result.isBest).toBe(true); expect(g.best.score).toBe(g.score);
    expect(finish.result.score).toBeGreaterThan(course.gates.length * RULES.gatePoints);
    // after the line the skier snowploughs to a stop
    stepFor(g, 6); expect(g.skier.speed).toBeLessThan(0.5); expect(g.phase).toBe('finished');
    // a restart keeps the best
    g.start(); expect(g.phase).toBe('countdown'); expect(g.score).toBe(0); expect(g.best).not.toBeNull();
  });
  it('keeps the best score and fastest finish independently across runs', () => {
    const g = createGame(course, { best: { score: 2000, time: 350 } });
    const finish = (seconds, score) => {
      g.start(); g.skipCountdown(); g.teleport(course.length - 0.01);
      g.clock = seconds; g.score = score;
      return g.step(DT, {}).find((e) => e.type === 'finish').result;
    };
    const quick = finish(320, 0);
    expect(quick).toMatchObject({ isBest: false, isFastest: true });
    expect(g.best).toEqual({ score: 2000, time: 350, fastest: quick.time });
    const high = finish(340, 5000);
    expect(high).toMatchObject({ isBest: true, isFastest: false });
    expect(g.best).toEqual({ score: high.score, time: high.time, fastest: quick.time });
  });
  it('discards an unfinished flight before recording the finish gate and time bonus in the best score', () => {
    const ramp = course.ramps[0], lip = ramp.d + ramp.len, length = lip + 14;
    const gate = { ...course.gates[0], d: length, x: ramp.x };
    const g = createGame({ ...course, length, gates: [gate] });
    g.skipCountdown(); g.teleport(lip - 0.1, ramp.x); g.skier.speed = 18;
    g.step(DT, { jump: true, flip: true });
    stepFor(g, 0.65, { steer: 1, grab: true });
    expect(g.skier).toMatchObject({ airborne: true, flips: 1, grabs: 1 });
    expect(g.airBank).toBeGreaterThan(0);

    g.step(DT, { flip: true });
    const finish = stepFor(g, 0.15).find(e => e.type === 'finish');
    expect(finish.result).toMatchObject({ flips: 0, grabs: 0, spins: 0, bestTrick: '', gatesPassed: 1 });
    const score = RULES.gatePoints + finishBonus(finish.result.time);
    expect(finish.result.score).toBe(score);
    expect(g.best.score).toBe(score);
    expect(g.airBank).toBe(0);
    expect(g.skier).toMatchObject({ airborne: true, flips: 0, flipA: 0, flipActive: false, spinA: 0, spinV: 0, grab: '', grabs: 0, grabMask: 0 });

    const coast = stepFor(g, 2);
    expect(coast.find(e => e.type === 'land')).toMatchObject({ spins: 0, flips: 0, grabs: 0 });
    expect(g.score).toBe(score);
    expect(g.airBank).toBe(0);
  });
  it('a crash sets the crashed phase and recovers to run', () => {
    const g = createGame(course); g.start(); g.skipCountdown();
    const o = course.obstacles.find((q) => Math.abs(q.x - course.lineX(q.d)) < 12 && q.d > 150);
    g.teleport(o.d - 10); g.skier.x = o.x;
    const ev = stepFor(g, 1.2);
    expect(ev.some((e) => e.type === 'crash')).toBe(true); expect(g.phase).toBe('crashed'); expect(g.crashes).toBe(1);
    stepFor(g, 1.5); expect(g.phase).toBe('run');
  });
});

describe('air tricks in the run', () => {
  const p = course.ramps[0];
  const jumpRun = (steer) => {
    const g = createGame(course); g.start(); g.skipCountdown(); g.invincible = true; g.teleport(p.d - 14, p.x); g.skier.speed = 18;
    const ev = []; let popped = false;
    for (let t = 0; t < 6 && !ev.some((e) => e.type === 'land'); t += DT) {
      const jump = !popped && g.skier.d >= p.d + p.len - 1.2; if (jump) popped = true;
      ev.push(...g.step(DT, { jump, steer: g.skier.airborne ? steer : 0 }));
    }
    return { g, ev, land: ev.find((e) => e.type === 'land') };
  };
  it('a spin off a ramp scores more than a plain jump, charges more turbo and links the combo', () => {
    const plain = jumpRun(0), spin = jumpRun(1);
    expect(plain.land.spins).toBe(0); expect(spin.land.spins).toBeGreaterThanOrEqual(1);
    expect(spin.land.points).toBeGreaterThan(plain.land.points + 200); expect(spin.g.score).toBeGreaterThan(plain.g.score);
    expect(spin.land.trick).toBeGreaterThan(0); expect(plain.land.trick).toBe(0);
    expect(spin.g.turbo).toBeGreaterThan(plain.g.turbo); expect(spin.g.combo).toBeGreaterThan(plain.g.combo);
    expect(spin.g.bestSpin).toBe(spin.land.spins); expect(spin.land.big).toBe(true);
    expect(spin.ev.some((e) => e.type === 'spin' && e.n === 1)).toBe(true);
  });
  it('a grab in the air pays on the landing, links the combo and is counted in the result', () => {
    const fly = (keys) => {
      const g = createGame(course); g.start(); g.skipCountdown(); g.invincible = true; g.teleport(p.d - 14, p.x); g.skier.speed = 18;
      const ev = []; let popped = false;
      for (let t = 0; t < 6 && !ev.some((e) => e.type === 'land'); t += DT) {
        const jump = !popped && g.skier.d >= p.d + p.len - 1.2; if (jump) popped = true;
        ev.push(...g.step(DT, { jump, ...(g.skier.airborne ? keys : {}) }));
      }
      return { g, ev, land: ev.find((e) => e.type === 'land') };
    };
    const plain = fly({}), grab = fly({ brake: true });
    expect(grab.ev.find((e) => e.type === 'grab')).toMatchObject({ kind: 'tail', points: 200 });
    expect(grab.land.grabs).toBe(1); expect(grab.land.points).toBe(plain.land.points + 200);
    expect(grab.g.grabs).toBe(1); expect(plain.g.grabs).toBe(0);
    expect(grab.g.combo).toBe(plain.g.combo + 1); expect(grab.g.turbo).toBeGreaterThan(plain.g.turbo);
  });
  it('air and spin points tick into the score live, before the landing', () => {
    const g = createGame(course); g.start(); g.skipCountdown(); g.invincible = true; g.teleport(p.d - 14, p.x); g.skier.speed = 18;
    let popped = false, peakScore = 0, landed = false;
    for (let t = 0; t < 6 && !landed; t += DT) {
      const jump = !popped && g.skier.d >= p.d + p.len - 1.2; if (jump) popped = true;
      const ev = g.step(DT, { jump, steer: g.skier.airborne ? 1 : 0 });
      landed = ev.some((e) => e.type === 'land');
      if (!landed && g.skier.airborne) peakScore = g.score;
    }
    expect(landed).toBe(true);
    expect(peakScore).toBeGreaterThan(400);   // a 360 and a second of air were already on the board mid-flight
  });
  it('teleport can line the skier up on a gate (review shots), and the gate then counts', () => {
    const g = createGame(course); g.start(); g.skipCountdown(); g.invincible = true;
    const gate = course.gates[2]; g.teleport(gate.d - 25, gate.x);
    expect(g.skier.x).toBe(gate.x);
    const ev = stepFor(g, 3);
    expect(ev.find((e) => e.type === 'gate')).toMatchObject({ passed: true }); expect(g.gatesPassed).toBe(1);
  });
});

describe('live style points', () => {
  it('speed and hard carves pay by the second and fill the turbo meter', () => {
    const fast = createGame(course); fast.start(); fast.skipCountdown(); fast.invincible = true; fast.teleport(200);
    const slow = createGame(course); slow.start(); slow.skipCountdown(); slow.invincible = true; slow.teleport(200);
    for (let t = 0; t < 2; t += DT) { fast.skier.speed = 24; fast.step(DT, {}); slow.skier.speed = 12; slow.step(DT, {}); }
    expect(fast.style).toBeGreaterThan(80); expect(slow.style).toBe(0); expect(fast.turbo).toBeGreaterThan(slow.turbo);
  });
  it('a wipeout takes back the air points that ticked in', () => {
    const g = createGame(course); g.start(); g.skipCountdown(); g.invincible = false;
    const q = course.ramps[0]; g.teleport(q.d - 14, q.x); g.skier.speed = 18;
    let popped = false, crash = null, mid = 0;
    for (let t = 0; t < 6 && !crash; t += DT) {
      const jump = !popped && g.skier.d >= q.d + q.len - 1.2; if (jump) popped = true;
      // spin, then force the skis broadside just before touchdown
      const ev = g.step(DT, { jump, steer: g.skier.airborne ? 1 : 0 });
      if (g.skier.airborne) { mid = Math.max(mid, g.airBank); if (g.skier.vy < -2 && g.skier.air < 1.5) g.skier.spinA = Math.PI / 2; }
      crash = ev.find((e) => e.type === 'crash');
    }
    expect(mid).toBeGreaterThan(0); expect(crash.wipeout).toBe(true); expect(crash.bailed).toBe(mid); expect(g.score).toBe(0);
  });
});

describe('helpers', () => {
  it('formats the clock', () => {
    expect(formatTime(0)).toBe('0:00.00'); expect(formatTime(83.456)).toBe('1:23.46'); expect(formatTime(9.5)).toBe('0:09.50');
  });
  it('finish bonus rewards a fast run and never goes negative', () => {
    expect(finishBonus(RULES.parTime - 10)).toBe(10 * RULES.timePoints); expect(finishBonus(RULES.parTime + 30)).toBe(0);
  });
});

describe('arcade layer: combo, near misses, turbo', () => {
  it('the multiplier grows every two links and is capped', () => {
    expect(comboMult(0)).toBe(1); expect(comboMult(1)).toBe(1); expect(comboMult(2)).toBe(2); expect(comboMult(5)).toBe(3); expect(comboMult(99)).toBe(RULES.multMax);
  });
  it('shaving past an obstacle is a near miss: points, turbo charge, a combo link', () => {
    const g = createGame(course); g.start(); g.skipCountdown();
    const o = course.obstacles.find((q) => Math.abs(q.x - course.lineX(q.d)) < 12 && q.d > 150);
    g.teleport(o.d - 6); g.skier.x = o.x + o.r + 0.6;
    const ev = stepFor(g, 1.0);
    const nm = ev.find((e) => e.type === 'nearmiss');
    expect(nm.obstacle).toBe(o); expect(nm.points).toBe(RULES.nearMissPoints);
    expect(ev.some((e) => e.type === 'crash')).toBe(false);
    expect(g.combo).toBe(1); expect(g.turbo).toBeCloseTo(RULES.turboNear, 6); expect(g.score - g.style).toBe(RULES.nearMissPoints);
    expect(ev.filter((e) => e.type === 'nearmiss').length).toBe(1);
  });
  it('chained gates raise the multiplier; a miss breaks the combo', () => {
    const g = createGame(gateCourse); g.start(); g.skipCountdown(); g.invincible = true;
    const ev = [];
    while (g.skier.d < course.gates[3].d + 1) ev.push(...g.step(DT, seek(g, course.lineX(g.skier.d + 9))));
    const gates = ev.filter((e) => e.type === 'gate' && e.passed);
    expect(gates.length).toBe(4); expect(g.combo).toBeGreaterThanOrEqual(4); expect(g.mult).toBeGreaterThanOrEqual(3);
    expect(gates[2].points).toBeGreaterThanOrEqual((RULES.gatePoints + 2 * RULES.streakPoints) * 2);
    expect(ev.some((e) => e.type === 'combo' && e.mult === 2)).toBe(true);
    const g4 = course.gates[4], wrong = g4.x + (g4.x > course.gates[3].x ? -1 : 1) * (g4.half + 3);
    const multBefore = g.mult, streakBefore = g.streak, missEv = [];
    while (g.skier.d < g4.d + 1) missEv.push(...g.step(DT, seek(g, wrong)));
    expect(g.combo).toBe(0); expect(g.mult).toBe(1); expect(g.streak).toBe(0);
    // the miss says what it broke: the multiplier that was lost and the gate streak that ended
    const miss = missEv.find((e) => e.type === 'gate' && !e.passed);
    expect(miss).toMatchObject({ passed: false, broke: multBefore, streak: streakBefore, penalty: RULES.missPenalty });
    expect(streakBefore).toBe(4); expect(g.bestStreak).toBe(4);
  });
  it('a miss with no combo running breaks nothing (broke = 0)', () => {
    const g = createGame(course); g.start(); g.skipCountdown(); g.invincible = true;
    const g0 = course.gates[0], ev = [];
    while (g.skier.d < g0.d + 1) ev.push(...g.step(DT, seek(g, g0.x + g0.half + 4)));
    const miss = ev.find((e) => e.type === 'gate');
    expect(miss.passed).toBe(false); expect(miss.broke).toBe(0); expect(miss.streak).toBe(0);
  });
  it('the next clean gate after a miss starts the streak again from 1', () => {
    const g = createGame(course); g.start(); g.skipCountdown(); g.invincible = true;
    const [g0, g1] = course.gates, ev = [];
    while (g.skier.d < g0.d + 1) g.step(DT, seek(g, g0.x + g0.half + 4));
    while (g.skier.d < g1.d + 1) ev.push(...g.step(DT, seek(g, course.lineX(g.skier.d + 9))));
    const pass = ev.find((e) => e.type === 'gate');
    expect(pass.passed).toBe(true); expect(pass.streak).toBe(1); expect(g.streak).toBe(1);
  });
  it('a full meter fires turbo on a tuck: faster than a plain tuck, then it runs out', () => {
    const a = createGame(course), b = createGame(course);
    for (const g of [a, b]) { g.start(); g.skipCountdown(); g.invincible = true; g.teleport(30); }
    a.turbo = 1;
    const ev = stepFor(a, 2.0, { tuck: true }); stepFor(b, 2.0, { tuck: true });
    expect(ev.some((e) => e.type === 'turbo')).toBe(true); expect(a.turbo).toBeLessThan(1);
    expect(a.skier.turboT).toBeGreaterThan(0); expect(a.skier.speed).toBeGreaterThan(b.skier.speed + 4);
    stepFor(a, 1.5, { tuck: true }); expect(a.skier.turboT).toBe(0);
  });
  it('a full meter left alone fires by itself after two seconds on the snow (never in the air), and says so', () => {
    const g = createGame(course); g.start(); g.skipCountdown(); g.invincible = true; g.teleport(30);
    g.turbo = 0.99;
    const fill = stepFor(g, 0.5, {});   // cruising speed trickles it full
    g.turbo = 1;
    const ev = [...fill, ...stepFor(g, RULES.turboAuto - 0.3, {})];
    expect(ev.some((e) => e.type === 'turbo')).toBe(false); expect(g.turboFullT).toBeGreaterThan(1);
    const fire = stepFor(g, 0.6, {}).find((e) => e.type === 'turbo');
    expect(fire).toMatchObject({ type: 'turbo', auto: true }); expect(g.turbos).toBe(1); expect(g.autoTurbos).toBe(1); expect(g.skier.turboT).toBeGreaterThan(0); expect(g.turboFullT).toBe(0);
    // in the air it waits for the landing
    const p = course.ramps[0], a = createGame(course); a.start(); a.skipCountdown(); a.invincible = true; a.teleport(p.d - 10, p.x); a.skier.speed = 18; a.turbo = 1; a.turboFullT = RULES.turboAuto - 0.4;
    let popped = false, firedInAir = false, fired = false;
    for (let t = 0; t < 5 && !fired; t += DT) {
      const jump = !popped && a.skier.d >= p.d + p.len - 1.2; if (jump) popped = true;
      for (const e of a.step(DT, { jump })) if (e.type === 'turbo') { fired = true; firedInAir = a.skier.airborne; }
    }
    expect(fired).toBe(true); expect(firedInAir).toBe(false);
  });
  it('filling the meter announces it once (the prompt card and its pips)', () => {
    const g = createGame(course); g.start(); g.skipCountdown(); g.invincible = true; g.teleport(30); g.skier.speed = 22; g.turbo = 0.995;
    const ev = stepFor(g, 1.0, {});
    expect(ev.filter((e) => e.type === 'turbofull').length).toBe(1);
  });
  it('threading a pair of pines is two shaves in a row: the second is THREADED and pays double', () => {
    const far = course.obstacles.find((o) => o.shave === 'far'), near = course.obstacles.find((o) => o.shave === 'near' && Math.abs(o.d - far.d) < 6);
    const g = createGame(course); g.start(); g.skipCountdown();
    g.teleport(near.d - 8, (near.x + far.x) / 2); g.skier.speed = 16;
    const ev = [];
    while (g.skier.d < far.d + 2) ev.push(...g.step(DT, {}).filter((e) => e.type === 'nearmiss'));
    expect(ev.length).toBe(2); expect(ev[0].thread).toBe(false); expect(ev[1].thread).toBe(true);
    expect(ev[1].points).toBe(2 * RULES.nearMissPoints * 1); expect(g.threads).toBe(1); expect(g.nearMisses).toBe(2);
    expect(Math.sign(ev[0].side)).not.toBe(Math.sign(ev[1].side));   // one went by on each side
    expect(g.phase).toBe('run');
  });
  it('a crash breaks the combo and halves the meter', () => {
    const g = createGame(course); g.start(); g.skipCountdown();
    const o = course.obstacles.find((q) => Math.abs(q.x - course.lineX(q.d)) < 12 && q.d > 150);
    g.teleport(o.d - 10); g.skier.x = o.x; g.combo = 4; g.turbo = 0.8;
    stepFor(g, 1.2);
    expect(g.phase).toBe('crashed'); expect(g.combo).toBe(0); expect(g.turbo).toBeCloseTo(0.4, 6);
  });
});

describe('gates are fair', () => {
  /** A simple bot: proportional steering straight at the next gate's centre, nothing else. */
  const bot = (seed, extra = {}) => {
    const c = generateCourse(seed), g = createGame(c); g.start(); g.skipCountdown();
    let guard = 0;
    while (g.phase !== 'finished' && guard++ < 120 * 520) {
      const s = g.skier, q = nextGate(c, s.d);
      g.step(DT, { steer: Math.max(-1, Math.min(1, ((q ? q.x : s.x) - s.x) * 0.5 - s.heading * 1.5)), ...extra });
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
  it('the gate magnet eases a skier who would clip the pole into the gap, close to the gate only', () => {
    const gate = { d: 100, x: 0, half: GATE_HALF };
    const s = createSkier(90, GATE_HALF + 0.8);   // lined up 0.8 m outside the pole
    for (let t = 0; t < 0.6; t += DT) steerAssist(s, gate, DT);
    expect(Math.abs(s.x)).toBeLessThan(GATE_HALF);                               // now inside the gap
    expect(Math.abs(s.x)).toBeGreaterThanOrEqual(GATE_HALF - RULES.assistInner - 1e-6);   // and no further than the safe line
    const far = createSkier(100 - RULES.assistRange - 5, GATE_HALF + 0.8); expect(steerAssist(far, gate, DT)).toBe(0);
    const wide = createSkier(90, GATE_HALF + RULES.assistReach + 1); expect(steerAssist(wide, gate, DT)).toBe(0);   // clearly going round: left alone
    const centred = createSkier(90, 1); expect(steerAssist(centred, gate, DT)).toBe(0);
    const flying = createSkier(90, GATE_HALF + 0.8); flying.airborne = true; expect(steerAssist(flying, gate, DT)).toBe(0);
    expect(RULES.assistRate * DT).toBeLessThan(0.05);   // light: a drift, never a snap
    // it never argues with the player: steering away from the gap switches it off, steering toward it or hands off does not
    const away = createSkier(90, GATE_HALF + 0.8); expect(steerAssist(away, gate, DT, 1)).toBe(0);
    const toward = createSkier(90, GATE_HALF + 0.8); expect(steerAssist(toward, gate, DT, -1)).toBeLessThan(0);
    const other = createSkier(90, -(GATE_HALF + 0.8)); expect(steerAssist(other, gate, DT, -1)).toBe(0); expect(steerAssist(other, gate, DT, 0)).toBeGreaterThan(0);
  });
  it('the magnet turns a near miss into a pass in the run', () => {
    const g = createGame(course); g.start(); g.skipCountdown(); g.invincible = true;
    const g0 = course.gates[0];
    g.teleport(g0.d - 30, g0.x + g0.half + 0.9);
    const ev = stepFor(g, 4);
    expect(ev.find((e) => e.type === 'gate').passed).toBe(true); expect(g.assisted).toBeGreaterThan(0.5);
  });
});

describe('the pole clip (GATE SMASH)', () => {
  it('brushing a pole inside the gap is a smash: bonus points, more turbo, and the event names the side', () => {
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
  it('the magnet saves a gate you were about to miss as a pole clip: it eases you no further in than the smash zone', () => {
    const g = createGame(course); g.start(); g.skipCountdown(); g.invincible = true;
    const g0 = course.gates[0];
    g.teleport(g0.d - 30, g0.x + g0.half + 0.9);                     // lined up outside the pole
    const pass = stepFor(g, 4).find((e) => e.type === 'gate');
    expect(pass.passed).toBe(true); expect(pass.smash).toBe(true); expect(g.assisted).toBeGreaterThan(0.5);
    expect(RULES.assistInner).toBeLessThan(RULES.smashEdge);
  });
});

describe('the finish grade', () => {
  it('stamps S / A / B / C by score', () => {
    const [[, s], [, a], [, b]] = RULES.grades, full = { gatesPassed: 20, gates: 20 };
    expect(gradeFor({ score: s, ...full })).toBe('S'); expect(gradeFor({ score: s - 1, ...full })).toBe('A');
    expect(gradeFor({ score: a, ...full })).toBe('A'); expect(gradeFor({ score: a - 1, ...full })).toBe('B');
    expect(gradeFor({ score: b, ...full })).toBe('B'); expect(gradeFor({ score: b - 1, ...full })).toBe('C');
    expect(gradeFor({ score: 0, ...full })).toBe('C'); expect(gradeFor()).toBe('C');
    expect(s).toBeGreaterThan(a); expect(a).toBeGreaterThan(b);
  });
  it('the top stamps need the gates as well as the points', () => {
    const big = RULES.grades[0][1] * 2;
    expect(gradeFor({ score: big, gatesPassed: 18, gates: 20 })).toBe('S');
    expect(gradeFor({ score: big, gatesPassed: 16, gates: 20 })).toBe('A');
    expect(gradeFor({ score: big, gatesPassed: 14, gates: 20 })).toBe('B');
    expect(gradeFor({ score: big, gatesPassed: 12, gates: 20 })).toBe('C');
    expect(gradeFor({ score: big, gatesPassed: 4, gates: 20 })).toBe('C');
  });
  it('the grade cap: fewer than 15 of 21 gates is never better than a C, whatever the score', () => {
    const huge = RULES.grades[0][1] * 10;
    for (let n = 0; n < 15; n++) expect(gradeFor({ score: huge, gatesPassed: n, gates: 21 })).toBe('C');
    expect(gradeFor({ score: huge, gatesPassed: 15, gates: 21 })).toBe('B');
    expect(gradeFor({ score: huge, gatesPassed: 17, gates: 21 })).toBe('A');
    expect(gradeFor({ score: huge, gatesPassed: 19, gates: 21 })).toBe('S');
    expect(gatesFor('B', 21)).toBe(15); expect(gatesFor('A', 21)).toBe(17); expect(gatesFor('S', 21)).toBe(19); expect(gatesFor('C', 21)).toBe(0);
    // the card can say why: what the score alone had earned, and how many gates the next stamp up asks for
    expect(gradeInfo({ score: huge, gatesPassed: 3, gates: 21 })).toEqual({ grade: 'C', byScore: 'S', capped: true, next: 'B', need: 15 });
    expect(gradeInfo({ score: huge, gatesPassed: 16, gates: 21 })).toMatchObject({ grade: 'B', capped: true, next: 'A', need: 17 });
    expect(gradeInfo({ score: huge, gatesPassed: 21, gates: 21 })).toMatchObject({ grade: 'S', capped: false, need: 0 });
    expect(gradeInfo({ score: 10, gatesPassed: 3, gates: 21 })).toMatchObject({ grade: 'C', byScore: 'C', capped: false });
  });
  it('a run that skips most gates is stamped C and says so, and only a genuinely higher score is a new best', () => {
    const play = (g, hit) => {
      g.start(); g.skipCountdown(); g.invincible = true;
      let fin = null, guard = 0;
      while (!fin && guard++ < 120 * 520) {
        const next = course.gates[g.gateIndex], dodge = next && g.gateIndex >= hit ? next.x + (next.x > 0 ? -1 : 1) * (next.half + 4) : course.lineX(g.skier.d + 9);
        fin = g.step(DT, { ...seek(g, dodge), tuck: true }).find((e) => e.type === 'finish') || null;
      }
      return fin.result;
    };
    const g = createGame(course);
    const first = play(g, 3);
    expect(first.gatesPassed).toBeLessThan(course.gates.length * 0.4); expect(first.grade).toBe('C'); expect(first.first).toBe(true);
    const clean = play(g, 99);
    expect(clean.gatesPassed).toBe(course.gates.length); expect(clean.first).toBe(false); expect(clean.isBest).toBe(true); expect(clean.score).toBeGreaterThan(first.score);
    const again = play(g, 3);
    expect(again.grade).toBe('C'); expect(again.isBest).toBe(false); expect(again.first).toBe(false);
  });
  it('names the best trick of the run for the finish card', () => {
    expect(trickLabel(0, 0)).toBe(''); expect(trickLabel(2, 0)).toBe('720'); expect(trickLabel(0, 2)).toBe('TAIL GRAB');
    expect(trickLabel(3, 3)).toBe('1080 MUTE + TAIL GRAB'); expect(trickLabel(1, 1)).toBe('360 MUTE GRAB');
    const g = createGame(course); g.start(); g.skipCountdown(); g.invincible = true;
    const p = course.ramps[0]; g.teleport(p.d - 30, p.x); g.skier.speed = 22;
    let popped = false, landed = null, guard = 0;
    while (!landed && guard++ < 120 * 12) {
      const s = g.skier, jump = !popped && !s.airborne && s.d > p.d + p.len - 1.2; if (jump) popped = true;
      landed = g.step(DT, { jump, steer: s.airborne && s.offRamp ? 1 : 0, tuck: s.airborne && s.airTime > 0.1 && s.airTime < 0.7 }).find((e) => e.type === 'land' && e.airTime > 1) || null;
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
  it('awards the opening rail only once after an early pop, wipeout and recovery on the same rail', () => {
    const rail = course.rails[0], end = rail.d + rail.len, g = createGame(course);
    g.skipCountdown(); g.teleport(rail.d - 0.01, rail.x);
    expect(g.step(DT).some(e => e.type === 'grind')).toBe(true);
    expect(g.step(DT, { jump: true }).some(e => e.type === 'railpop')).toBe(true);
    const s = g.skier, events = [];
    for (let t = 0; t < 6 && s.d <= end; t += DT) {
      const flip = s.airborne && s.vy < 0 && s.air < 1.7 && !s.flipActive;
      for (const e of g.step(DT, { flip })) {
        events.push(e);
        if (e.type === 'recover') {
          expect(s.d).toBeLessThan(end);
          expect(s.lastRail).toBe(rail);
        }
      }
    }
    expect(events.find(e => e.type === 'crash')).toMatchObject({ wipeout: true });
    expect(events.some(e => e.type === 'recover')).toBe(true);
    expect(g.grinds).toBe(1);
    expect(s.d).toBeGreaterThan(end);
    expect(s.lastRail).toBeNull();
  });

  it('chains a flat-hop flip and grab into a grind, a boosted pop and a near miss', () => {
    const rail = { d: 12, x: 0, endX: 0, len: 18, h: 0.75, kind: 'origami' };
    const tree = { d: 36, x: 2.1, r: 0.8, tall: 6 };
    const g = createGame({ ...gateCourse, gates: [], rails: [rail],
      obstacleCells: new Map([[3, [tree]]]) });
    g.skipCountdown(); g.skier.speed = 16;
    const ev = [];
    for (let i = 0; i < 600 && g.skier.d < 41; i++) {
      const before = g.skier.speed;
      const out = g.step(DT, { jump: i === 0, flip: i === 0, grab: g.grinds === 0 });
      if (out.some((e) => e.type === 'land' && e.boosted)) expect(g.skier.speed - before).toBeGreaterThan(PHYS.trickKick - 0.15);
      if (out.some((e) => e.type === 'nearmiss')) expect(g.skier.speed - before).toBeGreaterThan(PHYS.nearKick - 0.15);
      ev.push(...out);
    }
    expect(ev.filter((e) => ['flip', 'grab', 'railpop', 'nearmiss'].includes(e.type)).map((e) => e.type)).toEqual(['grab', 'flip', 'railpop', 'nearmiss']);
    expect(ev.find((e) => e.type === 'land')).toMatchObject({ flips: 1, grabs: 1, boosted: true, onRail: true });
    expect(g.grinds).toBe(1); expect(g.flips).toBe(1); expect(g.nearMisses).toBe(1);
    expect(g.bestTrick.name).toBe('FRONT FLIP MUTE GRAB');
    expect(g.combo).toBe(5); expect(g.mult).toBe(3);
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
