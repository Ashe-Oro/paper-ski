/* Tabletop Racer, papercraft edition: the scene, the world build and the wiring.
 *
 * PAPER SPEC
 * BRIEF    a Micro Machines-style toy race on a wooden picnic table, summer afternoon in the open air; a gingham cloth
 *          strip, picnic scenery (ketchup, mustard, plate, red cups, bottle caps, napkins,
 *          fork, basket, sandwich, watermelon, ants). Reference sheets in reference/ give the four car designs and the
 *          props' shapes and relative sizes (concepts, not craft): every piece is reinterpreted as printed card.
 * SUBJECT  the toy race read as a pop-up diorama: the reader sees the cars and the grey paper road first, the giant
 *          picnic things second. Twist: the scale: a cup is a tower, a fork a bridge-sized die-cut.
 * STOCK    cream cardstock for everything; prints are layered collages; the road is a torn strip of warm grey card.
 * PALETTE  ground wood #d9bc90 / #b98f5f grain / #6e4a2c plank gaps; cloth cream #f1e6cf + gingham red #c7453a;
 *          road #8d877c with cream line #f2e7cf; lead family: ketchup / cup reds #c6392b, mustard #e3b12f; accents:
 *          lettuce #8aa53f, F1 blue #2e5fae, taxi yellow #eeb02a; ink #35221a; shadow (leak) warm amber #9a5a2c;
 *          haze #d9bf94.
 * LIGHT    afternoon sun: key #ffdcb2 from the left and a little toward the camera (az ~55 deg off axis, ~45 up),
 *          frontal fill ~0.27, warm amber shadow tint, cloud-shadow dapple drifting over.
 * LENS     fov 26, pitch 50 (chase) / 56 (opening overview), crisp printed detail across the frame.
 * FORMAT   16:9 browser game; review stills 1600x900, gameplay video 1280x720 @30.
 * GROUND   plank table: long boards with grain, knots, dark gaps; a gingham strip with stitched hems; a torn grey road
 *          with rumble strips, a dashed centre line, a checker start line, cup-ring stains, crumbs, a fallen leaf.
 * LAYOUT   a closed circuit (21 control points, ~680 units) with the start straight on the left running up-screen;
 *          a wicker basket, orchard, cottages, windmills and sandwich plates in 16 groups along both banks.
 *          Alternating printed kerb tabs follow the edges of the road.
 * MOTION   the gantry opens at the grid; the first drive past each picnic cluster unfolds its cutouts; flat stacks
 *          telescope; countdown flash cards flap up one by one; cars carry body roll, wheel spin and steer.
 * LIFE     ants marching a loop, butterflies at the fruit, a few leaves drifting down, dappled cloud shadows; paper
 *          confetti on hard knocks; pencil skid marks.
 * TYPES    crosses (bottles, cups, apples, grapes, shakers), half cross (melon), folded prisms (basket, sandwich, cheese),
 *          flat stepped stacks (plate, caps, napkins, cookie, lemon, fork), cards (kerb tabs, gantry, flash cards,
 *          handle, cloth), folded paper car models (cars.js).
 * SOUND    the kit's paper flaps for pop-ups and knocks; M mutes. No engine drone.
 * BANNED   gloss, grey shadows, flat vector fills, sticker halos, a visible table edge, neon colours.
 * QA       shots/: start grid, mid-race, drift, car close-up, wide overview, gameplay.mp4.
 */
import * as THREE from 'three';
import * as P2 from 'papercraft/lib/paperkit-2d.js';
import { makeCard, hinge } from 'papercraft/lib/paperkit-3d.js';
import { createLife } from 'papercraft/lib/paper-life.js';
import { createHarness } from './harness.js';
import { buildTrack, TRACK_HALF, WALL, START_DISTANCE, CLOTH } from './track.js';
import { buildCar, DESIGNS, ORDER } from './cars.js';
import { createGame, T_COUNT, T_GO, LAPS } from './game.js';
import { createHUD } from './hud.js';
import { createScenery } from './picnic.js';
import { countdownPositions } from './scenery.js';
import { createMobile } from './mobile.js';
import { itemArt } from './item-art.js';
import { ITEMS } from './items.js';
import * as PR from './props.js';

const C = PR.C;
const params = new URLSearchParams(location.search);
const itemsEnabled = params.get('items') !== '0';
// Big print canvases (the ground sheet) draw thousands of small marks: keep them on the CPU raster path. Accelerated 2D
// canvases are several times slower for this on software GL and many integrated GPUs (measured: 48 s vs 6 s build).
{ const gc = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, opts) { return type === '2d' && this.width * this.height > 2e6 ? gc.call(this, type, { willReadFrequently: true, ...(opts || {}) }) : gc.call(this, type, opts); }; }
const track = buildTrack(0.5);
const START = track.at(START_DISTANCE);

