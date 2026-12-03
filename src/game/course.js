// Paper Ski: the course. Pure data + pure functions (no DOM, no three.js), covered by course.test.js.
// Coordinates: d = metres travelled down the course (the fall line), x = metres sideways (+x = screen right when you
// look downhill). The renderer maps world z = -d and adds the slope's height.

export const SLOPE = 0.22;          // tan of the slope angle (about 12.4 degrees)
export const HALF_W = 15;           // half-width of the groomed piste
export const NET_FOLD = 0.42;       // radians each safety panel folds away from the fall line
export const FINISH_HALF = 16;      // half-width of the finish stripe, arch and timing line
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
    const h = { log: 0.34, origami: 0.43, fence: 0.5, bridge: 0.58 }[kind];   // half the v1.6 decks: a tapped hop (0.65 m) still clears every one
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
  course.mogulCells = bucket(moguls, 3);
  course.obstacleCells = bucket([...obstacles, ...decor.filter(o => o.kind === 'net')], 2);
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
const DROP_FOLD = 0.72, HIP_LOWER_FOLD = 0.4, HIP_UPPER_FOLD = 0.7;
const PANEL_ENDS = {
  kicker: [RAMP_FOLD.t, 1], drop: [DROP_FOLD, 1], hip: [HIP_LOWER_FOLD, HIP_UPPER_FOLD, 1],
};
export function rampProfile(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t < RAMP_FOLD.t ? (RAMP_FOLD.h * t) / RAMP_FOLD.t : RAMP_FOLD.h + ((1 - RAMP_FOLD.h) * (t - RAMP_FOLD.t)) / (1 - RAMP_FOLD.t);
}

/** Actual deck height, including the lateral bank on a hip and the shallow top of a cliff. */
export function rampHeight(p, d, x) {
  const t = Math.min(1, Math.max(0, (d - p.d) / p.len));
  if (p.kind === 'drop') return p.h * (t < DROP_FOLD ? t * 1.16 : 0.8352 + (t - DROP_FOLD) * (0.1648 / 0.28));
  if (p.kind === 'hip') {
    const bank = Math.min(1, Math.max(0, 0.5 + p.side * (x - p.x) / p.w));
    const rise = t < HIP_LOWER_FOLD ? t * 0.5 : t < HIP_UPPER_FOLD ? 0.2 + (t - HIP_LOWER_FOLD) : 0.5 + (t - HIP_UPPER_FOLD) / 0.6;
    return p.h * rise * (0.73 + 0.54 * bank);
  }
  return p.h * rampProfile(t);
}

const EMPTY = [];
const nearbyRamps = (course, d) => course.rampCells ? (course.rampCells.get(cellOf(d)) || EMPTY) : course.ramps;

function mogulHeight(m, d, x) {
  const q = ((d - m.d) ** 2 + (x - m.x) ** 2) / (m.r * m.r);
  return q < 1 ? m.h * (1 - q) ** 2 : 0;
}

const nearest = (lo, hi, v) => Math.max(lo, Math.min(hi, v));
const farthest = (lo, hi, v) => Math.abs(lo - v) > Math.abs(hi - v) ? lo : hi;

// A lower bound over a rectangle. Only ramps covering the entire rectangle
// contribute. Their low corner and each mogul's far corner bound the ride.
function snowFloor(course, minD, maxD, minX, maxX, departingRamp) {
  // The ride up to takeoff includes the top of the lip or side. Its first
  // representable exit position can round just outside the footprint.
  let h = departingRamp ? rampHeight(departingRamp, minD, departingRamp.side < 0 ? maxX : minX) : 0;
  for (const p of nearbyRamps(course, minD)) {
    if (minD >= p.d && maxD <= p.d + p.len && Math.abs(farthest(minX, maxX, p.x) - p.x) <= p.w / 2) {
      h = Math.max(h, rampHeight(p, minD, p.side < 0 ? maxX : minX));
    }
  }
  for (const m of course.mogulCells.get(cellOf(minD)) || EMPTY) {
    h = Math.max(h, mogulHeight(m, farthest(minD, maxD, m.d), farthest(minX, maxX, m.x)));
  }
  return h;
}

