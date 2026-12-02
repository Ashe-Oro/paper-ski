// Paper Ski: the run. Phases, countdown, gates, scoring, crashes, the finish. Pure (game.test.js).
import { centreX, nextGate, nextRamp, featureHeight, nearMiss } from './course.js';
import { createSkier, stepSkier, resetTricks, boostSkier, airPoints, trickPoints, PHYS, GRAB_POINTS, FLIP_POINTS } from './physics.js';

export const RULES = {
  countdown: 3.0,       // seconds of 3-2-1 before GO
  gatePoints: 100, streakPoints: 20, streakMax: 5,
  missPenalty: 2.0,     // seconds added to the clock for a missed gate
  parTime: 365, timePoints: 25,   // finish bonus: points per second under the long course's par
  crashPoints: -50,
  // arcade layer: every clean gate, near miss and scoring landing chains the combo; the multiplier grows every 2 links
  comboStep: 2, multMax: 5, nearMissPoints: 50, smashPoints: 100, smashEdge: 0.9, bigAir: 1.0,
  grindPoints: 125, grindPerMetre: 8, turboGrind: 0.18,
  turboGate: 0.25, turboNear: 0.3, turboAir: 0.2, turboSmash: 0.12, turboSpin: 0.25, turboGrab: 0.15,   // how much each fills the turbo meter (1 = full)
  turboAuto: 2.0,       // a full meter left alone this long fires by itself (on the snow): turbo is never wasted
  threadTime: 1.0,      // two close shaves inside this many seconds: the second is THREADED! and pays double
  // style points tick live every frame (Blitz pacing: the score never sits still while you are flying down the hill)
  speedFrom: 19, speedPoints: 30, speedPointsMax: 70, speedTurbo: 0.035,   // above ~68 km/h: points/s (more the faster), turbo/s
  carveEdge: 0.3, carveMinSpeed: 10, carvePoints: 25, carveTurbo: 0.04,     // a hard carve at speed: points/s, turbo/s
  // gate magnet: close to a gate, a skier who is about to clip a pole (or just miss) is eased into the gap
  // (it eases you only as far as the pole's inside edge: a gate saved by the magnet is a pole clip, a GATE SMASH)
  assistRange: 16, assistInner: 0.55, assistReach: 2.4, assistRate: 3.4,    // metres before the gate, metres inside / outside the pole, m/s sideways
  // the stamped grade on the finish card: score needed, and the share of the gates you must have passed. The gates are
  // the spine of the run: under 70 % of them (15 of 21) nothing above a C is stamped, whatever the score
  grades: [['S', 40000, 0.9], ['A', 24000, 0.8], ['B', 11000, 0.7]],
};

/** The finish grade: 'S' | 'A' | 'B' | 'C' from the score and the share of gates passed (a wild run that skips the gates never gets the top stamp). */
export function gradeFor({ score = 0, gatesPassed = 0, gates = 0 } = {}) {
  const share = gates > 0 ? gatesPassed / gates : 1;
  for (const [g, need, gateShare] of RULES.grades) if (score >= need && share >= gateShare - 1e-9) return g;
  return 'C';
}
/** How many of `gates` a grade asks for ('C' asks for none). */
export function gatesFor(grade, gates) { const row = RULES.grades.find(([g]) => g === grade); return row ? Math.ceil(row[2] * gates - 1e-9) : 0; }
/**
 * The grade and what held it down: { grade, byScore (what the score alone would have earned), capped (the gates held it
 * down), need (gates to pass for the next stamp up that the score already deserves; 0 when not capped) }.
 */
