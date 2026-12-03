// Paper Ski: where the park's ground chevrons and tall sail flags go. Pure numbers (park-marks.test.js); world.js draws them.
import { centreX, baseY, EDGE } from './course.js';

/** Half-width and arm lengths of a kicker's way-in chevron (metres): a fat V of red card pointing at the lip. */
export const CHEVRON = { half: 2.4, point: 1.25, thick: 0.8, start: 1.2 };

/** The three chevrons on the way in to every kicker: [{ x, d (its back edge), scale, k (0 = nearest the kicker) }]. */
export function kickerChevrons(course) {
  const out = [];
  for (const p of course.ramps) {
    if (p.kind !== 'kicker') continue;
    for (const [k, back] of [[0, 5.5], [1, 10.5], [2, 15.5]]) {
      const d = p.d - back;
      out.push({ x: p.x + (centreX(d) - centreX(p.d)) * 0.5, d: d + CHEVRON.start, scale: 1 - k * 0.12, k, ramp: p });
    }
  }
  return out;
}

/**
 * A chevron as two convex quads on the plan of the slope ([[x, d], ...]: x across, d down the hill): the left arm and
 * the right arm. world.js cuts each to the folded snow's own facets, so the chevron lies flush on the surface and
 * bends with it (v1.6 laid a rigid card on the base slope: on a banked approach it floated at an angle).
 */
export function chevronArms({ x, d, scale = 1 }, grow = 0) {
  const w = (CHEVRON.half + grow) * scale, pt = CHEVRON.point * scale, th = (CHEVRON.thick + grow) * scale, g = grow * scale;
  return [
    [[x - w, d - g], [x, d + pt - g], [x, d + pt + th], [x - w, d + th]],
    [[x, d + pt - g], [x + w, d - g], [x + w, d + th], [x, d + pt + th]],
  ];
}

/**
 * The lift runs up the right bank: towers at centre + EDGE + 7, an 11 m crossbar, a cable 1.85 m either side of it.
 * Its inner cable hangs about 10.7 m over the bank, 30 m right of the centre line.
 */
export const LIFT = { offset: EDGE + 7, arm: 1.85, height: 10.7 };

/**
 * The tall sail flags that bookend the park's feature clusters. The left one (teal, the quarter-pipe pictogram) is
 * 9.6 m tall, 18.6 m from the centre line. The right one (orange, PARK) stands on the lift's side: v1.6 planted it
 * the same way and, seen from the chase camera, its top poked through the lift cable behind it. It is now a quarter
 * shorter and 4 m further out, which keeps the whole sail under the cable from anywhere on the groomed piste's
 * middle (flagUnderCable).
 */
export const PARK_FLAG = { height: 9.6, reach: 3.05, inset: 18.6, liftSide: { inset: 22.6, scale: 0.75 }, pairGap: 78 };

/** [{ i (0 teal pictogram, 1 orange PARK), side, x (the pole), d, scale }] for a course. */
export function parkFlagSpots(course) {
  const park = course.zones.find((z) => z.id === 'park'), out = [];
  if (!park) return out;
  const features = [...course.ramps, ...course.rails].filter((p) => p.line === 'main' && p.d >= park.d && p.d < park.end).sort((a, b) => a.d - b.d);
  let lastPair = -Infinity;
  for (const p of features) {
    if (p.d - lastPair < PARK_FLAG.pairGap) continue;
    lastPair = p.d;
    for (const [i, side] of [-1, 1].entries()) {
      const d = p.d + i * 3, lift = side > 0;
      out.push({ i, side, d, scale: lift ? PARK_FLAG.liftSide.scale : 1, x: centreX(d) + side * (lift ? PARK_FLAG.liftSide.inset : PARK_FLAG.inset) - 1.3 });
    }
  }
  return out;
}

/**
 * Seen from an eye at (x, height above the piste) level with the flag, is the top of the flag's sail below the inner
 * lift cable? Both recede to the same vanishing point, so comparing their slopes from the eye at the flag's own
 * distance decides it for the whole approach. Returns the clearance in metres at the flag's distance (> 0 = clear).
 */
export function flagUnderCable(spot, eye = { x: 0, height: 3.6 }, ground = baseY) {
  const c = centreX(spot.d), eyeX = c + eye.x, eyeY = ground(spot.d, eyeX) + eye.height;
  const cableX = c + LIFT.offset - LIFT.arm, cableY = ground(spot.d, c + LIFT.offset) + LIFT.height;
  let worst = Infinity;
  // the sail's top edge: from the pole to its far corner
  for (const reach of [0.65, 2.38, PARK_FLAG.reach]) {
    const topX = spot.x + reach * spot.scale, topY = ground(spot.d, spot.x) + PARK_FLAG.height * spot.scale;
    const run = topX - eyeX;
    if (run <= 0.5 || cableX - eyeX <= run) continue;   // beside or behind the eye, or beyond the cable: it cannot cross it
    const cableAt = eyeY + (cableY - eyeY) * (run / (cableX - eyeX));   // the sight line to the cable, at the flag
    worst = Math.min(worst, cableAt - topY);
  }
  return worst;
}
