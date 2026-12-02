// Paper Ski: the course. Pure data + pure functions (no DOM, no three.js), covered by course.test.js.
// Coordinates: d = metres travelled down the course (the fall line), x = metres sideways (+x = screen right when you
// look downhill). The renderer maps world z = -d and adds the slope's height.

export const SLOPE = 0.22;          // tan of the slope angle (about 12.4 degrees)
export const HALF_W = 15;           // half-width of the groomed piste
export const EDGE = HALF_W + 10;    // hard edge: the skier never gets further from the centre line than this
export const GATE_HALF = 4.5;       // half the gap between a gate's two poles
export const COURSE_LENGTH = 6720;
export const POLE_CLEAR = 4;        // every standing pole (gates, pennants, lift, bunting, markers) keeps this far off the racing line

const ZONES = [
  { id: 'summit', name: 'Summit Ridge', d: 0 },
  { id: 'forest', name: 'Timberline Forest', d: 1120 },
  { id: 'park', name: 'Midmountain Park', d: 2460 },
  { id: 'gorge', name: 'Switchback Village', d: 3920 },
  { id: 'schuss', name: 'Final Schuss', d: 5540 },
].map((zone, i, zones) => ({ ...zone, end: zones[i + 1]?.d ?? COURSE_LENGTH }));

export function zoneAt(d) { return ZONES.find((zone) => d < zone.end) || ZONES.at(-1); }

/** A rail follows a straight line on the plan of the folded slope. */
export function railX(rail, d) {
  const t = Math.max(0, Math.min(1, (d - rail.d) / rail.len));
  return rail.x + (rail.endX - rail.x) * t;
}

export function normalizeSeed(value, fallback = 1) {
  if (value == null || (typeof value === 'string' && !value.trim())) return fallback;
  const seed = Math.trunc(Number(value));
  return Number.isSafeInteger(seed) ? Math.max(0, seed) : fallback;
}

/** mulberry32: small seeded PRNG, returns () => [0, 1). */
export function rng(seed = 1) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * The piste's meander: two sine waves (amplitude m, wavelength / 2 pi m, phase). One shape is in use at a time (the
 * page shows one run); setCourseShape() picks another BEFORE the course is generated. Shape 1 is the default.
 */
export const SHAPES = {
  1: { a1: 6.5, w1: 97, p1: 0, a2: 2.8, w2: 43, p2: 1.3 },      // the classic: a gentle meander
  2: { a1: 8.6, w1: 131, p1: 2.2, a2: 2.0, w2: 38, p2: 0.4 },   // long sweeping bends
  3: { a1: 5.2, w1: 73, p1: 4.1, a2: 3.4, w2: 34, p2: 2.3 },    // a tighter wiggle
};
let shape = SHAPES[1];
/** Use a run's meander for everything that follows (centreX, baseY, generateCourse, the physics). Returns the shape. */
export function setCourseShape(id = 1) { shape = SHAPES[id] || SHAPES[1]; return shape; }

/** The piste's centre line: a gentle meander that starts straight under the start banner. */
export function centreX(d) {
  const k = smooth(30, 150, d);
  return k * (shape.a1 * Math.sin(d / shape.w1 + shape.p1) + shape.a2 * Math.sin(d / shape.w2 + shape.p2));
}

/** Height of the bare slope (no ramps or moguls): the fall line, long rollers and banks rising beside the piste. */
export function baseY(d, x) {
  const u = Math.max(0, Math.abs(x - centreX(d)) - HALF_W);
  // Banks open out on the summit and the final schuss. Two tall folded walls frame the village.
  const gorge = smooth(3800, 4100, d) * (1 - smooth(5350, 5650, d));
  const bank = (17 + 38 * gorge) * (1 - Math.exp(-(u * u) / (48 * 48)));
  return -SLOPE * d + 1.3 * Math.sin(d / 61) + 0.5 * Math.sin(d / 23 + 2) + bank;
}

/** Which gates are followed by a ramp or by a mogul field, per seed (other seeds use the first). */
export const LAYOUTS = {
  1: { ramps: [3, 8, 13, 18], moguls: [5, 10, 15, 20] },
  2: { ramps: [2, 6, 11, 15, 18], moguls: [4, 9, 13] },
  3: { ramps: [4, 9, 14, 18], moguls: [1, 6, 11, 16] },
};
export const SHAVE_GAP = 2.3;       // clear snow between the racing line and a "close shave" pine or rock standing beside it