export function gradeInfo({ score = 0, gatesPassed = 0, gates = 0 } = {}) {
  const order = ['C', 'B', 'A', 'S'], grade = gradeFor({ score, gatesPassed, gates }), byScore = gradeFor({ score, gatesPassed: 1, gates: 1 });
  const capped = order.indexOf(byScore) > order.indexOf(grade), next = capped ? order[order.indexOf(grade) + 1] : '';
  return { grade, byScore, capped, next, need: capped ? gatesFor(next, gates) : 0 };
}
/** A trick's name for the finish card: the turns and the grabs of one flight (mask: 1 = mute, 2 = tail). '' for plain air. */
export function trickLabel(spins = 0, mask = 0, flips = 0) {
  const grabs = [mask & 1 ? 'MUTE' : '', mask & 2 ? 'TAIL' : ''].filter(Boolean);
  const flip = flips > 1 ? `${flips} FRONT FLIPS` : flips ? 'FRONT FLIP' : '';
  return [spins > 0 ? String(spins * 360) : '', flip, grabs.length ? `${grabs.join(' + ')} GRAB` : ''].filter(Boolean).join(' ');
}

/**
 * The gate magnet. Within assistRange of the next gate, on the snow: a skier lined up to clip a pole or to slip just
 * outside it drifts toward the gap (never more than assistRate m/s, never past the safe line). It never argues with
 * the player: steering away from the gap (steer = the input, -1..1) switches it off. Returns the metres moved.
 */
export function steerAssist(s, gate, dt, steer = 0) {
  if (!gate || s.airborne || s.rail || s.crashT > 0) return 0;
  const ahead = gate.d - s.d;
  if (ahead <= 0 || ahead > RULES.assistRange) return 0;
  const dx = gate.x - s.x, over = Math.abs(dx) - (gate.half - RULES.assistInner);
  if (over <= 0 || Math.abs(dx) > gate.half + RULES.assistReach) return 0;
  if (steer * Math.sign(dx) < -0.2) return 0;
  const move = Math.sign(dx) * Math.min(over, RULES.assistRate * dt);
  s.x += move;
  return move;
}

/** The score multiplier for a combo count. */
export function comboMult(combo) { return Math.min(RULES.multMax, 1 + Math.floor(combo / RULES.comboStep)); }


