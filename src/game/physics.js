// Paper Ski: the skier's physics. Pure functions over a plain state object (physics.test.js).
// Arcade model: the skier slides down the fall line, carving turns the heading away from it (slower, sideways),
// Tuck cuts drag, snowplow brakes. Space charges on approach and pops at the lip.
import { centreX, featureHeight, snowContact, snowLegEnds, rampAt, rampSideExit, railX, cellOf, obstacleContact, pisteEdgeContact, pisteX, pointOnLeg, HALF_W, FINISH_HALF } from './course.js';

/**
 * v1.7.0: every launch leaves the snow with sqrt(1/2) of its v1.6 vertical speed, so every jump is HALF as high and
 * stays up 71 % as long. Everything measured in seconds of air (spin and flip rates, the grab hold, the big-air mark,
 * the air-time points) is scaled by the same factor, so a jump still fits the same tricks and pays the same points.
 * Rail decks are half as high for the same reason (course.js).
 */
export const AIR_SCALE = Math.SQRT1_2;

export const PHYS = {
  pull: 9.0,            // acceleration down the fall line (m/s^2): up to speed in a couple of seconds
  drag1: 0.15, drag2: 0.01704,       // normal stance: terminal 19 m/s (reads ~82 km/h on the HUD)
  tuck1: 0.10, tuck2: 0.0116, tuckPush: 12,   // a tuck on packed snow settles at 38.5 m/s (~166 km/h)
  brake: 11.0, brakeV: 0.5, brakeFloor: 2.6,    // snowplow: strong, down to a crawl
  carveDrag: 0.17,      // extra drag per radian of heading per m/s
  maxHeading: 0.62,     // radians off the fall line at full steer
  headingRate: 5.2, steerRate: 12, airSteer: 0.2, trickStraighten: 0.3,   // trick air: Left / Right spin, the flight squares up to the fall line
  gravity: 13,          // in the air, relative to the slope
  jump: 4.1, chargeTime: 0.5, chargePop: 0.92,   // v1.6: 5.8 and 1.3 (x sqrt 1/2: half the height)
  rampPop: 7.42, popSpeed: 0.0283, popTurbo: 0.495, lipWindow: 3.5, coastPop: 0.78,   // v1.6: 10.5, 0.04, 0.7, 1.1
  coyote: 0.2,          // a deliberate pop still works just after rolling over a lip
  spinRate: Math.PI * 2 / 0.55, spinAccel: 52, spinTuck: 1.32,   // the air trick: hold Left / Right to spin, about 0.55 s a turn (0.78 s before the lower jumps); tucking spins faster (a 1080 needs it)
  spinSnap: 0.21,       // seconds before touchdown a RELEASED, already landable spin is trimmed square (cosmetic only)
  spinSafe: 1.20,       // within 69 degrees of straight or switch is landable; the trim never rescues anything outside it
  flipTime: 0.44, flipSafe: 1.05,   // a committed front flip, with 60 degrees of landing forgiveness
  railReach: 1.5, railPop: 4.1, railPopWindow: 0.35,   // a jumped, descending skier within 1.5 m of the deck line catches it
  switchGap: 0.18,      // seconds between two stance switches on one rail (each needs a fresh Left / Right press)
  railKick: 5.8, trickKick: 4.5, boostTime: 0.85, maxSpeed: 53,
  edgeArm: 0.34, edgeWindow: 0.7, edgeBleed: 0.05, edgeMinSpeed: 8,   // snapping from one hard carve to the other: the edges bite
  turboPush: 10.5, turboKick: 8, turboTime: 3.0,   // a sharp 35 km/h lunge, then a sustained ~205 km/h turbo tuck
  airPull: 0.25, airDrag: 0.06,   // in the air: a share of the pull, a little drag (a flight holds its speed, it does not add much)
  softDrag: 0.8,       // per metre off the piste
  crashTime: 1.5, invulnTime: 1.6, recoverSpeed: 5,   // a bail: tumble, sprawl on the snow, get up (bail.js), then ski on from a crawl
  crashKeep: 0.4, crashStop: 2, crashDrag: 4,           // the share of speed kept at the impact, then a slide that comes to rest inside the bail
  minAir: 0.085,        // a hop shorter than this never counts as air
  grabHold: 0.21, grabLand: 0.12,       // seconds an explicit grab must be held to count
};

