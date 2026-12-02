// Paper Ski: the skier's physics. Pure functions over a plain state object (physics.test.js).
// Arcade model: the skier slides down the fall line, carving turns the heading away from it (slower, sideways),
// tuck cuts drag, snowplow brakes, Space pops into the air (ramps and moguls throw the skier further).
import { centreX, featureHeight, rampAt, railX, cellOf, hitObstacle, HALF_W, EDGE } from './course.js';

export const PHYS = {
  pull: 9.0,            // acceleration down the fall line (m/s^2): up to speed in a couple of seconds
  drag1: 0.15, drag2: 0.01704,       // normal stance: terminal 19 m/s (reads ~82 km/h on the HUD)
  tuck1: 0.10, tuck2: 0.0116, tuckPush: 12,   // a tuck on packed snow settles at 38.5 m/s (~166 km/h)
  brake: 11.0, brakeV: 0.5, brakeFloor: 2.6,    // snowplow: strong, down to a crawl
  carveDrag: 0.17,      // extra drag per radian of heading per m/s
  maxHeading: 0.62,     // radians off the fall line at full steer
  headingRate: 5.2, steerRate: 12, airSteer: 0.2, trickStraighten: 0.3,   // trick air: Left / Right spin, the flight squares up to the fall line
  gravity: 13,          // in the air, relative to the slope
  jump: 4.9, rampPop: 3.4, lipBoost: 1.0, lipMax: 7.5, popMax: 11.3, popSpeed: 0.04, popTurbo: 0.7,   // ramps are explosive: 2 s and more of hang time when popped
  coyote: 0.3,          // Space this long after rolling off a lip still pops the jump
  spinRate: Math.PI * 2 / 0.78, spinAccel: 26, spinTuck: 1.32,   // tucking in the air spins faster (a 1080 needs it)   // the air trick: hold Left / Right to spin, about 0.8 s a turn
  spinSnap: 0.3,        // seconds before touchdown the spin stops listening and squares up for the landing
  spinSafe: 1.20,       // within 69 degrees of straight or switch is landable
  flipTime: 0.62, flipSafe: 1.05,   // a committed front flip, with 60 degrees of landing forgiveness
  railReach: 2.2, railAirReach: 2.7, railCatch: 0.42, railPop: 5.8,
  railKick: 5.8, trickKick: 4.5, nearKick: 3.5, boostTime: 0.85, maxSpeed: 53,
  edgeArm: 0.34, edgeWindow: 0.7, edgeBleed: 0.05, edgeMinSpeed: 8,   // snapping from one hard carve to the other: the edges bite
  turboPush: 10.5, turboKick: 5, turboTime: 3.0,   // extra thrust sustains a ~205 km/h turbo tuck
  airPull: 0.25, airDrag: 0.06,   // in the air: a share of the pull, a little drag (a flight holds its speed, it does not add much)
  softDrag: 0.8,       // per metre off the piste
  crashTime: 1.25, invulnTime: 1.6, recoverSpeed: 5,
  minAir: 0.12,         // a hop shorter than this never counts as air
  grabHold: 0.3,        // seconds a grab (Up = mute, Down = tail, in trick air) must be held to count
};

/** What the HUD speedometer reads for a speed in m/s: arcade km/h (a little generous, like every arcade racer). */
export const KMH = 4.32;
export const kmh = (v) => Math.round(v * KMH);