const H = createHarness({
  ground: C.wood, stock: '#f7efe0',
  bounds: { x0: -240, x1: 240, z0: -240, z1: 156 },
  view: { pitch: 50, dist: 64, fov: 26, target: [START.x + 6, 1, START.z - 8] },
  roam: true, autoOpen: false, crossTurn: 26,
  light: { leak: '#9a5a2c', shadowExtent: 64, distance: 215, fillIntensity: 0.68, skyIntensity: 0.36 },
  lens: { maxBlur: 0, vignette: 0, chroma: 0, haze: '#d9c6a4', hazeStart: 60, hazeEnd: 170, hazeAmount: 0.25, aoTint: '#5a3214', greenDesat: 0.15, shadowTint: '#3a200c', exposure: 0.8, contrast: 1.24, saturation: 0.92, tint: [1.015, 0.99, 0.985] },
});
const { THREE: T3 } = H;
// ---- the printed ground -------------------------------------------------------------------------------------------
const clothEdge = (z, side) => (side < 0 ? CLOTH.x0 : CLOTH.x1) + Math.sin(z * 0.09 + side) * 0.5 + Math.sin(z * 0.23) * 0.2;
H.printGround(({ g, ppu, X, Z, W, H: HH, rnd: r }) => {
  const B = H.bounds;
  const range = (lo, hi) => lo + r() * (hi - lo);
  // planks: long boards along x, each with its own tone, grain flowing round knots, dark gaps and a pale bevel
  const PW = 8.6;
  for (let z = Math.floor(B.z0 / PW) * PW, row = 0; z < B.z1; z += PW, row++) {
    const tone = P2.mix(C.wood, row % 3 === 0 ? C.woodPale : C.woodDark, 0.12 + r() * 0.16);
    g.fillStyle = tone; g.fillRect(0, Z(z), W, PW * ppu);
    // joints
    const joints = []; for (let x = B.x0 + range(10, 60); x < B.x1; x += range(55, 90)) joints.push(x);
    const knots = []; for (let k = 0; k < 4; k++) knots.push([B.x0 + r() * (B.x1 - B.x0), z + 1.5 + r() * (PW - 3), 0.5 + r() * 0.6]);
    for (const [kx, kz, kr] of knots) {
      for (let q = 4; q >= 1; q--) { g.fillStyle = P2.rgba(C.woodDark, 0.12 + q * 0.03); g.beginPath(); g.ellipse(X(kx), Z(kz), kr * q * 0.55 * ppu * 2.2, kr * q * 0.55 * ppu, 0, 0, 7); g.fill(); }
      g.fillStyle = P2.rgba('#7a5232', 0.55); g.beginPath(); g.ellipse(X(kx), Z(kz), kr * 0.9 * ppu, kr * 0.45 * ppu, 0, 0, 7); g.fill();
    }
    for (let k = 0; k < 15; k++) {
      const z0 = z + 0.3 + (PW - 0.6) * (k + r() * 0.6) / 15, amp = 0.08 + r() * 0.18, f = 0.03 + r() * 0.05, ph = r() * 6;
      g.strokeStyle = P2.rgba(k % 3 ? C.woodDark : '#a77a4a', 0.22 + r() * 0.2); g.lineWidth = (0.05 + r() * 0.08) * ppu;
      g.beginPath();
      for (let x = B.x0; x <= B.x1; x += 1.2) {
        let dz = Math.sin(x * f + ph) * amp;
        for (const [kx, kz, kr] of knots) { const dx = (x - kx) / (kr * 6), dd = z0 - kz; if (Math.abs(dx) < 1 && Math.abs(dd) < kr * 3) dz += Math.sign(dd || 1) * (1 - dx * dx) * kr * 1.4 * Math.exp(-Math.abs(dd) / (kr * 2)); }
        x === B.x0 ? g.moveTo(X(x), Z(z0 + dz)) : g.lineTo(X(x), Z(z0 + dz));
      }
      g.stroke();
    }
    for (const jx of joints) { g.fillStyle = P2.rgba(C.woodGap, 0.75); g.fillRect(X(jx), Z(z), 0.22 * ppu, PW * ppu); g.fillStyle = P2.rgba(C.woodPale, 0.5); g.fillRect(X(jx + 0.22), Z(z), 0.12 * ppu, PW * ppu);
      g.fillStyle = P2.rgba('#5a3a22', 0.7); for (const dz of [1.4, PW - 1.4]) { g.beginPath(); g.arc(X(jx + 0.9), Z(z + dz), 0.16 * ppu, 0, 7); g.fill(); g.beginPath(); g.arc(X(jx - 0.7), Z(z + dz), 0.16 * ppu, 0, 7); g.fill(); } }
    // the gap to the next board: dark, with a pale bevel on the lit lower lip
    g.fillStyle = P2.rgba(C.woodGap, 0.85); g.fillRect(0, Z(z + PW - 0.32), W, 0.32 * ppu);
    g.fillStyle = P2.rgba('#4a2e1a', 0.25); g.fillRect(0, Z(z + PW - 0.6), W, 0.28 * ppu);
    g.fillStyle = P2.rgba(C.woodPale, 0.55); g.fillRect(0, Z(z + PW), W, 0.14 * ppu);
  }
  // cup-ring stains and crumbs (sparse, clustered)
  for (const [x, z, rr] of [[-40, 40, 2.6], [60, -12, 2.4], [-132, 60, 2.6], [-16, -96, 2.5], [104, 68, 2.4], [-92, -92, 2.6]]) {
    g.strokeStyle = P2.rgba('#8a4a2a', 0.18); g.lineWidth = 0.28 * ppu; g.beginPath(); g.arc(X(x), Z(z), rr * ppu, 0.3, 5.9); g.stroke();
    g.strokeStyle = P2.rgba('#8a4a2a', 0.1); g.lineWidth = 0.12 * ppu; g.beginPath(); g.arc(X(x + 0.3), Z(z + 0.2), (rr - 0.25) * ppu, 1.5, 7.2); g.stroke();
  }
  // the gingham cloth strip: cream ground, red bands both ways (darker where they cross), a woven hatch, folds,
  // stitched hems, a soft shadow where it lies on the wood
  const clothPoly = (inset = 0) => { const L = [], Rr = []; for (let z = B.z0; z <= B.z1; z += 1) { L.push([clothEdge(z, -1) + inset, z]); Rr.push([clothEdge(z, 1) - inset, z]); } return [...L, ...Rr.reverse()]; };
  const path = (pts) => { g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.closePath(); };
  for (const [o, a] of [[0.55, 0.08], [0.38, 0.12], [0.2, 0.16]]) { g.save(); g.fillStyle = `rgba(70,38,16,${a})`; g.translate(o * ppu, o * 0.7 * ppu); path(clothPoly()); g.fill(); g.restore(); }
  path(clothPoly()); g.fillStyle = C.cloth; g.fill();
  g.save(); path(clothPoly()); g.clip();
  const SQ = 3.3;
  g.fillStyle = P2.rgba(C.check, 0.58);
  for (let x = CLOTH.x0 - SQ; x < CLOTH.x1 + SQ; x += SQ * 2) g.fillRect(X(x), 0, SQ * ppu, HH);
  for (let z = Math.floor(B.z0 / SQ) * SQ; z < B.z1; z += SQ * 2) g.fillRect(X(CLOTH.x0 - 2), Z(z), (CLOTH.x1 - CLOTH.x0 + 4) * ppu, SQ * ppu);
  g.strokeStyle = 'rgba(255,250,240,0.13)'; g.lineWidth = 0.05 * ppu;
  for (let z = B.z0; z < B.z1; z += 0.22) { g.beginPath(); g.moveTo(X(CLOTH.x0 - 2), Z(z)); g.lineTo(X(CLOTH.x1 + 2), Z(z)); g.stroke(); }
  g.strokeStyle = 'rgba(120,30,20,0.07)';
  for (let x = CLOTH.x0 - 2; x < CLOTH.x1 + 2; x += 0.22) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), HH); g.stroke(); }
  for (let k = 0; k < 9; k++) { const z0 = B.z0 + r() * (B.z1 - B.z0), w = 2 + r() * 3; const gr = g.createLinearGradient(0, Z(z0 - w), 0, Z(z0 + w)); gr.addColorStop(0, 'rgba(90,40,20,0)'); gr.addColorStop(0.5, 'rgba(90,40,20,0.09)'); gr.addColorStop(1, 'rgba(90,40,20,0)'); g.fillStyle = gr; g.fillRect(X(CLOTH.x0 - 2), Z(z0 - w), (CLOTH.x1 - CLOTH.x0 + 4) * ppu, 2 * w * ppu); }
  g.restore();
  for (const side of [-1, 1]) {   // hem fold + stitches
    const pts = []; for (let z = B.z0; z <= B.z1; z += 1) pts.push([clothEdge(z, side) - side * 0.9, z]);
    g.strokeStyle = 'rgba(110,40,24,0.25)'; g.lineWidth = 0.1 * ppu; g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(X(x - side * 0.25), Z(z)) : g.moveTo(X(x - side * 0.25), Z(z)))); g.stroke();
    g.setLineDash([0.55 * ppu, 0.45 * ppu]); g.strokeStyle = 'rgba(250,240,220,0.95)'; g.lineWidth = 0.14 * ppu; g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.stroke(); g.setLineDash([]);
  }
  // the road: a torn strip of warm grey card laid round the circuit, with a pale fibrous fringe and a soft shadow
  const ring = (side, extra, jit) => { const out = []; for (let i = 0; i < track.N; i += 2) { const j = jit ? (r() - 0.5) * 0.14 + Math.sin(i * 0.37) * 0.06 : 0, w = TRACK_HALF + extra + j; out.push([track.x[i] + track.nx(i) * side * w, track.z[i] + track.nz(i) * side * w]); } return out; };
  const ringPath = (a, b) => { g.beginPath(); a.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.closePath(); b.forEach(([x, z], i) => (i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)))); g.closePath(); };
  const outer = ring(1, 0.55, true), inner = ring(-1, 0.55, true);
  for (const [o, a] of [[0.6, 0.08], [0.4, 0.12], [0.22, 0.16]]) { g.save(); g.translate(o * ppu, o * 0.7 * ppu); ringPath(outer, inner); g.fillStyle = `rgba(60,32,14,${a})`; g.fill('evenodd'); g.restore(); }
  ringPath(outer, inner); g.fillStyle = C.road; g.fill('evenodd');
  g.save(); ringPath(outer, inner); g.clip('evenodd');
  // mottle + grit + worn lanes
  for (let k = 0; k < 1800; k++) { const i = Math.floor(r() * track.N), l = (r() - 0.5) * 2 * TRACK_HALF, x = track.x[i] + track.nx(i) * l, z = track.z[i] + track.nz(i) * l; g.fillStyle = P2.rgba(r() < 0.5 ? C.roadDark : '#a8a296', 0.12); g.beginPath(); g.arc(X(x), Z(z), (0.6 + r() * 1.8) * ppu, 0, 7); g.fill(); }
  for (let k = 0; k < 10400; k++) { const i = Math.floor(r() * track.N), l = (r() - 0.5) * 2 * TRACK_HALF, x = track.x[i] + track.nx(i) * l, z = track.z[i] + track.nz(i) * l; g.fillStyle = r() < 0.6 ? P2.rgba('#5f5a52', 0.5) : P2.rgba('#d8d0c0', 0.55); g.beginPath(); g.arc(X(x), Z(z), (0.05 + r() * 0.06) * ppu, 0, 7); g.fill(); }
  for (const lane of [-2.4, 2.4]) { g.strokeStyle = P2.rgba(C.roadDark, 0.18); g.lineWidth = 1.6 * ppu; g.beginPath(); for (let i = 0; i <= track.N; i += 3) { const ii = i % track.N, x = track.x[ii] + track.nx(ii) * lane, z = track.z[ii] + track.nz(ii) * lane; i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)); } g.stroke(); }
  g.restore();
  g.strokeStyle = 'rgba(248,240,222,0.75)'; g.lineWidth = 0.16 * ppu; ringPath(outer, inner); g.stroke();
  // rumble strips where the road bends: red and cream blocks along both edges
  const iS = Math.round(START_DISTANCE / track.ds);
  for (let i = 0; i < track.N; i += 3) {
    if (Math.abs(track.curv[i]) < 0.014) continue;
    const blk = Math.floor(i / 3) % 2;
    for (const side of [-1, 1]) {
      const a = TRACK_HALF - 0.95, b = TRACK_HALF - 0.05, i2 = (i + 3) % track.N;
      const q = [[i, a], [i, b], [i2, b], [i2, a]].map(([ii, w]) => [track.x[ii] + track.nx(ii) * side * w, track.z[ii] + track.nz(ii) * side * w]);
      path(q); g.fillStyle = blk ? P2.rgba('#c43c30', 0.92) : P2.rgba('#f1e5cb', 0.95); g.fill();
    }
  }
  // dashed centre line (not on the start line), chevrons before the sharpest bends
  g.strokeStyle = P2.rgba(C.roadLine, 0.85); g.lineWidth = 0.32 * ppu; g.lineCap = 'round';
  for (let i = 0; i < track.N; i += 10) { if (Math.abs(((i - iS) % track.N + track.N) % track.N) < 12) continue; const i2 = (i + 5) % track.N; g.beginPath(); g.moveTo(X(track.x[i]), Z(track.z[i])); g.lineTo(X(track.x[i2]), Z(track.z[i2])); g.stroke(); }
  // the checker start line and the grid boxes
  for (let row = 0; row < 2; row++) for (let k = 0; k < 12; k++) {
    const w0 = -TRACK_HALF + k * (2 * TRACK_HALF / 12), w1 = w0 + 2 * TRACK_HALF / 12, s0 = iS + row * 2, s1 = s0 + 2;
    const q = [[s0, w0], [s0, w1], [s1, w1], [s1, w0]].map(([ii, w]) => [track.x[ii % track.N] + track.nx(ii % track.N) * w, track.z[ii % track.N] + track.nz(ii % track.N) * w]);
    path(q); g.fillStyle = (k + row) % 2 ? C.cream : '#2f2622'; g.fill();
  }
  g.strokeStyle = P2.rgba(C.roadLine, 0.85); g.lineWidth = 0.22 * ppu;
  for (let slot = 0; slot < 4; slot++) {
    const s = iS - Math.round((7 + slot * 5) / track.ds) - 5, side = slot % 2 ? 2.4 : -2.4;
    const pt = (ds, dl) => { const ii = (s + ds + track.N) % track.N; return [X(track.x[ii] + track.nx(ii) * (side + dl)), Z(track.z[ii] + track.nz(ii) * (side + dl))]; };
    g.beginPath(); g.moveTo(...pt(0, -1.3)); g.lineTo(...pt(10, -1.3)); g.lineTo(...pt(10, 1.3)); g.lineTo(...pt(0, 1.3)); g.stroke();
  }
  // a fallen leaf or two and crumbs on the wood
  for (const [x, z, a, col] of [[-140, -60, 0.6, '#8aa53f'], [128, -80, 2.2, '#d9a23a'], [-28, 92, 1.2, '#9db04a'], [92, 92, 4.0, '#c98a32'], [-128, 88, 3.1, '#8aa53f']]) {
    g.save(); g.translate(X(x), Z(z)); g.rotate(a); g.fillStyle = col; P2.fillLeaf(g, 0, 0, 3.2 * ppu, 0, 0.36); g.strokeStyle = P2.rgba('#4a3a18', 0.5); g.lineWidth = 0.1 * ppu; g.beginPath(); g.moveTo(-1.6 * ppu, 0); g.lineTo(1.6 * ppu, 0); g.stroke(); g.restore();
  }
  for (let k = 0; k < 560; k++) { const x = B.x0 + r() * (B.x1 - B.x0), z = B.z0 + r() * (B.z1 - B.z0); if (track.distTo(x, z) < TRACK_HALF + 1) continue; const cl = r() < 0.5; g.fillStyle = cl ? P2.rgba('#e6c48a', 0.9) : P2.rgba('#b7834a', 0.8); g.beginPath(); g.ellipse(X(x), Z(z), (0.12 + r() * 0.2) * ppu, (0.1 + r() * 0.12) * ppu, r() * 3, 0, 7); g.fill(); }
}, { detailArea: { x0: -150, x1: 150, z0: -104, z1: 92 } });

