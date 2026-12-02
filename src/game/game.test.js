import { describe, it, expect } from 'vitest';
import { generateCourse } from './course.js';
import { createGame, formatTime, finishBonus, comboMult, RULES } from './game.js';

const course = generateCourse(1);
const DT = 1 / 120;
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
    const g = createGame(course); g.start(); g.skipCountdown(); g.invincible = true;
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
  it('a full clean run on the racing line finishes in 60-90 s with every gate', () => {
    const g = createGame(course); g.start(); g.skipCountdown();
    let guard = 0, finish = null;
    while (!finish && guard++ < 120 * 200) {
      finish = g.step(DT, seek(g, course.lineX(g.skier.d + 9))).find((e) => e.type === 'finish') || null;
    }
    expect(g.phase).toBe('finished');
    expect(finish.result.gatesPassed).toBe(course.gates.length);
    expect(finish.result.crashes).toBe(0);
    expect(finish.result.time).toBeGreaterThan(60); expect(finish.result.time).toBeLessThan(95);
    expect(finish.result.isBest).toBe(true); expect(g.best.score).toBe(g.score);
    expect(finish.result.score).toBeGreaterThan(course.gates.length * RULES.gatePoints);
    // after the line the skier snowploughs to a stop
    stepFor(g, 6); expect(g.skier.speed).toBeLessThan(0.5); expect(g.phase).toBe('finished');
    // a restart keeps the best
    g.start(); expect(g.phase).toBe('countdown'); expect(g.score).toBe(0); expect(g.best).not.toBeNull();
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
      // spin, then let go half-way round the second turn and force a sideways landing
      const ev = g.step(DT, { jump, steer: g.skier.airborne ? 1 : 0 });
      if (g.skier.airborne) { mid = Math.max(mid, g.airBank); if (g.skier.vy < -2 && g.skier.air < 1.5) g.skier.spinA = Math.PI; }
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
    const g = createGame(course); g.start(); g.skipCountdown(); g.invincible = true;
    const ev = [];
    while (g.skier.d < course.gates[3].d + 1) ev.push(...g.step(DT, seek(g, course.lineX(g.skier.d + 9))));
    const gates = ev.filter((e) => e.type === 'gate' && e.passed);
    expect(gates.length).toBe(4); expect(g.combo).toBeGreaterThanOrEqual(4); expect(g.mult).toBeGreaterThanOrEqual(3);
    expect(gates[2].points).toBeGreaterThanOrEqual((RULES.gatePoints + 2 * RULES.streakPoints) * 2);
    expect(ev.some((e) => e.type === 'combo' && e.mult === 2)).toBe(true);
    const g4 = course.gates[4], wrong = g4.x + (g4.x > course.gates[3].x ? -1 : 1) * (g4.half + 3);
    while (g.skier.d < g4.d + 1) g.step(DT, seek(g, wrong));
    expect(g.combo).toBe(0); expect(g.mult).toBe(1);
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
  it('a crash breaks the combo and halves the meter', () => {
    const g = createGame(course); g.start(); g.skipCountdown();
    const o = course.obstacles.find((q) => Math.abs(q.x - course.lineX(q.d)) < 12 && q.d > 150);
    g.teleport(o.d - 10); g.skier.x = o.x; g.combo = 4; g.turbo = 0.8;
    stepFor(g, 1.2);
    expect(g.phase).toBe('crashed'); expect(g.combo).toBe(0); expect(g.turbo).toBeCloseTo(0.4, 6);
  });
});
