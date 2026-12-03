// Deterministic player inputs shared by the release calibration and grade regressions.
import { featureHeight } from '../src/game/course.js';
import { createGame } from '../src/game/game.js';
import { PHYS, AIR_SCALE } from '../src/game/physics.js';

const dt = 1 / 120;
const clampSteer = x => Math.max(-1, Math.min(1, x));

function freestyle(course) {
  const rails = course.rails.filter(r => r.line === 'main');
  const ramps = course.ramps.filter(r => r.line === 'main');
  let railIndex = 0, rampIndex = 0, nextFlip = false, tappedLip = false;
  return (s, input) => {
    while (rails[railIndex] && s.d > rails[railIndex].d + rails[railIndex].len) railIndex++;
    const rail = rails[railIndex];
    if (rail && !s.airborne && !s.rail && rail.d > s.d && rail.d - s.d < s.speed * 0.43 * AIR_SCALE) input.jump = true;
    if (s.rail && s.rail.d + s.rail.len - s.d < s.speed * 0.18) input.jump = true;
    while (ramps[rampIndex] && s.d > ramps[rampIndex].d + ramps[rampIndex].len + 1) rampIndex++;
    const ramp = ramps[rampIndex], toLip = ramp ? ramp.d + ramp.len - s.d : Infinity;
    if (toLip > -0.2 && toLip <= 1.4 && !s.airborne && !tappedLip) {
      input.jump = true; nextFlip = true; tappedLip = true;
    }
    if (toLip > 2) tappedLip = false;
    if (s.airborne && s.popped) {
      input.grab = true; input.flip = nextFlip; nextFlip = false;
      // Spin like a player: hold it while there is air, and near the snow let go once the skis are within the
      // landable angle (the last trim squares them). A spin held into the snow lands at whatever angle it has.
      const tLand = (s.vy + Math.sqrt(Math.max(0, s.vy * s.vy + 2 * PHYS.gravity * Math.max(0, s.air)))) / PHYS.gravity;
      const offAxis = Math.abs(s.spinA - Math.round(s.spinA / Math.PI) * Math.PI);
      input.steer = tLand > 0.3 || offAxis > 0.9 ? 1 : 0;
    }
  };
}

// The review route charges every hop, releases on clear straight snow, then
// repeats Q, mute and tail. Forecast the straightened flight to avoid gates and trees.
function flatHops(course) {
  let held = false, heldSteps = 0, nextFlip = false;
  return (s, input) => {
    if (s.crashT) held = false;
    if (!s.airborne && !s.rail && !s.crashT && s.d > 210) {
      const nearRamp = course.ramps.some(r => s.d >= r.d - 1 && s.d <= r.d + r.len + 1);
      if (!held && !nearRamp) {
        input.jump = true; held = true; heldSteps = 0;
      } else if (held && ++heldSteps > 60 && Math.abs(input.steer) < 0.08 && featureHeight(course, s.d, s.x) < 0.01) {
        const flight = 1.10 * AIR_SCALE, end = s.d + s.speed * flight + 1;
        const straighten = PHYS.headingRate * PHYS.trickStraighten;
        const xAt = t => s.x + s.speed * Math.sin(s.heading) * (1 - Math.exp(-straighten * t)) / straighten;
        const nearFeature = course.ramps.some(r => end >= r.d - 1 && s.d <= r.d + r.len + 1)
          || course.rails.some(r => end >= r.d - 2 && s.d <= r.d + r.len + 1);
        const miss = course.gates.some(g => end >= g.d && s.d <= g.d && Math.abs(xAt((g.d - s.d) / s.speed) - g.x) > 3.4);
        const hit = course.obstacles.some(o => o.d >= s.d - 3 && o.d <= end + 7
          && Math.abs(xAt(Math.min(flight, (o.d - s.d) / Math.max(1, s.speed))) - o.x) < o.r + 0.5);
        if (!nearFeature && !miss && !hit) {
          input.jumpReleased = true; held = false; nextFlip = true;
        }
      }
    }
    input.jumpHeld = held;
    input.grab = true;
    if (s.airborne && s.popped) {
      input.flip = nextFlip; nextFlip = false;
      input.steer = 0;
      if (s.airTime > 0.38 * AIR_SCALE) input.grab = 'tail';
    }
  };
}

export function runGradeRoute(course, mode) {
  const game = createGame(course);
  const drive = mode === 'flat-hop' ? flatHops(course) : mode === 'freestyle' ? freestyle(course) : null;
  if (mode === 'flat-hop') game.start();
  else game.skipCountdown();
  let lipPops = 0, flatPops = 0;
  const causes = [];
  while (!game.result && game.clock < 550) {
    const s = game.skier;
    const look = 0.3 * s.speed + 1;
    const steer = drive || mode.startsWith('clean-')
      ? Math.atan2(course.lineX(s.d + look) - s.x, look) / PHYS.maxHeading
      : (course.lineX(s.d + 12) - s.x) * 0.5;
    const input = { tuck: !mode.endsWith('cruise'), steer: clampSteer(steer) };
    if (drive) {
      drive(s, input);
      input.turbo = game.turbo >= 1 && !s.airborne;
    }
    for (const e of game.step(dt, input)) {
      if (e.type === 'crash') causes.push(`${e.cause}@${Math.round(s.d)}`);
      if (e.type === 'jump' && s.popped) {
        if (e.ramp) lipPops++;
        else if (!s.fromRail) flatPops++;
      }
    }
  }
  if (!game.result) throw Error('Did not finish the ' + mode + ' route');
  return { ...game.result, lipPops, flatPops, causes };
}
