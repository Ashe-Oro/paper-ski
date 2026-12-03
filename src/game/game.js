// Paper Ski: the run. Phases, countdown, gates, scoring, crashes, the finish. Pure (game.test.js).
import { centreX, FINISH_HALF, nextGate, nextRamp, featureHeight, nearMissOnSegment, pointOnLeg } from './course.js';
import { createSkier, stepSkier, resetTricks, boostSkier, flightValue, landingPoints, trickPoints, PHYS, GRAB_POINTS, FLIP_POINTS, BIG_AIR_TIME } from './physics.js';

export const RULES = {
  countdown: 3.0,       // seconds of 3-2-1 before GO
  gatePoints: 100, streakPoints: 20, streakMax: 5,
  missPenalty: 2.0,     // seconds added to the clock for a missed gate
  parTime: 240, timePoints: 200,
  // The chain stays open 5.5 s after its last link: the longest gate gap on the mountains is about 190 m, a little
  // under 5 s in a tuck (38.5 m/s), so a clean gate-only line in a tuck is one chain from gate to gate.
  comboWindow: 5.5, comboStep: 2, multMax: 5,
  // An action only becomes a LINK (and only then raises the multiplier and re-opens the window) when it is worth at
  // least this much on its own. A gate (100+), a rail mount (125), a kicker or big-air landing (50+) and any full-value
  // trick clear it; a flat Space hop (3-4 points of air, 8-16 for a 4 % flat-hop trick) never does.
  linkMin: 50,
  nearMissPoints: 25, smashPoints: 100, smashEdge: 0.9, bigAir: BIG_AIR_TIME,
  grindPoints: 125, grindPerMetre: 8, timedPopPoints: 250,
  switchPoints: 75, switchMax: 3,   // a stance switch on a rail: paid (and linked) for the first three on each rail
  fullTurboPoints: 2000, // multiplied trick and grind points banked for one full meter
  threadTime: 1.0,
  // v1.7.0 calibration (scripts/grade-routes.mjs, all three mountains). With the 5.5 s window a clean tuck through
  // every gate is ONE chain at x5: about 75,000 points with no trick at all. The freestyle route banks 260-290,000.
  // So A sits above the best no-trick line and S well above it; B is a clean descent (a cruise through every gate is
  // about 25,000). Every stamp also has a crash cap, and the top two need a real bank of tricks or grinds in one
  // chain: racing the gates alone, however cleanly, tops out at B, and a run that keeps crashing is a C whatever it
  // scored (the 9-crash tuck-only run QA stamped B in v1.6 scores about 8,400 here: C twice over).
  grades: [['S', 150000, 0.9], ['A', 90000, 0.8], ['B', 20000, 0.7]],
  maxCrashes: { S: 2, A: 3, B: 4 },
  skillBank: { S: 2500, A: 500, B: 0 },
  sTime: 190,
};
// the S row's own names (the finish card and older checks read these)
RULES.sMaxCrashes = RULES.maxCrashes.S; RULES.sSkillBank = RULES.skillBank.S;

/** Why a grade is refused, or '' when the run has earned it: 'score' | 'gates' | 'time' | 'crashes' | 'tricks'. */
export function gradeShortfall(grade, { score = 0, gatesPassed = 0, gates = 0, time = Infinity, crashes = 0, bestSkillBank = 0 } = {}) {
  const row = RULES.grades.find(([g]) => g === grade);
  if (!row) return '';
  const share = gates > 0 ? gatesPassed / gates : 1;
  if (share < row[2] - 1e-9) return 'gates';
  if (score < row[1]) return 'score';
  if (grade === 'S' && time > RULES.sTime) return 'time';
  if (crashes > RULES.maxCrashes[grade]) return 'crashes';
  if (bestSkillBank < RULES.skillBank[grade]) return 'tricks';
  return '';
}

/** The best stamp the run has earned. S also requires a fast clock. Every stamp has a crash cap; S and A need a trick bank. */
export function gradeFor(run = {}) {
  for (const [grade] of RULES.grades) if (!gradeShortfall(grade, run)) return grade;
  return 'C';
}

/**
 * The next rail worth jumping for: ahead of a skier on the snow, within reach of a hop (`ahead` metres, more at speed)
 * and close enough across the hill to line up. null in the air, on a rail, or with none coming. The HUD's approach cue.
 */
