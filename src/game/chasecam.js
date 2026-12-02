// Paper Ski: the chase camera rig (Mario Kart style). Pure numbers (chasecam.test.js); main.js turns them into a pose.
// The camera sits directly behind (uphill of) the skier and a little above, looking down the slope past them. It is
// not rigidly locked: sideways it trails the skier on a damped spring (a small lag that swings out while carving and
// settles back when the skier runs straight), it yaws a little into the turn and rolls a few degrees with it.

export const CAM = {
  behind: 6.6, behindSpeed: 0.05,     // metres uphill of the skier (+ per m/s)
  height: 4.5,                        // metres above the skier's feet
  lagPerV: 0.2, lagMax: 2.4,          // sideways lag: metres per m/s of sideways speed, capped
  hz: 1.05, zeta: 0.62,               // the sway spring (a little overshoot = the wiggle)
  yaw: 0.2, roll: 0.085,              // of the heading: looks into the turn, banks with it (a few degrees)
  airRise: 0.8,                       // share of the skier's height above the slope (ramp + air) the camera rises
  airLook: 0.7,                       // share of it the look target rises: the skier stays in the middle band of the frame
  airBehind: 0.35, airBehindMax: 2.2, // pulls IN on big air (never back): the skier stays big in the frame
  lookAhead: 14, crashLookAhead: 3.5,
  crashBehind: 7.4, crashRise: 2.1, crashSide: 2.7,   // a crash: swing out to one side and up, look down on the tumble
  nudge: 2.6, nudgeRoll: 0.5,         // an edge snap kicks the sway spring (a small jolt, gone in half a second)
  fov: 56, fovSpeed: 0.3, fovTurbo: 12.5,          // degrees, + per m/s, + the turbo kick
  kickIn: 16, kickOut: 2.2,           // the kick snaps in (1/s) and eases out
};

export function createChaseCam() {
  return { lateral: 0, lateralV: 0, behind: CAM.behind, height: CAM.height, rise: 0, look: 0, ahead: CAM.lookAhead, yaw: 0, roll: 0, rollV: 0, fov: CAM.fov, fovBase: CAM.fov, kick: 0, crashK: 0 };
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** A short sideways jolt (dir = the side the skier just snapped to): the camera is thrown the other way and springs back. */
export function nudgeChaseCam(c, dir) { c.lateralV -= dir * CAM.nudge; c.rollV -= dir * CAM.nudgeRoll; return c; }

/** skier: { speed, heading, air, ground, crashed, crashSide (-1 | 1: the open side to swing to) }. Advances the rig; returns it. */
export function stepChaseCam(c, skier, dt) {
  const vx = skier.speed * Math.sin(skier.heading);
  const target = skier.crashed ? (skier.crashSide || 0) * CAM.crashSide : -clamp(vx * CAM.lagPerV, -CAM.lagMax, CAM.lagMax);
  const w = 2 * Math.PI * CAM.hz, n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
  const rollT = skier.crashed ? 0 : -skier.heading * CAM.roll;
  for (let i = 0; i < n; i++) {
    c.lateralV += (-w * w * (c.lateral - target) - 2 * CAM.zeta * w * c.lateralV) * h;
    c.lateral += c.lateralV * h;
    c.rollV += (-w * w * 1.6 * (c.roll - rollT) - 2 * 0.8 * w * 1.26 * c.rollV) * h;
    c.roll += c.rollV * h;
  }
  c.lateral = clamp(c.lateral, -4.2, 4.2);
  // on a crash the camera holds its place for a moment (the skier tumbles on ahead), then eases back in
  c.crashK += ((skier.crashed ? 1 : 0) - c.crashK) * (1 - Math.exp(-dt * (skier.crashed ? 5 : 1.6)));
  const lift = (skier.air || 0) + (skier.ground || 0);
  const behindT = CAM.behind + skier.speed * CAM.behindSpeed + (CAM.crashBehind - CAM.behind) * c.crashK - Math.min(CAM.airBehindMax, (skier.air || 0) * CAM.airBehind) * (1 - c.crashK);
  c.behind += (behindT - c.behind) * (1 - Math.exp(-dt * (skier.crashed ? 1.3 : 3.5)));
  c.behind = clamp(c.behind, 4.5, 16);
  const riseT = lift * CAM.airRise + CAM.crashRise * c.crashK;
  c.rise += (riseT - c.rise) * (1 - Math.exp(-dt * (riseT > c.rise ? 9 : 5)));   // quick to follow a launch, softer coming down
  const lookT = lift * CAM.airLook;
  c.look += (lookT - c.look) * (1 - Math.exp(-dt * (lookT > c.look ? 9 : 14)));
  c.ahead = CAM.lookAhead + (CAM.crashLookAhead - CAM.lookAhead) * c.crashK - Math.min(3, c.look * 0.65) * (1 - c.crashK);
  c.yaw += ((skier.crashed ? 0 : skier.heading * CAM.yaw) - c.yaw) * (1 - Math.exp(-dt * 4));
  // the lens opens a little with speed; turbo kicks it wide at once and lets go slowly (a punch, never a blur)
  c.fovBase += (CAM.fov + skier.speed * CAM.fovSpeed - c.fovBase) * (1 - Math.exp(-dt * 2.5));
  c.kick += ((skier.turbo ? 1 : 0) - c.kick) * (1 - Math.exp(-dt * (skier.turbo ? CAM.kickIn : CAM.kickOut)));
  c.fov = c.fovBase + CAM.fovTurbo * c.kick;
  // metres above the skier's skis: in the air the skier climbs toward the top of the frame, the camera only part-way
  c.height = Math.max(1.6, CAM.height + c.rise - lift);
  return c;
}

/** The contract the test hook reports: metres behind, metres above the skier, sideways offset. */
export function camReport(c) {
  return { behind: +c.behind.toFixed(3), height: +c.height.toFixed(3), lateral: +c.lateral.toFixed(3) };
}
