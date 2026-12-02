// Paper Ski: the course. Pure data + pure functions (no DOM, no three.js), covered by course.test.js.
// Coordinates: d = metres travelled down the course (the fall line), x = metres sideways (+x = screen right when you
// look downhill). The renderer maps world z = -d and adds the slope's height.

export const SLOPE = 0.22;          // tan of the slope angle (about 12.4 degrees)
export const HALF_W = 15;           // half-width of the groomed piste
export const EDGE = HALF_W + 10;    // hard edge: the skier never gets further from the centre line than this
export const GATE_HALF = 3.4;       // half the gap between a gate's two flags
export const COURSE_LENGTH = 1320;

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

/** The piste's centre line: a gentle meander that starts straight under the start banner. */
export function centreX(d) {
  const k = smooth(30, 150, d);
  return k * (6.5 * Math.sin(d / 97) + 2.8 * Math.sin(d / 43 + 1.3));
}

/** Height of the bare slope (no ramps or moguls): the fall line, long rollers and banks rising beside the piste. */
export function baseY(d, x) {
  const u = Math.max(0, Math.abs(x - centreX(d)) - HALF_W);
  const bank = 17 * (1 - Math.exp(-(u * u) / (48 * 48)));
  return -SLOPE * d + 1.3 * Math.sin(d / 61) + 0.5 * Math.sin(d / 23 + 2) + bank;
}

/**
 * Build a course. Deterministic for a seed.
 * gates:     [{ d, x, half, color: 'red'|'blue', i }]            pass between the two flags (|x - gate.x| <= half)
 * ramps:     [{ d, x, len, w, h }]                               a wedge rising from d to d + len, w wide, lip h high
 * moguls:    [{ d, x, r, h }]                                    round bumps
 * obstacles: [{ d, x, r, kind: 'tree'|'rock', tall, scale, v }]  crash on touch; `tall` = height you would have to clear
 * decor:     [{ kind, d, x, ... }]                               scenery that never collides (far trees, chalets, lift)
 */
export function generateCourse(seed = 1) {
  const r = rng(seed * 7919 + 17);
  const range = (a, b) => a + r() * (b - a);
  const length = COURSE_LENGTH;
  const gates = [], ramps = [], moguls = [], obstacles = [], decor = [], mogulFields = [];
  const RAMP_AFTER = new Set([3, 8, 13, 17]), MOGULS_AFTER = new Set([5, 10, 15]);

  // gates, with a ramp in the long gap after some of them and mogul fields between others
  let d = 84, side = r() < 0.5 ? -1 : 1, i = 0;
  while (d < length - 70) {
    const off = side * range(3.5, 7.5);
    gates.push({ d, x: centreX(d) + off, half: GATE_HALF, color: i % 2 ? 'blue' : 'red', i });
    if (RAMP_AFTER.has(i) && d + 110 < length - 60) {
      const rd = d + 30;
      ramps.push({ d: rd, x: centreX(rd + 6) + range(-2, 2), len: 10, w: 9.5, h: 3.3 });
      d += 104;
    } else {
      if (MOGULS_AFTER.has(i)) mogulFields.push([d + 9, d + 46]);
      d += range(54, 62);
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

  // the racing line between gates (obstacles keep clear of it)
  const lineX = (dd) => {
    if (!gates.length) return centreX(dd);
    if (dd <= gates[0].d) return gates[0].x + (centreX(dd) - centreX(gates[0].d));
    for (let k = 0; k < gates.length - 1; k++) {
      const a = gates[k], b = gates[k + 1];
      if (dd <= b.d) { const t = (dd - a.d) / (b.d - a.d); return a.x + (b.x - a.x) * t; }
    }
    return gates[gates.length - 1].x;
  };
  const inField = (dd) => mogulFields.some(([a, b]) => dd > a - 6 && dd < b + 6);
  const nearRamp = (dd) => ramps.some((p) => dd > p.d - 26 && dd < p.d + p.len + 76);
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
  [[110, -1], [395, 1], [655, -1], [930, 1], [1210, -1]].forEach(([cd, s], k) => {
    decor.push({ kind: 'chalet', d: cd, x: centreX(cd) + s * (EDGE + 13), side: s, v: k });
  });
  for (let ld = -40; ld < length + 150; ld += 105) decor.push({ kind: 'tower', d: ld, x: centreX(ld) + EDGE + 7 });
  decor.push({ kind: 'bunting', d: 10, x: centreX(10), w: HALF_W + 2 });
  // ramps: bunting runs down both sides of the landing (never across the flight path), a crowd by the kicker
  for (const p of ramps) for (const s of [-1, 1]) for (const [a, b] of [[8, 34], [34, 60]]) {
    const d0 = p.d + p.len + a, d1 = p.d + p.len + b;
    decor.push({ kind: 'bunting', side: s, d: d0, x: centreX(d0) + s * (EDGE + 4), d1, x1: centreX(d1) + s * (EDGE + 4), h: 5.2 });
  }
  decor.push({ kind: 'bunting', d: length - 45, x: centreX(length - 45), w: HALF_W + 2 });
  decor.push({ kind: 'crowd', d: length - 14, x: centreX(length - 14) - (HALF_W + 3), side: -1 });
  decor.push({ kind: 'crowd', d: length - 10, x: centreX(length - 10) + (HALF_W + 3), side: 1 });
  for (const p of ramps) decor.push({ kind: 'crowd', d: p.d + 4, x: p.x - (p.w / 2 + 7), side: -1 });

  obstacles.sort((a, b) => a.d - b.d);
  moguls.sort((a, b) => a.d - b.d);
  const course = { seed, length, gates, ramps, moguls, obstacles, decor, mogulFields, lineX };
  // buckets (10 m) so the per-step lookups stay cheap
  course.mogulCells = bucket(moguls, 3); course.obstacleCells = bucket(obstacles, 2);
  return course;
}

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
export function nearMiss(course, d0, d1, x, clear = 0, margin = 1.5) {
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