export function railCue(course, s, { ahead = 40, across = 6 } = {}) {
  if (s.airborne || s.rail || s.crashT > 0) return null;
  const reach = Math.max(ahead, s.speed * 1.4);
  let best = null;
  for (const rail of course.rails || []) {
    const gap = rail.d - s.d;
    if (gap <= 0 || gap > reach || Math.abs(rail.x - s.x) > across) continue;
    if (!best || rail.d < best.d) best = rail;
  }
  return best;
}
/** How many of `gates` a grade asks for ('C' asks for none). */
export function gatesFor(grade, gates) { const row = RULES.grades.find(([g]) => g === grade); return row ? Math.ceil(row[2] * gates - 1e-9) : 0; }
/**
 * The grade and what held it down: { grade, byScore (what this run would have earned with all gates), capped (the gates held it
 * down), need (gates to pass for the next stamp up that the score already deserves; 0 when not capped) }.
 */
export function gradeInfo(run = {}) {
  const { gates = 0 } = run;
  const order = ['C', 'B', 'A', 'S'], grade = gradeFor(run), byScore = gradeFor({ ...run, gatesPassed: gates });
  const capped = order.indexOf(byScore) > order.indexOf(grade), next = capped ? order[order.indexOf(grade) + 1] : '';
  return { grade, byScore, capped, next, need: capped ? gatesFor(next, gates) : 0 };
}
/** A trick's name for the finish card: the turns and the grabs of one flight (mask: 1 = mute, 2 = tail). '' for plain air. */
export function trickLabel(spins = 0, mask = 0, flips = 0) {
  const grabs = [mask & 1 ? 'MUTE' : '', mask & 2 ? 'TAIL' : ''].filter(Boolean);
  const flip = flips > 1 ? `${flips} FRONT FLIPS` : flips ? 'FRONT FLIP' : '';
  return [spins > 0 ? String(spins * 360) : '', flip, grabs.length ? `${grabs.join(' + ')} GRAB` : ''].filter(Boolean).join(' ');
}

/** The score multiplier for a combo count. */
export function comboMult(combo) { return Math.min(RULES.multMax, 1 + Math.floor(combo / RULES.comboStep)); }