const mobile = createMobile(params, itemsEnabled, () => game.state.keys.clear(), restartRace);
const game = createGame(track, {
  itemsEnabled, mobile: mobile?.input,
  onEffect: (kind, p) => burst.spawn([p.x, 1.2, p.z], {
    count: kind === 'blast' ? 38 : 20, speed: kind === 'blast' ? [3, 7] : [1.8, 4.2], scale: 2.8,
  }),
  onBump: (c, s, x, z) => { burst.spawn([x, 0.8, z], { count: Math.min(14, 4 + Math.round(s)), speed: [0.6, 1.4], scale: 0.9 }); H.recordFlap({ size: Math.min(0.7, 0.15 + s * 0.03), up: false, pan: 0, distance: Math.hypot(x - game.state.player.x, z - game.state.player.z) * 0.3 }); },
});
const scenery = createScenery(H, track);

// ---- kerb tabs: a fence of small printed tabs lining both edges, alternating red and cream ---------------------------
{
  const tab = [[-1.0, 0], [1.0, 0], [1.0, 0.75], [0.8, 1.05], [-0.8, 1.05], [-1.0, 0.75]];
  const tabPrint = (base, mark) => (P) => { P.gradient(P2.shade(base, 0.08), P2.shade(base, -0.1), 0.5); P.felt(0.4); P.layer((g) => { g.beginPath(); g.arc(0, 0.55, 0.26, 0, 7); g.fill(); }, mark, { lip: 0.5, shadow: 0.6 }); };
  const mats = [H.printed(tab, tabPrint('#c8463a', C.cream), { cross: true }), H.printed(tab, tabPrint('#f0e4c9', '#c8463a'), { cross: true })];
  // Every tab has the same cut and lean. Stamp each ink colour in a single instanced mesh.
  const tabsPerSide = Math.ceil(track.L / 2.25);
  const groups = mats.map((materials, ink) => {
    const count = 2 * Math.floor((tabsPerSide + 1 - ink) / 2);
    const batch = new T3.InstancedMesh(makeCard(tab, { materials }).geometry, materials, count);
    batch.castShadow = batch.receiveShadow = true;
    H.scene.add(batch);
    return batch;
  });
  const stamp = new T3.Object3D(), counts = [0, 0];
  stamp.rotation.order = 'YXZ';
  stamp.rotation.x = -0.52;
  for (const side of [-1, 1]) {
    for (let k = 0; k < tabsPerSide; k++) {
      const p = track.at(k * track.L / tabsPerSide);
      stamp.position.set(p.x + p.nx * side * (WALL + 0.15), 0.035, p.z + p.nz * side * (WALL + 0.15));
      stamp.rotation.y = Math.atan2(-p.nx * side, -p.nz * side);
      stamp.updateMatrix();
      groups[k % 2].setMatrixAt(counts[k % 2]++, stamp.matrix);
    }
  }
}

