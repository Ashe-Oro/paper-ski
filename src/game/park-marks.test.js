import { describe, it, expect } from 'vitest';
import { generateCourse, setCourseShape, centreX, HALF_W } from './course.js';
import { kickerChevrons, chevronArms, parkFlagSpots, flagUnderCable, CHEVRON, PARK_FLAG, LIFT } from './park-marks.js';

const course = generateCourse(1);
const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

describe('kicker chevrons lie on the snow', () => {
  it('three per kicker, on the way in, shrinking with distance; side kickers on the banks included', () => {
    const kickers = course.ramps.filter((p) => p.kind === 'kicker'), marks = kickerChevrons(course);
    expect(marks).toHaveLength(kickers.length * 3);
    expect(kickers.some((p) => p.line === 'side' && Math.abs(p.x - centreX(p.d)) > 10)).toBe(true);
    for (const m of marks) {
      expect(m.d).toBeLessThan(m.ramp.d - 2); expect(m.d).toBeGreaterThan(m.ramp.d - 16);
      expect(m.scale).toBeCloseTo(1 - m.k * 0.12, 12);
      expect(Math.abs(m.x - m.ramp.x)).toBeLessThan(1.5);
    }
  });
  it('each chevron is two convex quads that meet down the middle and point down the hill', () => {
    for (const grow of [0, 0.09]) {
      const [left, right] = chevronArms({ x: 10, d: 100, scale: 0.88 }, grow);
      for (const quad of [left, right]) {
        expect(quad).toHaveLength(4);
        const turns = quad.map((p, i) => Math.sign(cross(p, quad[(i + 1) % 4], quad[(i + 2) % 4])));
        expect(new Set(turns).size).toBe(1);   // convex: world.js can clip it to the snow's facets
      }
      expect(left[1]).toEqual(right[0]); expect(left[2]).toEqual(right[3]);   // the shared spine
      const tipD = Math.max(...left.map((p) => p[1])), backD = Math.min(...left.map((p) => p[1]));
      expect(left[2][1]).toBe(tipD);                                          // the point is the furthest down the hill
      expect(tipD - backD).toBeCloseTo((CHEVRON.point + CHEVRON.thick + grow) * 0.88 + grow * 0.88, 9);
      expect(right[1][0] - left[0][0]).toBeCloseTo(2 * (CHEVRON.half + grow) * 0.88, 9);
    }
  });
});

describe('the PARK flag stands clear of the lift cable', () => {
  it('pairs of flags mark the park clusters: teal on the left, the orange PARK flag on the lift side, shorter and further out', () => {
    for (const seed of [1, 2, 3]) {
      setCourseShape(seed);
      const c = generateCourse(seed), spots = parkFlagSpots(c), park = c.zones.find((z) => z.id === 'park');
      expect(spots.length).toBeGreaterThanOrEqual(4); expect(spots.length % 2).toBe(0);
      for (const s of spots) {
        expect(s.d).toBeGreaterThanOrEqual(park.d); expect(s.d).toBeLessThan(park.end + 4);
        const off = s.x + 1.3 - centreX(s.d);
        if (s.side > 0) { expect(s.i).toBe(1); expect(s.scale).toBe(0.75); expect(off).toBeCloseTo(PARK_FLAG.liftSide.inset, 9); }
        else { expect(s.i).toBe(0); expect(s.scale).toBe(1); expect(off).toBeCloseTo(-PARK_FLAG.inset, 9); }
        expect(Math.abs(off)).toBeGreaterThan(HALF_W + 3);   // off the groomed piste
        expect(Math.abs(off)).toBeLessThan(LIFT.offset - 6);  // and well inside the lift line
      }
    }
    setCourseShape(1);
  });
  it('from the chase camera anywhere across the middle of the piste, the cable passes above the whole sail', () => {
    for (const seed of [1, 2, 3]) {
      setCourseShape(seed);
      const c = generateCourse(seed);
      for (const spot of parkFlagSpots(c).filter((s) => s.side > 0)) {
        for (const x of [-12, -6, 0, 6, 9]) for (const height of [3.2, 3.6, 4.4]) {
          expect(flagUnderCable(spot, { x, height }), `seed ${seed} eye ${x} / ${height}`).toBeGreaterThan(0.4);
        }
      }
    }
    setCourseShape(1);
  });
  it('the v1.6 placement (full height, 18.6 m out) put the top of the sail through the cable', () => {
    const now = parkFlagSpots(course).find((s) => s.side > 0);
    const v16 = { ...now, scale: 1, x: centreX(now.d) + PARK_FLAG.inset - 1.3 };
    expect(flagUnderCable(v16, { x: 0, height: 3.6 })).toBeLessThan(0);
    expect(flagUnderCable(now, { x: 0, height: 3.6 })).toBeGreaterThan(1);
  });
});
