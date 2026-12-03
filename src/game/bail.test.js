import { describe, it, expect } from 'vitest';
import { bailPose, BAIL } from './bail.js';

describe('the bail (crash tumble, sprawl, get up)', () => {
  it('starts upright at the impact and ends upright on the skis', () => {
    const start = bailPose(0);
    expect(start.stage).toBe('tumble');
    expect(start.pitch).toBeCloseTo(0, 9); expect(start.roll).toBeCloseTo(0, 9); expect(start.splay).toBeCloseTo(0, 9);
    const end = bailPose(1);
    expect(end.stage).toBe('getup');
    expect(end.pitch).toBeCloseTo(0, 9); expect(end.lift).toBeCloseTo(0, 9); expect(end.splay).toBeCloseTo(0, 9);
  });
  it('tumbles head over heels more than two full turns, cartwheeling to the given side, off the snow', () => {
    let far = 0, lean = 0, high = 0;
    for (let u = 0; u < BAIL.tumbleEnd; u += 0.01) {
      const p = bailPose(u, -1);
      expect(p.stage).toBe('tumble');
      far = Math.min(far, p.pitch); lean = Math.min(lean, p.roll); high = Math.max(high, p.lift);
      expect(p.lift).toBeGreaterThanOrEqual(BAIL.lie - 1e-9);
    }
    expect(-far).toBeGreaterThan(4 * Math.PI);
    expect(lean).toBeLessThan(-0.6);
    expect(high).toBeGreaterThan(0.5);
    expect(bailPose(0.3, 1).roll).toBeCloseTo(-bailPose(0.3, -1).roll, 12);
  });
  it('lies flat and still on the snow before getting up, with no jump in the pose between stages', () => {
    const lying = bailPose((BAIL.tumbleEnd + BAIL.sprawlEnd) / 2);
    expect(lying).toEqual({ stage: 'sprawl', pitch: -Math.PI / 2, roll: 0, lift: BAIL.lie, splay: 1 });
    const turn = Math.PI * 2, wrap = (a) => a - Math.round(a / turn) * turn;
    for (const edge of [BAIL.tumbleEnd, BAIL.sprawlEnd]) {
      const a = bailPose(edge - 1e-6), b = bailPose(edge + 1e-6);
      expect(wrap(a.pitch - b.pitch)).toBeCloseTo(0, 3);
      expect(a.roll - b.roll).toBeCloseTo(0, 3); expect(a.lift - b.lift).toBeCloseTo(0, 3); expect(a.splay - b.splay).toBeCloseTo(0, 3);
    }
  });
  it('clamps outside the crash', () => {
    expect(bailPose(-1)).toEqual(bailPose(0)); expect(bailPose(2)).toEqual(bailPose(1));
  });
});