// ---- the start gantry: one die-cut card arching over the road, popsicle-stick legs and a chequered banner -------------
{
  const span = WALL + 1.3, legW = 1.1, top = 8.6, bot = 6.0;
  const pts = [[-span - legW, 0], [-span, 0], [-span, bot], [span, bot], [span, 0], [span + legW, 0], [span + legW, top], [-span - legW, top]];
  const paint = (P) => {
    P.fill('#e0bd84'); P.felt(0.5);
    P.draw((g) => { g.strokeStyle = P2.rgba('#a47a46', 0.5); g.lineWidth = 0.06; for (const x0 of [-span - legW, span]) for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(x0 + 0.2 + k * 0.22, 0); g.lineTo(x0 + 0.25 + k * 0.2, bot); g.stroke(); } });
    P.layer((g) => { g.beginPath(); g.roundRect(-span - legW + 0.2, bot + 0.2, 2 * (span + legW) - 0.4, top - bot - 0.4, 0.3); g.fill(); }, C.cream, { lip: 0.7, shadow: 0.9 });
    P.layer((g) => { const n = 26, w = (2 * (span + legW) - 0.4) / n; for (let k = 0; k < n; k++) for (let r = 0; r < 2; r++) if ((k + r) % 2 === 0) g.fillRect(-span - legW + 0.2 + k * w, bot + 0.2 + r * 0.35, w, 0.35); }, '#2f2622', { lip: 0.2, shadow: 0.4 });
    P.layer((g) => { g.save(); g.translate(0, bot + 1.65); g.scale(1, -1); g.font = 'bold 1.25px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('TABLETOP  GRAND  PRIX', 0, 0); g.restore(); }, '#c0392b', { lip: 0.5, shadow: 0.7 });
  };
  const gate = H.popup(pts, paint, { x: START.x, z: START.z, yaw: Math.atan2(-START.tx, -START.tz) });
  H.cue(0.05, () => H.fold(gate));
}

// ---- countdown flash cards: their own hinges, raised by the race clock ---------------------------------------------
const countCards = [];
{
  const positions = countdownPositions(track);
  [['3', '#c8463a'], ['2', '#d99a1e'], ['1', '#2e5fae'], ['GO', '#4f8a3c']].forEach(([t, col], i) => {
    const [pts, paint] = PR.flashCard(t, col);
    const card = makeCard(pts, { paint, paper: H.paper, thickness: 0.08, edgeWidth: 0.08, pxPerUnit: 40, seed: 900 + i });
    const h = hinge(card, { at: new T3.Vector3(positions[i].x, 0.05, positions[i].z), yaw: 0.12 - i * 0.05, open: 0, size: 0.6, rest: 0.03 });
    H.scene.add(h.group); countCards.push(h);
  });
}

// ---- the cars ------------------------------------------------------------------------------------------------------
const models = {};
ORDER.forEach((k, i) => { const m = buildCar(k, H.paper, 3 + i); H.scene.add(m.root); models[k] = m; });
const AI = { stripe: { skill: 0.955, lane: -1.1, seed: 0.3 }, pickup: { skill: 0.93, lane: 1.2, seed: 1.9 }, f1: { skill: 0.965, lane: 0.3, seed: 3.1 }, taxi: { skill: 0.945, lane: -0.4, seed: 4.4 } };
ORDER.forEach((k) => { const c = game.addCar(k, 0); c.ai = { ...AI[k] }; });
function assign(playerKey) {
  const cars = game.cars, pl = cars.find((c) => c.key === playerKey);
  game.state.player = pl; pl.slot = 3;
  let s = 0; for (const c of cars) if (c !== pl) c.slot = s++;
}
assign(ORDER.includes(params.get('car')) ? params.get('car') : 'stripe');
game.reset();

// ---- pencil skid marks --------------------------------------------------------------------------------------------
const SKID_N = 900;
const skidMat = new T3.MeshLambertMaterial({ color: '#4a3a30', transparent: true, opacity: 0.38, depthWrite: false });
const skids = new T3.InstancedMesh(new T3.PlaneGeometry(0.3, 0.62), skidMat, SKID_N);
skids.count = 0; skids.renderOrder = 1; skids.frustumCulled = false; H.scene.add(skids);
let skidI = 0; const _o = new T3.Object3D();
function skid(x, z, h) { _o.position.set(x, 0.04, z); _o.rotation.set(-Math.PI / 2, 0, h); _o.updateMatrix(); skids.setMatrixAt(skidI % SKID_N, _o.matrix); skidI++; skids.count = Math.min(SKID_N, skidI); skids.instanceMatrix.needsUpdate = true; }

// ---- life ----------------------------------------------------------------------------------------------------------
const life = createLife({ scene: H.scene, camera: H.camera, heroHeight: 3.6, seed: 7, wind: [0.9, 0.4], box: { w: 40, d: 34, h: 9 } });
life.fallers({ count: 10, cut: 'leaf', colors: ['#8aa53f', '#a9b54d', '#d9a23a'], size: [0.38, 0.55], fall: [0.5, 0.8], land: 10 });
const picnic = scenery.snapshot();
const fruit = picnic.filter(p => p.kind === 'melon').map(p => [p.x, p.z]);
life.flyers({ count: 5, colors: ['#f2e6cc', '#e8b84a', '#d97a4a'], size: 0.42, roam: 3.2, height: [0.9, 2.0], anchors: fruit });
life.cloudShadows({ count: 3, size: [16, 26], alpha: 0.1, speed: 0.4, color: '#2a1a10' });
const burst = life.bursts({ capacity: 96, colors: ['#f2e6cc', '#c8463a', '#e3b12f', '#f7efe0'], size: [0.08, 0.14] });

// ants: little flat cut-outs marching round a loop between a sandwich plate
const ants = [];
{
  const antPts = [[0, 0.62], [0.16, 0.46], [0.12, 0.3], [0.2, 0.12], [0.12, -0.1], [0.2, -0.4], [0, -0.62], [-0.2, -0.4], [-0.12, -0.1], [-0.2, 0.12], [-0.12, 0.3], [-0.16, 0.46]];
  const legs = [[0.5, 0.25], [0.55, -0.05], [0.5, -0.3]];
  const antDraw = P2.fromDrawing((g) => { g.translate(0, 0.72); P2.draw2.ell(g, 0, 0.4, 0.14, 0.15); P2.draw2.ell(g, 0, 0.1, 0.12, 0.16); P2.draw2.ell(g, 0, -0.32, 0.2, 0.28); g.lineWidth = 0.08; for (const [lx, ly] of legs) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(0, 0.1); g.lineTo(s * lx, ly); g.strokeStyle = '#000'; g.stroke(); } }, { w: 1.4, h: 1.5, name: 'ant' });
  void antPts;
  const ant = makeCard(antDraw, { paint: (P) => { P.fill('#3a2418'); P.felt(0.3); }, paper: H.paper, thickness: 0.05, edgeWidth: 0.03, pxPerUnit: 48, seed: 990, back: false, folds: [], contact: null });
  const { x: ax, z: az } = picnic.find(p => p.kind === 'plate');
  for (let i = 0; i < 18; i++) {
    const m = new T3.Mesh(ant.geometry, ant.material); m.castShadow = true; m.scale.setScalar(0.75);
    const holder = new T3.Group(); holder.add(m); m.rotation.x = -Math.PI / 2; m.position.y = 0.06;
    H.scene.add(holder); ants.push({ holder, ph: i / 18 + (i % 3) * 0.01, ax, az });
  }
}
function updateAnts(t) {
  for (const a of ants) {
    const u = (a.ph + t * 0.012) % 1, ang = u * Math.PI * 2, rx = 5.5, rz = 3.2;
    const x = a.ax + Math.cos(ang) * rx + Math.sin(ang * 5 + a.ph * 40) * 0.25, z = a.az + Math.sin(ang) * rz;
    const tx = -Math.sin(ang) * rx, tz = Math.cos(ang) * rz;
    a.holder.position.set(x, Math.abs(Math.sin(t * 14 + a.ph * 50)) * 0.03, z); a.holder.rotation.y = Math.atan2(tx, tz) + Math.PI;
  }
}