/** Height of what is built on the slope at (d, x): ramps and moguls, 0 on plain snow. */
export function featureHeight(course, d, x) { return snowFloor(course, d, d, x, x); }

// sag bounds how far the clearance can dip below its chord on [lo, hi].
// It scales with interval length squared. Search earlier intervals first so
// even a grazing contact between two positive gaps ends the flight.
function firstContact(gap, lo, hi, start, end, sag) {
  if (start <= 0) return lo;
  if (Math.min(start, end) > sag) return Infinity;
  if (sag === 0) return lo + (hi - lo) * start / (start - end);
  if (hi - lo < 1e-10) return lo;
  const mid = (lo + hi) / 2, middle = gap(mid);
  const left = firstContact(gap, lo, mid, start, middle, sag / 4);
  return left < Infinity ? left : firstContact(gap, mid, hi, middle, end, sag / 4);
}

// For all three meanders |centreX''| < 0.02, including the smoothstep
// from 30 to 150 m. The maximum chord error is curvature * dd² / 8.
const pisteSag = (d, d1) => d1 <= 30 ? 0 : 0.02 * (d1 - d) ** 2 / 8;

/** First contact with either hard piste edge along the unrestricted plan-view segment. */
export function pisteEdgeContact(d, x, d1, x1) {
  const dd = d1 - d, dx = x1 - x, off = x - centreX(d), end = x1 - centreX(d1);
  const sag = pisteSag(d, d1);
  if (Math.max(Math.abs(off), Math.abs(end)) + sag < EDGE) return null;
  let first = null;
  for (const side of [-1, 1]) {
    const startGap = EDGE - side * off, endGap = EDGE - side * end;
    if (startGap <= 0 && endGap >= 0 && endGap - startGap > 4 * sag) continue; // moving inward throughout
    const gap = f => EDGE - side * (x + dx * f - centreX(d + dd * f));
    const t = firstContact(gap, 0, 1, startGap, endGap, sag);
    if (t <= 1 && (!first || t < first.t)) first = { t, d: d + dd * t, x: x + dx * t, side };
  }
  return first;
}

// Keep the unrestricted line so the skis also move freely wherever a bend
// brings that line back inside the piste during the same tick.
const freeX = (piste, d) => piste.x + piste.slope * (d - piste.d);
const insidePiste = (x, centre) => Math.max(centre - EDGE, Math.min(centre + EDGE, x));
export const pisteX = (piste, d) => insidePiste(freeX(piste, d), centreX(d));

/** The endpoint carries the incoming lateral and support constraints through any truncation. */
export function pointOnLeg(from, to, f) {
  if (f === 0) return from;
  if (f === 1) return to;
  const d = from.d + (to.d - from.d) * f;
  const x = to.piste ? pisteX(to.piste, d) : from.x + (to.x - from.x) * f;
  const height = to.snow ? snowFloor(to.snow, d, d, x, x, to.departingRamp) : from.height + (to.height - from.height) * f;
  const point = { d, x, height, t: from.t + (to.t - from.t) * f };
  if (to.piste) point.piste = to.piste;
  if (to.snow) point.snow = to.snow;
  if (to.departingRamp) point.departingRamp = to.departingRamp;
  return point;
}

