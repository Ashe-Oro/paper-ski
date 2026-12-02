import { describe, it, expect } from 'vitest';
import { createChaseCam, stepChaseCam, nudgeChaseCam, camReport, CAM } from './chasecam.js';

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
  it('rises with the skier in the air (most of the way) and stays above and behind them', () => {
    const c = createChaseCam(); run(c, { speed: 15, heading: 0, air: 0 }, 1);
    const h0 = c.rise; run(c, { speed: 15, heading: 0, air: 3 }, 0.8);
    expect(c.rise).toBeGreaterThan(h0 + 1.8); expect(c.rise).toBeLessThan(3);
    expect(camReport(c).height).toBeGreaterThanOrEqual(0.8);
    expect(c.look).toBeGreaterThan(1.5); expect(c.look).toBeLessThan(3);   // the look target follows too: the skier stays mid-frame
    run(c, { speed: 15, heading: 0, air: 9 }, 0.8);
    const r = camReport(c);
    expect(r.height).toBeGreaterThanOrEqual(1.5); expect(r.height).toBeLessThanOrEqual(12);
    expect(r.behind).toBeGreaterThanOrEqual(3); expect(r.behind).toBeLessThanOrEqual(25);
  });
  it('keeps the contract through a whole big jump (behind 3-25, height 0.8-12)', () => {
    const c = createChaseCam(); run(c, { speed: 20, heading: 0, air: 0 }, 1);
    let vy = 12.4, air = 3.3;
    for (let t = 0; t < 3 && air > 0; t += DT) {
      vy -= 13 * DT; air = Math.max(0, air + vy * DT); stepChaseCam(c, { speed: 22, heading: 0, air, ground: 0 }, DT);
      const r = camReport(c);
      expect(r.height).toBeGreaterThanOrEqual(0.8); expect(r.height).toBeLessThanOrEqual(12);
      expect(r.behind).toBeGreaterThanOrEqual(3); expect(r.behind).toBeLessThanOrEqual(25);
    }
  });
  it('an edge snap jolts the sway and it settles again', () => {
    const c = createChaseCam(); run(c, { speed: 16, heading: 0, air: 0 }, 1);
    nudgeChaseCam(c, 1);
    const max = run(c, { speed: 16, heading: 0, air: 0 }, 0.4);
    expect(max).toBeGreaterThan(0.12); expect(max).toBeLessThan(1);
    run(c, { speed: 16, heading: 0, air: 0 }, 1.5);
    expect(Math.abs(c.lateral)).toBeLessThan(0.05);
  });
  it('swings out to the open side and up on a crash, then eases back', () => {
    const c = createChaseCam(); run(c, { speed: 16, heading: 0.4, air: 0 }, 1);
    run(c, { speed: 1, heading: 0.4, air: 0, crashed: true, crashSide: -1 }, 1.2);
    expect(c.crashK).toBeGreaterThan(0.9); expect(c.lateral).toBeLessThan(-1.5); expect(c.lateral).toBeGreaterThan(-4.2);
    expect(c.rise).toBeGreaterThan(1.2);
    expect(c.behind).toBeGreaterThan(5); expect(c.behind).toBeLessThan(12);
    run(c, { speed: 12, heading: 0, air: 0 }, 3);
    expect(c.crashK).toBeLessThan(0.05); expect(Math.abs(c.lateral)).toBeLessThan(0.1);
    expect(c.behind).toBeCloseTo(CAM.behind + 12 * CAM.behindSpeed, 1);
  });
  it('turbo kicks the lens wide at once (more than 10 degrees) and lets go slowly', () => {
    const c = createChaseCam(), sk = { speed: 26, heading: 0, air: 0 };
    run(c, sk, 3); const base = c.fov;
    expect(base).toBeGreaterThan(CAM.fov + 5); expect(base).toBeLessThan(CAM.fov + 10);   // speed alone opens it a little
    run(c, { ...sk, turbo: true }, 0.2);
    expect(c.fov).toBeGreaterThan(base + 10);          // snapped in within a fifth of a second
    run(c, { ...sk, turbo: true }, 1); expect(c.fov).toBeLessThan(84);
    run(c, sk, 0.25); expect(c.fov).toBeGreaterThan(base + 5);   // eases out: still wide a quarter second later
    run(c, sk, 3); expect(c.fov).toBeLessThan(base + 0.5);
  });
});