// ---- the camera: an opening overview of the whole table, then a chase lens on the player --------------------------
const WIDE = { t: new T3.Vector3(-6, 0, 0), dist: 422, pitch: 56 };
const CHASE = { dist: 66, pitch: 50 }, FINISH = { dist: 110, pitch: 54 };
// Leave the gate to the left of the results sheet while the other cars finish.
const finishTarget = new T3.Vector3(START.x + 21, 1, START.z + 2);
const camT = new T3.Vector3(), camGoal = new T3.Vector3(), focus = new T3.Vector3();
let camInit = false, lookAt = null, finK = 0;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
H.setCameraController((time, dt, ctx) => {
  const p = game.state.player;
  const lead = Math.min(1, Math.hypot(p.vx, p.vz) / game.P.vmax);
  camGoal.set(p.x + p.vx * 0.36 + Math.sin(p.h) * 2 * lead, 1, p.z + p.vz * 0.36 + Math.cos(p.h) * 2 * lead);
  if (!camInit || dt === 0) { camT.copy(camGoal); camInit = true; } else camT.lerp(camGoal, 1 - Math.exp(-dt * 4.2));
  const k = lookAt ? 0 : 1 - sm(1.2, 4.6, time);   // the opening overview eases into the chase lens
  const e = k * k * (3 - 2 * k);
  finK += ((game.state.phase === 'finished' ? 1 : 0) - finK) * (1 - Math.exp(-dt * 1.2));   // after the flag the lens backs off
  const cd = CHASE.dist + (FINISH.dist - CHASE.dist) * finK, cp = CHASE.pitch + (FINISH.pitch - CHASE.pitch) * finK;
  // frame.wide = 0.9 on the 16:10 desktop. Extra-wide phones still need room for the north and south verges.
  const overviewDist = Math.max(386, WIDE.dist * 0.9 / ctx.frame.wide);
  const dist = lookAt ? lookAt.dist : cd + (overviewDist - cd) * e, pitch = (cp + (WIDE.pitch - cp) * e) * Math.PI / 180;
  if (lookAt) ctx.target.copy(lookAt.t);
  else ctx.target.copy(camT).lerp(finishTarget, finK).lerp(WIDE.t, e);
  ctx.camera.position.set(ctx.target.x, ctx.target.y + Math.sin(pitch) * dist, ctx.target.z + Math.cos(pitch) * dist);
  const far = Math.max(600, Math.ceil(dist + 200));
  if (ctx.camera.far !== far) { ctx.camera.far = far; ctx.camera.updateProjectionMatrix(); }
  ctx.camera.lookAt(ctx.target);
  focus.set(p.x, 1.0, p.z).lerp(ctx.target, lookAt ? 1 : e);
  ctx.setFocus(focus.x, focus.y, focus.z);
  const shadow = ctx.lights.key.shadow.camera;
  const extent = 64 + Math.round(e * 80);
  if (shadow.right !== extent) {
    shadow.left = shadow.bottom = -extent;
    shadow.right = shadow.top = extent;
    shadow.updateProjectionMatrix();
  }
  if (ctx.target.distanceTo(ctx.shadowAt) > 2) { ctx.shadowAt.copy(ctx.target); ctx.fitShadow(ctx.lights, ctx.shadowAt); }
});