/**
 * Build a course. Deterministic for a seed.
 * gates:     [{ d, x, half, color: 'red'|'blue', i }]            pass between the two flags (|x - gate.x| <= half)
 * ramps:     [{ kind, line, d, x, len, w, h, side }]             folded kickers, banked hips and cliff drops
 * rails:     [{ id, kind, line, d, x, len, endX, h }]            top is h above the snow, x interpolates along len
 * zones:     [{ id, name, d, end }]                              checkpoints are the four interior boundaries
 * moguls:    [{ d, x, r, h }]                                    round bumps
 * obstacles: [{ d, x, r, kind: 'tree'|'rock', tall, scale, v }]  crash on touch; `tall` = height you would have to clear;
 *            shave: 'near' | 'far' marks the close-shave pairs planted beside the racing line
 * decor:     [{ kind, d, x, ... }]                               scenery that never collides (far trees, chalets, lift)
 * lineX(d):  the racing line: smooth S-curves through every gate and straight over every ramp
 */
export function generateCourse(rawSeed = 1) {
  const seed = normalizeSeed(rawSeed);
  const r = rng(seed * 7919 + 17);
  const range = (a, b) => a + r() * (b - a);
  const length = COURSE_LENGTH;
  const gates = [], ramps = [], rails = [], moguls = [], obstacles = [], decor = [], mogulFields = [];
  const layout = LAYOUTS[seed] || LAYOUTS[1];
  const RAMP_AFTER = new Set(layout.ramps), MOGULS_AFTER = new Set(layout.moguls);

  const makeRamp = (kind, d, x, line, side) => {
    const dim = kind === 'drop' ? [13, 6.4, 3.8] : kind === 'hip' ? [10, 7.2, 3.4] : [10, 9.5, 3.3];
    return { kind, d, x, line, side, len: dim[0], w: line === 'side' ? Math.min(6, dim[1]) : dim[1], h: dim[2] };
  };

  const railKinds = { summit: ['origami', 'fence'], forest: ['log', 'log', 'fence'], park: ['origami', 'fence'], gorge: ['bridge', 'fence'], schuss: ['fence', 'origami'] };
  function addRail(rd, len, x, endX, line) {
    const zone = zoneAt(rd).id, choices = railKinds[zone];
    const index = (rails.length + seed % choices.length) % choices.length;
    const kind = zone === 'park' && line === 'main' ? 'origami' : choices[index];
    const h = { log: 0.68, origami: 0.85, fence: 1.0, bridge: 1.15 }[kind];
    const rail = { kind, d: rd, x, len, endX, h, line };
    rails.push(rail);
    return rail;
  }
  // gates, with a ramp in the long gap after some of them and mogul fields between others
  const mainFeatures = new Map();
  let d = 84, side = r() < 0.5 ? -1 : 1, i = 0, afterRamp = null;
  while (d < length - 70) {
    // the gate after a ramp sits close to where the flight comes down (there is little steering in the air)
    let x = afterRamp ? afterRamp.x + side * range(0.3, 1.3) : centreX(d) + side * range(3.5, 7.5);
    x = Math.max(centreX(d) - 8, Math.min(centreX(d) + 8, x));
    const previous = gates.at(-1);
    if (previous) {
      const reach = (d - previous.d) * 0.33;
      x = Math.max(previous.x - reach, Math.min(previous.x + reach, x));
    }
    gates.push({ d, x, half: GATE_HALF, color: i % 2 ? 'blue' : 'red', i });
    afterRamp = null;
    const park = zoneAt(d).id === 'park';
    if ((i === 0 || RAMP_AFTER.has(i % 21) || (park && i % 2 === 0)) && d + 150 < length - 60) {
      const rd = d + 36;
      const kind = i === 0 || ramps.length % 3 === 0 ? 'kicker' : zoneAt(rd).id === 'summit' || zoneAt(rd).id === 'gorge' ? 'drop' : 'hip';
      // The gate and takeoff are close enough sideways to carve from one to the other.
      const lipX = Math.max(x - 9, Math.min(x + 9, centreX(rd + 6) + range(-2, 2)));
      afterRamp = makeRamp(kind, rd, lipX, 'main', side);
      ramps.push(afterRamp);
      mainFeatures.set(i, afterRamp);
      d += park ? 190 : 148;
    } else if (i > 2 && !MOGULS_AFTER.has(i % 21) && (park || i % 3 === 0) && d + 140 < length - 60) {
      const rd = d + 34, xRail = Math.max(x - 7, Math.min(x + 7, centreX(rd + 16)));
      afterRamp = addRail(rd, 35, xRail, xRail, 'main');
      mainFeatures.set(i, afterRamp);
      d += 134;
    } else {
      if (MOGULS_AFTER.has(i % 21) && !park) mogulFields.push([d + 10, d + 50]);
      d += range(58, 68);
    }
    side = -side; i++;
  }
  // the racing line: an S-curve from each gate to the next, straight over each ramp and on under its flight
  // (obstacles and every standing pole keep clear of it; the dashes printed on the snow follow it)
  const way = gates.map(({ d, x }) => ({ d, x }));
  for (const p of mainFeatures.values()) {
    const runout = p.endX != null ? 48 : zoneAt(p.d - 36).id === 'park' ? 94 : 54;
    way.push({ d: p.d - 4, x: p.x }, { d: p.d + p.len + runout, x: p.x });
  }
  way.sort((a, b) => a.d - b.d);
  way.push({ d: length, x: centreX(length) });
  const lineX = (dd) => {
    if (!way.length) return centreX(dd);
    if (dd <= way[0].d) return way[0].x + (centreX(dd) - centreX(way[0].d));
    let lo = 0, hi = way.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (way[mid].d < dd) lo = mid; else hi = mid;
    }
    const a = way[lo], b = way[hi];
    return a.x + (b.x - a.x) * smooth(a.d, b.d, dd);
  };
  for (const [a, b] of mogulFields) {
    let row = 0;
    for (let md = a; md < b; md += 6.2, row++) {
      for (let k = -2; k <= 2; k++) {
        if (r() < 0.2) continue;
        const mx = centreX(md) + k * 5.4 + (row % 2 ? 2.7 : 0) + range(-0.7, 0.7);
        if (Math.abs(mx - lineX(md)) < 5) continue;
        moguls.push({ d: md + range(-0.8, 0.8), x: mx, r: range(1.7, 2.2), h: range(0.5, 0.75) });
      }
    }
  }

  // In the long gaps there is a choice: take the printed line, or peel off to a bank feature.
  // The park builds both at once, with rails laid in the runout to catch the landing.
  // The opening offers a rail before the first gate, leaving the starting lane free for steering.
  const openingX = lineX(42) < 0 ? 10 : -10;
  addRail(30, 24, openingX, openingX, 'side');
  for (let j = 0; j < gates.length - 1; j++) {
    const a = gates[j], main = mainFeatures.get(j);
    const park = zoneAt(a.d).id === 'park';
    const rd = a.d + 16, mid = rd + 14;
    const bankSide = lineX(mid) > centreX(mid) ? -1 : 1;
    const bank = (dd) => centreX(dd) + bankSide * 11.6;
    if (main && main.endX == null) {
      if (j > 0 && (park || j % 3 !== 1)) ramps.push(makeRamp(j % 2 ? 'hip' : 'drop', rd + 8, bank(rd + 8), 'side', bankSide));
      // An optional landing rail on the bank opposite the main kicker.
      const landD = a.d + 90;
      const landSide = lineX(landD + 14) > centreX(landD + 14) ? -1 : 1;
      addRail(landD, 32, centreX(landD) + landSide * 11.6, centreX(landD + 32) + landSide * 11.6, 'side');
      if (park) addRail(landD + 5, 32, main.x, main.x, 'main');
    } else if (main) {
      // A bank kicker can be taken instead of the stand-alone main rail.
      ramps.push(makeRamp('kicker', rd + 8, bank(rd + 8), 'side', bankSide));
    } else if (j % 3 === 1) {
      addRail(rd, 28, bank(rd), bank(rd + 28), 'side');
    } else if (j % 2 === 0) {
      ramps.push(makeRamp(j % 4 === 0 ? 'drop' : 'hip', rd, bank(rd), 'side', bankSide));
    }
  }
  ramps.sort((a, b) => a.d - b.d);
  rails.sort((a, b) => a.d - b.d);
  rails.forEach((p, id) => { p.id = id; });

  const clearOfFeatures = (dd, x, margin = 0) =>
    !ramps.some((p) => dd >= p.d - 25 && dd <= p.d + p.len + 96 && Math.abs(x - p.x) < p.w / 2 + 2.8 + margin) &&
    !rails.some((p) => dd >= p.d - 10 && dd <= p.d + p.len + 42 && Math.abs(x - railX(p, dd)) < 3.2 + margin);
  const inField = (dd) => mogulFields.some(([a, b]) => dd > a - 6 && dd < b + 6);
  const nearRamp = (dd) => ramps.some((p) => p.line === 'main' && dd > p.d - 26 && dd < p.d + p.len + 96);
  const nearGate = (dd) => gates.some((g) => Math.abs(g.d - dd) < 9);

  // on-piste obstacles: small pines and rocks, never on the racing line, never where a jump lands
  for (let od = 150; od < length - 50; od += range(24, 40)) {
    if (inField(od) || nearRamp(od) || nearGate(od)) continue;
    const n = r() < 0.4 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const dd = od + k * range(3, 7);
      let x = 0, ok = false;
      for (let tries = 0; tries < 12 && !ok; tries++) {
        x = centreX(dd) + range(-(HALF_W - 2), HALF_W - 2);
        ok = Math.abs(x - lineX(dd)) > 5.2 && clearOfFeatures(dd, x, 1) && !nearGate(dd) && !nearRamp(dd);
      }
      if (!ok) continue;
      const rock = r() < 0.4;
      obstacles.push(rock
        ? { d: dd, x, r: 1.0, kind: 'rock', tall: 1.0, scale: range(0.85, 1.25), v: Math.floor(r() * 3) }
        : { d: dd, x, r: 0.8, kind: 'tree', tall: 3.2, scale: range(0.55, 0.75), v: Math.floor(r() * 6) });
    }
  }

  // close shaves: in every plain gap between two gates a small pine or rock stands just beside the racing line
  // (SHAVE_GAP of clear snow: stay on the line and it is safe, lean in and it is a NEAR MISS), and a partner a few
  // metres further out and further on leaves a gap to thread for two in a row. Their own random stream: the rest of
  // the course is the same with or without them.
  {
    const q = rng(seed * 104729 + 71), qr = (a, b) => a + q() * (b - a);
    const make = (dd, x, rock) => (rock
      ? { d: dd, x, r: 1.0, kind: 'rock', tall: 1.0, scale: qr(0.9, 1.15), v: Math.floor(q() * 3), shave: 'near' }
      : { d: dd, x, r: 0.8, kind: 'tree', tall: 3.2, scale: qr(0.6, 0.78), v: Math.floor(q() * 6), shave: 'near' });
    const fits = (dd, x) => clearOfFeatures(dd, x, 1.3) && Math.abs(x - centreX(dd)) < HALF_W - 1.2 && !obstacles.some((o) => Math.abs(o.d - dd) < 7 && Math.abs(o.x - x) < 4.5);
    for (let k = 1; k < gates.length - 1; k++) {                       // (the first two gates are a clean warm-up)
      const a = gates[k], b = gates[k + 1];
      if (b.d - a.d > 90) continue;                                    // a ramp and its flight fill this gap
      const dd = a.d + (b.d - a.d) * qr(0.4, 0.58), rock = q() < 0.35, partnerRock = q() < 0.5, first = q() < 0.5 ? -1 : 1, d2 = dd + qr(3, 5.5), gap = qr(3.0, 3.4);
      if (inField(dd) || inField(d2) || nearRamp(dd)) continue;
      for (const sd of [first, -first]) {
        const near = make(dd, lineX(dd) + sd * ((rock ? 1.0 : 0.8) + SHAVE_GAP), rock);
        if (!fits(near.d, near.x)) continue;
        obstacles.push(near);
        const far = make(d2, near.x + (lineX(d2) - lineX(dd)) + sd * (near.r + (partnerRock ? 1.0 : 0.8) + gap), partnerRock);
        if (clearOfFeatures(far.d, far.x, 1.3) && Math.abs(far.x - centreX(far.d)) < HALF_W + 1 && !obstacles.some((o) => o !== near && Math.abs(o.d - far.d) < 5 && Math.abs(o.x - far.x) < 3.5)) { far.shave = 'far'; obstacles.push(far); }
        break;
      }
    }
  }

  // the forest beside the piste: the first rows can be hit, the rest is scenery
  const treeSpacing = { summit: 9, forest: 3.9, park: 13, gorge: 10, schuss: 16 };
  for (let fd = -90; fd < length + 170; fd += treeSpacing[zoneAt(fd).id]) {
    for (const s of [-1, 1]) {
      const n = 1 + (r() < 0.75 ? 1 : 0) + (r() < 0.35 ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const dd = fd + range(-2, 2), u = HALF_W + 3.5 + Math.pow(r(), 1.35) * 34;
        const x = centreX(dd) + s * u, scale = range(0.8, 1.3) * (1 + Math.min(0.5, (u - HALF_W) / 60));
        if (!clearOfFeatures(dd, x, 1.8) || Math.abs(x - lineX(dd)) < 4) continue;
        const tree = { d: dd, x, r: 0.9, kind: 'tree', tall: 5, scale, v: Math.floor(r() * 6) };
        if (u < EDGE + 1.5 && dd > 20 && dd < length + 40) obstacles.push(tree); else decor.push(tree);
      }
    }
  }
  // a few rocks at the piste edge
  for (let k = 0; k < 96; k++) {
    const dd = range(40, length - 20), s = r() < 0.5 ? -1 : 1;
    decor.push({ kind: 'rock', d: dd, x: centreX(dd) + s * (EDGE + range(3, 10)), scale: range(1.2, 2.2), v: Math.floor(r() * 3) });
  }
  // chalets on the banks, a lift up the right side, bunting at the start, the ramps and the finish
  const chaletSites = [110, 660, 1420, 2210, 2475, 3170, 3790, 3940, 3990, 4080, 4150, 4245, 4390, 4435, 4560, 4630, 4760, 4900, 4940, 5090, 5180, 5290, 5390, 5480, 5850, 6360, 6630];
  for (const [i, cd] of chaletSites.entries()) {
    const s = i % 2 ? 1 : -1;
    decor.push({ kind: 'chalet', d: cd, x: centreX(cd) + s * (zoneAt(cd).id === 'gorge' ? 21 + range(0, 7) : EDGE + 13), side: s, v: s > 0 ? 1 : 0 });
  }
  // The ridge gets exposed tors, and bright pairs of race pennants mark the open final schuss.
  for (let rd = 70; rd < 1120; rd += 70) {
    const s = rd % 140 ? -1 : 1;
    decor.push({ kind: 'rock', d: rd, x: centreX(rd) + s * range(29, 43), scale: range(3, 5), v: Math.floor(r() * 3) });
  }
  for (let pd = 5560; pd < length - 20; pd += 94) {
    for (const side of [-1, 1]) decor.push({ kind: 'pennant', d: pd, x: centreX(pd) + side * 18, h: 5, side });
  }
  for (let ld = -40; ld < length + 150; ld += 105) decor.push({ kind: 'tower', d: ld, x: centreX(ld) + EDGE + 7 });
  decor.push({ kind: 'bunting', d: 10, x: centreX(10), w: HALF_W + 2 });
  // ramps: bunting runs down both sides of the landing (never across the flight path), a crowd by the kicker, tall
  // pennants well outside the lip corners and small flags where the ramp starts
  for (const p of ramps.filter((p) => p.line === 'main')) for (const s of [-1, 1]) {
    for (const [a, b] of [[8, 36], [36, 64]]) {
      const d0 = p.d + p.len + a, d1 = p.d + p.len + b;
      decor.push({ kind: 'bunting', side: s, d: d0, x: centreX(d0) + s * (EDGE + 4), d1, x1: centreX(d1) + s * (EDGE + 4), h: 5.2 });
    }
    decor.push({ kind: 'pennant', side: s, d: p.d + p.len - 0.2, x: p.x + s * (p.w / 2 + 2.4), h: p.h + 3.6 });
    decor.push({ kind: 'rampflag', side: s, d: p.d - 1.5, x: p.x + s * (p.w / 2 + 1.6) });
  }
  decor.push({ kind: 'bunting', d: length - 45, x: centreX(length - 45), w: HALF_W + 2 });
  decor.push({ kind: 'crowd', d: length - 14, x: centreX(length - 14) - (HALF_W + 3), side: -1 });
  decor.push({ kind: 'crowd', d: length - 10, x: centreX(length - 10) + (HALF_W + 3), side: 1 });
  for (const p of ramps.filter((p) => p.line === 'main')) decor.push({ kind: 'crowd', d: p.d + 4, x: p.x - (p.w / 2 + 7), side: -1 });
  // the piste edge: marker poles every 14 m (orange discs on the right, blue on the left), runs of orange safety
  // net (an accordion-folded strip) beside every ramp and landing and on the outside of the bends
  for (let pd = 28; pd < length - 6; pd += 14) for (const s of [-1, 1]) {
    const sideOffset = Math.max(HALF_W + 1.3, s * (lineX(pd) - centreX(pd)) + POLE_CLEAR + 0.1);
    decor.push({ kind: 'post', side: s, d: pd, x: centreX(pd) + s * sideOffset });
  }
  const NET = 3.4, netRuns = [];
  for (const p of ramps.filter((p) => p.line === 'main')) for (const s of [-1, 1]) netRuns.push([p.d - 14, p.d + p.len + 70, s]);
  for (let nd = 130; nd < length - 80; nd += 46) {
    const bend = centreX(nd + 20) - centreX(nd - 20);
    if (Math.abs(bend) > 1.6 && !nearRamp(nd)) netRuns.push([nd - 15, nd + 15, bend > 0 ? -1 : 1]);
  }
  for (const [a, b, s] of netRuns) {
    let k = 0;
    for (let nd = a; nd < b; nd += NET * 0.92, k++) decor.push({ kind: 'net', side: s, d: nd, x: centreX(nd) + s * (HALF_W + 2.6), zig: k % 2 ? 1 : -1, w: NET });
  }
  // cut-paper snow drifts: low scalloped cards along the piste margins and a few on the piste, off the racing line
  for (let dd = 20; dd < length + 30; dd += range(5, 11)) {
    const s = r() < 0.5 ? -1 : 1, onPiste = r() < 0.3;
    const x = centreX(dd) + s * (onPiste ? range(4, HALF_W - 2) : HALF_W + range(-1.5, 7.5));
    if (Math.abs(x - lineX(dd)) < 6.5 || ramps.some((p) => dd > p.d - 8 && dd < p.d + p.len + 4 && Math.abs(x - p.x) < p.w / 2 + 4)) continue;
    if (obstacles.some((o) => Math.abs(o.d - dd) < 3 && Math.abs(o.x - x) < 3)) continue;
    decor.push({ kind: 'drift', d: dd, x, scale: range(0.8, 1.5), v: Math.floor(r() * 3), flip: r() < 0.5 });
  }

  obstacles.sort((a, b) => a.d - b.d);
  moguls.sort((a, b) => a.d - b.d);
  const course = { seed, length, zones: ZONES, checkpoints: ZONES.slice(1), rails, gates, ramps, moguls, obstacles, decor, mogulFields, lineX, poles: standingPoles(gates, decor) };
  // buckets (10 m) so the per-step lookups stay cheap
  course.mogulCells = bucket(moguls, 3); course.obstacleCells = bucket(obstacles, 2);
  course.rampCells = bucket(ramps, 1, true);
  course.railCells = bucket(rails, 0, true);
  return course;
}