/** What the HUD speedometer reads for a speed in m/s: arcade km/h (a little generous, like every arcade racer). */
export const KMH = 4.32;
export const kmh = (v) => Math.round(v * KMH);

export function createSkier(d = 0, x = centreX(d)) {
  return { x, d, speed: 0, heading: 0, steer: 0, tuck: false, brake: false,
    air: 0, vy: 0, ground: 0, groundVy: 0, airborne: false, airTime: 0, offRamp: false, popped: false, fromRail: false,
    crashT: 0, crashSide: 1, invuln: 0, spin: 0, turboT: 0,
    spinA: 0, spinV: 0, spinProgress: 0, spins: 0, lipT: 9, edgeSide: 0, edgeT: 9,
    charging: false, jumpCharge: 0, lipRamp: null, lipImpulse: 0, lipFlip: false,
    grab: '', grabT: 0, grabMask: 0, grabs: 0, flipA: 0, flipActive: false, flips: 0,
    rail: null, lastRail: null, railOffset: 0, grindName: '', grindDistance: 0, boostT: 0,
    railStance: 0, railFace: 1, railSteer: 0, railSwitches: 0, switchT: 0 };
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const TURN = Math.PI * 2;

/** The name of a grind: stance 0 rides along the rail, stance 1 slides across it. */
export function grindNameFor(rail, stance) {
  if (rail.kind === 'log') return stance ? 'LOG SLIDE' : 'LOG RIDE';
  return stance ? 'BOARDSLIDE' : '50-50';
}

export function boostSkier(s, kick) {
  s.speed = Math.min(PHYS.maxSpeed, s.speed + kick);
  s.boostT = PHYS.boostTime;
}

export function cancelJump(s) {
  s.charging = false; s.jumpCharge = 0;
  s.lipRamp = null; s.lipImpulse = 0; s.lipFlip = false;
}

export function resetTricks(s) {
  s.spinA = 0; s.spinV = 0; s.spinProgress = 0; s.spins = 0;
  s.flipA = 0; s.flipActive = false; s.flips = 0;
  s.grab = ''; s.grabT = 0; s.grabMask = 0; s.grabs = 0;
}

function flightContact(course, from, to, canGrind, lastRail, takingOff) {
  const { d: d0, x: x0, height: height0 } = from, height1 = to.height;
  // At takeoff the skis already touch the support. Allow them to separate,
  // while still sweeping for a rising panel or another surface in this tick.
  const lift = takingOff ? 1e-10 : 0;
  let fraction = snowContact(course, d0, x0, height0 + lift, to.d, to.x, height1 + lift, to.piste);
  let deck = null, gap = PHYS.railReach;
  if (canGrind && height1 < height0) {
    for (let cell = cellOf(d0); cell <= cellOf(to.d); cell++) {
      const rails = course.railCells ? course.railCells.get(cell) : course.rails;
      for (const rail of rails || []) {
        if (rail === lastRail || height0 < rail.h || height1 > rail.h) continue;
        const f = (height0 - rail.h) / (height0 - height1);
        const d = d0 + (to.d - d0) * f;
        if (f > fraction || d < rail.d || d >= rail.d + rail.len) continue;
        const offset = Math.abs(pointOnLeg(from, to, f).x - railX(rail, d));
        if (offset > PHYS.railReach || (f === fraction && offset > gap)) continue;
        fraction = f; deck = rail; gap = offset;
      }
    }
  }
  return fraction <= 1 ? { point: pointOnLeg(from, to, fraction), rail: deck } : null;
}

// On a Q press, fly a copy through the next full turn using the current inputs.
function tryFlip(s, input, course, dt, ev, airDt = 0) {
  if (s.flipActive) return;
  if (dt > 0 && s.air > 0) {
    const flight = { ...s };
    const held = { steer: input.steer, tuck: s.tuck, brake: s.brake };
    const finish = flight.airTime + PHYS.flipTime - airDt;
    while (flight.airTime < finish && flight.airborne) {
      stepSkier(flight, held, course, dt, { invincible: true, stopAtTouchdown: true });
    }
    if (flight.airTime >= finish) { s.flipActive = true; return; }
  }
  ev.push({ type: 'toolow' });
}

/**
 * Advance the skier by dt seconds. Jump and flip are presses. A held jump charges until release.
 * opts: invincible, stopAtFinish, stopAtTouchdown (flip forecast), coast (snowplow after the finish), path (optional output
 * array of { d, x, height, t } points; t is the elapsed fraction of the tick,
 * piste and snow describe lateral and height constraints on the incoming leg).
 * Left / Right spin during popped air, E grabs, Q starts a forward flip.
 */
export function stepSkier(s, input, course, dt, opts = {}) {
  const ev = [], P = PHYS;
  const crashed = s.crashT > 0;
  let steerIn = clamp(input.steer || 0, -1, 1), tuck = !!input.tuck, brake = !!input.brake, jump = !!input.jump;
  if (crashed || opts.coast) {
    steerIn = 0; tuck = false; jump = false; brake = !!opts.coast; cancelJump(s);
  }
  if (brake) tuck = false;
  s.tuck = tuck; s.brake = brake;
  s.steer += (steerIn - s.steer) * (1 - Math.exp(-dt * P.steerRate));
  if (Math.abs(s.steer) < 1e-4) s.steer = 0;

  // heading follows the steering (weakly in the air), speed follows the slope
  const trickAir = s.airborne && (s.popped || s.fromRail);
  const authority = s.airborne ? (trickAir ? P.trickStraighten : P.airSteer) : 1;
  // A popped trick flies straight (Left / Right spin it). On a natural lip or an un-popped rail roll-off
  // Left / Right never spin: the player aims the landing instead.
  const steerShare = trickAir ? (s.popped ? 0 : 0.48) : 1;
  const target = crashed ? s.heading : s.steer * P.maxHeading * steerShare;
  s.heading += (target - s.heading) * (1 - Math.exp(-dt * P.headingRate * authority));
  if (s.rail) s.heading = Math.atan2(s.rail.endX - s.rail.x, s.rail.len);
  // Active grinding: every fresh Left / Right press on a rail switches the stance (along the rail <-> across it).
  // A key still held from the flight in does not count, and two switches are at least switchGap apart.
  if (s.rail && !crashed && !opts.coast) {
    const press = Math.abs(steerIn) > 0.5 ? Math.sign(steerIn) : 0;
    s.switchT += dt;
    if (press !== s.railSteer && (!press || s.switchT >= P.switchGap)) {
      s.railSteer = press;
      if (press) {
        s.railStance = s.railStance ? 0 : 1; s.railFace = press; s.switchT = 0; s.railSwitches++;
        s.grindName = grindNameFor(s.rail, s.railStance);
        ev.push({ type: 'railswitch', rail: s.rail, name: s.grindName, n: s.railSwitches, dir: press });
      }
    }
  }
  // edge grip: snapping from a hard carve one way to a hard carve the other bites (a short speed bleed, an event)
  s.edgeT += dt;
  if (!s.airborne && !s.rail && !crashed && Math.abs(s.heading) > P.edgeArm) {
    const side = Math.sign(s.heading);
    if (s.edgeSide === -side && s.edgeT < P.edgeWindow && s.speed > P.edgeMinSpeed) { s.speed *= 1 - P.edgeBleed; ev.push({ type: 'edge', dir: side }); }
    s.edgeSide = side; s.edgeT = 0;
  } else if (s.airborne || crashed) s.edgeSide = 0;
  const u = Math.abs(s.x - centreX(s.d)), soft = Math.max(0, u - HALF_W);
  let a;
  if (crashed) a = -(P.crashStop + P.crashDrag * s.speed);   // the bail slides to a stop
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

  const d0 = s.d, x0 = s.x;
  const endD = d0 + s.speed * Math.cos(s.heading) * dt;
  let point = { d: d0, x: x0, height: s.ground + s.air, t: 0 };
  let endX = x0 + s.speed * Math.sin(s.heading) * dt;
  let edge = null, piste = null;
  function setFreePath(x) {
    endX = x;
    edge = pisteEdgeContact(point.d, point.x, endD, endX);
    piste = null;
    if (edge) {
      edge.t = point.t + (1 - point.t) * edge.t;
      piste = { d: point.d, x: point.x, slope: endD === point.d ? 0 : (endX - point.x) / (endD - point.d) };
      endX = pisteX(piste, endD);
    }
  }
  if (!s.rail) setFreePath(endX);
  opts.path?.push(point);
  const canHit = !crashed && !opts.coast && !opts.invincible && s.invuln <= dt;
  const vulnerableAt = dt > 0 ? s.invuln / dt : 0;
  let obstacle = null, atFinish = false;

  function legEnd(d, x, t, height) {
    const end = { d, x, height, t };
    if (piste && (!edge || point.t >= edge.t)) end.piste = piste;
    return end;
  }

  // Visit each leg in order: support up to takeoff, free flight up to first
  // contact, then the remaining ride on the contacted snow or rail.
  function travel(next) {
    if (opts.stopAtFinish && point.d <= course.length && next.d > course.length) {
      const stripe = pointOnLeg(point, next, (course.length - point.d) / (next.d - point.d));
      if (Math.abs(stripe.x - centreX(course.length)) <= FINISH_HALF) {
        next = { ...stripe, d: course.length };
        atFinish = true;
      }
    }
    const { t } = next;
    if (canHit && t >= vulnerableAt) {
      const lo = vulnerableAt > point.t ? (vulnerableAt - point.t) / (t - point.t) : 0;
      const hit = obstacleContact(course, point, next, lo);
      if (hit) {
        obstacle = hit.obstacle;
        next = pointOnLeg(point, next, hit.fraction);
      }
    }
    point = next;
    opts.path?.push(point);
    s.d = point.d; s.x = point.x;
    s.ground = s.airborne ? featureHeight(course, point.d, point.x) : point.height;
    s.air = Math.max(0, point.height - s.ground);
    if (edge && point.t >= edge.t && point.d >= edge.d) {
      if (Math.sign(s.heading) === edge.side) s.heading *= 0.5;
      edge = null;
    }
  }

  // Ride the real surface until its first downward step, including a feature
  // entered after touchdown. A covered lip still has snow beneath the skis.
  function rideSnow() {
    function rideTo(end) {
      for (const next of snowLegEnds(course, point, end)) {
        travel(next);
        if (obstacle || atFinish) return null;
        if (next.departingRamp && !crashed && !opts.coast) return next.departingRamp;
      }
      return null;
    }
    if (edge && edge.t > point.t && edge.t < 1) {
      const departure = rideTo({ ...edge });
      if (departure || obstacle || atFinish) return departure;
    }
    return rideTo(legEnd(endD, endX, 1));
  }

  function fly(canGrind, takingOff = false) {
    const start = point, height = start.height + s.vy * (dt * (1 - start.t));
    function flyTo(to) {
      const contact = flightContact(course, point, to, canGrind, s.lastRail, takingOff && point === start);
      travel(contact?.point ?? to);
      return contact;
    }
    let contact;
    if (edge && edge.t > point.t && edge.t < 1) {
      contact = flyTo({ ...edge, height: start.height + s.vy * dt * (edge.t - start.t) });
    }
    if (!contact && !obstacle && !atFinish) contact = flyTo(legEnd(endD, endX, 1, height));
    if (!contact || obstacle || atFinish) return null;
    const deck = contact.rail;
    // A raised side can meet the skis below its top. The following ride
    // starts on that top at the contact position.
    const support = deck ? deck.h : featureHeight(course, point.d, point.x);
    if (support !== point.height) travel({ d: point.d, x: point.x, t: point.t, height: support });
    s.air = 0;
    return contact;
  }

  function crash() {
    s.ground = !obstacle && incoming ? incoming.h : featureHeight(course, s.d, s.x);
    s.air = obstacle ? Math.max(0, point.height - s.ground) : 0;
    s.airborne = s.air > 0;
    // which way the bail cartwheels: away from what was hit, or the way the sideways skis were pointing
    s.crashSide = (obstacle ? Math.sign(s.x - obstacle.x) : Math.sign(Math.sin(s.spinA))) || 1;
    s.crashT = P.crashTime; s.spin = 0; s.speed *= P.crashKeep; s.tuck = s.brake = false; s.turboT = s.boostT = 0;
    if (s.rail) s.lastRail = s.rail;
    s.rail = null; s.grindName = ''; s.railStance = 0;
    resetTricks(s);
    cancelJump(s); s.popped = false; s.fromRail = false;
    ev.push(obstacle ? { type: 'crash', obstacle, cause: `${obstacle.kind === 'net' ? 'FENCE' : obstacle.kind.toUpperCase()} HIT` }
      : { type: 'crash', obstacle: null, wipeout: true, cause: 'BAD LANDING' });
    return ev.filter(e => e.type !== 'land' && e.type !== 'grind' && e.type !== 'railswitch');
  }
  s.invuln = Math.max(0, s.invuln - dt);

  if (s.lastRail && d0 > s.lastRail.d + s.lastRail.len) s.lastRail = null;

  let incoming = null;
  const ramp = !s.airborne && !s.rail ? rampAt(course, d0, x0) : null;
  const atLip = ramp && d0 >= ramp.d + ramp.len - P.lipWindow && d0 <= ramp.d + ramp.len;
  if (jump && input.jumpHeld && !atLip && !s.airborne && !s.rail) {
    s.charging = true; jump = false;
  }
  if (s.charging) {
    jump = !!input.jumpReleased;
    if (jump) s.charging = false;
    else if (!input.jumpHeld) cancelJump(s);
    else s.jumpCharge = Math.min(1, s.jumpCharge + dt / P.chargeTime);
  }
  const chargeLift = s.jumpCharge * P.chargePop;
  const lipPop = P.rampPop + P.popSpeed * s.speed + chargeLift + (s.turboT > 0 ? P.popTurbo : 0);
  if (!s.charging) s.jumpCharge = 0;
  if (s.lipRamp && s.lipRamp !== ramp) cancelJump(s);
  if (jump && atLip) {
    // Catch a press anywhere on the last folded panel. Leave from the top
    // even at turbo speed, when the rising deck could otherwise swallow the pop.
    s.lipRamp = ramp; s.lipImpulse = lipPop; s.lipFlip = !!input.flip; jump = false;
  }
  // Every takeoff starts at the last swept point, with only the unused part
  // of the step left to fly. A new contact returns control to the ride loop.
  function launch(vy, popped, offRamp, fromRail, flip = false) {
    const lip = offRamp && !popped, startT = point.t;
    s.airborne = true; s.fromRail = fromRail; s.popped = popped; s.offRamp = offRamp; s.vy = vy;
    s.airTime = 0; resetTricks(s); s.lipT = lip ? 0 : 9;
    const contact = fly(false, true);
    ev.push({ type: 'jump', ramp: offRamp, ...(lip ? { lip: true } : {}) });
    if (!popped) {
      s.airTime += (point.t - startT) * dt;
      s.lipT += s.airTime;
    }
    if (obstacle || atFinish) return;
    if (contact || s.air <= 0) {
      s.airborne = false; s.air = 0; s.vy = 0; s.ground = point.height;
    }
    if (flip && popped) tryFlip(s, input, course, dt, ev);
  }

  function rideRail(manualPop) {
    const rail = s.rail, tip = rail.d + rail.len, start = point;
    if (!manualPop) {
      const d = Math.max(start.d, Math.min(endD, tip));
      const t = d < endD ? start.t + (1 - start.t) * (d - start.d) / (endD - start.d) : 1;
      // A new catch retains its arrival offset. Established riders settle
      // towards the deck centre only for the time they spend on it.
      const offset = rail === incoming ? s.railOffset : s.railOffset * Math.exp(-18 * dt * (t - start.t));
      travel({ d, x: railX(rail, d) + offset, t, height: rail.h });
      s.railOffset = point.x - railX(rail, point.d);
      s.grindDistance += point.d - start.d;
      if (obstacle || atFinish || endD < tip) return;
    }
    const timed = manualPop && tip - point.d <= Math.max(2, s.speed * P.railPopWindow);
    ev.push({ type: 'railpop', rail, name: s.grindName, distance: s.grindDistance, timed });
    s.lastRail = rail; s.rail = null; s.grindName = ''; s.railStance = 0;
    const slope = (rail.endX - rail.x) / rail.len;
    s.heading = Math.atan(slope);
    setFreePath(point.x + (endD - point.d) * slope);
    launch(manualPop ? P.railPop : 0, manualPop, false, true, input.flip);
  }

  if (!s.airborne) {
    const ground = s.rail ? s.rail.h : featureHeight(course, endD, endX);
    const gv = dt > 0 ? (ground - s.ground) / dt : 0;
    if (s.rail) {
      s.groundVy = 0;
      rideRail(jump);
    } else {
      // A continuous downslope can shed the skis at the crest. At a ramp
      // exit, ride to the lip or side before taking off.
      if (jump) launch(P.jump + chargeLift + clamp(gv, 0, 1), true, false, false, input.flip);
      else if (!crashed && !opts.coast && s.ground > ground + 0.02 && s.groundVy >= 0) {
        const onRamp = ramp && d0 >= ramp.d && d0 <= ramp.d + ramp.len;
        if (!onRamp || (endD <= ramp.d + ramp.len && rampSideExit(ramp, d0, x0, endD, endX, piste) === Infinity)) {
          launch(0, false, false, false);
        }
      }
      s.groundVy = gv;
    }
  } else {
    // a late Space just after rolling off the lip still pops the jump (coyote time)
    if (jump && !s.popped && s.lipT < P.coyote) { s.popped = true; s.vy = lipPop; ev.push({ type: 'jump', ramp: s.offRamp, late: true }); }
    s.vy -= P.gravity * dt;
    const touchdown = fly(s.popped && !crashed && !opts.coast);
    const airDt = dt * point.t;
    incoming = touchdown?.rail;
    s.airTime += airDt;
    s.lipT += airDt;
    if (obstacle) return crash();
    const tLand = (s.vy + Math.sqrt(Math.max(0, s.vy * s.vy + 2 * P.gravity * Math.max(0, s.air)))) / P.gravity;
    const doingTricks = (s.popped || s.fromRail) && !crashed && !opts.coast;
    const grab = doingTricks && input.grab && tLand > P.grabLand ? (input.grab === 'tail' ? 'tail' : 'mute') : '';
    if (grab !== s.grab) { s.grab = grab; s.grabT = 0; }
    else if (grab) {
      s.grabT += airDt;
      const bit = grab === 'mute' ? 1 : 2;
      if (s.grabT >= P.grabHold && !(s.grabMask & bit)) { s.grabMask |= bit; s.grabs++; ev.push({ type: 'grab', kind: grab, n: s.grabs }); }
    }
    if (input.flip && !crashed && !opts.coast) {
      if (doingTricks) tryFlip(s, input, course, dt, ev, airDt);
      else ev.push({ type: 'toolow' });
    }
    if (doingTricks && s.flipActive) {
      const end = (s.flips + 1) * TURN;
      s.flipA = Math.min(end, s.flipA + TURN * airDt / P.flipTime);
      if (s.flipA >= end) { s.flips++; s.flipActive = false; ev.push({ type: 'flip', n: s.flips }); }
    }
    // A held spin is the player's all the way to the snow: it keeps turning and lands at whatever angle it has.
    // Only a POPPED flight spins. Rolling off a rail end without a pop is a 0.23-0.30 s drop from the deck: too short
    // to bring any spin round, so there Left / Right only aims the landing (steerShare above) and the skis stay square.
    if (doingTricks && s.popped && Math.abs(steerIn) > 0.3) {
      const want = Math.sign(steerIn) * P.spinRate * (tuck ? P.spinTuck : 1);
      // The opposite edge checks the current rotation quickly. A reversal
      // cannot coast through and claim the last few degrees of a turn.
      const accel = P.spinAccel * (want * s.spinV < 0 ? 2 : 1);
      s.spinV += clamp(want - s.spinV, -accel * airDt, accel * airDt);
      const rotation = s.spinV * airDt;
      s.spinA += rotation;
      if (s.spinProgress * want < 0) s.spinProgress = 0;
      if (rotation * want > 0) s.spinProgress += rotation;
      if (Math.abs(s.spinProgress) >= TURN) {
        s.spinProgress -= Math.sign(rotation) * TURN;
        ev.push({ type: 'spin', n: ++s.spins });
      }
    } else {
      s.spinV = 0;
      if (tLand <= P.spinSnap) {
        // A released spin that is already landable is trimmed square, forward or switch. The trim earns no degrees
        // of spin and never touches a spin past the landable angle: a broadside landing stays broadside and bails.
        const goal = Math.round(s.spinA / Math.PI) * Math.PI;
        if (Math.abs(goal - s.spinA) <= P.spinSafe) s.spinA += clamp(goal - s.spinA, -P.spinRate * airDt, P.spinRate * airDt);
      }
    }
    if (touchdown) {
      const spinAtContact = s.spinA, boardslide = incoming && Math.abs(Math.sin(s.spinA)) > 0.65;
      // The skis absorb the vertical impact and carry their downhill speed through contact.
      s.air = 0; s.vy = 0; s.airborne = false; s.groundVy = 0;
      if (!crashed) {
        // spinA is relative to the direction of travel. Snow accepts forward and switch landings.
        // Rails also accept sideways boardslides. Both surfaces require an upright flip angle.
        const offAxis = Math.abs(s.spinA - Math.round(s.spinA / Math.PI) * Math.PI);
        const flipTilt = Math.abs(s.flipA - Math.round(s.flipA / TURN) * TURN);
        const misaligned = (!incoming && offAxis > P.spinSafe) || flipTilt > P.flipSafe;
        if (misaligned && !opts.invincible && !opts.coast) return crash();
        if (s.flipActive) ev.push({ type: 'toolow' });
        if (s.airTime >= P.minAir) {
          ev.push({ type: 'land', d: point.d, airTime: s.airTime, ramp: s.offRamp, popped: s.popped, spins: s.spins, flips: s.flips,
            grabs: s.grabs, grabMask: s.grabMask, onRail: !!incoming, fromRail: s.fromRail });
        }
      }
      resetTricks(s);
      s.ground = point.height;
      if (incoming) {
        edge = null; piste = null;
        s.rail = incoming; s.grindDistance = 0;
        s.railOffset = point.x - railX(incoming, point.d);
        // The stance of the arrival is where the grind starts (a log is always mounted riding along it).
        // A fresh Left / Right press switches it from there.
        s.railStance = boardslide && incoming.kind !== 'log' ? 1 : 0; s.railFace = Math.sign(Math.sin(spinAtContact)) || 1;
        s.railSteer = Math.abs(steerIn) > 0.5 ? Math.sign(steerIn) : 0; s.railSwitches = 0; s.switchT = 0;
        s.grindName = grindNameFor(incoming, s.railStance);
        ev.push({ type: 'grind', rail: incoming, name: s.grindName });
      }
      if (opts.stopAtTouchdown) return ev;
    }
  }
  while (!obstacle && !atFinish && !s.airborne && point.t < 1) {
    if (s.rail) {
      rideRail(false);
    } else {
      const departing = rideSnow();
      if (!departing) break;
      const lip = point.d >= departing.d + departing.len;
      const armed = lip && s.lipRamp === departing;
      const impulse = armed ? s.lipImpulse : lip ? P.coastPop : 0;
      const flip = armed && (s.lipFlip || input.flip);
      if (s.lipRamp === departing) cancelJump(s);
      s.groundVy = 0;
      launch(impulse, armed, lip, false, flip);
    }
  }
  if (obstacle) return crash();

  if (crashed) {
    s.crashT -= dt; s.spin += dt;
    if (s.crashT <= 0) { s.crashT = 0; s.invuln = P.invulnTime; s.speed = Math.max(s.speed, P.recoverSpeed); s.heading = 0; s.spin = 0; ev.push({ type: 'recover' }); }
  }
  return ev;
}

export const SPIN_POINTS = 250;   // per full turn landed, and each extra turn is worth one more of these
export const FLIP_POINTS = 400;   // per forward flip landed
export const GRAB_POINTS = 200;   // per grab held and landed
/** A flat hop earns 4% of the points for the same move off a kicker or rail. */
export const flightValue = (points, feature) => feature ? points : Math.round(points * 0.04);
export const BIG_AIR_TIME = 1.06; // longer than a fully charged jump on level snow (0.77 s)
export const MIN_AIR_POINTS = 0.32; // seconds of air before a popped flight pays anything

export function landingPoints({ airTime, ramp, popped, fromRail }) {
  if (!popped || airTime < MIN_AIR_POINTS) return 0;
  const base = Math.round(airTime / AIR_SCALE * 10) * 10;   // the same points as the v1.6 flight this one replaces
  return flightValue(ramp ? base * 2 + 50 : base, ramp || fromRail || airTime >= BIG_AIR_TIME);
}

export function airPoints(airTime, ramp, popped, spins = 0, grabs = 0, flips = 0) {
  if (airTime < MIN_AIR_POINTS || (!popped && !spins && !grabs && !flips)) return 0;
  return landingPoints({ airTime, ramp, popped }) + flightValue(trickPoints(spins) + GRAB_POINTS * grabs + FLIP_POINTS * flips, ramp || airTime >= BIG_AIR_TIME);
}
/** What the callout card says for a grab. */
export function grabName(kind) { return kind === 'tail' ? 'TAIL GRAB!' : 'MUTE GRAB!'; }
/** 360 = 250, 720 = 750, 1080 = 1500: every extra turn pays more than the last. */
export function trickPoints(spins = 0) { return SPIN_POINTS * spins * (spins + 1) / 2; }
/** What the callout card says for a number of full turns. */
export function trickName(spins) { return spins > 0 ? `${spins * 360}!` : ''; }
