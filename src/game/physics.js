// Paper Ski: the skier's physics. Pure functions over a plain state object (physics.test.js).
// Arcade model: the skier slides down the fall line, carving turns the heading away from it (slower, sideways),
// tuck cuts drag, snowplow brakes, Space pops into the air (ramps and moguls throw the skier further).
import { centreX, featureHeight, rampAt, hitObstacle, HALF_W, EDGE } from './course.js';

export const PHYS = {
  pull: 6.0,            // acceleration down the fall line (m/s^2)
  drag1: 0.12, drag2: 0.0137,        // normal stance: terminal ~17 m/s (61 km/h)
  tuck1: 0.08, tuck2: 0.0068, tuckPush: 0.6,   // tuck: terminal ~25 m/s (90 km/h)
  brake: 9.0, brakeV: 0.5, brakeFloor: 2.6,    // snowplow: strong, down to a crawl
  carveDrag: 0.24,      // extra drag per radian of heading per m/s
  maxHeading: 0.62,     // radians off the fall line at full steer
  headingRate: 5.2, steerRate: 12, airSteer: 0.25,
  gravity: 13,          // in the air, relative to the slope
  jump: 4.7, rampPop: 4.4, lipBoost: 1.3,   // ramps are explosive: big hang time
  turboPush: 5.0, turboTime: 2.6,           // a turbo burst: seconds of extra shove, tuck drag
  softDrag: 0.55,       // per metre off the piste
  crashTime: 1.25, invulnTime: 1.6, recoverSpeed: 5,
  minAir: 0.12,         // a hop shorter than this never counts as air
};

export function createSkier(d = 0, x = centreX(d)) {
  return { x, d, speed: 0, heading: 0, steer: 0, tuck: false, brake: false,
    air: 0, vy: 0, ground: 0, groundVy: 0, airborne: false, airTime: 0, offRamp: false, popped: false,
    crashT: 0, invuln: 0, spin: 0, turboT: 0 };
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * Advance the skier by dt seconds. input: { steer: -1..1, tuck, brake, jump (true on the step the key went down) }.
 * opts: { invincible, coast (after the finish line: no input, snowplow to a stop) }.
 * Returns events: { type: 'jump', ramp } | { type: 'land', airTime, ramp, popped } | { type: 'crash', obstacle } |
 * { type: 'recover' }.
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
  const authority = s.airborne ? P.airSteer : 1;
  const target = crashed ? s.heading : s.steer * P.maxHeading;
  s.heading += (target - s.heading) * (1 - Math.exp(-dt * P.headingRate * authority));
  const u = Math.abs(s.x - centreX(s.d)), soft = Math.max(0, u - HALF_W);
  let a;
  if (crashed) a = -s.speed * 3.2;
  else if (s.airborne) a = P.pull * 0.35 * Math.cos(s.heading) - 0.02 * s.speed;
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
  if (!s.airborne) {
    const gv = dt > 0 ? (g1 - s.ground) / dt : 0;
    const ramp = rampAt(course, d0, s.x);
    if (jump) {
      s.airborne = true; s.popped = true; s.offRamp = !!ramp || s.ground > 0.25;
      s.vy = P.jump + Math.max(0, Math.min(s.groundVy, 8)) + (s.offRamp ? P.rampPop : 0);
      s.air = s.ground - g1 + s.vy * dt; s.airTime = 0;
      ev.push({ type: 'jump', ramp: s.offRamp });
    } else if (s.groundVy > 1.2 && gv < s.groundVy - P.gravity * dt - 2.5) {
      // the ground falls away under a rising skier: the lip of a ramp or the crest of a mogul
      s.airborne = true; s.popped = false; s.offRamp = !!ramp;
      s.vy = Math.min(s.groundVy * (ramp ? P.lipBoost : 1), 10);
      s.air = s.ground - g1 + s.vy * dt; s.airTime = 0;
      ev.push({ type: 'jump', ramp: s.offRamp, lip: true });
    } else { s.air = 0; s.vy = 0; }
    s.groundVy = gv;
    if (s.airborne && s.air <= 0) { s.airborne = false; s.air = 0; s.vy = 0; }
  } else {
    s.vy -= P.gravity * dt;
    s.air += s.ground - g1 + s.vy * dt;   // air is measured above whatever is underneath now
    s.airTime += dt;
    if (s.air <= 0) {
      s.air = 0; s.vy = 0; s.airborne = false; s.groundVy = 0;
      if (s.airTime >= P.minAir) ev.push({ type: 'land', airTime: s.airTime, ramp: s.offRamp, popped: s.popped });
    }
  }
  s.ground = g1;

  // obstacles
  if (s.invuln > 0) s.invuln = Math.max(0, s.invuln - dt);
  if (crashed) {
    s.crashT -= dt; s.spin += dt;
    if (s.crashT <= 0) { s.crashT = 0; s.invuln = P.invulnTime; s.speed = Math.max(s.speed, P.recoverSpeed); s.heading = 0; s.spin = 0; ev.push({ type: 'recover' }); }
  } else if (!opts.invincible && !opts.coast && s.invuln <= 0) {
    const o = hitObstacle(course, d0, s.d, s.x, s.air);
    if (o) { s.crashT = P.crashTime; s.spin = 0; s.speed *= 0.55; s.tuck = s.brake = false; ev.push({ type: 'crash', obstacle: o }); }
  }
  return ev;
}

/** Points for a landing: time in the air, doubled off a ramp or mogul when the player popped it with Space. */
export function airPoints(airTime, ramp, popped) {
  if (airTime < 0.45) return 0;
  const base = Math.round(airTime * 10) * 10;
  return ramp ? base * (popped ? 2 : 1) + 50 : base;
}