// Search the actual clamped line, earliest interval first. Clamping is monotone
// in both the free x and the centre x, so their extrema bound the whole path,
// even when it turns or leaves the edge between two clear endpoints.
function firstPathOverlap(from, to, lo, hi, overlaps) {
  const { piste } = to, d = from.d, dd = to.d - d, dx = to.x - from.x;
  const unrestrictedX = (f, d) => piste ? freeX(piste, d) : from.x + dx * f;
  const constrainedX = (x, centre) => piste ? insidePiste(x, centre) : x;
  const at = (f, d, x) => overlaps({ lo: f, hi: f, minD: d, maxD: d, minX: x, maxX: x });
  function search(a, b, da, db, ca, cb) {
    const xa = unrestrictedX(a, da), xb = unrestrictedX(b, db);
    const sag = piste ? pisteSag(da, db) : 0;
    const minX = constrainedX(Math.min(xa, xb), Math.min(ca, cb) - sag);
    const maxX = constrainedX(Math.max(xa, xb), Math.max(ca, cb) + sag);
    if (!overlaps({ lo: a, hi: b, minD: da, maxD: db, minX, maxX })) return Infinity;
    if (at(a, da, constrainedX(xa, ca))) return a;
    const mid = (a + b) / 2;
    if (mid === a || mid === b) return at(b, db, constrainedX(xb, cb)) ? b : Infinity;
    const dm = d + dd * mid, cm = piste ? centreX(dm) : 0;
    const first = search(a, mid, da, dm, ca, cm);
    return first < Infinity ? first : search(mid, b, dm, db, cm, cb);
  }
  const da = d + dd * lo, db = d + dd * hi;
  return search(lo, hi, da, db, piste ? centreX(da) : 0, piste ? centreX(db) : 0);
}

// Intersect a mogul's circular footprint with the line of travel. On the
// curved edge, refine only chords close enough to cross the rim. This also
// bounds the work for a tangent pass, where box bounds alone converge slowly.
function mogulBoundaryCuts(m, from, to, cuts) {
  const dd = to.d - from.d, piste = to.piste;
  function cut(a, b, da, db, xa, xb) {
    let sag = 0;
    if (piste) {
      sag = pisteSag(da, db);
      // Clamping the free line to a straight centre chord incurs at most
      // sag lateral error. If the clamp changes side, also bound its kink.
      const offA = freeX(piste, da) - centreX(da), offB = freeX(piste, db) - centreX(db);
      if ((offA > EDGE) !== (offB > EDGE) || (offA < -EDGE) !== (offB < -EDGE)) sag += Math.abs(offA - offB);
    }
    const vd = db - da, vx = xb - xa, length2 = vd * vd + vx * vx;
    if (!length2 && !sag) return;
    const d = da - m.d, x = xa - m.x;
    const centre = length2 ? -(d * vd + x * vx) / length2 : 0;
    const dist2 = f => (d + f * vd) ** 2 + (x + f * vx) ** 2;
    if (dist2(nearest(0, 1, centre)) > (m.r + sag) ** 2) return;
    if (m.r > sag && Math.max(dist2(0), dist2(1)) < (m.r - sag) ** 2) return;
    // Only the boundary location uses this spatial precision. All clearance
    // queries evaluate the actual mogul and the actual lateral path.
    if (sag > Number.EPSILON * Math.max(1, Math.abs(da), Math.abs(db), Math.abs(xa), Math.abs(xb))) {
      const mid = (a + b) / 2, dm = from.d + dd * mid;
      if (dm > da && dm < db) {
        const xm = pisteX(piste, dm);
        cut(a, mid, da, dm, xa, xm);
        cut(mid, b, dm, db, xm, xb);
        return;
      }
    }
    const reach2 = (m.r * m.r - dist2(centre)) / length2;
    if (reach2 <= 0) return; // a tangent never enters the footprint
    const reach = Math.sqrt(reach2);
    for (const f of [centre - reach, centre + reach]) {
      if (f >= 0 && f <= 1) cuts.add(a + (b - a) * f);
    }
  }
  cut(0, 1, from.d, to.d, from.x, to.x);
}

