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
import { THEMES } from './themes.js';
import { imageOf, detailOf, tilePrint } from './art.js';
import { buildParkFeatures } from './park-features.js';
import { baseY, centreX, SLOPE, HALF_W, FINISH_HALF, NET_FOLD, GATE_HALF, GATE_POLE, rng, cellOf, rampProfile, RAMP_FOLD } from './game/course.js';
import { kickerChevrons, chevronArms, parkFlagSpots } from './game/park-marks.js';

export const COL = {
  snow: '#f3f1ea', snowShade: '#e3e6f3', shadow: '#96a0e0', sky: '#5d9bd6', ink: '#33304a', cream: '#efe3c8',
  pines: ['#2f6b45', '#4b8a43', '#9cbd3c'], trunk: '#8a6a45', red: '#d6453a', blue: '#2f5fb5', timber: '#b8834f',
  window: '#f4d27a', kraft: '#b98d54', rock: '#9aa0b4', yellow: '#eeb83a', orange: '#ee7a2b',
};
const SLOPE_A = Math.atan(SLOPE);
const FLAT = -(Math.PI / 2 + SLOPE_A) + 0.04;   // a card lying back on the slope, top pointing downhill
const FLAT_SIDE = -Math.PI / 2 + 0.05;          // a card along the piste edge lying on its side (it folds away from the piste)
const CONTACT = { amount: 0.16, height: 0.6, color: '#4a5aa6' };

/** The pop-up curve: 0 lying flat, 1 standing; ~12 % overshoot and a short quiver, still by ~1 s. */
export function popCurve(t) {
  if (t <= 0) return 0;
  if (t > 1.3) return 1;
  const a = 7.2, w = 11.6;
  return 1 - Math.exp(-a * t) * (Math.cos(w * t) + (a / w) * Math.sin(w * t));
}

function sheetTextures(renderer, { color, seed = 7, unitsPerTile = 6, strength = 2.5, draw = null, fibres = 1, mottle = 0.05, maxAniso = 8, ...sheetOpts }) {
  const sheet = P2.paperSheet({ size: 512, color, seed, fibres, mottle, ...sheetOpts });
  if (draw) draw(sheet.getContext('2d'), 512);
  const aniso = Math.min(maxAniso, renderer.capabilities.getMaxAnisotropy());
  const map = new THREE.CanvasTexture(sheet); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = aniso;
  map.repeat.set(1 / unitsPerTile, 1 / unitsPerTile);
  const nrm = new THREE.CanvasTexture(P2.normalMap(sheet, strength)); nrm.wrapS = nrm.wrapT = THREE.RepeatWrapping; nrm.anisotropy = aniso;
  nrm.repeat.set(1 / unitsPerTile, 1 / unitsPerTile);
  return { sheet, map, normalMap: nrm, unitsPerTile };
}

const STRETCH = 320;

function groupByStretch(items) {
  const groups = new Map();
  for (const item of items) {
    const start = Math.floor((item.d + 400) / STRETCH) * STRETCH - 400;
    if (!groups.has(start)) groups.set(start, []);
    groups.get(start).push(item);
  }
  return groups;
}

function addStaticStretch(scene, stretches, mesh) {
  // A cable or flag line can reach into the next stretch. Cull against both ends of the built geometry.
  const bounds = new THREE.Box3().setFromObject(mesh);
  scene.add(mesh);
  stretches.push({ im: mesh, d0: -bounds.max.z, d1: -bounds.min.z });
}

export function updateStretchVisibility(stretches, skierD) {
  for (const st of stretches) st.im.visible = st.d0 < skierD + 660 && st.d1 > skierD - 70;
}

export function buildLiftCables(scene, stretches, lines) {
  const mat = paperMaterial({ color: '#efe6d0' });
  const cableGeo = new THREE.CylinderGeometry(0.05, 0.05, 1, 5);
  cableGeo.rotateX(Math.PI / 2);
  const spans = lines.flatMap((points) => points.slice(1).map((end, i) => ({ start: points[i], end, d: -points[i].z })));
  const o = new THREE.Object3D();
  for (const batch of groupByStretch(spans).values()) {
    const parts = batch.map(({ start, end }) => {
      o.position.copy(start).add(end).multiplyScalar(0.5);
      o.lookAt(end);
      o.scale.set(1, 1, start.distanceTo(end));
      o.updateMatrix();
      return cableGeo.clone().applyMatrix4(o.matrix);
    });
    const mesh = new THREE.Mesh(mergeGeometries(parts), mat);
    mesh.name = 'lift-cables';
    addStaticStretch(scene, stretches, mesh);
  }
}

export function buildBunting(scene, stretches, buntings, groundY, paper) {
  const flagCols = [COL.red, COL.yellow, COL.blue, '#f3ead6', '#e9853a'].map((c) => new THREE.Color(c));
  const mat = paperMaterial({ vertexColors: true, side: THREE.DoubleSide, map: paper.map });
  const poleGeo = new THREE.BoxGeometry(0.22, 1, 0.22); poleGeo.translate(0, 0.5, 0);
  const poleMat = paperMaterial({ color: COL.kraft, map: paper.map, normalMap: paper.normalMap });
  const stringMat = paperMaterial({ color: '#efe6d0' });
  for (const spans of groupByStretch(buntings).values()) {
    const sticks = [], strings = [], pos = [], col = [], uv = [];
    for (const b of spans) {
      // across the piste (start, finish: high above the run) or down one side of a landing (b.d1, b.x1: lower poles)
      const across = b.d1 == null, PH = b.h || 10.5, sag = across ? 1.7 : 1.1, drop = across ? 1.4 : 1.3;
      const E = across ? [[b.x - b.w, b.d], [b.x + b.w, b.d]] : [[b.x, b.d], [b.x1, b.d1]];
      const ends = E.map(([x, d]) => new THREE.Vector3(x, groundY(x, d) + PH, -d));
      const n = Math.max(4, Math.round(ends[0].distanceTo(ends[1]) / (across ? 1.6 : 1.9)));
      for (const e of ends) sticks.push([e.x, e.y - PH - 0.3, e.z, PH + 0.3]);
      const at = (t) => { const p = new THREE.Vector3().lerpVectors(ends[0], ends[1], t); p.y -= Math.sin(Math.PI * t) * sag; return p; };
      for (let i = 0; i < n; i++) {
        const a = at((i + 0.12) / n), c = at((i + 0.88) / n), m = at((i + 0.5) / n), cc = flagCols[(i + (b.side > 0 ? 2 : 0)) % flagCols.length];
        pos.push(a.x, a.y, a.z, c.x, c.y, c.z, m.x - (across ? 0 : (b.side || 1) * 0.3), m.y - drop, m.z + (across ? 0.15 : 0));
        uv.push(0, 1, 1, 1, 0.5, 0);
        for (let q = 0; q < 3; q++) col.push(cc.r, cc.g, cc.b);
      }
      strings.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => at(i / 8))), 16, 0.035, 4));
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const flags = new THREE.Mesh(geo, mat); flags.castShadow = true; flags.name = 'bunting';
    const str = new THREE.Mesh(mergeGeometries(strings), stringMat); str.name = 'bunting-strings';
    const im = new THREE.InstancedMesh(poleGeo, poleMat, sticks.length); im.castShadow = true; im.name = 'bunting-sticks';
    const matrix = new THREE.Matrix4();
    sticks.forEach(([x, y, z, h], i) => im.setMatrixAt(i, matrix.makeScale(1, h, 1).setPosition(x, y, z)));
    const group = new THREE.Group();
    group.add(flags, str, im);
    addStaticStretch(scene, stretches, group);
  }
}