// ---- input --------------------------------------------------------------------------------------------------------
const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space']);
let muted = false;
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || mobile?.paused || e.target instanceof HTMLSelectElement) return;
  if ((e.code === 'KeyE' || e.code === 'Enter') && !(e.code === 'Enter' && e.target.closest?.('button, a'))) {
    e.preventDefault();
    if (!e.repeat) usePlayerItem();
    return;
  }
  if (GAME_KEYS.has(e.code)) { mobile?.input.useKeyboard(); game.state.keys.add(e.code); e.preventDefault(); }
  if ((e.code === 'KeyR' || e.code === 'KeyH') && !e.repeat) restartRace();
  if (e.code === 'KeyM') muted = !muted;
  const d = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Numpad1: 0, Numpad2: 1, Numpad3: 2, Numpad4: 3 }[e.code];
  if (d !== undefined) selectCar(ORDER[d]);
});
addEventListener('keyup', (e) => game.state.keys.delete(e.code));
addEventListener('blur', () => game.state.keys.clear());
function usePlayerItem() {
  if (game.state.phase === 'race' && !game.state.autopilot) game.items?.use(game.state.player);
}
function restartRace() { lookAt = null; window.__papercraft.restart(); window.__papercraft.resume?.(); }
function selectCar(k) {
  const ph = game.state.phase;
  if (ph === 'finished') { assign(k); restartRace(); return; }
  if (ph === 'intro') { assign(k); const t = game.state.time; game.reset(); game.state.time = t; }
}