/** Where every standing pole is planted: gate poles, pennants, flags, lift towers, bunting sticks, markers, net stakes. */
export function standingPoles(gates, decor) {
  const poles = [];
  for (const g of gates) for (const s of [-1, 1]) poles.push({ kind: 'gate', d: g.d, x: g.x + s * (g.half + GATE_POLE) });
  for (const o of decor) {
    if (o.kind === 'tower' || o.kind === 'pennant' || o.kind === 'rampflag' || o.kind === 'post' || o.kind === 'net') poles.push({ kind: o.kind, d: o.d, x: o.x });
    else if (o.kind === 'bunting') {
      if (o.d1 == null) poles.push({ kind: 'bunting', d: o.d, x: o.x - o.w }, { kind: 'bunting', d: o.d, x: o.x + o.w });
      else poles.push({ kind: 'bunting', d: o.d, x: o.x }, { kind: 'bunting', d: o.d1, x: o.x1 });
    }
  }
  return poles;
}
export const GATE_POLE = 0.3;       // a gate pole's centre stands this far outside the gap

const CELL = 10;
function bucket(items, pad, span = false) {
  const cells = new Map();
  for (const it of items) {
    for (let c = Math.floor((it.d - pad) / CELL); c <= Math.floor((it.d + (span ? it.len : 0) + pad) / CELL); c++) {
      if (!cells.has(c)) cells.set(c, []);
      cells.get(c).push(it);
    }
  }
  return cells;
}
export const cellOf = (d) => Math.floor(d / CELL);