export function buildWorld({ renderer, scene, course, test = false, onFlap = null, theme = THEMES.morning, art = {} }) {
  PAPER_LIGHT.leak.value.set(theme.shadow);
  // Ashe's printed art (art.js): each is optional; without it the piece prints the way it always did.
  // kraft fibre, linen tooth and watercolour bloom go in as GRAIN only (detailOf: the colour taken out), so every card
  // keeps its own ink and the course reads exactly as before, only more like real paper close up.
  const kraftGrain = detailOf(imageOf(art.kraft), { gain: 2.6 });
  const pineGrain = detailOf(imageOf(art.pine), { gain: 1.5 });
  const linenTooth = detailOf(imageOf(art.linen), { gain: 1.25, centre: 254 });
  const cloth = imageOf(art.banner);
  /** A kraft card's base: the flat kraft colour with the kraft print's fibre in it (the old felt mottle without it). */
  const kraftBase = (P, color, felt = 0.45) => {
    P.fill(color);
    if (kraftGrain) P.draw((g) => tilePrint(g, kraftGrain, { units: 3.4, mode: 'soft-light', rect: [P.box.x0 - 1, P.box.y0 - 1, P.box.w + 2, P.box.h + 2] }));
    else if (felt) P.felt(felt);
  };
  PAPER_LIGHT.trans.value = 0.12; PAPER_LIGHT.transTint.value.set('#fff1dc');
  const paper = sheetTextures(renderer, { color: '#f6efe2', seed: 7, unitsPerTile: 2.4 });
  const r = rng(course.seed * 131 + 5);
  const range = (a, b) => a + r() * (b - a);
  const card = (pts, paint, o = {}) => makeCard(pts, { paint, paper, thickness: 0.06, edgeWidth: 0.05, pxPerUnit: 48, contact: CONTACT, back: 'mirror', ...o });

  // ---- the slope: one sheet of white cardstock folded into big facets. Every facet is its own flat panel: the ones
  // turned to the key stay white, the ones turned away take a soft lilac shade, so the creases read from any distance.
  // The sheet itself is quiet (no mottle, no speckle): only long pale fibres and faint grooming lines. ---------------
  const X0 = -156, X1 = 156, DX = 6, D0 = -150, D1 = course.length + 570, DD = 6;
  const cols = Math.round((X1 - X0) / DX) + 1, rows = Math.round((D1 - D0) / DD) + 1;
  const snowTex = sheetTextures(renderer, { color: '#f6f4ee', seed: 11, unitsPerTile: 7, strength: 1.1, fibres: 0, mottle: 0, grain: 0.004, tooth: 0.008, inclusions: 0,
    draw: (g, S) => {
      const q = rng(5);
      // the linen tooth of the sheet: a faint multiply of the linen print's weave (pits a little darker, the rest
      // untouched), under everything printed on the snow. It also goes into the normal map below.
      if (linenTooth) { g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = g.createPattern(linenTooth, 'repeat'); g.fillRect(0, 0, S, S); g.restore(); }
      g.lineCap = 'round';
      // long soft fibres of the sheet (pale lilac and white, wrapped so the tile repeats cleanly)
      for (let i = 0; i < 150; i++) {
        const x = q() * S, y = q() * S, a = (q() - 0.5) * 0.5 + (q() < 0.3 ? Math.PI / 2 : 0), len = 14 + q() * 46, bend = (q() - 0.5) * len * 0.35;
        const dx = Math.cos(a) * len, dy = Math.sin(a) * len;
        g.strokeStyle = q() < 0.6 ? `rgba(150,160,220,${0.07 + q() * 0.05})` : `rgba(255,255,255,${0.25 + q() * 0.25})`; g.lineWidth = 0.8 + q() * 0.9;
        for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + dx / 2 - dy / len * bend, y + oy + dy / 2 + dx / len * bend, x + ox + dx, y + oy + dy); g.stroke(); }
      }
      // groomed corduroy down the fall line: a faint lilac furrow every half metre with a scuffed white ridge beside it,
      // and every fourth one pressed a little deeper (the groomer's track), so the stripes still read at chase distance
      for (let i = 0; i < 14; i++) {
        const x = (i + 0.5) * S / 14, deep = i % 4 === 1;
        g.fillStyle = `rgba(124,138,216,${(deep ? 0.12 : 0.055) + q() * 0.02})`; g.fillRect(x - (deep ? 4 : 2.5), 0, deep ? 8 : 5, S);
        g.fillStyle = `rgba(255,255,255,${deep ? 0.45 : 0.26})`; g.fillRect(x + (deep ? 4 : 2.5), 0, 2, S);
      }
    } });
  // Bin static sheet triangles by distance once. Each print still takes one draw call,
  // with only the visible stretch submitted (including enough bare snow to meet the horizon).
  const ranges = [];
  function windowGeometry(geo, ahead) {
    const positions = geo.getAttribute('position'), chunk = 192, bins = [];
    const first = Math.floor(D0 / chunk);
    for (let v = 0; v < positions.count; v += 3) {
      const bin = Math.max(0, Math.floor(-positions.getZ(v) / chunk) - first);
      (bins[bin] ||= []).push(v, v + 1, v + 2);
    }
    const index = positions.count > 65535 ? new Uint32Array(positions.count) : new Uint16Array(positions.count);
    const offsets = [0];
    for (const bin of bins) {
      const start = offsets.at(-1);
      if (bin) index.set(bin, start);
      offsets.push(start + (bin?.length || 0));
    }
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    ranges.push({ geo, offsets, first, chunk, ahead });
  }
  const heights = new Float32Array(cols * rows), diag = new Uint8Array(cols * rows);
  {
    const px = new Float32Array(cols * rows), q = rng(course.seed * 17 + 3);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = X0 + i * DX, d = D0 + j * DD, k = j * cols + i;
      const u = Math.max(0, Math.abs(x - centreX(d)) - HALF_W + 2);
      const pad = course.ramps.some((p) => d > p.d - 24 && d < p.d + p.len + 6 && Math.abs(x - p.x) < p.w / 2 + 7)   // pressed flat where a ramp is glued on
        || course.gates.some((g) => Math.abs(d - g.d) < 7 && Math.abs(x - g.x) < g.half + 7);                          // and where a gate's ground chevron lies
      const rough = pad ? 0.015 : 0.15 + Math.min(1, u / 14) * 0.8;
      heights[k] = baseY(d, x) + (q() - 0.5) * 2 * rough; px[k] = u;
      diag[k] = q() < 0.5 ? 1 : 0;
    }
    const nTri = (cols - 1) * (rows - 1) * 2;
    const pos = new Float32Array(nTri * 9), uv = new Float32Array(nTri * 6), colr = new Float32Array(nTri * 9);
    // paper tones, lit side to shaded side (values above 1 keep the lit panels a clean white under the warm key)
    const TONES = [[1.09, 1.08, 1.045], [1.015, 1.015, 1.01], [0.905, 0.93, 1.04], [0.815, 0.865, 1.05], [0.72, 0.79, 1.05]];   // five clear value steps
    const KEY = new THREE.Vector3(-0.78, 0.92, 0.5).normalize(), FLATN = new THREE.Vector3(0, 1, -SLOPE).normalize(), base = FLATN.dot(KEY);
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3();
    let t = 0;
    const tri = (ia, ja, ib, jb, ic, jc) => {
      const P3 = [[ia, ja, A], [ib, jb, B], [ic, jc, C]];
      let off = 0;
      for (const [i, j, V] of P3) { const k = j * cols + i; V.set(X0 + i * DX, heights[k], -(D0 + j * DD)); off += px[k] / 3; }
      N.subVectors(B, A).cross(C.clone().sub(A)).normalize(); if (N.y < 0) N.negate();
      // how far this panel is turned from the key, stretched so the gentle piste folds still show, plus a little chance
      const turn = (base - N.dot(KEY)) * (off < 3 ? 30 : 9) + (q() - 0.5) * 1.5 + Math.min(1, off / 16) * 0.5;
      const tone = TONES[Math.max(0, Math.min(TONES.length - 1, Math.round(1.2 + turn * 1.5)))];
      for (const [, , V] of P3) {
        pos[t * 3] = V.x; pos[t * 3 + 1] = V.y; pos[t * 3 + 2] = V.z; uv[t * 2] = V.x; uv[t * 2 + 1] = -V.z;
        colr[t * 3] = tone[0]; colr[t * 3 + 1] = tone[1]; colr[t * 3 + 2] = tone[2]; t++;
      }
    };
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
      if (diag[j * cols + i]) { tri(i, j, i + 1, j, i + 1, j + 1); tri(i, j, i + 1, j + 1, i, j + 1); }
      else { tri(i, j, i + 1, j, i, j + 1); tri(i + 1, j, i + 1, j + 1, i, j + 1); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(colr, 3)); geo.computeVertexNormals();
    windowGeometry(geo, 2000);
    const mat = paperMaterial({ map: snowTex.map, normalMap: snowTex.normalMap, normalScale: 0.12, vertexColors: true });
    mat.flatShading = true;
    const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'slope';
    scene.add(mesh);

    // the fold creases: every fold of the sheet near the piste gets a thin scored line, lying on both of its panels.
    // Valley folds are deep lilac (the sheet shades itself there), mountain folds a bright scuffed white.
    const info = (ia, ja, ib, jb, ic, jc) => {
      A.set(X0 + ia * DX, heights[ja * cols + ia], -(D0 + ja * DD)); B.set(X0 + ib * DX, heights[jb * cols + ib], -(D0 + jb * DD)); C.set(X0 + ic * DX, heights[jc * cols + ic], -(D0 + jc * DD));
      const n = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A)).normalize(); if (n.y < 0) n.negate();
      return { n, c: new THREE.Vector3().add(A).add(B).add(C).multiplyScalar(1 / 3) };
    };
    const faces = (i, j) => (diag[j * cols + i]
      ? { a: info(i, j, i + 1, j, i + 1, j + 1), b: info(i, j, i + 1, j + 1, i, j + 1), bottom: 'a', right: 'a', top: 'b', left: 'b' }
      : { a: info(i, j, i + 1, j, i, j + 1), b: info(i + 1, j, i + 1, j + 1, i, j + 1), bottom: 'a', left: 'a', top: 'b', right: 'b' });
    const cp = [], cc = [];
    const E0 = new THREE.Vector3(), E1 = new THREE.Vector3(), along = new THREE.Vector3(), side = new THREE.Vector3();
    const VALLEY = [0.5, 0.58, 1.0], RIDGE = [1.1, 1.1, 1.08];   // valley folds: a cool blue-lilac (the sheet shades itself there)
    const crease = (i0, j0, i1, j1, f1, f2) => {
      const bend = Math.acos(Math.min(1, f1.n.dot(f2.n)));
      if (bend < 0.028) return;
      const valley = side.subVectors(f2.c, f1.c).dot(f1.n) > 0, k = Math.min(1, bend / 0.09), w = (valley ? 0.07 + 0.1 * k : 0.035 + 0.035 * k);
      E0.set(X0 + i0 * DX, heights[j0 * cols + i0], -(D0 + j0 * DD)); E1.set(X0 + i1 * DX, heights[j1 * cols + i1], -(D0 + j1 * DD)); along.subVectors(E1, E0).normalize();
      const tone = valley ? VALLEY.map((v) => 1 + (v - 1) * (0.5 + 0.5 * k)) : RIDGE;
      // one strip across the fold, lifted just clear of both panels
      side.crossVectors(N.addVectors(f1.n, f2.n).normalize(), along).normalize();
      const lift = 0.016 + w * Math.sin(bend / 2), up = N.clone().multiplyScalar(lift);
      const a0 = E0.clone().add(up).addScaledVector(side, -w), a1 = E1.clone().add(up).addScaledVector(side, -w), b0 = E0.clone().add(up).addScaledVector(side, w), b1 = E1.clone().add(up).addScaledVector(side, w);
      for (const v of [a0, a1, b1, a0, b1, b0]) { cp.push(v.x, v.y, v.z); cc.push(tone[0], tone[1], tone[2]); }
    };
    for (let j = 1; j < rows - 2; j++) {
      const d = D0 + j * DD;
      if (d < -30 || d > course.length + 90) continue;
      const c0 = centreX(d);
      for (let i = 1; i < cols - 2; i++) {
        if (Math.abs(X0 + (i + 0.5) * DX - c0) > HALF_W + 9) continue;
        const f = faces(i, j);
        crease(diag[j * cols + i] ? i : i + 1, j, diag[j * cols + i] ? i + 1 : i, j + 1, f.a, f.b);   // the cell's own diagonal fold
        const below = faces(i, j - 1), leftCell = faces(i - 1, j);
        crease(i, j, i + 1, j, below[below.top], f[f.bottom]);
        crease(i, j, i, j + 1, leftCell[leftCell.right], f[f.left]);
      }
    }
    const cgeo = new THREE.BufferGeometry();
    cgeo.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); cgeo.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3)); cgeo.computeVertexNormals();
    windowGeometry(cgeo, 530);
    const cmat = paperMaterial({ vertexColors: true, side: THREE.DoubleSide }); cmat.polygonOffset = true; cmat.polygonOffsetFactor = -2; cmat.polygonOffsetUnits = -2;
    const creases = new THREE.Mesh(cgeo, cmat); creases.receiveShadow = true; creases.frustumCulled = false; creases.name = 'creases'; creases.userData.noOcclude = true; mesh.userData.noOcclude = true;
    scene.add(creases);
  }
  /** Height of the folded slope at (x, d): the same facets the mesh draws. */
  function groundY(x, d) {
    const fx0 = (x - X0) / DX, fd0 = (d - D0) / DD;
    const i = Math.min(cols - 2, Math.max(0, Math.floor(fx0))), j = Math.min(rows - 2, Math.max(0, Math.floor(fd0)));
    const fx = Math.min(1, Math.max(0, fx0 - i)), fd = Math.min(1, Math.max(0, fd0 - j));
    const A = heights[j * cols + i], B = heights[j * cols + i + 1], C = heights[(j + 1) * cols + i], D = heights[(j + 1) * cols + i + 1];
    if (diag[j * cols + i]) return fx >= fd ? A + (B - A) * fx + (D - B) * fd : A + (C - A) * fd + (D - C) * fx;
    return fx + fd <= 1 ? A + (B - A) * fx + (C - A) * fd : D + (C - D) * (1 - fx) + (B - D) * (1 - fd);
  }

  // ---- pop-ups: instanced pieces and single hinged pieces share one schedule -------------------------------------
  const pops = [];            // { key (d - reach), d, apply(p), hash, size, state }
  const active = [];
  let pointer = 0, sorted = false, byD = null, viewI = 0, hideI = 0, gateI = 0;
  const hinged = [], gateItems = [];
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _qt = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _s = new THREE.Vector3(), _p = new THREE.Vector3(), XAXIS = new THREE.Vector3(1, 0, 0);
  const dirty = new Set();
  const byRef = new Map();    // course obstacle -> its pop item (a crash knocks the tree flat on its hinge)
  /** rad and depth are the standing card's half-width and half-depth, including overlapping panels. */
  function addInstance(mesh, index, x, d, yaw, scale, reach, sink = 0, ref = null, rad = null, { flat = FLAT, slope = 0, size = 0, squash = false, deep = false, depth = 0 } = {}) {
    const y = groundY(x, d) - sink;
    // squash: a folded box (a rock) does not lie back on a hinge, it is pressed flat where it stands
    const apply = squash
      ? (p) => { _e.set(0, yaw, 0); _q.setFromEuler(_e); _p.set(x, y, -d); _s.set(scale, scale * Math.max(0.05, p), scale); mesh.setMatrixAt(index, _m.compose(_p, _q, _s)); dirty.add(mesh); }
      : (p) => {
        // deep: a pine is two crossed cards. Lying back, the second card would stand on edge as a fin along the
        // fall line (taller than the skier): like a real pop-up it closes flat against the first as the piece folds.
        // item.fall (-1 | 1): it goes over sideways instead, away from the skier (its two cards are the same print,
        // so a quarter turn of the hinge does not show), laid on the slope as it lands
        if (deep && item.fall) { _e.set((-Math.PI / 2 + 0.04) * (1 - p), yaw - item.fall * Math.PI / 2, 0); _q.setFromEuler(_e).premultiply(_qt.setFromAxisAngle(XAXIS, -SLOPE_A * (1 - p))); }
        else {
          _e.set(flat * (1 - p), yaw, 0);
          _q.setFromEuler(_e);
          if (slope) _q.premultiply(_qt.setFromAxisAngle(XAXIS, -slope));
        }
        _p.set(x, y, -d); _s.set(scale, scale, deep ? scale * Math.min(1, Math.max(0.015, p)) : scale);
        mesh.setMatrixAt(index, _m.compose(_p, _q, _s)); dirty.add(mesh);
      };
    const item = { key: d - reach, d, apply, hash: r(), size, x, rad, depth: deep ? rad : depth, deep, fall: 0 };
    if (ref) byRef.set(ref, item);
    pops.push(item);
    return item;
  }
  /** Hinge a piece on the slope at (x, d), turned by yaw; it lies back flat until the skier comes within reach. */
  function addHinged(obj, x, d, yaw = 0, reach = 125, size = 0.4, lift = 0, rad = null, flat = FLAT, depth = 0) {
    const g = new THREE.Group(), pivot = new THREE.Group();
    g.position.set(x, groundY(x, d) + lift, -d); g.rotation.y = yaw; g.add(pivot); pivot.add(obj); scene.add(g); g.name = obj.name || 'hinged';
    g.visible = false;   // not drawn until the skier comes within reach, nor once it is far behind (a long course, few draw calls)
    const item = { key: d - reach, d, apply: (p) => { pivot.rotation.x = flat * (1 - p); }, hash: r(), size, x, group: g, rad, depth };
    pops.push(item); hinged.push(item);
    return item;
  }
  function resetPops(skierD, time, intro = false) {
    if (!sorted) { pops.sort((a, b) => a.key - b.key); hinged.sort((a, b) => a.d - b.d); sorted = true; }
    active.length = 0;
    for (const it of pops) { it.fall = 0; if (it.open0) it.open = it.open0; it.apply(0); it.t0 = null; it.mode = null; it.up = false; it.down = false; it.stay = false; if (it.group) it.group.visible = false; }
    pointer = 0; viewI = 0; hideI = 0; gateI = gateItems.findIndex((it) => it.d > skierD - 3); if (gateI < 0) gateI = gateItems.length;
    updatePops(skierD, time, intro ? 'intro' : 'reset');
  }
  function updatePops(skierD, time, mode = null) {
    while (pointer < pops.length && pops[pointer].key <= skierD) {
      const it = pops[pointer++], dist = it.d - skierD, reach = it.d - it.key;
      it.up = true; if (it.group) it.group.visible = true;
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
      let done = t > 1.3;
      if (it.mode === 'knock') {          // slapped flat (fast, with one small bounce), lies there, then springs back up
        const f = t / 0.16;
        if (f < 1) it.apply(1 - f * f);
        else if (t < it.hold || it.stay) it.apply(Math.max(0, 0.07 * Math.exp(-(t - 0.16) * 9) * Math.abs(Math.sin((t - 0.16) * 21))));
        else it.apply(popCurve(t - it.hold));
        done = it.stay ? t > it.hold : t > it.hold + 1.3;
        if (done && it.stay) { it.apply(0); it.down = true; }
      } else if (it.mode === 'fold') {    // slapped flat for good: a gate the skier has been through, a prop the camera would fly through
        const f = t / it.dur;
        if (f < 1) it.apply(1 - f * f);
        else if (it.under) it.apply(-it.under * Math.min(1, (t - it.dur) / 0.07));   // on through the snow: put away under the page
        else it.apply(Math.max(0, (it.bounce ?? 0.06) * Math.exp(-(t - it.dur) * 9) * Math.abs(Math.sin((t - it.dur) * 21))));
        done = t > it.dur + (it.under ? 0.07 : 0.5);
        if (done) { it.apply(it.under ? -it.under : 0); it.down = true; if (it.under && it.group) it.group.visible = false; }
      } else if (it.mode === 'flutter') { // a passing skier's wake: the card rocks on its hinge and settles
        it.apply(1 - it.amp * Math.exp(-4.2 * t) * Math.sin(15 * t)); done = t > 1.2;
        if (done) it.apply(1);
      } else it.apply(popCurve(t));
      if (done) { it.mode = null; active[k] = active[active.length - 1]; active.pop(); }
    }
    while (hideI < hinged.length && hinged[hideI].d < skierD - 45) hinged[hideI++].group.visible = false;
    for (const m of dirty) m.instanceMatrix.needsUpdate = true;
    dirty.clear();
  }

  // Pieces that stand by the hundred are instanced, and each kind is cut into stretches of the course: a stretch far
  // ahead (its pieces still lie flat), one already passed, or one outside the shadow's reach is not drawn at all.
  const stretches = [];
  function byStretch(geometry, material, list, name, each, { shadow = true } = {}) {
    for (const [d0, items] of groupByStretch(list)) {
      const im = new THREE.InstancedMesh(geometry, material, items.length), mid = d0 + STRETCH / 2;
      im.castShadow = shadow; im.receiveShadow = true; im.name = name;
      im.boundingSphere = new THREE.Sphere(new THREE.Vector3(centreX(mid), baseY(mid, centreX(mid)) + 8, -mid), Math.hypot(STRETCH / 2 + 10, 78));   // set by hand: the pieces move on their hinges
      items.forEach((o, i) => each(im, i, o));
      scene.add(im); stretches.push({ im, d0, d1: d0 + STRETCH });
    }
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
      // the watercolour wash of the pine print, in each tier's own green (the trunk stays plain card)
      if (pineGrain) P.draw((g) => { g.beginPath(); for (const t of T) { g.moveTo(-t.w - 0.1, t.y0); g.lineTo(t.w + 0.1, t.y0); g.lineTo(0, t.top + 0.25); g.closePath(); } tilePrint(g, pineGrain, { units: 3.6, mode: 'soft-light', offset: [seed * 0.37, 0] }); });
      // a cap of paper snow on the top tier
      const t = T[tiers - 1], k = 0.42;
      P.layer([[-t.w * k, H - (H - t.y0) * k], [-t.w * k * 0.4, H - (H - t.y0) * k * 1.25], [0, H - (H - t.y0) * k * 0.95], [t.w * k * 0.5, H - (H - t.y0) * k * 1.3], [t.w * k, H - (H - t.y0) * k], [0, H + 0.2]], '#f7f4ec', { lip: 0.6, shadow: 1, depth: 1.2 });
    };
    const c = makeCard(pts, { paint, paper, thickness: 0.05, edgeWidth: 0.06, pxPerUnit: 44, contact: CONTACT, back: false, seed });
    const face = c.material[0]; face.side = THREE.DoubleSide;
    const a = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))));
    const b = a.clone().rotateY(Math.PI / 2);
    return { geometry: mergeGeometries([a, b]), material: face, halfWidth: W / 2 };
  }
  const pineKinds = [];
  COL.pines.forEach((g, i) => { pineKinds.push(pine(3, 5.2, 3.4, g, 20 + i), pine(4, 6.2, 3.1, g, 30 + i)); });
  const allTrees = [...course.obstacles.filter((o) => o.kind === 'tree'), ...course.decor.filter((o) => o.kind === 'tree')];
  pineKinds.forEach((k, v) => {
    byStretch(k.geometry, k.material, allTrees.filter((t) => t.v % pineKinds.length === v), `pines-${v}`,
      (mesh, i, t) => addInstance(mesh, i, t.x, t.d, range(-0.5, 0.5), t.scale, Math.abs(t.x - centreX(t.d)) < HALF_W ? 130 : 215, 0.05, t, k.halfWidth * t.scale, { size: 0.3, deep: true }));
  });

  // ---- rocks: folded grey card boulders --------------------------------------------------------------------------
  {
    const rocks = [...course.obstacles.filter((o) => o.kind === 'rock'), ...course.decor.filter((o) => o.kind === 'rock')];
    // a folded boulder: grey card facets, and the facets that face the sky are capped with white paper snow
    const geo = new THREE.DodecahedronGeometry(1, 0); geo.scale(1.05, 0.8, 0.9); geo.translate(0, 0.42, 0); geo.computeVertexNormals();
    {
      const n = geo.attributes.normal, col = new Float32Array(n.count * 3), grey = new THREE.Color(COL.rock), dark = new THREE.Color('#7f86a0'), snow = new THREE.Color('#fbfaf6');
      for (let i = 0; i < n.count; i += 3) { const ny = (n.getY(i) + n.getY(i + 1) + n.getY(i + 2)) / 3, c = ny > 0.55 ? snow : ny < -0.1 ? dark : grey; for (let k = 0; k < 3; k++) col.set([c.r, c.g, c.b], (i + k) * 3); }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    const mat = paperMaterial({ color: '#ffffff', map: paper.map, normalMap: paper.normalMap, normalScale: 0.6, vertexColors: true }); mat.flatShading = true;
    byStretch(geo, mat, rocks, 'rocks', (mesh, i, o) => addInstance(mesh, i, o.x, o.d, range(0, 6), o.scale, 130, 0.1, o.r ? o : null, 1.05 * o.scale, { squash: true, size: 0.3, depth: 1.05 * o.scale }));
  }

  // ---- slalom gates: ONE design. Two tall striped card poles, a pennant arch between them (cream arrows pointing
  // down into the gap), a pennant flying off each pole, and a fat chevron of the same card lying on the snow in the
  // gap. Red and blue alternate. A gate you have been through folds flat on its hinge, away from you. ------------------
  {
    const half = GATE_HALF, xp = half + GATE_POLE, xi = xp - 0.22, xo = xp + 0.22, yb = 4.05, yt = 4.95, cap = 0.3, tooth = 0.7, NT = 8, tw = (xi * 2) / NT;
    // the card is cut down the middle of the arch: each half stands on its own pole (this is the right half; the left
    // one is the same card mirrored). Closed, the two make one arch; a skier coming through swings them open like doors.
    const pts = [[0, yb]];
    for (let k = NT / 2; k < NT; k++) pts.push([-xi + (k + 0.5) * tw, yb - tooth], [-xi + (k + 1) * tw, yb]);
    pts.push([xi, 0], [xo, 0], [xo, yt - 1.15], [xo + 1.6, yt - 0.55], [xo, yt + 0.05], [xo, yt + cap], [xi, yt + cap], [xi, yt], [0, yt]);
    const gateCard = (base) => card(pts, (P) => {
      const deep = P2.shade(base, -0.2), cream = '#f6ecd2';
      P.fill(cream); P.felt(0.3);
      // the poles: bold bands of the gate's colour
      P.layer((g) => { for (const sx of [-1, 1]) for (let y = 0; y < yt + cap; y += 1.3) g.fillRect(sx > 0 ? xi : -xo, y, xo - xi, 0.72); }, base, { lip: 0.5, shadow: 0.6 });
      // the arch: a band of colour with its pennant teeth, every other tooth cream
      P.layer((g) => { g.beginPath(); g.moveTo(-xi, yt); g.lineTo(-xi, yb); for (let k = 0; k < NT; k++) { g.lineTo(-xi + (k + 0.5) * tw, yb - tooth); g.lineTo(-xi + (k + 1) * tw, yb); } g.lineTo(xi, yt); g.fill(); }, base, { lip: 0.8, shadow: 1.1, depth: 1.3 });
      P.layer((g) => { for (let k = 1; k < NT; k += 2) { g.beginPath(); g.moveTo(-xi + k * tw + 0.07, yb); g.lineTo(-xi + (k + 0.5) * tw, yb - tooth + 0.09); g.lineTo(-xi + (k + 1) * tw - 0.07, yb); g.fill(); } }, cream, { lip: 0.4, shadow: 0.5 });
      P.layer((g) => { g.fillRect(-xi, yt - 0.13, xi * 2, 0.13); }, deep, { lip: 0.2, shadow: 0.3 });
      // cream arrows on the band: this way, down through the gap (the middle one is cut in two by the seam)
      P.layer((g) => { for (let k = -2; k <= 2; k++) { const cx = k * 1.75, y1 = yt - 0.22, y0 = yb + 0.1, w = 0.52; g.beginPath(); g.moveTo(cx - w, y1); g.lineTo(cx, y1 - 0.24); g.lineTo(cx + w, y1); g.lineTo(cx + w, y1 - 0.26); g.lineTo(cx, y0); g.lineTo(cx - w, y1 - 0.26); g.fill(); } }, cream, { lip: 0.4, shadow: 0.6 });
      // the pennants flying off the poles
      P.layer((g) => { for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(sx * xo, yt - 1.15); g.lineTo(sx * (xo + 1.6), yt - 0.55); g.lineTo(sx * xo, yt + 0.05); g.fill(); } }, base, { lip: 0.8, shadow: 0.9 });
      P.layer((g) => { for (const sx of [-1, 1]) { g.beginPath(); g.moveTo(sx * (xo + 0.12), yt - 0.86); g.lineTo(sx * (xo + 0.85), yt - 0.55); g.lineTo(sx * (xo + 0.12), yt - 0.24); g.fill(); } }, cream, { lip: 0.3, shadow: 0.4 });
      P.layer((g) => { for (const sx of [-1, 1]) g.fillRect(sx > 0 ? xi - 0.06 : -xo - 0.06, yt + cap - 0.2, xo - xi + 0.12, 0.2); }, deep, { lip: 0.3, shadow: 0.4 });
    }, { pxPerUnit: 44, seed: base === COL.red ? 41 : 42, thickness: 0.09, edgeWidth: 0.06 });
    // the ground chevron: lies on the snow in the gap, pointing down the hill
    const cw = half - 0.15, matCard = (base) => card([[-cw, 0], [0, 1.5], [cw, 0], [cw, 1.25], [0, 2.75], [-cw, 1.25]], (P) => {
      P.fill(base); P.felt(0.3);
      P.draw((g) => { g.fillStyle = 'rgba(255,240,220,0.17)'; g.beginPath(); g.moveTo(-cw, 0); g.lineTo(0, 1.5); g.lineTo(0, 2.75); g.lineTo(-cw, 1.25); g.fill(); });
      P.layer((g) => { for (const sx of [-1, 1]) for (const u of [0.3, 0.62]) { const x0 = sx * cw * u, x1 = sx * cw * (u + 0.13), y = (x) => 1.5 * (1 - Math.abs(x) / cw); g.beginPath(); g.moveTo(x0, y(x0) + 0.2); g.lineTo(x1, y(x1) + 0.2); g.lineTo(x1, y(x1) + 1.05); g.lineTo(x0, y(x0) + 1.05); g.fill(); } }, '#f6ecd2', { lip: 0.3, shadow: 0.4 });
    }, { pxPerUnit: 40, contact: null, folds: [], seed: base === COL.red ? 43 : 44, thickness: 0.05 });
    const kinds = { red: gateCard(COL.red), blue: gateCard(COL.blue) }, mats = { red: matCard(COL.red), blue: matCard(COL.blue) };
    // what the view check samples of a half (its outline, and points up the pole and along the arch)
    const probe = [...pts, [xp, 1.2], [xp, 2.4], [xp, 3.6], [xi * 0.5, yt - 0.4], [xi * 0.25, yb], [xi * 0.75, yb]];
    const OPEN = 1.15;   // radians each half swings outward as it goes down: it lands outside its own pole, clear of the gap
    for (const gate of course.gates) {
      // it lies down along the snow that is really there (the piste rolls a little)
      const drop = Math.atan((groundY(gate.x, gate.d) - groundY(gate.x, gate.d + yt + cap)) / (yt + cap));
      for (const sd of [-1, 1]) {
        const src = kinds[gate.color], m = new THREE.Mesh(src.geometry, src.material); m.castShadow = m.receiveShadow = true; m.name = 'gate';
        // three hinges, one inside the other: the page's own tilt (so the flat card lies IN the slope), the door swing
        // about the pole, the fold-down. Standing (p = 1) all three are zero: the card is upright, square to the fall line.
        const tilt = new THREE.Group(), swing = new THREE.Group(), pivot = new THREE.Group(), px = gate.x + sd * xp;
        tilt.name = 'gate'; tilt.position.set(px, groundY(px, gate.d), -gate.d); tilt.add(swing); swing.add(pivot); pivot.add(m); scene.add(tilt); tilt.visible = false;
        m.scale.x = sd; m.position.x = -sd * xp;
        const it = { key: gate.d - 140, d: gate.d, hash: r(), size: sd > 0 ? 0.5 : 0, x: px, group: tilt, rad: null, depth: 0, gate, mesh: m, side: sd, px, open0: OPEN, open: OPEN, under: 0.16, probe, outline: pts };
        // p < 0: past flat, down through the slit in the page (a gate you have been through is put away under the snow)
        it.apply = (p) => { const q = 1 - p, qc = Math.min(1, Math.max(0, q)); tilt.rotation.x = -drop * qc; swing.rotation.y = -sd * it.open * qc; pivot.rotation.x = (-Math.PI / 2 + 0.012) * q; };
        pops.push(it); hinged.push(it); gateItems.push(it);
      }
    }
    for (const color of ['red', 'blue']) {
      const list = course.gates.filter((g) => g.color === color), im = new THREE.InstancedMesh(mats[color].geometry, mats[color].material, list.length);
      im.receiveShadow = true; im.castShadow = false; im.frustumCulled = false; im.userData.noOcclude = true; im.name = `gate-chevrons-${color}`;
      list.forEach((gate, i) => { _e.set(-(Math.PI / 2 + SLOPE_A), 0, 0); _q.setFromEuler(_e); _p.set(gate.x, baseY(gate.d, gate.x) + 0.07, -gate.d + 0.6); _s.setScalar(1); im.setMatrixAt(i, _m.compose(_p, _q, _s)); });
      scene.add(im);
    }
  }

  // ---- prints on the snow: everything painted or cast onto the sheet is cut to the facets it lies on (each piece is
  // clipped against the folded slope's own triangles, so it bends over every crease with the sheet and never sinks
  // into it) and all of it goes into ONE static mesh: the racing line (chevrons in the colour of the gate they lead to,
  // a stencilled blue dash between them), and the long lilac shadows the pines throw across the piste edges. ---------
  {
    const pos = [], col = [], uv = [];
    const clipHalf = (poly, ax, ad, nx, nd) => {   // keep the side of the line through (ax, ad) that (nx, nd) points to
      const out = [];
      for (let k = 0; k < poly.length; k++) {
        const P0 = poly[k], P1 = poly[(k + 1) % poly.length], s0 = (P0[0] - ax) * nx + (P0[1] - ad) * nd, s1 = (P1[0] - ax) * nx + (P1[1] - ad) * nd;
        if (s0 >= 0) out.push(P0);
        if ((s0 >= 0) !== (s1 >= 0)) { const t = s0 / (s0 - s1); out.push([P0[0] + (P1[0] - P0[0]) * t, P0[1] + (P1[1] - P0[1]) * t]); }
      }
      return out;
    };
    /** Lay a convex polygon ([[x, d], ...]) on the slope in one ink ([r, g, b] as the paper's tone). */
    const drape = (poly, ink, lift = 0.03) => {
      let xa = Infinity, xb = -Infinity, da = Infinity, db = -Infinity;
      for (const [x, d] of poly) { xa = Math.min(xa, x); xb = Math.max(xb, x); da = Math.min(da, d); db = Math.max(db, d); }
      const i0 = Math.max(0, Math.floor((xa - X0) / DX)), i1 = Math.min(cols - 2, Math.floor((xb - X0) / DX)), j0 = Math.max(0, Math.floor((da - D0) / DD)), j1 = Math.min(rows - 2, Math.floor((db - D0) / DD));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x0 = X0 + i * DX, x1 = x0 + DX, d0 = D0 + j * DD, d1 = d0 + DD;
        const tris = diag[j * cols + i] ? [[[x0, d0], [x1, d0], [x1, d1]], [[x0, d0], [x1, d1], [x0, d1]]] : [[[x0, d0], [x1, d0], [x0, d1]], [[x1, d0], [x1, d1], [x0, d1]]];
        for (const T of tris) {
          let out = poly;
          for (let e = 0; e < 3 && out.length >= 3; e++) {
            const A = T[e], B = T[(e + 1) % 3], C = T[(e + 2) % 3];
            let nx = -(B[1] - A[1]), nd = B[0] - A[0];
            if ((C[0] - A[0]) * nx + (C[1] - A[1]) * nd < 0) { nx = -nx; nd = -nd; }
            out = clipHalf(out, A[0], A[1], nx, nd);
          }
          if (out.length < 3) continue;
          // the piece faces up: (x, d) runs clockwise seen from above when its signed area is positive
          let area = 0; for (let k = 0; k < out.length; k++) { const P0 = out[k], P1 = out[(k + 1) % out.length]; area += P0[0] * P1[1] - P1[0] * P0[1]; }
          if (Math.abs(area) < 1e-4) continue;
          if (area < 0) out = out.slice().reverse();
          for (let k = 1; k < out.length - 1; k++) for (const [x, d] of [out[0], out[k], out[k + 1]]) { pos.push(x, groundY(x, d) + lift, -d); col.push(ink[0], ink[1], ink[2]); uv.push(x, d); }
        }
      }
    };
    const tone = (hex, k = 1) => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };

    // the pines' shadows: every pine near the piste throws a long cut shadow away from the key (three stacked tiers
    // and a trunk, like the pine itself), further than the real shadow map reaches. Laid first: the line is printed over them.
    {
      const L = new THREE.Vector3(...theme.keyDir).normalize(), reach = Math.min(2.6, 1.45 / Math.max(0.3, L.y / Math.hypot(L.x, L.z)));
      const sdir = [-L.x, L.z], sl = Math.hypot(sdir[0], sdir[1]) || 1, ux = sdir[0] / sl, ud = sdir[1] / sl, vx = ud, vd = -ux;
      const ink = tone(P2.mix('#ffffff', theme.shadow, 0.62), 1.02);
      const at = (t, a, b) => [t.x + ux * a + vx * b, t.d + ud * a + vd * b];
      let n = 0;
      for (const t of course.decor) {
        if (t.kind !== 'tree') continue;
        const off = Math.abs(t.x - centreX(t.d));
        if (off > HALF_W + 13 || off < HALF_W - 2 || t.d < -20 || t.d > course.length + 60) continue;
        const tall = (t.v % 2 ? 6.2 : 5.2) * t.scale, len = Math.min(14, tall * reach), w = (t.v % 2 ? 1.55 : 1.7) * t.scale;
        drape([at(t, 0, -0.2), at(t, len * 0.16, -0.2), at(t, len * 0.16, 0.2), at(t, 0, 0.2)], ink, 0.022);
        for (const [a0, a1, k] of [[0.12, 0.6, 1], [0.36, 0.82, 0.8], [0.58, 1, 0.58]]) drape([at(t, len * a0, -w * k), at(t, len * a1, 0), at(t, len * a0, w * k)], ink, 0.022);
        n++;
      }
      void n;
    }

    // the racing line
    const w = 0.78, th = 0.42, len = 0.7, inks = { red: tone('#e2574b'), blue: tone('#3f74cf') }, paint = tone('#8fb6f2');
    const spots = [];
    for (let d = 26; d < course.length - 6; d += 3.6) {
      const gate = course.gates.find((g) => g.d > d - 4);
      if (gate && Math.abs(gate.d - d) < 4) continue;                                           // the gate's own big chevron lies here
      if (course.ramps.some((p) => p.line === 'main' && d > p.d - 17 && d < p.d + p.len + 3)) continue;              // the ramp has its own arrows
      const x = course.lineX(d);
      if (course.mogulCells.get(cellOf(d))?.some((m) => Math.abs(m.d - d) < m.r + 0.7 && Math.abs(m.x - x) < m.r + 0.7)) continue;
      spots.push({ d, x, color: gate ? gate.color : 'red' });
    }
    spots.forEach((sp, i) => {
      let fx = course.lineX(sp.d + 1) - course.lineX(sp.d - 1), fd = 2; const fl = Math.hypot(fx, fd); fx /= fl; fd /= fl;
      const at = (a, b) => [sp.x + fd * a + fx * b, sp.d - fx * a + fd * b];   // a across (to the right), b along the line (downhill)
      const ink = inks[sp.color];
      drape([at(-w, 0), at(0, len), at(0, len + th), at(-w, th)], ink, 0.045);
      drape([at(0, len), at(w, 0), at(w, th), at(0, len + th)], ink, 0.045);
      // the stencil: a dash of blue paint between this chevron and the next, one corner cut
      if (spots[i + 1] && spots[i + 1].d - sp.d < 3.7) drape([at(-0.3, 1.55), at(0.3, 1.55), at(0.3, 3.0), at(0.12, 3.2), at(-0.3, 3.2)], paint, 0.04);
    });
    // the way in to every kicker: three fat red chevrons. Each is cut to the snow's own facets like the rest of the
    // prints, so it lies flush on the surface and takes its normal, on the flat and on a banked side line alike (v1.6
    // laid rigid cards on the base slope: beside the park's bank kickers they floated at an angle). A cream rim under
    // the red and a lilac sliver of shade keep it reading as a piece of cut card, not paint.
    {
      const red = tone(COL.red, 1.04), lit = tone('#e4584c', 1.06), rim = tone('#f6ecd2'), shade = tone(P2.mix('#ffffff', theme.shadow, 0.7), 1.0);
      for (const mark of kickerChevrons(course)) {
        for (const quad of chevronArms({ ...mark, x: mark.x + 0.09, d: mark.d + 0.11 }, 0.07)) drape(quad, shade, 0.024);
        for (const quad of chevronArms(mark, 0.07)) drape(quad, rim, 0.036);
        const [left, right] = chevronArms(mark);
        drape(left, lit, 0.048); drape(right, red, 0.048);
      }
    }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); lg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); lg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); lg.computeVertexNormals();
    const mat = paperMaterial({ color: '#ffffff', map: paper.map, vertexColors: true });
    mat.polygonOffset = true; mat.polygonOffsetFactor = -3; mat.polygonOffsetUnits = -3;
    windowGeometry(lg, 530);
    const mesh = new THREE.Mesh(lg, mat); mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'snow-prints'; mesh.userData.noOcclude = true;
    scene.add(mesh);
  }

  // ---- jump ramps: a folded cardstock wedge. A long gentle panel, a fold, a steep kicker with the mountain emblem;
  // kraft side flaps folded up past the deck (their inner faces are what the chase camera sees: they make it a wedge),
  // tall pennants at the lip corners, red chevrons lying on the snow on the way in. ------------------------------------
  const mountain = (g, cx, y0, w, h) => {   // the emblem: two cut peaks
    g.beginPath(); g.moveTo(cx - w / 2, y0); g.lineTo(cx - w * 0.14, y0 + h); g.lineTo(cx + w * 0.08, y0 + h * 0.52); g.lineTo(cx + w * 0.22, y0 + h * 0.74); g.lineTo(cx + w / 2, y0); g.fill();
  };
  const mountainSnow = (g, cx, y0, w, h) => {
    g.beginPath(); g.moveTo(cx - w * 0.14, y0 + h); g.lineTo(cx - w * 0.28, y0 + h * 0.6); g.lineTo(cx - w * 0.17, y0 + h * 0.7); g.lineTo(cx - w * 0.1, y0 + h * 0.56); g.lineTo(cx - w * 0.02, y0 + h * 0.72); g.fill();
    g.beginPath(); g.moveTo(cx + w * 0.22, y0 + h * 0.74); g.lineTo(cx + w * 0.13, y0 + h * 0.5); g.lineTo(cx + w * 0.22, y0 + h * 0.56); g.lineTo(cx + w * 0.31, y0 + h * 0.5); g.fill();
  };
  buildParkFeatures(scene, course, groundY, paper, stretches);
  const kickerStock = new Map();
  // Print each width once. The snow and the deck use the same distances and height
  // profile. Shear the cardstock to the local slope so the lip stays under the skis.
  function kickerParts(p) {
    const g = new THREE.Group(); g.name = 'ramp';
    const L = p.len, hw = p.w / 2;
    const Z1 = L * RAMP_FOLD.t, H1 = p.h * RAMP_FOLD.h, l1 = Math.hypot(Z1, H1), a1 = Math.atan2(H1, Z1), l2 = Math.hypot(L - Z1, p.h - H1), a2 = Math.atan2(p.h - H1, L - Z1);
    const chev = (gg, y, t, reach) => { for (const s of [-1, 1]) { gg.beginPath(); gg.moveTo(0, y + reach); gg.lineTo(s * (hw - 1.1), y); gg.lineTo(s * (hw - 1.1), y + t); gg.lineTo(0, y + reach + t); gg.fill(); } };
    // the gentle panel: cream card, two fat red chevrons pointing at the lip
    const lower = card([[-hw, 0], [hw, 0], [hw, l1], [-hw, l1]], (P) => {
      P.fill('#f3ead6'); P.felt(0.35);
      P.layer((gg) => { chev(gg, 0.7, 1.25, 1.5); chev(gg, 3.4, 1.25, 1.5); }, COL.red, { lip: 0.7, shadow: 1, depth: 1.3 });
      P.draw((gg) => { gg.fillStyle = 'rgba(90,70,40,0.16)'; gg.fillRect(-hw, l1 - 0.22, p.w, 0.22); gg.strokeStyle = 'rgba(90,70,40,0.2)'; gg.lineWidth = 0.05; for (const fx of [-hw / 3, hw / 3]) { gg.beginPath(); gg.moveTo(fx, 0); gg.lineTo(fx, l1); gg.stroke(); } });
    }, { pxPerUnit: 44, contact: null, folds: ['bottom', 'top', 'left', 'right'], back: 'kraft', seed: 60 });
    lower.rotation.x = -(Math.PI / 2 - a1); g.add(lower);
    // the kicker: steeper, so it faces the camera: blue band at the lip, the mountain emblem, red corner blocks
    const kicker = card([[-hw, 0], [hw, 0], [hw, l2], [-hw, l2]], (P) => {
      P.fill('#fbf4e2'); P.felt(0.35);
      P.layer((gg) => { gg.fillRect(-hw, l2 - 0.75, p.w, 0.75); }, COL.blue, { lip: 0.7, shadow: 0.9 });
      P.layer((gg) => { for (let x = -hw + 0.3; x < hw - 0.5; x += 1.5) gg.fillRect(x, l2 - 0.55, 0.75, 0.36); }, '#fbf4e2', { lip: 0.3, shadow: 0.4 });
      P.layer((gg) => { for (const s of [-1, 1]) { gg.beginPath(); gg.moveTo(s * hw, 0); gg.lineTo(s * (hw - 1.9), 0); gg.lineTo(s * hw, l2 - 0.95); gg.fill(); } }, COL.red, { lip: 0.7, shadow: 0.9 });
      P.layer((gg) => mountain(gg, 0, 0.45, 4.6, l2 - 1.75), COL.blue, { lip: 0.8, shadow: 1.2, depth: 1.4 });
      P.layer((gg) => mountainSnow(gg, 0, 0.45, 4.6, l2 - 1.75), '#fdfaf0', { lip: 0.4, shadow: 0.5 });
    }, { pxPerUnit: 48, contact: null, folds: ['bottom', 'top', 'left', 'right'], back: 'kraft', seed: 64 });
    kicker.position.set(0, H1, -Z1); kicker.rotation.x = -(Math.PI / 2 - a2); g.add(kicker);
    // side flaps: kraft, folded up past the deck, a red band along the top and cream arrows running up to the lip
    const r0 = 0.5, r1 = 0.85, rt = 1.25, sink = -0.35;
    const railPts = [[-0.9, sink], [L + 0.12, sink], [L + 0.12, p.h + rt], [L - 0.7, p.h + rt], [Z1, H1 + r1], [0, r0], [-0.9, 0.12]];
    const topAt = (u) => (u <= 0 ? r0 + (u / 0.9) * (r0 - 0.12) : u < Z1 ? r0 + (H1 + r1 - r0) * (u / Z1) : H1 + r1 + (p.h + rt - H1 - r1) * Math.min(1, (u - Z1) / (L - 0.7 - Z1)));
    const railPaint = (P) => {
      kraftBase(P, '#c59a5c', 0.45);
      P.draw((gg) => { gg.fillStyle = 'rgba(70,44,20,0.2)'; gg.beginPath(); gg.moveTo(0, sink); gg.lineTo(Z1, sink); gg.lineTo(Z1, H1); gg.lineTo(0, 0); gg.fill(); gg.beginPath(); gg.moveTo(Z1, sink); gg.lineTo(L, sink); gg.lineTo(L, p.h); gg.lineTo(Z1, H1); gg.fill(); });   // below the deck line: the flap's shaded foot
      P.layer((gg) => { gg.beginPath(); gg.moveTo(-0.9, 0.12); for (const u of [0, Z1, L - 0.7, L + 0.12]) gg.lineTo(u, topAt(u)); for (const u of [L + 0.12, L - 0.7, Z1, 0]) gg.lineTo(u, topAt(u) - 0.42); gg.lineTo(-0.9, -0.1); gg.fill(); }, COL.red, { lip: 0.7, shadow: 0.9 });
      P.layer((gg) => { for (let u = 0.9; u < L - 1.6; u += 1.55) { const y = p.h * rampProfile(u / L) + 0.02, k = (topAt(u) - 0.42 - y) * 0.92; if (k < 0.2) continue; gg.beginPath(); gg.moveTo(u, y + k * 0.1); gg.lineTo(u + 0.45, y + k * 0.1); gg.lineTo(u + 0.95, y + k * 0.5); gg.lineTo(u + 0.45, y + k * 0.9); gg.lineTo(u, y + k * 0.9); gg.lineTo(u + 0.5, y + k * 0.5); gg.fill(); } }, '#f6ecd2', { lip: 0.4, shadow: 0.5 });
    };
    const flap = card(railPts, railPaint, { pxPerUnit: 44, contact: null, seed: 61, thickness: 0.09 });
    for (const s of [-1, 1]) {
      const sd = flap.clone();
      sd.rotation.y = Math.PI / 2; sd.position.x = s * (hw + 0.02); g.add(sd);   // u of the outline runs downhill (-z)
    }
    // the drop under the lip (seen when you look back up the hill)
    const lip = card([[-hw, sink], [hw, sink], [hw, p.h], [-hw, p.h]], (P) => { kraftBase(P, '#c59a5c', 0.4); P.layer((gg) => mountain(gg, 0, 0.5, 4.2, p.h - 1.1), COL.blue, { lip: 0.6, shadow: 0.8 }); P.layer((gg) => mountainSnow(gg, 0, 0.5, 4.2, p.h - 1.1), '#fdfaf0', { lip: 0.3, shadow: 0.4 }); }, { pxPerUnit: 28, contact: null, seed: 62 });
    lip.position.z = -L; lip.rotation.y = Math.PI; g.add(lip);
    return g;
  }
  // (the three red chevrons on the way in are printed with the snow prints above: flush on the folded surface)
  for (const p of course.ramps.filter((p) => p.kind === 'kicker')) {
    if (!kickerStock.has(p.w)) kickerStock.set(p.w, kickerParts(p));
    const g = kickerStock.get(p.w).clone(true);
    const y0 = groundY(p.x, p.d) + 0.03;
    const slope = (y0 - groundY(p.x, p.d + p.len)) / p.len;
    g.matrix.set(1, 0, 0, p.x, 0, 1, slope, y0, 0, 0, 1, -p.d, 0, 0, 0, 1);
    g.matrixAutoUpdate = false;
    scene.add(g); stretches.push({ im: g, d0: p.d, d1: p.d + p.len });
  }

  // small marker flags where each ramp starts, tall pennants well outside the lip corners (they show how high it is)
  {
    const markPts = [[-0.08, 0], [0.08, 0], [0.08, 1.75], [1.35, 2.2], [0.08, 2.65], [-0.08, 2.65]];
    const mark = card(markPts, (P) => { kraftBase(P, COL.kraft, 0); P.layer([[0.08, 2.65], [1.35, 2.2], [0.08, 1.75]], COL.red, { lip: 0.8, shadow: 0.8 }); }, { pxPerUnit: 64, seed: 63 });
    const penn = {};
    for (const o of course.decor) {
      if (o.kind === 'rampflag') {
        const m = new THREE.Mesh(mark.geometry, mark.material); m.castShadow = m.receiveShadow = true; m.name = 'rampflag'; if (o.side < 0) m.scale.x = -1;
        addHinged(m, o.x, o.d, 0, 125, 0.3, 0, 0.9);
      } else if (o.kind === 'pennant') {
        const PHt = o.h, key = `${o.side}:${PHt.toFixed(2)}`;
        penn[key] ||= card([[-0.11, 0], [0.11, 0], [0.11, PHt - 1.9], [2.5, PHt - 0.95], [0.11, PHt], [-0.11, PHt]], (P) => { kraftBase(P, COL.kraft, 0); P.layer([[0.11, PHt], [2.5, PHt - 0.95], [0.11, PHt - 1.9]], o.side < 0 ? COL.red : COL.blue, { lip: 0.8, shadow: 0.9 }); P.layer([[0.3, PHt - 0.55], [1.25, PHt - 0.95], [0.3, PHt - 1.35]], '#fdfaf0', { lip: 0.3, shadow: 0.4 }); }, { pxPerUnit: 48, seed: 65 });
        const m = new THREE.Mesh(penn[key].geometry, penn[key].material); m.castShadow = m.receiveShadow = true; m.name = 'pennant'; if (o.side < 0) m.scale.x = -1;   // the flag flies outward
        addHinged(m, o.x, o.d, 0, 135, 0.45, 0, 1.4);
      }
    }
  }

  // Sailed flags bookend the park's feature clusters. One carries the quarter-pipe
  // pictogram, the other the PARK wordmark, so a pair reads even on a fast approach.
  {
    const outline = [[-0.2, 0], [0.2, 0], [0.2, 1.25], [2.85, 2.05], [3.05, 6.8], [2.38, 8.85], [0.65, 9.6], [-0.2, 9.6]];
    const sail = outline.slice(3).concat([[-0.2, 1.2]]);
    const parkFlags = ['#087e7b', '#dd7035'].map((ink, i) => card(outline, (P) => {
      kraftBase(P, COL.kraft);
      P.layer(sail, ink, { lip: 0.9, shadow: 1.2 });
      P.layer([[0.2, 8.1], [2.55, 7.48], [2.38, 8.85], [0.65, 9.6], [0.2, 9.6]], i ? '#efa83c' : '#259a91', { lip: 0.45, shadow: 0.55 });
      P.layer((ctx) => {
        ctx.fillRect(-0.12, 0.05, 0.18, 9.48);
        for (let y = 1.4; y < 9; y += 0.46) ctx.fillRect(0.24, y, 0.085, 0.22);
      }, '#f5e5bd', { lip: 0.3, shadow: 0.4 });
      if (i === 0) {
        // A die-cut quarter-pipe with a little paper diamond cresting the lip.
        P.layer((ctx) => {
          ctx.beginPath(); ctx.moveTo(0.5, 4.55); ctx.lineTo(0.5, 6.8);
          ctx.bezierCurveTo(0.9, 5.43, 1.4, 5.05, 2.78, 5.05);
          ctx.lineTo(2.78, 4.55); ctx.closePath(); ctx.fill();
          ctx.beginPath(); ctx.moveTo(1.0, 7.14); ctx.lineTo(1.34, 7.64); ctx.lineTo(1.72, 7.22); ctx.lineTo(1.37, 6.83); ctx.fill();
        }, '#fff0c8', { lip: 0.6, shadow: 1 });
        P.layer([[0.5, 3.8], [2.78, 3.8], [2.78, 4.15], [0.5, 4.15]], '#e2a744', { lip: 0.45, shadow: 0.6 });
      } else {
        P.layer((ctx) => {
          ctx.save(); ctx.translate(1.73, 4.8); ctx.rotate(-Math.PI / 2); ctx.scale(1, -1);
          ctx.font = '900 1.72px sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillText('PARK', 0, 0, 5.4); ctx.restore();
        }, '#fff0c8', { lip: 0.6, shadow: 0.9 });
      }
    }, { seed: 285 + i, pxPerUnit: 52, thickness: 0.08 }));
    // (game/park-marks.js: the orange PARK flag on the lift's side is a quarter shorter and further out, so its sail
    // stays under the lift cable behind it instead of poking through it)
    for (const spot of parkFlagSpots(course)) {
      const flag = parkFlags[spot.i].clone(); flag.name = 'park-flag'; flag.scale.setScalar(spot.scale);
      addHinged(flag, spot.x, spot.d, -spot.side * 0.18, 180, 0.48, 0, 2.8 * spot.scale);
    }
  }

  // ---- moguls: low folded bumps of the same white card: a lit panel, side panels, a lilac panel in its own shade ------
  {
    const NS = 7, ring = (rad, y, tw) => Array.from({ length: NS }, (_, i) => { const a = (i / NS) * Math.PI * 2 + tw, k = 1 + 0.14 * Math.sin(i * 2.4 + 1); return new THREE.Vector3(Math.cos(a) * rad * k, y, Math.sin(a) * rad * k); });
    const lo = ring(1, 0, 0), hi = ring(0.36, 1, 0.25), pos = [], col = [];
    const KEYL = new THREE.Vector3(-0.78, 0.92, 0.5).normalize(), nn = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    const TONE = [[0.74, 0.78, 1.0], [0.84, 0.87, 1.02], [0.95, 0.96, 1.03], [1.04, 1.035, 1.02], [1.1, 1.09, 1.05]];
    const face = (a, b, c) => {
      nn.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)).normalize();
      const t = TONE[Math.max(0, Math.min(4, Math.round(2 + nn.dot(KEYL) * 3.2 - 1.2)))];
      for (const v of [a, b, c]) { pos.push(v.x, v.y, v.z); col.push(t[0], t[1], t[2]); }
    };
    const top = new THREE.Vector3(0.05, 1.04, 0.04);
    for (let i = 0; i < NS; i++) { const j = (i + 1) % NS; face(lo[i], hi[i], hi[j]); face(lo[i], hi[j], lo[j]); face(hi[i], top, hi[j]); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(pos.filter((_, i) => i % 3 !== 1), 2)); geo.computeVertexNormals();
    const mat = paperMaterial({ color: '#ffffff', map: snowTex.map, vertexColors: true, side: THREE.DoubleSide }); mat.flatShading = true;
    byStretch(geo, mat, course.moguls, 'moguls', (mesh, i, m) => {
      mesh.userData.noOcclude = true;
      _e.set(-SLOPE_A, 0, 0); _q.setFromEuler(_e); _p.set(m.x, groundY(m.x, m.d) - 0.12, -m.d); _s.set(m.r * (1 + (r() - 0.5) * 0.16), m.h * 1.2 + 0.12, m.r * (1 + (r() - 0.5) * 0.16));
      mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    });
  }

  // ---- the piste edge: marker poles, accordion-folded orange safety net, cut-paper snow drifts, sparkle flecks --------
  {
    // small pieces by the hundred: the printed face on a flat cut-out (one draw per kind; the card's 5 cm edge would never be seen)
    const instanced = (c, list, name, each, shadow = true) => {
      const face = c.material[0]; face.side = THREE.DoubleSide;
      byStretch(new THREE.ShapeGeometry(new THREE.Shape(c.userData.card.outline.map(([x, y]) => new THREE.Vector2(x, y)))), face, list, name, each, { shadow });
    };
    // marker poles: a striped stick with a round disc, orange on the right of the piste, blue on the left
    const postOutline = [[-0.085, 0], [0.085, 0], [0.085, 1.86], [0.36, 2.0], [0.44, 2.3], [0.3, 2.6], [0, 2.72], [-0.3, 2.6], [-0.44, 2.3], [-0.36, 2.0], [-0.085, 1.86]];
    const post = (ink) => card(postOutline, (P) => {
      P.fill('#f3ead6');
      P.layer((g) => { for (let y = 0.25; y < 1.8; y += 0.6) g.fillRect(-0.085, y, 0.17, 0.3); }, COL.ink, { lip: 0.2, shadow: 0.3 });
      P.layer((g) => { g.beginPath(); g.arc(0, 2.3, 0.4, 0, 7); g.fill(); }, ink, { lip: 0.7, shadow: 0.8 });
      P.layer((g) => { g.beginPath(); g.arc(0, 2.3, 0.17, 0, 7); g.fill(); }, '#fbf4e2', { lip: 0.3, shadow: 0.4 });
    }, { pxPerUnit: 72, seed: 131, thickness: 0.07 });
    for (const [sd, ink] of [[1, COL.orange], [-1, COL.blue]]) {
      instanced(post(ink), course.decor.filter((o) => o.kind === 'post' && o.side === sd), `posts-${sd}`, (im, i, o) => addInstance(im, i, o.x, o.d, 0, 1, 150, 0.02, null, 0.45));
    }
    // safety net: one orange panel between two stakes, printed with its mesh; the panels zig-zag like a folded strip
    const NW = (course.decor.find((o) => o.kind === 'net')?.w || 3.4) / 2, NH = 1.25;
    const net = card([[-NW, 0], [NW, 0], [NW, NH + 0.3], [NW - 0.16, NH + 0.3], [NW - 0.16, NH], [-NW + 0.16, NH], [-NW + 0.16, NH + 0.3], [-NW, NH + 0.3]], (P) => {
      P.fill(COL.orange); P.felt(0.3);
      P.draw((g) => {   // the mesh: diamonds punched out of the strip (printed a shade deeper)
        g.fillStyle = 'rgba(120,40,0,0.3)';
        for (let row = 0; row < 3; row++) for (let x = -NW + 0.35 + (row % 2) * 0.21; x < NW - 0.3; x += 0.42) { const y = 0.3 + row * 0.3; g.beginPath(); g.moveTo(x, y - 0.12); g.lineTo(x + 0.13, y); g.lineTo(x, y + 0.12); g.lineTo(x - 0.13, y); g.fill(); }
      });
      P.layer((g) => { g.fillRect(-NW, NH - 0.16, NW * 2, 0.16); g.fillRect(-NW, 0.02, NW * 2, 0.12); }, '#d95f18', { lip: 0.5, shadow: 0.6 });
      P.layer((g) => { for (const sx of [-1, 1]) g.fillRect(sx > 0 ? NW - 0.16 : -NW, 0, 0.16, NH + 0.3); }, COL.kraft, { lip: 0.5, shadow: 0.6 });
    }, { pxPerUnit: 56, seed: 132, thickness: 0.05 });
    {
      // side +1 (right of the piste): yaw -90 so it folds outward; its base follows the fall line
      instanced(net, course.decor.filter((o) => o.kind === 'net'), 'nets', (im, i, o) => {
        const yaw = -o.side * (Math.PI / 2) + o.zig * NET_FOLD;
        // Align the whole hinge to the fall line so the folded panel follows the snow.
        addInstance(im, i, o.x, o.d, yaw, 1, 150, 0.03, null, 1.1, { flat: FLAT_SIDE, slope: SLOPE_A, depth: NW + 0.4 });
      });
    }
    // snow drifts: low scalloped cards, a second scallop layered in front, lilac in the hollows
    const driftKinds = [0, 1, 2].map((v) => {
      const q = rng(140 + v), n = 3 + v % 2, W = 1.7, pts = [[-W, 0]];
      for (let i = 0; i < n; i++) { const x0 = -W + (2 * W * i) / n, x1 = -W + (2 * W * (i + 1)) / n, h = 0.42 + q() * 0.36 + (i === 1 ? 0.2 : 0); pts.push([x0 + (x1 - x0) * 0.22, h * 0.8], [x0 + (x1 - x0) * 0.55, h], [x0 + (x1 - x0) * 0.86, h * 0.72]); if (i < n - 1) pts.push([x1, h * 0.38]); }
      pts.push([W, 0]);
      return card(pts, (P) => {
        P.fill('#e9ecf8');
        P.layer(pts.map(([x, y]) => [x * 0.94 + 0.08, Math.max(0, y * 0.74 - 0.03)]), '#fbfaf6', { lip: 0.6, shadow: 1, depth: 1.2 });
        P.draw((g) => { g.fillStyle = 'rgba(126,140,214,0.2)'; g.fillRect(-W, 0, W * 2, 0.11); g.strokeStyle = 'rgba(126,140,214,0.34)'; g.lineWidth = 0.035; for (let i = 0; i < n; i++) { const x = -W + (2 * W * (i + 0.5)) / n; g.beginPath(); g.moveTo(x - 0.2, 0.1); g.quadraticCurveTo(x, 0.3, x + 0.24, 0.14); g.stroke(); } });
      }, { pxPerUnit: 64, seed: 141 + v, thickness: 0.06, contact: { amount: 0.1, height: 0.25, color: '#4a5aa6' } });
    });
    driftKinds.forEach((c, v) => {
      c.material[0].color.multiplyScalar(1.7);   // an upright white card catches far less light than the snow: print it brighter so a drift reads as snow, not as rock
      instanced(c, course.decor.filter((o) => o.kind === 'drift' && o.v === v), `drifts-${v}`, (im, i, o) => addInstance(im, i, o.x, o.d, (o.flip ? Math.PI : 0) + range(-0.25, 0.25), o.scale, 130, 0.03, null, 1.4 * o.scale), false);
    });
    // sparkle flecks: tiny cut diamonds of lilac, blue, white and gold scattered flat on the snow, and among them
    // bigger four-point sparkles (two crossed slivers). All of them are printed into ONE static mesh.
    {
      const q = rng(course.seed * 53 + 9), NF = Math.round((course.length + 120) * 1.9), NS = Math.round((course.length + 120) * 0.5), NV = NF * 6 + NS * 12;
      const pos = new Float32Array(NV * 3), col = new Float32Array(NV * 3);
      const inks = ['#8f9cec', '#a3aef0', '#ffffff', '#7f8de4', '#c3cbf6', '#f0c44a'].map((c) => new THREE.Color(c));
      const sparkInks = ['#6f80e2', '#ffffff', '#8796ea', '#f2bd33', '#ffffff'].map((c) => new THREE.Color(c));
      const quad = [[0, -0.17], [0.085, 0], [0, 0.17], [0, -0.17], [0, 0.17], [-0.085, 0]];
      const star = [[0, -0.3], [0.05, 0], [0, 0.3], [0, -0.3], [0, 0.3], [-0.05, 0], [-0.3, 0], [0, -0.05], [0.3, 0], [-0.3, 0], [0.3, 0], [0, 0.05]];
      const v = new THREE.Vector3();
      let o = 0;
      const put = (shape, sc, ink, x, d, lift) => {
        _e.set(-SLOPE_A, q() * Math.PI, 0); _q.setFromEuler(_e); _p.set(x, groundY(x, d) + lift, -d);
        for (const [qx, qz] of shape) { v.set(qx * sc, 0, qz * sc).applyQuaternion(_q).add(_p); pos[o] = v.x; pos[o + 1] = v.y; pos[o + 2] = v.z; col[o] = ink.r; col[o + 1] = ink.g; col[o + 2] = ink.b; o += 3; }
      };
      for (let i = 0; i < NF; i++) { const d = -40 + q() * (course.length + 120), x = centreX(d) + (q() - 0.5) * 2 * (HALF_W + 9); put(quad, 0.6 + q() * 1.5, inks[Math.floor(q() * inks.length)], x, d, 0.05); }
      for (let i = 0; i < NS; i++) { const d = -40 + q() * (course.length + 120), x = centreX(d) + (q() - 0.5) * 2 * (HALF_W + 4); put(star, 0.7 + q() * 1.1, sparkInks[Math.floor(q() * sparkInks.length)], x, d, 0.06); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, vertexColors: true }); mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2;
      windowGeometry(geo, 470);
      const flecks = new THREE.Mesh(geo, mat); flecks.frustumCulled = false; flecks.name = 'flecks'; flecks.userData.noOcclude = true;
      scene.add(flecks);
    }
  }

  // ---- chalets: a box fold with a snow roof ------------------------------------------------------------------------
  function chalet(v) {
    const W = 7.4, Hh = 3.3, RH = 2.3, Dp = 5.6, g = new THREE.Group(); g.name = 'chalet';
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
  const houses = [chalet(0), chalet(1)];
  for (const c of course.decor.filter((o) => o.kind === 'chalet')) addHinged(houses[c.v % 2].clone(true), c.x, c.d, c.side < 0 ? 0.75 : -0.75, 190, 0.8, 0.3);

  // ---- the lift: card towers, a string cable, red chairs that travel -------------------------------------------------
  const chairs = [];
  let liftLines = [];
  {
    const TH = 11, arm = 2.1;
    const tp = [[-0.32, 0], [0.32, 0], [0.26, TH - 0.6], [arm, TH - 0.6], [arm, TH], [-arm, TH], [-arm, TH - 0.6], [-0.26, TH - 0.6]];
    const tower = card(tp, (P) => { P.fill('#8d8fa3'); P.felt(0.4); P.draw((g) => { g.fillStyle = 'rgba(30,30,60,0.16)'; g.fillRect(0, 0, 0.4, TH); }); P.layer((g) => g.fillRect(-arm, TH - 0.6, arm * 2, 0.6), '#7b7d93', { lip: 0.8, shadow: 0.8 }); P.layer((g) => g.fillRect(-0.4, 0, 0.8, 1.2), COL.red, { lip: 0.5, shadow: 0.6 }); }, { pxPerUnit: 36, seed: 100 });
    const towers = course.decor.filter((o) => o.kind === 'tower').map((t) => ({ ...t, y: groundY(t.x, t.d) + TH - 0.3 }));
    for (const t of towers) {
      const structure = new THREE.Group();
      structure.name = 'lift-tower';
      const front = tower.clone(), brace = tower.clone();
      front.rotation.y = Math.PI / 2;
      brace.scale.x = 0.3;
      structure.add(front, brace);
      addHinged(structure, t.x, t.d, -Math.PI / 2, 590, 0, -0.2, arm, FLAT_SIDE, arm * 0.3 + 0.08);
    }
    const lines = [-1, 1].map((s) => towers.map((t) => new THREE.Vector3(t.x + s * (arm - 0.25), t.y, -t.d)));
    buildLiftCables(scene, stretches, lines); liftLines = lines;
    const cp = [[-0.04, 0], [0.04, 0], [0.04, -1.5], [0.7, -1.5], [0.7, -2.5], [0.55, -2.5], [0.55, -2.9], [-0.55, -2.9], [-0.55, -2.5], [-0.7, -2.5], [-0.7, -1.5], [-0.04, -1.5]];
    const chair = card(cp, (P) => { P.fill(COL.red); P.felt(0.3); P.layer((g) => g.fillRect(-0.58, -2.42, 1.16, 0.8), '#b83a32', { lip: 0.6, shadow: 0.8 }); P.layer((g) => g.fillRect(-0.04, -1.5, 0.08, 1.5), '#77798c', { lip: 0.2, shadow: 0.2 }); }, { pxPerUnit: 48, contact: null, folds: [], seed: 101 });
    const total = lines[0].length - 1;
    const NCH = total * 2 * 2, cim = new THREE.InstancedMesh(chair.geometry, chair.material, NCH); cim.castShadow = true; cim.frustumCulled = false; scene.add(cim);
    for (let k = 0; k < NCH; k++) chairs.push({ line: k % 2, u: (k >> 1) / 2 });
    chairs.update = (time, skierD) => {
      let visible = 0;
      chairs.forEach((c) => {
        const pts = lines[c.line], dir = c.line ? 1 : -1;
        let u = (c.u + dir * time * 0.018) % total; if (u < 0) u += total;
        const i = Math.min(total - 1, Math.floor(u)), f = u - i;
        if (-pts[i + 1].z < skierD - 70 || -pts[i].z > skierD + 600) return;
        _p.lerpVectors(pts[i], pts[i + 1], f); _e.set(0, 0, Math.sin(time * 1.3 + c.u * 9) * 0.05); _q.setFromEuler(_e); _s.setScalar(1);
        cim.setMatrixAt(visible++, _m.compose(_p, _q, _s));
      });
      cim.count = visible;
      cim.instanceMatrix.needsUpdate = true;
    };
  }

  // ---- bunting: a sagging string of cut triangles between two sticks ------------------------------------------------
  buildBunting(scene, stretches, course.decor.filter((o) => o.kind === 'bunting'), groundY, paper);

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
      const m = new THREE.Mesh(crowd.geometry, crowd.material); m.castShadow = m.receiveShadow = true; m.name = 'crowd';
      if (c.side > 0) m.scale.x = -1;
      addHinged(m, c.x + c.side * Wc / 2, c.d, c.side < 0 ? 0.5 : -0.5, 130, 0.6, 0, Wc / 2);
    }
  }

  // ---- START and FINISH banners, the finish line -------------------------------------------------------------------
  function banner(text, span, { h0 = 4.4, bh = 2.6, main = COL.red, seed = 120, checks = false, print = null } = {}) {
    const pw = 0.45, top = h0 + bh, arch = 0.5;
    // how far the arch has risen at x (the band's top and bottom edges both follow it)
    const archAt = (x) => { const k = [[-span - pw, 0], [-span * 0.5, 0.75], [0, 1], [span * 0.5, 0.75], [span + pw, 0]]; for (let i = 1; i < k.length; i++) if (x <= k[i][0]) { const [x0, a0] = k[i - 1], [x1, a1] = k[i]; return arch * (a0 + (a1 - a0) * (x - x0) / (x1 - x0)); } return 0; };
    const pts = [[-span - pw, 0], [-span + pw, 0], [-span + pw, h0], [-span * 0.5, h0 + arch * 0.75], [0, h0 + arch], [span * 0.5, h0 + arch * 0.75], [span - pw, h0], [span - pw, 0], [span + pw, 0],
      [span + pw, top], [span * 0.5, top + arch * 0.75], [0, top + arch], [-span * 0.5, top + arch * 0.75], [-span - pw, top]];
    return card(pts, (P) => {
      kraftBase(P, COL.kraft, 0.4);
      P.layer((g) => { for (const s of [-1, 1]) for (let y = 0; y < 1.8; y += 0.6) { g.fillStyle = (y / 0.6) % 2 < 1 ? main : '#f3ead6'; g.fillRect(s * span - pw, y, pw * 2, 0.6); } }, main, { lip: 0.4, shadow: 0.5 });
      P.layer([[-span - pw, h0 + 0.05], [-span * 0.5, h0 + arch * 0.75 + 0.05], [0, h0 + arch + 0.05], [span * 0.5, h0 + arch * 0.75 + 0.05], [span + pw, h0 + 0.05], [span + pw, top - 0.05], [span * 0.5, top + arch * 0.75 - 0.05], [0, top + arch - 0.05], [-span * 0.5, top + arch * 0.75 - 0.05], [-span - pw, top - 0.05]], '#f3ead6', { lip: 0.8, shadow: 1.3, depth: 1.5 });
      P.layer((g) => { for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * (span + pw), h0 + 0.05); g.lineTo(s * (span * 0.62), h0 + arch * 0.6 + bh * 0.5); g.lineTo(s * (span + pw), top - 0.05); g.fill(); } }, main, { lip: 0.7, shadow: 1 });
      if (checks) P.layer((g) => { const c = 0.62; for (const s of [-1, 1]) for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2 === 0) g.fillRect(s * (span * 0.62) - (s > 0 ? 0 : 3 * c) + i * c - s * 0.4 * 0 - (s > 0 ? 3 * c + 0.5 : -0.5), h0 + arch * 0.6 + 0.12 + j * c, c, c); }, COL.ink, { lip: 0.2, shadow: 0.3 });
      if (print) {
        // a printed cloth (Ashe's FINISH banner) glued across the middle of the band: cut in thin upright strips that
        // follow the rise of the arch, so it bends with the card, laid as one more layer with its own lip and shadow
        const ch = bh - 0.42, cw = ch * print.width / print.height, N = 40, dx = cw / N, mid = h0 + 0.05 + (bh - 0.1) / 2;
        P.layer((g) => { for (let i = 0; i < N; i++) { const x = -cw / 2 + i * dx, y = mid + archAt(x + dx / 2) + ch / 2; g.save(); g.translate(x, y); g.scale(1, -1); g.drawImage(print, (i / N) * print.width, 0, print.width / N + 0.5, print.height, 0, 0, dx + 0.012, ch); g.globalCompositeOperation = 'multiply'; g.fillStyle = '#fcf0d6'; g.fillRect(0, 0, dx + 0.012, ch); g.restore(); } }, main, { lip: 0.7, shadow: 1.1, depth: 1.2 });   // (warmed to the cream of the card)
      } else P.layer((g) => { g.save(); g.translate(0, h0 + arch + bh * 0.5 - 0.12); g.scale(1, -1); g.font = `900 ${bh * 0.72}px "Arial Black", "Arial Rounded MT Bold", Impact, "DejaVu Sans", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 0, 0); g.restore(); }, main, { lip: 0.7, shadow: 1.2, depth: 1.4 });
    }, { pxPerUnit: Math.min(print ? 56 : 40, (print ? 2600 : 1900) / (span * 2 + 1)), seed, edgeWidth: 0.08 });
  }
  // Side-mounted trailhead signs mark the sector clocks and keep the flight path open.
  const zoneInks = [COL.blue, '#487d51', '#347c75', '#aa5c49', '#c9602b'];
  course.zones.forEach((zone, i) => {
    const w = 3.8, left = -w, right = w, h = 5.8, y = 2.5;
    const sign = card([[-0.24, 0], [0.24, 0], [0.24, y], [right - 0.38, y], [right, y + 0.38], [right, h], [left, h], [left, y], [-0.24, y]], (P) => {
      kraftBase(P, COL.kraft);
      P.layer([[left, y], [right - 0.38, y], [right, y + 0.38], [right, h], [left, h]], zoneInks[i], { lip: 0.7, shadow: 0.9 });
      P.layer((ctx) => {
        ctx.save(); ctx.scale(1, -1); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.font = 'bold 0.45px sans-serif'; ctx.fillText('SECTOR  0' + (i + 1), left + 0.38, -h + 0.6);
        ctx.font = '900 0.95px sans-serif';
        const words = zone.name.toUpperCase().split(' ');
        ctx.fillText(words[0], left + 0.38, -y - 1.68, 6.9);
        ctx.fillText(words[1], left + 0.38, -y - 0.68, 6.9);
        ctx.restore();
      }, '#fff3d8', { lip: 0.3, shadow: 0.5 });
    }, { pxPerUnit: 52, seed: 246 + i });
    const d = zone.d || 55;
    sign.name = 'sector-sign';
    addHinged(sign, centreX(d) + (i % 2 ? 1 : -1) * 18.8, d, i % 2 ? -0.18 : 0.18, 180, 0.5, 0, w);
  });
  const startCard = banner('START', 11, { h0: 6.2, bh: 2.0, main: COL.blue, seed: 121 }); startCard.name = 'start-banner';
  const startBanner = addHinged(startCard, centreX(15), 15, 0, 125, 0.9);
  const finishCard = banner('FINISH', FINISH_HALF, { h0: 6.4, bh: 4.2, main: COL.red, seed: 122, checks: true, print: cloth }); finishCard.name = 'finish-banner';
  const finishBanner = addHinged(finishCard, centreX(course.length), course.length + 0.5, 0, 150, 1);
  {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 64; const g = c.getContext('2d');
    g.fillStyle = '#f3ead6'; g.fillRect(0, 0, 1024, 64);
    g.fillStyle = COL.red; for (let i = 0; i < 32; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2 === 0) g.fillRect(i * 32, j * 32, 32, 32);
    g.globalCompositeOperation = 'multiply'; g.fillStyle = g.createPattern(paper.sheet, 'repeat'); g.fillRect(0, 0, 1024, 64);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(FINISH_HALF * 2, 1.9), paperMaterial({ map: tex }));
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
    const skyTex = sheetTextures(renderer, { color: theme.sky, seed: 3, unitsPerTile: 1, fibres: 0.8, mottle: 0.018 }).map; skyTex.repeat.set(7, 3.5);
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(5200, 2600), new THREE.MeshBasicMaterial({ map: skyTex })); sky.position.set(0, 300, -1500); place(sky, -20);
    // sky bands: two or three more sheets of sky paper layered up from the horizon, each a shade nearer the light,
    // each with a long scissor-cut top edge, a pale lip and the short shadow it drops on the sheet behind. One mesh.
    if (theme.skyBands && theme.skyBands.length) {
      const q = rng(course.seed * 7 + 400), pos = [], col = [], uv = [], W = 2700;
      theme.skyBands.forEach(([hex, y0, sway], bi) => {
        const c = new THREE.Color(hex), lip = c.clone().lerp(new THREE.Color('#ffffff'), 0.26), sh = new THREE.Color(bi ? theme.skyBands[bi - 1][0] : theme.sky).multiplyScalar(0.88);
        // a long hand-cut edge: a few big slow swells, each cut as two or three straight snips of the scissors
        const N = 16 + bi * 3, top = [], ph = q() * 6, ph2 = q() * 6;
        for (let k = 0; k <= N; k++) { const u = k / N; top.push([-W + 2 * W * u + (k && k < N ? (q() - 0.5) * (W / N) * 0.8 : 0), y0 + sway * (Math.sin(u * 9.5 + ph) * 0.75 + Math.sin(u * 23 + ph2) * 0.3) + (q() - 0.5) * sway * 0.5]); }
        const strip = (dy0, dy1, ink) => { for (let k = 0; k < N; k++) { const [xa, ya] = top[k], [xb, yb] = top[k + 1]; for (const [x, y] of [[xa, ya + dy0], [xb, yb + dy0], [xb, yb + dy1], [xa, ya + dy0], [xb, yb + dy1], [xa, ya + dy1]]) { pos.push(x, y, 0); col.push(ink.r, ink.g, ink.b); uv.push(x / 420, y / 420); } } };
        strip(9, 0, sh);                                           // the shadow it drops on the sheet behind
        for (let k = 0; k < N; k++) { const [xa, ya] = top[k], [xb, yb] = top[k + 1]; for (const [x, y] of [[xa, ya], [xb, yb], [xb, -1100], [xa, ya], [xb, -1100], [xa, -1100]]) { pos.push(x, y, 0); col.push(c.r, c.g, c.b); uv.push(x / 420, y / 420); } }
        strip(0, -3.5, lip);                                       // the lit lip of the cut edge
      });
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      const bandTex = sheetTextures(renderer, { color: '#ffffff', seed: 4, unitsPerTile: 1, fibres: 0.8, mottle: 0.018 }).map;
      const bands = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: bandTex, vertexColors: true, side: THREE.DoubleSide })); bands.name = 'sky-bands'; bands.position.set(0, 0, -1490); place(bands, -19.8);
    }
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
    // the high range at the back: Ashe's origami mountains (folded paper peaks cut out of the skybox print), in the
    // light of the run (theme.range: a re-dye of its paper, a multiply tint, a haze of the sky laid over it); the
    // cut-paper ridge it replaces is the fallback. Opaque and alpha-cut (alphaTest), so it keeps its place in the
    // backdrop's draw order; MSAA smooths the cut.
    const rangeImg = imageOf(art.range);
    if (rangeImg) {
      const R = theme.range || {}, Wr = 5000, Hr = Wr * rangeImg.height / rangeImg.width;
      let map = art.range;
      if ((R.tint && R.tint !== '#ffffff') || R.haze || R.hue) {
        const c = document.createElement('canvas'); c.width = rangeImg.width; c.height = rangeImg.height;
        const g = c.getContext('2d'); g.drawImage(rangeImg, 0, 0);
        const blend = (mode, color, alpha = 1) => { g.save(); g.globalCompositeOperation = mode; g.globalAlpha = alpha; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height); g.restore(); g.save(); g.globalCompositeOperation = 'destination-in'; g.drawImage(rangeImg, 0, 0); g.restore(); };
        if (R.hue) blend('color', R.hue, R.hueAmount ?? 0.5);   // the paper re-dyed (its folds keep their light and shade)
        if (R.tint && R.tint !== '#ffffff') blend('multiply', R.tint);
        if (R.haze) { g.save(); g.globalCompositeOperation = 'source-atop'; g.globalAlpha = R.amount ?? 0.3; g.fillStyle = R.haze; g.fillRect(0, 0, c.width, c.height); g.restore(); }
        map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
      }
      map.anisotropy = 4;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(Wr, Hr), new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, alphaToCoverage: !!renderer.getContext().getContextAttributes()?.antialias }));
      m.name = 'far-range'; m.position.set(0, (R.top ?? 105) - Hr / 2, -1400); place(m, -18);
    } else ridge(-1400, -420, 300, 470, 9, theme.ridges[0], theme.caps[0], 201, -18);
    ridge(-1250, -420, 200, 330, 12, theme.ridges[1], theme.caps[1], 202, -17, 0.72);
    ridge(-1100, -420, 130, 215, 15, theme.ridges[2], null, 203, -16);
    // the valley floor: pale snow hills with a paper forest printed on
    ridge(-1000, -440, 60, 120, 20, theme.ridges[3], null, 204, -15);
    // clouds
    const cloudPts = P2.fromDrawing ? null : null; void cloudPts;
    const cloudShape = (q) => { const pts = [[-78, 0], [-70, 12]], n = 3; for (let i = 0; i < n; i++) { const x = -62 + (124 * i) / n, w = 124 / n, h = 20 + (i === 1 ? 22 : 6) + q() * 12; pts.push([x + w * 0.08, h * 0.62], [x + w * 0.3, h], [x + w * 0.68, h * 0.96], [x + w * 0.94, h * 0.55]); } pts.push([70, 10], [78, 0]); return pts; };
    for (let i = 0; i < theme.clouds; i++) {
      const q = rng(300 + i), pts = cloudShape(q);
      const pr = P2.printCard(pts, { pxPerUnit: 2.4, sheet: paper.sheet, seed: 300 + i, tooth: 0.3, paint: (P) => { P.fill(theme.cloud); P.draw((g) => { g.fillStyle = theme.cloudShade; g.fillRect(-80, 0, 160, 9); }); P.rim({ width: 2, color: '#ffffff' }); } });
      const tex = flat(pr.canvas); tex.repeat.set(1 / pr.box.w, 1 / pr.box.h); tex.offset.set(-pr.box.x0 / pr.box.w, -pr.box.y0 / pr.box.h);
      const m = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))), new THREE.MeshBasicMaterial({ map: tex }));
      const s = 0.9 + q() * 1.1; m.scale.set(s, s, 1);
      m.position.set(-1150 + i * (2640 / theme.clouds) + q() * 150, 120 + q() * 170, -1450); place(m, -19);
      clouds.push({ m, v: 3 + q() * 4 });
    }
    // a folded paper sun
    {
      const pts = []; for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, rr = i % 2 ? 44 : 62; pts.push([Math.cos(a) * rr, Math.sin(a) * rr]); }
      const pr = P2.printCard(pts, { pxPerUnit: 2.4, sheet: paper.sheet, seed: 9, tooth: 0.3, paint: (P) => { P.fill(theme.sun.rim); P.layer((g) => { g.beginPath(); g.arc(0, 0, 38, 0, 7); g.fill(); }, theme.sun.disc, { lip: 0.5, shadow: 0.8, depth: 0.4 }); } });
      const tex = flat(pr.canvas); tex.repeat.set(1 / pr.box.w, 1 / pr.box.h); tex.offset.set(-pr.box.x0 / pr.box.w, -pr.box.y0 / pr.box.h);
      const m = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))), new THREE.MeshBasicMaterial({ map: tex }));
      m.position.set(theme.sun.x, theme.sun.y, -1440); m.scale.setScalar(theme.sun.scale); place(m, -19.5);
    }
  }

  const kick = (it, time, mode, o = {}) => {
    if (!it || !it.up || it.down || it.mode === 'fold') return false;
    if (it.mode === 'knock') { if (mode === 'fold') it.stay = true; return mode === 'fold'; }   // already flat: a fold just keeps it there
    Object.assign(it, { mode, t0: time, spoke: true, hold: 1.5, amp: 0.3, dur: 0.12, fall: 0 }, o);
    if (!active.includes(it)) active.push(it);
    return true;
  };
  /** How long before the skier reaches a gate's line its fold begins (seconds): a blink, longer when the skier is
   *  lined up on one of its poles. The arch then always comes down AHEAD of the skier, never behind their back. */
  const foldLead = (gate, skierX) => {
    const pole = gate.half + GATE_POLE;
    return Math.min(Math.abs(skierX - (gate.x - pole)), Math.abs(skierX - (gate.x + pole))) < 1.9 ? 0.16 : 0.1;
  };
  /** One half of a gate goes: it swings outward on its pole as it folds down (the two halves open like doors), slaps
   *  onto the snow outside the gap and goes on down through the slit: nothing is left lying under the camera. A half
   *  whose pole the skier is brushing is knocked clean away, faster and further round. */
  const foldGate = (it, time, skierX) => {
    const hit = Math.abs(skierX - it.px) < 1.5;
    return kick(it, time, 'fold', { dur: hit ? 0.08 : 0.12, open: hit ? 1.8 : it.open0 });
  };
  /** The skier has crossed a gate's line (through it or past it): both halves of the gate fold away.
   *  (Normally they are already folding: see foldGatesAhead. At a few frames a second this is what starts it, back-dated
   *  to the same moment, so the fold looks the same at any frame rate.) */
  function passGate(gate, time, skierX = gate.x) {
    for (const it of gateItems) if (it.gate === gate) foldGate(it, time - foldLead(gate, skierX), skierX);
  }
  /** Gates start to fold a blink before the skier reaches the line, so each is put away by the time the skier is a
   *  couple of metres past it, whatever the frame rate (the camera, 7 m behind, never meets a gate, standing or lying).
   *  A skier lined up on a pole (a gate smash, or a miss round the outside) gets a longer blink: that pole is down as
   *  they arrive, so it never stands between the lens and the skier. */
  function foldGatesAhead(skierD, skierX, speed, time) {
    while (gateI < gateItems.length) {
      const it = gateItems[gateI], lead = foldLead(it.gate, skierX), ahead = it.d - skierD;
      if (ahead > lead * Math.max(1, speed)) break;
      gateI++;
      foldGate(it, time - Math.min(0.4, lead - ahead / Math.max(1, speed)), skierX);
    }
  }
  /** Fold cards in the chase camera's path. Test their nearest edge so crossed pines and angled nets
   * can start folding while their bases are still downhill of the skier. */
  function clearView(camX, camD, sx, sd, time, speed = 10, R = 2.3) {
    if (!byD) byD = pops.filter((it) => it.rad != null).sort((a, b) => a.d - b.d);
    if (viewI > 0 && byD[viewI - 1].d > camD - 4) viewI = 0;
    while (viewI < byD.length && byD[viewI].d < camD - 4) viewI++;
    const duration = 0.1, approach = 1.5 + speed * duration;
    const lo = Math.min(camX, sx) - 0.85, hi = Math.max(camX, sx) + 0.85;
    let n = 0;
    for (let k = viewI; k < byD.length; k++) {
      const it = byD[k];
      if (it.d > sd + 14) break;
      if (it.down || it.mode === 'fold' || !it.up) continue;
      const near = it.d - it.depth;
      let lead = 0;
      if (it.d <= sd - 0.3) {
        const t = Math.min(1, Math.max(0, (it.d - camD) / Math.max(0.1, sd - camD))), lx = camX + (sx - camX) * t;
        if (Math.abs(it.x - lx) >= R + it.rad) continue;
        // A late carve can move the sightline onto an existing piece between frames.
        lead = duration;
      } else {
        if (near > sd + approach || it.x + it.rad <= lo || it.x - it.rad >= hi) continue;
        lead = Math.min(duration, (sd + approach - near) / Math.max(1, speed));
      }
      if (kick(it, time - lead, 'fold', { dur: duration, fall: it.deep ? (it.x >= sx ? 1 : -1) : 0 })) { n++; if (onFlap && it.size > 0) onFlap(it); }
    }
    return n;
  }
  /** A skier shaved past this obstacle: it rocks on its hinge in their wake (if it is still standing). */
  function wake(obstacle, time, amp = 0.34) { return kick(byRef.get(obstacle), time, 'flutter', { amp }); }
  /** Lower obstacles in the camera's sweep and let them spring back after the tumble. */
  function clearCrashView(x, d, swing, time, hit) {
    const back = 13, ahead = 4, hold = 1.6;
    if (hit) kick(byRef.get(hit), time, 'knock', { hold });
    for (let c = cellOf(d - back); c <= cellOf(d + ahead); c++) {
      const cell = course.obstacleCells.get(c);
      if (!cell) continue;
      for (const o of cell) {
        if (o === hit || o.d < d - back || o.d > d + ahead) continue;
        const offset = swing * Math.min(1, Math.max(0, (d - o.d) / 8));
        const half = o.kind === 'tree' ? 2.4 : 1.8;
        if (o.x >= x + Math.min(0, offset) - half && o.x <= x + Math.max(0, offset) + half) {
          kick(byRef.get(o), time, 'knock', { hold });
        }
      }
    }
  }

  function update(time, dt, skierD, camera, speed = 10, skierX = 0) {
    foldGatesAhead(skierD, skierX, speed, time);
    for (const { geo, offsets, first, chunk, ahead } of ranges) {
      const lo = Math.max(0, Math.min(offsets.length - 1, Math.floor((skierD - 80) / chunk) - first));
      const hi = Math.min(offsets.length - 1, Math.floor((skierD + ahead) / chunk) - first + 1);
      geo.setDrawRange(offsets[lo], offsets[hi] - offsets[lo]);
    }
    updateStretchVisibility(stretches, skierD);
    updatePops(skierD, time);
    chairs.update(time, skierD);
    backdrop.position.copy(camera.position);
    for (const c of clouds) { c.m.position.x += c.v * dt; if (c.m.position.x > 1500) c.m.position.x = -1500; }
  }

  return { paper, groundY, update, resetPops, passGate, clearView, clearCrashView, wake, gateItems, pops, startBanner, finishBanner, backdrop, liftLines, popCount: () => pops.length };
}