// Cut a snow ride at each footprint entry/exit and panel fold. A clamped
// path can enter and leave the same side more than once. Within every leg
// pointOnLeg still evaluates the full surface (banked hips, bumps, overlaps).
export function snowLegEnds(course, from, end) {
  const to = { ...end, snow: course, height: featureHeight(course, end.d, end.x) };
  const cuts = new Set(), seen = new Set(), departures = new Map();
  for (let c = cellOf(from.d); c <= cellOf(to.d); c++) {
    for (const p of course.rampCells ? course.rampCells.get(c) || EMPTY : course.ramps) {
      if (seen.has(p) || to.d < p.d || from.d > p.d + p.len) continue;
      seen.add(p);
      let f = 0, entering = true;
      while (f < 1) {
        f = firstPathOverlap(from, to, f, 1, ({ minD, maxD, minX, maxX }) => entering
          ? maxD >= p.d && minD <= p.d + p.len && Math.abs(nearest(minX, maxX, p.x) - p.x) <= p.w / 2
          : minD < p.d || maxD > p.d + p.len || Math.abs(farthest(minX, maxX, p.x) - p.x) > p.w / 2);
        if (f < 1) cuts.add(f);
        if (!entering && f <= 1) {
          // This is the first representable point outside the footprint. Keep
          // the upper face on the incoming leg if the support actually drops.
          const at = pointOnLeg(from, to, f), top = rampHeight(p, at.d, at.x);
          if (top > at.height && (!departures.has(f) || top > departures.get(f).height)) {
            departures.set(f, { ...at, departingRamp: p, height: top });
          }
        }
        entering = !entering;
      }
      for (const end of PANEL_ENDS[p.kind] || PANEL_ENDS.kicker) {
        const d = p.d + p.len * end;
        if (end === 1 || d <= from.d || d >= to.d) continue;
        const f = (d - from.d) / (to.d - from.d);
        if (Math.abs(pointOnLeg(from, to, f).x - p.x) <= p.w / 2) cuts.add(f);
      }
    }
    for (const m of course.mogulCells.get(c) || EMPTY) {
      if (seen.has(m) || to.d <= m.d - m.r || from.d >= m.d + m.r) continue;
      seen.add(m);
      mogulBoundaryCuts(m, from, to, cuts);
    }
  }
  cuts.delete(0); cuts.delete(1);
  if (!cuts.size) return [departures.get(1) ?? to];
  return [...cuts].sort((a, b) => a - b).map(f => departures.get(f) ?? pointOnLeg(from, to, f)).concat(departures.get(1) ?? to);
}

// Intersect the footprint first, retaining the raised side and lip even when
// the tick ends over bare snow. Each individual panel is linear or bilinear.
function rampContact(p, d, x, y, dd, dx, dy) {
  if (dd === 0 && (d < p.d || d > p.d + p.len)) return Infinity;
  if (dx === 0 && Math.abs(x - p.x) > p.w / 2) return Infinity;
  const side0 = dx ? (p.x - p.w / 2 - x) / dx : -Infinity;
  const side1 = dx ? (p.x + p.w / 2 - x) / dx : Infinity;
  let lo = Math.max(0, dd ? (p.d - d) / dd : 0, Math.min(side0, side1));
  const hi = Math.min(1, dd ? (p.d + p.len - d) / dd : 1, Math.max(side0, side1));
  if (lo > hi) return Infinity;
  const gap = f => y + dy * f - rampHeight(p, d + dd * f, x + dx * f);
  let start = gap(lo);
  for (const t of PANEL_ENDS[p.kind] || PANEL_ENDS.kicker) {
    const end = dd ? Math.min(hi, (p.d + p.len * t - d) / dd) : hi;
    if (end < lo) continue;
    const finish = gap(end);
    // The midpoint deviation is the maximum chord error of a quadratic.
    const sag = p.kind === 'hip' && dx ? Math.abs((start + finish) / 2 - gap((lo + end) / 2)) : 0;
    const hit = firstContact(gap, lo, end, start, finish, sag);
    if (hit < Infinity || end === hi) return hit;
    lo = end; start = finish;
  }
  return Infinity;
}