/** A ramp is a folded wedge: a long gentle panel, then (after the fold at RAMP_FOLD of its length) a steep kicker up
 *  to the lip. rampProfile(t) = share of the lip height at t = 0..1 along the ramp. */
export const RAMP_FOLD = { t: 0.6, h: 0.44 };
export function rampProfile(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t < RAMP_FOLD.t ? (RAMP_FOLD.h * t) / RAMP_FOLD.t : RAMP_FOLD.h + ((1 - RAMP_FOLD.h) * (t - RAMP_FOLD.t)) / (1 - RAMP_FOLD.t);
}

/** Actual deck height, including the lateral bank on a hip and the shallow top of a cliff. */
export function rampHeight(p, d, x) {
  const t = Math.min(1, Math.max(0, (d - p.d) / p.len));
  if (p.kind === 'drop') return p.h * (t < 0.72 ? t * 1.16 : 0.8352 + (t - 0.72) * (0.1648 / 0.28));
  if (p.kind === 'hip') {
    const bank = Math.min(1, Math.max(0, 0.5 + p.side * (x - p.x) / p.w));
    const rise = t < 0.4 ? t * 0.5 : t < 0.7 ? 0.2 + (t - 0.4) : 0.5 + (t - 0.7) / 0.6;
    return p.h * rise * (0.73 + 0.54 * bank);
  }
  return p.h * rampProfile(t);
}

