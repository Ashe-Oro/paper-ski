// Paper Ski: the hero. A folded cardstock skier (faceted body, helmet, scarf strip, paper skis and poles), a cut-paper
// snow-spray fan (three layers of shards, sized by edge angle x speed) that hinges up from the outside ski while carving,
// two continuous cut-paper ribbons carved into the snow, a landing shockwave ring, the spin / crossed-ski air trick,
// and paper bits (spray flecks, landing confetti).
import * as THREE from 'three';
import { paperMaterial } from './papercraft/lib/paperkit-3d.js';
import { SLOPE } from './game/course.js';
import { PHYS } from './game/physics.js';
import { bailPose } from './game/bail.js';

const SLOPE_A = Math.atan(SLOPE);
const C = { jacket: '#3f6fc4', pants: '#2e3f73', helmet: '#efe6d2', goggles: '#3a3340', scarf: '#d6453a', mitt: '#4a4650', boot: '#3a3340', ski: '#d6453a', pole: '#b98d54' };
const UP = new THREE.Vector3(0, 1, 0);
export const SCALE = 1.3;   // a chunky toy hero: reads at chase distance
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * The skier's printed cards, drawn in code. Every one is a small canvas with the paper sheet multiplied over it.
 * sweater: wraps the four panels of the torso (side, front, side, back): a knitted yoke, snowflake band and hem, and
 * a race bib with the run's number on the chest and on the back (the back is what the chase camera sees).
 * sleeve / leg / ski: one panel each (it repeats on every face of the folded box): score lines where the card folds
 * at the elbow and knee, a pale lip down both cut edges, cuffs, a side stripe.
 */
function skierPrints(paper, bib = '1') {
  const sheetOver = (g, w, h) => { try { g.globalCompositeOperation = 'multiply'; g.fillStyle = g.createPattern(paper.sheet, 'repeat'); g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over'; } catch { /* plain inks */ } };
  const tex = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); draw(g, w, h); sheetOver(g, w, h);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
  };
  const crease = (g, y, w, k = 1) => { g.fillStyle = `rgba(14,20,60,${0.34 * k})`; g.fillRect(0, y, w, 3); g.fillStyle = `rgba(255,255,255,${0.3 * k})`; g.fillRect(0, y + 3, w, 2); };
  const lips = (g, w, h, k = 1) => { g.fillStyle = `rgba(255,255,255,${0.26 * k})`; g.fillRect(0, 0, 4, h); g.fillStyle = `rgba(14,20,60,${0.26 * k})`; g.fillRect(w - 4, 0, 4, h); };
  const zig = (g, y, w, amp, step, ink, lw) => { g.strokeStyle = ink; g.lineWidth = lw; g.lineJoin = 'miter'; g.beginPath(); for (let x = 0, i = 0; x <= w + step; x += step, i++) g[i ? 'lineTo' : 'moveTo'](x, y + (i % 2 ? -amp : amp)); g.stroke(); };
  const flake = (g, cx, cy, r, ink) => { g.strokeStyle = ink; g.lineWidth = r * 0.3; g.lineCap = 'butt'; for (let k = 0; k < 3; k++) { const a = (k * Math.PI) / 3; g.beginPath(); g.moveTo(cx - Math.cos(a) * r, cy - Math.sin(a) * r); g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); g.stroke(); } g.fillStyle = ink; g.fillRect(cx - r * 0.24, cy - r * 0.24, r * 0.48, r * 0.48); };
  const CREAM = '#f6ecd2', RED = '#d6453a', NAVY = '#233a80', BLUE = '#3f6fc4';
  const sweater = tex(512, 256, (g, W, H) => {
    g.fillStyle = BLUE; g.fillRect(0, 0, W, H);
    // the yoke: navy with a cream zigzag and a row of red diamonds
    g.fillStyle = NAVY; g.fillRect(0, 0, W, 58);
    zig(g, 46, W, 7, 16, CREAM, 5);
    g.fillStyle = RED; for (let x = 8; x < W; x += 32) { g.beginPath(); g.moveTo(x, 20); g.lineTo(x + 9, 9); g.lineTo(x + 18, 20); g.lineTo(x + 9, 31); g.fill(); }
    g.fillStyle = CREAM; g.fillRect(0, 58, W, 5);
    // the snowflake band
    for (let x = 16; x < W; x += 32) flake(g, x, 92, 11, CREAM);
    g.fillStyle = RED; g.fillRect(0, 114, W, 6); g.fillStyle = CREAM; g.fillRect(0, 124, W, 3);
    // the hem: navy rib with cream ticks
    g.fillStyle = NAVY; g.fillRect(0, 206, W, 50); zig(g, 222, W, 6, 16, CREAM, 4);
    g.fillStyle = CREAM; for (let x = 4; x < W; x += 16) g.fillRect(x, 238, 6, 14);
    // the fold across the middle of the torso, and the lip down each of the four corners
    crease(g, 150, W, 0.8);
    for (let k = 0; k < 4; k++) { g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(k * 128, 0, 4, H); g.fillStyle = 'rgba(14,20,60,0.24)'; g.fillRect(k * 128 + 124, 0, 4, H); }
    // the race bib, front (panel 2) and back (panel 4): a cream card pinned on, red band, the number
    for (const x0 of [128, 384]) {
      g.fillStyle = 'rgba(14,20,60,0.35)'; g.fillRect(x0 + 17, 70, 100, 124);
      g.fillStyle = CREAM; g.fillRect(x0 + 13, 64, 102, 126);
      g.fillStyle = RED; g.fillRect(x0 + 13, 64, 102, 20); g.fillRect(x0 + 13, 180, 102, 10);
      g.fillStyle = CREAM; g.font = '900 13px "Arial Black", Impact, "DejaVu Sans", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('PAPER SKI', x0 + 64, 75);
      g.fillStyle = '#2b2740'; g.font = `900 ${bib.length > 1 ? 74 : 92}px "Arial Black", Impact, "DejaVu Sans", sans-serif`; g.fillText(bib, x0 + 64, 136);
      g.fillStyle = '#b98d54'; for (const [px, py] of [[20, 70], [108, 70], [20, 184], [108, 184]]) { g.beginPath(); g.arc(x0 + px, py, 3.2, 0, 7); g.fill(); }   // the pins
    }
  });
  const sleeve = tex(64, 128, (g, W, H) => {
    g.fillStyle = BLUE; g.fillRect(0, 0, W, H);
    g.fillStyle = NAVY; g.fillRect(0, 0, W, 30); g.fillStyle = CREAM; g.fillRect(0, 30, W, 5); zig(g, 16, W, 5, 16, CREAM, 4);   // the cuff (the hand end)
    g.fillStyle = RED; g.fillRect(0, 44, W, 6);
    crease(g, 78, W); lips(g, W, H);
  });
  const leg = tex(64, 128, (g, W, H) => {
    g.fillStyle = '#2e3f73'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#4a61a8'; g.fillRect(26, 0, 12, H);                                     // a pale stripe down the leg
    crease(g, 44, W); crease(g, 88, W, 0.7); lips(g, W, H);
    g.fillStyle = RED; g.fillRect(0, H - 16, W, 16); g.fillStyle = CREAM; g.fillRect(0, H - 20, W, 4);   // the cuff over the boot
  });
  const ski = tex(32, 256, (g, W, H) => {
    g.fillStyle = RED; g.fillRect(0, 0, W, H);
    g.fillStyle = CREAM; g.fillRect(0, 14, W, 12); g.fillRect(0, 34, W, 5); g.fillRect(0, H - 30, W, 12);
    g.fillStyle = '#8f1f18'; g.fillRect(13, 46, 6, H - 84);
    g.fillStyle = CREAM; for (let y = 70; y < H - 60; y += 44) { g.beginPath(); g.moveTo(4, y + 14); g.lineTo(16, y); g.lineTo(28, y + 14); g.lineTo(28, y + 22); g.lineTo(16, y + 8); g.lineTo(4, y + 22); g.fill(); }
    lips(g, W, H, 0.8);
  });
  return { sweater, sleeve, leg, ski };
}