export function createSkier(d = 0, x = centreX(d)) {
  return { x, d, speed: 0, heading: 0, steer: 0, tuck: false, brake: false,
    air: 0, vy: 0, ground: 0, groundVy: 0, airborne: false, airTime: 0, offRamp: false, popped: false, fromRail: false,
    crashT: 0, invuln: 0, spin: 0, turboT: 0,
    spinA: 0, spinV: 0, spins: 0, lipT: 9, edgeSide: 0, edgeT: 9,
    grab: '', grabT: 0, grabMask: 0, grabs: 0, flipA: 0, flipActive: false, flips: 0,
    rail: null, lastRail: null, railOffset: 0, railLift: 0, grindName: '', grindDistance: 0, boostT: 0 };
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const TURN = Math.PI * 2;

export function boostSkier(s, kick) {
  s.speed = Math.min(PHYS.maxSpeed, s.speed + kick);
  s.boostT = PHYS.boostTime;
}

export function resetTricks(s) {
  s.spinA = 0; s.spinV = 0; s.spins = 0;
  s.flipA = 0; s.flipActive = false; s.flips = 0;
  s.grab = ''; s.grabT = 0; s.grabMask = 0; s.grabs = 0;
}

function catchRail(s, course, height) {
  if (s.airborne && s.vy > 0) return null;
  let best = null, gap = s.airborne ? PHYS.railAirReach : PHYS.railReach;
  const rails = course.railCells ? course.railCells.get(cellOf(s.d)) : course.rails;
  if (!rails) return null;
  for (const rail of rails) {
    if (rail === s.lastRail || s.d < rail.d || s.d >= rail.d + rail.len) continue;
    if (height > rail.h + PHYS.railCatch) continue;
    const offset = Math.abs(s.x - railX(rail, s.d));
    if (offset <= gap) { best = rail; gap = offset; }
  }
  return best;
}

/**
 * Advance the skier by dt seconds. Jump and flip are presses, steer, tuck, brake and grab are held.
 * opts: { invincible, coast (after the finish line: no input, snowplow to a stop) }.
 * Left / Right spin, E grabs, Q starts a forward flip. Up/Down retain their original ramp grabs.
 */
export function stepSkier(s, input, course, dt, opts = {}) {
  const ev = [], P = PHYS;
  const crashed = s.crashT > 0;
  let steerIn = clamp(input.steer || 0, -1, 1), tuck = !!input.tuck, brake = !!input.brake, jump = !!input.jump;
  if (crashed || opts.coast) { steerIn = 0; tuck = false; jump = false; brake = !!opts.coast; }
  if (brake) tuck = false;
  s.tuck = tuck; s.brake = brake;
  s.steer += (steerIn - s.steer) * (1 - Math.exp(-dt * P.steerRate));
  if (Math.abs(s.steer) < 1e-4) s.steer = 0;

  // heading follows the steering (weakly in the air), speed follows the slope
  const trickAir = s.airborne && (s.offRamp || s.popped || s.fromRail);
  const authority = s.airborne ? (trickAir ? P.trickStraighten : P.airSteer) : 1;
  // A popped trick flies straight. On a natural lip or rail exit the player can still aim the landing.
  const steerShare = trickAir ? (s.popped ? 0 : 0.48) : 1;
  const target = crashed ? s.heading : s.steer * P.maxHeading * steerShare;
  s.heading += (target - s.heading) * (1 - Math.exp(-dt * P.headingRate * authority));
  if (s.rail) s.heading = Math.atan2(s.rail.endX - s.rail.x, s.rail.len);
  // edge grip: snapping from a hard carve one way to a hard carve the other bites (a short speed bleed, an event)
  s.edgeT += dt;
  if (!s.airborne && !s.rail && !crashed && Math.abs(s.heading) > P.edgeArm) {
    const side = Math.sign(s.heading);
    if (s.edgeSide === -side && s.edgeT < P.edgeWindow && s.speed > P.edgeMinSpeed) { s.speed *= 1 - P.edgeBleed; ev.push({ type: 'edge', dir: side }); }
    s.edgeSide = side; s.edgeT = 0;
  } else if (s.airborne || crashed) s.edgeSide = 0;
  const u = Math.abs(s.x - centreX(s.d)), soft = Math.max(0, u - HALF_W);
  let a;
  if (crashed) a = -s.speed * 3.2;
  else if (s.airborne) a = P.pull * P.airPull * Math.cos(s.heading) - P.airDrag * s.speed;
  else {
    const turbo = s.turboT > 0, slick = tuck || turbo;
    const d1 = slick ? P.tuck1 : P.drag1, d2 = slick ? P.tuck2 : P.drag2;
    a = P.pull * Math.cos(s.heading) + (tuck ? P.tuckPush : 0) + (turbo ? P.turboPush : 0) - d1 * s.speed - d2 * s.speed * s.speed;
    a -= P.carveDrag * Math.abs(s.heading) * s.speed;
    a -= P.softDrag * soft * Math.min(1, s.speed / 6);
    if (brake) a -= s.speed > P.brakeFloor ? P.brake + P.brakeV * s.speed : 0;
    if (opts.coast) a = -(2.5 + 0.9 * s.speed);   // past the finish: a long snowplough to a stop
  }
  if (s.turboT > 0) s.turboT = crashed ? 0 : Math.max(0, s.turboT - dt);
  s.boostT = Math.max(0, s.boostT - dt);
  s.speed = clamp(s.speed + a * dt, 0, P.maxSpeed);
  if (brake && !opts.coast && s.speed < P.brakeFloor && a < 0) s.speed = Math.min(s.speed - a * dt, P.brakeFloor);

  const d0 = s.d;
  s.x += s.speed * Math.sin(s.heading) * dt;
  s.d += s.speed * Math.cos(s.heading) * dt;
  // the hard edge of the run: pushed back toward the piste
  const c = centreX(s.d), off = s.x - c;
  if (Math.abs(off) > EDGE) { s.x = c + Math.sign(off) * EDGE; if (Math.sign(s.heading) === Math.sign(off)) s.heading *= 0.5; }

  // Keep the arrival offset and ease the boots onto the rail. A popped rail cannot catch its own pop-off.
  let pop = null;
  if (s.rail) {
    const rail = s.rail;
    s.grindDistance += Math.max(0, Math.min(s.d, rail.d + rail.len) - d0);
    const settle = Math.exp(-dt * 18);
    s.railOffset *= settle; s.railLift *= settle;
    s.x = railX(rail, s.d) + s.railOffset;
    if (jump || s.d >= rail.d + rail.len) {
      pop = rail; s.lastRail = rail; s.rail = null;
      boostSkier(s, P.railKick);
      ev.push({ type: 'railpop', rail, name: s.grindName, distance: s.grindDistance, boosted: true });
      s.grindName = '';
    }
  }
  if (s.lastRail && s.d > s.lastRail.d + s.lastRail.len) s.lastRail = null;

  // Ground, jumps, landings. While descending, check the deck before the snow under it.
  const snow = featureHeight(course, s.d, s.x);
  const nextHeight = s.airborne ? s.ground + s.air + (s.vy - P.gravity * dt) * dt : snow;
  const incoming = !s.rail && !pop && !crashed && !opts.coast && (s.airborne || !jump)
    ? catchRail(s, course, nextHeight) : null;
  const g1 = s.rail ? s.rail.h + s.railLift : incoming ? incoming.h : snow;
  const boardslide = incoming && Math.abs(Math.sin(s.spinA)) > 0.65;
  const popMax = P.popMax + P.popSpeed * s.speed + (s.turboT > 0 ? P.popTurbo : 0);   // faster in = a little more air
  let wipeout = false;
  if (!s.airborne) {
    const gv = dt > 0 ? (g1 - s.ground) / dt : 0;
    const ramp = rampAt(course, d0, s.x);
    const launch = (vy, popped, offRamp, lip) => {
      s.airborne = true; s.fromRail = !!pop; s.popped = popped; s.offRamp = offRamp; s.vy = vy;
      s.air = s.ground - g1 + s.vy * dt; s.airTime = 0; resetTricks(s); s.lipT = lip ? 0 : 9;
      s.flipActive = !!input.flip;
      ev.push({ type: 'jump', ramp: offRamp, ...(lip ? { lip: true } : {}) });
    };
    if (pop) launch(P.railPop, jump, false, false);
    else if (s.rail || incoming) { s.air = 0; s.vy = 0; }
    else if (jump) {
      const off = !!ramp || s.ground > 0.25;
      launch(Math.min(popMax, P.jump + Math.max(0, Math.min(s.groundVy, P.lipMax)) + (off ? P.rampPop : 0)), true, off, false);
    } else if (s.groundVy > 1.2 && gv < s.groundVy - P.gravity * dt - 2.5) {
      // the ground falls away under a rising skier: the lip of a ramp or the crest of a mogul
      launch(Math.min(s.groundVy * (ramp ? P.lipBoost : 1), P.lipMax), false, !!ramp, true);
    } else { s.air = 0; s.vy = 0; }
    s.groundVy = s.rail || incoming || pop ? 0 : gv;
    if (s.airborne && s.air <= 0) { s.airborne = false; s.air = 0; s.vy = 0; }
  } else {
    // a late Space just after rolling off the lip still pops the jump (coyote time)
    if (jump && !s.popped && s.lipT < P.coyote) { s.popped = true; s.vy = Math.min(popMax, s.vy + P.jump + (s.offRamp ? P.rampPop : 0)); ev.push({ type: 'jump', ramp: s.offRamp, late: true }); }
    s.lipT += dt;
    s.vy -= P.gravity * dt;
    s.air += s.ground - g1 + s.vy * dt;   // air is measured above whatever is underneath now
    s.airTime += dt;
    // Hold Left / Right to spin; let go, or come close to the snow, and the spin
    // runs on to a full turn, hurrying if the landing is near
    const tLand = (s.vy + Math.sqrt(Math.max(0, s.vy * s.vy + 2 * P.gravity * Math.max(0, s.air)))) / P.gravity;
    // E grabs on any jump. Up/Down retain the original ramp and mogul shortcuts.
    const explicitGrab = input.grab === 'tail' ? 'tail' : input.grab ? 'mute' : '';
    const rampGrab = s.offRamp ? (brake ? 'tail' : tuck ? 'mute' : '') : '';
    const grab = !crashed && !opts.coast && tLand > 0.17 ? explicitGrab || rampGrab : '';
    if (grab !== s.grab) { s.grab = grab; s.grabT = 0; }
    else if (grab) {
      s.grabT += dt;
      const bit = grab === 'mute' ? 1 : 2;
      if (s.grabT >= P.grabHold && !(s.grabMask & bit)) { s.grabMask |= bit; s.grabs++; ev.push({ type: 'grab', kind: grab, n: s.grabs }); }
    }
    if (!crashed && (s.flipActive || input.flip)) {
      s.flipActive = true;
      const end = (s.flips + 1) * TURN;
      s.flipA = Math.min(end, s.flipA + TURN * dt / P.flipTime);
      if (s.flipA >= end) { s.flips++; s.flipActive = false; ev.push({ type: 'flip', n: s.flips }); }
    }
    if (!crashed) {
      const turn = Math.PI * 2;
      const held = Math.abs(steerIn) > 0.3 && tLand > P.spinSnap;
      let want = 0;
      if (held) want = Math.sign(steerIn) * P.spinRate * (input.tuck ? P.spinTuck : 1);
      else if (s.spinA !== 0 || Math.abs(s.spinV) > 0.01) {
        const dir = Math.sign(s.spinV) || Math.sign(s.spinA) || 1, f = (s.spinA * dir) / turn, part = f - Math.floor(f + 1e-6);
        const goal = (part > 0.3 ? Math.ceil(f - 1e-6) : Math.floor(f + 1e-6)) * turn * dir, left = goal - s.spinA;
        if (Math.abs(left) < 0.03) { s.spinA = goal; s.spinV = 0; want = 0; }
        else want = Math.sign(left) * Math.min(P.spinRate * 1.8, Math.max(2 + Math.abs(left) * 6, Math.abs(left) / Math.max(0.03, tLand - 0.06)));
      }
      const dv = want - s.spinV, lim = P.spinAccel * (held ? 1 : 2.5) * dt;
      s.spinV += Math.max(-lim, Math.min(lim, dv));
      s.spinA += s.spinV * dt;
      const n = Math.floor(Math.abs(s.spinA) / turn + 0.04);
      if (n > s.spins) { s.spins = n; ev.push({ type: 'spin', n }); }
    }
    if (incoming || s.air <= 0) {
      s.air = 0; s.vy = 0; s.airborne = false; s.groundVy = 0;
      const offAxis = Math.abs(s.spinA - Math.round(s.spinA / Math.PI) * Math.PI);
      const flipTilt = Math.abs(s.flipA - Math.round(s.flipA / TURN) * TURN);
      const spins = s.spins, flips = Math.round(s.flipA / TURN);
      if (s.airTime >= P.minAir && !crashed) {
        if (((!incoming && offAxis > P.spinSafe) || flipTilt > P.flipSafe) && !opts.invincible && !opts.coast) wipeout = true;
        else ev.push({ type: 'land', airTime: s.airTime, ramp: s.offRamp, popped: s.popped, spins, flips,
          grabs: s.grabs, grabMask: s.grabMask, onRail: !!incoming });
      }
      resetTricks(s);
    }
  }
  s.ground = g1;
  if (incoming && !wipeout) {
    s.rail = incoming; s.grindDistance = 0;
    s.railOffset = s.x - railX(incoming, s.d);
    s.railLift = nextHeight - incoming.h;
    s.ground = incoming.h + s.railLift;
    s.grindName = incoming.kind === 'log' ? 'LOG RIDE' : boardslide || Math.abs(steerIn) > 0.4 ? 'BOARDSLIDE' : '50-50';
    ev.push({ type: 'grind', rail: incoming, name: s.grindName });
  }

  // obstacles
  if (s.invuln > 0) s.invuln = Math.max(0, s.invuln - dt);
  if (crashed) {
    s.crashT -= dt; s.spin += dt;
    if (s.crashT <= 0) { s.crashT = 0; s.invuln = P.invulnTime; s.speed = Math.max(s.speed, P.recoverSpeed); s.heading = 0; s.spin = 0; ev.push({ type: 'recover' }); }
  } else if (wipeout || (!opts.invincible && !opts.coast && s.invuln <= 0)) {
    const o = wipeout ? null : hitObstacle(course, d0, s.d, s.x, s.ground + s.air);
    if (o || wipeout) {
      s.crashT = P.crashTime; s.spin = 0; s.speed *= 0.55; s.tuck = s.brake = false; s.turboT = s.boostT = 0;
      if (s.rail) s.lastRail = s.rail;
      s.rail = null; s.grindName = '';
      resetTricks(s);
      ev.push(o ? { type: 'crash', obstacle: o } : { type: 'crash', obstacle: null, wipeout: true });
      // Touching a tree at the instant of touchdown still forfeits the unbanked air score.
      return ev.filter((event) => event.type !== 'land' && event.type !== 'grind');
    }
  }
  return ev;
}

export const SPIN_POINTS = 250;   // per full turn landed, and each extra turn is worth one more of these
export const FLIP_POINTS = 400;   // per forward flip landed
export const GRAB_POINTS = 200;   // per grab held and landed
/** Points for a landing: time in the air, doubled off a ramp or mogul when the player popped it with Space, plus the spins and grabs. */
export function airPoints(airTime, ramp, popped, spins = 0, grabs = 0, flips = 0) {
  if (airTime < 0.45) return 0;
  const base = Math.round(airTime * 10) * 10;
  return (ramp ? base * (popped ? 2 : 1) + 50 : base) + trickPoints(spins) + GRAB_POINTS * grabs + FLIP_POINTS * flips;
}
/** What the callout card says for a grab. */
export function grabName(kind) { return kind === 'tail' ? 'TAIL GRAB!' : 'MUTE GRAB!'; }
/** 360 = 250, 720 = 750, 1080 = 1500: every extra turn pays more than the last. */
export function trickPoints(spins = 0) { return SPIN_POINTS * spins * (spins + 1) / 2; }
/** What the callout card says for a number of full turns. */
export function trickName(spins) { return spins > 0 ? `${spins * 360}!` : ''; }