const EMPTY = [];
const nearbyRamps = (course, d) => course.rampCells ? (course.rampCells.get(cellOf(d)) || EMPTY) : course.ramps;

/** Height of what is built on the slope at (d, x): ramps and moguls, 0 on plain snow. */
export function featureHeight(course, d, x) {
  let h = 0;
  for (const p of nearbyRamps(course, d)) {
    if (d >= p.d && d <= p.d + p.len && Math.abs(x - p.x) <= p.w / 2) h = Math.max(h, rampHeight(p, d, x));
  }
  const cell = course.mogulCells.get(cellOf(d));
  if (cell) for (const m of cell) {
    const q = ((d - m.d) ** 2 + (x - m.x) ** 2) / (m.r * m.r);
    if (q < 1) h = Math.max(h, m.h * (1 - q) * (1 - q));
  }
  return h;
}

/** The ramp under (d, x), or null. */
export function rampAt(course, d, x) {
  for (const p of nearbyRamps(course, d)) if (d >= p.d - 0.5 && d <= p.d + p.len + 0.5 && Math.abs(x - p.x) <= p.w / 2) return p;
  return null;
}

/** First obstacle the skier touches moving from d0 to d1 at x with `clear` metres of air under the skis, or null. */
export function hitObstacle(course, d0, d1, x, clear = 0) {
  for (let c = cellOf(d0 - 2); c <= cellOf(d1 + 2); c++) {
    const cell = course.obstacleCells.get(c);
    if (!cell) continue;
    for (const o of cell) {
      if (clear >= o.tall) continue;
      if (o.d < d0 - o.r || o.d > d1 + o.r) continue;
      if (Math.abs(o.x - x) <= o.r) return o;
    }
  }
  return null;
}

/** An obstacle the skier just shaved past (crossed its line this step within `margin` metres of touching it), or null. */
export const NEAR_MISS = 1.8;        // metres of daylight that still count as a close shave
export function nearMiss(course, d0, d1, x, clear = 0, margin = NEAR_MISS) {
  for (let c = cellOf(d0 - 2); c <= cellOf(d1 + 2); c++) {
    const cell = course.obstacleCells.get(c);
    if (!cell) continue;
    for (const o of cell) {
      if (clear >= o.tall || !(o.d > d0 && o.d <= d1)) continue;
      const gap = Math.abs(o.x - x) - o.r;
      if (gap > 0 && gap <= margin) return o;
    }
  }
  return null;
}

/** Distance of the next gate / ramp ahead of d (Infinity when none is left). */
export function nextGate(course, d) { for (const g of course.gates) if (g.d > d) return g; return null; }
export function nextRamp(course, d) { for (const p of course.ramps) if (p.d > d) return p; return null; }
