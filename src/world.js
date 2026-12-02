/* Paper Ski: the paper world. Folded snow slope, cut-paper pines, gates, ramps, moguls, chalets, the lift, bunting,
 * the FINISH banner and the layered paper mountains. Everything stands on a hinge and pops up as the skier approaches.
 *
 * PAPER SPEC (brief wins over the skill's lens defaults: NO blur, NO tilt-shift, NO vignette; a chase camera with sky)
 * SUBJECT  an alpine downhill run as a pop-up diorama you ski through; first read: the origami skier and the next gate.
 * STOCK    white / cream cardstock snow with fold creases and fibre; coloured card for everything standing.
 * PALETTE  snow #f3f1ea / shade #dfe3f2, shadow lilac-blue #8794d8, sky paper #5d9bd6, far ridges #b9b3e0 #8fa5d8
 *          #6f8fc6, pines #2f6b45 #4b8a43 #9cbd3c, trunk #8a6a45, gate red #d6453a, gate blue #2f5fb5, cream #efe3c8,
 *          timber #b8834f, window #f4d27a, ink #33304a.
 * LIGHT    warm key #ffe9c9 from the left and a little behind the camera (~45 deg up), frontal fill ~1/4, lilac sky bounce.
 * LENS     chase camera, fov ~56-64, whole frame crisp (no post chain at all).
 * MOTION   hinges only: every prop rises with ~12 % overshoot, a short quiver, still by ~1 s; nothing scales or fades.
 * LIFE     lift chairs travelling the string cable, drifting clouds, scarf and spray fan, confetti.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as P2 from './papercraft/lib/paperkit-2d.js';
import { paperMaterial, makeCard, PAPER_LIGHT } from './papercraft/lib/paperkit-3d.js';
import { baseY, centreX, SLOPE, HALF_W, rng } from './game/course.js';

export const COL = {
  snow: '#f3f1ea', snowShade: '#e3e6f3', shadow: '#96a0e0', sky: '#5d9bd6', ink: '#33304a', cream: '#efe3c8',
  pines: ['#2f6b45', '#4b8a43', '#9cbd3c'], trunk: '#8a6a45', red: '#d6453a', blue: '#2f5fb5', timber: '#b8834f',
  window: '#f4d27a', kraft: '#b98d54', rock: '#9aa0b4', yellow: '#eeb83a',
};
const SLOPE_A = Math.atan(SLOPE);
const FLAT = -(Math.PI / 2 + SLOPE_A) + 0.04;   // a card lying back on the slope, top pointing downhill
const CONTACT = { amount: 0.16, height: 0.6, color: '#4a5aa6' };

/** The pop-up curve: 0 lying flat, 1 standing; ~12 % overshoot and a short quiver, still by ~1 s. */
export function popCurve(t) {
  if (t <= 0) return 0;
  if (t > 1.3) return 1;
  const a = 7.2, w = 11.6;
  return 1 - Math.exp(-a * t) * (Math.cos(w * t) + (a / w) * Math.sin(w * t));
}

function sheetTextures(renderer, { color, seed = 7, unitsPerTile = 6, strength = 2.5, draw = null, fibres = 1, mottle = 0.05, maxAniso = 8 }) {
  const sheet = P2.paperSheet({ size: 512, color, seed, fibres, mottle });
  if (draw) draw(sheet.getContext('2d'), 512);
  const aniso = Math.min(maxAniso, renderer.capabilities.getMaxAnisotropy());
  const map = new THREE.CanvasTexture(sheet); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = aniso;
  map.repeat.set(1 / unitsPerTile, 1 / unitsPerTile);
  const nrm = new THREE.CanvasTexture(P2.normalMap(sheet, strength)); nrm.wrapS = nrm.wrapT = THREE.RepeatWrapping; nrm.anisotropy = aniso;
  nrm.repeat.set(1 / unitsPerTile, 1 / unitsPerTile);
  return { sheet, map, normalMap: nrm, unitsPerTile };
}

