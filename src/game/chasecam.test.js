import { describe, it, expect } from 'vitest';
import { createChaseCam, stepChaseCam, camReport, CAM } from './chasecam.js';

const DT = 1 / 60;
const run = (c, skier, seconds) => { let max = 0; for (let t = 0; t < seconds; t += DT) { stepChaseCam(c, skier, DT); max = Math.max(max, Math.abs(c.lateral)); } return max; };

describe('chase camera', () => {
  it('sits behind and above a skier going straight, dead centre', () => {
    const c = createChaseCam(); run(c, { speed: 15, heading: 0, air: 0 }, 2);
    const r = camReport(c);
    expect(r.behind).toBeGreaterThan(6); expect(r.behind).toBeLessThan(14);
    expect(r.height).toBeGreaterThan(2.5); expect(r.height).toBeLessThan(6);
    expect(Math.abs(r.lateral)).toBeLessThan(1e-6);
  });
  it('sways out while carving (opposite the turn, a small lag) and never far', () => {
    const c = createChaseCam();
    const max = run(c, { speed: 16, heading: 0.6, air: 0 }, 1.5);
    expect(c.lateral).toBeLessThan(-0.3);           // trails behind a skier moving right
    expect(max).toBeGreaterThan(0.3); expect(max).toBeLessThan(3.5);
    expect(c.roll).toBeLessThan(0); expect(Math.abs(c.roll)).toBeLessThan(0.1);   // a few degrees at most
    expect(c.yaw).toBeGreaterThan(0);
    const max2 = run(c, { speed: 16, heading: -0.6, air: 0 }, 1.5);
    expect(c.lateral).toBeGreaterThan(0.3); expect(max2).toBeLessThan(3.5);
  });
  it('settles back behind within ~1.5 s of going straight', () => {
    const c = createChaseCam(); run(c, { speed: 16, heading: 0.6, air: 0 }, 1.5);
    run(c, { speed: 16, heading: 0, air: 0 }, 1.5);
    expect(Math.abs(c.lateral)).toBeLessThan(0.15); expect(Math.abs(c.roll)).toBeLessThan(0.01);
  });
  it('rises a little in the air and stays above the skier', () => {
    const c = createChaseCam(); run(c, { speed: 15, heading: 0, air: 0 }, 1);
    const h0 = c.rise; run(c, { speed: 15, heading: 0, air: 3 }, 0.8);
    expect(c.rise).toBeGreaterThan(h0 + 0.5); expect(c.rise).toBeLessThan(3);
    expect(camReport(c).height).toBeGreaterThanOrEqual(0.8);
    run(c, { speed: 15, heading: 0, air: 7 }, 0.8);
    expect(camReport(c).height).toBeGreaterThanOrEqual(1.5);
  });
  it('holds on a crash, then eases back', () => {
    const c = createChaseCam(); run(c, { speed: 16, heading: 0.4, air: 0 }, 1);
    run(c, { speed: 1, heading: 0.4, air: 0, crashed: true }, 1.2);
    expect(c.crashK).toBeGreaterThan(0.9); expect(Math.abs(c.lateral)).toBeLessThan(0.3);
    expect(c.behind).toBeGreaterThan(5); expect(c.behind).toBeLessThan(12);
    run(c, { speed: 12, heading: 0, air: 0 }, 3);
    expect(c.crashK).toBeLessThan(0.05);
    expect(c.behind).toBeCloseTo(CAM.behind + 12 * CAM.behindSpeed, 1);
  });
});