export function formatTime(t) {
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

/** The finish bonus for a clock time (seconds, penalties included). */
export function finishBonus(time) { return Math.max(0, Math.round((RULES.parTime - time) * RULES.timePoints)); }

export function createGame(course, { best = null } = {}) {
  const checkpoints = course.checkpoints || [];
  const initialRun = () => ({
    skier: createSkier(0), clock: 0, penalty: 0, countdown: 0, runTime: 0, result: null,
    score: 0, combo: 0, bestCombo: 0, style: 0, styleAcc: 0, airBank: 0,
    gatesPassed: 0, gatesMissed: 0, streak: 0, bestStreak: 0, gateIndex: 0, assisted: 0, smashes: 0,
    topSpeed: 0, turbo: 0, turbos: 0, autoTurbos: 0, turboFullT: 0, crashes: 0,
    bestAir: 0, bestSpin: 0, bestTrick: null, spins: 0, flips: 0, grabs: 0, grinds: 0,
    nearMisses: 0, threads: 0, lastNearT: -9, checkpointIndex: 0, splits: [], sectorStart: 0,
  });
  const g = {
    ...initialRun(), course, phase: 'title', best, invincible: false,
    get time() { return g.clock + g.penalty; },
    get mult() { return comboMult(g.combo); },
  };
  const reset = () => Object.assign(g, initialRun());
  /** title -> countdown (also restarts a finished or running game). */
  g.start = () => { reset(); g.phase = 'countdown'; g.countdown = RULES.countdown; };
  g.toTitle = () => { reset(); g.phase = 'title'; };
  g.skipCountdown = () => { if (g.phase === 'title' || g.phase === 'finished') reset(); if (g.phase !== 'run' && g.phase !== 'crashed') { g.phase = 'run'; g.countdown = 0; g.skier.speed = Math.max(g.skier.speed, 4); } };
  /** Move the skier to a distance down the course: centred on the run, or at x when given (review shots line up a gate). */
  g.teleport = (d, x = null) => {
    const s = g.skier;
    d = Math.max(0, Math.min(course.length + 30, d));
    Object.assign(s, createSkier(d, x ?? centreX(d)), { speed: s.speed, turboT: s.turboT });
    g.score -= g.airBank; g.airBank = 0;
    s.ground = featureHeight(course, s.d, s.x);
    s.speed = Math.max(s.speed, 8);
    g.gateIndex = course.gates.findIndex((q) => q.d > d); if (g.gateIndex < 0) g.gateIndex = course.gates.length;
    const crossed = checkpoints.filter((cp) => cp.d <= d).length;
    if (crossed !== g.checkpointIndex) {
      g.checkpointIndex = crossed;
      g.splits = g.splits.filter((split) => split.index <= crossed);
      g.sectorStart = g.time;
    }
    if (g.phase === 'crashed') g.phase = 'run';
  };
  g.nearestGate = () => { const q = nextGate(course, g.skier.d); return q ? q.d : Infinity; };
  g.nearestRamp = () => { const q = nextRamp(course, g.skier.d); return q ? q.d : Infinity; };
  const recordTrick = (name, worth) => {
    if (!g.bestTrick || worth > g.bestTrick.worth) g.bestTrick = { name, worth };
  };

  /** Advance by dt. input as in stepSkier. Returns events (the skier's plus gate / finish / go / count). */
  g.step = (dt, input = {}) => {
    const ev = [], s = g.skier;
    if (g.phase === 'title') return ev;
    if (g.phase === 'countdown') {
      const before = Math.ceil(g.countdown);
      g.countdown -= dt;
      if (g.countdown <= 0) { g.phase = 'run'; g.countdown = 0; ev.push({ type: 'go' }); }
      else if (Math.ceil(g.countdown) !== before) ev.push({ type: 'count', n: Math.ceil(g.countdown) });
      return ev;
    }
    if (g.phase === 'finished') {
      for (const e of stepSkier(s, {}, course, dt, { coast: true })) ev.push(e);
      return ev;
    }
    g.clock += dt; g.runTime += dt; if (s.speed > g.topSpeed) g.topSpeed = s.speed;
    const d0 = s.d;
    const link = () => { const before = g.mult; g.combo++; g.bestCombo = Math.max(g.bestCombo, g.combo); if (g.mult > before) ev.push({ type: 'combo', mult: g.mult }); };
    const charge = (v) => { const was = g.turbo; g.turbo = Math.min(1, g.turbo + v); if (was < 1 && g.turbo >= 1 && s.turboT <= 0) ev.push({ type: 'turbofull' }); };
    // a full meter fires when the skier tucks (or on the turbo key): a burst of speed. Left alone for turboAuto
    // seconds it fires by itself (never in the air, never mid-tumble)
    if (g.turbo >= 1 && g.phase === 'run' && s.turboT <= 0) {
      if (!s.airborne) g.turboFullT += dt;
      const auto = g.turboFullT >= RULES.turboAuto && !s.airborne;
      if (((input.tuck && !s.airborne) || input.turbo) || auto) {
        g.turbo = 0; g.turboFullT = 0; s.turboT = PHYS.turboTime; s.speed = Math.min(PHYS.maxSpeed, s.speed + PHYS.turboKick); g.turbos++; if (auto) g.autoTurbos++;
        ev.push({ type: 'turbo', auto });
      }
    } else if (g.turbo < 1) g.turboFullT = 0;
    if (g.phase === 'run') g.assisted += Math.abs(steerAssist(s, course.gates[g.gateIndex], dt, input.steer || 0));
    for (const e of stepSkier(s, input, course, dt, { invincible: g.invincible })) {
      if (e.type === 'land') {
        e.mult = g.mult; e.trick = (trickPoints(e.spins) + FLIP_POINTS * e.flips) * g.mult;
        e.points = Math.max(g.airBank, airPoints(e.airTime, e.ramp, e.popped, e.spins, e.grabs, e.flips) * g.mult); e.big = e.airTime >= RULES.bigAir;
        // most of it already ticked in live while in the air
        g.score += e.points - g.airBank; g.airBank = 0; g.bestAir = Math.max(g.bestAir, e.airTime); g.bestSpin = Math.max(g.bestSpin, e.spins);
        g.spins += e.spins; g.grabs += e.grabs; g.flips += e.flips;
        const tricks = e.spins + e.grabs + e.flips;
        e.boosted = e.points > 0 && tricks > 0;
        if (e.boosted) {
          boostSkier(s, PHYS.trickKick);
          recordTrick(trickLabel(e.spins, e.grabMask, e.flips), trickPoints(e.spins) + GRAB_POINTS * e.grabs + FLIP_POINTS * e.flips);
        }
        if (e.points > 0) {
          charge(RULES.turboAir * e.airTime + RULES.turboSpin * (e.spins + e.flips) + RULES.turboGrab * e.grabs);
          link(); for (let k = 0; k < tricks; k++) link();
        }
      } else if (e.type === 'grind') {
        g.grinds++; e.points = RULES.grindPoints * g.mult; g.score += e.points;
        charge(RULES.turboGrind); link();
      } else if (e.type === 'railpop') {
        const ride = Math.round(e.distance * RULES.grindPerMetre);
        e.points = ride * g.mult; g.score += e.points;
        recordTrick(e.name, RULES.grindPoints + ride);
      } else if (e.type === 'flip') { e.points = FLIP_POINTS * g.mult;
      } else if (e.type === 'grab') { e.points = GRAB_POINTS * g.mult;
      } else if (e.type === 'crash') { e.bailed = g.airBank; g.score -= g.airBank; g.airBank = 0; g.phase = 'crashed'; g.crashes++; g.streak = 0; g.combo = 0; g.turbo *= 0.5; g.score = Math.max(0, g.score + RULES.crashPoints); }
      else if (e.type === 'recover') g.phase = 'run';
      ev.push(e);
    }
    // live points: air time and spins tick in while airborne (a wipeout takes them back); speed and hard carves pay
    // by the second on the snow and trickle the turbo meter
    if (s.airborne && g.phase === 'run') {
      const live = airPoints(s.airTime, s.offRamp, s.popped, s.spins, s.grabs, s.flips) * g.mult;
      if (live > g.airBank) { g.score += live - g.airBank; g.airBank = live; }
    } else if (!s.airborne) g.airBank = 0;
    if (g.phase === 'run' && !s.airborne && s.crashT <= 0) {
      const R = RULES, turboOn = s.turboT > 0;
      let pps = 0;
      if (s.speed > R.speedFrom) { pps += Math.min(R.speedPointsMax, R.speedPoints + (s.speed - R.speedFrom) * 6) * (turboOn ? 2 : 1); charge(R.speedTurbo * dt); }
      if (Math.abs(s.heading) > R.carveEdge && s.speed > R.carveMinSpeed) { pps += R.carvePoints; charge(R.carveTurbo * dt); }
      g.styleAcc += pps * g.mult * dt;
      if (g.styleAcc >= 1) { const p = Math.floor(g.styleAcc); g.styleAcc -= p; g.score += p; g.style += p; }
    }
    // a close shave past a tree or rock
    if (g.phase === 'run' && s.crashT <= 0) {
      const o = nearMiss(course, d0, s.d, s.x, s.ground + s.air);
      if (o) {
        // a second shave straight after the first (the gap between a pair): THREADED!, double points
        const thread = g.runTime - g.lastNearT <= RULES.threadTime, points = RULES.nearMissPoints * (thread ? 2 : 1) * g.mult;
        g.lastNearT = g.runTime; g.score += points; g.nearMisses++; if (thread) g.threads++; charge(RULES.turboNear);
        boostSkier(s, PHYS.nearKick);
        ev.push({ type: 'nearmiss', obstacle: o, points, thread, boosted: true, side: o.x >= s.x ? 1 : -1 }); link();
      }
    }
    // gates crossed this step
    while (g.gateIndex < course.gates.length && course.gates[g.gateIndex].d <= s.d) {
      const gate = course.gates[g.gateIndex++];
      if (gate.d < d0 - 1e-6) continue;
      // where the skier crossed the gate line
      const t = s.d > d0 ? (gate.d - d0) / (s.d - d0) : 1, xAt = s.x - (1 - t) * s.speed * Math.sin(s.heading) * dt;
      if (Math.abs(xAt - gate.x) <= gate.half) {
        g.gatesPassed++; g.streak++; g.bestStreak = Math.max(g.bestStreak, g.streak);
        // brushing a flag on the way through is a GATE SMASH: a bonus and a little more turbo
        // (the pole on that side snaps flat in a burst of splinters)
        const smash = Math.abs(xAt - gate.x) >= gate.half - RULES.smashEdge, side = xAt >= gate.x ? 1 : -1; if (smash) g.smashes++;
        const points = (RULES.gatePoints + Math.min(g.streak - 1, RULES.streakMax) * RULES.streakPoints + (smash ? RULES.smashPoints : 0)) * g.mult;
        g.score += points; charge(RULES.turboGate + (smash ? RULES.turboSmash : 0));
        ev.push({ type: 'gate', gate, passed: true, points, streak: g.streak, smash, side });
        link();
      } else {
        // a miss breaks the chain: the gate streak and the combo both go (broke = the multiplier that was lost, 0 if there was none)
        const broke = g.mult > 1 ? g.mult : 0, streak = g.streak;
        g.gatesMissed++; g.streak = 0; g.combo = 0; g.penalty += RULES.missPenalty;
        ev.push({ type: 'gate', gate, passed: false, penalty: RULES.missPenalty, broke, streak, side: xAt >= gate.x ? 1 : -1 });
      }
    }
    while (g.checkpointIndex < checkpoints.length && checkpoints[g.checkpointIndex].d <= s.d) {
      const cp = checkpoints[g.checkpointIndex++];
      const time = g.time - dt * (s.d - cp.d) / Math.max(1e-6, s.d - d0);
      const sector = { name: cp.name, index: g.checkpointIndex, split: time - g.sectorStart, time };
      g.splits.push(sector); g.sectorStart = time; ev.push({ type: 'checkpoint', ...sector });
    }
    g.topSpeed = Math.max(g.topSpeed, s.speed);
    if (s.d >= course.length) {
      if (s.airborne) {
        g.score -= g.airBank;
        g.airBank = 0;
        resetTricks(s);
      }
      const time = g.time, bonus = finishBonus(time);
      g.score += bonus;
      const prev = g.best;
      const isBest = !prev || g.score > prev.score || (g.score === prev.score && time < prev.time);
      const previousFastest = prev?.fastest ?? prev?.time ?? Infinity;
      const isFastest = time < previousFastest;
      g.result = { time, score: g.score, bonus, gatesPassed: g.gatesPassed, gatesMissed: g.gatesMissed, gates: course.gates.length, crashes: g.crashes, isBest, isFastest, bestAir: g.bestAir, bestSpin: g.bestSpin, spins: g.spins, bestCombo: g.bestCombo, bestMult: comboMult(g.bestCombo), nearMisses: g.nearMisses, topSpeed: g.topSpeed, grabs: g.grabs, turbos: g.turbos,
        first: !prev, bestStreak: g.bestStreak, bestTrick: g.bestTrick ? g.bestTrick.name : '', smashes: g.smashes,
        flips: g.flips, grinds: g.grinds, splits: g.splits.slice(), finalSplit: time - g.sectorStart };
      Object.assign(g.result, gradeInfo(g.result));
      const highScore = isBest ? { time, score: g.score } : prev;
      g.best = { ...highScore, fastest: Math.min(time, previousFastest) };
      g.phase = 'finished'; s.crashT = 0;
      ev.push({ type: 'finish', result: g.result });
    }
    return ev;
  };
  return g;
}