// ---- the step: race, visuals, countdown -----------------------------------------------------------------------------
let shown = [false, false, false, false], folded = false;
H.onRestart(() => {
  scenery.reset(); lookAt = null;
  mobile?.reset(); game.reset(); skidI = 0; skids.count = 0; camInit = false; finK = 0; shown = [false, false, false, false]; folded = false;
  for (const h of countCards) h.reset(0);
  life.reset(H.target);
});
const lastSkid = new Map();
H.onStep((t, dt) => {
  if (mobile?.input.takeItem()) usePlayerItem();
  game.step(dt);
  if (game.state.phase === 'race') scenery.update(game.state.player.x, game.state.player.z);
  mobile?.draw(game.state);
  drawItems?.(t);
  // countdown cards flap up one by one, then fold away
  for (let i = 0; i < 4; i++) if (!shown[i] && game.state.time >= T_COUNT + i) { shown[i] = true; countCards[i].set(1, 0); H.recordFlap({ size: 0.6, up: true, pan: 0.3 }); }
  if (!folded && game.state.time >= T_GO + 2.2) { folded = true; countCards.forEach((h, i) => h.set(0, i * 0.12)); }
  for (const h of countCards) h.update(dt);
  for (const c of game.cars) {
    const m = models[c.key], vf = c.vx * Math.sin(c.h) + c.vz * Math.cos(c.h);
    m.root.position.set(c.x, 0, c.z); m.root.rotation.y = c.h + (c.spin > 0 ? Math.PI * 2 * c.spin / c.spinDuration : 0);
    const roll = Math.max(-0.07, Math.min(0.07, -c.yawRate * vf * 0.0016 + c.slip * 0.006));
    m.body.rotation.z += (roll - m.body.rotation.z) * (1 - Math.exp(-dt * 8));
    const pitch = (c.throttle ? -0.018 : 0) + (game.state.keys.has('ArrowDown') && c === game.state.player ? 0.025 : 0);
    m.body.rotation.x += (pitch - m.body.rotation.x) * (1 - Math.exp(-dt * 6));
    for (const w of m.wheels) w.rotation.x += vf * dt / m.design.wheel;
    for (const s of m.steer) s.rotation.y = c.steer * 0.42;
    // pencil skid marks from the rear wheels while sliding
    const sp = Math.hypot(c.vx, c.vz);
    if (Math.abs(c.slip) > 3.0 && sp > 7) {
      const last = lastSkid.get(c) || [0, 0];
      if (Math.hypot(c.x - last[0], c.z - last[1]) > 0.45) {
        lastSkid.set(c, [c.x, c.z]);
        const D = m.design, wx = (D.track || D.W / 2 + 0.08), za = -D.axle;
        for (const s of [-1, 1]) skid(c.x + Math.cos(c.h) * s * wx + Math.sin(c.h) * za, c.z - Math.sin(c.h) * s * wx + Math.cos(c.h) * za, c.h);
      }
    }
  }
  updateAnts(t);
  life.update(dt, H.target);
  hud.update(game, game.state.phase === 'intro' && game.state.time < 1.5);
});