export function buildSkier({ scene, paper, bib = '1' }) {
  const mat = (color, flat = true) => { const m = paperMaterial({ color, map: paper.map, normalMap: paper.normalMap, normalScale: 0.6 }); m.flatShading = flat; return m; };
  const prints = skierPrints(paper, String(bib));
  /** A printed card: the print is the colour (white stock under it), the sheet's tooth is the relief. */
  const printed = (map, flat = true) => { const m = paperMaterial({ color: '#ffffff', map, normalMap: paper.normalMap, normalScale: 0.6 }); m.flatShading = flat; return m; };
  const root = new THREE.Group(), tumble = new THREE.Group(), lean = new THREE.Group();
  const flipPivot = new THREE.Group();
  root.add(tumble); tumble.add(flipPivot); flipPivot.add(lean);
  flipPivot.position.y = 0.64; lean.position.y = -flipPivot.position.y;
  scene.add(root); root.scale.setScalar(SCALE); root.userData.noOcclude = true;
  const add = (geo, m, parent = lean) => { const mesh = new THREE.Mesh(geo, m); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  const unitBox = (w, d) => { const g = new THREE.BoxGeometry(w, 1, d); g.translate(0, 0.5, 0); return g; };
  const _d = new THREE.Vector3();
  /** Stretch a unit segment (y from 0 to 1) from a to b. */
  const seg = (mesh, a, b) => { _d.subVectors(b, a); const L = _d.length(); mesh.position.copy(a); mesh.quaternion.setFromUnitVectors(UP, _d.divideScalar(L || 1)); mesh.scale.y = L; };

  // skis: thin red card with a folded-up tip, printed with cream bands and chevrons
  const skiMat = printed(prints.ski), tipMat = mat('#f6ecd2');
  const skis = [-1, 1].map((s) => {
    const g = new THREE.Group(); lean.add(g);
    const blade = add(new THREE.BoxGeometry(0.125, 0.03, 1.55), skiMat, g); blade.position.set(0, 0.015, -0.08);
    const tip = add(new THREE.BoxGeometry(0.125, 0.03, 0.26), tipMat, g); tip.position.set(0, 0.06, -0.96); tip.rotation.x = 0.42;
    const boot = add(new THREE.BoxGeometry(0.13, 0.14, 0.3), mat(C.boot), g); boot.position.set(0, 0.1, 0.02);
    g.position.x = s * 0.17;
    return g;
  });
  const pants = printed(prints.leg), jacket = printed(prints.sweater), sleeves = printed(prints.sleeve);
  const shins = [0, 1].map(() => add(unitBox(0.19, 0.2), pants)), thighs = [0, 1].map(() => add(unitBox(0.22, 0.24), pants));
  const torsoGeo = new THREE.CylinderGeometry(0.27, 0.2, 1, 4, 1); torsoGeo.rotateY(Math.PI / 4); torsoGeo.scale(1.38, 1, 0.9); torsoGeo.translate(0, 0.5, 0);
  const torso = add(torsoGeo, jacket);
  const head = add(new THREE.IcosahedronGeometry(0.235, 0), mat(C.helmet));
  // goggles: a dark frame with an amber lens card on the face, and the strap round the back of the helmet (a folded
  // band with a red tab: the part the chase camera sees), plus a red paper crest over the top
  const goggles = add(new THREE.BoxGeometry(0.33, 0.14, 0.1), mat(C.goggles), head); goggles.position.set(0, 0.02, -0.165);
  const lens = add(new THREE.BoxGeometry(0.27, 0.09, 0.02), mat('#f29a2e'), head); lens.position.set(0, 0.02, -0.222);
  const glint = add(new THREE.BoxGeometry(0.07, 0.03, 0.005), mat('#fff3c4'), head); glint.position.set(-0.07, 0.04, -0.235);
  const strap = add(new THREE.CylinderGeometry(0.232, 0.24, 0.085, 8, 1, true), (() => { const m = mat(C.goggles); m.side = THREE.DoubleSide; return m; })(), head); strap.position.set(0, 0.02, 0);
  const strapTab = add(new THREE.BoxGeometry(0.12, 0.1, 0.02), mat(C.scarf), head); strapTab.position.set(0, 0.02, 0.238);
  const crest = add(new THREE.BoxGeometry(0.075, 0.035, 0.36), mat(C.scarf), head); crest.position.set(0, 0.215, 0.01);
  const collar = add(new THREE.CylinderGeometry(0.15, 0.17, 0.11, 6), mat(C.scarf));
  const arms = [0, 1].map(() => add(unitBox(0.165, 0.165), sleeves));
  const mitts = [0, 1].map(() => add(new THREE.BoxGeometry(0.17, 0.17, 0.17), mat(C.mitt)));
  const poleMat = mat(C.pole, false);
  const poles = [0, 1].map(() => add(unitBox(0.035, 0.035), poleMat));
  const baskets = [0, 1].map(() => add(new THREE.CylinderGeometry(0.075, 0.075, 0.02, 6), poleMat));
  // scarf tails: two strips hinged at the neck, a second fold halfway
  const scarfMat = mat(C.scarf, false); scarfMat.side = THREE.DoubleSide;
  const tailGeo = new THREE.PlaneGeometry(0.2, 0.42); tailGeo.rotateX(-Math.PI / 2); tailGeo.translate(0, 0, 0.21);
  const scarf = [0, 1].map((i) => {
    const a = new THREE.Group(), b = new THREE.Group();
    add(tailGeo, scarfMat, a); const m2 = add(tailGeo, scarfMat, b); m2.scale.set(0.85, 1, 0.9);
    b.position.z = 0.42; a.add(b); lean.add(a);
    return { a, b, ph: i * 1.7 };
  });

  // the spray fan: three layers of cut paper shards on hinges at the outside ski (big cream ones at the back, white
  // in the middle, small white ones in front), lilac on their undersides. The whole fan grows with edge angle x speed.
  const fan = new THREE.Group(); root.add(fan);
  const fanFront = [new THREE.MeshBasicMaterial({ color: '#f6efe0' }), new THREE.MeshBasicMaterial({ color: '#ffffff' }), new THREE.MeshBasicMaterial({ color: '#fbfbff' })];
  const fanBack = new THREE.MeshBasicMaterial({ color: '#bfc6ee', side: THREE.BackSide });
  const shards = [];
  const LAYERS = [{ n: 4, L: 1.75, w: 0.36, z: 0.34, lift: 1.0 }, { n: 5, L: 1.3, w: 0.29, z: 0.2, lift: 0.86 }, { n: 5, L: 0.85, w: 0.22, z: 0.06, lift: 0.7 }];
  LAYERS.forEach((ly, li) => {
    for (let i = 0; i < ly.n; i++) {
      const u = ly.n > 1 ? i / (ly.n - 1) - 0.5 : 0, L = ly.L * (1 - Math.abs(u) * 0.5) * (0.92 + ((i * 7 + li * 3) % 5) * 0.045), w = ly.w * (0.9 + ((i * 3 + li) % 3) * 0.12);
      const sh = new THREE.Shape([new THREE.Vector2(-w, 0), new THREE.Vector2(w, 0), new THREE.Vector2(w * 0.42, L * 0.62), new THREE.Vector2(w * 0.05, L), new THREE.Vector2(-w * 0.5, L * 0.5)]);
      const geo = new THREE.ShapeGeometry(sh), yawG = new THREE.Group(), pivot = new THREE.Group();
      const m = new THREE.Mesh(geo, fanFront[li]), m2 = new THREE.Mesh(geo, fanBack); m.castShadow = true;
      pivot.add(m, m2); yawG.add(pivot); fan.add(yawG);
      shards.push({ yawG, pivot, i: shards.length, u, ly, p: 0 });
    }
  });
  fan.visible = false;

  // paper bits: spray flecks and confetti
  const N = 280;
  const bitGeo = new THREE.BufferGeometry();
  bitGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.09, 0, 0.05, 0.1, 0, 0.04, 0, 0, -0.11], 3)); bitGeo.computeVertexNormals();
  const bitMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const bits = new THREE.InstancedMesh(bitGeo, bitMat, N); bits.frustumCulled = false; bits.count = N; bits.userData.noOcclude = true;
  bits.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3).fill(1), 3);
  scene.add(bits);
  const bit = Array.from({ length: N }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), ax: new THREE.Vector3(1, 0, 0), spin: 0, a: 0, s: 1, l: 1 }));
  let bitI = 0;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _c = new THREE.Color(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < N; i++) bits.setMatrixAt(i, ZERO);
  /** long: [min, max] stretch along the bit (1 = the plain fleck; 3 and up = a splinter). */
  function emit(pos, { count = 8, colors = ['#ffffff'], speed = [1, 3], up = [1.5, 4], spread = 1, vel = null, size = [0.8, 1.6], long = null, rnd = Math.random } = {}) {
    for (let k = 0; k < count; k++) {
      const b = bit[bitI], i = bitI; bitI = (bitI + 1) % N;
      const a = rnd() * Math.PI * 2, sp = lerp(speed[0], speed[1], rnd());
      b.p.copy(pos); b.v.set(Math.cos(a) * sp * spread, lerp(up[0], up[1], rnd()), Math.sin(a) * sp);
      if (vel) b.v.add(vel);
      b.ax.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(); b.spin = 4 + rnd() * 9; b.a = rnd() * 6; b.life = 0.9 + rnd() * 0.7; b.s = lerp(size[0], size[1], rnd()); b.l = long ? lerp(long[0], long[1], rnd()) : 1;
      bits.setColorAt(i, _c.set(colors[Math.floor(rnd() * colors.length)]));
    }
    bits.instanceColor.needsUpdate = true;
  }
  // A bit of paper is never a giant shard across the lens: nothing is drawn within BIT_NEAR metres of the camera, and
  // further out a fleck never looks bigger than BIT_VIEW of its distance (about 40 px at 720p), however big it was cut.
  // A splinter (long > 1) may be longer: its cap grows with the square root of its stretch (about 85 px at most).
  const BIT_NEAR = 2.6, BIT_VIEW = 0.42, BIT_SPAN = 0.2, BIT_LEN = 0.16;
  const bitStat = { live: 0, nearest: 99, biggest: 0 };
  function updateBits(dt, groundAt, cam = null) {
    bitStat.live = 0; bitStat.nearest = 99; bitStat.biggest = 0;
    for (let i = 0; i < N; i++) {
      const b = bit[i];
      if (b.life <= 0) continue;
      b.life -= dt;
      b.v.y -= 9 * dt; b.v.multiplyScalar(1 - 1.2 * dt); b.p.addScaledVector(b.v, dt); b.a += b.spin * dt;
      const gy = groundAt(b.p.x, -b.p.z) + 0.03;
      if (b.p.y < gy) { b.p.y = gy; b.v.set(0, 0, 0); b.spin = 0; }
      if (b.life <= 0) { bits.setMatrixAt(i, ZERO); continue; }
      const dist = cam ? b.p.distanceTo(cam) : 99;
      if (dist < BIT_NEAR) { bits.setMatrixAt(i, ZERO); continue; }
      const sc = Math.min(b.s, (dist * BIT_VIEW) / Math.sqrt(Math.max(1, b.l)));
      bitStat.live++; bitStat.nearest = Math.min(bitStat.nearest, dist); bitStat.biggest = Math.max(bitStat.biggest, (sc * Math.max(BIT_SPAN, BIT_LEN * b.l)) / dist);
      _q.setFromAxisAngle(b.ax, b.a); _s.set(sc, sc, sc * b.l);
      bits.setMatrixAt(i, _m.compose(b.p, _q, _s));
    }
    bits.instanceMatrix.needsUpdate = true;
  }

  // carved lines on the snow: two continuous ribbons of pale lilac paper, one behind each ski, that curve with the
  // carve and widen as the edges bite. Each is a strip of quads in a ring buffer, with a darker lip along one side.
  function ribbon(color, segs = 400) {
    const pos = new Float32Array(segs * 12), idx = [];
    for (let i = 0; i < segs; i++) { const v = i * 4; idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx); geo.setDrawRange(0, 0);
    const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }); mat.polygonOffset = true; mat.polygonOffsetFactor = -3; mat.polygonOffsetUnits = -3;
    const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.userData.noOcclude = true; scene.add(mesh);
    const prev = new Float32Array(6); let have = false, n = 0;
    return {
      /** Add the next cross-section (left and right edge points); a break starts a new strip. */
      add(lx, ly, lz, rx, ry, rz) {
        if (have) { const o = (n % segs) * 12; pos.set(prev, o); pos[o + 6] = lx; pos[o + 7] = ly; pos[o + 8] = lz; pos[o + 9] = rx; pos[o + 10] = ry; pos[o + 11] = rz; n++; geo.attributes.position.needsUpdate = true; geo.setDrawRange(0, Math.min(n, segs) * 6); }
        prev[0] = lx; prev[1] = ly; prev[2] = lz; prev[3] = rx; prev[4] = ry; prev[5] = rz; have = true;
      },
      lift() { have = false; },
      reset() { have = false; n = 0; geo.setDrawRange(0, 0); },
    };
  }
  const tracks = [-1, 1].map(() => ({ main: ribbon('#ddd9ef'), lip: ribbon('#c2badc') }));
  let lastTrD = -1e9, lastTrX = 0, trackDown = false;
  function trail(x, d, heading, wide, groundAt, extra) {
    const ch = Math.cos(heading), sh = Math.sin(heading);
    tracks.forEach((t, i) => {
      const sd = i ? 1 : -1, cx = x + sd * 0.19 * SCALE * ch, cd = d - sd * 0.19 * SCALE * sh, hw = 0.085 * wide;
      const pt = (off) => { const px = cx + off * ch, pd = cd - off * sh; return [px, groundAt(px, pd) + extra + 0.045, -pd]; };
      const a = pt(-hw), b = pt(hw), c = pt(hw + 0.05 + hw * 0.35);
      t.main.add(a[0], a[1], a[2], b[0], b[1], b[2]); t.lip.add(b[0], b[1] + 0.004, b[2], c[0], c[1] + 0.004, c[2]);
    });
  }
  const liftTracks = () => { for (const t of tracks) { t.main.lift(); t.lip.lift(); } trackDown = false; };

  // the landing shockwave: a ring of paper shards hinged on the snow that flips up outward and slaps back down
  const RING = 22, rings = [];
  {
    const DASH = 14, dashGeo = new THREE.BufferGeometry();
    // one arc piece, flat (x across the arc, z outward): a fat trapezoid with a cut corner
    dashGeo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.42, 0, -1, -0.5, 0, 0, 0.42, 0, -1, -0.36, 0, -1], 3)); dashGeo.computeVertexNormals();
    const dashMats = ['#7f8fe6', '#aab6f4'].map((c) => { const m = new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }); m.polygonOffset = true; m.polygonOffsetFactor = -4; m.polygonOffsetUnits = -4; return m; });
    const sh = new THREE.Shape([new THREE.Vector2(-0.34, 0), new THREE.Vector2(0.34, 0), new THREE.Vector2(0.1, 1.15), new THREE.Vector2(-0.14, 0.7)]);
    const geo = new THREE.ShapeGeometry(sh), fronts = [new THREE.MeshBasicMaterial({ color: '#ffffff' }), new THREE.MeshBasicMaterial({ color: '#e9ecfb' }), new THREE.MeshBasicMaterial({ color: '#f6efe0' })], back = new THREE.MeshBasicMaterial({ color: '#b7bfee', side: THREE.BackSide });
    for (let k = 0; k < 4; k++) {
      const g = new THREE.Group(); g.visible = false; g.rotation.x = -SLOPE_A; g.userData.noOcclude = true; scene.add(g);
      const parts = [];
      for (let i = 0; i < RING; i++) {
        const yawG = new THREE.Group(), pivot = new THREE.Group(); yawG.rotation.y = (i / RING) * Math.PI * 2 + (i % 2) * 0.12;
        const m = new THREE.Mesh(geo, fronts[i % 3]), m2 = new THREE.Mesh(geo, back); m.castShadow = true; m.scale.setScalar(0.7 + (i % 3) * 0.2); m2.scale.copy(m.scale);
        pivot.add(m, m2); yawG.add(pivot); g.add(yawG); parts.push({ yawG, pivot, i });
      }
      // the ground ring: bold arcs of lilac and blue card lying flat on the snow that race outward and are gone (two
      // bands, the outer one darker; each arc is its own piece laid on the slope under it)
      const dashes = [];
      for (let i = 0; i < DASH; i++) for (const band of [0, 1]) {
        const m = new THREE.Mesh(dashGeo, dashMats[band]); m.userData.noOcclude = true; m.visible = false; scene.add(m);
        dashes.push({ m, a: (i / DASH) * Math.PI * 2 + band * 0.11, band, i });
      }
      rings.push({ g, parts, dashes, t: 9, power: 1, live: false });
    }
  }
  let ringI = 0;
  /** A landing: pos on the snow, power 0.5 (a hop) .. 2.5 (a huge slam); delay = seconds before this ring starts. */
  function shock(pos, power = 1, delay = 0) {
    const r = rings[ringI++ % rings.length]; r.t = -delay; r.power = power; r.g.position.copy(pos); r.g.position.y += 0.05; r.g.visible = delay <= 0; r.live = true; r.g.scale.setScalar(0.8 + Math.min(2.5, power) * 0.2);
    r.x = pos.x; r.d = -pos.z;
  }
  /** How far out the ground ring of a landing reaches (metres): a hop ~3, the biggest slam ~9. The check script reads it. */
  const ringReach = (power) => 1.6 + Math.min(2.5, power) * 3.0;
  const _de = new THREE.Euler(0, 0, 0, 'XYZ');   // turned to point outward first, then laid back on the slope
  const RING_NEAR = 3.6, RING_FULL = 9, RING_STAND = [5, 10], _rp = new THREE.Vector3();   // a shard of the landing ring is never stood up this close to the lens, and is full size only from RING_FULL metres out
  function updateRings(dt, groundAt, cam = null) {
    for (const r of rings) {
      if (!r.live) { continue; }
      r.t += dt;
      if (r.t < 0) continue;
      const T = 0.62 + 0.08 * r.power, u = r.t / T;
      r.g.visible = u < 1;
      // the ground ring: out fast, then each arc narrows to nothing (no fade: it is card)
      const reach = ringReach(r.power), rr = 0.5 + (1 - Math.exp(-u * 3.4)) * reach / 0.966, thick = (0.55 + 0.3 * r.power) * Math.max(0, 1 - u * u), arc = (2 * Math.PI * rr) / (r.dashes.length / 2) * 0.8;
      for (const q of r.dashes) {
        const on = u < 1 && thick > 0.02, rad = rr * (q.band ? 0.8 : 1);
        q.m.visible = on;
        if (!on) continue;
        const x = r.x + Math.sin(q.a) * rad, d = r.d + Math.cos(q.a) * rad;
        q.m.position.set(x, groundAt(x, d) + 0.07, -d); _de.set(-SLOPE_A, -q.a, 0); q.m.quaternion.setFromEuler(_de);
        q.m.scale.set(arc * (q.band ? 0.62 : 1), 1, thick * (q.band ? 0.6 : 1));
      }
      if (u >= 1) { r.live = false; continue; }
      const rad = 0.7 + (1 - Math.exp(-u * 3.2)) * (1.6 + r.power * 2.1), up = Math.sin(Math.PI * Math.min(1, u * 1.08)) ** 0.8 * (0.95 + 0.25 * r.power);
      for (const p of r.parts) {
        const stagger = Math.max(0, Math.min(1, up * (0.85 + (p.i % 4) * 0.07)));
        p.pivot.position.set(0, 0, -rad * (0.9 + (p.i % 3) * 0.1));
        // the skier races on through the ring and the lens follows, so the pieces it passes beside are never stood up
        // near the lens: inside RING_STAND metres they stay lying on the snow (flat shards racing out, not spikes
        // across the foot of the frame), and nearer than RING_NEAR they are not drawn at all
        let stand = 1;
        if (cam) {
          if (p.i === 0) r.g.updateMatrixWorld(true); else p.yawG.updateMatrixWorld(true);
          const dist = p.pivot.getWorldPosition(_rp).distanceTo(cam);
          p.pivot.visible = dist > RING_NEAR; p.pivot.scale.setScalar(Math.min(1, Math.max(0.2, (dist - 2.4) / (RING_FULL - 2.4))));
          stand = Math.min(1, Math.max(0, (dist - RING_STAND[0]) / (RING_STAND[1] - RING_STAND[0])));
        }
        p.pivot.rotation.x = -Math.PI / 2 + stagger * 1.15 * stand;   // lying flat, pointing out; lifts toward upright
      }
    }
  }

  const pose = { tuck: 0, brake: 0, air: 0, crash: 0, carve: 0, bob: 0, trick: 0, spin: 0, edge: 0, fan: 0, mute: 0, tail: 0 };
  const P = { hip: new THREE.Vector3(), neck: new THREE.Vector3(), a: new THREE.Vector3(), b: new THREE.Vector3(), k: new THREE.Vector3(), hand: new THREE.Vector3(), tip: new THREE.Vector3() };
  const worldPos = new THREE.Vector3();
  let sprayT = 0, grindBits = 0, slideAngle = 0, railHop = 0, bailNow = null;
  const sparks = ['#ffbf32', '#ffdf85', '#f27539', '#fff9da'];
  const woodChips = ['#b86c3b', '#f5bd72', '#fff3cd', '#f5f2fc'];

  /** s: the physics skier; y: world height of the snow under the skis (ramps and moguls included). */
  function update(dt, time, s, y, phase, groundAt, rnd = Math.random, cam = null) {
    const k = (rate) => 1 - Math.exp(-dt * rate);
    const crashed = s.crashT > 0, idle = phase === 'title' || phase === 'countdown';
    pose.tuck += ((s.airborne ? 0 : Math.max(Number(s.tuck), s.jumpCharge || 0)) - pose.tuck) * k(9);
    pose.brake += ((s.brake && !s.airborne ? 1 : 0) - pose.brake) * k(9);
    pose.air += ((s.airborne || crashed ? 1 : 0) - pose.air) * k(10);
    pose.crash += ((crashed ? 1 : 0) - pose.crash) * k(12);
    const carve = Math.min(1, Math.abs(s.heading) / 0.5) * Math.min(1, s.speed / 9) * (s.airborne ? 0 : 1);
    pose.carve += (carve - pose.carve) * k(8);
    // trick air (off a ramp or a popped mogul): knees up, skis crossed; the spin is the player's (hold Left / Right)
    pose.trick += ((s.airborne && !crashed && (Math.abs(s.spinA) > 0.1 || s.flipActive || s.grab) ? 1 : 0) - pose.trick) * k(s.airborne ? 9 : 16);
    // grabs: Up = mute (knees up, tips up, the front hand on a ski), Down = tail (arched back, tails up, the back hand on a tail)
    pose.mute += ((s.airborne && !crashed && s.grab === 'mute' ? 1 : 0) - pose.mute) * k(13);
    pose.tail += ((s.airborne && !crashed && s.grab === 'tail' ? 1 : 0) - pose.tail) * k(13);
    if (s.airborne && !crashed) pose.spin = s.spinA;
    else { const turn = Math.PI * 2; pose.spin -= Math.round(pose.spin / turn) * turn; pose.spin *= Math.exp(-dt * 16); }
    worldPos.set(s.x, y + s.air, -s.d);
    root.position.copy(worldPos);
    root.rotation.set(-SLOPE_A * (s.airborne ? 0.4 : 1), -s.heading, 0, 'YXZ');
    // The bail (game/bail.js): the whole crash time is one visible fall. The body cartwheels head over heels about
    // its middle and bounces down the hill, lies sprawled face down on the snow with skis and poles thrown wide, then
    // gets back up onto the skis. Nothing here is hidden behind the hit: the skier does not ski on through a crash.
    const bail = bailNow = crashed ? bailPose(1 - s.crashT / PHYS.crashTime, s.crashSide || 1) : null;
    const splay = bail ? bail.splay : 0;
    tumble.rotation.x = 0.16 * pose.mute - 0.42 * pose.tail;
    // Active grinding: across the rail (a boardslide, a log slide) the skis swing a quarter turn to the side pressed.
    slideAngle += ((s.rail && s.railStance ? 1.32 * (s.railFace || 1) : 0) - slideAngle) * k(18);
    railHop = Math.max(0, railHop - dt * 4.5);
    tumble.rotation.y = -pose.spin + slideAngle;
    flipPivot.rotation.x = bail ? bail.pitch : s.airborne ? -s.flipA : 0;
    tumble.rotation.z = bail ? bail.roll : Math.sin(pose.spin) * 0.22 * pose.trick;   // a little off-axis: it reads as a thrown spin, not a turntable
    // the body turns about its middle (0.64 m up): lower it as it goes flat so a sprawled skier lies ON the snow
    tumble.position.y = bail ? flipPivot.position.y * (Math.abs(Math.cos(bail.pitch)) - 1) + bail.lift : Math.sin(Math.PI * railHop) * 0.16;
    lean.rotation.z = -s.heading * 0.78 * (s.airborne ? 0.4 : 1) + (idle ? Math.sin(time * 1.4) * 0.015 : 0);
    const { tuck, brake, air, trick, mute, tail } = pose, grabK = Math.max(mute, tail);
    const breathe = idle ? Math.sin(time * 2.1) * 0.012 : 0;
    const H = 0.7 - 0.2 * tuck - 0.08 * brake - 0.2 * air - 0.1 * trick - 0.07 * mute - (s.rail ? 0.09 : 0) + breathe + Math.sin(time * 9) * 0.006 * Math.min(1, s.speed / 12);
    const pitch = 0.42 + 0.78 * tuck + 0.1 * brake - 0.12 * air + 0.2 * trick + 0.42 * mute - 0.3 * tail;
    P.hip.set(0, H, 0.06 + 0.1 * tuck);
    P.neck.set(0, H + 0.58 * Math.cos(pitch), P.hip.z - 0.58 * Math.sin(pitch));
    seg(torso, P.hip, P.neck); torso.scale.x = 1; torso.scale.z = 1;
    collar.position.copy(P.neck); collar.rotation.x = -pitch * 0.5;
    head.position.set(0, P.neck.y + 0.2 * Math.cos(pitch * 0.35), P.neck.z - 0.2 * Math.sin(pitch * 0.35) - 0.03);
    head.rotation.set(0.25 * tuck - 0.1, -s.steer * 0.25, 0);
    [-1, 1].forEach((sd, i) => {
      // legs: ankle -> knee -> hip with the knee pushed forward
      // snowplough: tips together; plain air: a little spread; trick air: the skis cross in an X (one over the other)
      const plow = 0.3 * brake * sd + 0.42 * air * (1 - trick) * sd + 0.6 * trick * sd * (1 - 0.7 * grabK);
      const footX = sd * (0.17 + 0.1 * brake - 0.05 * trick), footY = (i ? 0.07 : 0) * air + trick * (i ? 0.2 : 0.11) + 0.1 * mute + 0.16 * tail, footZ = -0.1 * trick - 0.12 * mute + 0.2 * tail;
      skis[i].rotation.set(0.12 * air + 0.16 * trick + 0.3 * mute - 0.62 * tail + (i ? 0.5 : -0.35) * splay, plow + sd * 0.95 * splay, sd * 0.1 * trick * (1 - grabK) + sd * 0.55 * splay);
      skis[i].position.set(footX + sd * 0.16 * splay, footY, footZ);
      P.a.set(footX, 0.17 + footY, 0.02 + footZ); P.b.set(sd * 0.12, H, P.hip.z);
      const half = P.a.distanceTo(P.b) / 2, bone = 0.44, fwd = Math.sqrt(Math.max(0.0004, bone * bone - half * half));
      P.k.addVectors(P.a, P.b).multiplyScalar(0.5); P.k.z -= fwd; P.k.x += sd * 0.03 - sd * 0.08 * brake;
      seg(shins[i], P.a, P.k); seg(thighs[i], P.k, P.b);
      // arms and poles
      const sh = P.a.set(sd * 0.3, P.neck.y - 0.1 * Math.cos(pitch), P.neck.z + 0.1 * Math.sin(pitch));
      const sway = idle ? 0 : s.steer * 0.1;
      P.hand.set(sd * lerp(lerp(lerp(0.5, 0.2, tuck), 0.68, brake), 0.72, air), lerp(lerp(lerp(H + 0.12, H + 0.2, tuck), H + 0.16, brake), H + 0.52, air) + sd * sway,
        lerp(lerp(lerp(-0.3, -0.5, tuck), -0.16, brake), -0.08, air));
      P.tip.set(sd * lerp(lerp(lerp(0.66, 0.3, tuck), 0.9, brake), 1.15, air), lerp(lerp(lerp(0.06, H + 0.26, tuck), 0.06, brake), H - 0.3, air), lerp(lerp(lerp(0.55, 0.85, tuck), 0.3, brake), 0.5, air));
      // a grab: one mitt goes to its ski (mute: the left hand to the ski in front of the boot; tail: the right hand
      // back to the tail), the pole swings up out of the way; the other arm flies out for balance
      const gk = i === 0 ? mute : tail;
      if (gk > 0.001) {
        if (i === 0) P.k.set(footX - 0.02, footY + 0.2, footZ - 0.5); else P.k.set(footX + 0.02, footY + 0.44, footZ + 0.62);
        P.hand.lerp(P.k, gk); P.k.set(P.hand.x + sd * 0.45, P.hand.y + 0.5, P.hand.z + 0.55); P.tip.lerp(P.k, gk);
      }
      const free = i === 0 ? tail : mute;
      if (free > 0.001) { P.hand.x += sd * 0.16 * free; P.hand.y += 0.26 * free; P.tip.y += 0.5 * free; P.tip.x += sd * 0.2 * free; }
      if (s.rail) {
        P.hand.x = sd * 0.8; P.hand.y = H + 0.55;
        P.tip.set(sd * 1.3, H + 0.25, 0.6);
      }
      if (splay > 0.001) {   // the bail: arms flung out, poles thrown wide
        P.hand.x += sd * 0.3 * splay; P.hand.y += 0.22 * splay; P.hand.z -= 0.12 * splay;
        P.tip.x += sd * 0.75 * splay; P.tip.y += (i ? 0.75 : 0.35) * splay; P.tip.z += (i ? -0.5 : 0.3) * splay;
      }
      seg(arms[i], sh, P.hand); mitts[i].position.copy(P.hand);
      seg(poles[i], P.hand, P.tip); baskets[i].position.copy(P.tip).lerp(P.hand, 0.08); baskets[i].quaternion.copy(poles[i].quaternion);
      // scarf tails stream behind, flapping faster with speed
      const sc = scarf[i], f = 5 + Math.min(1, s.speed / 20) * 9, amp = 0.12 + Math.min(1, s.speed / 20) * 0.16;
      sc.a.position.set(-0.13, P.neck.y + 0.03 - i * 0.03, P.neck.z + 0.06);
      const droop = lerp(1.15, 0.12 + i * 0.22, Math.min(1, s.speed / 9));
      sc.a.rotation.set(droop + Math.sin(time * f + sc.ph) * amp, -(0.95 + i * 0.3) + s.heading * 0.6 + Math.sin(time * f * 0.7 + sc.ph) * amp * 0.6, 0, 'YXZ');
      sc.b.rotation.x = Math.sin(time * f + sc.ph + 1.2) * amp * 1.6 - 0.1;
    });

    // spray fan: the outside of the turn (both sides, low, when snowploughing). Its size is edge angle x speed.
    const grounded = !s.airborne && !crashed && !s.rail;
    const side = s.heading >= 0 ? -1 : 1;
    const vK = Math.min(1, s.speed / 23), bite = pose.carve * (0.35 + 0.65 * vK);
    pose.edge = Math.max(0, pose.edge - dt * 2.4);   // an edge snap throws one extra burst
    const want = grounded ? Math.min(1.15, Math.max(pose.carve > 0.3 ? (pose.carve - 0.3) / 0.7 : 0, pose.brake * Math.min(1, s.speed / 6) * 0.7) + pose.edge * 0.5) : 0;
    const size = grounded ? Math.min(2.3, 0.5 + 1.75 * Math.max(bite, pose.brake * 0.3 * Math.min(1, s.speed / 10)) + pose.edge * 0.45) : pose.fan;
    pose.fan += (size - pose.fan) * k(10);
    fan.scale.setScalar(Math.max(0.3, pose.fan));
    let any = false;
    for (const sh of shards) {
      const target = want * (0.72 + 0.28 * Math.sin(time * (15 + sh.ly.z * 9) + sh.i * 2.1));
      sh.p += (target - sh.p) * k(want > sh.p ? 16 : 7);
      if (sh.p > 0.02) any = true;
      const fanSide = pose.brake > 0.5 ? (sh.i % 2 ? 1 : -1) : side;
      sh.yawG.rotation.y = -fanSide * (Math.PI / 2 + 0.5 + sh.u * 1.25);
      sh.yawG.position.set(fanSide * (0.22 + sh.ly.z * 0.25), 0.02, 0.3 + sh.u * 0.42);
      sh.pivot.rotation.x = -Math.PI / 2 + Math.min(1.1, sh.p) * sh.ly.lift * (0.92 + (sh.i % 3) * 0.12);
    }
    fan.visible = any;
    // Two small sprays flare from the ski edges. Space them by distance along the rail.
    if (s.rail) {
      grindBits += s.speed * dt * 2.6;
      const count = Math.floor(grindBits);
      grindBits -= count;
      for (let i = 0; i < Math.min(count, 24); i++) {
        const side = rnd() < 0.5 ? -1 : 1;
        P.a.set(s.x + side * 0.25, y - 0.08, -s.d + 0.8 + rnd() * s.speed * dt);
        P.b.set(side * (1.4 + rnd() * 2), 0, -s.speed * 0.35);
        emit(P.a, { count: 1, colors: s.rail.kind === 'log' || s.rail.kind === 'fence' ? woodChips : sparks, speed: [0.6, 1.8], up: [0.1, 1.3], vel: P.b, size: [1.1, 1.7], long: [1.8, 3.4], rnd });
      }
    } else grindBits = 0;
    if (grounded && want > 0.25) {
      sprayT -= dt;
      if (sprayT <= 0) {
        sprayT = 0.04;
        P.a.set(s.x + side * 0.35 * Math.cos(s.heading), y + 0.1, -s.d + 0.3);
        P.b.set(side * (2 + want * 3.5 + bite * 3) * Math.cos(s.heading), 0, -s.speed * 0.55);
        emit(P.a, { count: 1 + Math.round(bite * 3), colors: ['#ffffff', '#f6f1e4', '#cfd5f4'], speed: [0.3, 1.4 + bite], up: [1.2, 3.2 + want * 1.5 + bite * 2.5], vel: P.b, size: [0.8, 1.5 + bite * 1.3], rnd });
      }
    }
    if (grounded && s.speed > 1.5) {
      if (!trackDown || Math.abs(s.d - lastTrD) > 0.42 || Math.abs(s.x - lastTrX) > 0.3) { lastTrD = s.d; lastTrX = s.x; trackDown = true; trail(s.x, s.d, s.heading, 1 + pose.carve * 1.7 + pose.brake * 1.3, groundAt, s.ground); }
    } else if (trackDown) liftTracks();
    updateRings(dt, groundAt, cam);
    updateBits(dt, groundAt, cam);
  }
  function reset() {
    slideAngle = grindBits = railHop = 0; bailNow = null;
    for (const t of tracks) { t.main.reset(); t.lip.reset(); } trackDown = false; lastTrD = -1e9;
    for (const r of rings) { r.g.visible = false; r.live = false; for (const q of r.dashes) q.m.visible = false; }
    for (const b of bit) b.life = 0; for (let i = 0; i < N; i++) bits.setMatrixAt(i, ZERO); bits.instanceMatrix.needsUpdate = true;
    Object.assign(pose, { tuck: 0, brake: 0, air: 0, crash: 0, carve: 0, trick: 0, spin: 0, edge: 0, fan: 0, mute: 0, tail: 0 });
  }
  /** A stance switch on a rail: a small hop as the skis swing round. */
  function railKick() { railHop = 1; }
  /** The bail on the last frame, for the checks: { stage, pitch, roll, lift, splay, y (metres the body sits above the skis' line) } or null. */
  const bail = () => (bailNow ? { stage: bailNow.stage, pitch: +bailNow.pitch.toFixed(3), roll: +bailNow.roll.toFixed(3), lift: +bailNow.lift.toFixed(3), splay: +bailNow.splay.toFixed(3), y: +tumble.position.y.toFixed(3) } : null);
  /** An edge snap: one extra burst of the fan. */
  function edgeKick() { pose.edge = 1; }

  /** Where the top of the helmet and the skis are in the world (the checks measure the skier's place and size in the frame). */
  const headTop = (out) => { head.updateWorldMatrix(true, false); return out.set(0, 0.24, 0).applyMatrix4(head.matrixWorld); };
  const feet = (out) => out.copy(worldPos);
  /** The paper bits in the air on the last frame: how many, the nearest to the lens (m), the biggest as seen (radians). */
  const bitStats = () => ({ ...bitStat, near: BIT_NEAR, view: BIT_VIEW * BIT_SPAN });   // view: the cap for a plain fleck
  return { root, update, emit, shock, ringReach, edgeKick, railKick, bail, liftTracks, reset, worldPos, pose, headTop, feet, bitStats };
}
