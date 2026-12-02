// Paper Ski: the skier's physics. Pure functions over a plain state object (physics.test.js).
// Arcade model: the skier slides down the fall line, carving turns the heading away from it (slower, sideways),
// tuck cuts drag, snowplow brakes, Space pops into the air (ramps and moguls throw the skier further).
import { centreX, featureHeight, rampAt, hitObstacle, HALF_W, EDGE } from './course.js';

export const PHYS = {
  pull: 9.0,            // acceleration down the fall line (m/s^2): up to speed in a couple of seconds
  drag1: 0.15, drag2: 0.01704,       // normal stance: terminal 19 m/s (reads ~82 km/h on the HUD)
  tuck1: 0.10, tuck2: 0.010466, tuckPush: 1.0,   // tuck: terminal 26.5 m/s (~114 km/h)
  brake: 11.0, brakeV: 0.5, brakeFloor: 2.6,    // snowplow: strong, down to a crawl
  carveDrag: 0.17,      // extra drag per radian of heading per m/s
  maxHeading: 0.62,     // radians off the fall line at full steer
  headingRate: 5.2, steerRate: 12, airSteer: 0.2, trickStraighten: 0.3,   // trick air: Left / Right spin, the flight squares up to the fall line
  gravity: 13,          // in the air, relative to the slope
  jump: 4.9, rampPop: 3.4, lipBoost: 1.0, lipMax: 7.5, popMax: 11.3, popSpeed: 0.04, popTurbo: 0.7,   // ramps are explosive: 2 s and more of hang time when popped
  coyote: 0.3,          // Space this long after rolling off a lip still pops the jump
  spinRate: Math.PI * 2 / 0.78, spinAccel: 26, spinTuck: 1.32,   // tucking in the air spins faster (a 1080 needs it)   // the air trick: hold Left / Right to spin, about 0.8 s a turn
  spinSnap: 0.3,        // seconds before touchdown the spin stops listening and squares up for the landing
  spinSafe: 1.75,       // radians off straight (about 100 degrees) you can still land; past that it is a wipeout
  edgeArm: 0.34, edgeWindow: 0.7, edgeBleed: 0.05, edgeMinSpeed: 8,   // snapping from one hard carve to the other: the edges bite
  turboPush: 5.5, turboKick: 3.0, turboTime: 3.0,   // a turbo burst: an instant kick, then seconds of shove on tuck drag, toward ~33 m/s (~143 km/h)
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
    air: 0, vy: 0, ground: 0, groundVy: 0, airborne: false, airTime: 0, offRamp: false, popped: false,
    crashT: 0, invuln: 0, spin: 0, turboT: 0,
    spinA: 0, spinV: 0, spins: 0, lipT: 9, edgeSide: 0, edgeT: 9,
    grab: '', grabT: 0, grabMask: 0, grabs: 0 };
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * Advance the skier by dt seconds. input: { steer: -1..1, tuck, brake, jump (true on the step the key went down) }.
 * opts: { invincible, coast (after the finish line: no input, snowplow to a stop) }.
 * In trick air (off a ramp or a popped mogul) Left / Right spin, Up holds a mute grab and Down a tail grab.
 * Returns events: { type: 'jump', ramp } | { type: 'spin', n } | { type: 'grab', kind, n } | { type: 'land', airTime, ramp, popped, spins, grabs } |
 * { type: 'edge', dir } | { type: 'crash', obstacle | wipeout } | { type: 'recover' }.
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
  const trickAir = s.airborne && s.offRamp;                                    // in trick air Left / Right spin instead
  const authority = s.airborne ? (trickAir ? P.trickStraighten : P.airSteer) : 1;
  const target = crashed ? s.heading : trickAir ? 0 : s.steer * P.maxHeading;
  s.heading += (target - s.heading) * (1 - Math.exp(-dt * P.headingRate * authority));
  // edge grip: snapping from a hard carve one way to a hard carve the other bites (a short speed bleed, an event)
  s.edgeT += dt;
  if (!s.airborne && !crashed && Math.abs(s.heading) > P.edgeArm) {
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
  s.speed = Math.max(0, s.speed + a * dt);
  if (brake && !opts.coast && s.speed < P.brakeFloor && a < 0) s.speed = Math.min(s.speed - a * dt, P.brakeFloor);

  const d0 = s.d;
  s.x += s.speed * Math.sin(s.heading) * dt;
  s.d += s.speed * Math.cos(s.heading) * dt;
  // the hard edge of the run: pushed back toward the piste
  const c = centreX(s.d), off = s.x - c;
  if (Math.abs(off) > EDGE) { s.x = c + Math.sign(off) * EDGE; if (Math.sign(s.heading) === Math.sign(off)) s.heading *= 0.5; }

  // ground, jumps, landings
  const g1 = featureHeight(course, s.d, s.x);
  const popMax = P.popMax + P.popSpeed * s.speed + (s.turboT > 0 ? P.popTurbo : 0);   // faster in = a little more air
  let wipeout = false;
  if (!s.airborne) {
    const gv = dt > 0 ? (g1 - s.ground) / dt : 0;
    const ramp = rampAt(course, d0, s.x);
    const launch = (vy, popped, offRamp, lip) => {
      s.airborne = true; s.popped = popped; s.offRamp = offRamp; s.vy = vy;
      s.air = s.ground - g1 + s.vy * dt; s.airTime = 0; s.spinA = 0; s.spinV = 0; s.spins = 0; s.lipT = lip ? 0 : 9;
      s.grab = ''; s.grabT = 0; s.grabMask = 0; s.grabs = 0;
      ev.push({ type: 'jump', ramp: offRamp, ...(lip ? { lip: true } : {}) });
    };
    if (jump) {
      const off = !!ramp || s.ground > 0.25;
      launch(Math.min(popMax, P.jump + Math.max(0, Math.min(s.groundVy, P.lipMax)) + (off ? P.rampPop : 0)), true, off, false);
    } else if (s.groundVy > 1.2 && gv < s.groundVy - P.gravity * dt - 2.5) {
      // the ground falls away under a rising skier: the lip of a ramp or the crest of a mogul
      launch(Math.min(s.groundVy * (ramp ? P.lipBoost : 1), P.lipMax), false, !!ramp, true);
    } else { s.air = 0; s.vy = 0; }
    s.groundVy = gv;
    if (s.airborne && s.air <= 0) { s.airborne = false; s.air = 0; s.vy = 0; }
  } else {
    // a late Space just after rolling off the lip still pops the jump (coyote time)
    if (jump && !s.popped && s.lipT < P.coyote) { s.popped = true; s.vy = Math.min(popMax, s.vy + P.jump + (s.offRamp ? P.rampPop : 0)); ev.push({ type: 'jump', ramp: s.offRamp, late: true }); }
    s.lipT += dt;
    s.vy -= P.gravity * dt;
    s.air += s.ground - g1 + s.vy * dt;   // air is measured above whatever is underneath now
    s.airTime += dt;
    // the trick (ramp and mogul air only): hold Left / Right to spin; let go, or come close to the snow, and the spin
    // runs on to a full turn, hurrying if the landing is near
    const tLand = (s.vy + Math.sqrt(Math.max(0, s.vy * s.vy + 2 * P.gravity * Math.max(0, s.air)))) / P.gravity;
    // grabs (trick air only, the same two keys as on the snow): hold Up for a mute grab, Down for a tail grab. Held
    // for grabHold it counts, once each per flight; the skier lets go by themselves just before touchdown.
    const grab = !crashed && s.offRamp && tLand > P.spinSnap ? (brake ? 'tail' : tuck ? 'mute' : '') : '';
    if (grab !== s.grab) { s.grab = grab; s.grabT = 0; }
    else if (grab) {
      s.grabT += dt;
      const bit = grab === 'mute' ? 1 : 2;
      if (s.grabT >= P.grabHold && !(s.grabMask & bit)) { s.grabMask |= bit; s.grabs++; ev.push({ type: 'grab', kind: grab, n: s.grabs }); }
    }
    if (!crashed && (s.offRamp || s.spinA !== 0)) {
      const turn = Math.PI * 2;
      const held = s.offRamp && Math.abs(steerIn) > 0.3 && tLand > P.spinSnap;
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
    if (s.air <= 0) {
      s.air = 0; s.vy = 0; s.airborne = false; s.groundVy = 0;
      const turn = Math.PI * 2, offAxis = Math.abs(s.spinA - Math.round(s.spinA / turn) * turn), spins = Math.abs(Math.round(s.spinA / turn));
      if (s.airTime >= P.minAir) {
        if (offAxis > P.spinSafe && !opts.invincible && !opts.coast && !crashed) wipeout = true;   // came down sideways or backwards
        else ev.push({ type: 'land', airTime: s.airTime, ramp: s.offRamp, popped: s.popped, spins, grabs: s.grabs, grabMask: s.grabMask });
      }
      s.spinA = 0; s.spinV = 0; s.spins = 0; s.grab = ''; s.grabT = 0; s.grabMask = 0; s.grabs = 0;
    }
  }
  s.ground = g1;

  // obstacles
  if (s.invuln > 0) s.invuln = Math.max(0, s.invuln - dt);
  if (crashed) {
    s.crashT -= dt; s.spin += dt;
    if (s.crashT <= 0) { s.crashT = 0; s.invuln = P.invulnTime; s.speed = Math.max(s.speed, P.recoverSpeed); s.heading = 0; s.spin = 0; ev.push({ type: 'recover' }); }
  } else if (wipeout || (!opts.invincible && !opts.coast && s.invuln <= 0)) {
    const o = wipeout ? null : hitObstacle(course, d0, s.d, s.x, s.air);
    if (o || wipeout) { s.crashT = P.crashTime; s.spin = 0; s.speed *= 0.55; s.tuck = s.brake = false; s.turboT = 0; ev.push(o ? { type: 'crash', obstacle: o } : { type: 'crash', obstacle: null, wipeout: true }); }
  }
  return ev;
}

export const SPIN_POINTS = 250;   // per full turn landed, and each extra turn is worth one more of these
export const GRAB_POINTS = 200;   // per grab held and landed
/** Points for a landing: time in the air, doubled off a ramp or mogul when the player popped it with Space, plus the spins and grabs. */
export function airPoints(airTime, ramp, popped, spins = 0, grabs = 0) {
  if (airTime < 0.45) return 0;
  const base = Math.round(airTime * 10) * 10;
  return (ramp ? base * (popped ? 2 : 1) + 50 : base) + trickPoints(spins) + GRAB_POINTS * grabs;
}
/** What the callout card says for a grab. */
export function grabName(kind) { return kind === 'tail' ? 'TAIL GRAB!' : 'MUTE GRAB!'; }
/** 360 = 250, 720 = 750, 1080 = 1500: every extra turn pays more than the last. */
export function trickPoints(spins = 0) { return SPIN_POINTS * spins * (spins + 1) / 2; }
/** What the callout card says for a number of full turns. */
export function trickName(spins) { return spins > 0 ? `${spins * 360}!` : ''; }
