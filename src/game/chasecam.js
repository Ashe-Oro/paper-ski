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
  // big air: on the snow the camera climbs a ramp with the skier; at the launch its height hangs back (the skier
  // shoots up the frame), then it follows from a little above the skis and tips up a few degrees. It no longer pulls
  // IN on the skier (round 4 flew 4.6 m behind: the skier filled the middle of the frame and hid the landing): it
  // holds its distance, about 2 m further back than that, so the skier flies in the upper middle of the frame about a
  // fifth of its height tall, and the piste, the racing line and the next gate are in plain view underneath: you can
  // see where you will land. On the way down it is slow to drop (the landing comes up to meet them), and the touchdown
  // knocks it down for a tenth of a second.
  groundRise: 0.9,                    // share of the ramp / mogul height under the skier the camera climbs on the snow
  climb: [12, 26],                    // how fast it climbs (1/s): over a mogul, up the face of a ramp
  launchHold: 0.35,                   // seconds after a launch the camera's height stays where it was
  airClear: 1.3,                      // in the air the camera never comes closer than this above the skis (the contract asks 0.8)
  airTop: 3.4,                        // nor, in big air, further above them than this: coming down, the skier stays clear of the gauge at the foot of the frame
  airFrom: 1.2, airFull: 3.2,         // metres of air where the pull-back and the tip-up start and where they are all there
  airLook: 2.0,                       // metres the look target lifts in big air: about 5 degrees of pitch
  airBack: 0.3, airSpeedShare: 0.35,  // big air: a touch further back than the base distance, and most of the speed's share of it goes (the turbo lens is wide open up there)
  dip: 11, dipHz: 3.1, dipZeta: 0.55, dipMax: 0.7,   // the landing: a downward kick (m/s per unit of power), sprung back
  lookAhead: 14, crashLookAhead: 3.5,
  crashBehind: 7.4, crashRise: 2.1, crashSide: 2.7,   // a crash: swing out to one side and up, look down on the tumble
  nudge: 2.6, nudgeRoll: 0.5,         // an edge snap kicks the sway spring (a small jolt, gone in half a second)
  fov: 56, fovSpeed: 0.3, fovTuck: 5, fovTurbo: 12.5, fovMax: 84,
  kickIn: 16, kickOut: 2.2,           // the kick snaps in (1/s) and eases out
};

export function createChaseCam() {
  return { lateral: 0, lateralV: 0, behind: CAM.behind, height: CAM.height, rise: 0, look: 0, ahead: CAM.lookAhead, yaw: 0, roll: 0, rollV: 0, fov: CAM.fov, fovBase: CAM.fov, kick: 0, crashK: 0,
    airT: 0, airK: 0, dip: 0, dipV: 0 };
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** A short sideways jolt (dir = the side the skier just snapped to): the camera is thrown the other way and springs back. */
export function nudgeChaseCam(c, dir) { c.lateralV -= dir * CAM.nudge; c.rollV -= dir * CAM.nudgeRoll; return c; }

/** A landing (power ~0.4 for a hop .. 1.5 for a huge slam): the camera is knocked down for a tenth of a second and springs back. */
export function landChaseCam(c, power = 1) { c.dipV -= CAM.dip * clamp(power, 0, 1.6); return c; }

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
  const air = skier.air || 0, ground = skier.ground || 0, lift = air + ground, flying = air > 0.05;
  // (big air: back airBack metres, so the skier is about a fifth of the frame tall and the landing shows under them)
  const behindT = CAM.behind + skier.speed * CAM.behindSpeed * (1 - (1 - CAM.airSpeedShare) * c.airK) + (CAM.crashBehind - CAM.behind) * c.crashK + CAM.airBack * c.airK * (1 - c.crashK);
  c.behind += (behindT - c.behind) * (1 - Math.exp(-dt * (skier.crashed ? 1.3 : 3.5)));
  c.behind = clamp(c.behind, 4.5, 16);
  // height: `need` is the rise that keeps the lens airClear above the skis. On the snow the camera climbs most of a
  // ramp with the skier; for launchHold after a launch it hangs back, then it chases; coming down it is slow to drop
  c.airT = flying ? c.airT + dt : 0;
  const need = Math.max(0, lift - (CAM.height - CAM.airClear));
  const riseT = (flying ? need : Math.max(ground * CAM.groundRise, need)) + CAM.crashRise * c.crashK;
  const hold = flying && c.airT < CAM.launchHold && !skier.crashed;
  // (up the face of a ramp it rides close behind the skis, about a thirtieth of a second behind: at the lip the skier stands
  // where they do on the snow, so the launch shoots them up the frame; over a mogul's half metre it stays soft)
  const climb = flying ? 8 : CAM.climb[0] + (CAM.climb[1] - CAM.climb[0]) * clamp((ground - 1) / 2, 0, 1);
  c.rise += (riseT - c.rise) * (1 - Math.exp(-dt * (hold ? 0.3 : riseT > c.rise ? climb : flying ? 2.4 : 5)));
  if (c.rise < need) c.rise = need;
  if (flying && !skier.crashed) { const cap = Math.max(need, lift - (CAM.height - CAM.airTop), ground * CAM.groundRise); if (c.rise > cap) c.rise += (cap - c.rise) * (1 - Math.exp(-dt * 16)); }   // eased, never a snap
  // pitch: the look target moves with the camera (the same view, higher), and in big air lifts a little more
  const airT = skier.crashed ? 0 : clamp((air - CAM.airFrom) / (CAM.airFull - CAM.airFrom), 0, 1);
  c.airK += (airT - c.airK) * (1 - Math.exp(-dt * (airT > c.airK ? 7 : 9)));
  c.look = c.rise * (1 - c.crashK) + CAM.airLook * c.airK;
  c.ahead = CAM.lookAhead + (CAM.crashLookAhead - CAM.lookAhead) * c.crashK;
  // the landing dip: a damped spring kicked by landChaseCam
  {
    const wd = 2 * Math.PI * CAM.dipHz;
    for (let i = 0; i < n; i++) { c.dipV += (-wd * wd * c.dip - 2 * CAM.dipZeta * wd * c.dipV) * h; c.dip += c.dipV * h; }
    c.dip = clamp(c.dip, -CAM.dipMax, CAM.dipMax * 0.4);
  }
  c.yaw += ((skier.crashed ? 0 : skier.heading * CAM.yaw) - c.yaw) * (1 - Math.exp(-dt * 4));
  const surge = clamp((skier.speed - 18) / 18, 0, 1);
  const lens = CAM.fov + skier.speed * CAM.fovSpeed + (skier.tuck ? CAM.fovTuck * surge : 0);
  c.fovBase += (lens - c.fovBase) * (1 - Math.exp(-dt * 3.5));
  const kick = skier.turbo ? 1 : skier.boost ? 0.55 : 0;
  c.kick += (kick - c.kick) * (1 - Math.exp(-dt * (kick > c.kick ? CAM.kickIn : CAM.kickOut)));
  c.fov = Math.min(CAM.fovMax, c.fovBase + CAM.fovTurbo * c.kick);
  // metres above the skier's skis (the dip may borrow a little of the clearance, never past 1 m)
  c.height = Math.max(1.0, CAM.height + c.rise - lift + c.dip);
  return c;
}

/** The contract the test hook reports: metres behind, metres above the skier, sideways offset. */
export function camReport(c) {
  return { behind: +c.behind.toFixed(3), height: +c.height.toFixed(3), lateral: +c.lateral.toFixed(3) };
}
