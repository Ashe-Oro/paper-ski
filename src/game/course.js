// Paper Ski: the course. Pure data + pure functions (no DOM, no three.js), covered by course.test.js.
// Coordinates: d = metres travelled down the course (the fall line), x = metres sideways (+x = screen right when you
// look downhill). The renderer maps world z = -d and adds the slope's height.

export const SLOPE = 0.22;          // tan of the slope angle (about 12.4 degrees)
export const HALF_W = 15;           // half-width of the groomed piste
export const EDGE = HALF_W + 10;    // hard edge: the skier never gets further from the centre line than this
export const GATE_HALF = 4.5;       // half the gap between a gate's two poles
export const COURSE_LENGTH = 1680;
export const POLE_CLEAR = 4;        // every standing pole (gates, pennants, lift, bunting, markers) keeps this far off the racing line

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
  const bank = 17 * (1 - Math.exp(-(u * u) / (48 * 48)));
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
 * ramps:     [{ d, x, len, w, h }]                               a wedge rising from d to d + len, w wide, lip h high
 * moguls:    [{ d, x, r, h }]                                    round bumps
 * obstacles: [{ d, x, r, kind: 'tree'|'rock', tall, scale, v }]  crash on touch; `tall` = height you would have to clear;
 *            shave: 'near' | 'far' marks the close-shave pairs planted beside the racing line
 * decor:     [{ kind, d, x, ... }]                               scenery that never collides (far trees, chalets, lift)
 * lineX(d):  the racing line: smooth S-curves through every gate and straight over every ramp
 */