/** First intersection with bare snow or any built surface, as a fraction of a downhill step. */
export function snowContact(course, d, x, y, d1, x1, y1, piste) {
  const dd = d1 - d, dx = x1 - x, dy = y1 - y, low = Math.min(y, y1);
  const from = piste && { d, x }, to = piste && { d: d1, x: x1, piste };
  let hit = y <= 0 ? 0 : y1 <= 0 ? -y / dy : Infinity;
  for (let cell = cellOf(d); cell <= cellOf(d1); cell++) {
    const ramps = course.rampCells ? course.rampCells.get(cell) || EMPTY : course.ramps;
    for (const p of ramps) {
      if (low > p.h * (p.kind === 'hip' ? 1.27 : 1)) continue;
      const contact = piste ? firstPathOverlap(from, to, 0, Math.min(hit, 1), ({ lo, hi, minD, maxD, minX, maxX }) => {
        if (maxD < p.d || minD > p.d + p.len || maxX < p.x - p.w / 2 || minX > p.x + p.w / 2) return false;
        const highX = p.side < 0 ? minX : maxX, top = rampHeight(p, maxD, highX);
        const startY = y + dy * lo, endY = y + dy * hi;
        if (Math.min(startY, endY) > top) return false;
        if (endY <= top || startY <= rampHeight(p, minD, highX)) return true;
        // At a fixed bank the panel and the flight are both linear in d.
        // Positive clearance at both ends bounds the entire interval unless
        // it straddles a fold or the clamped ends of the profile.
        if (minD < p.d && p.d < maxD) return true;
        return (PANEL_ENDS[p.kind] || PANEL_ENDS.kicker).some(t => {
          const fold = p.d + p.len * t;
          return minD < fold && fold < maxD;
        });
      }) : rampContact(p, d, x, y, dd, dx, dy);
      hit = Math.min(hit, contact);
    }
    for (const m of course.mogulCells.get(cell) || EMPTY) {
      if (low > m.h) continue;
      if (piste) {
        hit = Math.min(hit, firstPathOverlap(from, to, 0, Math.min(hit, 1), ({ lo, hi, minD, maxD, minX, maxX }) => {
          const nearD = nearest(minD, maxD, m.d), nearX = nearest(minX, maxX, m.x);
          return Math.min(y + dy * lo, y + dy * hi) <= mogulHeight(m, nearD, nearX);
        }));
        continue;
      }
      const length2 = dd * dd + dx * dx;
      const closest = length2 ? Math.max(0, Math.min(1, ((m.d - d) * dd + (m.x - x) * dx) / length2)) : 0;
      if (low > mogulHeight(m, d + closest * dd, x + closest * dx)) continue;
      const gap = f => y + dy * f - mogulHeight(m, d + dd * f, x + dx * f);
      // Along the segment, clearance above h*(1-q)^2 has second derivative
      // at most 4*h*length²/r². Its dip below the chord is at most that / 8.
      const sag = 0.5 * m.h * length2 / (m.r * m.r);
      hit = Math.min(hit, firstContact(gap, 0, 1, gap(0), gap(1), sag));
    }
  }
  return hit;
}

/** The ramp under (d, x), or null. */
export function rampAt(course, d, x) {
  for (const p of nearbyRamps(course, d)) if (d >= p.d - 0.5 && d <= p.d + p.len + 0.5 && Math.abs(x - p.x) <= p.w / 2) return p;
  return null;
}

/** First departure through either side of a ramp, including a bend partway through a tick. */
export function rampSideExit(ramp, d, x, d1, x1, piste) {
  if (piste) return firstPathOverlap({ d, x }, { d: d1, x: x1, piste }, 0, 1, ({ minX, maxX }) =>
    minX < ramp.x - ramp.w / 2 || maxX > ramp.x + ramp.w / 2);
  if (Math.abs(x1 - ramp.x) <= ramp.w / 2) return Infinity;
  return (ramp.x + Math.sign(x1 - ramp.x) * ramp.w / 2 - x) / (x1 - x);
}

// Keep the interval during which the moving coordinate lies inside one slab.
function clipSlab(interval, offset, delta, radius) {
  if (delta === 0) return Math.abs(offset) <= radius;
  const a = (-radius - offset) / delta, b = (radius - offset) / delta;
  interval.lo = Math.max(interval.lo, Math.min(a, b));
  interval.hi = Math.min(interval.hi, Math.max(a, b));
  return interval.lo <= interval.hi;
}

