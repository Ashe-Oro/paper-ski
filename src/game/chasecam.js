// Paper Ski: the chase camera rig (Mario Kart style). Pure numbers (chasecam.test.js); main.js turns them into a pose.
// The camera sits directly behind (uphill of) the skier and a little above, looking down the slope past them. It is
// not rigidly locked: sideways it trails the skier on a damped spring (a small lag that swings out while carving and
// settles back when the skier runs straight), it yaws a little into the turn and rolls a few degrees with it.

export const CAM = {
  behind: 6.6, behindSpeed: 0.07,     // metres uphill of the skier (+ per m/s)
  height: 4.5,                        // metres above the skier's feet
  lagPerV: 0.2, lagMax: 2.4,          // sideways lag: metres per m/s of sideways speed, capped
  hz: 1.05, zeta: 0.62,               // the sway spring (a little overshoot = the wiggle)
  yaw: 0.2, roll: 0.085,              // of the heading: looks into the turn, banks with it (a few degrees)
  airRise: 0.42,                      // share of the skier's air height the camera rises
  crashBehind: 6.2, crashRise: 0.9,
  fov: 56, fovSpeed: 0.34, fovTurbo: 7,            // degrees, + per m/s
};

export function createChaseCam() {
  return { lateral: 0, lateralV: 0, behind: CAM.behind, height: CAM.height, rise: 0, yaw: 0, roll: 0, rollV: 0, fov: CAM.fov, crashK: 0 };
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** skier: { speed, heading, air, crashed }. Advances the rig; returns it. */
export function stepChaseCam(c, skier, dt) {
  const vx = skier.speed * Math.sin(skier.heading);
  const target = skier.crashed ? 0 : -clamp(vx * CAM.lagPerV, -CAM.lagMax, CAM.lagMax);
  const w = 2 * Math.PI * CAM.hz, n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
  const rollT = skier.crashed ? 0 : -skier.heading * CAM.roll;
  for (let i = 0; i < n; i++) {
    c.lateralV += (-w * w * (c.lateral - target) - 2 * CAM.zeta * w * c.lateralV) * h;
    c.lateral += c.lateralV * h;
    c.rollV += (-w * w * 1.6 * (c.roll - rollT) - 2 * 0.8 * w * 1.26 * c.rollV) * h;
    c.roll += c.rollV * h;
  }
  c.lateral = clamp(c.lateral, -4, 4);
  // on a crash the camera holds its place for a moment (the skier tumbles on ahead), then eases back in
  c.crashK += ((skier.crashed ? 1 : 0) - c.crashK) * (1 - Math.exp(-dt * (skier.crashed ? 5 : 1.6)));
  const behindT = CAM.behind + skier.speed * CAM.behindSpeed + (CAM.crashBehind - CAM.behind) * c.crashK;
  c.behind += (behindT - c.behind) * (1 - Math.exp(-dt * (skier.crashed ? 1.3 : 3.5)));
  c.behind = clamp(c.behind, 4.5, 14);
  const riseT = skier.air * CAM.airRise + CAM.crashRise * c.crashK;
  c.rise += (riseT - c.rise) * (1 - Math.exp(-dt * 5));
  c.yaw += ((skier.crashed ? 0 : skier.heading * CAM.yaw) - c.yaw) * (1 - Math.exp(-dt * 4));
  c.fov += (CAM.fov + skier.speed * CAM.fovSpeed + (skier.turbo ? CAM.fovTurbo : 0) - c.fov) * (1 - Math.exp(-dt * (skier.turbo ? 7 : 2.5)));   // a snappy kick on turbo
  // metres above the skier's skis: in the air the skier climbs toward the top of the frame, the camera only part-way
  c.height = Math.max(1.6, CAM.height + c.rise - skier.air - (skier.ground || 0));
  return c;
}

/** The contract the test hook reports: metres behind, metres above the skier, sideways offset. */
export function camReport(c) {
  return { behind: +c.behind.toFixed(3), height: +c.height.toFixed(3), lateral: +c.lateral.toFixed(3) };
}