export function generateCourse(seed = 1) {
  const r = rng(seed * 7919 + 17);
  const range = (a, b) => a + r() * (b - a);
  const length = COURSE_LENGTH;
  const gates = [], ramps = [], moguls = [], obstacles = [], decor = [], mogulFields = [];
  const layout = LAYOUTS[seed] || LAYOUTS[1];
  const RAMP_AFTER = new Set(layout.ramps), MOGULS_AFTER = new Set(layout.moguls);

  // gates, with a ramp in the long gap after some of them and mogul fields between others
  let d = 84, side = r() < 0.5 ? -1 : 1, i = 0, afterRamp = null;
  while (d < length - 70) {
    // the gate after a ramp sits close to where the flight comes down (there is little steering in the air)
    const x = afterRamp ? afterRamp.x + (centreX(d) - centreX(afterRamp.d)) * 0.5 + side * range(1, 3) : centreX(d) + side * range(3.5, 7.5);
    gates.push({ d, x, half: GATE_HALF, color: i % 2 ? 'blue' : 'red', i });
    afterRamp = null;
    if (RAMP_AFTER.has(i) && d + 130 < length - 60) {
      const rd = d + 36;
      afterRamp = { d: rd, x: centreX(rd + 6) + range(-2, 2), len: 10, w: 9.5, h: 3.3 };
      ramps.push(afterRamp);
      d += 128;
    } else {
      if (MOGULS_AFTER.has(i)) mogulFields.push([d + 10, d + 50]);
      d += range(58, 68);
    }
    side = -side; i++;
  }
  for (const [a, b] of mogulFields) {
    let row = 0;
    for (let md = a; md < b; md += 6.2, row++) {
      for (let k = -2; k <= 2; k++) {
        if (r() < 0.2) continue;
        const mx = centreX(md) + k * 5.4 + (row % 2 ? 2.7 : 0) + range(-0.7, 0.7);
        moguls.push({ d: md + range(-0.8, 0.8), x: mx, r: range(1.7, 2.2), h: range(0.5, 0.75) });
      }
    }
  }

  // the racing line: an S-curve from each gate to the next, straight over each ramp and on under its flight
  // (obstacles and every standing pole keep clear of it; the dashes printed on the snow follow it)
  const way = [...gates.map((g) => ({ d: g.d, x: g.x })), ...ramps.flatMap((p) => [{ d: p.d - 4, x: p.x }, { d: p.d + p.len + 44, x: p.x }])].sort((a, b) => a.d - b.d);
  const lineX = (dd) => {
    if (!way.length) return centreX(dd);
    if (dd <= way[0].d) return way[0].x + (centreX(dd) - centreX(way[0].d));
    for (let k = 0; k < way.length - 1; k++) {
      const a = way[k], b = way[k + 1];
      if (dd <= b.d) return a.x + (b.x - a.x) * smooth(a.d, b.d, dd);
    }
    return way[way.length - 1].x;
  };
  const inField = (dd) => mogulFields.some(([a, b]) => dd > a - 6 && dd < b + 6);
  const nearRamp = (dd) => ramps.some((p) => dd > p.d - 26 && dd < p.d + p.len + 96);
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
        ok = Math.abs(x - lineX(dd)) > 5.2;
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
    const fits = (dd, x) => Math.abs(x - centreX(dd)) < HALF_W - 1.2 && !obstacles.some((o) => Math.abs(o.d - dd) < 7 && Math.abs(o.x - x) < 4.5);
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
        if (Math.abs(far.x - centreX(far.d)) < HALF_W + 1 && !obstacles.some((o) => o !== near && Math.abs(o.d - far.d) < 5 && Math.abs(o.x - far.x) < 3.5)) { far.shave = 'far'; obstacles.push(far); }
        break;
      }
    }
  }

  // the forest beside the piste: the first rows can be hit, the rest is scenery
  for (let fd = -90; fd < length + 170; fd += 4.2) {
    for (const s of [-1, 1]) {
      const n = 1 + (r() < 0.75 ? 1 : 0) + (r() < 0.35 ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const dd = fd + range(-2, 2), u = HALF_W + 3.5 + Math.pow(r(), 1.35) * 34;
        const x = centreX(dd) + s * u, scale = range(0.8, 1.3) * (1 + Math.min(0.5, (u - HALF_W) / 60));
        const tree = { d: dd, x, r: 0.9, kind: 'tree', tall: 5, scale, v: Math.floor(r() * 6) };
        if (u < EDGE + 1.5 && dd > 20 && dd < length + 40) obstacles.push(tree); else decor.push(tree);
      }
    }
  }
  // a few rocks at the piste edge
  for (let k = 0; k < 26; k++) {
    const dd = range(40, length - 20), s = r() < 0.5 ? -1 : 1;
    decor.push({ kind: 'rock', d: dd, x: centreX(dd) + s * (EDGE + range(3, 10)), scale: range(1.2, 2.2), v: Math.floor(r() * 3) });
  }
  // chalets on the banks, a lift up the right side, bunting at the start, the ramps and the finish
  [[110, -1], [395, 1], [655, -1], [930, 1], [1210, -1], [1500, 1]].forEach(([cd, s], k) => {
    decor.push({ kind: 'chalet', d: cd, x: centreX(cd) + s * (EDGE + 13), side: s, v: k });
  });
  for (let ld = -40; ld < length + 150; ld += 105) decor.push({ kind: 'tower', d: ld, x: centreX(ld) + EDGE + 7 });
  decor.push({ kind: 'bunting', d: 10, x: centreX(10), w: HALF_W + 2 });
  // ramps: bunting runs down both sides of the landing (never across the flight path), a crowd by the kicker, tall
  // pennants well outside the lip corners and small flags where the ramp starts
  for (const p of ramps) for (const s of [-1, 1]) {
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
  for (const p of ramps) decor.push({ kind: 'crowd', d: p.d + 4, x: p.x - (p.w / 2 + 7), side: -1 });
  // the piste edge: marker poles every 14 m (orange discs on the right, blue on the left), runs of orange safety
  // net (an accordion-folded strip) beside every ramp and landing and on the outside of the bends
  for (let pd = 28; pd < length - 6; pd += 14) for (const s of [-1, 1]) decor.push({ kind: 'post', side: s, d: pd, x: centreX(pd) + s * (HALF_W + 1.3) });
  const NET = 3.4, netRuns = [];
  for (const p of ramps) for (const s of [-1, 1]) netRuns.push([p.d - 14, p.d + p.len + 70, s]);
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
  const course = { seed, length, gates, ramps, moguls, obstacles, decor, mogulFields, lineX, poles: standingPoles(gates, decor) };
  // buckets (10 m) so the per-step lookups stay cheap
  course.mogulCells = bucket(moguls, 3); course.obstacleCells = bucket(obstacles, 2);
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
function bucket(items, pad) {
  const cells = new Map();
  for (const it of items) {
    for (let c = Math.floor((it.d - pad) / CELL); c <= Math.floor((it.d + pad) / CELL); c++) {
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

/** Height of what is built on the slope at (d, x): ramps and moguls, 0 on plain snow. */
export function featureHeight(course, d, x) {
  let h = 0;
  for (const p of course.ramps) {
    if (d >= p.d && d <= p.d + p.len && Math.abs(x - p.x) <= p.w / 2) h = Math.max(h, p.h * rampProfile((d - p.d) / p.len));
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
  for (const p of course.ramps) if (d >= p.d - 0.5 && d <= p.d + p.len + 0.5 && Math.abs(x - p.x) <= p.w / 2) return p;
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
