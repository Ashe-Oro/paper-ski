import { describe, it, expect } from 'vitest';
import { createChaseCam, stepChaseCam, landChaseCam, nudgeChaseCam, camReport, CAM } from './chasecam.js';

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
  it('climbs a ramp with the skier on the snow, the same view from higher up', () => {
    const c = createChaseCam(); run(c, { speed: 15, heading: 0, air: 0, ground: 0 }, 1);
    run(c, { speed: 15, heading: 0, air: 0, ground: 3.3 }, 0.8);
    expect(c.rise).toBeGreaterThan(2.4); expect(c.rise).toBeLessThan(3.3);
    expect(c.look).toBeCloseTo(c.rise, 6);                          // no tip-up on the snow: the look target moved with the lens
    expect(camReport(c).height).toBeGreaterThanOrEqual(CAM.airClear);
  });
  it('rides up the face of a ramp close behind the skis (stepped at the physics rate), so the launch shoots the skier up the frame', () => {
    const c = createChaseCam(), H = 1 / 120; for (let t = 0; t < 1; t += H) stepChaseCam(c, { speed: 26, heading: 0, air: 0, ground: 0 }, H);
    for (let t = 0; t < 0.36; t += H) stepChaseCam(c, { speed: 26, heading: 0, air: 0, ground: (3.3 * t) / 0.36 }, H);   // a 3.3 m face in a third of a second
    expect(c.rise).toBeGreaterThan(CAM.groundRise * 3.3 - 0.6); expect(c.rise).toBeLessThanOrEqual(CAM.groundRise * 3.3);
    // over a mogul's half metre it is the soft climb it always was
    const m = createChaseCam(); for (let t = 0; t < 0.12; t += H) stepChaseCam(m, { speed: 26, heading: 0, air: 0, ground: (0.7 * t) / 0.12 }, H);
    expect(m.rise).toBeLessThan(CAM.groundRise * 0.7 * 0.6);
  });
  it('big air: the height hangs back at the launch, then the lens follows from just above the skis, drops back 2 m and tips up about 5 degrees', () => {
    const c = createChaseCam(); run(c, { speed: 20, heading: 0, air: 0, ground: 3.3 }, 1);
    const rise0 = c.rise, lip = camReport(c).height, behind0 = c.behind;
    // the launch: 11 m/s up off a 3.3 m lip
    let vy = 11, air = 3.3, t = 0, atHold = null, apex = null, lowest = 99, highest = 0;
    while (air > 0 && t < 4) {
      vy -= 13 * DT; air = Math.max(0, air + vy * DT); t += DT; stepChaseCam(c, { speed: 22, heading: 0, air, ground: 0 }, DT);
      const r = camReport(c); lowest = Math.min(lowest, r.height); if (air > 1.5) highest = Math.max(highest, r.height);
      if (vy < 0 && air > 1.5) expect(r.height).toBeLessThanOrEqual(CAM.airTop + 0.7);   // coming down: never far above the skis (they stay clear of the gauge)
      if (atHold == null && t >= 0.2) atHold = { rise: c.rise, height: r.height };
      if (apex == null && vy <= 0) apex = { rise: c.rise, height: r.height, look: c.look, airK: c.airK, air, behind: c.behind };
    }
    expect(atHold.rise).toBeLessThan(rise0 + 0.6);                  // 0.2 s in: the lens has barely moved while the skier climbed 2 m
    expect(atHold.height).toBeLessThan(lip - 1.2);
    expect(apex.air).toBeGreaterThan(6);
    expect(apex.height).toBeGreaterThanOrEqual(CAM.airClear - 1e-6); expect(apex.height).toBeLessThan(CAM.airClear + 0.5);   // right behind the skis at the top
    expect(highest).toBeLessThanOrEqual(CAM.height + 0.6);
    expect(apex.airK).toBeGreaterThan(0.9);
    // the tip-up as main.js builds the view: the lens is CAM.height up, the look target 1.45 m up and lookAhead down a 0.22 slope
    const drop = CAM.height + CAM.lookAhead * 0.22 - 1.45, deg = (y, x) => Math.atan2(y, x) * 180 / Math.PI;
    const pitch = deg(apex.look - apex.rise - drop, apex.behind + CAM.lookAhead) - deg(-drop, behind0 + CAM.lookAhead);
    expect(pitch).toBeGreaterThanOrEqual(4); expect(pitch).toBeLessThanOrEqual(6.5);
    expect(lowest).toBeGreaterThanOrEqual(0.8);                     // the contract, at every step of the flight
    // the air distance band: at the top the lens is 6.6 to 7.8 m behind (round 4 pulled in to 4.6 m and the skier hid the landing)
    expect(apex.behind).toBeGreaterThanOrEqual(CAM.behind); expect(apex.behind).toBeLessThanOrEqual(7.8);
    expect(apex.behind).toBeGreaterThanOrEqual(4.6 + 1.5); expect(apex.behind).toBeLessThanOrEqual(4.6 + 3.2);
    // so a 2.1 m skier stands about a fifth of the frame tall there (a 64 degree lens), never a quarter
    const tall = 2.1 / (2 * apex.behind * Math.tan((32 * Math.PI) / 180));
    expect(tall).toBeGreaterThan(0.19); expect(tall).toBeLessThan(0.25);
    // back on the snow it levels out again
    run(c, { speed: 22, heading: 0, air: 0, ground: 0 }, 1.5);
    expect(c.rise).toBeLessThan(0.1); expect(c.airK).toBeLessThan(0.02); expect(Math.abs(c.look)).toBeLessThan(0.1);
    expect(c.behind).toBeCloseTo(CAM.behind + 22 * CAM.behindSpeed, 1);   // and closes back in to its place on the snow
  });
  it('the lens never pulls in on a flying skier, at any height or speed (turbo included)', () => {
    for (const speed of [14, 22, 33]) for (const air of [0.6, 2, 4, 8]) {
      const c = createChaseCam(); run(c, { speed, heading: 0, air: 0 }, 1.5);
      run(c, { speed, heading: 0, air, ground: 0 }, 1.2);
      expect(c.behind, `speed ${speed} air ${air}`).toBeGreaterThanOrEqual(CAM.behind); expect(c.behind).toBeLessThanOrEqual(CAM.behind + speed * CAM.behindSpeed + CAM.airBack + 1e-6);
    }
  });
  it('a landing knocks the camera down for a tenth of a second and it springs back; a bigger slam dips further', () => {
    const dipOf = (power) => {
      const c = createChaseCam(); run(c, { speed: 20, heading: 0, air: 0 }, 1); landChaseCam(c, power);
      let low = 0, lowAt = 0;
      for (let t = 0; t < 1.2; t += DT) { stepChaseCam(c, { speed: 20, heading: 0, air: 0 }, DT); if (c.dip < low) { low = c.dip; lowAt = t; } expect(camReport(c).height).toBeGreaterThanOrEqual(0.8); }
      return { low, lowAt, end: c.dip };
    };
    const hop = dipOf(0.5), slam = dipOf(1.5);
    expect(slam.low).toBeLessThan(-0.25); expect(slam.low).toBeGreaterThanOrEqual(-CAM.dipMax);
    expect(slam.lowAt).toBeGreaterThan(0.04); expect(slam.lowAt).toBeLessThan(0.16);
    expect(hop.low).toBeGreaterThan(slam.low + 0.1); expect(Math.abs(slam.end)).toBeLessThan(0.02);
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
  it('opens through a fast tuck, then kicks again on a trick boost', () => {
    const c = createChaseCam();
    const skier = { speed: 19, heading: 0, air: 0 };
    run(c, skier, 2); const cruise = c.fov;
    Object.assign(skier, { speed: 37, tuck: true });
    run(c, skier, 2); const tucked = c.fov;
    expect(tucked - cruise).toBeGreaterThan(9);
    run(c, { ...skier, boost: true }, 0.18);
    expect(c.fov - tucked).toBeGreaterThan(5);
    run(c, { ...skier, speed: 60, turbo: true }, 2);
    expect(c.fov).toBe(CAM.fovMax);
  });
});