const hud = createHUD(itemsEnabled, !!mobile);
const drawItems = game.items && itemArt(H, game);
H.paused = () => mobile?.paused;
H.start();
{ const rec = H.recordFlap; H.recordFlap = (ev) => { if (!muted) rec(ev); }; }

// ---- the debug / test hook -----------------------------------------------------------------------------------------
window.__game = {
  get state() { const s = game.state, p = s.player; return { phase: s.phase, time: +s.time.toFixed(2), raceTime: +s.raceTime.toFixed(2), car: p.key, lap: p.lap, cp: p.cp, laps: p.laps.map((v) => +v.toFixed(2)), best: p.best, finished: p.finished, position: game.positions().indexOf(p) + 1, x: +p.x.toFixed(2), z: +p.z.toFixed(2), speed: +Math.hypot(p.vx, p.vz).toFixed(2), slip: +p.slip.toFixed(2), autopilot: s.autopilot }; },
  cars: () => game.cars.map((c) => ({ key: c.key, lap: c.lap, cp: c.cp, laps: c.laps.map((v) => +v.toFixed(2)), finished: c.finished, x: +c.x.toFixed(1), z: +c.z.toFixed(1) })),
  setAutopilot(on = true) { game.state.autopilot = !!on; },
  key(code, down = true) { if (down) game.state.keys.add(code); else game.state.keys.delete(code); },
  keys() { return [...game.state.keys]; },
  /** put the player at a fraction of the lap (0 = the start line), lat units right of the centre line, speed along */
  teleport(frac, lat = 0, speed = 0) {
    const p = game.state.player, s = START_DISTANCE + frac * track.L, q = track.at(s);
    p.x = q.x + q.nx * lat; p.z = q.z + q.nz * lat; p.h = Math.atan2(q.tx, q.tz); p.vx = q.tx * speed; p.vz = q.tz * speed; p.idx = q.i;
    const rel = ((q.i - game.iStart) % track.N + track.N) % track.N; p.prevRel = rel; p.cp = game.cps.filter((c) => rel > c).length; camInit = false;
  },
  giveItem(id) {
    if (game.items && Object.hasOwn(ITEMS, id)) game.state.player.item = id;
  },
  get loadout() {
    const { item, spin, shield, boost, steer } = game.state.player;
    return { item, spin, shield, boost, steer };
  },
  suggest: () => game.suggest(),
  selectCar, restart: restartRace,
  look(x, z, dist = 20, y = 1) { lookAt = { t: new T3.Vector3(x, y, z), dist }; },
  lookOff() { lookAt = null; },
  popups: () => scenery.snapshot(),
  track: { L: track.L, N: track.N, atFraction: f => track.at(START_DISTANCE + f * track.L) }, LAPS, T_GO,
};