export function formatTime(t) {
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

/** The finish bonus for a clock time (seconds, penalties included). */
export function finishBonus(time) { return Math.max(0, Math.round((RULES.parTime - time) * RULES.timePoints)); }

// A mounting skier can change direction at the rail. Sample the leg that
// actually crossed the line, including when a crash cut the tick short.
function crossing(path, d) {
  let from = path[0];
  for (let i = 1; i < path.length; i++) {
    const to = path[i];
    if (d <= to.d) {
      const f = to.d > from.d ? Math.max(0, (d - from.d) / (to.d - from.d)) : 0;
      return pointOnLeg(from, to, f);
    }
    from = to;
  }
  return from;
}

export function createGame(course, { best = null, testMode = false } = {}) {
  const checkpoints = course.checkpoints || [];
  // links: tricks still in the air (the chain cannot bank under them); comboLinks: those of them that raised the combo
  const emptyFlight = () => ({ points: 0, links: 0, comboLinks: 0, flips: 0, spins: 0, grabs: 0, grabMask: 0 });
  const emptyChain = () => ({ combo: 0, chainPoints: 0, chainTime: 0, chainSkill: 0, chainBestTrick: null, flight: emptyFlight() });
  let invincible = false;
  const initialRun = () => ({
    skier: createSkier(0), clock: 0, penalty: 0, countdown: 0, runTime: 0, result: null,
    score: 0, ...emptyChain(), bestCombo: 0, bestSkillBank: 0, debugRun: testMode || invincible,
    gatesPassed: 0, gatesMissed: 0, streak: 0, bestStreak: 0, gateIndex: 0, smashes: 0,
    topSpeed: 0, turbo: 0, turbos: 0, crashes: 0,
    bestAir: 0, bestSpin: 0, bestTrick: null, spins: 0, flips: 0, grabs: 0, grinds: 0,
    nearMisses: 0, threads: 0, lastNearT: -9, checkpointIndex: 0, splits: [], sectorStart: 0,
  });
  const g = {
    ...initialRun(), course, phase: 'title', best,
    get invincible() { return invincible; },
    set invincible(value) { invincible = !!value; if (invincible) g.markDebug(); },
    markDebug() { g.debugRun = true; },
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
    g.markDebug(); Object.assign(g, emptyChain());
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
  const trackChainTrick = (name, worth) => {
    if ((g.combo || g.chainPoints) && (!g.chainBestTrick || worth > g.chainBestTrick.worth)) g.chainBestTrick = { name, worth };
  };

  /**
   * Add an action's points to the open chain. Only an action worth RULES.linkMin or more is a link: it raises the
   * combo and re-opens the chain window. Smaller change (a flat hop, a 4 % flat-hop trick) rides along at the
   * multiplier the chain already has. Returns whether it linked.
   */
  function addAction(points, events, { skill = false } = {}) {
    const before = g.mult, linked = points >= RULES.linkMin;
    g.chainPoints += points;
    if (skill) g.chainSkill += points;
    if (!linked) return false;
    g.combo++;
    g.chainTime = RULES.comboWindow;
    if (g.mult > before) events.push({ type: 'combo', mult: g.mult });
    return true;
  }
  function bank(events) {
    if (!g.combo && !g.chainPoints) return;
    const base = g.chainPoints, mult = g.mult, points = base * mult;
    const skill = g.chainSkill * mult;
    g.score += points;
    g.bestCombo = Math.max(g.bestCombo, g.combo);
    g.bestSkillBank = Math.max(g.bestSkillBank, skill);
    if (g.chainBestTrick && (!g.bestTrick || g.chainBestTrick.worth > g.bestTrick.worth)) g.bestTrick = g.chainBestTrick;
    const previous = g.turbo;
    g.turbo = Math.min(1, previous + skill / RULES.fullTurboPoints);
    events.push({ type: 'bank', points, base, mult });
    if (previous < 1 && g.turbo === 1) events.push({ type: 'turbofull' });
    Object.assign(g, emptyChain());
  }

  /**
   * Simulate dt. The official race clock is simulated time: it advances by exactly the physics time stepped, never by
   * wall time, so a slow or software-rendered frame (which steps less physics) cannot add seconds to a run.
   */
  g.step = (dt, input = {}) => {
    const clockDt = dt;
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
    g.clock += clockDt; g.runTime += dt; if (s.speed > g.topSpeed) g.topSpeed = s.speed;
    const d0 = s.d, railDistance = s.rail ? s.grindDistance : 0;
    const featureFlight = s.offRamp || s.fromRail;
    const runningFrom = g.phase === 'crashed' ? s.crashT / dt : 0;
    g.chainTime = Math.max(0, g.chainTime - dt);
    if (g.phase === 'run' && input.turbo && !input.brake && g.turbo >= 1 && s.turboT <= 0) {
      g.turbo = 0; g.turbos++;
      s.turboT = PHYS.turboTime; s.speed = Math.min(PHYS.maxSpeed, s.speed + PHYS.turboKick);
      ev.push({ type: 'turbo' });
    }
    let landing, mount, exit, crash, swap;
    const path = [];
    const physics = stepSkier(s, input, course, dt, { invincible: g.invincible, stopAtFinish: true, path });
    for (const e of physics) {
      if (e.type === 'spin' || e.type === 'grab' || e.type === 'flip') {
        const f = g.flight;
        let worth;
        if (e.type === 'spin') {
          f.spins++; worth = trickPoints(f.spins) - trickPoints(f.spins - 1);
        } else if (e.type === 'grab') {
          f.grabs++; f.grabMask |= e.kind === 'tail' ? 2 : 1; worth = GRAB_POINTS;
        } else {
          f.flips++; worth = FLIP_POINTS;
        }
        e.points = flightValue(worth, featureFlight);
        f.points += e.points; f.links++;
        if (addAction(e.points, ev, { skill: true })) f.comboLinks++;
      } else if (e.type === 'land') {
        landing = e;
        const f = g.flight;
        e.big = e.popped && e.airTime >= RULES.bigAir;
        // A hop off a drop can earn big air without a lip pop. Its actual
        // airtime is known at touchdown, so settle surviving tricks here.
        if (e.big && !e.ramp && !e.fromRail) {
          const full = trickPoints(f.spins) + GRAB_POINTS * f.grabs + FLIP_POINTS * f.flips;
          g.chainSkill += full - f.points; g.chainPoints += full - f.points; f.points = full;
        }
        const air = landingPoints(e);
        if (air) addAction(air, ev);
        e.points = g.flight.points + air;
      } else if (e.type === 'grind') {
        mount = e; e.points = RULES.grindPoints;
        addAction(e.points, ev, { skill: true });
      } else if (e.type === 'railpop') {
        exit = e;
        e.points = e.timed ? RULES.timedPopPoints : 0;
        if (e.timed) addAction(e.points, ev, { skill: true });
      } else if (e.type === 'railswitch') {
        // Active grinding: the first few stance switches on a rail each pay and link. More are free style.
        swap = e; e.points = e.n <= RULES.switchMax ? RULES.switchPoints : 0;
        if (e.points) addAction(e.points, ev, { skill: true });
      } else if (e.type === 'crash') {
        crash = e; // Settle any lines crossed before the impact first.
        continue;
      } else if (e.type === 'recover') g.phase = 'run';
      ev.push(e);
    }
    // Points grow with the actual ride. Only a mount and a timed pop add links.
    if ((s.rail || exit) && g.combo) {
      const distance = exit ? exit.distance : s.grindDistance;
      const ride = Math.round(distance * RULES.grindPerMetre) - Math.round(railDistance * RULES.grindPerMetre);
      g.chainPoints += ride; g.chainSkill += ride;
      g.chainTime = RULES.comboWindow;
    }
    // A close shave pays a small flat award. It does not refresh the chain or fuel turbo.
    if (g.phase === 'run') {
      for (let i = 1; i < path.length; i++) {
        const shave = nearMissOnSegment(course, path[i - 1], path[i]);
        if (!shave || shave.obstacle === crash?.obstacle) continue;
        const at = crossing(path, shave.obstacle.d);
        if (at.t < runningFrom || (crash && at.t >= path.at(-1).t)) continue;
        const thread = g.runTime - g.lastNearT <= RULES.threadTime;
        const points = RULES.nearMissPoints * (thread ? 2 : 1);
        g.lastNearT = g.runTime; g.score += points; g.nearMisses++; if (thread) g.threads++;
        ev.push({ type: 'nearmiss', ...shave, points, thread });
        break;
      }
    }
    // gates crossed this step
    let missedGate = false;
    while (g.gateIndex < course.gates.length && course.gates[g.gateIndex].d <= s.d) {
      const gate = course.gates[g.gateIndex++];
      if (gate.d < d0 - 1e-6) continue;
      // where the skier crossed the gate line
      const { t, x: xAt } = crossing(path, gate.d);
      if (t >= runningFrom && (!crash || t < path.at(-1).t) && Math.abs(xAt - gate.x) <= gate.half) {
        g.gatesPassed++; g.streak++; g.bestStreak = Math.max(g.bestStreak, g.streak);
        // brushing a flag on the way through is a GATE SMASH: a bonus for the chain
        // (the pole on that side snaps flat in a burst of splinters)
        const smash = Math.abs(xAt - gate.x) >= gate.half - RULES.smashEdge, side = xAt >= gate.x ? 1 : -1; if (smash) g.smashes++;
        const points = RULES.gatePoints + Math.min(g.streak - 1, RULES.streakMax) * RULES.streakPoints + (smash ? RULES.smashPoints : 0);
        addAction(points, ev);
        ev.push({ type: 'gate', gate, passed: true, points, streak: g.streak, smash, side });
      } else {
        // a miss breaks the chain: the gate streak and the combo both go (broke = the multiplier that was lost, 0 if there was none)
        const broke = g.combo ? g.mult : 0, bailed = g.chainPoints * g.mult, streak = g.streak;
        missedGate = true;
        Object.assign(g, emptyChain());
        g.gatesMissed++; g.streak = 0; g.penalty += RULES.missPenalty;
        ev.push({ type: 'gate', gate, passed: false, penalty: RULES.missPenalty, broke, bailed, streak, side: xAt >= gate.x ? 1 : -1 });
      }
    }
    if (crash) {
      crash.bailed = g.chainPoints * g.mult;
      Object.assign(g, emptyChain());
      g.phase = 'crashed'; g.crashes++; g.streak = 0; g.turbo *= 0.5;
      ev.push(crash);
    }
    // The crossing can forfeit the very trick that touched down on this step.
    const clean = !missedGate && g.phase === 'run';
    if (landing) {
      const f = g.flight;
      landing.spins = f.spins; landing.flips = f.flips; landing.grabs = f.grabs; landing.grabMask = f.grabMask;
      landing.trick = f.points; landing.mult = g.mult;
      landing.big &&= clean;
      landing.boosted = clean && f.points > 0 && (landing.ramp || landing.fromRail || landing.big);
      if (clean) {
        g.bestAir = Math.max(g.bestAir, landing.airTime);
        g.bestSpin = Math.max(g.bestSpin, f.spins);
        g.spins += f.spins; g.grabs += f.grabs; g.flips += f.flips;
        if (f.points) trackChainTrick(trickLabel(f.spins, f.grabMask, f.flips), f.points);
        if (landing.boosted) boostSkier(s, PHYS.trickKick);
      } else landing.points = 0;
      g.flight = emptyFlight();
    }
    if (mount) {
      if (clean) g.grinds++;
      else mount.points = 0;
    }
    if (swap && !clean) swap.points = 0;
    if (exit) {
      exit.boosted = clean && exit.timed;
      if (exit.boosted) boostSkier(s, PHYS.railKick);
      if (clean) trackChainTrick(exit.name, RULES.grindPoints + Math.round(exit.distance * RULES.grindPerMetre) + exit.points);
      else exit.points = 0;
    }
    const unresolvedRide = s.rail || (s.airborne && s.fromRail);
    // A deliberate flight (a pop, a rail exit) banks the chain when it lands. Rolling off a lip or a drop without a
    // pop is not a move: it neither links nor banks, so a clean gate-only line stays one chain over the kickers.
    const settles = landing && !landing.onRail && (landing.popped || landing.fromRail);
    if (settles || (!g.flight.links && !unresolvedRide && g.chainTime <= 0)) bank(ev);
    while (g.checkpointIndex < checkpoints.length && checkpoints[g.checkpointIndex].d <= s.d) {
      const cp = checkpoints[g.checkpointIndex++];
      const time = g.time - clockDt * (1 - crossing(path, cp.d).t);
      const sector = { name: cp.name, index: g.checkpointIndex, split: time - g.sectorStart, time };
      g.splits.push(sector); g.sectorStart = time; ev.push({ type: 'checkpoint', ...sector });
    }
    g.topSpeed = Math.max(g.topSpeed, s.speed);
    if (s.d >= course.length) {
      const xAtFinish = crossing(path, course.length).x;
      if (Math.abs(xAtFinish - centreX(course.length)) > FINISH_HALF) {
        // Hold at the stripe. Lateral steering remains live so a wide skier can enter the finish lane.
        s.d = course.length;
        return ev;
      }
      if (s.airborne) {
        // An unfinished trick cannot bank. Keep earlier gate and grind actions.
        g.chainPoints -= g.flight.points;
        g.chainSkill -= g.flight.points;
        g.combo -= g.flight.comboLinks;
        g.flight = emptyFlight();
        resetTricks(s);
      }
      bank(ev);
      const time = g.time, bonus = finishBonus(time);
      g.score += bonus;
      const prev = g.best;
      const isBest = !g.debugRun && (!prev || g.score > prev.score || (g.score === prev.score && time < prev.time));
      const previousFastest = prev?.fastest ?? prev?.time ?? Infinity;
      const isFastest = !g.debugRun && time < previousFastest;
      const finishBank = ev.find(e => e.type === 'bank')?.points || 0;
      g.result = { time, finishBank, score: g.score, bonus, gatesPassed: g.gatesPassed, gatesMissed: g.gatesMissed, gates: course.gates.length, crashes: g.crashes, isBest, isFastest, bestAir: g.bestAir, bestSpin: g.bestSpin, spins: g.spins, bestCombo: g.bestCombo, bestMult: comboMult(g.bestCombo), nearMisses: g.nearMisses, topSpeed: g.topSpeed, grabs: g.grabs, turbos: g.turbos,
        debugRun: g.debugRun, bestSkillBank: g.bestSkillBank, first: !prev, bestStreak: g.bestStreak, bestTrick: g.bestTrick ? g.bestTrick.name : '', smashes: g.smashes,
        flips: g.flips, grinds: g.grinds, splits: g.splits.slice(), finalSplit: time - g.sectorStart };
      Object.assign(g.result, gradeInfo(g.result));
      const highScore = isBest ? { time, score: g.score } : prev;
      if (!g.debugRun) g.best = { ...highScore, fastest: Math.min(time, previousFastest) };
      g.phase = 'finished'; s.crashT = 0;
      ev.push({ type: 'finish', result: g.result });
    }
    return ev;
  };
  return g;
}