/** Earliest overlap of footprint and ski height on a single motion leg. */
export function obstacleContact(course, from, to, minFraction = 0) {
  const dd = to.d - from.d, dx = to.x - from.x, dy = to.height - from.height;
  const low = Math.min(from.height, to.height);
  let first = null;
  for (let c = cellOf(from.d - 2); c <= cellOf(to.d + 2); c++) {
    for (const o of course.obstacleCells.get(c) || EMPTY) {
      const net = o.kind === 'net', tall = net ? 1.4 : o.tall;
      if (!to.snow && (net ? low > tall : low >= tall)) continue;
      const interval = { lo: minFraction, hi: first?.fraction ?? 1 };
      const along = from.d - o.d;
      if (!clipSlab(interval, along, dd, net ? o.w * 0.5 * Math.cos(NET_FOLD) : o.r)) continue;
      // In the panel's frame its slanted centre line has a constant lateral coordinate.
      const slope = net ? -o.zig * Math.tan(NET_FOLD) : 0;
      const radius = net ? 0.32 : o.r;
      if (!to.piste && !clipSlab(interval, from.x - o.x - slope * along, dx - slope * dd, radius)) continue;
      if (to.piste || to.snow) {
        if (!to.snow && dy < 0) interval.lo = Math.max(interval.lo, (tall - from.height) / dy);
        if (!to.snow && dy > 0) interval.hi = Math.min(interval.hi, (tall - from.height) / dy);
        if (interval.lo > interval.hi) continue;
        const fraction = firstPathOverlap(from, to, interval.lo, interval.hi, ({ lo, hi, minD, maxD, minX, maxX }) => {
          const low = to.snow ? snowFloor(to.snow, minD, maxD, minX, maxX, to.departingRamp) : from.height + dy * (dy < 0 ? hi : lo);
          if (net ? low > tall : low >= tall) return false;
          if (!to.piste) return true; // already clipped in the panel's frame
          const startX = o.x + slope * (minD - o.d), endX = o.x + slope * (maxD - o.d);
          return minX <= Math.max(startX, endX) + radius && maxX >= Math.min(startX, endX) - radius;
        });
        if (fraction < (first?.fraction ?? Infinity)) first = { obstacle: o, fraction };
        continue;
      }
      const { lo, hi } = interval;
      const entry = from.height + dy * lo, exit = from.height + dy * hi;
      if (net ? Math.min(entry, exit) > tall : Math.min(entry, exit) >= tall) continue;
      const fraction = entry > tall ? (tall - from.height) / dy : lo;
      if (!first || fraction < first.fraction) first = { obstacle: o, fraction };
    }
  }
  return first;
}

/** Constant-lane, constant-height course probe. */
export function hitObstacle(course, d0, d1, x, clear = 0) {
  return obstacleContact(course, { d: d0, x, height: clear }, { d: d1, x, height: clear })?.obstacle ?? null;
}

/** An obstacle the skier just shaved past (crossed its line this step within `margin` metres of touching it), or null. */
export const NEAR_MISS = 1.8;        // metres of daylight that still count as a close shave
export function nearMissOnSegment(course, from, to, margin = NEAR_MISS) {
  let first = null;
  for (let c = cellOf(from.d); c <= cellOf(to.d); c++) {
    for (const o of course.obstacleCells.get(c) || EMPTY) {
      if (o.kind === 'net' || o.d <= from.d || o.d > to.d || (first && o.d >= first.obstacle.d)) continue;
      const f = (o.d - from.d) / (to.d - from.d);
      const at = pointOnLeg(from, to, f);
      if (at.height >= o.tall) continue;
      const offset = o.x - at.x, gap = Math.abs(offset) - o.r;
      if (gap > 0 && gap <= margin) first = { obstacle: o, side: Math.sign(offset) };
    }
  }
  return first;
}

export function nearMiss(course, d0, d1, x, clear = 0, margin = NEAR_MISS) {
  return nearMissOnSegment(course, { d: d0, x, height: clear }, { d: d1, x, height: clear }, margin)?.obstacle ?? null;
}

/** Distance of the next gate / ramp ahead of d (Infinity when none is left). */
export function nextGate(course, d) { for (const g of course.gates) if (g.d > d) return g; return null; }
export function nextRamp(course, d) { for (const p of course.ramps) if (p.d > d) return p; return null; }