export function buildWorld({ renderer, scene, course, test = false, onFlap = null }) {
  PAPER_LIGHT.leak.value.set(COL.shadow);
  PAPER_LIGHT.trans.value = 0.12; PAPER_LIGHT.transTint.value.set('#fff1dc');
  const paper = sheetTextures(renderer, { color: '#f6efe2', seed: 7, unitsPerTile: 2.4 });
  const r = rng(course.seed * 131 + 5);
  const range = (a, b) => a + r() * (b - a);
  const card = (pts, paint, o = {}) => makeCard(pts, { paint, paper, thickness: 0.06, edgeWidth: 0.05, pxPerUnit: 48, contact: CONTACT, back: 'mirror', ...o });

  // ---- the slope: one folded sheet (flat-shaded facets = fold creases), fibre you can see, groomed lines ----------
  const X0 = -156, X1 = 156, DX = 6, D0 = -150, D1 = course.length + 570, DD = 6;
  const cols = Math.round((X1 - X0) / DX) + 1, rows = Math.round((D1 - D0) / DD) + 1;
  const snowTex = sheetTextures(renderer, { color: '#fbfaf6', seed: 11, unitsPerTile: 6, strength: 2, fibres: 0.7, mottle: 0.02,
    draw: (g, S) => {   // groomed corduroy: faint lilac lines down the fall line
      const q = rng(5);
      for (let i = 0; i < 26; i++) { g.strokeStyle = `rgba(120,132,200,${0.04 + q() * 0.05})`; g.lineWidth = 1 + q() * 1.5; const x = (i + 0.5) * S / 26; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, S); g.stroke(); }
    } });
  const heights = new Float32Array(cols * rows);
  {
    const pos = new Float32Array(cols * rows * 3), uv = new Float32Array(cols * rows * 2), colr = new Float32Array(cols * rows * 3);
    const cA = new THREE.Color(), piste = new THREE.Color('#ffffff'), off = new THREE.Color('#eceef8');
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = X0 + i * DX, d = D0 + j * DD, k = j * cols + i;
      const u = Math.max(0, Math.abs(x - centreX(d)) - HALF_W + 2);
      const rough = 0.07 + Math.min(1, u / 14) * 0.75;
      const y = baseY(d, x) + (r() - 0.5) * 2 * rough;
      heights[k] = y;
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = -d;
      uv[k * 2] = x; uv[k * 2 + 1] = d;
      cA.copy(piste).lerp(off, Math.min(1, u / 10)).multiplyScalar(0.975 + r() * 0.05);
      colr[k * 3] = cA.r; colr[k * 3 + 1] = cA.g; colr[k * 3 + 2] = cA.b;
    }
    const idx = [];
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
      const A = j * cols + i, B = A + 1, C = A + cols, D = C + 1;
      if ((i + j) % 2 === 0) idx.push(A, B, D, A, D, C); else idx.push(A, B, C, B, D, C);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(colr, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const mat = paperMaterial({ map: snowTex.map, normalMap: snowTex.normalMap, normalScale: 0.22, vertexColors: true });
    mat.flatShading = true;
    const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'slope';
    scene.add(mesh);
  }
  /** Height of the folded slope at (x, d): the same facets the mesh draws. */
  function groundY(x, d) {
    const fx0 = (x - X0) / DX, fd0 = (d - D0) / DD;
    const i = Math.min(cols - 2, Math.max(0, Math.floor(fx0))), j = Math.min(rows - 2, Math.max(0, Math.floor(fd0)));
    const fx = Math.min(1, Math.max(0, fx0 - i)), fd = Math.min(1, Math.max(0, fd0 - j));
    const A = heights[j * cols + i], B = heights[j * cols + i + 1], C = heights[(j + 1) * cols + i], D = heights[(j + 1) * cols + i + 1];
    if ((i + j) % 2 === 0) return fx >= fd ? A + (B - A) * fx + (D - B) * fd : A + (C - A) * fd + (D - C) * fx;
    return fx + fd <= 1 ? A + (B - A) * fx + (C - A) * fd : D + (C - D) * (1 - fx) + (B - D) * (1 - fd);
  }

  // ---- pop-ups: instanced pieces and single hinged pieces share one schedule -------------------------------------
  const pops = [];            // { key (d - reach), d, apply(p), hash, size, state }
  const active = [];
  let pointer = 0, sorted = false;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _s = new THREE.Vector3(), _p = new THREE.Vector3();
  const dirty = new Set();
  function addInstance(mesh, index, x, d, yaw, scale, reach, sink = 0) {
    const y = groundY(x, d) - sink;
    const apply = (p) => {
      _e.set(FLAT * (1 - p), yaw, 0); _q.setFromEuler(_e); _p.set(x, y, -d); _s.setScalar(scale);
      mesh.setMatrixAt(index, _m.compose(_p, _q, _s)); dirty.add(mesh);
    };
    pops.push({ key: d - reach, d, apply, hash: r(), size: 0, x });
  }
  /** Hinge a piece on the slope at (x, d), turned by yaw; it lies back flat until the skier comes within reach. */
  function addHinged(obj, x, d, yaw = 0, reach = 125, size = 0.4, lift = 0) {
    const g = new THREE.Group(), pivot = new THREE.Group();
    g.position.set(x, groundY(x, d) + lift, -d); g.rotation.y = yaw; g.add(pivot); pivot.add(obj); scene.add(g);
    const item = { key: d - reach, d, apply: (p) => { pivot.rotation.x = FLAT * (1 - p); }, hash: r(), size, x, group: g };
    pops.push(item);
    return item;
  }
  function resetPops(skierD, time, intro = false) {
    if (!sorted) { pops.sort((a, b) => a.key - b.key); sorted = true; }
    active.length = 0;
    for (const it of pops) { it.apply(0); it.t0 = null; }
    pointer = 0;
    updatePops(skierD, time, intro ? 'intro' : 'reset');
  }
  function updatePops(skierD, time, mode = null) {
    while (pointer < pops.length && pops[pointer].key <= skierD) {
      const it = pops[pointer++], dist = it.d - skierD, reach = it.d - it.key;
      if (dist < -30) { it.apply(1); continue; }
      const late = dist < reach - 10;
      if (late && (test || (mode !== 'intro' && dist < 40))) { it.apply(1); continue; }
      it.t0 = time + (late ? (mode === 'intro' ? 0.6 : 0) + (dist / reach) * 1.1 + it.hash * 0.2 : it.hash * 0.3);
      it.spoke = mode != null && it.size < 0.8;
      active.push(it);
    }
    for (let k = active.length - 1; k >= 0; k--) {
      const it = active[k], t = time - it.t0;
      if (t <= 0) continue;
      if (!it.spoke) { it.spoke = true; if (onFlap && it.size > 0) onFlap(it); }
      it.apply(popCurve(t));
      if (t > 1.3) { active[k] = active[active.length - 1]; active.pop(); }
    }
    for (const m of dirty) m.instanceMatrix.needsUpdate = true;
    dirty.clear();
  }

  // ---- pines: two printed planes slotted at 90 degrees, 2 cuts x 3 greens -------------------------------------------
  function pine(tiers, H, W, base, seed) {
    const trunkH = 0.75, tw = 0.3, T = [];
    for (let i = 0; i < tiers; i++) {
      const y0 = trunkH + (H - trunkH) * (i / tiers) * 0.94, top = Math.min(H, y0 + ((H - trunkH) / tiers) * 1.8), w = (W / 2) * (1 - 0.7 * i / tiers);
      T.push({ y0, top: i === tiers - 1 ? H : top, w });
    }
    const right = [[tw, 0], [tw, trunkH]];
    T.forEach((t, i) => {
      right.push([t.w, t.y0]);
      if (i < tiers - 1) { const n = T[i + 1]; right.push([t.w * (1 - (n.y0 - t.y0) / (t.top - t.y0)) * 0.9, n.y0]); }
    });
    const pts = [...right, [0, H], ...right.slice().reverse().map(([x, y]) => [-x, y])];
    const paint = (P) => {
      P.fill(COL.trunk);
      P.draw((g) => { g.fillStyle = 'rgba(60,36,20,0.35)'; g.fillRect(0, 0, tw, trunkH); });
      T.forEach((t, i) => {
        const c = P2.mix(base, '#f6f0c8', i * 0.07);
        P.layer([[-t.w - 0.1, t.y0], [t.w + 0.1, t.y0], [0, t.top + 0.25]], c, { lip: 0.9, shadow: 1.4, depth: 1.6 });
        // the fold down the middle: one half in its own shade
        P.draw((g) => { g.fillStyle = 'rgba(16,40,52,0.2)'; g.beginPath(); g.moveTo(0, t.y0); g.lineTo(t.w + 0.1, t.y0); g.lineTo(0, t.top + 0.25); g.fill();
          g.strokeStyle = 'rgba(255,250,220,0.35)'; g.lineWidth = 0.03; g.beginPath(); g.moveTo(0, t.y0 + 0.05); g.lineTo(0, t.top); g.stroke(); });
      });
      // a cap of paper snow on the top tier
      const t = T[tiers - 1], k = 0.42;
      P.layer([[-t.w * k, H - (H - t.y0) * k], [-t.w * k * 0.4, H - (H - t.y0) * k * 1.25], [0, H - (H - t.y0) * k * 0.95], [t.w * k * 0.5, H - (H - t.y0) * k * 1.3], [t.w * k, H - (H - t.y0) * k], [0, H + 0.2]], '#f7f4ec', { lip: 0.6, shadow: 1, depth: 1.2 });
    };
    const c = makeCard(pts, { paint, paper, thickness: 0.05, edgeWidth: 0.06, pxPerUnit: 44, contact: CONTACT, back: false, seed });
    const face = c.material[0]; face.side = THREE.DoubleSide;
    const a = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))));
    const b = a.clone().rotateY(Math.PI / 2);
    return { geometry: mergeGeometries([a, b]), material: face };
  }
  const pineKinds = [];
  COL.pines.forEach((g, i) => { pineKinds.push(pine(3, 5.2, 3.4, g, 20 + i), pine(4, 6.2, 3.1, g, 30 + i)); });
  const allTrees = [...course.obstacles.filter((o) => o.kind === 'tree'), ...course.decor.filter((o) => o.kind === 'tree')];
  pineKinds.forEach((k, v) => {
    const list = allTrees.filter((t) => t.v % pineKinds.length === v);
    const mesh = new THREE.InstancedMesh(k.geometry, k.material, list.length);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = `pines-${v}`;
    list.forEach((t, i) => addInstance(mesh, i, t.x, t.d, range(-0.5, 0.5), t.scale, Math.abs(t.x - centreX(t.d)) < HALF_W ? 130 : 215, 0.05));
    scene.add(mesh);
  });

  // ---- rocks: folded grey card boulders --------------------------------------------------------------------------
  {
    const rocks = [...course.obstacles.filter((o) => o.kind === 'rock'), ...course.decor.filter((o) => o.kind === 'rock')];
    const geo = new THREE.DodecahedronGeometry(1, 0); geo.scale(1.05, 0.8, 0.9); geo.translate(0, 0.42, 0);
    const mat = paperMaterial({ color: COL.rock, map: paper.map, normalMap: paper.normalMap, normalScale: 0.6 }); mat.flatShading = true;
    const mesh = new THREE.InstancedMesh(geo, mat, rocks.length);
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'rocks';
    rocks.forEach((o, i) => addInstance(mesh, i, o.x, o.d, range(0, 6), o.scale, 130, 0.1));
    scene.add(mesh);
  }

  // ---- slalom gates: a folded flag between two sticks on each side of the gap ---------------------------------------
  const gateFlags = [];
  {
    const x0 = -0.8, x1 = 0.8, pw = 0.13, yb = 1.15, yt = 2.15, ph = 2.3;
    const pts = [[x0, 0], [x0 + pw, 0], [x0 + pw, yb], [x1 - pw, yb], [x1 - pw, 0], [x1, 0], [x1, ph], [x1 - pw, ph], [x1 - pw, yt], [x0 + pw, yt], [x0 + pw, ph], [x0, ph]];
    const flag = (base) => card(pts, (P) => {
      P.fill(P2.shade(base, -0.18));
      P.layer([[x0 + pw * 0.4, yb], [x1 - pw * 0.4, yb], [x1 - pw * 0.4, yt], [x0 + pw * 0.4, yt]], base, { lip: 0.8, shadow: 1, depth: 1.2 });
      P.draw((g) => {   // origami creases: four folded triangles
        const cx = 0, cy = (yb + yt) / 2;
        g.fillStyle = 'rgba(255,255,255,0.14)'; g.beginPath(); g.moveTo(x0 + pw, yt); g.lineTo(x1 - pw, yt); g.lineTo(cx, cy); g.fill();
        g.fillStyle = 'rgba(10,10,40,0.16)'; g.beginPath(); g.moveTo(x0 + pw, yb); g.lineTo(x1 - pw, yb); g.lineTo(cx, cy); g.fill();
        g.fillStyle = 'rgba(10,10,40,0.07)'; g.beginPath(); g.moveTo(x1 - pw, yb); g.lineTo(x1 - pw, yt); g.lineTo(cx, cy); g.fill();
      });
    }, { pxPerUnit: 72, seed: base === COL.red ? 41 : 42 });
    const kinds = { red: flag(COL.red), blue: flag(COL.blue) }, GS = 1.55;
    for (const gate of course.gates) {
      const src = kinds[gate.color];
      for (const s of [-1, 1]) {
        const m = new THREE.Mesh(src.geometry, src.material); m.castShadow = m.receiveShadow = true; m.scale.setScalar(GS);
        const it = addHinged(m, gate.x + s * (gate.half + 0.8 * GS), gate.d, s * -0.12, 125, 0.35);
        it.gate = gate; it.mesh = m; it.side = s; gateFlags.push(it);
      }
    }
  }

  // ---- jump ramps: a folded cardstock wedge with chevrons, bunting poles beside the landing -------------------------
  for (const p of course.ramps) {
    const g = new THREE.Group();
    const y0 = baseY(p.d, p.x), L = p.len * Math.sqrt(1 + SLOPE * SLOPE), top = Math.hypot(L, p.h), al = Math.atan2(p.h, L);
    g.position.set(p.x, y0 - 0.06, -p.d); g.rotation.x = -SLOPE_A;
    const hw = p.w / 2;
    const deck = card([[-hw, 0], [hw, 0], [hw, top], [-hw, top]], (P) => {
      P.fill('#efe3c8'); P.felt(0.4);
      P.layer((gg) => { for (let k = 0; k < 3; k++) { const y = 1.4 + k * 3.1; for (const s of [-1, 1]) { gg.beginPath(); gg.moveTo(s * 0.5, y + 1.5); gg.lineTo(s * (hw - 0.8), y); gg.lineTo(s * (hw - 0.8), y + 1.1); gg.lineTo(s * 0.5, y + 2.6); gg.fill(); } } }, COL.red, { lip: 0.6, shadow: 0.7 });
      P.layer((gg) => { gg.fillRect(-hw, top - 0.55, p.w, 0.55); }, COL.blue, { lip: 0.6, shadow: 0.7 });
      P.draw((gg) => { gg.strokeStyle = 'rgba(90,70,40,0.25)'; gg.lineWidth = 0.05; for (const fx of [-hw / 3, hw / 3]) { gg.beginPath(); gg.moveTo(fx, 0); gg.lineTo(fx, top); gg.stroke(); } });
    }, { pxPerUnit: 40, contact: null, folds: ['bottom', 'top', 'left', 'right'], back: 'kraft', seed: 60 });
    deck.rotation.x = -(Math.PI / 2 - al); g.add(deck);
    const sidePts = [[0, 0], [L, 0], [L, p.h]];
    const sidePaint = (P) => { P.fill('#e6d8ba'); P.felt(0.4); P.layer([[L - 3.2, 0.25], [L - 0.5, 0.25], [L - 1.85, 1.7]], COL.blue, { lip: 0.6, shadow: 0.8 }); P.layer([[L - 2.3, 1.0], [L - 1.85, 1.7], [L - 1.4, 1.0], [L - 1.85, 1.25]], '#f7f4ec', { lip: 0.3, shadow: 0.3 }); };
    for (const s of [-1, 1]) {
      const sd = card(sidePts, sidePaint, { pxPerUnit: 40, contact: CONTACT, seed: 61 });
      sd.rotation.y = Math.PI / 2; sd.position.x = s * hw; g.add(sd);   // x of the outline runs downhill (-z)
    }
    const lip = card([[-hw, 0], [hw, 0], [hw, p.h], [-hw, p.h]], (P) => { P.fill('#d9c9a6'); P.felt(0.4); }, { pxPerUnit: 24, seed: 62 });
    lip.position.z = -L; lip.rotation.y = Math.PI; g.add(lip);
    scene.add(g);
    // side marker flags
    const markPts = [[-0.08, 0], [0.08, 0], [0.08, 1.75], [1.35, 2.2], [0.08, 2.65], [-0.08, 2.65]];
    for (const s of [-1, 1]) {
      const m = card(markPts, (P) => { P.fill(COL.kraft); P.layer([[0.08, 2.65], [1.35, 2.2], [0.08, 1.75]], COL.red, { lip: 0.8, shadow: 0.8 }); }, { pxPerUnit: 64, seed: 63 });
      if (s < 0) m.scale.x = -1;
      addHinged(m, p.x + s * (hw + 1.2), p.d - 1, 0, 125, 0.3);
    }
  }

  // ---- moguls: low folded hex bumps ------------------------------------------------------------------------------
  {
    const geo = new THREE.CylinderGeometry(0.3, 1, 1, 7, 1); geo.translate(0, 0.5, 0);
    const mat = paperMaterial({ color: '#ffffff', map: snowTex.map, normalMap: snowTex.normalMap, normalScale: 0.3 }); mat.flatShading = true;
    const mesh = new THREE.InstancedMesh(geo, mat, course.moguls.length);
    mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'moguls';
    course.moguls.forEach((m, i) => {
      _e.set(-SLOPE_A, r() * 6, 0); _q.setFromEuler(_e); _p.set(m.x, groundY(m.x, m.d) - 0.12, -m.d); _s.set(m.r * 1.05, m.h * 1.2 + 0.12, m.r * 1.05);
      mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    });
    scene.add(mesh);
  }

  // ---- chalets: a box fold with a snow roof ------------------------------------------------------------------------
  function chalet(v) {
    const W = 7.4, Hh = 3.3, RH = 2.3, Dp = 5.6, g = new THREE.Group();
    const wall = P2.mix(COL.timber, v % 2 ? '#a06a42' : '#c99a62', 0.4);
    const frontPts = [[-W / 2, 0], [W / 2, 0], [W / 2, Hh], [0, Hh + RH], [-W / 2, Hh]];
    const planks = (P, x0, x1, y1) => P.draw((gg) => { gg.strokeStyle = 'rgba(70,40,20,0.28)'; gg.lineWidth = 0.05; for (let y = 0.45; y < y1; y += 0.45) { gg.beginPath(); gg.moveTo(x0, y); gg.lineTo(x1, y); gg.stroke(); } });
    const windows = (P, xs, y) => {
      P.layer((gg) => { for (const x of xs) gg.fillRect(x - 0.62, y - 0.12, 1.24, 1.34); }, '#f3ead6', { lip: 0.6, shadow: 0.9 });
      P.layer((gg) => { for (const x of xs) { gg.fillRect(x - 0.5, y, 0.45, 1.1); gg.fillRect(x + 0.05, y, 0.45, 1.1); } }, COL.window, { lip: 0.2, shadow: 0.5 });
    };
    const front = card(frontPts, (P) => {
      P.fill(wall); P.felt(0.5); planks(P, -W / 2, W / 2, Hh + RH);
      P.layer((gg) => gg.fillRect(-W / 2, 0, W, 1.0), '#b9b3ae', { lip: 0.5, shadow: 0.8 });        // stone base
      windows(P, [-2.2, 2.2], 1.6); windows(P, [0], Hh + 0.25);
      P.layer((gg) => gg.fillRect(-0.6, 0, 1.2, 2.2), '#7a4c2c', { lip: 0.6, shadow: 0.9 });       // door
      P.layer((gg) => { gg.fillRect(-W / 2, 2.85, W, 0.16); for (let x = -W / 2 + 0.2; x < W / 2; x += 0.55) gg.fillRect(x, 2.35, 0.14, 0.55); }, '#d8b07a', { lip: 0.5, shadow: 0.8 });   // balcony rail
    }, { pxPerUnit: 44, seed: 70 + v });
    front.position.z = Dp / 2; g.add(front);
    const back = new THREE.Mesh(front.geometry, front.material); back.position.z = -Dp / 2; back.rotation.y = Math.PI; back.castShadow = true; g.add(back);
    const side = card([[-Dp / 2, 0], [Dp / 2, 0], [Dp / 2, Hh], [-Dp / 2, Hh]], (P) => { P.fill(P2.shade(wall, -0.06)); P.felt(0.5); planks(P, -Dp / 2, Dp / 2, Hh); P.layer((gg) => gg.fillRect(-Dp / 2, 0, Dp, 1.0), '#aaa5a2', { lip: 0.5, shadow: 0.8 }); windows(P, [0], 1.6); }, { pxPerUnit: 40, seed: 80 + v });
    for (const s of [-1, 1]) { const m = new THREE.Mesh(side.geometry, side.material); m.castShadow = m.receiveShadow = true; m.rotation.y = s * Math.PI / 2; m.position.x = s * W / 2; g.add(m); }
    const sl = Math.hypot(W / 2, RH) + 0.7, pitch = Math.atan2(RH, W / 2), rd = Dp + 1.2;
    const roof = card([[-rd / 2, 0], [rd / 2, 0], [rd / 2, sl], [-rd / 2, sl]], (P) => { P.fill('#f6f3ec'); P.felt(0.3); P.layer((gg) => { for (let x = -rd / 2; x < rd / 2; x += 0.9) { gg.beginPath(); gg.arc(x + 0.45, 0, 0.45, 0, Math.PI); gg.fill(); } }, '#e4e7f4', { lip: 0.4, shadow: 0.6 }); }, { pxPerUnit: 36, contact: null, seed: 90, back: 'kraft', folds: ['top'] });
    for (const s of [-1, 1]) {
      const holder = new THREE.Group(), tilt = new THREE.Group(), m = new THREE.Mesh(roof.geometry, roof.material);
      m.castShadow = m.receiveShadow = true; m.position.y = -sl;
      holder.position.set(0, Hh + RH + 0.12, 0); holder.rotation.y = s * Math.PI / 2; tilt.rotation.x = -(Math.PI / 2 - pitch);
      tilt.add(m); holder.add(tilt); g.add(holder);
    }
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.5, 0.7), paperMaterial({ color: '#a7694a', map: paper.map, normalMap: paper.normalMap }));
    chim.position.set(W * 0.24, Hh + RH * 0.75, -0.8); chim.castShadow = true; g.add(chim);
    return g;
  }
  for (const c of course.decor.filter((o) => o.kind === 'chalet')) addHinged(chalet(c.v), c.x, c.d, c.side < 0 ? 0.75 : -0.75, 190, 0.8, 0.3);

  // ---- the lift: card towers, a string cable, red chairs that travel -------------------------------------------------
  const chairs = [];
  {
    const TH = 11, arm = 2.1;
    const tp = [[-0.32, 0], [0.32, 0], [0.26, TH - 0.6], [arm, TH - 0.6], [arm, TH], [-arm, TH], [-arm, TH - 0.6], [-0.26, TH - 0.6]];
    const tower = card(tp, (P) => { P.fill('#8d8fa3'); P.felt(0.4); P.draw((g) => { g.fillStyle = 'rgba(30,30,60,0.16)'; g.fillRect(0, 0, 0.4, TH); }); P.layer((g) => g.fillRect(-arm, TH - 0.6, arm * 2, 0.6), '#7b7d93', { lip: 0.8, shadow: 0.8 }); P.layer((g) => g.fillRect(-0.4, 0, 0.8, 1.2), COL.red, { lip: 0.5, shadow: 0.6 }); }, { pxPerUnit: 36, seed: 100 });
    const towers = course.decor.filter((o) => o.kind === 'tower').map((t) => ({ ...t, y: groundY(t.x, t.d) + TH - 0.3 }));
    for (const [yaw, sx] of [[0, 1], [Math.PI / 2, 0.3]]) {
      const im = new THREE.InstancedMesh(tower.geometry, tower.material, towers.length); im.castShadow = true; im.frustumCulled = false;
      towers.forEach((t, i) => { _e.set(0, yaw, 0); _q.setFromEuler(_e); _p.set(t.x, t.y - TH + 0.1, -t.d); _s.set(sx, 1, 1); im.setMatrixAt(i, _m.compose(_p, _q, _s)); });
      scene.add(im);
    }
    const cableMat = paperMaterial({ color: '#efe6d0' });
    const cableGeo = new THREE.CylinderGeometry(0.05, 0.05, 1, 5); cableGeo.rotateX(Math.PI / 2);
    const lines = [-1, 1].map((s) => towers.map((t) => new THREE.Vector3(t.x + s * (arm - 0.25), t.y, -t.d)));
    for (const pts of lines) for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], m = new THREE.Mesh(cableGeo, cableMat);
      m.position.copy(a).add(b).multiplyScalar(0.5); m.lookAt(b); m.scale.z = a.distanceTo(b); scene.add(m);
    }
    const cp = [[-0.04, 0], [0.04, 0], [0.04, -1.5], [0.7, -1.5], [0.7, -2.5], [0.55, -2.5], [0.55, -2.9], [-0.55, -2.9], [-0.55, -2.5], [-0.7, -2.5], [-0.7, -1.5], [-0.04, -1.5]];
    const chair = card(cp, (P) => { P.fill(COL.red); P.felt(0.3); P.layer((g) => g.fillRect(-0.58, -2.42, 1.16, 0.8), '#b83a32', { lip: 0.6, shadow: 0.8 }); P.layer((g) => g.fillRect(-0.04, -1.5, 0.08, 1.5), '#77798c', { lip: 0.2, shadow: 0.2 }); }, { pxPerUnit: 48, contact: null, folds: [], seed: 101 });
    const total = lines[0].length - 1;
    const NCH = total * 2 * 2, cim = new THREE.InstancedMesh(chair.geometry, chair.material, NCH); cim.castShadow = true; cim.frustumCulled = false; scene.add(cim);
    for (let k = 0; k < NCH; k++) chairs.push({ line: k % 2, u: (k >> 1) / 2 });
    chairs.update = (time) => {
      chairs.forEach((c, k) => {
        const pts = lines[c.line], dir = c.line ? 1 : -1;
        let u = (c.u + dir * time * 0.018) % total; if (u < 0) u += total;
        const i = Math.min(total - 1, Math.floor(u)), f = u - i;
        _p.lerpVectors(pts[i], pts[i + 1], f); _e.set(0, 0, Math.sin(time * 1.3 + c.u * 9) * 0.05); _q.setFromEuler(_e); _s.setScalar(1);
        cim.setMatrixAt(k, _m.compose(_p, _q, _s));
      });
      cim.instanceMatrix.needsUpdate = true;
    };
  }

  // ---- bunting: a sagging string of cut triangles between two sticks ------------------------------------------------
  {
    const flagCols = [COL.red, COL.yellow, COL.blue, '#f3ead6', '#e9853a'].map((c) => new THREE.Color(c));
    const mat = paperMaterial({ vertexColors: true, side: THREE.DoubleSide, map: paper.map });
    const poleGeo = new THREE.BoxGeometry(0.22, 1, 0.22); poleGeo.translate(0, 0.5, 0);
    const poleMat = paperMaterial({ color: COL.kraft, map: paper.map, normalMap: paper.normalMap });
    for (const b of course.decor.filter((o) => o.kind === 'bunting')) {
      const PH = 10.5, n = Math.round(b.w * 2 / 1.6), pos = [], col = [], uv = [];
      const ends = [-1, 1].map((s) => new THREE.Vector3(b.x + s * b.w, groundY(b.x + s * b.w, b.d) + PH, -b.d));
      for (const [k, e] of ends.entries()) { const m = new THREE.Mesh(poleGeo, poleMat); m.position.set(e.x, e.y - PH - 0.3, e.z); m.scale.y = PH + 0.3; m.castShadow = true; scene.add(m); void k; }
      const at = (t) => { const p = new THREE.Vector3().lerpVectors(ends[0], ends[1], t); p.y -= Math.sin(Math.PI * t) * 1.7; return p; };
      for (let i = 0; i < n; i++) {
        const a = at((i + 0.12) / n), c = at((i + 0.88) / n), m = at((i + 0.5) / n), cc = flagCols[i % flagCols.length];
        pos.push(a.x, a.y, a.z, c.x, c.y, c.z, m.x, m.y - 1.4, m.z + 0.15);
        uv.push(0, 1, 1, 1, 0.5, 0);
        for (let q = 0; q < 3; q++) col.push(cc.r, cc.g, cc.b);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat); m.castShadow = true; scene.add(m);
      const str = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => at(i / 8))), 16, 0.035, 4), paperMaterial({ color: '#efe6d0' }));
      scene.add(str);
    }
  }

  // ---- crowds behind chevron boards --------------------------------------------------------------------------------
  {
    const Wc = 9, pts = [[-Wc / 2, 0], [Wc / 2, 0], [Wc / 2, 1.5]];
    const heads = []; const q = rng(77);
    for (let x = Wc / 2 - 0.5; x > -Wc / 2; x -= 0.95) { const h = 2.2 + q() * 0.5; heads.push([x, h]); pts.push([x + 0.38, 1.6], [x + 0.36, h], [x + 0.2, h + 0.38], [x - 0.2, h + 0.38], [x - 0.36, h], [x - 0.38, 1.6]); }
    pts.push([-Wc / 2, 1.5]);
    const people = ['#e9853a', '#eeb83a', '#3f6fc4', '#d6453a', '#4b8a43', '#8a62b0', '#f3ead6'];
    const crowd = card(pts, (P) => {
      P.fill('#6a6f96');
      P.parts((g, ink) => { heads.forEach(([x, h], i) => { g.fillStyle = ink(people[i % people.length]); g.fillRect(x - 0.4, 1.2, 0.8, h - 1.42); g.fillStyle = ink('#f0d9b8'); g.beginPath(); g.arc(x, h + 0.05, 0.27, 0, 7); g.fill(); }); }, { lip: 0.5, shadow: 0.8 });
      P.layer((g) => g.fillRect(-Wc / 2, 0, Wc, 1.5), COL.red, { lip: 0.7, shadow: 1.2, depth: 1.4 });
      P.layer((g) => { for (let x = -Wc / 2 + 0.6; x < Wc / 2 - 0.8; x += 1.5) { g.beginPath(); g.moveTo(x, 0.25); g.lineTo(x + 0.5, 0.25); g.lineTo(x + 1.0, 0.75); g.lineTo(x + 0.5, 1.25); g.lineTo(x, 1.25); g.lineTo(x + 0.5, 0.75); g.fill(); } }, '#f3ead6', { lip: 0.4, shadow: 0.5 });
    }, { pxPerUnit: 44, seed: 110 });
    for (const c of course.decor.filter((o) => o.kind === 'crowd')) {
      const m = new THREE.Mesh(crowd.geometry, crowd.material); m.castShadow = m.receiveShadow = true;
      if (c.side > 0) m.scale.x = -1;
      addHinged(m, c.x + c.side * Wc / 2, c.d, c.side < 0 ? 0.5 : -0.5, 130, 0.6);
    }
  }

  // ---- START and FINISH banners, the finish line -------------------------------------------------------------------
  function banner(text, span, { h0 = 4.4, bh = 2.6, main = COL.red, seed = 120, checks = false } = {}) {
    const pw = 0.45, top = h0 + bh, arch = 0.5;
    const pts = [[-span - pw, 0], [-span + pw, 0], [-span + pw, h0], [-span * 0.5, h0 + arch * 0.75], [0, h0 + arch], [span * 0.5, h0 + arch * 0.75], [span - pw, h0], [span - pw, 0], [span + pw, 0],
      [span + pw, top], [span * 0.5, top + arch * 0.75], [0, top + arch], [-span * 0.5, top + arch * 0.75], [-span - pw, top]];
    return card(pts, (P) => {
      P.fill(COL.kraft); P.felt(0.4);
      P.layer((g) => { for (const s of [-1, 1]) for (let y = 0; y < 1.8; y += 0.6) { g.fillStyle = (y / 0.6) % 2 < 1 ? main : '#f3ead6'; g.fillRect(s * span - pw, y, pw * 2, 0.6); } }, main, { lip: 0.4, shadow: 0.5 });
      P.layer([[-span - pw, h0 + 0.05], [-span * 0.5, h0 + arch * 0.75 + 0.05], [0, h0 + arch + 0.05], [span * 0.5, h0 + arch * 0.75 + 0.05], [span + pw, h0 + 0.05], [span + pw, top - 0.05], [span * 0.5, top + arch * 0.75 - 0.05], [0, top + arch - 0.05], [-span * 0.5, top + arch * 0.75 - 0.05], [-span - pw, top - 0.05]], '#f3ead6', { lip: 0.8, shadow: 1.3, depth: 1.5 });
      P.layer((g) => { for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * (span + pw), h0 + 0.05); g.lineTo(s * (span * 0.62), h0 + arch * 0.6 + bh * 0.5); g.lineTo(s * (span + pw), top - 0.05); g.fill(); } }, main, { lip: 0.7, shadow: 1 });
      if (checks) P.layer((g) => { const c = 0.62; for (const s of [-1, 1]) for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2 === 0) g.fillRect(s * (span * 0.62) - (s > 0 ? 0 : 3 * c) + i * c - s * 0.4 * 0 - (s > 0 ? 3 * c + 0.5 : -0.5), h0 + arch * 0.6 + 0.12 + j * c, c, c); }, COL.ink, { lip: 0.2, shadow: 0.3 });
      P.layer((g) => { g.save(); g.translate(0, h0 + arch + bh * 0.5 - 0.12); g.scale(1, -1); g.font = `900 ${bh * 0.72}px "Arial Black", "Arial Rounded MT Bold", Impact, "DejaVu Sans", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 0, 0); g.restore(); }, main, { lip: 0.7, shadow: 1.2, depth: 1.4 });
    }, { pxPerUnit: Math.min(40, 1900 / (span * 2 + 1)), seed, edgeWidth: 0.08 });
  }
  const startBanner = addHinged(banner('START', 11, { h0: 4.6, bh: 2.0, main: COL.blue, seed: 121 }), centreX(15), 15, 0, 125, 0.9);
  const finishBanner = addHinged(banner('FINISH', HALF_W + 1.5, { h0: 5.4, bh: 4.4, main: COL.red, seed: 122, checks: true }), centreX(course.length), course.length + 0.5, 0, 150, 1);
  {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 64; const g = c.getContext('2d');
    g.fillStyle = '#f3ead6'; g.fillRect(0, 0, 1024, 64);
    g.fillStyle = COL.red; for (let i = 0; i < 32; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2 === 0) g.fillRect(i * 32, j * 32, 32, 32);
    g.globalCompositeOperation = 'multiply'; g.fillStyle = g.createPattern(paper.sheet, 'repeat'); g.fillRect(0, 0, 1024, 64);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, 1.9), paperMaterial({ map: tex }));
    m.material.polygonOffset = true; m.material.polygonOffsetFactor = -4; m.material.polygonOffsetUnits = -4;
    const L = course.length; m.position.set(centreX(L), baseY(L, centreX(L)) + 0.14, -L); m.rotation.x = -Math.PI / 2 - SLOPE_A + 0.0; m.receiveShadow = true;
    scene.add(m);
  }

  // ---- the far world: layered paper ridges, sky paper, clouds, a paper sun (follows the camera, drawn first) ---------
  const backdrop = new THREE.Group(); backdrop.name = 'backdrop'; scene.add(backdrop);
  const clouds = [];
  {
    const flat = (canvas) => { const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
    const place = (mesh, order) => { mesh.renderOrder = order; mesh.frustumCulled = false; mesh.material.depthTest = false; mesh.material.depthWrite = false; backdrop.add(mesh); };
    // sky: a sheet of blue paper
    const skyTex = sheetTextures(renderer, { color: COL.sky, seed: 3, unitsPerTile: 1, fibres: 0.8, mottle: 0.018 }).map; skyTex.repeat.set(7, 3.5);
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(5200, 2600), new THREE.MeshBasicMaterial({ map: skyTex })); sky.position.set(0, 300, -1500); place(sky, -20);
    // ridges: each a jagged card with snow caps and fold facets
    const ridge = (z, yBase, hMin, hMax, n, base, cap, seed, order, snowLine = 0.55) => {
      const q = rng(seed), W = 3400, pts = [[-W / 2, 0]];
      const peaks = [];
      for (let i = 0; i <= n; i++) {
        const x = -W / 2 + (W * i) / n + (i && i < n ? (q() - 0.5) * (W / n) * 0.5 : 0), h = hMin + q() * (hMax - hMin);
        peaks.push([x, h]);
        if (i) { const [px, ph] = peaks[i - 1]; pts.push([(px + x) / 2 + (q() - 0.5) * 30, Math.min(ph, h) * (0.45 + q() * 0.25)]); }
        pts.push([x, h]);
      }
      pts.push([W / 2, 0]);
      const pr = P2.printCard(pts, { pxPerUnit: 2048 / W, sheet: paper.sheet, seed, tooth: 0.3, paint: (P) => {
        P.fill(base);
        P.draw((g) => { for (const [x, h] of peaks) { g.fillStyle = 'rgba(20,30,90,0.13)'; g.beginPath(); g.moveTo(x, h); g.lineTo(x + h * 0.9, 0); g.lineTo(x + h * 0.12, 0); g.fill(); g.fillStyle = 'rgba(255,255,255,0.1)'; g.beginPath(); g.moveTo(x, h); g.lineTo(x - h * 0.9, 0); g.lineTo(x - h * 0.2, 0); g.fill(); } });
        if (cap) P.layer((g) => { for (const [x, h] of peaks) { if (h < hMin + (hMax - hMin) * 0.25) continue; const c = h * (1 - snowLine); g.beginPath(); g.moveTo(x, h + 4); g.lineTo(x + c * 0.62, h - c * 0.8); g.lineTo(x + c * 0.3, h - c * 0.62); g.lineTo(x + c * 0.08, h - c * 0.95); g.lineTo(x - c * 0.25, h - c * 0.6); g.lineTo(x - c * 0.6, h - c * 0.82); g.fill(); } }, cap, { lip: 0.5, shadow: 0.8, depth: 0.5 });
        P.rim({ width: 3, color: '#ffffff', alpha: 0.5 });
      } });
      const geo = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))));
      const tex = flat(pr.canvas); tex.repeat.set(1 / pr.box.w, 1 / pr.box.h); tex.offset.set(-pr.box.x0 / pr.box.w, -pr.box.y0 / pr.box.h);
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex })); m.position.set(0, yBase, z); place(m, order);
      return m;
    };
    ridge(-1400, -420, 300, 470, 9, '#aeb4e4', '#f6f4f0', 201, -18);
    ridge(-1250, -420, 200, 330, 12, '#8ea4dc', '#eef0f6', 202, -17, 0.72);
    ridge(-1100, -420, 130, 215, 15, '#6f8fc9', null, 203, -16);
    // the valley floor: pale snow hills with a paper forest printed on
    ridge(-1000, -440, 60, 120, 20, '#dfe4f3', null, 204, -15);
    // clouds
    const cloudPts = P2.fromDrawing ? null : null; void cloudPts;
    const cloudShape = (q) => { const pts = [[-78, 0], [-70, 12]], n = 3; for (let i = 0; i < n; i++) { const x = -62 + (124 * i) / n, w = 124 / n, h = 20 + (i === 1 ? 22 : 6) + q() * 12; pts.push([x + w * 0.08, h * 0.62], [x + w * 0.3, h], [x + w * 0.68, h * 0.96], [x + w * 0.94, h * 0.55]); } pts.push([70, 10], [78, 0]); return pts; };
    for (let i = 0; i < 6; i++) {
      const q = rng(300 + i), pts = cloudShape(q);
      const pr = P2.printCard(pts, { pxPerUnit: 2.4, sheet: paper.sheet, seed: 300 + i, tooth: 0.3, paint: (P) => { P.fill('#f7f5ee'); P.draw((g) => { g.fillStyle = 'rgba(120,140,210,0.18)'; g.fillRect(-80, 0, 160, 9); }); P.rim({ width: 2, color: '#ffffff' }); } });
      const tex = flat(pr.canvas); tex.repeat.set(1 / pr.box.w, 1 / pr.box.h); tex.offset.set(-pr.box.x0 / pr.box.w, -pr.box.y0 / pr.box.h);
      const m = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))), new THREE.MeshBasicMaterial({ map: tex }));
      const s = 0.9 + q() * 1.1; m.scale.set(s, s, 1);
      m.position.set(-1150 + i * 440 + q() * 150, 120 + q() * 170, -1450); place(m, -19);
      clouds.push({ m, v: 3 + q() * 4 });
    }
    // a folded paper sun
    {
      const pts = []; for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, rr = i % 2 ? 44 : 62; pts.push([Math.cos(a) * rr, Math.sin(a) * rr]); }
      const pr = P2.printCard(pts, { pxPerUnit: 2.4, sheet: paper.sheet, seed: 9, tooth: 0.3, paint: (P) => { P.fill('#f2b63a'); P.layer((g) => { g.beginPath(); g.arc(0, 0, 38, 0, 7); g.fill(); }, '#f8cf55', { lip: 0.5, shadow: 0.8, depth: 0.4 }); } });
      const tex = flat(pr.canvas); tex.repeat.set(1 / pr.box.w, 1 / pr.box.h); tex.offset.set(-pr.box.x0 / pr.box.w, -pr.box.y0 / pr.box.h);
      const m = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))), new THREE.MeshBasicMaterial({ map: tex }));
      m.position.set(-640, 250, -1440); place(m, -19);
    }
  }

  /** GATE SMASH: the brushed flag is knocked flat and springs back up on its hinge. */
  function smashGate(gate, side, time) {
    for (const it of gateFlags) {
      if (it.gate !== gate || it.side !== side) continue;
      it.apply(0); it.t0 = time; it.spoke = true;
      if (!active.includes(it)) active.push(it);
    }
  }

  function update(time, dt, skierD, camera) {
    updatePops(skierD, time);
    chairs.update(time);
    backdrop.position.copy(camera.position);
    for (const c of clouds) { c.m.position.x += c.v * dt; if (c.m.position.x > 1500) c.m.position.x = -1500; }
  }

  return { paper, groundY, update, resetPops, smashGate, gateFlags, pops, startBanner, finishBanner, backdrop, popCount: () => pops.length };
}
